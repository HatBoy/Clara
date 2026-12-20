"""模块 04：记忆系统与时间策略引擎 自动化测试（对照 .scratch/test-plan.md）。

覆盖边界（Seam）：
- HTTP API：
  - GET/POST/PATCH/DELETE /api/ai/memory-rules, POST /api/ai/memory-rules/conflict-check
  - GET/DELETE /api/ai/episodic-facts
  - GET /api/strategy/focus, GET/POST /api/strategy/calibrations,
    POST /api/strategy/rules/{rule_id}/pause, GET /api/strategy/overload,
    POST /api/strategy/tasks/{task_id}/icebreak
- Service / Agent 公开入口：
  - services.episodic（upsert_fact / search_facts / delete_fact）
  - agents.reflection.run_reflection（单点替身 services.llm.call_llm_aux）
  - agents.arbiter（arbitrate_rules / filter_dismissed）
"""

import json
from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import func, select, text

from conftest import TestingSessionLocal
from models import BehaviorEvent, EpisodicFact, EstimatePreference, MemoryRule, Task
from agents import arbiter, reflection
from services import ai_data, episodic
from services.settings import get_settings


# —— Happy Path 1：规则增改查、冲突检测、暂停出排期上下文、删除进纠偏账 ——


def test_memory_rules_crud_conflict_pause_and_context_isolation(client):
    """规则创建 → 查询 → 编辑 → 冲突预检 → 暂停后不再注入排期上下文 → 恢复 → 删除进纠偏账。"""
    # 1. 创建偏好规则
    resp = client.post(
        "/api/ai/memory-rules",
        json={"category": "会议", "content": "每天上午不排会", "evidence": "用户手动设置"},
    )
    assert resp.status_code == 201
    created = resp.json()
    rule_id = created["id"]
    assert created["source"] == "user_manual"
    assert created["confidence"] == 1.0

    # 2. 列表可见
    rules = client.get("/api/ai/memory-rules").json()
    assert any(r["id"] == rule_id and r["content"] == "每天上午不排会" for r in rules)

    # 3. 冲突检测：提交高相似/语义相悖规则应检出冲突
    conflict = client.post(
        "/api/ai/memory-rules/conflict-check",
        json={"category": "会议", "content": "每天上午要排会"},
    )
    assert conflict.status_code == 200
    hits = conflict.json()["conflicts"]
    assert any(h["id"] == rule_id and h["similarity"] >= 0.6 for h in hits)

    # 4. 排除自身后不应再命中自身冲突
    self_excluded = client.post(
        "/api/ai/memory-rules/conflict-check",
        json={"category": "会议", "content": "每天上午不排会", "exclude_id": rule_id},
    )
    assert self_excluded.status_code == 200
    assert self_excluded.json()["conflicts"] == []

    # 5. 修改规则内容
    patched = client.patch(
        f"/api/ai/memory-rules/{rule_id}",
        json={"content": "每天上午不安排会议"},
    )
    assert patched.status_code == 200
    assert patched.json()["content"] == "每天上午不安排会议"

    # 6. 未暂停时排期注入上下文应包含该规则
    with TestingSessionLocal() as db:
        inj_before = ai_data.injected_rules(db, with_personality=False)
        assert any("每天上午不安排会议" in line for line in inj_before.all)

    # 7. 本周暂停：注入行携带「仅在…之后执行」标记，避让窗对本周豁免、对暂停期后仍生效
    paused = client.post(f"/api/strategy/rules/{rule_id}/pause", params={"pause": True})
    assert paused.status_code == 200
    until_iso = paused.json()["pause_until"]
    assert until_iso is not None
    until_date = date.fromisoformat(until_iso)
    with TestingSessionLocal() as db:
        from services import preference_slots

        inj_paused = ai_data.injected_rules(db, with_personality=False)
        assert any(f"[仅在{until_iso}之后执行]" in line for line in inj_paused.all)
        windows = preference_slots.parse_avoid_windows(inj_paused.all)
        assert not preference_slots.hits_window(datetime.combine(until_date, time(10)), 30, windows)
        assert preference_slots.hits_window(datetime.combine(until_date + timedelta(days=1), time(10)), 30, windows)

    # 8. 恢复暂停后移除前缀标记，本周重新生效
    resumed = client.post(f"/api/strategy/rules/{rule_id}/pause", params={"pause": False})
    assert resumed.status_code == 200
    assert resumed.json()["pause_until"] is None
    with TestingSessionLocal() as db:
        inj_resumed = ai_data.injected_rules(db, with_personality=False)
        assert any("每天上午不安排会议" in line and "[仅在" not in line for line in inj_resumed.all)

    # 9. 删除后不可见，且写入纠偏账拦截非 user 信号重复推荐
    deleted = client.delete(f"/api/ai/memory-rules/{rule_id}")
    assert deleted.status_code == 204
    assert all(r["id"] != rule_id for r in client.get("/api/ai/memory-rules").json())

    with TestingSessionLocal() as db:
        kept, dropped = arbiter.filter_dismissed(
            db,
            [
                {"category": "会议", "content": "每天上午不安排会议", "signal": "adjudication"},
                {"category": "会议", "content": "每天上午不安排会议", "signal": "user"},
            ],
        )
        assert dropped == 1
        assert len(kept) == 1 and kept[0]["signal"] == "user"


# —— Happy Path 2：FTS5 情节记忆写入、中英文检索与同步删除 ——


def test_episodic_facts_write_search_and_fts_delete_sync(client):
    """写入中英文情节事实 → trigram 检索命中 → DELETE API 同步清除主表与 FTS 虚表。"""
    with TestingSessionLocal() as db:
        zh1 = episodic.upsert_fact(db, topic="健康", fact="这周感冒需要多休息", expires_days=7)
        zh2 = episodic.upsert_fact(db, topic="出差", fact="下周三到周五去上海出差", expires_days=14)
        en1 = episodic.upsert_fact(
            db, topic="finance", fact="Quarterly budget review next Monday", expires_days=10
        )
        assert zh1 and zh2 and en1

        # 中文关键词/子串 trigram 命中
        zh_hits = episodic.search_facts(db, "去上海出差")
        assert [h.id for h in zh_hits] == [zh2.id]

        # 英文子串 trigram 命中（大小写不敏感）
        en_hits = episodic.search_facts(db, "quarterly budget")
        assert [h.id for h in en_hits] == [en1.id]

    # GET API 列出全部 3 条事实
    listed = client.get("/api/ai/episodic-facts")
    assert listed.status_code == 200
    assert len(listed.json()) == 3

    # DELETE API 删除其中一条
    del_resp = client.delete(f"/api/ai/episodic-facts/{zh2.id}")
    assert del_resp.status_code == 204

    # 再次删除同 id 返回 404
    assert client.delete(f"/api/ai/episodic-facts/{zh2.id}").status_code == 404

    # 主表、FTS 虚表与检索均同步清除该条
    with TestingSessionLocal() as db:
        assert db.get(EpisodicFact, zh2.id) is None
        assert episodic.search_facts(db, "去上海出差") == []
        fts_count = db.execute(text("SELECT count(*) FROM episodic_facts_fts")).scalar()
        table_count = db.scalar(select(func.count()).select_from(EpisodicFact))
        assert fts_count == table_count == 2


# —— Happy Path 3：滞留任务 15m 破冰与日过载评估 ——


def test_stalled_task_icebreak_creates_15m_starter_and_subtask(client):
    """对长期滞留任务调用 POST /api/strategy/tasks/{id}/icebreak，生成 15m 微启动任务并挂子任务。"""
    src_resp = client.post(
        "/api/tasks",
        json={"title": "撰写年度技术架构演进白皮书", "duration_mins": 180, "priority": 2},
    )
    assert src_resp.status_code == 201
    src_id = src_resp.json()["id"]

    # 未配置 LLM 时走确定性零 LLM 破冰
    ice_resp = client.post(f"/api/strategy/tasks/{src_id}/icebreak")
    assert ice_resp.status_code == 200
    ice = ice_resp.json()
    assert ice["id"] != src_id
    assert ice["duration_mins"] == 15
    assert "破冰" in ice["title"]
    assert "撰写年度技术架构演进白皮书" in (ice.get("notes") or "")

    # 原任务子任务清单挂入破冰启动项
    src_after = client.get(f"/api/tasks/{src_id}").json()
    assert len(src_after.get("subtasks") or []) >= 1


def test_day_overload_detection_back_to_back_and_half_day_cap(client):
    """背靠背 ≥3 场会议与单半天 ≥3.5h 会议均触发过载信号；插入精力恢复后解除。"""
    target_day = date.today() + timedelta(days=3)
    midnight = datetime.combine(target_day, time.min)

    with TestingSessionLocal() as db:
        s = get_settings(db)
        s.calendar_start_min, s.calendar_end_min = 540, 1080
        # 连续 3 场背靠背会议（间隔 < 30m，标题匹配 MEETING_KEYWORDS_RE）
        db.add_all([
            Task(title="产品需求评审", start_time=midnight + timedelta(hours=9), end_time=midnight + timedelta(hours=10), duration_mins=60),
            Task(title="研发周会议", start_time=midnight + timedelta(hours=10, minutes=10), end_time=midnight + timedelta(hours=11), duration_mins=50),
            Task(title="客户复盘会议", start_time=midnight + timedelta(hours=11, minutes=15), end_time=midnight + timedelta(hours=12), duration_mins=45),
        ])
        db.commit()

    ov = client.get("/api/strategy/overload", params={"day": target_day.isoformat()})
    assert ov.status_code == 200
    body = ov.json()
    assert body is not None
    assert body["day"] == target_day.isoformat()
    assert "连续 3 场" in body["reason"]
    assert body["buf_end_min"] - body["buf_start_min"] == 30

    # 插入「精力恢复」任务后，过载告警解除
    with TestingSessionLocal() as db:
        db.add(Task(
            title="精力恢复缓冲",
            start_time=midnight + timedelta(hours=12),
            end_time=midnight + timedelta(hours=12, minutes=30),
            duration_mins=30,
        ))
        db.commit()
    ov_clear = client.get("/api/strategy/overload", params={"day": target_day.isoformat()})
    assert ov_clear.status_code == 200
    assert ov_clear.json() is None

    # 另测单半天 ≥3.5h（210m）触发（2 场长会议，不满足连续 3 场）
    day2 = target_day + timedelta(days=1)
    m2 = datetime.combine(day2, time.min)
    with TestingSessionLocal() as db:
        db.add_all([
            Task(title="架构研讨会议", start_time=m2 + timedelta(hours=13), end_time=m2 + timedelta(hours=15), duration_mins=120),
            Task(title="季度复盘会议", start_time=m2 + timedelta(hours=15, minutes=40), end_time=m2 + timedelta(hours=17, minutes=20), duration_mins=100),
        ])
        db.commit()
    ov2 = client.get("/api/strategy/overload", params={"day": day2.isoformat()})
    assert ov2.status_code == 200
    body2 = ov2.json()
    assert body2 is not None
    assert "下午" in body2["reason"]


# —— Edge Case 1：FTS5 特殊语法字符防崩溃 ——


@pytest.mark.parametrize(
    "query",
    [
        "",
        "   ",
        "感",
        "!!!",
        "。？！；：",
        "AND",
        "OR",
        "NOT",
        '"',
        '""',
        '"unclosed quote',
        "*",
        "a* OR b*",
        "NEAR()",
        "NEAR(感冒 休息)",
        "(AND) NOT OR",
        '"感冒"',
        "感冒*",
        "%_'",
    ],
)
def test_search_facts_fts5_special_syntax_never_crashes(query):
    """空串、纯标点、单字、FTS5 保留词与运算符均应安全转义，不抛 OperationalError。"""
    with TestingSessionLocal() as db:
        episodic.upsert_fact(db, topic="健康", fact="这周感冒需要多休息", expires_days=7)
        episodic.upsert_fact(db, topic="notes", fact="Check AND OR NOT literals", expires_days=7)
        hits = episodic.search_facts(db, query)
        assert isinstance(hits, list)


# —— Edge Case 2：同批证据跨夜防刷置信度（anti-replay） + 仲裁让位硬闸 ——


def test_reflection_same_evidence_does_not_double_boost_confidence(monkeypatch):
    """连续两夜以同一批遥测 event_ids 触发夜间反思，第二夜不得重复抬升规则置信度。"""
    now = datetime.now().replace(second=0, microsecond=0)
    with TestingSessionLocal() as db:
        # 预置一条待升档的 ai_reflect 规则（observation_count=2, confidence=0.6）
        rule = MemoryRule(
            category="会议",
            content="周三下午尽量不排长会议",
            source="ai_reflect",
            confidence=0.6,
            observation_count=2,
            evidence="历史行为聚类",
            last_confirmed_at=now - timedelta(days=1),
        )
        db.add(rule)
        task = Task(title="周三评审会", start_time=now, end_time=now + timedelta(minutes=60), duration_mins=60)
        db.add(task)
        db.flush()
        # 造出足以形成 deviations 聚类的同一批遥测事件
        for i in range(4):
            db.add(BehaviorEvent(
                task_id=task.id,
                kind="resize",
                planned_min=60,
                delta_min=30,
                created_at=now - timedelta(hours=i + 1),
            ))
        db.commit()
        rule_id = rule.id

    def fake_llm_aux(messages, json_mode=False, max_tokens=800):
        sys_prompt = messages[0]["content"]
        # 依据输入结构区分反思归纳与仲裁消解两步
        payload = json.loads(messages[1]["content"])
        if "deviations" in payload:
            return json.dumps({
                "candidates": [{
                    "category": "会议",
                    "content": "周三下午尽量不排长会议",
                    "evidence": "周三评审会连续延长",
                    "confidence": 0.7,
                    "signal": "behavior",
                    "source_idx": 0,
                }],
                "facts": [],
            }, ensure_ascii=False)
        assert "candidates" in payload and sys_prompt
        return json.dumps({
            "actions": [{
                "action": "keep",
                "rule_id": rule_id,
                "candidate_idx": 0,
                "category": "会议",
                "evidence": "与现有规则一致，印证",
            }],
        }, ensure_ascii=False)

    monkeypatch.setattr("services.llm.call_llm_aux", fake_llm_aux)

    # 第一夜：新证据使 observation_count 2 -> 3，confidence 0.6 -> 0.75
    with TestingSessionLocal() as db:
        report1 = reflection.run_reflection(db)
        assert report1.reinforced == 1
        r1 = db.get(MemoryRule, rule_id)
        assert r1.observation_count == 3
        assert r1.confidence == 0.75

    # 第二夜：同一批 event_ids 再次触发，anti-replay 拦截，不重复升档
    with TestingSessionLocal() as db:
        report2 = reflection.run_reflection(db)
        assert report2.reinforced == 0
        r2 = db.get(MemoryRule, rule_id)
        assert r2.observation_count == 3
        assert r2.confidence == 0.75


def test_arbiter_protects_user_manual_rules_from_non_user_signals(monkeypatch):
    """仲裁让位硬闸：非 user 信号不得 replace/merge 用户手写规则，user 信号可放行。"""
    with TestingSessionLocal() as db:
        user_rule = MemoryRule(
            category="作息",
            content="晚上十点后不安排工作",
            source="user_manual",
            confidence=1.0,
            evidence="用户手写",
        )
        db.add(user_rule)
        db.commit()
        user_rule_id = user_rule.id

    def fake_replace(messages, json_mode=False, max_tokens=1000):
        return json.dumps({
            "actions": [{
                "action": "replace",
                "rule_id": user_rule_id,
                "candidate_idx": 0,
                "category": "作息",
                "content": "晚上九点后不安排工作",
                "evidence": "新信号要求替换",
            }],
        }, ensure_ascii=False)

    monkeypatch.setattr("services.llm.call_llm_aux", fake_replace)

    with TestingSessionLocal() as db:
        for sig in ("adjudication", "chat", "behavior"):
            acts = arbiter.arbitrate_rules(db, candidates=[{
                "category": "作息",
                "content": "晚上九点后不安排工作",
                "evidence": "测试信号",
                "confidence": 0.7,
                "signal": sig,
            }])
            assert acts == []

        acts_user = arbiter.arbitrate_rules(db, candidates=[{
            "category": "作息",
            "content": "晚上九点后不安排工作",
            "evidence": "用户明确改口",
            "confidence": 1.0,
            "signal": "user",
        }])
        assert len(acts_user) == 1 and acts_user[0]["action"] == "replace"


# —— Edge Case 3：极值校准数据与不存在的资源 ——


def test_extreme_calibrations_focus_and_missing_resources_do_not_pollute(client):
    """越界/空载荷校准、非法 focus 区间以及不存在/已删资源的 pause/icebreak 返回 422/404/409 且不污染表。"""
    # calibrations：空载荷 / 越界 minutes → 422
    assert client.post("/api/strategy/calibrations").status_code == 422
    assert client.post("/api/strategy/calibrations", params={"title": "评审", "minutes": 0}).status_code == 422
    assert client.post("/api/strategy/calibrations", params={"title": "评审", "minutes": -15}).status_code == 422
    assert client.post("/api/strategy/calibrations", params={"title": "评审", "minutes": 1441}).status_code == 422
    # 无对应校准证据 → 409
    assert client.post("/api/strategy/calibrations", params={"title": "无证据任务", "minutes": 45}).status_code == 409

    # focus：越界时段 → 422；不存在的 task_id → 422
    today_iso = date.today().isoformat()
    assert client.get(
        "/api/strategy/focus",
        params={"task_id": "missing", "original": today_iso, "day": today_iso, "start": -1, "end": 60},
    ).status_code == 422
    assert client.get(
        "/api/strategy/focus",
        params={"task_id": "missing", "original": today_iso, "day": today_iso, "start": 1440, "end": 1440},
    ).status_code == 422
    assert client.get(
        "/api/strategy/focus",
        params={"task_id": "missing", "original": today_iso, "day": today_iso, "start": 600, "end": 540},
    ).status_code == 422
    assert client.get(
        "/api/strategy/focus",
        params={"task_id": "missing", "original": today_iso, "day": today_iso, "start": 540, "end": 600},
    ).status_code == 422

    # 已删除 rule_id 调用 pause → 404
    r = client.post("/api/ai/memory-rules", json={"category": "作息", "content": "测试待删规则"}).json()
    assert client.delete(f"/api/ai/memory-rules/{r['id']}").status_code == 204
    assert client.post(f"/api/strategy/rules/{r['id']}/pause", params={"pause": True}).status_code == 404
    assert client.post("/api/strategy/rules/nonexistent-rule/pause", params={"pause": True}).status_code == 404

    # 已删除 task_id 调用 icebreak → 404
    t = client.post("/api/tasks", json={"title": "测试待删任务", "duration_mins": 60}).json()
    assert client.delete(f"/api/tasks/{t['id']}").status_code == 204
    assert client.post(f"/api/strategy/tasks/{t['id']}/icebreak").status_code == 404
    assert client.post("/api/strategy/tasks/nonexistent-task/icebreak").status_code == 404

    # 验证记忆表与估时偏好表未被污染
    with TestingSessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(MemoryRule)) == 0
        assert db.scalar(select(func.count()).select_from(EstimatePreference)) == 0
