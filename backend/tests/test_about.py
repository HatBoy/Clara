"""关于页检查更新测试（routers/about.py + services/update_check.py）。

备份导出/恢复用例已于 2026-11-14 同步备份迁至 tests/test_sync.py（端点
迁 /api/sync/*；service 层 services/backup.py 不变）。
"""

import pytest

from services import update_check


# —— 检查更新（services/update_check.py；网络替身 _fetch_release，零真实外呼）——


def test_update_check_ok(monkeypatch):
    monkeypatch.setattr(
        update_check, "_fetch_release", lambda: (200, {"tag_name": "v1.0.1", "html_url": "u"})
    )
    out = update_check.latest_release()
    assert out == {"available": True, "tag": "v1.0.1", "html_url": "u"}


def test_update_check_404_is_expected_state(monkeypatch):
    """仓库未上传 / 无 Release——预期态而非错误。"""
    monkeypatch.setattr(update_check, "_fetch_release", lambda: (404, {}))
    out = update_check.latest_release()
    assert out["available"] is False
    assert "暂无发布" in out["reason"]


def test_update_check_network_error(monkeypatch):
    import httpx

    def boom():
        raise httpx.ConnectError("网络不可达（测试注入）")

    monkeypatch.setattr(update_check, "_fetch_release", boom)
    out = update_check.latest_release()
    assert out["available"] is False
    assert "网络" in out["reason"]


def test_update_check_missing_tag(monkeypatch):
    monkeypatch.setattr(update_check, "_fetch_release", lambda: (200, {"html_url": "u"}))
    out = update_check.latest_release()
    assert out["available"] is False
    assert "版本号" in out["reason"]


def test_update_check_caches_success_for_30_minutes(fresh_db, monkeypatch, client):
    from datetime import datetime, timedelta
    from services import local_cache

    base = datetime(2026, 12, 22, 10, 0, 0)
    monkeypatch.setattr(local_cache, "now", lambda: base)
    calls = 0

    def fake_fetch():
        nonlocal calls
        calls += 1
        return (200, {"tag_name": f"v1.0.{calls}", "html_url": f"https://example.com/{calls}"})

    monkeypatch.setattr(update_check, "_fetch_release", fake_fetch)

    first = client.get("/api/about/latest-release").json()
    assert first == {
        "available": True,
        "tag": "v1.0.1",
        "html_url": "https://example.com/1",
        "reason": None,
    }
    assert calls == 1

    # 29 分钟内复用本地缓存，零新增外呼
    monkeypatch.setattr(local_cache, "now", lambda: base + timedelta(minutes=29))
    second = client.get("/api/about/latest-release").json()
    assert second == first
    assert calls == 1

    # 满 30 分钟后过期重拉
    monkeypatch.setattr(local_cache, "now", lambda: base + timedelta(minutes=30))
    third = client.get("/api/about/latest-release").json()
    assert third == {
        "available": True,
        "tag": "v1.0.2",
        "html_url": "https://example.com/2",
        "reason": None,
    }
    assert calls == 2


def test_update_check_failures_are_not_cached(fresh_db, monkeypatch):
    from datetime import datetime
    import httpx
    from services import local_cache

    monkeypatch.setattr(local_cache, "now", lambda: datetime(2026, 12, 22, 10, 0, 0))

    outcomes = [
        httpx.ConnectError("网络不可达"),
        (404, {}),
        (500, {}),
        (200, {"html_url": "missing-tag"}),
        (200, {"tag_name": "v2.0.0", "html_url": "https://example.com/v2"}),
    ]
    calls = 0

    def fake_fetch():
        nonlocal calls
        item = outcomes[calls]
        calls += 1
        if isinstance(item, Exception):
            raise item
        return item

    monkeypatch.setattr(update_check, "_fetch_release", fake_fetch)

    assert update_check.latest_release()["available"] is False
    assert update_check.latest_release()["available"] is False
    assert update_check.latest_release()["available"] is False
    assert update_check.latest_release()["available"] is False
    # 前四次失败均未缓存，第五次成功重试
    assert update_check.latest_release() == {
        "available": True,
        "tag": "v2.0.0",
        "html_url": "https://example.com/v2",
    }
    assert calls == 5
