"""既有排期草案阻塞缺陷回归（long-task-split 票 01）。

覆盖：编辑带 task_id 草案的优先级后采纳不再 409；同批重复非空 task_id 去重 /
拦截（不串行覆盖同一任务）；同轮草案卡 + 问询时消息锚点归草案卡且问询仍可消费；
活跃问询时短确认词让位问询（草案靠卡片按钮采纳）。
"""
from datetime import datetime, timedelta
import json
import uuid

from agents.nodes import confirm_shortcut
from conftest import TestingSessionLocal
from models import ModelProvider, Task
from schemas import TaskCreate
from services import ai_data, tasks
from services.ai_data import create_proposal
from services.chat_turn import finalize_turn


def _activate_model() -> None:
    with TestingSessionLocal() as db:
        db.add(ModelProvider(
            name=f"m-{uuid.uuid4().hex[:6]}",
            model_name="deepseek/deepseek-chat",
            is_active=True,
        ))
        db.commit()


def _stream_chat(client, message: str) -> list[dict]:
    events: list[dict] = []
    with client.stream("POST", "/api/ai/chat", json={"message": message}) as resp:
        assert resp.status_code == 200
        for line in resp.iter_lines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def _tomorrow(hour: int) -> str:
    return (datetime.now() + timedelta(days=1)).replace(
        hour=hour, minute=0, second=0, microsecond=0).isoformat()


def _memory_question() -> dict:
    return {"kind": "memory", "entries": [],
            "rule": {"category": "habit", "content": "每天上午先做深度工作"}}


# —— 优先级类型映射 ——————————————————————————————————————————————————————————


def test_modify_priority_on_existing_task_draft_applies(client):
    with TestingSessionLocal() as db:
        task = tasks.create_task(db, TaskCreate(title="写周报", duration_mins=60))
        row = create_proposal(db, kind="schedule", payload={"draft_plan": [
            {"task_id": task.id, "title": "写周报", "start": _tomorrow(10),
             "duration": 60, "priority": 2}]})
        tid, stable = task.id, row.item_ids
    start = _tomorrow(14)
    title_30 = "周报" * 15
    resp = client.post(f"/api/ai/proposals/{row.id}/decide", json={"items": [
        {"item_id": stable[0], "action": "modify",
         "entry": {"title": title_30, "duration": 60, "priority": 1, "start": start}}]})
    assert resp.status_code == 200, resp.text
    assert resp.json()["proposal"]["outcome"] == "modified"
    with TestingSessionLocal() as db:
        saved = db.get(Task, tid)
        assert saved.title == title_30
        assert saved.priority == 1
        assert saved.start_time == datetime.fromisoformat(start)


def test_modify_overlong_title_returns_409_and_rolls_back(client):
    with TestingSessionLocal() as db:
        task = tasks.create_task(db, TaskCreate(title="原标题", duration_mins=60))
        row = create_proposal(db, kind="schedule", payload={"draft_plan": [
            {"task_id": task.id, "title": "原标题", "start": _tomorrow(10),
             "duration": 60, "priority": 2}]})
        tid, stable = task.id, row.item_ids
    resp = client.post(f"/api/ai/proposals/{row.id}/decide", json={"items": [
        {"item_id": stable[0], "action": "modify",
         "entry": {"title": "超" * 31, "duration": 60, "priority": 1, "start": _tomorrow(14)}}]})
    assert resp.status_code == 409
    with TestingSessionLocal() as db:
        assert db.get(Task, tid).title == "原标题"


# —— 重复 task_id ————————————————————————————————————————————————————————————


def test_finalize_turn_dedupes_repeated_task_id_in_draft():
    with TestingSessionLocal() as db:
        task = tasks.create_task(db, TaskCreate(title="写方案", duration_mins=180))
        finalize_turn(db, {
            "final_reply": "排好了",
            "draft_plan": [
                {"task_id": task.id, "title": "写方案·一", "start": _tomorrow(9), "duration": 60},
                {"task_id": task.id, "title": "写方案·二", "start": _tomorrow(11), "duration": 60},
                {"task_id": None, "title": "取快递", "start": _tomorrow(16), "duration": 15},
            ],
            "evidence": [{"idx": 2, "source": "feishu", "title": "快递通知", "time": None}],
        })
        row = next(r for r in ai_data.list_proposals(db) if r.kind == "schedule")
        assert [e["title"] for e in row.payload["draft_plan"]] == ["写方案·一", "取快递"]
        assert row.payload["evidence"][0]["idx"] == 1


def test_apply_plan_entries_rejects_duplicate_task_id():
    import pytest

    with TestingSessionLocal() as db:
        task = tasks.create_task(db, TaskCreate(title="写方案", duration_mins=180))
        with pytest.raises(ValueError, match="重复任务"):
            tasks.apply_plan_entries(db, [
                {"task_id": task.id, "title": "写方案", "start": _tomorrow(9), "duration": 60},
                {"task_id": task.id, "title": "写方案", "start": _tomorrow(11), "duration": 60},
            ])
        assert db.get(Task, task.id).start_time is None


def test_decide_rejects_card_writing_same_task_twice(client):
    with TestingSessionLocal() as db:
        task = tasks.create_task(db, TaskCreate(title="写方案", duration_mins=180))
        row = create_proposal(db, kind="schedule", payload={"draft_plan": [
            {"task_id": task.id, "title": "写方案", "start": _tomorrow(9), "duration": 60},
            {"task_id": task.id, "title": "写方案", "start": _tomorrow(11), "duration": 60},
        ]})
        tid, pid, stable = task.id, row.id, row.item_ids
    resp = client.post(f"/api/ai/proposals/{pid}/decide", json={"items": [
        {"item_id": i, "action": "accept"} for i in stable]})
    assert resp.status_code == 409
    with TestingSessionLocal() as db:
        assert db.get(Task, tid).start_time is None  # 整批回滚，原任务未被平移
    assert client.get(f"/api/ai/proposals/{pid}").json()["settled_count"] == 0


# —— 单外键消息锚点 ——————————————————————————————————————————————————————————


def test_draft_card_keeps_anchor_over_memory_question(client):
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "草案已出；另外要记住「每天上午先做深度工作」吗？",
            "question_plan": _memory_question(),
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(10), "duration": 60}],
        })
        rows = ai_data.list_proposals(db)
        draft = next(r for r in rows if r.kind == "schedule")
        question = next(r for r in rows if r.kind == "question")
        assert ai_data.active_draft(db)["proposal_id"] == draft.id
        pending = ai_data.active_pending(db)
        assert pending["proposal_id"] == question.id and pending["origin"] == "strategist"
    # 刷新会话：消息重拉后锚点仍指向草案卡（前端按 proposalId 渲染卡片），且不外泄内部 _question_id
    messages = client.get("/api/ai/messages").json()
    assert messages[-1]["proposal_id"] == draft.id
    draft_out = client.get(f"/api/ai/proposals/{draft.id}").json()
    assert "_question_id" not in draft_out["payload"]


def test_draft_card_keeps_anchor_over_preflight_card(client):
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "方案与草案已就绪",
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(14), "duration": 60}],
            "preflight": {"headline": "今日建议", "checklist": ["先列提纲"]},
        })
        draft = next(r for r in ai_data.list_proposals(db) if r.kind == "schedule")
    messages = client.get("/api/ai/messages").json()
    assert messages[-1]["proposal_id"] == draft.id


def test_draft_card_keeps_anchor_over_applied_row():
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "牙医已安排；写周报给你出了草案",
            "applied_plan": [{"task_id": None, "title": "牙医",
                              "start": _tomorrow(9), "duration": 60}],
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(14), "duration": 60}],
        })
        draft = next(r for r in ai_data.list_proposals(db, unresolved_only=True)
                     if r.kind == "schedule")
        assert ai_data.list_messages(db)[-1].proposal_id == draft.id
        assert ai_data.active_draft(db)["proposal_id"] == draft.id


def test_question_resolution_leaves_draft_card_actionable():
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "草案已出；要记住这条习惯吗？",
            "question_plan": _memory_question(),
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(10), "duration": 60}],
        })
        question = ai_data.active_pending(db)["proposal_id"]
        ai_data.append_message(db, role="user", content="好的")
        finalize_turn(db, {"final_reply": "已记住。",
                           "resolved_proposal": {"proposal_id": question,
                                                 "outcome": "accepted"}})
        assert ai_data.active_pending(db) is None
        assert ai_data.active_draft(db) is not None


def test_short_ack_yields_to_pending_question():
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "草案已出；要记住这条习惯吗？",
            "question_plan": _memory_question(),
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(10), "duration": 60}],
        })
        pending = ai_data.active_pending(db)
    assert confirm_shortcut({"user_input": "好的", "pending": pending}) == {}
    with TestingSessionLocal() as db:
        assert tasks.list_tasks(db) == []


def test_quick_confirm_applied_event_carries_confirmed_proposal_id(client):
    _activate_model()
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "已出草案",
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(10), "duration": 60}],
        })
        draft_id = ai_data.active_draft(db)["proposal_id"]
    events = _stream_chat(client, "好的")
    applied = next(e for e in events if e["type"] == "applied")
    assert applied["proposal_id"] == draft_id
    assert [t["title"] for t in applied["tasks"]] == ["写周报"]


def test_quick_confirm_chat_blocks_duplicate_task_id_card(client):
    _activate_model()
    with TestingSessionLocal() as db:
        task = tasks.create_task(db, TaskCreate(title="写方案", duration_mins=180))
        row = create_proposal(db, kind="schedule", payload={"draft_plan": [
            {"task_id": task.id, "title": "写方案", "start": _tomorrow(9), "duration": 60},
            {"task_id": task.id, "title": "写方案", "start": _tomorrow(11), "duration": 60},
        ]})
        ai_data.append_message(db, role="assistant", content="已出草案", proposal_id=row.id)
        tid = task.id
    events = _stream_chat(client, "好的")
    assert all(e["type"] != "applied" for e in events)
    reply = next(e["content"] for e in events if e["type"] == "reply")
    assert "没有写入" in reply
    with TestingSessionLocal() as db:
        assert db.get(Task, tid).start_time is None


def test_settling_draft_via_button_keeps_linked_question_active(client):
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "草案已出；要记住这条习惯吗？",
            "question_plan": _memory_question(),
            "draft_plan": [{"task_id": None, "title": "写周报",
                            "start": _tomorrow(10), "duration": 60}],
        })
        draft = next(r for r in ai_data.list_proposals(db) if r.kind == "schedule")
        question_id = ai_data.active_pending(db)["proposal_id"]
        pid, stable = draft.id, draft.item_ids
    resp = client.post(f"/api/ai/proposals/{pid}/decide", json={"items": [
        {"item_id": stable[0], "action": "accept"}]})
    assert resp.status_code == 200
    with TestingSessionLocal() as db:
        assert ai_data.active_draft(db) is None
        pending = ai_data.active_pending(db)
        assert pending is not None and pending["proposal_id"] == question_id


def test_inbox_card_keeps_anchor_and_links_memory_question(client):
    with TestingSessionLocal() as db:
        finalize_turn(db, {
            "final_reply": "待办已整理；要记住这条习惯吗？",
            "question_plan": _memory_question(),
            "inbox_items": [{"title": "整理会议纪要", "duration": 30}],
        })
        inbox = next(r for r in ai_data.list_proposals(db) if r.kind == "inbox")
        question = next(r for r in ai_data.list_proposals(db) if r.kind == "question")
        assert ai_data.active_pending(db)["proposal_id"] == question.id
    messages = client.get("/api/ai/messages").json()
    assert messages[-1]["proposal_id"] == inbox.id
    assert "_question_id" not in client.get(f"/api/ai/proposals/{inbox.id}").json()["payload"]
