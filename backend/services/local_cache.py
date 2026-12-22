"""统一本地缓存服务（仅本机有效，SQLite `local_cache` 表承载）。

提供单一可替换时钟接缝 `now()` 便于零等待测试；支持按 key 读写 JSON 载荷与
真实更新时间、TTL 过期惰性删除、可选跨自然日失效、单键/前缀删除及过期行清理。
本表已加入 `SYNC_EXCLUDED_TABLES`，写入不参与 WebDAV 同步也不触发脏表。
"""

from datetime import datetime, timedelta
import logging
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from models import LocalCacheEntry

logger = logging.getLogger(__name__)


def now() -> datetime:
    """统一时钟接缝（naive 本地时间；测试可通过 monkeypatch 替换）。"""
    return datetime.now()


def get_cached(
    db: Session,
    key: str,
    *,
    same_day: bool = False,
) -> tuple[Any, datetime] | None:
    """读取缓存项；不存在、已过 TTL 或（same_day=True 且跨自然日）时返回 None。

    过期行会在读取时惰性删除并提交，避免陈旧缓存长期滞留。
    """
    row = db.execute(
        select(LocalCacheEntry)
        .where(LocalCacheEntry.key == key)
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()
    if row is None:
        return None

    cur = now()
    expired_ttl = row.expires_at is not None and cur >= row.expires_at
    expired_day = same_day and row.updated_at.date() != cur.date()
    if expired_ttl or expired_day:
        db.execute(delete(LocalCacheEntry).where(LocalCacheEntry.key == key))
        db.commit()
        return None

    return row.payload, row.updated_at


def set_cached(
    db: Session,
    key: str,
    payload: Any,
    *,
    ttl_seconds: float | None = None,
    updated_at: datetime | None = None,
) -> datetime:
    """原子 upsert 缓存项并返回真实更新时间（naive 本地）。"""
    ts = updated_at if updated_at is not None else now()
    expires_at = (ts + timedelta(seconds=ttl_seconds)) if ttl_seconds is not None else None
    stmt = sqlite_insert(LocalCacheEntry).values(
        key=key,
        payload=payload,
        updated_at=ts,
        expires_at=expires_at,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["key"],
        set_={
            "payload": stmt.excluded.payload,
            "updated_at": stmt.excluded.updated_at,
            "expires_at": stmt.excluded.expires_at,
        },
    )
    db.execute(stmt)
    db.commit()
    return ts


def delete_cached(db: Session, key: str) -> bool:
    """删除单个缓存键；返回是否实际删除了行。"""
    res = db.execute(delete(LocalCacheEntry).where(LocalCacheEntry.key == key))
    db.commit()
    return bool(res.rowcount)


def delete_prefix(db: Session, prefix: str) -> int:
    """删除所有以 prefix 开头的缓存键；返回删除行数。"""
    res = db.execute(
        delete(LocalCacheEntry).where(
            LocalCacheEntry.key.startswith(prefix, autoescape=True)
        )
    )
    db.commit()
    count = int(res.rowcount or 0)
    if count:
        logger.info("本地缓存前缀清理：%s（删除 %d 条）", prefix, count)
    return count


def purge_expired(db: Session) -> int:
    """清理所有已过 TTL 的缓存行；返回删除行数。"""
    cur = now()
    res = db.execute(
        delete(LocalCacheEntry).where(
            LocalCacheEntry.expires_at.is_not(None),
            LocalCacheEntry.expires_at <= cur,
        )
    )
    db.commit()
    count = int(res.rowcount or 0)
    if count:
        logger.info("本地缓存过期清理：删除 %d 条", count)
    return count
