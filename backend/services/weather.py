"""天气对照服务：Open-Meteo 免费无 key API（中文城市名 geocoding → 7 天逐日预报）。

排期智能的天气输入源（2026-10-18 增，用户需求：户外活动排期应对照天气——"明天
上午爬山但预报有雨"要能提醒）。消费方三处：排期子图（对话
排期）、agents/graph._reduce_phase（晨间批量推荐）、qa_answerer（"明天适合爬山吗"）
——恒经本模块取数，节点不直接摸 httpx。

设计约束：
- 永不抛出：城市未配置/未命中/网络失败/解析失败一律返回 None + warning 日志——
  天气是增强信号不是排期依赖，绝不能阻塞排期链
- 双层缓存：进程内字典作一级热缓存 + SQLite `local_cache` 作二级持久化缓存
  （坐标 TTL 30 天；预报硬过期 24 小时，保留 6 小时新鲜期 / 6–24 小时 SWR
  陈旧可用后台刷新语义——桌面端重启后首轮排期/问答零外呼命中）
- 同步 httpx：消费节点均为同步函数（FastAPI 线程池跑），不引 async 依赖
"""

import logging
import threading
from datetime import datetime, timedelta

import httpx

import database
from services import local_cache

logger = logging.getLogger(__name__)

# 坐标本地缓存 TTL：30 天（地名坐标极稳定）
_GEO_TTL_SECONDS = 30 * 24 * 3600
_GEO_CACHE_PREFIX = "weather:geo:"
_FORECAST_CACHE_PREFIX = "weather:forecast:"

# 预报缓存 TTL：6 小时（天气日内变化少，同会话重复排期不重复外呼）
_TTL = timedelta(hours=6)
# 旧值上限（2026-10-26 SWR 增）：过期缓存先回旧值后台刷新；超过该限视为彻底
# 失效，不再回旧值（走同步重拉——持续网络故障下不让用户看无限旧的预报）
_STALE_LIMIT = timedelta(hours=24)
# 单请求超时：两个端点都轻，8s 足够（超时即静默 None，不重试——下次调用再试）
_TIMEOUT_S = 8.0
# 预报天数：排期的冲突/相似窗口集中在一周内
_FORECAST_DAYS = 7

# 坐标缓存 {城市名(lower): (lat, lon)}
_geo_cache: dict[str, tuple[float, float]] = {}
# 预报缓存 {城市名(lower): (取数时刻, 预报行列表)}
_forecast_cache: dict[str, tuple[datetime, list[dict]]] = {}
# 后台刷新去重集合（SWR：同 key 并发调用只投一个刷新线程）
_refreshing: dict[str, threading.Event] = {}
_refresh_lock = threading.Lock()
_INTERACTIVE_WAIT_S = 0.25

# WMO weather interpretation code → 中文文案（Open-Meteo daily.weather_code 取值
# 子集；未覆盖码回落"天气码 N"——LLM 仍可结合 precip 降水概率判断）
_WMO_TEXT = {
    0: "晴", 1: "大部晴", 2: "局部多云", 3: "阴",
    45: "雾", 48: "雾凇",
    51: "毛毛雨", 53: "毛毛雨", 55: "浓毛毛雨",
    61: "小雨", 63: "中雨", 65: "大雨",
    66: "冻雨", 67: "强冻雨",
    71: "小雪", 73: "中雪", 75: "大雪", 77: "雪粒",
    80: "小阵雨", 81: "阵雨", 82: "强阵雨",
    85: "小阵雪", 86: "阵雪",
    95: "雷雨", 96: "雷雨伴冰雹", 99: "强雷雨伴冰雹",
}


def _geo_cache_key(city_key: str) -> str:
    return f"{_GEO_CACHE_PREFIX}{city_key}"


def _forecast_cache_key(city_key: str) -> str:
    return f"{_FORECAST_CACHE_PREFIX}{city_key}"


def _cache_get(cache_key: str):
    """读取二级本地缓存；DB 异常静默降级 None（永不抛出）。"""
    try:
        with database.SessionLocal() as db:
            return local_cache.get_cached(db, cache_key)
    except Exception as exc:
        logger.warning("天气本地缓存读取失败（%s）：%s", cache_key, exc)
        return None


def _cache_set(cache_key: str, payload, ttl_seconds: float) -> datetime:
    """写入二级本地缓存并返回更新时间；DB 异常静默降级当前时刻（永不抛出）。"""
    try:
        with database.SessionLocal() as db:
            return local_cache.set_cached(db, cache_key, payload, ttl_seconds=ttl_seconds)
    except Exception as exc:
        logger.warning("天气本地缓存写入失败（%s）：%s", cache_key, exc)
        return local_cache.now()


def _save_geo(city_key: str, coord: tuple[float, float]) -> None:
    _geo_cache[city_key] = coord
    _cache_set(_geo_cache_key(city_key), {"lat": coord[0], "lon": coord[1]}, _GEO_TTL_SECONDS)


def _fetch_json(url: str, params: dict) -> dict:
    """单层 GET → JSON（trust_env=False 铁律：本机代理会拦掉对外 API 请求）。"""
    with httpx.Client(timeout=_TIMEOUT_S, trust_env=False) as client:
        r = client.get(url, params=params)
        r.raise_for_status()
        return r.json()


def _geocode(city: str) -> tuple[float, float] | None:
    """城市名（支持中文）→ (lat, lon)。geocoding 取首个结果；未命中/失败 → None。"""
    key = city.strip().lower()
    if key in _geo_cache:
        return _geo_cache[key]
    cached = _cache_get(_geo_cache_key(key))
    if cached is not None:
        payload, _ = cached
        if isinstance(payload, dict) and "lat" in payload and "lon" in payload:
            coord = (float(payload["lat"]), float(payload["lon"]))
            _geo_cache[key] = coord
            return coord
    try:
        data = _fetch_json(
            "https://geocoding-api.open-meteo.com/v1/search",
            {"name": city.strip(), "count": 1, "language": "zh", "format": "json"},
        )
        results = data.get("results") or []
        if not results:
            logger.warning("天气城市「%s」未在 geocoding 命中，天气对照停用", city)
            return None
        coord = (float(results[0]["latitude"]), float(results[0]["longitude"]))
        _save_geo(key, coord)
        return coord
    except Exception as exc:  # 永不抛出：网络/解析失败 = 天气不可用（下次调用再试）
        logger.warning("天气城市「%s」geocoding 失败：%s", city, exc)
        return None


def probe_city(city: str) -> dict | None:
    """城市探测（设置页「测试」钮，2026-10-21 复查批 D2）：geocoding 命中 →
    {"name", "admin1"}（城市与地区名，供回执文案"已识别：杭州, 浙江"）；未命中 /
    网络失败 → None。命中即顺带预热坐标缓存（探测过 = 排期链零首跑延迟）。
    与 _geocode 分立不共用缓存读取（缓存只存坐标不存名称，共用会互吃信息）。"""
    try:
        data = _fetch_json(
            "https://geocoding-api.open-meteo.com/v1/search",
            {"name": city.strip(), "count": 1, "language": "zh", "format": "json"},
        )
        results = data.get("results") or []
        if not results:
            return None
        r = results[0]
        _save_geo(city.strip().lower(), (float(r["latitude"]), float(r["longitude"])))
        return {"name": str(r.get("name") or ""), "admin1": str(r.get("admin1") or "")}
    except Exception:
        logger.warning("天气城市探测失败：%s", city, exc_info=True)
        return None


def forecast_for_city(city: str | None) -> list[dict] | None:
    """城市未来 7 天逐日预报（排期/问答提示词的 weather 键）。

    返回行形如 {"date": "2026-10-19", "text": "小雨", "tmax": 21.0, "tmin": 15.0,
    "precip": 80}（precip = 当日最大降水概率 %，缺测为 None）。city 空/未命中/
    网络失败 → None（调用方以 null 注入提示词，提示词声明 null=未配置城市）。

    stale-while-revalidate（2026-10-26 增）：缓存过期（6h~24h）时返回旧值 +
    后台线程刷新——8s 同步外呼不再横在 qa/intake/refine/context_fetcher 关键
    路径上（排期链被网络抖动卡住的唯一通路根除）；超过 _STALE_LIMIT 或无缓存
    共享后台刷新；调用方只等交互预算，超时先回 None。
    """
    if not city or not city.strip():
        return None
    key = city.strip().lower()
    hit = _forecast_cache.get(key)
    if hit is None:
        cached = _cache_get(_forecast_cache_key(key))
        if cached is not None:
            payload, updated_at = cached
            if isinstance(payload, list) and payload:
                hit = (updated_at, payload)
                _forecast_cache[key] = hit
    now = local_cache.now()
    age = now - hit[0] if hit else None
    if hit is not None and age < _TTL:
        return hit[1]
    with _refresh_lock:
        ready = _refreshing.get(key)
        if ready is None:
            ready = threading.Event()
            _refreshing[key] = ready
            threading.Thread(target=_refresh_in_background, args=(city, key, ready), daemon=True).start()
    if hit is not None and age < _STALE_LIMIT:
        return hit[1]
    # 首拉最多占用交互预算；任务继续为下一轮预热，不把过旧天气当成今天预报。
    if ready.wait(_INTERACTIVE_WAIT_S):
        updated = _forecast_cache.get(key)
        if updated is not None and local_cache.now() - updated[0] < _TTL:
            return updated[1]
    return None


def _refresh_in_background(city: str, key: str, ready: threading.Event) -> None:
    try:
        _fetch_forecast(city, key)
    finally:
        with _refresh_lock:
            _refreshing.pop(key, None)
            ready.set()


def _fetch_forecast(city: str, key: str) -> list[dict] | None:
    """同步取预报并写缓存（首拉与后台刷新共用体；永不抛出）。"""
    coord = _geocode(city)
    if coord is None:
        return None
    try:
        data = _fetch_json(
            "https://api.open-meteo.com/v1/forecast",
            {
                "latitude": coord[0],
                "longitude": coord[1],
                "daily": ("weather_code,temperature_2m_max,temperature_2m_min,"
                          "precipitation_probability_max,wind_speed_10m_max"),
                "wind_speed_unit": "kmh",
                "timezone": "auto",
                "forecast_days": _FORECAST_DAYS,
            },
        )
        daily = data.get("daily") or {}
        rows = [{
            "date": d,
            "text": _WMO_TEXT.get(code, f"天气码 {code}"),
            "tmax": tmax,
            "tmin": tmin,
            "precip": precip,
        } for d, code, tmax, tmin, precip in zip(
            daily.get("time") or [],
            daily.get("weather_code") or [],
            daily.get("temperature_2m_max") or [],
            daily.get("temperature_2m_min") or [],
            daily.get("precipitation_probability_max") or [],
        )]
        for row, speed in zip(rows, daily.get("wind_speed_10m_max") or []):
            if isinstance(speed, (int, float)):
                row["wind_kmh"] = speed
        rows = [r for r in rows if r.get("date")]
        if not rows:
            logger.warning("天气预报响应无有效日行（city=%s），本轮天气对照跳过", city)
            return None
        ts = _cache_set(_forecast_cache_key(key), rows, _STALE_LIMIT.total_seconds())
        _forecast_cache[key] = (ts, rows)
        return rows
    except Exception as exc:  # 永不抛出（同 _geocode 口径）
        logger.warning("天气预报获取失败（city=%s）：%s", city, exc)
        return None


def _reset_cache_for_tests() -> None:
    """测试隔离：清空模块级缓存（防跨用例命中上例缓存短路网络替身）。"""
    _geo_cache.clear()
    _forecast_cache.clear()
    _refreshing.clear()
