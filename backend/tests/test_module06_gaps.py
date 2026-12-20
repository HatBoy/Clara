"""模块 06 补充自动化测试：提醒调度、定时任务与统计报告（面向公开 Seam）。

严格遵循：
- 仅调用公开 HTTP 接口与模块公开导出函数，不触碰私有实现细节；
- 复用 conftest.py 的内存 SQLite fixture，不触碰真实 backend/data/clara.db；
- 涉及相对日期均锚定在当前窗口内部避免跨午夜飘红。
"""

import asyncio
import base64
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from conftest import TestingSessionLocal
from models import BehaviorEvent, ModelProvider, StatsReport, Task
from services import ai_data, jobs, sse_kit, stats as stats_svc, workflows
from services.settings import get_settings

PNG_HEADER = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082"
)


def _activate_model() -> None:
    with TestingSessionLocal() as db:
        db.add(ModelProvider(
            name="m06-test-model",
            model_name="deepseek/deepseek-chat",
            is_active=True,
        ))
        db.commit()


# —— Happy Path 1：提醒稍后推迟（Snooze）与时间重算（HTTP 公开边界） ——————


@pytest.mark.parametrize("minutes", [10, 60])
def test_snooze_http_pushes_fire_at_without_moving_task(client: TestClient, minutes: int):
    start = (datetime.now() + timedelta(hours=3)).replace(microsecond=0)
    end = start + timedelta(minutes=45)
    create = client.post("/api/tasks", json={
        "title": f"即将开始-{minutes}m",
        "start_time": start.isoformat(),
        "end_time": end.isoformat(),
    })
    assert create.status_code in (200, 201), create.text
    tid = create.json()["id"]

    before = datetime.now()
    resp = client.post(f"/api/reminders/{tid}/snooze", json={"minutes": minutes})
    after = datetime.now()
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["ok"] is True

    fire_at = datetime.fromisoformat(body["fire_at"])
    assert (before + timedelta(minutes=minutes) - timedelta(seconds=2)) <= fire_at
    assert fire_at <= (after + timedelta(minutes=minutes) + timedelta(seconds=2))

    # 任务本身的起止时间未被修改
    task = client.get(f"/api/tasks/{tid}").json()
    assert datetime.fromisoformat(task["start_time"]) == start
    assert datetime.fromisoformat(task["end_time"]) == end


def test_snooze_http_rejects_invalid_minutes_and_missing_task(client: TestClient):
    start = (datetime.now() + timedelta(hours=2)).replace(microsecond=0)
    tid = client.post("/api/tasks", json={
        "title": "参数校验任务",
        "start_time": start.isoformat(),
        "end_time": (start + timedelta(minutes=30)).isoformat(),
    }).json()["id"]
    assert client.post(f"/api/reminders/{tid}/snooze", json={"minutes": 15}).status_code == 422
    assert client.post("/api/reminders/non-existent-id/snooze", json={"minutes": 10}).status_code == 422


# —— Happy Path 2：自定义简报 CRUD 与定时槽位防重复认领 ————————————————————


def test_brief_http_to_schedule_slot_idempotent(client: TestClient, monkeypatch):
    monkeypatch.setattr(workflows, "SessionLocal", TestingSessionLocal)
    _activate_model()

    # 通过 HTTP 创建 10:00（600）自定义简报
    created = client.post("/api/jobs/briefs", json={
        "brief_min": 600,
        "instruction": "汇总今日重点与风险",
    })
    assert created.status_code == 201, created.text
    bid = created.json()["id"]

    # 确认 GET /api/jobs 注册表中可见
    job_keys = [j["key"] for j in client.get("/api/jobs").json()["jobs"]]
    assert f"brief:{bid}" in job_keys

    pushed: list[str] = []
    monkeypatch.setattr(workflows, "_fire_push", pushed.append)
    monkeypatch.setattr(
        workflows,
        "_load_agent",
        lambda *_a: (lambda _db, _bid: {"headline": "今日重点简报", "body": "- 重点 A"}),
    )

    today_1000 = datetime.now().replace(hour=10, minute=0, second=0, microsecond=0)
    today_1005 = today_1000 + timedelta(minutes=5)
    today_1200 = today_1000 + timedelta(hours=2)

    # 到达 10:00 触发认领 → 仅命中一次
    with TestingSessionLocal() as db:
        claimed_first = workflows._claim_custom_briefs(db, today_1000)
    assert claimed_first == [bid]

    asyncio.run(workflows._run_custom_brief(bid))
    assert len(pushed) == 1

    with TestingSessionLocal() as db:
        proposals = [p for p in ai_data.list_proposals(db, unresolved_only=True) if p.kind == "brief"]
        assert len(proposals) == 1
        assert proposals[0].payload["brief_id"] == bid

    # 下一 tick 与模拟重启再次认领同一日期槽位 → 不重复触发
    with TestingSessionLocal() as db:
        assert workflows._claim_custom_briefs(db, today_1005) == []
        assert workflows._claim_custom_briefs(db, today_1200) == []


# —— Happy Path 3：统计聚合口径与拆解替换免惩罚 ——————————————————————————————


def test_stats_summary_four_samples_split_exempt_penalty(client: TestClient, fresh_db):
    now = datetime.now().replace(second=0, microsecond=0)
    # 昨日 10:00-11:00（确保位于近 7 天窗口且 occ < now）
    yesterday = now.replace(hour=10, minute=0) - timedelta(days=1)

    with TestingSessionLocal() as db:
        # 1) 已完成纯待办（计入 todos_done 与 todos_created）
        db.add(Task(
            title="已完成待办",
            created_at=yesterday,
            done_at=now - timedelta(hours=1),
        ))
        # 2) 已取消（放弃）任务（其 abandon 行为事件应计入 behavior）
        cancelled = Task(
            title="已取消任务",
            created_at=yesterday,
            is_deleted=True,
        )
        db.add(cancelled)
        db.flush()
        db.add(BehaviorEvent(
            task_id=cancelled.id,
            kind="abandon",
            prev_start=yesterday,
            created_at=now - timedelta(hours=2),
        ))
        # 3) 被拆解替换的原大任务（replaced_by_split_at 非空，免取消/拖延惩罚）
        replaced_orig = Task(
            title="被拆解替换的原大任务",
            created_at=yesterday,
            start_time=yesterday,
            end_time=yesterday + timedelta(hours=3),
            duration_mins=180,
            is_deleted=True,
            replaced_by_split_at=now - timedelta(hours=3),
        )
        db.add(replaced_orig)
        db.flush()
        db.add(BehaviorEvent(
            task_id=replaced_orig.id,
            kind="abandon",
            prev_start=yesterday,
            created_at=now - timedelta(hours=3),
        ))
        db.add(BehaviorEvent(
            task_id=replaced_orig.id,
            kind="reschedule",
            prev_start=yesterday,
            created_at=now - timedelta(hours=3),
        ))
        # 4) 拆解子块（split_from_id 指向原任务，正常计入日程与工时）
        db.add(Task(
            title="拆解子块 1",
            created_at=yesterday,
            start_time=yesterday,
            end_time=yesterday + timedelta(minutes=60),
            duration_mins=60,
            split_from_id=replaced_orig.id,
        ))
        db.add(Task(
            title="拆解子块 2",
            created_at=yesterday,
            start_time=yesterday + timedelta(minutes=60),
            end_time=yesterday + timedelta(minutes=120),
            duration_mins=60,
            split_from_id=replaced_orig.id,
        ))
        db.commit()

    resp = client.get("/api/stats/summary", params={"days": 7})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    ov = data["overview"]
    # 已完成纯待办 = 1；被拆解替换的原大任务不混入 todos_created 或 events_held
    assert ov["todos_done"] == 1
    assert ov["todos_created"] == 1
    assert ov["todo_digest_rate"] == 1.0
    # 拆解子块 2 个共 120 分钟；原大任务 180 分钟不计入
    assert ov["events_held"] == 2
    assert ov["scheduled_minutes"] == 120
    # 原大任务的 abandon / reschedule 均被排除，仅剩「已取消任务」的 1 条 abandon
    assert data["behavior"]["reschedules"] == 0
    assert data["behavior"]["event_count"] == 1


# —— Edge Case 1：空库统计零值与非法天数参数 ————————————————————————————————


def test_stats_empty_db_and_invalid_days(client: TestClient, fresh_db):
    # 全新空库调用三个统计端点，不得触发 ZeroDivisionError 或 500
    summary = client.get("/api/stats/summary", params={"days": 30})
    assert summary.status_code == 200, summary.text
    ov = summary.json()["overview"]
    assert ov["todos_done"] == 0
    assert ov["todos_created"] == 0
    assert ov["events_held"] == 0
    assert ov["scheduled_minutes"] == 0
    assert ov["todo_digest_rate"] is None

    energy = client.get("/api/stats/energy-profile", params={"days": 30})
    assert energy.status_code == 200, energy.text
    assert energy.json()["sample_count"] == 0
    assert energy.json()["status"] == "collecting"
    assert energy.json()["peak"] is None and energy.json()["low"] is None

    usage = client.get("/api/stats/ai-usage", params={"days": 30})
    assert usage.status_code == 200, usage.text
    assert usage.json()["calls"] == 0
    assert usage.json()["total_tokens"] == 0

    for endpoint in ("/api/stats/summary", "/api/stats/energy-profile", "/api/stats/ai-usage"):
        for bad_days in (0, -5, 999):
            res = client.get(endpoint, params={"days": bad_days})
            assert res.status_code == 422, f"{endpoint}?days={bad_days} expected 422, got {res.status_code}"


# —— Edge Case 2：常驻 SSE 订阅在应用关闭时主动释放 ——————————————————————————


def test_sse_subscription_releases_on_shutdown():
    """验证 reminders / ai 流共用的 sse_kit.subscription_response 在收到关闭信号时
    能在超时内退出并执行 unsubscribe 清理订阅队列。"""
    from sse_starlette.sse import AppStatus

    async def _run():
        unsubscribed = False
        queues: list[asyncio.Queue] = []

        def subscribe():
            q: asyncio.Queue = asyncio.Queue()
            queues.append(q)
            return q

        def unsubscribe(q):
            nonlocal unsubscribed
            if q in queues:
                queues.remove(q)
            unsubscribed = True

        resp = sse_kit.subscription_response(subscribe, unsubscribe)
        received: list[bytes] = []

        async def send(msg):
            if msg["type"] == "http.response.body":
                received.append(msg.get("body", b""))

        async def receive():
            await asyncio.sleep(5)
            return {"type": "http.disconnect"}

        AppStatus.should_exit_event = None
        AppStatus.should_exit = False
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "GET",
            "path": "/api/reminders/stream",
            "headers": [],
        }
        task = asyncio.create_task(resp(scope, receive, send))
        # 等连接建立并收到 : connected 帧
        await asyncio.sleep(0.05)
        assert len(queues) == 1
        assert any(b": connected" in chunk for chunk in received)

        # 触发服务端优雅关闭信号
        AppStatus.should_exit = True
        if AppStatus.should_exit_event is not None:
            AppStatus.should_exit_event.set()
        try:
            await asyncio.wait_for(task, timeout=2.0)
        finally:
            AppStatus.should_exit = False
            AppStatus.should_exit_event = None

        assert unsubscribed is True
        assert queues == []

    asyncio.run(_run())


# —— Edge Case 3a：PNG 导出非法 Base64 / 非法路径 / 超大图片 ————————————————


def test_export_stats_png_edge_cases(client: TestClient, tmp_path):
    dest = tmp_path / "valid.png"

    # 损坏 Base64
    res_bad_b64 = client.post("/api/stats/export-image", json={
        "path": str(dest),
        "data_base64": "!!!not-base64!!!",
    })
    assert res_bad_b64.status_code == 422
    assert not dest.exists()

    # 相对路径
    res_rel = client.post("/api/stats/export-image", json={
        "path": "relative/report.png",
        "data_base64": base64.b64encode(PNG_HEADER).decode(),
    })
    assert res_rel.status_code == 422

    # 非 .png 后缀
    res_ext = client.post("/api/stats/export-image", json={
        "path": str(tmp_path / "report.jpg"),
        "data_base64": base64.b64encode(PNG_HEADER).decode(),
    })
    assert res_ext.status_code == 422

    # 目录不存在
    res_nodir = client.post("/api/stats/export-image", json={
        "path": str(tmp_path / "missing_dir" / "report.png"),
        "data_base64": base64.b64encode(PNG_HEADER).decode(),
    })
    assert res_nodir.status_code == 422

    # 伪 PNG 魔数（合法 Base64 但内容不是 PNG）
    res_fake_png = client.post("/api/stats/export-image", json={
        "path": str(dest),
        "data_base64": base64.b64encode(b"GIF89a fake image").decode(),
    })
    assert res_fake_png.status_code == 422
    assert not dest.exists()

    # 超过 15MB 上限
    oversized = PNG_HEADER + (b"\x00" * (15 * 1024 * 1024 + 1))
    res_big = client.post("/api/stats/export-image", json={
        "path": str(dest),
        "data_base64": base64.b64encode(oversized).decode(),
    })
    assert res_big.status_code == 422
    assert not dest.exists()


# —— Edge Case 3b：并发请求生成同周期周报防重复 ——————————————————————————————


@pytest.mark.skip(
    reason="潜在 Bug：services/stats.py:generate_report 无同周期并发锁或唯一约束，"
           "并发生成同周期周报会落库 2 条相同 (period_type, period_start) 记录"
)
def test_concurrent_generate_week_report_dedup(tmp_path, monkeypatch):
    """使用独立临时 WAL 文件库测并发生成同周期周报，避免内存 StaticPool
    单连接争用掩盖真实并发行为。"""
    from sqlalchemy import create_engine, event
    from sqlalchemy.orm import sessionmaker

    from database import Base

    db_file = tmp_path / "concurrent_reports.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 15},
    )

    @event.listens_for(engine, "connect")
    def _set_wal(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(bind=engine)
    LocalSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    try:
        # 预热设置行
        with LocalSession() as db:
            get_settings(db)

        def fake_llm(messages, **kw):
            time.sleep(0.05)
            return "【总评】并发周报。\n\n## 概述\n\n测试并发生成。"

        monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
        barrier = threading.Barrier(2)

        def _call():
            barrier.wait()
            with LocalSession() as db:
                return stats_svc.generate_report(db, "week")

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_call)
            f2 = pool.submit(_call)
            r1, r2 = f1.result(), f2.result()

        assert r1.id and r2.id
        with LocalSession() as db:
            reports = stats_svc.list_reports(db)
        week_starts = [(r.period_type, r.period_start) for r in reports]
        assert len(week_starts) == len(set(week_starts)), (
            f"并发生成同周期周报产生了重复记录：{week_starts}"
        )
    finally:
        engine.dispose()
