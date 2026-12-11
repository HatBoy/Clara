"""Batch 1 稳定性与数据安全专项回归测试（P0-1/P0-2/P0-3/P0-4/P1-5/P2-4）。"""

import json
import sqlite3
import zipfile
from contextlib import closing
from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from conftest import TestingSessionLocal
from database import Base, _ensure_updated_at_triggers
from models import (
    ChatChannel,
    IntegrationSettings,
    McpServer,
    MemoryRule,
    ModelProvider,
    Project,
    SyncSettings,
    Task,
)
from services import ai_data, backup, device_secrets, integrations, settings, sync_config
from services import sync_engine as se
from services import sync_merge
from services.sync_webdav import WebDavError


def _sync_zip(tmp_path, tables: dict, name="sync.zip"):
    path = tmp_path / name
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("manifest.json", json.dumps({"app": "clara-sync", "format": 1}))
        for t, rows in tables.items():
            zf.writestr(f"tables/{t}.json", json.dumps({"table": t, "rows": rows}))
    return path


def test_p0_1_restore_pauses_webdav_and_detects_pending(tmp_path, monkeypatch):
    """P0-1：prepare_restore 后 has_pending_restore=True（供退出跳过冲刷）；
    apply_pending_restore 恢复后若原启用 WebDAV，自动暂停同步防止 2s 后 LWW 反冲。"""
    monkeypatch.setattr(backup, "get_data_dir", lambda: tmp_path)
    monkeypatch.setattr(backup, "DATABASE_PATH", tmp_path / "clara.db")
    monkeypatch.setattr(se, "get_data_dir", lambda: tmp_path)
    monkeypatch.setattr(device_secrets, "get_data_dir", lambda: tmp_path)

    eng = create_engine(f"sqlite:///{tmp_path / 'clara.db'}")
    Base.metadata.create_all(eng)
    with Session(eng) as db:
        db.add(SyncSettings(id=1, webdav_enabled=True, webdav_url="https://dav.example.com",
                            webdav_username="u", device_id="dev-1"))
        db.add(Task(id="t1", title="备份点任务"))
        db.commit()
    eng.dispose()

    dest = tmp_path / "b.zip"
    backup.create_backup(str(dest))
    assert backup.has_pending_restore() is False

    backup.prepare_restore(str(dest))
    assert backup.has_pending_restore() is True
    assert backup.apply_pending_restore() is True
    assert backup.has_pending_restore() is False

    with closing(sqlite3.connect(tmp_path / "clara.db")) as conn:
        enabled, err = conn.execute(
            "SELECT webdav_enabled, last_sync_error FROM sync_settings WHERE id=1"
        ).fetchone()
    assert enabled == 0
    assert err and "已暂停同步" in err


def test_p0_2_local_restore_preserves_same_endpoint_dpapi_refs(tmp_path, monkeypatch):
    """P0-2：本机覆盖恢复保留 model_providers/integration_settings/chat_channels/mcp_servers
    同端点 DPAPI 句柄引用；端点已变更的行绝不错误沿用旧凭证。"""
    monkeypatch.setattr(backup, "get_data_dir", lambda: tmp_path)
    monkeypatch.setattr(backup, "DATABASE_PATH", tmp_path / "clara.db")
    monkeypatch.setattr(se, "get_data_dir", lambda: tmp_path)
    monkeypatch.setattr(device_secrets, "get_data_dir", lambda: tmp_path)

    eng = create_engine(f"sqlite:///{tmp_path / 'clara.db'}")
    Base.metadata.create_all(eng)
    with Session(eng) as db:
        db.add(ModelProvider(id="m1", name="主力", model_name="deepseek/flash",
                             base_url="https://api.a", api_key="sk-same-endpoint", is_active=True))
        db.add(ModelProvider(id="m2", name="换端", model_name="openai/gpt-4o",
                             base_url="https://api.old", api_key="sk-changed-endpoint"))
        db.add(IntegrationSettings(id=1, composio_api_key="comp-key-123"))
        db.add(ChatChannel(id="c1", provider="feishu", app_id="cli_a", app_secret="sec_a"))
        db.add(McpServer(id="s1", name="文档", transport="sse",
                         url="https://mcp.a", headers={"Authorization": "Bearer tok"}))
        db.commit()
    eng.dispose()

    dest = tmp_path / "b.zip"
    backup.create_backup(str(dest))

    # 模拟备份后本机把 m2 改到了不同端点，其余端点不变
    eng2 = create_engine(f"sqlite:///{tmp_path / 'clara.db'}")
    with Session(eng2) as db:
        m2 = db.get(ModelProvider, "m2")
        m2.base_url = "https://api.new"
        db.commit()
    eng2.dispose()

    backup.prepare_restore(str(dest))
    assert backup.apply_pending_restore() is True

    eng3 = create_engine(f"sqlite:///{tmp_path / 'clara.db'}")
    with Session(eng3) as db:
        assert db.get(ModelProvider, "m1").api_key == "sk-same-endpoint"
        assert db.get(ModelProvider, "m2").api_key is None  # 端点不同：拒绝继承
        assert db.get(IntegrationSettings, 1).composio_api_key == "comp-key-123"
        ch = db.get(ChatChannel, "c1")
        assert ch.app_id == "cli_a" and ch.app_secret == "sec_a"
        assert db.get(McpServer, "s1").headers == {"Authorization": "Bearer tok"}
    eng3.dispose()


def test_p0_3_merge_overwrite_protects_user_manual_memory_rules(tmp_path):
    """P0-3：合并导入 overwrite 策略绝不用旧备份或 AI 推导行覆盖本地 user_manual 锁定规则，
    且超过 120 条上限仅裁剪低置信 ai_reflect 行。"""
    now = datetime.now()
    old_ts = (now - timedelta(days=5)).isoformat()
    with TestingSessionLocal() as db:
        db.add(MemoryRule(
            id="r-manual", category="边界", content="周五下午绝对不排会（手写锁定）",
            source="user_manual", confidence=1.0, updated_at=now,
        ))
        db.commit()

    # 备份包里有同 id 的旧 ai_reflect 版本（试图降级覆盖）+ 125 条新 ai_reflect 规则
    backup_rules = [{
        "id": "r-manual", "category": "边界", "content": "旧版 AI 归纳规则",
        "source": "ai_reflect", "confidence": 0.6, "evidence": "旧证据",
        "created_at": old_ts, "updated_at": old_ts,
    }] + [{
        "id": f"r-ai-{i:03d}", "category": "其他", "content": f"AI 规则 {i}",
        "source": "ai_reflect", "confidence": round(0.1 + (i % 5) * 0.1, 2),
        "evidence": "ev", "created_at": old_ts, "updated_at": old_ts,
    } for i in range(125)]
    z = _sync_zip(tmp_path, {"memory_rules": backup_rules})

    with TestingSessionLocal() as db:
        sync_merge.apply_merge(db, str(z), "overwrite")
        db.expire_all()
        manual = db.get(MemoryRule, "r-manual")
        assert manual is not None
        assert manual.source == "user_manual"
        assert manual.content == "周五下午绝对不排会（手写锁定）"
        assert db.query(MemoryRule).count() == ai_data.MEMORY_RULES_MAX


def test_p0_4_sync_mid_push_503_does_not_resurrect_remote_delete(tmp_path, monkeypatch):
    """P0-4：阶段 2 写本地提交后、阶段 3 推送后续表遇 503 中断——纯拉取表已实时推进 Base
    快照，对端随后删除该行在下次重连同步时正常落地删除，绝不幽灵复活。"""
    monkeypatch.setattr(se, "get_data_dir", lambda: tmp_path)
    se.clear_snapshot()

    class FlakyDav:
        def __init__(self):
            self.manifest = None
            self.tables = {}
            self.fail_table = None

        def ensure_dirs(self):
            pass

        def fetch_manifest(self):
            return self.manifest

        def fetch_table(self, name):
            return self.tables.get(name)

        def push_table(self, name, payload):
            if name == self.fail_table:
                raise WebDavError("限频 503", status=503)
            self.tables[name] = payload

        def push_manifest(self, manifest, *, if_none_match=False):
            self.manifest = manifest

        def put_readme(self, content):
            pass

        def close(self):
            pass

    cfg = type("Cfg", (), {"device_id": "dev-a"})()
    dav = FlakyDav()

    # 1. 首轮建好空基线
    with TestingSessionLocal() as db:
        se.run_sync(db, dav, cfg)

    # 2. 对端在 tasks 新增两行（t-anchor 常驻 + t-remote 随后删除），同时本机在 messages 放待推脏行
    t_anchor = {
        "id": "t-anchor", "title": "常驻锚点任务", "duration_mins": None,
        "start_time": None, "end_time": None, "all_day": False,
        "recurrence_rule": None, "cancelled_dates": None, "parent_id": None,
        "original_time": None, "project_id": None, "priority": 2, "notes": None,
        "source_key": None, "source_fingerprint": None, "source_evidence": None,
        "sort_order": 0, "reschedule_count": 0, "done_at": None,
        "ever_scheduled": False, "is_deleted": False, "deleted_at": None,
        "created_at": "2026-12-10T09:00:00", "updated_at": "2026-12-10T09:00:00",
    }
    t_row = {
        **t_anchor, "id": "t-remote", "title": "对端新建后删",
        "created_at": "2026-12-10T10:00:00", "updated_at": "2026-12-10T10:00:00",
    }
    dav.tables["tasks"] = {"table": "tasks", "rows": [t_anchor, t_row]}
    dav.manifest["tables"]["tasks"] = {"sha1": se.row_codec.hash_rows([t_anchor, t_row]), "rows": 2}

    with TestingSessionLocal() as db:
        db.add(Project(id="p-local", name="本机项目", color="#112233"))
        db.commit()

    # 安排在 tasks 之后的某一待推表（或 projects 自身，由于 projects 排在 tasks 前，
    # 改在 messages 放本地脏行、让 messages 推时 503；tasks 纯拉取已先落盘 Base！）
    from models import Message
    with TestingSessionLocal() as db:
        db.add(Message(id="msg-1", role="user", content="触发后续表 503"))
        db.commit()
    dav.fail_table = "messages"

    with TestingSessionLocal() as db:
        with pytest.raises(WebDavError):
            se.run_sync(db, dav, cfg)

    # 确认两行已进本地，且 tasks 的 Base 快照已推进含 t-remote
    with TestingSessionLocal() as db:
        assert db.get(Task, "t-remote") is not None
    assert sorted(r["id"] for r in se._load_base("tasks")) == ["t-anchor", "t-remote"]

    # 3. 网络恢复前，对端删除了 t-remote（保留 t-anchor）
    dav.tables["tasks"] = {"table": "tasks", "rows": [t_anchor]}
    dav.manifest["tables"]["tasks"] = {"sha1": se.row_codec.hash_rows([t_anchor]), "rows": 1}
    dav.fail_table = None

    with TestingSessionLocal() as db:
        se.run_sync(db, dav, cfg)
        db.expire_all()
        # 关键断言：t-remote 已被正常删除，绝未幽灵复活！
        assert db.get(Task, "t-remote") is None
        assert db.get(Task, "t-anchor") is not None
    assert [r["id"] for r in dav.tables["tasks"]["rows"]] == ["t-anchor"]


def test_p1_5_singleton_get_or_create_idempotent():
    """P1-5：四张单例配置表在空库与重复调用下均原子幂等，不撞主键 409。"""
    with TestingSessionLocal() as db1, TestingSessionLocal() as db2:
        s1 = settings.get_settings(db1)
        s2 = settings.get_settings(db2)
        assert s1.id == s2.id == 1

        k1 = integrations.get_key_settings(db1)
        k2 = integrations.get_key_settings(db2)
        assert k1.id == k2.id == 1

        sc1 = sync_config.get_sync_config(db1)
        sc2 = sync_config.get_sync_config(db2)
        assert sc1.id == sc2.id == 1 and sc1.device_id == sc2.device_id

        cs1 = ai_data.get_chat_state(db1)
        cs2 = ai_data.get_chat_state(db2)
        assert cs1.id == cs2.id == 1


def test_p2_4_extra_sync_tables_updated_at_trigger(tmp_path):
    """P2-4：tasks/app_settings/memory_rules 等同步表经裸 SQL 更新漏带 updated_at 时，
    WHEN 守卫触发器自动补盖新时间戳。"""
    db_path = tmp_path / "trig.db"
    eng = create_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(eng)
    _ensure_updated_at_triggers(eng)
    with eng.begin() as conn:
        conn.execute(text(
            "INSERT INTO tasks (id, title, all_day, priority, sort_order, reschedule_count, "
            "ever_scheduled, is_deleted, created_at, updated_at) "
            "VALUES ('t1', '旧标题', 0, 2, 0, 0, 0, 0, '2020-01-01 00:00:00', '2020-01-01 00:00:00')"
        ))
        conn.execute(text("UPDATE tasks SET title='新标题' WHERE id='t1'"))
        ua = conn.execute(text("SELECT updated_at FROM tasks WHERE id='t1'")).scalar()
    eng.dispose()
    assert ua != "2020-01-01 00:00:00"
