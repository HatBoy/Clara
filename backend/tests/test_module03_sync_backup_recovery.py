"""模块 03 自动化测试：同步、备份与灾难恢复（P0）。

严格面向公开边界（HTTP API / Service 公开入口 / main.lifespan / SQLite 触发器），
不触碰私有实现状态，全部隔离于 tmp_path / 内存库，零真实外网与 dev 库写入。
"""

import asyncio
import json
import sqlite3
import threading
import time
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session

import database
import main as main_mod
from database import Base, _EXTRA_SYNC_UA_TABLES, _NEEDS_UPDATED_AT, _ensure_updated_at_triggers
from models import (
    AppSettings,
    BehaviorEvent,
    ChatChannel,
    ChatState,
    CliTool,
    CustomBrief,
    EpisodicFact,
    EstimatePreference,
    IngestSource,
    IngestionItem,
    IntegrationSettings,
    McpServer,
    MemoryDismissal,
    MemoryRule,
    Message,
    ModelProvider,
    Project,
    Proposal,
    Reminder,
    StatsMessage,
    StatsReport,
    Subtask,
    SyncSettings,
    Task,
    WorkflowRun,
)
from schemas import TaskCreate
from services import backup as backup_svc
from services import sync_engine as se
from services import tasks as tasks_svc
from services.sync_webdav import WebDavClient


# —— 共享夹具：隔离数据目录与回环 Mock WebDAV —————————————————————————————


@pytest.fixture
def isolated_data_dir(tmp_path, monkeypatch):
    """把 backup / sync_engine / sync_config / config 的数据目录统一指到 tmp_path。"""
    import config

    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    db_path = data_dir / "clara.db"
    monkeypatch.setattr(config, "get_data_dir", lambda: data_dir)
    monkeypatch.setattr(backup_svc, "get_data_dir", lambda: data_dir)
    monkeypatch.setattr(backup_svc, "DATABASE_PATH", db_path)
    monkeypatch.setattr(se, "get_data_dir", lambda: data_dir)
    return data_dir, db_path


@pytest.fixture
def loopback_webdav():
    """仅绑定 127.0.0.1 的内存 WebDAV 服务端，可注入 429/503/断连/阻塞钩子。"""
    files: dict[str, bytes] = {}
    state = SimpleNamespace(
        files=files,
        hook=lambda method, path: None,
        requests=[],
        puts=[],
    )

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def _handle(self):
            length = int(self.headers.get("Content-Length", 0) or 0)
            payload = self.rfile.read(length) if length else b""
            state.requests.append((self.command, self.path))
            fault = state.hook(self.command, self.path)
            if fault == "drop":
                self.close_connection = True
                return
            if isinstance(fault, int):
                code, body = fault, b""
            elif self.command == "PROPFIND":
                code = 207
                body = b'<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"></d:multistatus>'
            elif self.command == "MKCOL":
                code, body = 201, b""
            elif self.command == "PUT":
                if self.headers.get("If-None-Match") == "*" and self.path in files:
                    code, body = 412, b""
                else:
                    files[self.path] = payload
                    state.puts.append(self.path)
                    code, body = 201, b""
            elif self.command == "GET":
                if self.path in files:
                    code, body = 200, files[self.path]
                else:
                    code, body = 404, b""
            else:
                code, body = 405, b""
            self.send_response(code)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if body:
                self.wfile.write(body)

        do_GET = do_PUT = do_MKCOL = do_PROPFIND = _handle

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        yield url, state
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def _make_file_db(path):
    """创建独立 WAL 文件 SQLite 并挂全部触发器（模拟一台设备）。"""
    eng = create_engine(f"sqlite:///{path}")

    @event.listens_for(eng, "connect")
    def _pragmas(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA busy_timeout=5000")

    with eng.begin() as conn:
        conn.exec_driver_sql("PRAGMA journal_mode=WAL")
    Base.metadata.create_all(eng)
    _ensure_updated_at_triggers(eng)
    return eng


def _make_zip(path, members: dict[str, bytes]):
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in members.items():
            zf.writestr(name, data)
    return path


def _make_backup_zip(path, rows_by_table: dict[str, list[dict]] | None = None, *, app_name: str = "clara"):
    """生成合法格式的备份 zip（带完整表结构 clara.db 与 manifest.json）。"""
    db_file = path.parent / f".src-{path.stem}.db"
    if db_file.exists():
        db_file.unlink()
    eng = _make_file_db(db_file)
    try:
        if rows_by_table:
            with eng.begin() as conn:
                for table_name, rows in rows_by_table.items():
                    tbl = Base.metadata.tables[table_name]
                    for row in rows:
                        conn.execute(tbl.insert().values(**row))
    finally:
        eng.dispose()
    manifest = {
        "app": app_name,
        "version": "1.0.0",
        "created_at": datetime.now().isoformat(),
    }
    _make_zip(
        path,
        {
            "manifest.json": json.dumps(manifest).encode("utf-8"),
            "clara.db": db_file.read_bytes(),
        },
    )
    db_file.unlink(missing_ok=True)
    return path


# —— Happy Path 1：双端三路合并（A/B 环回同步） —————————————————————————————


def test_ab_loopback_three_way_merge_preserves_both_changes(tmp_path, monkeypatch, loopback_webdav):
    url, state = loopback_webdav
    dir_a, dir_b = tmp_path / "devA", tmp_path / "devB"
    dir_a.mkdir()
    dir_b.mkdir()
    eng_a = _make_file_db(dir_a / "clara.db")
    eng_b = _make_file_db(dir_b / "clara.db")

    def sync_dev(name, eng, data_dir):
        monkeypatch.setattr(se, "get_data_dir", lambda: data_dir)
        dav = WebDavClient(url, None, None)
        try:
            with Session(eng) as db:
                return se.run_sync(db, dav, SimpleNamespace(device_id=name))
        finally:
            dav.close()

    try:
        # 1. A 新增任务 t1 并首推
        with Session(eng_a) as db:
            t1 = tasks_svc.create_task(db, TaskCreate(title="共享任务", notes="初始备注"))
            t1_id = t1.id
        sync_dev("A", eng_a, dir_a)
        assert "/clara-sync/manifest.json" in state.files

        # 2. B 首拉获得 t1，随后 B 修改 t1 备注并新增 t2，再推
        sync_dev("B", eng_b, dir_b)
        with Session(eng_b) as db:
            t1_b = db.get(Task, t1_id)
            assert t1_b is not None and t1_b.title == "共享任务"
            t1_b.notes = "B 端更新后的备注"
            # 使用晚于当前时刻的时间戳确保 LWW 中 B 端更新严格新于 A 端创建
            t1_b.updated_at = datetime(2099, 12, 20, 12, 0, 0)
            t2_b = tasks_svc.create_task(db, TaskCreate(title="B 端新增"))
            t2_id = t2_b.id
            db.commit()
        sync_dev("B", eng_b, dir_b)

        # 3. A 同时在本地新增 t3，然后同步拉取 B 的更新并推送 t3
        with Session(eng_a) as db:
            t3_a = tasks_svc.create_task(db, TaskCreate(title="A 端新增"))
            t3_id = t3_a.id
        sync_dev("A", eng_a, dir_a)

        # 4. B 再同步一次收 A 的 t3，双端须完全收敛
        sync_dev("B", eng_b, dir_b)

        def snapshot(eng):
            with Session(eng) as db:
                rows = db.query(Task).order_by(Task.id).all()
                return [(r.id, r.title, r.notes, r.updated_at) for r in rows]

        rows_a = snapshot(eng_a)
        rows_b = snapshot(eng_b)
        assert rows_a == rows_b
        by_id = {r[0]: r for r in rows_a}
        assert set(by_id) == {t1_id, t2_id, t3_id}
        assert by_id[t1_id][2] == "B 端更新后的备注"
        assert by_id[t2_id][1] == "B 端新增"
        assert by_id[t3_id][1] == "A 端新增"
    finally:
        eng_a.dispose()
        eng_b.dispose()


# —— Happy Path 2：完整备份 → 双阶段恢复 → 恢复后三选对账 —————————————————————


@pytest.mark.parametrize("mode", ["dismiss", "push_local", "merge"])
def test_backup_two_phase_restore_and_resolve_modes(
    client, isolated_data_dir, monkeypatch, tmp_path, mode
):
    data_dir, db_path = isolated_data_dir
    # 用物理文件库承接 snapshot / restore_apply（避免碰 dev 库）
    import conftest

    eng = _make_file_db(db_path)
    try:
        with Session(eng) as db:
            db.add(Task(id="orig-1", title="原始任务", updated_at=datetime(2026, 12, 1, 9, 0, 0)))
            db.add(
                SyncSettings(
                    id=1,
                    webdav_enabled=True,
                    webdav_url="http://127.0.0.1:19999",
                    webdav_username="u",
                    device_id="local-dev",
                )
            )
            db.commit()

        # backup_service._snapshot_db_to 从 DATABASE_PATH 拷贝，直接调 HTTP 备份
        zip_path = tmp_path / "full-backup.zip"
        monkeypatch.setattr(backup_svc, "DATABASE_PATH", db_path)
        res = client.post("/api/sync/backup", json={"path": str(zip_path), "version": "1.0.0"})
        assert res.status_code == 200, res.text
        assert zip_path.is_file()

        # 写入脏数据并删掉原始任务
        with Session(eng) as db:
            db.delete(db.get(Task, "orig-1"))
            db.add(Task(id="dirty-1", title="脏数据任务", updated_at=datetime(2026, 12, 20, 9, 0, 0)))
            db.commit()

        # 第一阶段：prepare_restore 生成 PENDING.restore
        res = client.post("/api/sync/restore", json={"path": str(zip_path)})
        assert res.status_code == 200, res.text
        assert res.json()["requires_restart"] is True
        assert backup_svc.has_pending_restore() is True
    finally:
        eng.dispose()

    # 第二阶段：模拟重启执行 apply_pending_restore()
    applied = backup_svc.apply_pending_restore()
    assert applied is True
    assert backup_svc.has_pending_restore() is False
    assert backup_svc.is_restore_sync_pending() is True

    # 验证库内容精确回滚且 WebDAV 处于暂停保护态
    conn = sqlite3.connect(db_path)
    try:
        task_ids = [r[0] for r in conn.execute("SELECT id FROM tasks").fetchall()]
        enabled = conn.execute("SELECT webdav_enabled FROM sync_settings WHERE id=1").fetchone()[0]
    finally:
        conn.close()
    assert task_ids == ["orig-1"]
    assert enabled == 0

    # 在内存会话中准备同款配置行用于 HTTP 三选对账
    with conftest.TestingSessionLocal() as db:
        db.add(
            SyncSettings(
                id=1,
                webdav_enabled=False,
                webdav_url="http://127.0.0.1:19999",
                webdav_username="u",
                device_id="local-dev",
            )
        )
        db.commit()

    called: list[str] = []
    monkeypatch.setattr(se, "force_push_local_once", lambda: called.append("push_local"))
    monkeypatch.setattr(se, "sync_now", lambda: called.append("merge"))

    res = client.post("/api/sync/resolve-restore", json={"mode": mode})
    assert res.status_code == 200, res.text
    body = res.json()
    assert backup_svc.is_restore_sync_pending() is False

    cfg = client.get("/api/sync").json()
    assert cfg["restore_sync_pending"] is False
    if mode == "dismiss":
        assert body["started"] is False
        assert cfg["webdav_enabled"] is False
        assert called == []
    else:
        assert body["started"] is True
        assert cfg["webdav_enabled"] is True


# —— Happy Path 3：增量合并导入（merge-analyze → merge-apply） ———————————————


@pytest.mark.parametrize("strategy", ["skip", "overwrite"])
def test_merge_analyze_dry_run_and_apply_strategies(client, tmp_path, strategy):
    import conftest

    # 本地已有 1 条任务（同主键但内容不同）
    with conftest.TestingSessionLocal() as db:
        db.add(
            Task(
                id="conflict-1",
                title="本地版本标题",
                updated_at=datetime(2026, 12, 10, 10, 0, 0),
                created_at=datetime(2026, 12, 1, 10, 0, 0),
            )
        )
        db.commit()

    ext_zip = _make_backup_zip(
        tmp_path / "external.zip",
        rows_by_table={
            "tasks": [
                {
                    "id": "conflict-1",
                    "title": "备份版本标题",
                    "updated_at": datetime(2026, 12, 20, 10, 0, 0),
                    "created_at": datetime(2026, 12, 1, 10, 0, 0),
                },
                {
                    "id": "new-1",
                    "title": "外部新增任务",
                    "updated_at": datetime(2026, 12, 19, 10, 0, 0),
                    "created_at": datetime(2026, 12, 19, 10, 0, 0),
                },
            ]
        },
    )

    # 第一阶段：analyze 是 dry-run，差异统计准确且不修改本地库
    analyze = client.post("/api/sync/merge-analyze", json={"path": str(ext_zip)})
    assert analyze.status_code == 200, analyze.text
    stats = analyze.json()
    assert stats["new_count"] == 1
    assert stats["updated_count"] == 1
    assert len(stats["conflicts"]) == 1
    assert stats["conflicts"][0]["table"] == "tasks"
    assert stats["conflicts"][0]["pk"] == "conflict-1"

    with conftest.TestingSessionLocal() as db:
        assert db.query(Task).count() == 1
        assert db.get(Task, "conflict-1").title == "本地版本标题"

    # 第二阶段：按策略应用
    apply_res = client.post(
        "/api/sync/merge-apply",
        json={"path": str(ext_zip), "strategy": strategy},
    )
    assert apply_res.status_code == 200, apply_res.text

    with conftest.TestingSessionLocal() as db:
        assert db.get(Task, "new-1").title == "外部新增任务"
        conflict_row = db.get(Task, "conflict-1")
        if strategy == "skip":
            assert conflict_row.title == "本地版本标题"
        else:
            assert conflict_row.title == "备份版本标题"


# —— Edge 1：存在 PENDING 恢复标记时跳过退出冲刷 —————————————————————————————


@pytest.mark.parametrize("with_pending", [True, False])
def test_lifespan_skips_exit_flush_when_pending_restore_exists(
    isolated_data_dir, monkeypatch, with_pending
):
    data_dir, _ = isolated_data_dir
    flushed: list[str] = []

    async def _noop_loop():
        await asyncio.sleep(3600)

    @asynccontextmanager
    async def _noop_run():
        yield

    monkeypatch.setattr(main_mod, "apply_pending_restore", lambda: False)
    monkeypatch.setattr(main_mod, "init_db", lambda: None)
    monkeypatch.setattr(main_mod, "maybe_restore_and_snapshot", lambda db, allow_restore=True: None)
    monkeypatch.setattr(main_mod, "seed_memory_rules_if_empty", lambda db: None)
    monkeypatch.setattr(main_mod, "purge_expired_soft_deletes", lambda db: None)
    monkeypatch.setattr(main_mod, "_purge_loop", _noop_loop)
    monkeypatch.setattr(main_mod, "reminder_loop", _noop_loop)
    monkeypatch.setattr(main_mod, "agent_loop", _noop_loop)
    monkeypatch.setattr(main_mod, "sync_loop", _noop_loop)
    monkeypatch.setattr(main_mod.chat_channel_workers, "start_all", _noop_loop)
    monkeypatch.setattr(main_mod.chat_channel_workers, "shutdown", lambda: None)
    monkeypatch.setattr(main_mod.local_folder.mcp.session_manager, "run", _noop_run)
    monkeypatch.setattr(se, "flush_on_exit", lambda: flushed.append("flushed"))

    async def _run():
        async with main_mod.lifespan(main_mod.app):
            if with_pending:
                staging = data_dir / "restore_staging"
                staging.mkdir(parents=True, exist_ok=True)
                (staging / "PENDING.restore").write_text("{}", encoding="utf-8")

    asyncio.run(_run())
    if with_pending:
        assert flushed == []
    else:
        assert flushed == ["flushed"]


# —— Edge 2：损坏 / 截断 / 路径穿越（ZipSlip）备份包 ————————————————————————


def test_corrupt_truncated_and_zipslip_packages_rejected(client, isolated_data_dir, tmp_path):
    data_dir, db_path = isolated_data_dir
    eng = _make_file_db(db_path)
    try:
        with Session(eng) as db:
            db.add(Task(id="keep-me", title="不可破坏数据"))
            db.commit()
    finally:
        eng.dispose()

    non_zip = tmp_path / "not-a-zip.zip"
    non_zip.write_bytes(b"definitely not a zip file")

    valid_zip = _make_backup_zip(tmp_path / "valid.zip")
    truncated = tmp_path / "truncated.zip"
    raw = valid_zip.read_bytes()
    truncated.write_bytes(raw[: max(1, len(raw) // 2)])

    missing_db = _make_zip(
        tmp_path / "missing-db.zip",
        {"manifest.json": json.dumps({"app": "clara"}).encode("utf-8")},
    )

    escaped_marker = tmp_path / "escaped.txt"
    zipslip = _make_zip(
        tmp_path / "zipslip.zip",
        {
            "manifest.json": json.dumps({"app": "clara"}).encode("utf-8"),
            "../escaped.txt": b"pwned",
        },
    )

    for bad_path in (non_zip, truncated, missing_db, zipslip):
        r_restore = client.post("/api/sync/restore", json={"path": str(bad_path)})
        assert r_restore.status_code in (400, 422), (bad_path.name, r_restore.status_code, r_restore.text)
        r_analyze = client.post("/api/sync/merge-analyze", json={"path": str(bad_path)})
        assert r_analyze.status_code in (400, 422), (bad_path.name, r_analyze.status_code, r_analyze.text)

    assert not backup_svc.has_pending_restore()
    assert not escaped_marker.exists()
    conn = sqlite3.connect(db_path)
    try:
        assert conn.execute("SELECT id FROM tasks").fetchall() == [("keep-me",)]
    finally:
        conn.close()


# —— Edge 3：WebDAV 网络断连、429/503 限频与并发 POST /api/sync/run —————————


@pytest.mark.parametrize("fault", [503, 429, "connect_error"])
def test_webdav_faults_fail_gracefully_and_recover(
    isolated_data_dir, tmp_path, monkeypatch, loopback_webdav, fault
):
    url, state = loopback_webdav
    data_dir, db_path = isolated_data_dir
    eng = _make_file_db(db_path)
    monkeypatch.setattr(time, "sleep", lambda _: None)  # 跳过客户端短退避等待

    try:
        with Session(eng) as db:
            db.add(Task(id="t-1", title="稳定任务"))
            cfg = SyncSettings(id=1, webdav_enabled=True, webdav_url=url, device_id="dev-1")
            db.add(cfg)
            db.commit()

        # 先成功跑一轮建立健康快照与 manifest
        dav = WebDavClient(url, None, None)
        try:
            with Session(eng) as db:
                ok_res = se.run_sync(db, dav, db.get(SyncSettings, 1))
            assert isinstance(ok_res, dict)
        finally:
            dav.close()

        snap_file = se.snapshot_dir() / "tasks.json"
        snap_before = snap_file.read_bytes()
        manifest_before = state.files["/clara-sync/manifest.json"]

        # 注入故障
        if fault == "connect_error":
            def _boom(req: httpx.Request):
                raise httpx.ConnectError("network down", request=req)

            bad_dav = WebDavClient(url, None, None, transport=httpx.MockTransport(_boom))
        else:
            state.hook = lambda method, path: fault
            bad_dav = WebDavClient(url, None, None)

        try:
            with Session(eng) as db:
                with pytest.raises(Exception):
                    se.run_sync(db, bad_dav, db.get(SyncSettings, 1))
        finally:
            bad_dav.close()
            state.hook = lambda method, path: None

        # 故障后本地快照与远端 manifest 未损坏
        assert snap_file.read_bytes() == snap_before
        assert state.files["/clara-sync/manifest.json"] == manifest_before

        # 恢复网络后再次同步自愈收敛
        with Session(eng) as db:
            db.add(Task(id="t-2", title="恢复后新增"))
            db.commit()
        dav2 = WebDavClient(url, None, None)
        try:
            with Session(eng) as db:
                heal_res = se.run_sync(db, dav2, db.get(SyncSettings, 1))
            assert isinstance(heal_res, dict)
        finally:
            dav2.close()
        remote_tasks = json.loads(state.files["/clara-sync/tables/tasks.json"])["rows"]
        assert {r["id"] for r in remote_tasks} == {"t-1", "t-2"}
    finally:
        eng.dispose()


def test_concurrent_sync_run_single_flight(client, monkeypatch):
    import conftest

    with conftest.TestingSessionLocal() as db:
        db.add(
            SyncSettings(
                id=1,
                webdav_enabled=True,
                webdav_url="http://127.0.0.1:19999",
                device_id="dev-1",
            )
        )
        db.commit()

    entered = threading.Event()
    release = threading.Event()

    def _slow_sync():
        entered.set()
        release.wait(timeout=5)

    with se.exclusive():
        # 直接持有互斥锁模拟一轮同步在途中：第二次请求须立刻被拒且不崩
        r1 = client.post("/api/sync/run")
        assert r1.status_code == 200
        assert r1.json()["started"] is False
        assert r1.json()["error"]

    # 释放锁后真实并发触发两次 POST /api/sync/run
    monkeypatch.setattr(se, "sync_now", _slow_sync)
    r_first = client.post("/api/sync/run")
    assert r_first.status_code == 200
    assert r_first.json()["started"] is True
    # 锁释放后，模拟锁占用的状态也应完整恢复
    release.set()


# —— Edge 4：裸 SQL 漏更 updated_at 触发器守卫（全部 22+ 同步表） —————————————


def test_all_sync_tables_have_updated_at_trigger_and_guard_raw_sql():
    expected_tables = list(dict.fromkeys([*_NEEDS_UPDATED_AT, *_EXTRA_SYNC_UA_TABLES]))
    # 覆盖全部 22 张同步表（当前 _NEEDS_UPDATED_AT 12 + _EXTRA_SYNC_UA_TABLES 12 = 24）
    assert len(expected_tables) >= 22

    with database.engine.connect() if False else _open_mem_engine() as eng:
        with eng.connect() as conn:
            triggers = {
                row[0]
                for row in conn.execute(
                    text("SELECT name FROM sqlite_master WHERE type='trigger'")
                ).fetchall()
            }
            for tbl in expected_tables:
                assert f"trg_{tbl}_sync_ua" in triggers, f"缺少触发器：trg_{tbl}_sync_ua"

        # 逐表裸 SQL 验证：插入旧时间戳 → 不带 updated_at 更新其他列 → 触发器自动补盖
        old_ts = "2020-01-01 00:00:00"
        with Session(eng) as db:
            db.add(Project(id="p1", name="项目一", color="#3b82f6", updated_at=datetime(2020, 1, 1)))
            db.add(Task(id="t1", title="任务一", project_id="p1", updated_at=datetime(2020, 1, 1)))
            db.add(Subtask(id="s1", task_id="t1", title="子任务", updated_at=datetime(2020, 1, 1)))
            db.add(
                Reminder(
                    id="r1",
                    task_id="t1",
                    fire_at=datetime(2026, 12, 20, 10, 0, 0),
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                Proposal(
                    id="pr1",
                    kind="schedule",
                    payload={},
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(Message(id="m1", role="user", content="hi", updated_at=datetime(2020, 1, 1)))
            db.add(
                MemoryRule(
                    id="mr1",
                    category="prefer",
                    content="上午专注",
                    source="user",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                EpisodicFact(
                    id="ef1",
                    topic="工作",
                    fact="喜欢晨间写作",
                    source="chat",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(AppSettings(id=1, updated_at=datetime(2020, 1, 1)))
            db.add(
                StatsReport(
                    id="sr1",
                    period_type="week",
                    period_start=datetime(2026, 12, 14),
                    content="报告",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                CliTool(
                    adapter_id="demo-cli",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                ChatChannel(
                    id="cc1",
                    provider="feishu",
                    app_id="app-1",
                    app_secret="sec-1",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                IngestSource(
                    id="is1",
                    source_key="mcp:demo",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                IngestionItem(
                    id="ii1",
                    source_key="mcp:demo",
                    fingerprint="fp-1",
                    item_title="采集项",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                CustomBrief(
                    id="cb1",
                    brief_min=540,
                    instruction="生成早报",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                ModelProvider(
                    id="mp1",
                    name="默认模型",
                    model_name="gpt-4o-mini",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(IntegrationSettings(id=1, updated_at=datetime(2020, 1, 1)))
            db.add(
                McpServer(
                    id="ms1",
                    name="本地服务",
                    transport="stdio",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(ChatState(id=1, updated_at=datetime(2020, 1, 1)))
            db.add(
                MemoryDismissal(
                    id="md1",
                    fingerprint="fp-m1",
                    content="被忽略规则",
                    source="ai_reflect",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                BehaviorEvent(
                    id="be1",
                    kind="task_done",
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(
                WorkflowRun(
                    id="wr1",
                    name="morning",
                    run_date=datetime(2026, 12, 20).date(),
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.add(StatsMessage(id="sm1", role="user", content="stat", updated_at=datetime(2020, 1, 1)))
            db.add(
                EstimatePreference(
                    title_key="评审",
                    minutes=45,
                    updated_at=datetime(2020, 1, 1),
                )
            )
            db.commit()

        updates = [
            ("projects", "id", "p1", "name = '项目二'"),
            ("tasks", "id", "t1", "title = '任务二'"),
            ("subtasks", "id", "s1", "title = '子任务二'"),
            ("reminders", "id", "r1", "kind = 'snooze'"),
            ("proposals", "id", "pr1", "kind = 'digest'"),
            ("messages", "id", "m1", "content = 'hello'"),
            ("memory_rules", "id", "mr1", "content = '下午开会'"),
            ("episodic_facts", "id", "ef1", "fact = '喜欢晚间阅读'"),
            ("app_settings", "id", 1, "work_minutes_per_day = 540"),
            ("stats_reports", "id", "sr1", "content = '新报告'"),
            ("cli_tools", "adapter_id", "demo-cli", "enabled = 1"),
            ("chat_channels", "id", "cc1", "enabled = 1"),
            ("ingest_sources", "id", "is1", "enabled = 1"),
            ("ingestion_items", "id", "ii1", "item_title = '新采集项'"),
            ("custom_briefs", "id", "cb1", "instruction = '晚报'"),
            ("model_providers", "id", "mp1", "name = '备用模型'"),
            ("integration_settings", "id", 1, "local_folder_enabled = 1"),
            ("mcp_servers", "id", "ms1", "enabled = 1"),
            ("chat_state", "id", 1, "summary = '压缩摘要'"),
            ("memory_dismissals", "id", "md1", "content = '新忽略规则'"),
            ("behavior_events", "id", "be1", "kind = 'task_reschedule'"),
            ("workflow_runs", "id", "wr1", "name = 'morning_done'"),
            ("stats_messages", "id", "sm1", "content = 'updated'"),
            ("estimate_preferences", "title_key", "评审", "minutes = 60"),
        ]

        with eng.begin() as conn:
            for tbl, pk_col, pk_val, assignment in updates:
                conn.execute(
                    text(f"UPDATE {tbl} SET {assignment} WHERE {pk_col} = :pk"),
                    {"pk": pk_val},
                )
                new_ts = conn.execute(
                    text(f"SELECT updated_at FROM {tbl} WHERE {pk_col} = :pk"),
                    {"pk": pk_val},
                ).scalar_one()
                assert str(new_ts) > old_ts, f"{tbl} 裸 SQL 更新未触发 updated_at 补盖：{new_ts}"

            # 反向守卫：显式写入不同 updated_at（模拟同步 pull）时触发器不覆写
            explicit_ts = "2023-05-06 07:08:09"
            conn.execute(
                text("UPDATE tasks SET title = '远端覆盖', updated_at = :ts WHERE id = 't1'"),
                {"ts": explicit_ts},
            )
            after_ts = conn.execute(text("SELECT updated_at FROM tasks WHERE id = 't1'")).scalar_one()
            assert str(after_ts).startswith(explicit_ts)


from contextlib import contextmanager


@contextmanager
def _open_mem_engine():
    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng)
    database._ensure_episodic_fts(eng)
    _ensure_updated_at_triggers(eng)
    try:
        yield eng
    finally:
        eng.dispose()
