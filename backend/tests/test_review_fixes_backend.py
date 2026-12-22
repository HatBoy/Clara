"""双轴审查修复专项测试（按既定测试接缝验证行为）。"""

from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import text

from conftest import TestingSessionLocal
from models import AppSettings, ModelProvider, SyncSettings, Task
from services import backup as backup_svc
from services import config_backup as cb
from services import device_secrets as ds
from services import sync_engine as se


def test_get_or_create_singleton_idempotent(fresh_db):
    """database.get_or_create_singleton 重复调用幂等，不撞主键。"""
    from database import get_or_create_singleton
    from models import ChatState

    with TestingSessionLocal() as db:
        row1, created1 = get_or_create_singleton(db, ChatState, row_id=1)
        row2, created2 = get_or_create_singleton(db, ChatState, row_id=1)
        assert row1 is not None and created1 is True
        assert row2 is not None and created2 is False
        assert row1.id == row2.id == 1


def test_restore_sync_pending_flag_and_resolve_endpoint(fresh_db, client, monkeypatch, tmp_path):
    """P0-1：恢复后暴露 restore_sync_pending，支持 merge / push_local / dismiss 结算。"""
    monkeypatch.setattr(backup_svc, "get_data_dir", lambda: tmp_path)
    flag = backup_svc.restore_sync_pending_path()
    flag.parent.mkdir(parents=True, exist_ok=True)
    flag.write_text("pending", encoding="utf-8")

    with TestingSessionLocal() as db:
        cfg = db.get(SyncSettings, 1)
        if cfg is None:
            cfg = SyncSettings(id=1, webdav_enabled=False, webdav_url="https://dav.example.com/clara")
            db.add(cfg)
        else:
            cfg.webdav_enabled = False
            cfg.webdav_url = "https://dav.example.com/clara"
        db.commit()

    r0 = client.get("/api/sync")
    assert r0.status_code == 200
    assert r0.json()["restore_sync_pending"] is True

    # dismiss 清标记但不开启自动同步
    r_dismiss = client.post("/api/sync/resolve-restore", json={"mode": "dismiss"})
    assert r_dismiss.status_code == 200
    assert not flag.exists()
    assert client.get("/api/sync").json()["restore_sync_pending"] is False
    assert client.get("/api/sync").json()["webdav_enabled"] is False

    # push_local 清标记、重新开启 webdav_enabled 并触发强制推送本地为准
    flag.write_text("pending", encoding="utf-8")
    pushed = []
    monkeypatch.setattr(se, "force_push_local_once", lambda: pushed.append("push") or {"ok": True})
    r_push = client.post("/api/sync/resolve-restore", json={"mode": "push_local"})
    assert r_push.status_code == 200
    assert r_push.json()["started"] is True
    assert not flag.exists()
    assert client.get("/api/sync").json()["webdav_enabled"] is True

    # merge 清标记、重新开启 webdav_enabled 并触发普通合并同步
    flag.write_text("pending", encoding="utf-8")
    merged = []
    monkeypatch.setattr(se, "sync_now", lambda: merged.append("merge") or {"ok": True})
    r_merge = client.post("/api/sync/resolve-restore", json={"mode": "merge"})
    assert r_merge.status_code == 200
    assert r_merge.json()["started"] is True
    assert not flag.exists()
    assert client.get("/api/sync").json()["webdav_enabled"] is True


def test_adjudicator_prompt_exposes_alt_slots_cross_day():
    """2.1：adjudicator 提示词明确放行 alt_slots 跨时段/跨日备选槽。"""
    from agents.scheduler.prompts import build_adjudicator_prompt

    system, user = build_adjudicator_prompt(
        entries=[{"title": "写方案", "duration": 60, "profile": {"category": "深度脑力"}}],
        slots=[{
            "key": "a0", "title": "写方案",
            "slot": "2026-12-12T09:00:00",
            "alt_slots": ["2026-12-12T15:00:00", "2026-12-13T09:00:00"],
        }],
        ctx={"busy": [], "load_summary": [], "weather": None, "memory_rules": []},
        philosophy_ids=[],
    )
    assert "alt_slots" in system
    assert "跨日" in system and "alt_slots" in user


def test_settings_rejects_conflicting_philosophies(fresh_db, client):
    """2.1：后端 PATCH /api/settings 校验 two-minute 与 deep-work/time-block 互斥。"""
    r1 = client.patch("/api/settings", json={"ai_philosophy": "two-minute,deep-work"})
    assert r1.status_code == 422
    r2 = client.patch("/api/settings", json={"ai_philosophy": "two-minute,time-block"})
    assert r2.status_code == 422
    r_ok = client.patch("/api/settings", json={"ai_philosophy": "mit-3,deep-work"})
    assert r_ok.status_code == 200


def test_plan_slots_mit3_defers_fourth_high_priority():
    """2.1：启用 mit-3（max_high_per_day=3）时，当日第 4 件高优任务自动顺延至次日。"""
    from agents.engine import plan_slots

    now = datetime(2026, 12, 14, 9, 0)
    entries = [
        {"key": f"h{i}", "title": f"高优任务{i}", "priority": 1, "duration": 60, "from": now}
        for i in range(4)
    ]
    res = plan_slots(
        entries=entries, busy=[], now=now,
        day_start_min=480, day_end_min=1320, lunch=(690, 810),
        use_ai=False, day_budget=480,
        day_high_count={}, max_high_per_day=3,
    )
    assert res["h0"].date() == now.date()
    assert res["h1"].date() == now.date()
    assert res["h2"].date() == now.date()
    assert res["h3"].date() == (now + timedelta(days=1)).date()


def test_reflection_reverse_unanchor_after_two_completed_overrides(fresh_db):
    """2.2：用户在 ai_reflect 硬约束禁区内手动排入并完成 ≥2 次任务，夜间反思自动衰减并摘锚。"""
    from agents import reflection
    from models import MemoryRule

    # 构造一条已落硬锚的 ai_reflect 规则（周五下午 12:00-18:00 避让）
    with TestingSessionLocal() as db:
        rule = MemoryRule(
            category="会议偏好",
            content="周五下午不排会",
            source="ai_reflect",
            confidence=0.95,
            evidence="历史行为",
            structured_anchor={"weekday": 4, "start_min": 720, "end_min": 1080},
        )
        db.add(rule)
        # 找最近的两个周五，插入两条已完成且落在周五 14:00 的手动排期任务
        today = date.today()
        days_since_fri = (today.weekday() - 4) % 7
        fri1 = today - timedelta(days=days_since_fri)
        fri2 = fri1 - timedelta(days=7)
        for idx, d in enumerate((fri1, fri2)):
            s = datetime(d.year, d.month, d.day, 14, 0)
            db.add(Task(
                title=f"周五评审{idx}",
                start_time=s,
                end_time=s + timedelta(hours=1),
                duration_mins=60,
                done_at=s + timedelta(hours=1),
            ))
        db.commit()
        rid = rule.id

        reflection.run_reflection(db)
        refreshed = db.get(MemoryRule, rid)
        assert refreshed.confidence <= 0.75
        assert refreshed.structured_anchor is None


def test_recovery_protection_block_prevents_auto_schedule_intrusion(fresh_db):
    """提案 2：插入的 30m 精力恢复保护块被排期引擎视为不可侵入占用。"""
    from agents.engine import plan_slots
    from services.tasks import busy_intervals

    now = datetime.now().replace(hour=10, minute=0, second=0, microsecond=0)
    if now <= datetime.now():
        now = now + timedelta(days=1)
    with TestingSessionLocal() as db:
        db.add(Task(
            title="精力恢复缓冲",
            start_time=now,
            end_time=now + timedelta(minutes=30),
            duration_mins=30,
            priority=2,
        ))
        db.commit()
        busy = busy_intervals(db, days_back=0, days_fwd=7)
        res = plan_slots(
            entries=[{"key": "t1", "title": "新任务", "priority": 1, "duration": 30, "from": now}],
            busy=busy, now=now,
            day_start_min=480, day_end_min=1320, lunch=(690, 810),
            use_ai=False, day_budget=480,
        )
        assert res["t1"] is not None
        assert res["t1"] >= now + timedelta(minutes=30)


def test_overload_endpoint_detects_chain_halfday_and_recovery_exemption(fresh_db, client):
    """Standards 硬违规 2 下沉：GET /api/strategy/overload 检测背靠背≥3场、半天≥3.5h，以及精力恢复豁免。"""
    day = date(2026, 12, 15)
    with TestingSessionLocal() as db:
        for i, h in enumerate((9, 10, 11)):
            s = datetime(day.year, day.month, day.day, h, 0)
            db.add(Task(
                id=f"m-{i}", title=f"需求评审会议{i}",
                start_time=s, end_time=s + timedelta(minutes=50), duration_mins=50,
            ))
        db.commit()

    r1 = client.get(f"/api/strategy/overload?day={day.isoformat()}")
    assert r1.status_code == 200
    body = r1.json()
    assert body is not None and body["day"] == day.isoformat()
    assert "3 场" in body["reason"]
    assert body["buf_start_min"] >= 11 * 60 + 50
    assert body["buf_end_min"] - body["buf_start_min"] == 30

    # 插入精力恢复缓冲后不再报警
    with TestingSessionLocal() as db:
        s = datetime(day.year, day.month, day.day, 12, 0)
        db.add(Task(
            id="rec-1", title="精力恢复缓冲",
            start_time=s, end_time=s + timedelta(minutes=30), duration_mins=30,
        ))
        db.commit()
    r2 = client.get(f"/api/strategy/overload?day={day.isoformat()}")
    assert r2.status_code == 200 and r2.json() is None

    # 另一天：2 场长会累计下午 4h（>=3.5h）也触发过载
    day2 = date(2026, 12, 16)
    with TestingSessionLocal() as db:
        db.add(Task(
            id="pm-1", title="架构方案评审会",
            start_time=datetime(2026, 12, 16, 13, 0),
            end_time=datetime(2026, 12, 16, 15, 0), duration_mins=120,
        ))
        db.add(Task(
            id="pm-2", title="客户对齐会议",
            start_time=datetime(2026, 12, 16, 16, 0),
            end_time=datetime(2026, 12, 16, 18, 0), duration_mins=120,
        ))
        db.commit()
    r3 = client.get(f"/api/strategy/overload?day={day2.isoformat()}")
    assert r3.status_code == 200
    b3 = r3.json()
    assert b3 is not None and "下午" in b3["reason"]


def test_icebreak_hybrid_uses_llm_steps_when_active_and_falls_back(fresh_db, client, monkeypatch):
    """A3 提案 3：模型激活时用 LLM 拆 3 步挂子任务 + 首步 15m 落位，失败时无缝降级。"""
    from agents import briefs as agents_briefs
    from services import llm as llm_svc

    with TestingSessionLocal() as db:
        db.add(Task(
            id="t-hard-llm", title="编写季度战略规划",
            priority=1, duration_mins=120, reschedule_count=3,
        ))
        db.commit()

    seen_kw: dict = {}

    def _fake_brief(*a, **k):
        seen_kw.update(k)
        return {
            "headline": "先列出三页提纲",
            "steps": ["列三页提纲骨架", "补齐核心指标数据", "撰写执行里程碑"],
            "advice": "先写提纲最容易启动",
        }

    monkeypatch.setattr(llm_svc, "check_ai", lambda db, settings=None: None)
    monkeypatch.setattr(agents_briefs, "build_hardtask_brief", _fake_brief)
    r = client.post("/api/strategy/tasks/t-hard-llm/icebreak")
    assert r.status_code == 200
    assert seen_kw.get("retry") is False
    ice = r.json()
    assert ice["duration_mins"] == 15
    assert "列三页提纲骨架" in ice["title"]
    subs = [s["title"] for s in client.get("/api/tasks/t-hard-llm").json()["subtasks"]]
    assert len(subs) == 3
    assert "列三页提纲骨架" in subs and "撰写执行里程碑" in subs

    # LLM 抛异常时必须无缝降级为零 LLM 15m 破冰
    with TestingSessionLocal() as db:
        db.add(Task(
            id="t-hard-fallback", title="重构报表导出逻辑",
            priority=1, duration_mins=90, reschedule_count=4,
        ))
        db.commit()

    def _boom(*a, **k):
        raise RuntimeError("upstream timeout")

    monkeypatch.setattr(agents_briefs, "build_hardtask_brief", _boom)
    r_fb = client.post("/api/strategy/tasks/t-hard-fallback/icebreak")
    assert r_fb.status_code == 200
    assert r_fb.json()["duration_mins"] == 15
    fb_subs = [s["title"] for s in client.get("/api/tasks/t-hard-fallback").json()["subtasks"]]
    assert any("15 分钟启动" in s for s in fb_subs)


def test_focus_preview_created_flag_detects_new_task_focus_loss(fresh_db, client):
    """Spec Bug #2 回归：新建已排期任务落库后调 created=true，能正确检出专注段破碎。"""
    tomorrow = date.today() + timedelta(days=1)
    with TestingSessionLocal() as db:
        # 明日仅留 09:00-11:00 一段 2h 整块专注窗，其余排满
        db.add(Task(
            id="fill-am", title="早会",
            start_time=datetime(tomorrow.year, tomorrow.month, tomorrow.day, 8, 0),
            end_time=datetime(tomorrow.year, tomorrow.month, tomorrow.day, 9, 0),
        ))
        db.add(Task(
            id="fill-pm", title="下午开发",
            start_time=datetime(tomorrow.year, tomorrow.month, tomorrow.day, 11, 0),
            end_time=datetime(tomorrow.year, tomorrow.month, tomorrow.day, 22, 0),
        ))
        # 新建任务已落库插在 09:45-10:15，把 2h 整块切碎为两段 45m
        db.add(Task(
            id="new-cut", title="临时对齐",
            start_time=datetime(tomorrow.year, tomorrow.month, tomorrow.day, 9, 45),
            end_time=datetime(tomorrow.year, tomorrow.month, tomorrow.day, 10, 15),
        ))
        db.commit()

    r = client.get(
        f"/api/strategy/focus?task_id=new-cut&original={tomorrow.isoformat()}"
        f"&day={tomorrow.isoformat()}&start={9*60+45}&end={10*60+15}&created=true"
    )
    assert r.status_code == 200
    body = r.json()
    assert body["before"] == 120 and body["after"] == 45
    assert body["last_focus"] is True
