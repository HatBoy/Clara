"""统一本地缓存服务与同步排除守卫测试。"""

from datetime import datetime, timedelta

from sqlalchemy import select

from models import LocalCacheEntry
from services import local_cache, sync_engine


def test_set_get_and_overwrite(fresh_db, monkeypatch):
    from conftest import TestingSessionLocal

    t1 = datetime(2026, 12, 22, 10, 0, 0)
    t2 = datetime(2026, 12, 22, 10, 30, 0)
    monkeypatch.setattr(local_cache, "now", lambda: t1)

    with TestingSessionLocal() as db:
        assert local_cache.get_cached(db, "k1") is None
        ts = local_cache.set_cached(db, "k1", {"text": "first"}, ttl_seconds=3600)
        assert ts == t1
        hit = local_cache.get_cached(db, "k1")
        assert hit == ({"text": "first"}, t1)

    monkeypatch.setattr(local_cache, "now", lambda: t2)
    with TestingSessionLocal() as db:
        ts2 = local_cache.set_cached(db, "k1", {"text": "second"}, ttl_seconds=3600)
        assert ts2 == t2
        assert local_cache.get_cached(db, "k1") == ({"text": "second"}, t2)


def test_ttl_expiry_lazy_deletes_row(fresh_db, monkeypatch):
    from conftest import TestingSessionLocal

    base = datetime(2026, 12, 22, 10, 0, 0)
    monkeypatch.setattr(local_cache, "now", lambda: base)
    with TestingSessionLocal() as db:
        local_cache.set_cached(db, "ttl:key", {"v": 1}, ttl_seconds=60)

    monkeypatch.setattr(local_cache, "now", lambda: base + timedelta(seconds=60))
    with TestingSessionLocal() as db:
        assert local_cache.get_cached(db, "ttl:key") is None
        row = db.scalar(select(LocalCacheEntry).where(LocalCacheEntry.key == "ttl:key"))
        assert row is None


def test_same_day_expiry_lazy_deletes_across_midnight(fresh_db, monkeypatch):
    from conftest import TestingSessionLocal

    late = datetime(2026, 12, 22, 23, 30, 0)
    monkeypatch.setattr(local_cache, "now", lambda: late)
    with TestingSessionLocal() as db:
        local_cache.set_cached(db, "day:key", {"v": 1}, ttl_seconds=4 * 3600)

    # 跨零点但未满 4 小时：same_day=True 必须失效并惰性删除
    next_day = datetime(2026, 12, 23, 0, 5, 0)
    monkeypatch.setattr(local_cache, "now", lambda: next_day)
    with TestingSessionLocal() as db:
        assert local_cache.get_cached(db, "day:key", same_day=False) == ({"v": 1}, late)
        assert local_cache.get_cached(db, "day:key", same_day=True) is None
        assert db.scalar(select(LocalCacheEntry).where(LocalCacheEntry.key == "day:key")) is None


def test_delete_single_prefix_and_purge_expired(fresh_db, monkeypatch):
    from conftest import TestingSessionLocal

    base = datetime(2026, 12, 22, 10, 0, 0)
    monkeypatch.setattr(local_cache, "now", lambda: base)
    with TestingSessionLocal() as db:
        local_cache.set_cached(db, "a:1", {"v": 1}, ttl_seconds=10)
        local_cache.set_cached(db, "a:2", {"v": 2}, ttl_seconds=300)
        local_cache.set_cached(db, "b:1", {"v": 3}, ttl_seconds=None)
        local_cache.set_cached(db, "a_literal:1", {"v": 4}, ttl_seconds=None)

        assert local_cache.delete_cached(db, "b:1") is True
        assert local_cache.delete_cached(db, "missing") is False

        # 前缀删除应转义 _ 通配符，不误删 a_literal:1
        deleted = local_cache.delete_prefix(db, "a:")
        assert deleted == 2
        assert local_cache.get_cached(db, "a_literal:1") is not None

        # 重新放一个已过期键与一个未过期键
        local_cache.set_cached(db, "exp:old", {"v": 5}, ttl_seconds=30)
        local_cache.set_cached(db, "exp:live", {"v": 6}, ttl_seconds=600)

    monkeypatch.setattr(local_cache, "now", lambda: base + timedelta(seconds=60))
    with TestingSessionLocal() as db:
        purged = local_cache.purge_expired(db)
        assert purged == 1
        assert local_cache.get_cached(db, "exp:live") is not None
        assert local_cache.get_cached(db, "a_literal:1") is not None


def test_local_cache_excluded_from_sync_and_dirty_tracking(fresh_db):
    from conftest import TestingSessionLocal

    assert "local_cache" in sync_engine.SYNC_EXCLUDED_TABLES
    assert "local_cache" not in sync_engine.SYNC_TABLES

    sync_engine.register_dirty_hook()
    sync_engine.take_dirty_tables()
    with TestingSessionLocal() as db:
        local_cache.set_cached(db, "sync:guard", {"ok": True}, ttl_seconds=60)
        # ORM flush 同样不应将 local_cache 标脏
        db.add(LocalCacheEntry(key="sync:orm", payload={"ok": True}, updated_at=datetime.now()))
        db.commit()
    assert "local_cache" not in sync_engine.peek_dirty_tables()
