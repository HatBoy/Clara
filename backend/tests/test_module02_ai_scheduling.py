"""模块 02：AI 排期与长任务智能拆解引擎（P0）——面向公开边界的自动化测试。

严格遵循 `.scratch/test-plan.md`【模块 02】清单与仓库测试红线：
- 仅通过 HTTP API、Agent/Service 公开入口切入，不断言内部私有状态。
- LLM 替身统一打单点 `services.llm.call_llm`；复用 `conftest.py` 与 `qa_helpers.py`。
- 严禁修改任何现有业务源码；若用例暴露真实业务缺陷，以 `pytest.mark.skip` 标记并披露。
"""

import asyncio
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import agents.nodes as nodes_mod
import services.llm as llm_svc
import services.tasks as tasks_svc
from agents.prompts import CHAT_SUMMARY_PROMPT, MINUTES_PROMPT, TASK_SPLIT_PROMPT
from conftest import TestingSessionLocal, override_get_db
from database import Base, get_db
from main import app
from models import Proposal, Task
from qa_helpers import (
    KEY_ADJUDICATOR,
    KEY_PROFILER,
    KEY_ROUTER,
    MultiKeyLLMCapture,
    activate_model,
    chat_events,
    events_by_type,
    first_of,
    freeze_pipeline_clock,
    patch_nodes_session,
    patch_scheduler_inputs,
    settle_draft,
)
from services import ai_data, chat_turn, proposal_decisions, undo


def _anchor() -> datetime:
    """固定周三 09:00 锚点，避免跨午夜与相对日飘移。"""
    return datetime(2026, 11, 25, 9, 0, 0)


def _setup_pipeline(monkeypatch, anchor: datetime | None = None):
    """统一的排期/对话管线测试隔离环境（复用 qa_helpers）。"""
    ts = anchor or _anchor()
    activate_model()
    freeze_pipeline_clock(monkeypatch, ts)
    patch_nodes_session(monkeypatch)
    patch_scheduler_inputs(monkeypatch, anchor=ts, patch_settings=False)


def _make_file_db(tmp_path: Path):
    """创建独立文件 SQLite 库（用于验证多线程并发写入与 WAL/锁语义）。"""
    db_file = tmp_path / "module02_concurrency.db"
    eng = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 10},
    )

    @event.listens_for(eng, "connect")
    def _pragmas(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA busy_timeout=5000")
        cur.close()

    Base.metadata.create_all(eng)
    session_factory = sessionmaker(bind=eng, autoflush=False, expire_on_commit=False)
    return eng, session_factory


# ── Happy Path ──────────────────────────────────────────────────────────


def test_chat_schedule_draft_decide_closed_loop(client: TestClient, monkeypatch):
    """对话排期 → SSE draft 草案卡 → POST /api/ai/proposals/{id}/decide 服务端结算闭环。"""
    _setup_pipeline(monkeypatch)
    fake_llm = MultiKeyLLMCapture(
        replies={
            KEY_ROUTER: json.dumps({"intent": "schedule"}, ensure_ascii=False),
            KEY_PROFILER: json.dumps(
                {
                    "entries": [
                        {
                            "title": "架构评审会",
                            "duration": 60,
                            "priority": "high",
                            "energy": "high",
                            "date_hint": "2026-11-26",
                        }
                    ]
                },
                ensure_ascii=False,
            ),
            KEY_ADJUDICATOR: lambda user: json.dumps(
                {
                    "decisions": [
                        {
                            "idx": 0,
                            "start": "2026-11-26T10:00:00",
                            "duration": 60,
                            "reason": "上午高精力空档适合评审",
                        }
                    ],
                    "reply": "已为你生成架构评审会的排期草案。",
                },
                ensure_ascii=False,
            ),
        },
        default="好的，已处理。",
    )
    monkeypatch.setattr(llm_svc, "call_llm", fake_llm)

    events = chat_events(client, "帮我把明天的架构评审会安排一下，大概一小时")
    types = [e.get("type") for e in events]
    assert "message" in types
    assert "done" == types[-1]
    assert not events_by_type(events, "error"), f"意外错误帧: {events_by_type(events, 'error')}"

    draft_ev = first_of(events, "draft")
    assert draft_ev is not None, f"未收到 draft 帧，实际事件: {events}"
    proposal_id = draft_ev["proposal_id"]
    draft_plan = draft_ev["draft_plan"]
    assert len(draft_plan) == 1
    assert draft_plan[0]["title"] == "架构评审会"

    # 按服务端稳定 item_ids 结算确认
    created_tasks = settle_draft(client, proposal_id, draft_plan, outcome="accepted")
    assert len(created_tasks) == 1
    assert created_tasks[0]["title"] == "架构评审会"
    assert created_tasks[0]["start_time"] is not None

    # 草案状态更新为已决（accepted）
    prop_resp = client.get(f"/api/ai/proposals/{proposal_id}")
    assert prop_resp.status_code == 200
    assert prop_resp.json()["outcome"] == "accepted"

    # 不再出现在未决列表
    unresolved = client.get("/api/ai/proposals", params={"unresolved": True}).json()
    assert proposal_id not in [p["id"] for p in unresolved]


def test_long_task_split_atomic_replace_and_undo_rollback(client: TestClient, monkeypatch):
    """时长 >120m 长任务拆解 → split 草案卡 → 确认原子替换 → POST /api/undo 回滚恢复。"""
    _setup_pipeline(monkeypatch)
    fake_llm = MultiKeyLLMCapture(
        replies={
            TASK_SPLIT_PROMPT: json.dumps(
                {
                    "skip": False,
                    "reply": "已拆解为 3 个可执行的阶段。",
                    "items": [
                        {"title": "梳理季度报告大纲", "duration": 45, "energy": "high"},
                        {"title": "汇总业务核心指标", "duration": 60, "energy": "medium"},
                        {"title": "撰写结论与下季规划", "duration": 60, "energy": "high"},
                    ],
                },
                ensure_ascii=False,
            ),
        },
        default=json.dumps({"skip": False, "items": []}, ensure_ascii=False),
    )
    monkeypatch.setattr(llm_svc, "call_llm", fake_llm)

    start = datetime(2026, 11, 26, 9, 0, 0)
    end = start + timedelta(minutes=180)
    src_resp = client.post(
        "/api/tasks",
        json={
            "title": "编写季度总结报告",
            "notes": "重点包含 Q4 增长分析",
            "start_time": start.isoformat(),
            "end_time": end.isoformat(),
            "priority": 1,
        },
    )
    assert src_resp.status_code == 201, src_resp.text
    src_id = src_resp.json()["id"]

    split_resp = client.post(f"/api/tasks/{src_id}/split", json={"mode": "auto"})
    assert split_resp.status_code == 201, split_resp.text
    proposal = split_resp.json()
    proposal_id = proposal["id"]
    assert proposal["kind"] == "split"
    items = proposal["payload"]["items"]
    assert 2 <= len(items) <= 6
    assert len(proposal["item_ids"]) == len(items)

    # 验证块时长落在 30–90m 且为 15m 步长，若已排期则保持先后顺序
    prev_end: datetime | None = None
    for item in items:
        assert 30 <= item["duration"] <= 90
        assert item["duration"] % 15 == 0
        if item.get("start"):
            cur_start = datetime.fromisoformat(item["start"])
            if prev_end is not None:
                assert cur_start >= prev_end
            prev_end = cur_start + timedelta(minutes=item["duration"])

    # 确认采纳全部子块
    decide_resp = client.post(
        f"/api/ai/proposals/{proposal_id}/decide",
        json={"items": [{"item_id": iid, "action": "accept"} for iid in proposal["item_ids"]]},
    )
    assert decide_resp.status_code == 200, decide_resp.text
    decide_data = decide_resp.json()
    assert decide_data["replaced_task_id"] == src_id
    created_ids = [r["task_id"] for r in decide_data["receipts"]]
    assert len(created_ids) == len(items)

    # 原大任务已被替换软删，全部子块真实落库
    assert client.get(f"/api/tasks/{src_id}").status_code == 404
    for cid in created_ids:
        t_resp = client.get(f"/api/tasks/{cid}")
        assert t_resp.status_code == 200
        assert t_resp.json()["split_from_id"] == src_id

    # 调用 POST /api/undo 原子回滚：恢复原大任务并清除全部子块
    undo_resp = client.post("/api/undo")
    assert undo_resp.status_code == 200, undo_resp.text

    restored = client.get(f"/api/tasks/{src_id}")
    assert restored.status_code == 200
    assert restored.json()["title"] == "编写季度总结报告"
    for cid in created_ids:
        assert client.get(f"/api/tasks/{cid}").status_code == 404


def test_meeting_minutes_partial_accept_and_reject(client: TestClient, monkeypatch):
    """会后纪要提炼行动项 → 逐条采纳部分行动项并拒绝其余项 → 仅被采纳项创建任务。"""
    activate_model()
    fake_llm = MultiKeyLLMCapture(
        replies={
            MINUTES_PROMPT: json.dumps(
                {
                    "headline": "项目周会明确了联调与文档两项后续动作",
                    "items": [
                        {"title": "完成支付回调接口联调", "duration": 60, "priority": "high"},
                        {"title": "更新部署运维手册", "duration": 45, "priority": "medium"},
                    ],
                },
                ensure_ascii=False,
            ),
        },
        default="",
    )
    monkeypatch.setattr(llm_svc, "call_llm", fake_llm)

    resp = client.post(
        "/api/ai/meeting-minutes",
        json={"text": "今天周会讨论了上线计划，张三负责完成支付回调接口联调，李四负责更新部署运维手册。"},
    )
    assert resp.status_code == 201, resp.text
    prop = resp.json()
    proposal_id = prop["id"]
    assert prop["kind"] == "minutes"
    item_ids = prop["item_ids"]
    assert len(item_ids) == 2

    # 采纳第一条，拒绝第二条
    decide_resp = client.post(
        f"/api/ai/proposals/{proposal_id}/decide",
        json={
            "items": [
                {"item_id": item_ids[0], "action": "accept"},
                {"item_id": item_ids[1], "action": "reject", "reason": "由他人跟进"},
            ]
        },
    )
    assert decide_resp.status_code == 200, decide_resp.text
    receipts = decide_resp.json()["receipts"]
    assert receipts[0]["task_id"] is not None
    assert receipts[1]["task_id"] is None

    # 验证仅被采纳项落库
    all_tasks = client.get("/api/tasks").json()
    titles = [t["title"] for t in all_tasks]
    assert "完成支付回调接口联调" in titles
    assert "更新部署运维手册" not in titles

    # 草案状态已结算
    final_prop = client.get(f"/api/ai/proposals/{proposal_id}").json()
    assert final_prop["outcome"] == "accepted"


# ── Edge & Failure Cases ────────────────────────────────────────────────


@pytest.mark.parametrize("bad_msg", ["", "   ", "\n\t\n"])
def test_chat_empty_or_whitespace_message_rejected(client: TestClient, bad_msg: str):
    """发送空字符串或纯空白/换行至 POST /api/ai/chat 必须返回 422。"""
    resp = client.post("/api/ai/chat", json={"message": bad_msg})
    assert resp.status_code == 422


def test_session_compact_summarizes_history_and_preserves_pending_draft(client: TestClient, monkeypatch):
    """连续构造超长历史对话并挂未决草案 → POST /api/ai/session/compact 压缩且不丢失待决草案。"""
    activate_model()
    with TestingSessionLocal() as db:
        prop = ai_data.create_proposal(
            db,
            kind="schedule",
            payload={"draft_plan": [{"title": "待确认评审", "duration": 60, "start": "2026-11-26T10:00:00"}]},
        )
        pending_id = prop.id
        for i in range(18):
            role = "user" if i % 2 == 0 else "assistant"
            msg = ai_data.append_message(
                db,
                role=role,
                content=f"第 {i} 轮讨论关于产品迭代排期与里程碑的详细沟通内容。" * 4,
                proposal_id=pending_id if i == 17 else None,
            )
            assert msg.id is not None

    fake_llm = MultiKeyLLMCapture(
        replies={
            CHAT_SUMMARY_PROMPT: "用户正在推进产品迭代排期，并有一张「待确认评审」排期草案等待确认。",
        },
        default="历史对话摘要。",
    )
    monkeypatch.setattr(llm_svc, "call_llm", fake_llm)

    resp = client.post("/api/ai/session/compact")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["compacted"] > 0
    assert body["reason"] is None

    # 待决草案仍存在且处于未决状态
    unresolved = client.get("/api/ai/proposals", params={"unresolved": True}).json()
    assert pending_id in [p["id"] for p in unresolved]


@pytest.mark.parametrize(
    "fault",
    [
        TimeoutError("LLM request timed out"),
        "{not valid json",
        "",
    ],
)
def test_llm_fault_degrades_gracefully_for_chat_and_split(client: TestClient, monkeypatch, fault):
    """LLM 超时 / 非法截断 JSON / 空响应：SSE 正常发 error+done，拆解 503 且不写半成品/不污染撤销栈。"""
    _setup_pipeline(monkeypatch)
    src = client.post(
        "/api/tasks",
        json={
            "title": "重构结算模块",
            "start_time": "2026-11-26T09:00:00",
            "end_time": "2026-11-26T12:00:00",
        },
    )
    assert src.status_code == 201
    src_id = src.json()["id"]

    # 记录动作前撤销栈状态
    undo_before = client.get("/api/undo").json()

    def _bad_llm(messages, *, json_mode=False, max_tokens=None, on_chunk=None):
        if isinstance(fault, Exception):
            raise fault
        return fault

    monkeypatch.setattr(llm_svc, "call_llm", _bad_llm)

    # 1) 对话排期：不崩溃，流必须以 done 闭合，且不产生半成品任务
    events = chat_events(client, "帮我明天上午十点安排需求评审一小时")
    assert events, "SSE 应至少返回闭合帧"
    assert events[-1].get("type") == "done"
    tasks_after_chat = client.get("/api/tasks").json()
    assert [t["id"] for t in tasks_after_chat] == [src_id]

    # 2) 任务拆解（关闭规则兜底）：应返回 503，不改原任务，不污染撤销栈
    split_resp = client.post(
        f"/api/tasks/{src_id}/split",
        json={"mode": "auto", "allow_rule_fallback": False},
    )
    assert split_resp.status_code == 503, f"期望 503，实际 {split_resp.status_code}: {split_resp.text}"
    assert client.get(f"/api/tasks/{src_id}").status_code == 200
    assert client.get("/api/undo").json() == undo_before


def test_concurrent_proposal_decide_prevents_double_write(tmp_path: Path):
    """同一草案并发重复采纳（文件 SQLite）：同一 item_id 仅写入 1 条任务，不双写。"""
    eng, session_factory = _make_file_db(tmp_path)
    orig_override = app.dependency_overrides.get(get_db)

    def _file_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _file_db
    try:
        with session_factory() as db:
            prop = ai_data.create_proposal(
                db,
                kind="schedule",
                payload={
                    "draft_plan": [
                        {"title": "并发测试会议", "duration": 45, "start": "2026-11-26T14:00:00"},
                    ]
                },
            )
            pid = prop.id
            iid = prop.item_ids[0]

        def _decide_once():
            local_client = TestClient(app)
            return local_client.post(
                f"/api/ai/proposals/{pid}/decide",
                json={"items": [{"item_id": iid, "action": "accept"}]},
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_decide_once)
            f2 = pool.submit(_decide_once)
            r1, r2 = f1.result(), f2.result()

        # 允许幂等双 200，或一方 200 另一方 409 已决冲突，但不允许 500
        statuses = sorted([r1.status_code, r2.status_code])
        assert statuses in ([200, 200], [200, 409]), f"异常状态码组合: {statuses}, body: {r1.text} | {r2.text}"

        with session_factory() as db:
            created = db.query(Task).filter(Task.title == "并发测试会议", Task.is_deleted.is_(False)).all()
            assert len(created) == 1, f"并发采纳产生了 {len(created)} 条任务"
            if r1.status_code == 200 and r2.status_code == 200:
                assert r1.json()["receipts"][0]["task_id"] == r2.json()["receipts"][0]["task_id"]
    finally:
        if orig_override is not None:
            app.dependency_overrides[get_db] = orig_override
        else:
            app.dependency_overrides.pop(get_db, None)
        eng.dispose()


def test_concurrent_chat_turn_lock_serializes_requests(monkeypatch):
    """上一轮对话未结束时发起第二轮请求：chat_turn 轮次锁应发出排队提示并严格串行。"""
    order: list[str] = []
    first_entered = threading.Event()
    release_first = threading.Event()

    class _FakeGraph:
        def stream(self, state, stream_mode=None):
            msg = state["user_input"]
            order.append(f"start:{msg}")
            if msg == "first":
                first_entered.set()
                release_first.wait(timeout=5)
            time.sleep(0.05)
            order.append(f"end:{msg}")
            yield ("values", {"final_reply": f"回复:{msg}"})

    async def _run_two():
        ev1: list[dict] = []
        ev2: list[dict] = []

        async def _consume(msg: str, bucket: list[dict]):
            async for ev in chat_turn.stream_turn_events(msg, lambda: _FakeGraph()):
                bucket.append(ev)

        t1 = asyncio.create_task(_consume("first", ev1))
        # 等待第一轮持有锁并进入图执行
        while not first_entered.is_set():
            await asyncio.sleep(0.01)

        t2 = asyncio.create_task(_consume("second", ev2))
        await asyncio.sleep(0.05)
        release_first.set()
        await asyncio.gather(t1, t2)
        return ev1, ev2

    chat_turn.reset_turn_lock()
    ev1, ev2 = asyncio.run(_run_two())

    assert order == ["start:first", "end:first", "start:second", "end:second"]
    assert any(e.get("type") == "status" and "排队" in e.get("text", "") for e in ev2)
    assert first_of(ev1, "reply")["content"] == "回复:first"
    assert first_of(ev2, "reply")["content"] == "回复:second"


def test_multi_item_decide_midway_db_failure_rolls_back_atomically(client: TestClient, monkeypatch):
    """多条目采纳中途注入数据库异常：整批原子回滚，无部分落库，草案状态仍未决。"""
    with TestingSessionLocal() as db:
        prop = ai_data.create_proposal(
            db,
            kind="schedule",
            payload={
                "draft_plan": [
                    {"title": "事务回滚任务一", "duration": 30, "start": "2026-11-26T09:00:00"},
                    {"title": "事务回滚任务二", "duration": 30, "start": "2026-11-26T10:00:00"},
                ]
            },
        )
        pid = prop.id
        iids = list(prop.item_ids)

    real_create = tasks_svc.create_task
    call_count = {"n": 0}

    def _flaky_create(db, body, *, task_id=None):
        call_count["n"] += 1
        if call_count["n"] == 2:
            raise RuntimeError("模拟中途数据库写入故障")
        return real_create(db, body, task_id=task_id)

    monkeypatch.setattr(tasks_svc, "create_task", _flaky_create)

    with pytest.raises(RuntimeError, match="模拟中途数据库写入故障"):
        with TestingSessionLocal() as db:
            proposal_decisions.decide(
                db,
                pid,
                [
                    {"item_id": iids[0], "action": "accept"},
                    {"item_id": iids[1], "action": "accept"},
                ],
            )

    # 校验整批已回滚：两条任务均不存在，草案仍未决
    all_tasks = client.get("/api/tasks").json()
    titles = [t["title"] for t in all_tasks]
    assert "事务回滚任务一" not in titles
    assert "事务回滚任务二" not in titles

    prop_after = client.get(f"/api/ai/proposals/{pid}").json()
    assert prop_after["outcome"] is None
    assert len(prop_after["item_ids"]) == 2


def test_accept_item_rejects_stale_snapshot_and_session_clear_keeps_proposals(client: TestClient):
    """accept-item 拒绝错位快照（409）；POST /api/ai/session/clear 清空消息但保留待决草案。"""
    with TestingSessionLocal() as db:
        prop = ai_data.create_proposal(
            db,
            kind="schedule",
            payload={
                "draft_plan": [{"title": "快照校验任务", "duration": 30, "start": "2026-11-26T15:00:00"}]
            },
        )
        pid = prop.id
        ai_data.append_message(db, role="user", content="测试消息")
        ai_data.append_message(db, role="assistant", content="回复消息", proposal_id=pid)

    stale_resp = client.post(
        f"/api/ai/proposals/{pid}/accept-item",
        json={
            "index": 0,
            "expected": [{"title": "已被篡改的标题", "duration": 30, "start": "2026-11-26T15:00:00"}],
        },
    )
    assert stale_resp.status_code == 409

    clear_resp = client.post("/api/ai/session/clear")
    assert clear_resp.status_code == 204
    assert client.get("/api/ai/messages").json() == []

    # 草案仍保留
    assert client.get(f"/api/ai/proposals/{pid}").status_code == 200
