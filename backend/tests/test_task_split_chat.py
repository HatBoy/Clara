"""拆解快捷重算胶囊、对话预路由修复、活跃草案微调与桌面/远程统一确认测试（long-task-split 票 04）。

严格遵循预设最高接缝：
- 后端单一外部接缝：FastAPI TestClient + 共享内存 SQLite（开外键与 updated_at 触发器），
  仅在 services.llm.call_llm 边界注入确定性 JSON 替身；路由、拆解排期、建议结算、
  撤销栈与远程渠道入站全链路真跑。
"""
import asyncio
from datetime import datetime, timedelta
import json
import uuid

from conftest import TestingSessionLocal
from models import ModelProvider, Project, Proposal, Reminder, Task
from schemas import SettingsUpdate, TaskCreate
from services import ai_data, chat_channels, settings as settings_svc, tasks


def _activate_model() -> None:
    with TestingSessionLocal() as db:
        db.add(ModelProvider(
            name=f"m-{uuid.uuid4().hex[:6]}",
            model_name="deepseek/deepseek-chat",
            is_active=True,
        ))
        db.commit()


def _day_at(days_ahead: int, hour: int, minute: int = 0) -> datetime:
    return (datetime.now() + timedelta(days=days_ahead)).replace(
        hour=hour, minute=minute, second=0, microsecond=0,
    )


def _stream_chat(client, message: str) -> list[dict]:
    events: list[dict] = []
    with client.stream("POST", "/api/ai/chat", json={"message": message}) as resp:
        assert resp.status_code == 200, resp.text
        for line in resp.iter_lines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


# —— 切片 1：快捷模式重算（compact_today / spread_days / finer）与旧卡作废 ————————


def test_quick_recompute_modes_supersede_old_card_and_switch_rhythm(client, monkeypatch):
    """点击快捷重算模式（集中今天 / 分散多日 / 再拆细一点）重新生成新版 split 草案、
    自动作废旧卡为 ignored，且 compact_today 优先当日连续排期、spread_days 跨日分散。"""
    from services import llm as llm_svc

    _activate_model()
    orig_start = _day_at(2, 9, 0)
    with TestingSessionLocal() as db:
        settings_svc.update_settings(db, SettingsUpdate(
            calendar_start_min=0,
            calendar_end_min=1410,
            lunch_enabled=False,
            work_minutes_per_day=120,
        ))
        src = tasks.create_task(db, TaskCreate(
            title="编写系统架构方案",
            start_time=orig_start,
            end_time=orig_start + timedelta(minutes=180),
            duration_mins=180,
            priority=1,
        ))
        tid = src.id

    seen_modes: list[str] = []

    def fake_call_llm(messages, **kwargs):
        req = json.loads(messages[-1]["content"])
        mode = req.get("mode")
        seen_modes.append(mode)
        if mode == "finer":
            items = [
                {"title": "架构方案·列背景目标", "duration": 30},
                {"title": "架构方案·画模块拓扑", "duration": 30},
                {"title": "架构方案·写存储设计", "duration": 45},
                {"title": "架构方案·补压测与复核", "duration": 45},
            ]
        else:
            items = [
                {"title": "架构方案·梳理背景", "duration": 60},
                {"title": "架构方案·撰写主体", "duration": 60},
                {"title": "架构方案·复核定稿", "duration": 60},
            ]
        return json.dumps({
            "headline": f"架构方案拆解({mode})",
            "rationale": f"按 {mode} 模式排期",
            "items": items,
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_call_llm)

    # 1. 默认 auto 生成首版
    r_auto = client.post(f"/api/tasks/{tid}/split", json={"mode": "auto"})
    assert r_auto.status_code == 201, r_auto.text
    p_auto = r_auto.json()
    assert p_auto["payload"]["mode"] == "auto"

    # 2. 切换「集中今天」（compact_today）：旧卡作废、全部集中到同一最早日（优先今天）且保 15m 间隙
    r_compact = client.post(f"/api/tasks/{tid}/split", json={"mode": "compact_today"})
    assert r_compact.status_code == 201, r_compact.text
    p_compact = r_compact.json()
    assert p_compact["id"] != p_auto["id"]
    assert client.get(f"/api/ai/proposals/{p_auto['id']}").json()["outcome"] == "ignored"
    compact_items = p_compact["payload"]["items"]
    compact_starts = [datetime.fromisoformat(it["start"]) for it in compact_items]
    assert len({s.date() for s in compact_starts}) == 1
    assert compact_starts[0].date() < orig_start.date()
    for i in range(1, len(compact_items)):
        prev_end = compact_starts[i - 1] + timedelta(minutes=compact_items[i - 1]["duration"])
        assert compact_starts[i] - prev_end >= timedelta(minutes=15)

    # 3. 切换「分散多日」（spread_days）：旧卡作废、跨多日分散
    r_spread = client.post(f"/api/tasks/{tid}/split", json={"mode": "spread_days"})
    assert r_spread.status_code == 201, r_spread.text
    p_spread = r_spread.json()
    assert client.get(f"/api/ai/proposals/{p_compact['id']}").json()["outcome"] == "ignored"
    spread_starts = [datetime.fromisoformat(it["start"]) for it in p_spread["payload"]["items"]]
    assert len({s.date() for s in spread_starts}) >= 3

    # 4. 切换「再拆细一点」（finer）：旧卡作废、产出更细块数
    r_finer = client.post(f"/api/tasks/{tid}/split", json={"mode": "finer"})
    assert r_finer.status_code == 201, r_finer.text
    p_finer = r_finer.json()
    assert client.get(f"/api/ai/proposals/{p_spread['id']}").json()["outcome"] == "ignored"
    assert p_finer["payload"]["mode"] == "finer"
    assert len(p_finer["payload"]["items"]) == 4
    assert seen_modes == ["auto", "compact_today", "spread_days", "finer"]


# —— 切片 2：中枢预路由修复与对话拆解统一产出 kind="split" ————————————————————————


def test_chat_split_with_time_expression_not_stolen_by_scheduler_and_emits_split_proposal(
    client, monkeypatch,
):
    """用户原话同时含拆解强词（拆解/拆分/分解/拆成）与时间/排期表达时，不被 schedule/qa 抢单，
    零路由 LLM 直入拆解链路并产出统一的 kind="split" 替换式拆解草案卡。"""
    from agents.prompts import TASK_SPLIT_PROMPT
    from services import llm as llm_svc

    _activate_model()
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(
            title="写季度产品规划",
            duration_mins=240,
            priority=1,
            notes="包含市场分析与路线图",
        ))
        tid = src.id

    called_systems: list[str] = []

    def fake_call_llm(messages, **kwargs):
        system = messages[0]["content"]
        called_systems.append(system)
        assert TASK_SPLIT_PROMPT[:20] in system, f"意外调了非拆解提示词：{system[:60]}"
        return json.dumps({
            "headline": "季度规划分三步完成",
            "rationale": "按调研、撰写、复核保序推进",
            "items": [
                {"title": "季度规划·整理市场分析", "duration": 60},
                {"title": "季度规划·编写核心路线图", "duration": 60},
                {"title": "季度规划·评审与定稿", "duration": 60},
            ],
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_call_llm)

    # 句式 1：同时含「拆成」「几」「排到」「明天」——曾被 qa/schedule 双重误伤
    events1 = _stream_chat(client, "把写季度产品规划拆成几步排到明天")
    prop_ev1 = next((e for e in events1 if e.get("type") == "proposal" and e.get("kind") == "split"), None)
    assert prop_ev1 is not None, f"未收到 kind=split 建议卡事件：{events1}"
    assert prop_ev1["payload"]["source_task_id"] == tid
    assert len(prop_ev1["item_ids"]) == 3
    tomorrow = (datetime.now() + timedelta(days=1)).date()
    starts1 = [datetime.fromisoformat(it["start"]) for it in prop_ev1["payload"]["items"]]
    assert starts1[0].date() == tomorrow

    # 句式 2：同时含「拆分」「安排到」「后天上午」且无「几」——曾被 schedule 预路由直接抢单
    events2 = _stream_chat(client, "把写季度产品规划拆分一下并安排到后天上午")
    prop_ev2 = next((e for e in events2 if e.get("type") == "proposal" and e.get("kind") == "split"), None)
    assert prop_ev2 is not None, f"未收到新版 kind=split 建议卡事件：{events2}"
    assert prop_ev2["proposal_id"] != prop_ev1["proposal_id"]
    # 旧草案自动作废
    assert client.get(f"/api/ai/proposals/{prop_ev1['proposal_id']}").json()["outcome"] == "ignored"
    day2 = (datetime.now() + timedelta(days=2)).date()
    starts2 = [datetime.fromisoformat(it["start"]) for it in prop_ev2["payload"]["items"]]
    assert starts2[0].date() == day2
    assert starts2[0].hour < 12
    # 两轮全程零路由 LLM，仅调了 2 次任务拆解 LLM
    assert len(called_systems) == 2


def test_chat_split_preroute_guards_preserve_delete_and_settings(client, monkeypatch):
    """含删除/长期偏好否定词的拆解句子不误入拆解预路由，仍交 LLM 判 delete/settings。"""
    from agents.nodes import center_router
    from agents.prompts import ROUTER_PROMPT
    from services import llm as llm_svc

    hits: list[str] = []

    def fake_call_llm(messages, **kwargs):
        assert ROUTER_PROMPT[:20] in messages[0]["content"]
        hits.append(messages[-1]["content"])
        return json.dumps({"intent": "settings", "reason": "test"})

    monkeypatch.setattr(llm_svc, "call_llm", fake_call_llm)
    assert center_router({"user_input": "以后长任务不要自动拆解", "pending": None}) == {"intent": "settings"}
    assert center_router({"user_input": "删掉拆解好的任务", "pending": None}) == {"intent": "settings"}
    assert len(hits) == 2


# —— 切片 3：活跃 split 草案自然语言就地微调 ——————————————————————————————————


def test_active_split_nl_refinement_replaces_card_in_place_and_honors_instructions(
    client, monkeypatch,
):
    """存在活跃未结算 split 草案时，发送「全排今天搞定」「第 2 步挪到周五上午」「拆太细了合并成 3 块」
    均识别当前活跃草案、注入 previous_draft 并就地生成新版 split 草案替代旧卡。"""
    from agents.prompts import TASK_SPLIT_PROMPT
    from services import llm as llm_svc

    _activate_model()
    orig_start = _day_at(2, 9, 0)
    with TestingSessionLocal() as db:
        settings_svc.update_settings(db, SettingsUpdate(
            calendar_start_min=0,
            calendar_end_min=1410,
            lunch_enabled=False,
            work_minutes_per_day=180,
        ))
        src = tasks.create_task(db, TaskCreate(
            title="交付新版检索架构",
            start_time=orig_start,
            end_time=orig_start + timedelta(minutes=240),
            duration_mins=240,
            priority=1,
        ))
        tid = src.id

    captured_reqs: list[dict] = []

    def fake_call_llm(messages, **kwargs):
        system = messages[0]["content"]
        assert TASK_SPLIT_PROMPT[:20] in system, f"微调轮意外调了非拆解提示词：{system[:60]}"
        req = json.loads(messages[-1]["content"])
        captured_reqs.append(req)
        instr = req.get("instruction") or ""
        if "合并成 3 块" in instr:
            items = [
                {"title": "检索架构·索引设计", "duration": 60},
                {"title": "检索架构·查询引擎实现", "duration": 90},
                {"title": "检索架构·压测与回归", "duration": 60},
            ]
        else:
            items = [
                {"title": "检索架构·梳理字段", "duration": 45},
                {"title": "检索架构·搭建索引", "duration": 60},
                {"title": "检索架构·实现查询", "duration": 60},
                {"title": "检索架构·压测验收", "duration": 45},
            ]
        return json.dumps({
            "headline": "检索架构微调版",
            "rationale": f"响应调整：{instr or '初版'}",
            "items": items,
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_call_llm)

    # 0. 先生成首版未决 split 草案
    p1 = client.post(f"/api/tasks/{tid}/split", json={"mode": "auto"}).json()
    assert len(p1["payload"]["items"]) == 4

    # 1. 对话微调：「全排今天搞定」
    ev_today = _stream_chat(client, "全排今天搞定")
    p2_ev = next((e for e in ev_today if e.get("type") == "proposal" and e.get("kind") == "split"), None)
    assert p2_ev is not None, f"未生成新版 split 草案：{ev_today}"
    assert p2_ev["proposal_id"] != p1["id"]
    assert client.get(f"/api/ai/proposals/{p1['id']}").json()["outcome"] == "ignored"
    assert captured_reqs[-1]["mode"] == "compact_today"
    assert captured_reqs[-1]["previous_draft"]["items"][0]["title"] == "检索架构·梳理字段"
    starts2 = [datetime.fromisoformat(it["start"]) for it in p2_ev["payload"]["items"]]
    assert len({s.date() for s in starts2}) == 1
    assert starts2[0].date() < orig_start.date()

    # 2. 对话微调：「第 2 步挪到周五上午」
    ev_fri = _stream_chat(client, "第 2 步挪到周五上午")
    p3_ev = next((e for e in ev_fri if e.get("type") == "proposal" and e.get("kind") == "split"), None)
    assert p3_ev is not None, f"未生成新版 split 草案：{ev_fri}"
    assert client.get(f"/api/ai/proposals/{p2_ev['proposal_id']}").json()["outcome"] == "ignored"
    items3 = p3_ev["payload"]["items"]
    starts3 = [datetime.fromisoformat(it["start"]) for it in items3]
    assert starts3[1].weekday() == 4  # 周五
    assert starts3[1].hour < 12       # 上午
    # 顺序硬约束绝不倒挂
    for i in range(1, len(items3)):
        prev_end = starts3[i - 1] + timedelta(minutes=items3[i - 1]["duration"])
        assert starts3[i] >= prev_end

    # 3. 对话微调：「拆太细了合并成 3 块」
    ev_merge = _stream_chat(client, "拆太细了合并成 3 块")
    p4_ev = next((e for e in ev_merge if e.get("type") == "proposal" and e.get("kind") == "split"), None)
    assert p4_ev is not None, f"未生成新版 split 草案：{ev_merge}"
    assert client.get(f"/api/ai/proposals/{p3_ev['proposal_id']}").json()["outcome"] == "ignored"
    assert len(p4_ev["payload"]["items"]) == 3
    assert len(captured_reqs[-1]["previous_draft"]["items"]) == 4

    # 全库仅留最新一张未决 split 草案
    unresolved_splits = [
        p for p in client.get("/api/ai/proposals?unresolved=true").json()
        if p["kind"] == "split"
    ]
    assert [p["id"] for p in unresolved_splits] == [p4_ev["proposal_id"]]


def test_active_split_does_not_hijack_unrelated_qa(client, monkeypatch):
    """活跃 split 草案期间问「今天有什么安排？」照常走 QA，且不破坏活跃拆解草案锚点。"""
    import agents.nodes as nodes_mod
    from agents.prompts import QA_PROMPT, TASK_SPLIT_PROMPT
    from services import llm as llm_svc

    monkeypatch.setattr(nodes_mod, "SessionLocal", TestingSessionLocal)
    _activate_model()
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(title="年度复盘报告", duration_mins=180))
        tid = src.id

    def fake_call_llm(messages, **kwargs):
        system = messages[0]["content"]
        if TASK_SPLIT_PROMPT[:20] in system:
            return json.dumps({
                "headline": "复盘两步",
                "rationale": "简洁推进",
                "items": [
                    {"title": "复盘·收集数据", "duration": 60},
                    {"title": "复盘·总结成文", "duration": 60},
                ],
            }, ensure_ascii=False)
        raise AssertionError(f"意外调用 call_llm：{system[:60]}")

    def fake_stream(messages, *, on_chunk=None, **kwargs):
        assert QA_PROMPT[:20] in messages[0]["content"]
        reply = "今天暂时没有已排期日程。"
        if on_chunk:
            on_chunk(reply)
        return reply

    monkeypatch.setattr(llm_svc, "call_llm", fake_call_llm)
    monkeypatch.setattr(llm_svc, "call_llm_stream", fake_stream)

    p1 = client.post(f"/api/tasks/{tid}/split", json={}).json()
    ev_qa = _stream_chat(client, "今天有什么安排？")
    assert any(e.get("type") == "reply" and "今天暂时没有" in e.get("content", "") for e in ev_qa)
    # 穿插 QA 后，原 split 草案仍保持活跃未决
    with TestingSessionLocal() as db:
        snap = ai_data.active_split(db)
        assert snap is not None and snap["proposal_id"] == p1["id"]


# —— 切片 4：桌面快捷回复与远程渠道统一 kind="split" 原子替换确认 ————————————————


def test_desktop_chat_shortcut_confirm_and_decline_split_atomically_replaces_and_emits_applied(
    client, monkeypatch,
):
    """桌面聊天框回复「算了」拒绝不碰原任务；回复「好的」走 confirm_shortcut → proposal_decisions
    原子替换原任务（零 LLM）、发出带 replaced_task_id 的 applied 事件并支持单步撤销。"""
    from services import llm as llm_svc

    _activate_model()
    start0 = _day_at(1, 9, 0)
    with TestingSessionLocal() as db:
        proj = Project(name="增长专项", color="#3b82f6")
        db.add(proj)
        db.commit()
        src = tasks.create_task(db, TaskCreate(
            title="制定年度运营方案",
            start_time=start0,
            end_time=start0 + timedelta(minutes=180),
            duration_mins=180,
            priority=1,
            project_id=proj.id,
            notes="需对齐 Q1 增长指标",
        ))
        db.add(Reminder(task_id=src.id, fire_at=start0 - timedelta(minutes=15), kind="auto"))
        db.commit()
        tid, proj_id = src.id, proj.id

    def fake_split_llm(messages, **kwargs):
        return json.dumps({
            "headline": "年度运营分三步",
            "rationale": "保序排期",
            "items": [
                {"title": "年度运营·拆解目标", "duration": 60},
                {"title": "年度运营·制定打法", "duration": 60},
                {"title": "年度运营·排期与预算", "duration": 60},
            ],
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_split_llm)

    # 1. 拒绝短路：原任务毫发无损
    p1 = client.post(f"/api/tasks/{tid}/split", json={}).json()
    monkeypatch.setattr(llm_svc, "call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("快捷回复不应调 LLM")))
    ev_decline = _stream_chat(client, "算了")
    assert any(e.get("type") == "reply" and "撤下" in e.get("content", "") for e in ev_decline)
    assert client.get(f"/api/ai/proposals/{p1['id']}").json()["outcome"] == "rejected"
    assert client.get(f"/api/tasks/{tid}").status_code == 200

    # 2. 重新拆解后回复「好的」：零 LLM 走原子替换结算 + applied 带 replaced_task_id
    monkeypatch.setattr(llm_svc, "call_llm", fake_split_llm)
    p2 = client.post(f"/api/tasks/{tid}/split", json={}).json()
    monkeypatch.setattr(llm_svc, "call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("快捷确认不应调 LLM")))

    ev_confirm = _stream_chat(client, "好的")
    applied_ev = next((e for e in ev_confirm if e.get("type") == "applied"), None)
    assert applied_ev is not None, f"未发出 applied 事件：{ev_confirm}"
    assert applied_ev["proposal_id"] == p2["id"]
    assert applied_ev["replaced_task_id"] == tid
    assert len(applied_ev["tasks"]) == 3
    assert client.get(f"/api/ai/proposals/{p2['id']}").json()["outcome"] == "accepted"

    # 原任务已软删退场并标 replaced_by_split_at，新建拆解块继承项目/优先级/备注/溯源
    assert client.get(f"/api/tasks/{tid}").status_code == 404
    with TestingSessionLocal() as db:
        from sqlalchemy import select as sa_select

        orig = db.get(Task, tid)
        assert orig.is_deleted is True and orig.replaced_by_split_at is not None
        assert db.scalars(sa_select(Reminder).where(Reminder.task_id == tid)).all() == []
        created = [db.get(Task, t["id"]) for t in applied_ev["tasks"]]
        assert all(c is not None and not c.is_deleted for c in created)
        assert all(c.split_from_id == tid and c.project_id == proj_id and c.priority == 1 for c in created)
        assert "需对齐 Q1 增长指标" in (created[0].notes or "")

    # 单步撤销恢复原任务并删掉全部拆解块
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{tid}").status_code == 200
    for t in applied_ev["tasks"]:
        assert client.get(f"/api/tasks/{t['id']}").status_code == 404


def test_remote_channel_split_flow_renders_card_and_confirms_atomic_replacement_with_sync(
    client, monkeypatch,
):
    """远程聊天渠道（飞书/微信等）发起拆解收到格式化拆解条目与确认指引，回复「确认」走同一
    kind="split" 原子替换事务并广播 chat_sync(tasks_changed=True) 刷新桌面画布与小部件。"""
    from services import llm as llm_svc, workflows

    _activate_model()
    with TestingSessionLocal() as db:
        proj = Project(name="支付重构", color="#f59e0b")
        db.add(proj)
        db.commit()
        src = tasks.create_task(db, TaskCreate(
            title="重构支付结算链路",
            duration_mins=180,
            priority=1,
            project_id=proj.id,
            notes="先核对对账单接口",
        ))
        tid, proj_id = src.id, proj.id

    def fake_split_llm(messages, **kwargs):
        return json.dumps({
            "headline": "支付链路分三步重构",
            "rationale": "按接口、核心、回归拆块",
            "items": [
                {"title": "支付重构·核对对账接口", "duration": 60},
                {"title": "支付重构·重写清算核心", "duration": 60},
                {"title": "支付重构·回归联调测试", "duration": 60},
            ],
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_split_llm)
    broadcasts: list[dict] = []
    monkeypatch.setattr(workflows, "broadcast", lambda payload: broadcasts.append(payload))
    replies: list[str] = []

    # 1. 飞书发起拆解
    asyncio.run(chat_channels.handle_incoming(
        "feishu", "把重构支付结算链路拆成几步排到明天", replies.append,
    ))
    assert len(replies) == 1
    assert "支付重构·核对对账接口" in replies[0]
    assert "确认" in replies[0]

    # 2. 微信跨端回复「确认」（零 LLM 走同一原子替换事务）
    monkeypatch.setattr(llm_svc, "call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("远程确认不应调 LLM")))
    asyncio.run(chat_channels.handle_incoming("wechat", "确认", replies.append))
    assert len(replies) == 2
    assert "替换" in replies[1] or "已采纳" in replies[1]

    # 原任务软删退场 + 3 个拆解块落库继承项目与备注
    assert client.get(f"/api/tasks/{tid}").status_code == 404
    with TestingSessionLocal() as db:
        from sqlalchemy import select as sa_select

        orig = db.get(Task, tid)
        assert orig.is_deleted is True and orig.replaced_by_split_at is not None
        blocks = db.scalars(
            sa_select(Task).where(Task.split_from_id == tid, Task.is_deleted.is_(False))
        ).all()
        assert len(blocks) == 3
        assert all(b.project_id == proj_id and b.priority == 1 for b in blocks)
        assert any("先核对对账单接口" in (b.notes or "") for b in blocks)

    # 广播带 tasks_changed=True，确保桌面端清幽灵块并刷新画布与小部件
    sync_evs = [b for b in broadcasts if b.get("type") == "chat_sync" and b.get("tasks_changed") is True]
    assert len(sync_evs) >= 1


def test_desktop_chat_shortcut_confirm_stale_split_returns_conflict_with_zero_writes(
    client, monkeypatch,
):
    """原任务提前被标记完成后在聊天框回复「采纳」，拦截冲突提示且零新建任务。"""
    from services import llm as llm_svc

    _activate_model()
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(title="整理合规材料", duration_mins=180))
        tid = src.id

    monkeypatch.setattr(llm_svc, "call_llm", lambda *a, **k: json.dumps({
        "headline": "合规两步",
        "rationale": "两步推进",
        "items": [
            {"title": "合规·收集证照", "duration": 60},
            {"title": "合规·装订归档", "duration": 60},
        ],
    }, ensure_ascii=False))
    client.post(f"/api/tasks/{tid}/split", json={})

    # 提前完成原任务
    with TestingSessionLocal() as db:
        row = db.get(Task, tid)
        row.done_at = datetime.now()
        db.commit()

    monkeypatch.setattr(llm_svc, "call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("快捷确认不应调 LLM")))
    ev = _stream_chat(client, "采纳")
    assert not any(e.get("type") == "applied" for e in ev)
    assert any(e.get("type") == "reply" and "发生变化" in e.get("content", "") for e in ev)
    with TestingSessionLocal() as db:
        from sqlalchemy import select as sa_select

        assert db.scalars(sa_select(Task).where(Task.split_from_id == tid)).all() == []


# —— 切片 5（审查收口回归）：边界微调、截止日、防劫持与逾期任务匹配 ————————————


def test_refinement_edge_cases_earlier_step1_multistep_deadline_and_guards(client, monkeypatch):
    """覆盖双轴审查发现的全部边界：
    1) 首步可提前到原未来排期之前 + 同分句多步覆盖（「第 1 步和第 2 步都挪到明天上午」）；
    2) 截止日约束（「全排在后天前」）限制最晚排期日；
    3) 「不要最后一步」「排到明天下午吧」「重新拆解一下」不误判偏好/排期/无关任务，且 previous_draft.mode 传旧草案原模式；
    4) 逾期未完成任务对话拆解可命中，已拆解结果查询问句不误入拆解预路由。"""
    from agents.nodes import center_router
    from agents.prompts import ROUTER_PROMPT, TASK_SPLIT_PROMPT
    from services import llm as llm_svc

    _activate_model()
    orig_start = _day_at(4, 9, 0)
    with TestingSessionLocal() as db:
        settings_svc.update_settings(db, SettingsUpdate(
            calendar_start_min=480,
            calendar_end_min=1320,
            lunch_enabled=False,
            work_minutes_per_day=360,
        ))
        src = tasks.create_task(db, TaskCreate(
            title="设计新版权限系统",
            start_time=orig_start,
            end_time=orig_start + timedelta(minutes=180),
            duration_mins=180,
            priority=1,
        ))
        # 故意放入干扰任务，验证「重新拆解一下」不会被「重新整理报销单」劫持
        tasks.create_task(db, TaskCreate(title="重新整理报销单", duration_mins=60))
        overdue = tasks.create_task(db, TaskCreate(
            title="补写上月复盘材料",
            start_time=_day_at(-2, 10, 0),
            end_time=_day_at(-2, 13, 0),
            duration_mins=180,
        ))
        tid, overdue_id = src.id, overdue.id

    captured_reqs: list[dict] = []

    def fake_split_llm(messages, **kwargs):
        assert TASK_SPLIT_PROMPT[:20] in messages[0]["content"]
        req = json.loads(messages[-1]["content"])
        captured_reqs.append(req)
        return json.dumps({
            "headline": "权限系统三步走",
            "rationale": "按边界要求调整",
            "items": [
                {"title": "权限·梳理角色模型", "duration": 60},
                {"title": "权限·编写鉴权中间件", "duration": 60},
                {"title": "权限·补充回归测试", "duration": 60},
            ],
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_split_llm)

    # 先以 compact_today 生成活跃草案，用于校验后续微调透传 previous_draft.mode == "compact_today"
    client.post(f"/api/tasks/{tid}/split", json={"mode": "compact_today"})

    # 1. 同分句多步提前到原未来排期（day+4）之前：「第 1 步和第 2 步都挪到明天上午」
    ev1 = _stream_chat(client, "第 1 步和第 2 步都挪到明天上午")
    p1 = next(e for e in ev1 if e.get("type") == "proposal" and e.get("kind") == "split")
    tomorrow = (datetime.now() + timedelta(days=1)).date()
    s1 = [datetime.fromisoformat(it["start"]) for it in p1["payload"]["items"]]
    assert s1[0].date() == tomorrow and s1[0].hour < 12
    assert s1[1].date() == tomorrow and s1[1].hour < 12
    assert captured_reqs[-1]["previous_draft"]["mode"] == "compact_today"

    # 2. 截止日约束：「全排在后天前」→ 全部落在 <= day+2
    ev2 = _stream_chat(client, "全排在后天前")
    p2 = next(e for e in ev2 if e.get("type") == "proposal" and e.get("kind") == "split")
    day2 = (datetime.now() + timedelta(days=2)).date()
    for it in p2["payload"]["items"]:
        assert it["start"] is not None
        assert datetime.fromisoformat(it["start"]).date() <= day2

    # 3. 活跃草案下「不要最后一步」「排到明天下午吧」「重新拆解一下」均留在当前原任务微调
    for phrase in ("不要最后一步", "排到明天下午吧", "重新拆解一下"):
        ev = _stream_chat(client, phrase)
        prop_ev = next((e for e in ev if e.get("type") == "proposal" and e.get("kind") == "split"), None)
        assert prop_ev is not None, f"微调语「{phrase}」未生成新版 split 草案：{ev}"
        assert prop_ev["payload"]["source_task_id"] == tid

    # 4. 逾期未完成任务对话拆解同样命中统一 kind="split"
    ev_overdue = _stream_chat(client, "把补写上月复盘材料拆成几步排到明天")
    p_overdue = next((e for e in ev_overdue if e.get("type") == "proposal" and e.get("kind") == "split"), None)
    assert p_overdue is not None and p_overdue["payload"]["source_task_id"] == overdue_id

    # 5. 已拆解结果纯查询问句不误入拆解预路由
    router_hits: list[str] = []

    def fake_router(messages, **kwargs):
        assert ROUTER_PROMPT[:20] in messages[0]["content"]
        router_hits.append(messages[-1]["content"])
        return json.dumps({"intent": "qa", "reason": "查询"})

    monkeypatch.setattr(llm_svc, "call_llm", fake_router)
    assert center_router({"user_input": "拆解后的任务有哪些？", "pending": None}) == {"intent": "qa"}
    assert len(router_hits) == 0 or router_hits[-1]  # 走 qa 预路由或 LLM qa 均可，绝不判 coach


def test_split_chat_routing_seam_parity_and_boundaries(client, monkeypatch):
    """直接对 task_split.should_preroute_split 与 try_handle_split_turn 做边界对拍：
    - 拆解发起、活跃草案微调、负向排除、危机/偏好守卫、纯问答排除、无匹配回退；
    - 确保预路由判定与轮次执行共用同一规则源，零语义缝隙。"""
    from services import llm as llm_svc, task_split

    _activate_model()
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(
            title="编写季度技术路线图",
            duration_mins=180,
            priority=1,
        ))
        tid = src.id

    def fake_split_llm(messages, **kwargs):
        return json.dumps({
            "headline": "路线图三步拆解",
            "rationale": "保序推进",
            "items": [
                {"title": "路线图·盘点现状", "duration": 60},
                {"title": "路线图·撰写规划", "duration": 60},
                {"title": "路线图·评审定稿", "duration": 60},
            ],
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_split_llm)

    active = {
        "proposal_id": "prop-active-1",
        "source_task_id": tid,
        "source_title": "编写季度技术路线图",
        "mode": "auto",
        "items": [{"title": "旧步骤1", "duration": 60, "start": None}],
    }

    # 1. 负向排除与非拆解语句：两函数严格同步返回 None
    for phrase in (
        "以后长任务不要自动拆解",
        "删掉拆解好的任务",
        "拆解后的任务有哪些？",
        "项目全乱了，帮我拆一下",
    ):
        assert task_split.should_preroute_split(phrase, None) is None, phrase
        with TestingSessionLocal() as db:
            assert task_split.try_handle_split_turn(db, phrase, None) is None, phrase

    # 活跃草案下：教练复盘/危机/纯时间问句/无关偏好否定词均不被劫持
    for phrase in (
        "复盘一下今天的进展",
        "今天有什么安排？",
        "项目崩了全乱了",
        "以后不要在下午排会",
    ):
        assert task_split.should_preroute_split(phrase, active) is None, phrase
        with TestingSessionLocal() as db:
            assert task_split.try_handle_split_turn(db, phrase, active) is None, phrase

    # 2. 新拆解命中：无匹配库内任务时 try_handle_split_turn 返回 None 回退幕僚长
    assert task_split.should_preroute_split("帮我拆一下不存在的火星计划", None) == "new"
    with TestingSessionLocal() as db:
        assert task_split.try_handle_split_turn(db, "帮我拆一下不存在的火星计划", None) is None

    # 3. 活跃草案微调命中（含豁免「不要」的步骤剔除语）：两函数均命中并产新版草案
    for phrase in ("不要最后一步", "合并成两块", "第 2 步挪到明天下午"):
        assert task_split.should_preroute_split(phrase, active) == "refine", phrase
        with TestingSessionLocal() as db:
            handled = task_split.try_handle_split_turn(db, phrase, active)
            assert handled is not None and handled["split_proposal"]["source_task_id"] == tid





