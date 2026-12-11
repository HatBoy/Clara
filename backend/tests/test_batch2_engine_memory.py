"""Batch 2 核心引擎、记忆演化防污染与流式加速专项回归测试。"""

import json
from datetime import datetime, timedelta

from conftest import TestingSessionLocal
from models import BehaviorEvent, EpisodicFact, MemoryRule, Message, Proposal, Task, WorkflowRun
from schemas import MemoryRuleCreate, MemoryRuleUpdate, TaskUpdate
from services import ai_data, preference_slots, tasks, workflows


def test_preference_slots_colon_clock_and_exception_carve():
    """P1-2：冒号钟点不误封整半天；明确例外开放区间精确挖空。"""
    # 普通冒号钟点（无例外）：宁漏勿误，不误封整个下午
    w_plain = preference_slots.parse_avoid_windows(["[排期偏好] 下午15:30后不排会"])
    assert w_plain == []

    # 带例外开放区间的规则：周三下午 12:00-18:00 挖空 15:00-16:00 → [720,900) 和 [960,1080)
    w_ex = preference_slots.parse_avoid_windows(
        ["[会议偏好·用户设定] 周三下午不排会，15:00-16:00 例外开放"]
    )
    assert len(w_ex) == 2
    assert [(w["start_min"], w["end_min"]) for w in w_ex] == [(720, 900), (960, 1080)]
    wed = datetime(2026, 12, 9, 15, 0)  # 周三 15:00
    assert wed.weekday() == 2
    assert preference_slots.hits_window(wed, 60, w_ex) is None
    assert preference_slots.hits_window(datetime(2026, 12, 9, 14, 0), 60, w_ex) is not None
    assert preference_slots.hits_window(datetime(2026, 12, 9, 16, 0), 60, w_ex) is not None

    # compute_structured_anchor 必须保留挖空后的第二段窗（extra_windows）
    anchor = preference_slots.compute_structured_anchor(
        "会议偏好", "周三下午不排会，15:00-16:00 例外开放", 1.0
    )
    assert anchor is not None
    assert (anchor["start_min"], anchor["end_min"]) == (720, 900)
    assert len(anchor.get("extra_windows") or []) == 1
    assert (anchor["extra_windows"][0]["start_min"], anchor["extra_windows"][0]["end_min"]) == (960, 1080)


def test_memory_rule_create_and_update_refresh_structured_anchor():
    """P2-1：手写新建与编辑记忆规则即时计算并刷新 structured_anchor。"""
    with TestingSessionLocal() as db:
        row = ai_data.create_memory_rule(
            db, MemoryRuleCreate(category="边界", content="周五下午别排事")
        )
        assert row.structured_anchor is not None
        assert row.structured_anchor["weekday"] == 4
        assert row.structured_anchor["start_min"] == 720

        # 改为不可解析文本 → 锚点即时清空
        updated = ai_data.update_memory_rule(
            db, row.id, MemoryRuleUpdate(content="工作前先泡一杯手冲咖啡")
        )
        assert updated is not None and updated.structured_anchor is None


def test_finder_propagates_exemptions_and_deep_work_fallback_and_real_load():
    """P1-1 + deep-work 120m 降级 + 真实工时扣减 + alt_slots 多候选。"""
    from agents.scheduler.finder import finder_node

    now = datetime(2026, 12, 14, 9, 0)  # 周一 09:00
    # 制造 09:00-10:30 恰剩 90 分钟空档，之后排满到当日结束，检验 90m 深度任务降级成功
    busy = [(datetime(2026, 12, 14, 10, 30), datetime(2026, 12, 14, 18, 0))]
    state = {
        "now": now,
        "philosophy_ids": ["deep-work"],
        "context": {
            "busy": busy, "busy_meta": [], "weather": {},
            "day_start_min": 540, "day_end_min": 1080,
            "lunch": None, "day_budget": 480, "memory_rules": [],
        },
        "agent_entries": [{
            "task_id": None, "title": "架构方案撰写", "duration": 90,
            "_from_user": False, "_no_budget": True,
            "profile": {"category": "深度脑力", "energy_drain": "高"},
        }],
    }
    out = finder_node(state)
    assert len(out["clean"]) == 1
    assert out["clean"][0].get("_no_budget") is True
    # 首选能落到次日 120m 或当日 90m，且日工时扣减必须是真实时长 90 而非 120
    slot_dt = datetime.fromisoformat(out["clean"][0]["start"])
    base_busy_load = 450 if slot_dt.date() == now.date() else 0
    assert out["day_load"][slot_dt.date()] == base_busy_load + 90
    assert "a0" in out["alt_slots"] and len(out["alt_slots"]["a0"]) >= 1


def test_two_minute_rule_exempts_future_date_and_splits_mixed_batch():
    """两分钟法则：带未来日期提示不短路；混合批次仅剥离两分钟小事。"""
    from agents.scheduler.profiler import _is_two_minute_entry, _two_minute_hit

    future = {"title": "发快递确认短信", "duration": 2, "date_hint": "明天上午",
              "profile": {"est_minutes": 2}}
    assert _is_two_minute_entry(future) is False
    assert _two_minute_hit({"entries": [future]}, ["two-minute"]) is None

    now_quick = {"title": "回条微信", "duration": 2, "profile": {"est_minutes": 2}}
    big_task = {"title": "写季度复盘", "duration": 90, "profile": {"est_minutes": 90}}
    assert _is_two_minute_entry(now_quick) is True
    assert _is_two_minute_entry(big_task) is False
    assert _two_minute_hit({"entries": [now_quick, big_task]}, ["two-minute"]) is None


def test_temp_exception_episodic_fact_shields_telemetry_and_burst_cap():
    """Tier-2 生病/出差临时事实自动屏蔽遥测；单日突发簇压制行为置信。"""
    from agents.reflection import _reflect_candidates

    now = datetime.now()
    with TestingSessionLocal() as db:
        db.add(EpisodicFact(
            topic="健康状况", fact="这两天发烧生病在家休息", source="chat",
            expires_at=now + timedelta(days=3),
        ))
        t = Task(
            id="t-sick", title="产品评审",
            start_time=now.replace(hour=14, minute=0, second=0, microsecond=0),
            end_time=now.replace(hour=15, minute=0, second=0, microsecond=0),
        )
        db.add(t)
        db.commit()

        tasks.update_task(
            db, "t-sick",
            TaskUpdate(start_time=t.start_time + timedelta(hours=1),
                       end_time=t.end_time + timedelta(hours=1)),
        )
        ev = db.query(BehaviorEvent).filter_by(task_id="t-sick").first()
        assert ev is not None
        assert (ev.context or {}).get("temporary_exception") is True
        assert ai_data.aggregate_deviations(db) == []

    # 校验单日突发簇置信上限 ≤0.62，跨日簇上限 ≤0.72（严格 <0.8）
    from services import llm
    orig_aux = llm.call_llm_aux
    try:
        llm.call_llm_aux = lambda *a, **k: json.dumps({
            "candidates": [{
                "category": "排期偏好", "content": "下午不排会",
                "evidence": "三次改期", "confidence": 0.95,
                "signal": "behavior", "source_idx": 0,
            }], "facts": []
        }, ensure_ascii=False)
        c_burst, _, _ = _reflect_candidates(
            [], [], [], now.date(),
            deviations=[{"event_ids": ["1", "2", "3"], "single_day_burst": True}],
        )
        assert c_burst[0]["confidence"] == 0.70

        c_multi, _, _ = _reflect_candidates(
            [], [], [], now.date(),
            deviations=[{"event_ids": ["1", "2", "3"], "single_day_burst": False}],
        )
        assert c_multi[0]["confidence"] == 0.75
    finally:
        llm.call_llm_aux = orig_aux


def test_maintenance_prunes_old_proposals_runs_and_minutes_source_text():
    """夜间维护长期防膨胀：清超期无引用 proposals、脱敏旧 minutes.source_text、清旧 workflow_runs。"""
    now = datetime.now()
    with TestingSessionLocal() as db:
        db.add(Proposal(
            id="p-old-unref", kind="schedule", payload={"items": []},
            outcome="expired", created_at=now - timedelta(days=40),
        ))
        db.add(Proposal(
            id="p-old-ref", kind="schedule", payload={"items": []},
            outcome="expired", created_at=now - timedelta(days=40),
        ))
        db.flush()
        db.add(Message(role="assistant", content="引用的旧卡", proposal_id="p-old-ref"))
        db.add(Proposal(
            id="p-old-min", kind="minutes",
            payload={"summary": "纪要摘要", "source_text": "超长原文" * 1000},
            outcome="accepted", created_at=now - timedelta(days=75),
        ))
        db.add(WorkflowRun(name="morning", run_date=(now - timedelta(days=75)).date()))
        db.commit()

        workflows._run_maintenance(db, now)
        db.expire_all()
        assert db.get(Proposal, "p-old-unref") is None
        assert db.get(Proposal, "p-old-ref") is not None
        m_row = db.get(Proposal, "p-old-min")
        assert m_row is not None and "source_text" not in (m_row.payload or {})
        assert m_row.payload.get("summary") == "纪要摘要"
        assert db.query(WorkflowRun).count() == 0


def test_strategy_json_streamer_emits_only_strategy_markdown():
    """Track B 流式 JSON 解码器：跨 chunk 正确还原转义字符，遇闭合引号立即停推。"""
    from agents.strategist.brain import _StrategyJsonStreamer

    chunks_out: list[str] = []
    streamer = _StrategyJsonStreamer(chunks_out.append)
    payload = (
        '{"strategy": "## 结论\\n第一行：\\"重点\\"\\n\\u4e2d\\u6587",'
        ' "checklist": ["不要泄漏"], "action_items": []}'
    )
    # 故意按 3 字符碎片喂入，测跨 chunk 键名与转义边界
    for i in range(0, len(payload), 3):
        streamer.feed(payload[i:i + 3])
    joined = "".join(chunks_out)
    assert joined == '## 结论\n第一行："重点"\n中文'
    assert "checklist" not in joined and "不要泄漏" not in joined


def test_center_router_deterministic_coach_pre_route(monkeypatch):
    """确定性 coach 预路由：明确拆解/复盘/拖延诉求零 LLM 直达 coach。"""
    from agents.nodes import center_router
    from services import llm

    def _boom(*a, **k):
        raise AssertionError("确定性预路由不应调用 LLM")

    monkeypatch.setattr(llm, "call_llm_aux", _boom)
    assert center_router({"user_input": "帮我拆解一下季度产品发布项目", "pending": None})["intent"] == "coach"
    assert center_router({"user_input": "复盘一下今天的工作节奏", "pending": None})["intent"] == "coach"
