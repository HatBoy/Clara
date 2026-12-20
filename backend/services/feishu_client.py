"""轻量飞书开放平台客户端（零 lark_oapi / google.protobuf 依赖）。

仅实现 Clara 飞书机器人所需的最小协议子集：
1. pbbp2.Frame 极简 protobuf wire 编解码器（严格对应官方 pbbp2.proto 9 个字段）
2. REST: tenant_access_token 缓存 + im/v1/messages 发消息（过期码自动刷新重试）
3. WS 长连接: /callback/ws/endpoint 发现 + 心跳 ping/pong 动态调参 +
   分片重组（带 TTL 过期清理）+ ACK 回写（含 biz_rt）+ 不可重试错误码终止重连 +
   proxy=None 防本地代理劫持

设计要点：
- 每个 WS client 独立 asyncio 事件循环，根除旧 SDK 模块级全局 loop 残留坑。
- 事件 JSON 转 SimpleNamespace 后交给 chat_channels._feishu_extract，保持原契约零回归。
"""

from __future__ import annotations

import asyncio
import base64
import inspect
import json
import logging
import random
import threading
import time
from dataclasses import dataclass, field
from types import SimpleNamespace
from typing import Any, Callable
from urllib.parse import parse_qs, urlparse

import httpx
import websockets

logger = logging.getLogger(__name__)

_FEISHU_DOMAIN = "https://open.feishu.cn"
_TOKEN_URL = f"{_FEISHU_DOMAIN}/open-apis/auth/v3/tenant_access_token/internal"
_SEND_MSG_URL = f"{_FEISHU_DOMAIN}/open-apis/im/v1/messages"
_ENDPOINT_URI = "/callback/ws/endpoint"

# 飞书 WS 协议常量（对齐 lark_oapi.ws.const）
_FRAME_CONTROL = 0
_FRAME_DATA = 1
_HEADER_TYPE = "type"
_HEADER_MESSAGE_ID = "message_id"
_HEADER_SUM = "sum"
_HEADER_SEQ = "seq"
_HEADER_BIZ_RT = "biz_rt"
_HEADER_HANDSHAKE_STATUS = "handshake-status"
_HEADER_HANDSHAKE_MSG = "handshake-msg"
_HEADER_HANDSHAKE_AUTH_ERRCODE = "handshake-autherrcode"

_CODE_OK = 0
_CODE_SYSTEM_BUSY = 1
_CODE_FORBIDDEN = 403
_CODE_AUTH_FAILED = 514
_CODE_INTERNAL_ERROR = 1000040343
_CODE_EXCEED_CONN_LIMIT = 1000040350

# token 过期/失效错误码（命中后自动失效缓存并重试一次）
_TOKEN_EXPIRED_CODES = frozenset({99991661, 99991663, 99991664, 99991668})

_CHUNK_TTL_SECONDS = 30.0
_IGNORED_EVENT_TYPES = frozenset({
    "im.message.message_read_v1",
    "im.chat.access_event.bot_p2p_chat_entered_v1",
})


class FeishuClientError(Exception):
    """不可重试的飞书客户端错误（鉴权失败、禁止连接、连接数超限等）。"""


# ── pbbp2.Frame 极简 protobuf wire 编解码器 ──────────────────────────────────


@dataclass
class Frame:
    seq_id: int = 0
    log_id: int = 0
    service: int = 0
    method: int = 0
    headers: list[tuple[str, str]] = field(default_factory=list)
    payload_encoding: str = ""
    payload_type: str = ""
    payload: bytes = b""
    log_id_new: str = ""

    def get_header(self, key: str, default: str = "") -> str:
        for k, v in self.headers:
            if k == key:
                return v
        return default


def _encode_varint(value: int) -> bytes:
    if value < 0:
        value &= (1 << 64) - 1
    out = bytearray()
    while value >= 0x80:
        out.append((value & 0x7F) | 0x80)
        value >>= 7
    out.append(value)
    return bytes(out)


def _decode_varint(data: bytes, pos: int) -> tuple[int, int]:
    result = 0
    shift = 0
    n = len(data)
    while pos < n:
        byte = data[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        if not (byte & 0x80):
            return result, pos
        shift += 7
        if shift >= 70:
            raise ValueError("protobuf varint overflow")
    raise ValueError("truncated protobuf varint")


def _encode_len_delimited(field_num: int, raw: bytes) -> bytes:
    tag = (field_num << 3) | 2
    return _encode_varint(tag) + _encode_varint(len(raw)) + raw


def _encode_header(key: str, value: str) -> bytes:
    return (
        _encode_len_delimited(1, key.encode("utf-8"))
        + _encode_len_delimited(2, value.encode("utf-8"))
    )


def _decode_header(data: bytes) -> tuple[str, str]:
    pos = 0
    n = len(data)
    key = ""
    value = ""
    while pos < n:
        tag, pos = _decode_varint(data, pos)
        field_num = tag >> 3
        wire_type = tag & 0x7
        if wire_type != 2:
            raise ValueError(f"unexpected header wire type: {wire_type}")
        length, pos = _decode_varint(data, pos)
        chunk = data[pos : pos + length]
        pos += length
        if field_num == 1:
            key = chunk.decode("utf-8")
        elif field_num == 2:
            value = chunk.decode("utf-8")
    return key, value


def encode_frame(frame: Frame) -> bytes:
    """编码 pbbp2.Frame（字段顺序与官方 proto2 required/optional 严格对齐）。"""
    parts = [
        _encode_varint((1 << 3) | 0) + _encode_varint(frame.seq_id),
        _encode_varint((2 << 3) | 0) + _encode_varint(frame.log_id),
        _encode_varint((3 << 3) | 0) + _encode_varint(frame.service),
        _encode_varint((4 << 3) | 0) + _encode_varint(frame.method),
    ]
    for k, v in frame.headers:
        parts.append(_encode_len_delimited(5, _encode_header(k, v)))
    if frame.payload_encoding:
        parts.append(_encode_len_delimited(6, frame.payload_encoding.encode("utf-8")))
    if frame.payload_type:
        parts.append(_encode_len_delimited(7, frame.payload_type.encode("utf-8")))
    if frame.payload:
        parts.append(_encode_len_delimited(8, frame.payload))
    if frame.log_id_new:
        parts.append(_encode_len_delimited(9, frame.log_id_new.encode("utf-8")))
    return b"".join(parts)


def _skip_field(data: bytes, pos: int, wire_type: int) -> int:
    if wire_type == 0:
        _, pos = _decode_varint(data, pos)
        return pos
    if wire_type == 1:
        return pos + 8
    if wire_type == 2:
        length, pos = _decode_varint(data, pos)
        return pos + length
    if wire_type == 5:
        return pos + 4
    raise ValueError(f"unsupported protobuf wire type: {wire_type}")


def decode_frame(data: bytes) -> Frame:
    """解码 pbbp2.Frame 二进制字节流。"""
    frame = Frame()
    pos = 0
    n = len(data)
    while pos < n:
        tag, pos = _decode_varint(data, pos)
        field_num = tag >> 3
        wire_type = tag & 0x7
        if wire_type == 0:
            val, pos = _decode_varint(data, pos)
            if field_num == 1:
                frame.seq_id = val
            elif field_num == 2:
                frame.log_id = val
            elif field_num == 3:
                frame.service = val
            elif field_num == 4:
                frame.method = val
        elif wire_type == 2:
            length, pos = _decode_varint(data, pos)
            chunk = data[pos : pos + length]
            pos += length
            if field_num == 5:
                frame.headers.append(_decode_header(chunk))
            elif field_num == 6:
                frame.payload_encoding = chunk.decode("utf-8")
            elif field_num == 7:
                frame.payload_type = chunk.decode("utf-8")
            elif field_num == 8:
                frame.payload = chunk
            elif field_num == 9:
                frame.log_id_new = chunk.decode("utf-8")
        else:
            pos = _skip_field(data, pos, wire_type)
    return frame


def _dict_to_namespace(obj: Any) -> Any:
    if isinstance(obj, dict):
        return SimpleNamespace(**{k: _dict_to_namespace(v) for k, v in obj.items()})
    if isinstance(obj, list):
        return [_dict_to_namespace(item) for item in obj]
    return obj


# ── REST：tenant_access_token 缓存 + 发消息 ──────────────────────────────────

_token_lock = threading.Lock()
_token_cache: dict[tuple[str, str], tuple[str, float]] = {}


def clear_token_cache() -> None:
    with _token_lock:
        _token_cache.clear()


def get_tenant_access_token(app_id: str, app_secret: str, *, force_refresh: bool = False) -> str:
    key = (app_id, app_secret)
    now = time.monotonic()
    if not force_refresh:
        with _token_lock:
            cached = _token_cache.get(key)
            if cached and cached[1] > now:
                return cached[0]

    with httpx.Client(timeout=10.0) as client:
        resp = client.post(_TOKEN_URL, json={"app_id": app_id, "app_secret": app_secret})
    data = resp.json()
    if resp.status_code != 200 or data.get("code") != 0:
        raise FeishuClientError(f"获取飞书 token 失败：{data.get('msg') or resp.status_code}")

    token = str(data["tenant_access_token"])
    expire = int(data.get("expire", 7200))
    # 提前 5 分钟过期刷新
    ttl = max(30, expire - 300)
    with _token_lock:
        _token_cache[key] = (token, time.monotonic() + ttl)
    return token


def send_message(
    app_id: str,
    app_secret: str,
    open_id: str,
    msg_type: str,
    content: dict[str, Any],
) -> tuple[bool, str]:
    """调用飞书 im/v1/messages 发送单聊消息，token 过期时自动刷新重试一次。"""
    payload = {
        "receive_id": open_id,
        "msg_type": msg_type,
        "content": json.dumps(content, ensure_ascii=False),
    }
    for attempt in range(2):
        token = get_tenant_access_token(app_id, app_secret, force_refresh=(attempt == 1))
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                _SEND_MSG_URL,
                params={"receive_id_type": "open_id"},
                headers={"Authorization": f"Bearer {token}"},
                json=payload,
            )
        data = resp.json()
        code = data.get("code")
        if resp.status_code == 200 and code == 0:
            return True, ""
        if attempt == 0 and code in _TOKEN_EXPIRED_CODES:
            continue
        return False, str(data.get("msg") or f"http {resp.status_code}")
    return False, "token refresh retry exhausted"


# ── WS 长连接客户端 ──────────────────────────────────────────────────────────


def _ws_connect_kwargs() -> dict[str, Any]:
    """websockets 15 默认读取系统代理，显式 proxy=None 保持与官方 SDK 一致的直连行为。"""
    params = inspect.signature(websockets.connect).parameters
    return {"proxy": None} if "proxy" in params else {}


def _check_handshake_error(exc: Exception) -> None:
    """分析 WS 握手失败响应头：403 或 514+1000040350 抛不可重试错误。"""
    headers = getattr(exc, "headers", None)
    if headers is None:
        response = getattr(exc, "response", None)
        headers = getattr(response, "headers", None) if response is not None else None
    if headers is None:
        return
    raw_code = headers.get(_HEADER_HANDSHAKE_STATUS)
    msg = headers.get(_HEADER_HANDSHAKE_MSG) or str(exc)
    if raw_code is None:
        return
    code = int(raw_code)
    if code == _CODE_FORBIDDEN:
        raise FeishuClientError(f"飞书 WS 握手被拒 ({code}): {msg}")
    if code == _CODE_AUTH_FAILED:
        raw_auth = headers.get(_HEADER_HANDSHAKE_AUTH_ERRCODE)
        if raw_auth is not None and int(raw_auth) == _CODE_EXCEED_CONN_LIMIT:
            raise FeishuClientError(f"飞书 WS 连接数超限 ({code}): {msg}")


class FeishuWsClient:
    """极简飞书长连接客户端（独立 asyncio loop，支持 stop_event 优雅退出）。"""

    def __init__(
        self,
        app_id: str,
        app_secret: str,
        on_message: Callable[[SimpleNamespace], None],
        *,
        domain: str = _FEISHU_DOMAIN,
        stop_event: threading.Event | None = None,
    ) -> None:
        self._app_id = app_id
        self._app_secret = app_secret
        self._on_message = on_message
        self._domain = domain.rstrip("/")
        self._stop_event = stop_event or threading.Event()

        self._ping_interval = 120.0
        self._reconnect_interval = 120.0
        self._reconnect_nonce = 30.0
        self._reconnect_count = -1

        # 分片重组缓存：message_id -> (expire_monotonic, total, parts_list)
        self._chunks: dict[str, tuple[float, int, list[bytes | None]]] = {}
        self._service_id = 0

    def _apply_config(self, cfg: dict[str, Any] | None) -> None:
        if not cfg:
            return
        if "PingInterval" in cfg and cfg["PingInterval"]:
            self._ping_interval = float(cfg["PingInterval"])
        if "ReconnectInterval" in cfg and cfg["ReconnectInterval"]:
            self._reconnect_interval = float(cfg["ReconnectInterval"])
        if "ReconnectNonce" in cfg and cfg["ReconnectNonce"] is not None:
            self._reconnect_nonce = float(cfg["ReconnectNonce"])
        if "ReconnectCount" in cfg and cfg["ReconnectCount"] is not None:
            self._reconnect_count = int(cfg["ReconnectCount"])

    def _fetch_endpoint(self) -> str:
        if not self._app_id or not self._app_secret:
            raise FeishuClientError("缺少飞书 app_id 或 app_secret")
        url = f"{self._domain}{_ENDPOINT_URI}"
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                url,
                headers={"locale": "zh"},
                json={"AppID": self._app_id, "AppSecret": self._app_secret},
            )
        if resp.status_code != 200:
            raise RuntimeError(f"endpoint HTTP {resp.status_code}")
        payload = resp.json()
        code = payload.get("code")
        if code == _CODE_OK:
            pass
        elif code in (_CODE_SYSTEM_BUSY, _CODE_INTERNAL_ERROR):
            raise RuntimeError(f"飞书服务繁忙 ({code}): {payload.get('msg', '')}")
        else:
            raise FeishuClientError(f"飞书 WS 鉴权失败 ({code}): {payload.get('msg', '')}")
        data = payload.get("data") or {}
        self._apply_config(data.get("ClientConfig"))
        ws_url = data.get("URL")
        if not ws_url:
            raise RuntimeError("飞书 endpoint 未返回 WS URL")
        return str(ws_url)

    def _combine_chunks(self, msg_id: str, total: int, seq: int, payload: bytes) -> bytes | None:
        now = time.monotonic()
        expired = [k for k, (exp, _, _) in self._chunks.items() if exp <= now]
        for k in expired:
            self._chunks.pop(k, None)

        entry = self._chunks.get(msg_id)
        if entry is None or entry[1] != total:
            parts: list[bytes | None] = [None] * total
            entry = (now + _CHUNK_TTL_SECONDS, total, parts)
            self._chunks[msg_id] = entry
        _, _, parts = entry
        if 0 <= seq < total:
            parts[seq] = payload
        if all(p is not None for p in parts):
            self._chunks.pop(msg_id, None)
            return b"".join(p for p in parts if p is not None)
        return None

    def _build_ack_frame(self, frame: Frame, code: int, biz_rt_ms: int, data: Any = None) -> bytes:
        resp_body: dict[str, Any] = {"code": code}
        if data is not None:
            resp_body["data"] = base64.b64encode(
                json.dumps(data, ensure_ascii=False).encode("utf-8")
            ).decode("ascii")
        ack = Frame(
            seq_id=frame.seq_id,
            log_id=frame.log_id,
            service=frame.service,
            method=frame.method,
            headers=[*frame.headers, (_HEADER_BIZ_RT, str(biz_rt_ms))],
            payload_encoding=frame.payload_encoding,
            payload_type=frame.payload_type,
            payload=json.dumps(resp_body, ensure_ascii=False).encode("utf-8"),
            log_id_new=frame.log_id_new,
        )
        return encode_frame(ack)

    def _dispatch_event_payload(self, payload: bytes) -> None:
        body = json.loads(payload.decode("utf-8"))
        event_type = (body.get("header") or {}).get("event_type", "")
        if event_type in _IGNORED_EVENT_TYPES:
            return
        if event_type == "im.message.receive_v1":
            self._on_message(_dict_to_namespace(body))
        else:
            logger.debug("[feishu-ws] 忽略未订阅事件：%s", event_type)

    async def _handle_raw_message(self, ws: Any, raw: bytes) -> None:
        frame = decode_frame(raw)
        if frame.method == _FRAME_CONTROL:
            msg_type = frame.get_header(_HEADER_TYPE)
            if msg_type == "pong" and frame.payload:
                try:
                    self._apply_config(json.loads(frame.payload.decode("utf-8")))
                except Exception:
                    logger.debug("[feishu-ws] 解析 pong ClientConfig 失败", exc_info=True)
            return

        if frame.method != _FRAME_DATA:
            return

        msg_type = frame.get_header(_HEADER_TYPE)
        if msg_type != "event":
            return

        msg_id = frame.get_header(_HEADER_MESSAGE_ID)
        total = int(frame.get_header(_HEADER_SUM, "1") or "1")
        seq = int(frame.get_header(_HEADER_SEQ, "0") or "0")
        payload = frame.payload
        if total > 1:
            combined = self._combine_chunks(msg_id, total, seq, payload)
            if combined is None:
                return
            payload = combined

        start = int(round(time.time() * 1000))
        code = 200
        try:
            self._dispatch_event_payload(payload)
        except Exception:
            logger.exception("[feishu-ws] 处理事件失败（message_id=%s）", msg_id)
            code = 500
        biz_rt = max(0, int(round(time.time() * 1000)) - start)
        await ws.send(self._build_ack_frame(frame, code, biz_rt))

    async def _ping_loop(self, ws: Any) -> None:
        while not self._stop_event.is_set():
            try:
                ping = Frame(
                    seq_id=0,
                    log_id=0,
                    service=self._service_id,
                    method=_FRAME_CONTROL,
                    headers=[(_HEADER_TYPE, "ping")],
                )
                await ws.send(encode_frame(ping))
            except Exception:
                return
            await asyncio.sleep(max(5.0, self._ping_interval))

    async def _stop_watcher(self, ws: Any) -> None:
        while not self._stop_event.is_set():
            await asyncio.sleep(0.5)
        await ws.close()

    async def _run_once(self) -> None:
        ws_url = await asyncio.to_thread(self._fetch_endpoint)
        q = parse_qs(urlparse(ws_url).query)
        self._service_id = int(q.get("service_id", ["0"])[0] or "0")

        async with websockets.connect(ws_url, **_ws_connect_kwargs()) as ws:
            logger.info("[feishu-ws] 已连接飞书长连接网关")
            ping_task = asyncio.create_task(self._ping_loop(ws))
            stop_task = asyncio.create_task(self._stop_watcher(ws))
            try:
                async for msg in ws:
                    if isinstance(msg, bytes):
                        await self._handle_raw_message(ws, msg)
                    if self._stop_event.is_set():
                        break
            finally:
                ping_task.cancel()
                stop_task.cancel()
                await asyncio.gather(ping_task, stop_task, return_exceptions=True)

    async def _run_forever(self) -> None:
        attempts = 0
        while not self._stop_event.is_set():
            try:
                await self._run_once()
                if self._stop_event.is_set():
                    return
            except FeishuClientError:
                raise
            except Exception as exc:
                _check_handshake_error(exc)
                if self._stop_event.is_set():
                    return
                logger.warning("[feishu-ws] 连接断开，准备重连：%s", exc)
                if self._reconnect_count >= 0 and attempts >= self._reconnect_count:
                    raise
                attempts += 1
                delay = (
                    random.random() * self._reconnect_nonce
                    if attempts == 1 and self._reconnect_nonce > 0
                    else self._reconnect_interval
                )
                end_at = time.monotonic() + max(0.5, delay)
                while not self._stop_event.is_set() and time.monotonic() < end_at:
                    await asyncio.sleep(min(0.5, max(0.05, end_at - time.monotonic())))

    def start(self) -> None:
        asyncio.run(self._run_forever())
