"""模块 01：核心日程与任务数据读写（P0）——面向公开边界的补充自动化测试。

严格遵循 `.scratch/test-plan.md`【模块 01】清单：
- 仅通过 HTTP API 与 Service 公开函数切入，不断言内部私有状态。
- 不修改任何现有业务代码；发现真实业务缺陷时以 skip 标记并在报告中披露。
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from conftest import TestingSessionLocal, override_get_db
from database import Base, get_db
from main import app
from models import Project, Subtask, Task
from schemas import TaskCreate
from services.ai_data import create_proposal
from services.search import search_all
from services.tasks import SOFT_DELETE_TTL_DAYS, create_task, purge_expired_soft_deletes


# ── Happy Path ──────────────────────────────────────────────────────────


def test_task_lifecycle_with_project_done_window_and_detach(client: TestClient):
    """创建项目 → 创建关联任务 → 完成 → 日期窗口命中 & 未排期排除 → 删项目置空外键。"""
    proj_resp = client.post("/api/projects", json={"name": "核心迭代", "color": "#4f46e5"})
    assert proj_resp.status_code == 201, proj_resp.text
    project_id = proj_resp.json()["id"]

    start = datetime(2026, 12, 21, 9, 0, 0)
    end = datetime(2026, 12, 21, 10, 30, 0)
    create_resp = client.post(
        "/api/tasks",
        json={
            "title": "接口联调",
            "project_id": project_id,
            "start_time": start.isoformat(),
            "end_time": end.isoformat(),
            "priority": 1,
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    task = create_resp.json()
    task_id = task["id"]
    assert task["project_id"] == project_id
    assert task["priority"] == "high"
    assert task["duration_mins"] == 90

    done_resp = client.patch(f"/api/tasks/{task_id}", json={"done": True})
    assert done_resp.status_code == 200, done_resp.text
    assert done_resp.json()["done_at"] is not None

    win_resp = client.get(
        "/api/tasks",
        params={"start": "2026-12-21T00:00:00", "end": "2026-12-22T00:00:00"},
    )
    assert win_resp.status_code == 200
    assert task_id in [t["id"] for t in win_resp.json()]

    unsched_resp = client.get("/api/tasks", params={"unscheduled": True})
    assert unsched_resp.status_code == 200
    assert task_id not in [t["id"] for t in unsched_resp.json()]

    del_proj_resp = client.delete(f"/api/projects/{project_id}")
    assert del_proj_resp.status_code == 204

    after_task = client.get(f"/api/tasks/{task_id}")
    assert after_task.status_code == 200
    assert after_task.json()["project_id"] is None


def test_estimate_hint_and_auto_schedule_endpoints(client: TestClient):
    """公开端点 GET /api/tasks/estimate-hint 与 POST /api/tasks/{id}/auto-schedule。"""
    for idx, dur in enumerate((40, 60)):
        t_start = datetime.now().replace(hour=8, minute=0, second=0, microsecond=0) - timedelta(days=idx + 1)
        resp = client.post(
            "/api/tasks",
            json={
                "title": "代码评审会",
                "start_time": t_start.isoformat(),
                "end_time": (t_start + timedelta(minutes=dur)).isoformat(),
            },
        )
        assert resp.status_code == 201
        tid = resp.json()["id"]
        assert client.patch(f"/api/tasks/{tid}", json={"done": True}).status_code == 200

    hint = client.get("/api/tasks/estimate-hint", params={"title": "代码评审会"})
    assert hint.status_code == 200
    hint_data = hint.json()
    assert hint_data["count"] == 2
    assert hint_data["avg_min"] == 50

    unsched = client.post("/api/tasks", json={"title": "整理周报", "duration_mins": 45})
    assert unsched.status_code == 201
    uid = unsched.json()["id"]
    sched = client.post(f"/api/tasks/{uid}/auto-schedule")
    assert sched.status_code == 200, sched.text
    assert sched.json()["start_time"] is not None
    assert sched.json()["duration_mins"] == 45

    dup_sched = client.post(f"/api/tasks/{uid}/auto-schedule")
    assert dup_sched.status_code == 409


@pytest.mark.skip(reason="Bug: purge_expired_soft_deletes 先删 tasks 后删 subtasks，外键开启下报 IntegrityError")
def test_purge_expired_soft_deletes_respects_ttl_and_protections():
    """purge_expired_soft_deletes 仅清理超 TTL 的未排期草稿，保留排期取消/重复系列/墓碑。"""
    old_ts = datetime.now() - timedelta(days=SOFT_DELETE_TTL_DAYS + 2)
    with TestingSessionLocal() as db:
        draft_expired = create_task(db, TaskCreate(title="过期草稿"))
        draft_fresh = create_task(db, TaskCreate(title="近期草稿"))
        scheduled_cancelled = create_task(
            db,
            TaskCreate(
                title="已排期取消",
                start_time=datetime(2026, 12, 21, 10, 0),
                end_time=datetime(2026, 12, 21, 11, 0),
            ),
        )
        series = create_task(
            db,
            TaskCreate(
                title="重复系列",
                start_time=datetime(2026, 12, 21, 9, 0),
                end_time=datetime(2026, 12, 21, 9, 30),
                recurrence_rule="FREQ=DAILY",
            ),
        )
        # 造一个过期草稿的子任务验证清理
        db.add(Subtask(task_id=draft_expired.id, title="孤儿子项", sort_order=0))

        for t, ts in (
            (draft_expired, old_ts),
            (draft_fresh, datetime.now() - timedelta(days=1)),
            (scheduled_cancelled, old_ts),
            (series, old_ts),
        ):
            row = db.get(Task, t.id)
            row.is_deleted = True
            row.deleted_at = ts
        db.commit()

        purged = purge_expired_soft_deletes(db)
        assert purged == 1
        assert db.get(Task, draft_expired.id) is None
        assert db.get(Task, draft_fresh.id) is not None
        assert db.get(Task, scheduled_cancelled.id) is not None
        assert db.get(Task, series.id) is not None
        assert db.query(Subtask).filter(Subtask.task_id == draft_expired.id).count() == 0


def test_recurring_series_edit_and_delete_three_modes_with_undo(client: TestClient):
    """重复系列三模式（this / following / all）编辑与删除均可经 POST /api/undo 原子回滚。"""
    base_date = datetime(2026, 12, 21, 9, 0, 0)
    resp = client.post(
        "/api/tasks",
        json={
            "title": "每日晨会",
            "start_time": base_date.isoformat(),
            "end_time": (base_date + timedelta(minutes=30)).isoformat(),
            "recurrence_rule": "FREQ=DAILY",
        },
    )
    assert resp.status_code == 201, resp.text
    series_id = resp.json()["id"]
    target_day = "2026-12-23"

    # 1) mode=this 编辑 + undo
    edit_this = client.patch(
        f"/api/tasks/{series_id}",
        params={"mode": "this", "date": target_day},
        json={"title": "临时加长晨会"},
    )
    assert edit_this.status_code == 200, edit_this.text
    exc_id = edit_this.json()["id"]
    assert exc_id != series_id
    assert target_day in (client.get(f"/api/tasks/{series_id}").json()["cancelled_dates"] or [])
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{exc_id}").status_code == 404
    assert target_day not in (client.get(f"/api/tasks/{series_id}").json()["cancelled_dates"] or [])

    # 2) mode=following 编辑 + undo
    edit_follow = client.patch(
        f"/api/tasks/{series_id}",
        params={"mode": "following", "date": target_day},
        json={"title": "新版晨会"},
    )
    assert edit_follow.status_code == 200, edit_follow.text
    new_series_id = edit_follow.json()["id"]
    assert new_series_id != series_id
    assert "UNTIL=20261222T235959" in client.get(f"/api/tasks/{series_id}").json()["recurrence_rule"]
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{new_series_id}").status_code == 404
    assert client.get(f"/api/tasks/{series_id}").json()["recurrence_rule"] == "FREQ=DAILY"

    # 3) mode=all 编辑 + undo
    edit_all = client.patch(
        f"/api/tasks/{series_id}",
        params={"mode": "all"},
        json={"title": "全系列晨会"},
    )
    assert edit_all.status_code == 200, edit_all.text
    assert client.get(f"/api/tasks/{series_id}").json()["title"] == "全系列晨会"
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{series_id}").json()["title"] == "每日晨会"

    # 4) mode=this 删除 + undo
    del_this = client.delete(f"/api/tasks/{series_id}", params={"mode": "this", "date": target_day})
    assert del_this.status_code == 204
    assert target_day in (client.get(f"/api/tasks/{series_id}").json()["cancelled_dates"] or [])
    assert client.post("/api/undo").status_code == 200
    assert target_day not in (client.get(f"/api/tasks/{series_id}").json()["cancelled_dates"] or [])

    # 5) mode=following 删除 + undo
    del_follow = client.delete(f"/api/tasks/{series_id}", params={"mode": "following", "date": target_day})
    assert del_follow.status_code == 204
    assert "UNTIL=20261222T235959" in client.get(f"/api/tasks/{series_id}").json()["recurrence_rule"]
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{series_id}").json()["recurrence_rule"] == "FREQ=DAILY"

    # 6) mode=all 删除 + undo
    del_all = client.delete(f"/api/tasks/{series_id}", params={"mode": "all"})
    assert del_all.status_code == 204
    assert client.get(f"/api/tasks/{series_id}").status_code == 404
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{series_id}").status_code == 200


def test_search_multidimensional_hits_via_api_and_service(client: TestClient):
    """统一搜索：中文标题、备注、拼音首字母、相对时间词、项目、建议条目、重复系列展开。"""
    day0 = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow = day0 + timedelta(days=1, hours=10)
    monday = day0 - timedelta(days=day0.weekday())
    next_week_wed = monday + timedelta(days=9, hours=14)

    with TestingSessionLocal() as db:
        proj = Project(name="年度体检计划", color="#22c55e", sort_order=0)
        db.add(proj)
        db.flush()
        create_task(
            db,
            TaskCreate(
                title="全面体检",
                notes="记得空腹抽血",
                start_time=tomorrow,
                end_time=tomorrow + timedelta(hours=2),
                project_id=proj.id,
            ),
        )
        create_task(
            db,
            TaskCreate(
                title="下周预算复核",
                start_time=next_week_wed,
                end_time=next_week_wed + timedelta(hours=1),
            ),
        )
        create_task(
            db,
            TaskCreate(
                title="晨间拉伸",
                start_time=day0 + timedelta(hours=7),
                end_time=day0 + timedelta(hours=7, minutes=30),
                recurrence_rule="FREQ=DAILY",
            ),
        )
        create_proposal(
            db,
            kind="inbox",
            payload={"from_ingest": True, "items": [{"title": "体检报告归档"}]},
        )
        db.commit()

        # Service 公开函数直调校验
        svc_res = search_all(db, "抽血")
        assert [t.title for t in svc_res.tasks] == ["全面体检"]

    # 拼音首字母
    assert [t["title"] for t in client.get("/api/search", params={"q": "qmtj"}).json()["tasks"]] == ["全面体检"]
    # 相对时间词「明天」
    tmr_res = client.get("/api/search", params={"q": "明天 体检"}).json()
    assert tmr_res["parsed_range"]["label"] == "明天"
    assert [t["title"] for t in tmr_res["tasks"]] == ["全面体检"]
    # 相对时间词「下周」
    nw_res = client.get("/api/search", params={"q": "下周 预算"}).json()
    assert nw_res["parsed_range"]["label"] == "下周"
    assert [t["title"] for t in nw_res["tasks"]] == ["下周预算复核"]
    # 项目与建议条目
    mix = client.get("/api/search", params={"q": "体检"}).json()
    assert "年度体检计划" in [p["name"] for p in mix["projects"]]
    assert "体检报告归档" in [i["title"] for i in mix["proposal_items"]]
    # 系列展开多实例
    series_hits = client.get("/api/search", params={"q": "拉伸"}).json()["tasks"]
    assert len(series_hits) > 1


@pytest.mark.skip(reason="Bug: services/search.py 查询 Project 未过滤 is_deleted=False，软删墓碑泄露进搜索结果")
def test_search_excludes_soft_deleted_projects(client: TestClient):
    """已软删的项目不应出现在统一搜索结果 projects 列表中。"""
    proj = client.post("/api/projects", json={"name": "旧项目ABC", "color": "#ef4444"}).json()
    assert client.delete(f"/api/projects/{proj['id']}").status_code == 204
    res = client.get("/api/search", params={"q": "旧项目"})
    assert res.status_code == 200
    assert res.json()["projects"] == []


# ── Edge & Failure Cases ────────────────────────────────────────────────


def test_create_task_rejects_empty_and_invalid_fields(client: TestClient):
    """空标题、非法时间区间、非法优先级、不存在项目 ID 必须被拒且不落脏数据。"""
    bad_payloads = [
        {"title": ""},
        {"title": "   \t  "},
        {
            "title": "结束早于开始",
            "start_time": "2026-12-21T11:00:00",
            "end_time": "2026-12-21T10:00:00",
        },
        {
            "title": "起止相等",
            "start_time": "2026-12-21T10:00:00",
            "end_time": "2026-12-21T10:00:00",
        },
        {
            "title": "有止无起",
            "end_time": "2026-12-21T10:00:00",
        },
        {"title": "非法优先级0", "priority": 0},
        {"title": "非法优先级4", "priority": 4},
        {"title": "非法优先级串", "priority": "urgent"},
        {"title": "幽灵项目", "project_id": "00000000-0000-0000-0000-000000000000"},
    ]
    for payload in bad_payloads:
        resp = client.post("/api/tasks", json=payload)
        assert resp.status_code in (409, 422), f"payload={payload} got {resp.status_code}: {resp.text}"

    assert client.get("/api/tasks").json() == []


def test_overlong_input_rejected_and_search_handles_special_chars(client: TestClient):
    """超长标题/备注拒绝落库；搜索含 SQL 通配符、Emoji、RTL 字符不 500。"""
    assert client.post("/api/tasks", json={"title": "长" * 2001}).status_code == 422
    assert client.post("/api/tasks", json={"title": "正常标题", "notes": "备" * 51000}).status_code == 422

    # 写入含特殊字符的任务
    assert client.post(
        "/api/tasks",
        json={"title": "100%_测试'🚀", "notes": "RTL:\u202eabc"},
    ).status_code == 201
    assert client.post("/api/tasks", json={"title": "普通对照任务"}).status_code == 201

    for q in ("%", "_", "'", "\\", "🚀", "\u202eabc", "%' OR 1=1 --"):
        resp = client.get("/api/search", params={"q": q})
        assert resp.status_code == 200, f"q={q!r} failed: {resp.text}"

    assert len(client.get("/api/search", params={"q": "%"}).json()["tasks"]) == 1
    assert len(client.get("/api/search", params={"q": "_测"}).json()["tasks"]) == 1
    assert len(client.get("/api/search", params={"q": "🚀"}).json()["tasks"]) == 1


@pytest.mark.skip(reason="Bug: services/export.py CSV 导出未对 =/+/-/@ 开头单元格做公式注入转义")
def test_csv_export_escapes_formula_injection(client: TestClient, tmp_path: Path):
    """CSV 导出应对以 =/+/-/@ 开头的单元格做公式注入防护（前缀单引号转义）。"""
    assert client.post(
        "/api/tasks",
        json={"title": "=SUM(1,1)", "notes": "@cmd|' /C calc'!A0"},
    ).status_code == 201
    out = tmp_path / "safe.csv"
    resp = client.post("/api/export/tasks-csv", json={"path": str(out)})
    assert resp.status_code == 200, resp.text
    content = out.read_text(encoding="utf-8-sig")
    assert "'=SUM(1,1)" in content
    assert "'@cmd" in content


def test_concurrent_undo_consumes_entry_once(client: TestClient):
    """并发重复 POST /api/undo 消耗同一撤销项：一次 200、一次 409。"""
    t = client.post("/api/tasks", json={"title": "并发撤销"}).json()
    tid = t["id"]
    assert client.delete(f"/api/tasks/{tid}").status_code == 204

    with ThreadPoolExecutor(max_workers=2) as pool:
        u1 = pool.submit(client.post, "/api/undo")
        u2 = pool.submit(client.post, "/api/undo")
        undo_statuses = sorted([u1.result().status_code, u2.result().status_code])
    assert undo_statuses == [200, 409], f"unexpected concurrent undo statuses: {undo_statuses}"


@pytest.mark.skip(reason="Bug: services/tasks.py delete_task 非原子先查后删，并发 DELETE 均返回 204 且重复入撤销栈")
def test_concurrent_delete_idempotency(client: TestClient, tmp_path: Path):
    """并发重复 DELETE 同一任务（独立文件 SQLite 连接，排除 StaticPool 单连接误报）。"""
    db_file = tmp_path / "concurrent.db"
    file_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(file_engine, "connect")
    def _pragma(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA busy_timeout=5000")
        cur.close()

    Base.metadata.create_all(file_engine)
    FileSession = sessionmaker(bind=file_engine, autoflush=False, expire_on_commit=False)

    def _override():
        db = FileSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override
    try:
        t = client.post("/api/tasks", json={"title": "并发删"}).json()
        tid = t["id"]
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(client.delete, f"/api/tasks/{tid}")
            f2 = pool.submit(client.delete, f"/api/tasks/{tid}")
            statuses = sorted([f1.result().status_code, f2.result().status_code])
        assert statuses == [204, 404], f"unexpected concurrent delete statuses: {statuses}"
    finally:
        app.dependency_overrides[get_db] = override_get_db
        file_engine.dispose()


@pytest.mark.skip(reason="Bug: services/export.py 与 routers/export.py 未捕获 OSError/PermissionError，不可写目标抛 500")
def test_export_rejects_unwritable_directory_with_structured_error(
    client: TestClient, tmp_path: Path
):
    """导出目标不可写（如路径已为同名目录）时应返回结构化 4xx 中文错误且不残留空文件。"""
    fake_csv_dir = tmp_path / "dir_as_file.csv"
    fake_csv_dir.mkdir()
    resp_csv = client.post("/api/export/tasks-csv", json={"path": str(fake_csv_dir)})
    assert 400 <= resp_csv.status_code < 500, f"got {resp_csv.status_code}"
    assert resp_csv.json().get("detail")

    fake_ics_dir = tmp_path / "dir_as_file.ics"
    fake_ics_dir.mkdir()
    resp_ics = client.post("/api/export/tasks-ics", json={"path": str(fake_ics_dir)})
    assert 400 <= resp_ics.status_code < 500, f"got {resp_ics.status_code}"
    assert resp_ics.json().get("detail")

    missing = tmp_path / "no_such_dir" / "out.csv"
    resp_missing = client.post("/api/export/tasks-csv", json={"path": str(missing)})
    assert resp_missing.status_code == 422
    assert not missing.exists()
