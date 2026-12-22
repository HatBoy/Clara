"""核心任务拆解、保序排期、原子替换撤销与同步兼容测试（long-task-split 票 02）。

严格遵循预设最高接缝：
- 后端单一外部接缝：FastAPI TestClient + 共享内存 SQLite（开外键与 updated_at 触发器），
  仅在 services.llm.call_llm 边界注入确定性 JSON 替身；其余迁移、同步、拆解排期、
  建议结算事务与撤销栈全部真跑。
"""
from datetime import datetime, timedelta
import json
import uuid

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from conftest import TestingSessionLocal
from database import Base, _migrate_task_columns
from models import ModelProvider, Project, Reminder, Subtask, Task
from schemas import TaskCreate
from services import ai_data, row_codec, sync_engine, tasks


# —— 切片 1：替换溯源列迁移 + 规范行编解码 + 三路同步合并 ————————————————————


def test_task_split_columns_migrate_on_legacy_db_without_self_fk():
    """存量库启动迁移补齐 split_from_id / replaced_by_split_at，且不建自引用外键。"""
    legacy_eng = create_engine("sqlite://")
    with legacy_eng.begin() as conn:
        conn.execute(text(
            "CREATE TABLE tasks ("
            "id VARCHAR(36) PRIMARY KEY, "
            "title VARCHAR(30) NOT NULL, "
            "start_time DATETIME, "
            "parent_id VARCHAR(36), "
            "is_deleted BOOLEAN DEFAULT 0)"
        ))
    _migrate_task_columns(legacy_eng)
    insp = inspect(legacy_eng)
    col_names = {c["name"] for c in insp.get_columns("tasks")}
    assert "split_from_id" in col_names
    assert "replaced_by_split_at" in col_names
    # ORM 模型定义中 split_from_id 不得建外键，parent_id 保持原有重复系列语义
    task_table = Base.metadata.tables["tasks"]
    assert "split_from_id" in task_table.columns
    assert "replaced_by_split_at" in task_table.columns
    assert len(task_table.columns["split_from_id"].foreign_keys) == 0
    legacy_eng.dispose()


def test_split_columns_roundtrip_row_codec_and_three_way_merge(monkeypatch, tmp_path):
    """新增替换溯源列完整通过 row_codec 规范行编解码与 WebDAV run_sync 三路合并。"""
    monkeypatch.setattr(sync_engine, "get_data_dir", lambda: tmp_path)
    sync_engine.clear_snapshot()
    replaced_at = datetime(2026, 12, 12, 10, 30, 0)
    with TestingSessionLocal() as db:
        src = Task(
            id="src-task-1",
            title="写年度规划",
            duration_mins=180,
            is_deleted=True,
            deleted_at=replaced_at,
            replaced_by_split_at=replaced_at,
        )
        piece = Task(
            id="split-piece-1",
            title="写年度规划·调研背景",
            duration_mins=60,
            split_from_id="src-task-1",
        )
        db.add_all([src, piece])
        db.commit()

        dumped = row_codec.dump_table(db, "tasks")
        by_id = {r["id"]: r for r in dumped}
        assert by_id["src-task-1"]["replaced_by_split_at"] == replaced_at.isoformat()
        assert by_id["src-task-1"]["parent_id"] is None
        assert by_id["split-piece-1"]["split_from_id"] == "src-task-1"
        assert by_id["split-piece-1"]["parent_id"] is None

        # writable_row / flat_row 双解码路径无损往返
        table, _ = row_codec.table_meta("tasks")
        w_src = row_codec.writable_row(table, by_id["src-task-1"])
        assert w_src["replaced_by_split_at"] == replaced_at
        f_piece = row_codec.flat_row(table, by_id["split-piece-1"])
        assert f_piece["split_from_id"] == "src-task-1"

        # 端到端 WebDAV 三路同步：首轮建立基线快照 → 模拟远端写入拆解块与替换退场 → 二轮三路合并
        from test_sync_engine import CFG, FakeDav

        remote_src = {
            **by_id["src-task-1"],
            "updated_at": datetime(2026, 12, 12, 10, 31, 0).isoformat(),
        }
        remote_piece = {
            **by_id["split-piece-1"],
            "updated_at": datetime(2026, 12, 12, 10, 31, 0).isoformat(),
        }
        # 重置本地库为拆解前原任务状态，首轮 run_sync 推送并建立 Base 快照
        db.delete(piece)
        src.is_deleted = False
        src.deleted_at = None
        src.replaced_by_split_at = None
        db.commit()
        db.execute(
            Task.__table__.update()
            .where(Task.id == "src-task-1")
            .values(updated_at=datetime(2026, 12, 12, 9, 0, 0))
        )
        db.commit()
        dav = FakeDav()
        sync_engine.run_sync(db, dav, CFG)
        # 模拟另一台设备执行拆解并推上远端
        remote_rows = sorted([remote_src, remote_piece], key=lambda r: r["id"])
        dav.tables["tasks"] = {"table": "tasks", "rows": remote_rows}
        dav.manifest["tables"]["tasks"] = {
            "rows": len(remote_rows),
            "sha1": row_codec.hash_rows(remote_rows),
        }
        sync_engine.run_sync(db, dav, CFG)
        db.expire_all()
        synced_src = db.get(Task, "src-task-1")
        synced_piece = db.get(Task, "split-piece-1")
        assert synced_src is not None
        assert synced_src.is_deleted is True
        assert synced_src.replaced_by_split_at == replaced_at
        assert synced_src.parent_id is None
        assert synced_piece is not None
        assert synced_piece.split_from_id == "src-task-1"
        assert synced_piece.parent_id is None
    sync_engine.clear_snapshot()


# —— 切片 2：统一拆解端点与保序排期引擎 ————————————————————————————————————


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


def _mock_llm(monkeypatch, response_obj: dict, captured: list | None = None):
    from services import llm as llm_svc

    def fake_call_llm(messages, **kwargs):
        if captured is not None:
            captured.append(messages)
        return json.dumps(response_obj, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", fake_call_llm)


def test_split_endpoint_injects_context_clamps_items_and_anchors_message(client, monkeypatch):
    """拆解端点将原备注、清单子项、注入上下文喂给 LLM，严格钳制 2–6 块 / 30–90m(15m步) / ≤30 字并落消息锚点。"""
    _activate_model()
    with TestingSessionLocal() as db:
        proj = Project(name="年度项目", color="#6366f1")
        db.add(proj)
        db.commit()
        src = tasks.create_task(db, TaskCreate(
            title="完成Q4产品规划",
            duration_mins=240,
            priority=1,
            project_id=proj.id,
            notes="需覆盖竞品对比、路线图与资源预算",
        ))
        db.add_all([
            Subtask(task_id=src.id, title="收集竞品数据", sort_order=0),
            Subtask(task_id=src.id, title="确定核心里程碑", sort_order=1),
        ])
        ai_data.create_memory_rule(db, body=__import__("schemas").MemoryRuleCreate(
            category="边界红线", content="每周五下午不安排深度工作",
        ))
        db.commit()
        tid = src.id

    captured = []
    _mock_llm(monkeypatch, {
        "headline": "按调研、起草、评审三阶段推进",
        "rationale": "结合已有子项拆成可专注的 45–90 分钟块",
        "items": [
            {"title": "Q4规划·" + "非常长的标题内容用于验证三十字硬截断规则是否生效", "duration": 20, "notes": "整理要点"},
            {"title": "Q4规划·编写核心路线图", "duration": 52, "notes": "聚焦 Q4 里程碑"},
            {"title": "Q4规划·核算资源预算与风险", "duration": 115},
        ],
    }, captured=captured)

    resp = client.post(f"/api/tasks/{tid}/split", json={})
    assert resp.status_code == 201, resp.text
    prop = resp.json()
    assert prop["kind"] == "split"
    assert prop["outcome"] is None
    assert len(prop["item_ids"]) == 3

    # 验证上下文注入（备注 + 清单子项 + 记忆规则）
    assert len(captured) == 1
    prompt_blob = json.dumps(captured[0], ensure_ascii=False)
    assert "需覆盖竞品对比、路线图与资源预算" in prompt_blob
    assert "收集竞品数据" in prompt_blob
    assert "确定核心里程碑" in prompt_blob
    assert "每周五下午不安排深度工作" in prompt_blob

    payload = prop["payload"]
    assert payload["source_task_id"] == tid
    assert payload["source_project_id"] is not None
    assert payload["source_notes"] == "需覆盖竞品对比、路线图与资源预算"
    items = payload["items"]
    assert 2 <= len(items) <= 6
    for it in items:
        assert 1 <= len(it["title"]) <= 30
        assert 30 <= it["duration"] <= 90
        assert it["duration"] % 15 == 0
    assert [it["duration"] for it in items] == [30, 45, 90]

    # 消息流落入锚点消息
    msgs = client.get("/api/ai/messages").json()
    assert msgs[-1]["role"] == "assistant"
    assert msgs[-1]["proposal_id"] == prop["id"]


def test_split_scheduled_task_excludes_own_busy_keeps_order_and_15m_buffer(client, monkeypatch):
    """已排期长任务先剔除自身忙碌，首块承接原计划启动，后续块保序且同日留 ≥15 分钟缓冲。"""
    _activate_model()
    start0 = _day_at(1, 9, 0)
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(
            title="写技术白皮书",
            start_time=start0,
            end_time=start0 + timedelta(minutes=240),
            duration_mins=240,
            priority=1,
        ))
        # 明日下午 14:00–17:00 有一场既有会议（不得碰撞）
        tasks.create_task(db, TaskCreate(
            title="外部架构评审会",
            start_time=_day_at(1, 14, 0),
            end_time=_day_at(1, 17, 0),
            duration_mins=180,
        ))
        tid = src.id

    _mock_llm(monkeypatch, {
        "headline": "白皮书分三步完成",
        "rationale": "首块承接明早 9 点启动，留出呼吸缓冲",
        "items": [
            {"title": "白皮书·搭建章节大纲", "duration": 60},
            {"title": "白皮书·撰写核心架构", "duration": 60},
            {"title": "白皮书·补全图表与校对", "duration": 60},
        ],
    })

    resp = client.post(f"/api/tasks/{tid}/split", json={"mode": "auto"})
    assert resp.status_code == 201, resp.text
    items = resp.json()["payload"]["items"]
    starts = [datetime.fromisoformat(it["start"]) for it in items]
    ends = [s + timedelta(minutes=it["duration"]) for s, it in zip(starts, items)]

    # 首块承接原计划 09:00（说明原任务自身 09:00-13:00 已被剔除忙碌）
    assert starts[0] == start0
    # 严格保序 + 同日相邻 ≥15m 缓冲 + 不撞 14:00–17:00 会议
    mtg_s, mtg_e = _day_at(1, 14, 0), _day_at(1, 17, 0)
    for i in range(len(items)):
        assert not (starts[i] < mtg_e and mtg_s < ends[i])
        if i > 0:
            assert starts[i] >= ends[i - 1]
            if starts[i].date() == ends[i - 1].date():
                assert (starts[i] - ends[i - 1]) >= timedelta(minutes=15)


def test_split_respects_budget_avoid_window_and_keeps_unscheduled_in_same_card(client, monkeypatch):
    """每日预算、偏好避让窗生效；7 天无空档条目仍收容在同一张 split 卡内标记 unscheduled_reason。"""
    _activate_model()
    with TestingSessionLocal() as db:
        # 未来 8 天几乎占满，仅明日留 09:00–10:00 唯一空档（660+60=720 ≤ 720 日预算）
        from services.settings import update_settings
        from schemas import SettingsUpdate

        update_settings(db, SettingsUpdate(
            calendar_start_min=480,
            calendar_end_min=1200,
            lunch_enabled=False,
            work_minutes_per_day=720,
        ))
        for d in range(0, 9):
            if d == 1:
                tasks.create_task(db, TaskCreate(
                    title=f"占用早-{d}", start_time=_day_at(d, 8, 0), end_time=_day_at(d, 9, 0),
                ))
                tasks.create_task(db, TaskCreate(
                    title=f"占用晚-{d}", start_time=_day_at(d, 10, 0), end_time=_day_at(d, 20, 0),
                ))
            else:
                tasks.create_task(db, TaskCreate(
                    title=f"全满-{d}", start_time=_day_at(d, 8, 0), end_time=_day_at(d, 20, 0),
                ))
        src = tasks.create_task(db, TaskCreate(title="大型数据迁移", duration_mins=180))
        tid = src.id

    _mock_llm(monkeypatch, {
        "headline": "拆为三步迁移",
        "rationale": "按准备、执行、校验推进",
        "items": [
            {"title": "迁移·核对字段映射", "duration": 60},
            {"title": "迁移·执行全量同步", "duration": 60},
            {"title": "迁移·抽样校验回滚预案", "duration": 60},
        ],
    })

    resp = client.post(f"/api/tasks/{tid}/split", json={})
    assert resp.status_code == 201, resp.text
    prop = resp.json()
    items = prop["payload"]["items"]
    assert len(items) == 3
    # 第 1 条命中明日 09:00 唯一空档；第 2、3 条无 7 天空档，留在同一张 split 卡内
    assert items[0]["start"] == _day_at(1, 9, 0).isoformat(timespec="seconds")
    assert items[0]["unscheduled_reason"] is None
    assert items[1]["start"] is None and items[1]["unscheduled_reason"]
    assert items[2]["start"] is None and items[2]["unscheduled_reason"]
    # 全库只有这一张未决 split 卡，绝不拆成多张卡
    unresolved = client.get("/api/ai/proposals?unresolved=true").json()
    assert len([p for p in unresolved if p["kind"] == "split"]) == 1


def test_split_unscheduled_task_spreads_by_budget_and_avoid_window(client, monkeypatch):
    """未排期长任务严格避让记忆偏好禁区并受每日工时预算约束跨日分散。"""
    _activate_model()
    with TestingSessionLocal() as db:
        from schemas import MemoryRuleCreate, SettingsUpdate
        from services.settings import update_settings

        update_settings(db, SettingsUpdate(
            calendar_start_min=540,   # 09:00
            calendar_end_min=1080,    # 18:00
            lunch_enabled=True,
            lunch_start_min=720,      # 12:00
            lunch_end_min=810,        # 13:30
            work_minutes_per_day=120, # 每日预算 120m
        ))
        ai_data.create_memory_rule(db, MemoryRuleCreate(
            category="边界红线",
            content="每天上午不安排任务",
        ))
        src = tasks.create_task(db, TaskCreate(title="整理季度OKR复盘", duration_mins=180))
        tid = src.id

    _mock_llm(monkeypatch, {
        "headline": "三步完成季度复盘",
        "rationale": "按数据汇总、反思与计划分散到下午执行",
        "items": [
            {"title": "OKR复盘·导出指标数据", "duration": 60},
            {"title": "OKR复盘·撰写偏差分析", "duration": 60},
            {"title": "OKR复盘·拟定下季目标", "duration": 60},
        ],
    })

    resp = client.post(f"/api/tasks/{tid}/split", json={"mode": "auto"})
    assert resp.status_code == 201, resp.text
    items = resp.json()["payload"]["items"]
    starts = [datetime.fromisoformat(it["start"]) for it in items]
    # 全部避开上午（>= 13:30），且因日预算 120m（2 块=120m）第 3 块顺延到后续日
    assert all(s.hour >= 13 for s in starts)
    assert starts[2].date() > starts[0].date()


def test_split_supersedes_previous_pending_card_and_validates_guards(client, monkeypatch):
    """同任务重新拆解自动作废旧未决 split 卡；不存在/已完成/重复/无 AI 分别返回 404/409/422/503。"""
    with TestingSessionLocal() as db:
        t_open = tasks.create_task(db, TaskCreate(title="重构认证模块", duration_mins=180))
        t_done = tasks.create_task(db, TaskCreate(title="已完成任务", duration_mins=180))
        t_done.done_at = datetime.now()
        t_rec = tasks.create_task(db, TaskCreate(
            title="每周例会",
            start_time=_day_at(1, 10, 0),
            end_time=_day_at(1, 12, 0),
            recurrence_rule="FREQ=WEEKLY;BYDAY=MO",
        ))
        db.commit()
        open_id, done_id, rec_id = t_open.id, t_done.id, t_rec.id

    # 无激活模型且显式禁降级 → 503
    assert client.post(
        f"/api/tasks/{open_id}/split", json={"allow_rule_fallback": False},
    ).status_code == 503

    _activate_model()
    assert client.post("/api/tasks/nonexistent/split", json={}).status_code == 404
    assert client.post(f"/api/tasks/{done_id}/split", json={}).status_code == 409
    assert client.post(f"/api/tasks/{rec_id}/split", json={}).status_code == 422

    _mock_llm(monkeypatch, {
        "headline": "认证重构 v1",
        "rationale": "两步走",
        "items": [{"title": "认证重构·单条自动补齐测试", "duration": 90}],
    })
    r1 = client.post(f"/api/tasks/{open_id}/split", json={})
    assert r1.status_code == 201
    p1 = r1.json()
    # LLM 仅返回 1 条时自动保底拆成 2 条（满足 2–6 块契约）
    assert len(p1["payload"]["items"]) == 2

    _mock_llm(monkeypatch, {
        "headline": "认证重构 v2",
        "rationale": "三步走",
        "items": [
            {"title": "认证·梳理旧接口", "duration": 60},
            {"title": "认证·实现新令牌", "duration": 60},
            {"title": "认证·补全单测", "duration": 45},
        ],
    })
    r2 = client.post(f"/api/tasks/{open_id}/split", json={})
    assert r2.status_code == 201
    p2 = r2.json()
    assert p2["id"] != p1["id"]
    # 旧卡自动置 ignored
    assert client.get(f"/api/ai/proposals/{p1['id']}").json()["outcome"] == "ignored"


# —— 切片 3：kind="split" 原子替换结算、409 陈旧守卫与单步原子撤销 ——————————


def _seed_split_scenario(client, monkeypatch, *, include_unscheduled: bool = False):
    _activate_model()
    start0 = _day_at(1, 9, 0)
    with TestingSessionLocal() as db:
        proj = Project(name=f"核心迭代-{uuid.uuid4().hex[:4]}", color="#10b981")
        db.add(proj)
        db.commit()
        src = tasks.create_task(db, TaskCreate(
            title="交付新版检索架构",
            start_time=start0,
            end_time=start0 + timedelta(minutes=180),
            duration_mins=180,
            priority=1,
            project_id=proj.id,
            notes="关键参考：见架构评审记录与基准压测表",
            source_key="cli:lark",
            source_fingerprint="fp-abc-123",
            source_evidence="来自飞书项目讨论",
        ))
        db.add_all([
            Subtask(task_id=src.id, title="确认索引字段", sort_order=0),
            Subtask(task_id=src.id, title="压测 P99 延迟", sort_order=1),
        ])
        db.add(Reminder(
            task_id=src.id,
            fire_at=start0 - timedelta(minutes=15),
            kind="auto",
        ))
        db.commit()
        tid, pid = src.id, proj.id

    _mock_llm(monkeypatch, {
        "headline": "三步落地新版检索",
        "rationale": "按设计、编码、压测递进",
        "items": [
            {"title": "检索·设计倒排索引", "duration": 60, "notes": "先定字段"},
            {"title": "检索·实现查询路由", "duration": 60},
            {"title": "检索·压测与回归校验", "duration": 60},
        ],
    })
    resp = client.post(f"/api/tasks/{tid}/split", json={"mode": "auto"})
    assert resp.status_code == 201, resp.text
    prop = resp.json()
    if include_unscheduled:
        # 人为把最后一条置为无空档，模拟部分排期 + 部分转收件箱
        with TestingSessionLocal() as db:
            from models import Proposal
            row = db.get(Proposal, prop["id"])
            items_copy = [dict(x) for x in row.payload["items"]]
            items_copy[-1]["start"] = None
            items_copy[-1]["unscheduled_reason"] = "未来 7 天内暂无合适空档"
            row.payload = {**row.payload, "items": items_copy}
            db.commit()
        prop = client.get(f"/api/ai/proposals/{prop['id']}").json()
    return tid, pid, prop


def test_split_accept_atomically_creates_blocks_inherits_attrs_and_replaces_source(client, monkeypatch):
    """全量采纳：新建块继承项目/优先级/溯源与 split_from_id，首块带原备注；原任务软删带 replaced_by_split_at 且清提醒。"""
    tid, proj_id, prop = _seed_split_scenario(client, monkeypatch, include_unscheduled=True)
    stable = prop["item_ids"]
    res = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": iid, "action": "accept"} for iid in stable],
    })
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["proposal"]["outcome"] == "accepted"
    assert body["replaced_task_id"] == tid
    assert len(body["receipts"]) == 3
    assert body["receipts"][0]["scheduled"] is True
    assert body["receipts"][0]["start_time"] is not None
    assert body["receipts"][2]["scheduled"] is False

    # 原任务从读接口消失，但库内保留 replaced_by_split_at 且未触发提醒被清空、无 abandon 遥测
    assert client.get(f"/api/tasks/{tid}").status_code == 404
    with TestingSessionLocal() as db:
        from models import BehaviorEvent
        from sqlalchemy import select as sa_select

        orig = db.get(Task, tid)
        assert orig.is_deleted is True
        assert orig.replaced_by_split_at is not None
        assert orig.parent_id is None
        assert db.scalars(sa_select(Reminder).where(Reminder.task_id == tid)).all() == []
        abandons = db.scalars(
            sa_select(BehaviorEvent).where(BehaviorEvent.task_id == tid, BehaviorEvent.kind == "abandon")
        ).all()
        assert abandons == []

        created_ids = [r["task_id"] for r in body["receipts"]]
        created = [db.get(Task, cid) for cid in created_ids]
        assert all(c is not None and not c.is_deleted for c in created)
        for c in created:
            assert c.split_from_id == tid
            assert c.parent_id is None
            assert c.project_id == proj_id
            assert c.priority == 1
            assert c.source_key == "cli:lark"
            assert c.source_fingerprint == "fp-abc-123"
            assert c.source_evidence == "来自飞书项目讨论"
        # 原备注自动带入首个被采纳块（且后续块不重复粘贴）
        assert "关键参考：见架构评审记录与基准压测表" in (created[0].notes or "")
        assert created[2].start_time is None and created[2].duration_mins == 60


def test_split_partial_accept_and_edit_replaces_source_and_carries_notes_to_first_kept(client, monkeypatch):
    """编辑删掉第 1 条、修改第 2 条优先级与时间、第 3 条转收件箱（采纳 ≥1 条）仍原子替换原任务，原备注带给首个被采纳块。"""
    tid, proj_id, prop = _seed_split_scenario(client, monkeypatch)
    stable = prop["item_ids"]
    custom_start = _day_at(2, 15, 0).isoformat(timespec="seconds")
    res = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [
            {"item_id": stable[0], "action": "reject"},
            {"item_id": stable[1], "action": "modify", "entry": {
                "title": "检索·定制路由块", "duration": 45, "priority": 2, "start": custom_start,
            }},
            {"item_id": stable[2], "action": "inbox"},
        ],
    })
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["proposal"]["outcome"] == "modified"
    assert body["replaced_task_id"] == tid
    with TestingSessionLocal() as db:
        assert db.get(Task, tid).replaced_by_split_at is not None
        t1 = db.get(Task, body["receipts"][1]["task_id"])
        t2 = db.get(Task, body["receipts"][2]["task_id"])
        assert body["receipts"][0]["task_id"] is None
        assert t1.title == "检索·定制路由块"
        assert t1.priority == 2
        assert t1.duration_mins == 45
        assert t1.start_time == datetime.fromisoformat(custom_start)
        assert t1.project_id == proj_id
        assert "关键参考：见架构评审记录与基准压测表" in (t1.notes or "")
        assert t2.start_time is None
        assert t2.split_from_id == tid


def test_split_reject_all_leaves_source_untouched(client, monkeypatch):
    """全部拒绝时原任务原封不动保留，不创建拆解块。"""
    tid, _proj_id, prop = _seed_split_scenario(client, monkeypatch)
    stable = prop["item_ids"]
    res = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": iid, "action": "reject", "reason": "今天自己整块做"} for iid in stable],
    })
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["proposal"]["outcome"] == "rejected"
    assert body["replaced_task_id"] is None
    with TestingSessionLocal() as db:
        orig = db.get(Task, tid)
        assert orig.is_deleted is False
        assert orig.replaced_by_split_at is None
        assert len(tasks.list_tasks(db)) == 1


def test_split_stale_source_guard_returns_409_with_zero_writes(client, monkeypatch):
    """草案生成后原任务被手动删除、标完成或被另一次拆解替换，采纳返回 409 且零落库。"""
    for mutate in ("delete", "done", "replaced"):
        tid, _proj_id, prop = _seed_split_scenario(client, monkeypatch)
        with TestingSessionLocal() as db:
            orig = db.get(Task, tid)
            if mutate == "delete":
                orig.is_deleted = True
                orig.deleted_at = datetime.now()
            elif mutate == "done":
                orig.done_at = datetime.now()
            else:
                orig.is_deleted = True
                orig.deleted_at = datetime.now()
                orig.replaced_by_split_at = datetime.now()
            db.commit()

        stable = prop["item_ids"]
        before_count = len(client.get("/api/tasks").json())
        res = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
            "items": [{"item_id": iid, "action": "accept"} for iid in stable],
        })
        assert res.status_code == 409, f"mutate={mutate} got {res.status_code}: {res.text}"
        assert len(client.get("/api/tasks").json()) == before_count
        # 拒绝陈旧卡片仍放行，避免卡死界面
        rej = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
            "items": [{"item_id": iid, "action": "reject"} for iid in stable],
        })
        assert rej.status_code == 200


def test_split_single_step_undo_restores_source_subtasks_reminders_and_deletes_blocks(client, monkeypatch):
    """单步撤销一次性删除全部新建拆解块并完整恢复原大任务（含排期、备注、清单子项与提醒）。"""
    tid, proj_id, prop = _seed_split_scenario(client, monkeypatch)
    orig_before = client.get(f"/api/tasks/{tid}").json()
    stable = prop["item_ids"]
    res = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": iid, "action": "accept"} for iid in stable],
    })
    assert res.status_code == 200, res.text
    created_ids = [r["task_id"] for r in res.json()["receipts"]]
    assert client.get("/api/undo").json()["available"] is True

    undo_res = client.post("/api/undo")
    assert undo_res.status_code == 200, undo_res.text

    # 全部新建拆解块均已物理删除
    for cid in created_ids:
        assert client.get(f"/api/tasks/{cid}").status_code == 404

    # 原大任务完整恢复（排期、备注、项目、优先级、清单子项、未来提醒、replaced_by_split_at 归空）
    restored = client.get(f"/api/tasks/{tid}")
    assert restored.status_code == 200
    data = restored.json()
    assert data["title"] == orig_before["title"]
    assert data["start_time"] == orig_before["start_time"]
    assert data["end_time"] == orig_before["end_time"]
    assert data["notes"] == orig_before["notes"]
    assert data["project_id"] == proj_id
    assert [s["title"] for s in data["subtasks"]] == ["确认索引字段", "压测 P99 延迟"]
    with TestingSessionLocal() as db:
        from sqlalchemy import select as sa_select

        orig_row = db.get(Task, tid)
        assert orig_row.is_deleted is False
        assert orig_row.replaced_by_split_at is None
        rems = db.scalars(sa_select(Reminder).where(Reminder.task_id == tid)).all()
        assert len(rems) == 1


def test_split_rejects_recurring_materialized_exception(client):
    """重复系列活体例外（parent_id 非空）禁止直接拆解，防止污染重复系列墓碑语义。"""
    _activate_model()
    with TestingSessionLocal() as db:
        series = tasks.create_task(db, TaskCreate(
            title="每周评审",
            start_time=_day_at(1, 10, 0),
            end_time=_day_at(1, 13, 0),
            recurrence_rule="FREQ=WEEKLY;BYDAY=MO",
        ))
        exc = Task(
            title="每周评审（调期）",
            start_time=_day_at(2, 10, 0),
            end_time=_day_at(2, 13, 0),
            duration_mins=180,
            parent_id=series.id,
            original_time=_day_at(1, 10, 0),
        )
        db.add(exc)
        db.commit()
        exc_id = exc.id
    assert client.post(f"/api/tasks/{exc_id}/split", json={}).status_code == 422


def test_split_incremental_accept_merges_single_undo_and_marks_reminders_dirty(client, monkeypatch):
    """分两次调用 /decide 逐步采纳同张 split 卡：提醒清理标脏同步表，且单步撤销仍删光全部新建块并恢复原任务。"""
    tid, _proj_id, prop = _seed_split_scenario(client, monkeypatch)
    stable = prop["item_ids"]
    sync_engine._dirty_tables.clear()

    r1 = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": stable[0], "action": "accept"}],
    })
    assert r1.status_code == 200, r1.text
    assert "reminders" in sync_engine._dirty_tables

    r2 = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [
            {"item_id": stable[1], "action": "accept"},
            {"item_id": stable[2], "action": "accept"},
        ],
    })
    assert r2.status_code == 200, r2.text
    created_ids = [r1.json()["receipts"][0]["task_id"]] + [
        r["task_id"] for r in r2.json()["receipts"]
    ]
    assert len(created_ids) == 3

    assert client.post("/api/undo").status_code == 200
    for cid in created_ids:
        assert client.get(f"/api/tasks/{cid}").status_code == 404
    assert client.get(f"/api/tasks/{tid}").status_code == 200


# —— 切片 4（票 03）：AI 关闭 / 无激活模型零 LLM 规则均匀分块兜底（全程无替身真跑）——


def test_split_rule_fallback_when_ai_disabled_zero_mocks_and_full_replace_undo(client):
    """AI 总闸关闭时手动拆解全程零 LLM 替身真跑：按 60–90m 均分 2–6 块、带原标题前缀 ≤30 字、
    剔除原任务忙碌并留 15m 缓冲排期，可原子采纳替换并单步撤销。"""
    client.patch("/api/settings", json={"ai_enabled": False})
    start0 = _day_at(1, 9, 0)
    long_title = "撰写年度跨部门架构演进与技术选型报告终版"[:30]
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(
            title=long_title,
            start_time=start0,
            end_time=start0 + timedelta(minutes=240),
            duration_mins=240,
            priority=1,
            notes="需补充性能压测数据",
        ))
        tasks.create_task(db, TaskCreate(
            title="外部对齐会议",
            start_time=_day_at(1, 14, 0),
            end_time=_day_at(1, 16, 0),
            duration_mins=120,
        ))
        tid = src.id

    # allow_rule_fallback=False 时仍拦截 503
    assert client.post(
        f"/api/tasks/{tid}/split", json={"allow_rule_fallback": False},
    ).status_code == 503

    # 默认手动入口（allow_rule_fallback=True）走零 LLM 规则分块兜底
    resp = client.post(f"/api/tasks/{tid}/split", json={})
    assert resp.status_code == 201, resp.text
    prop = resp.json()
    assert prop["kind"] == "split"
    payload = prop["payload"]
    assert payload["fallback_rule"] is True
    assert "配置模型" in (payload.get("rationale") or "")
    items = payload["items"]
    assert 2 <= len(items) <= 6
    prefix = long_title[:8]
    starts = []
    ends = []
    mtg_s, mtg_e = _day_at(1, 14, 0), _day_at(1, 16, 0)
    for it in items:
        assert 60 <= it["duration"] <= 90
        assert it["duration"] % 15 == 0
        assert 1 <= len(it["title"]) <= 30
        assert it["title"].startswith(prefix)
        assert it["start"] is not None
        s = datetime.fromisoformat(it["start"])
        e = s + timedelta(minutes=it["duration"])
        assert not (s < mtg_e and mtg_s < e)
        starts.append(s)
        ends.append(e)
    assert starts[0] == start0
    for i in range(1, len(items)):
        assert starts[i] >= ends[i - 1]
        if starts[i].date() == ends[i - 1].date():
            assert (starts[i] - ends[i - 1]) >= timedelta(minutes=15)

    # 规则兜底草案可直接原子采纳替换原任务，并支持单步撤销恢复
    dec = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": iid, "action": "accept"} for iid in prop["item_ids"]],
    })
    assert dec.status_code == 200, dec.text
    assert dec.json()["replaced_task_id"] == tid
    assert client.get(f"/api/tasks/{tid}").status_code == 404
    assert client.post("/api/undo").status_code == 200
    assert client.get(f"/api/tasks/{tid}").status_code == 200


def test_split_rule_fallback_when_no_active_model_scales_chunks_across_durations(client):
    """无激活模型时手动拆解全程零替身真跑，不同耗时均正确切为 2–6 块（长任务 60–90m，短任务 30–90m）。"""
    # 默认 ai_enabled=True，库内无激活模型
    for mins, expect_min_block in [(150, 60), (180, 60), (300, 60), (480, 60), (600, 60), (90, 30)]:
        with TestingSessionLocal() as db:
            src = tasks.create_task(db, TaskCreate(
                title=f"系统梳理-{mins}分钟专项任务",
                duration_mins=mins,
            ))
            tid = src.id
        resp = client.post(f"/api/tasks/{tid}/split", json={})
        assert resp.status_code == 201, f"mins={mins}: {resp.text}"
        payload = resp.json()["payload"]
        assert payload["fallback_rule"] is True
        items = payload["items"]
        assert 2 <= len(items) <= 6, f"mins={mins} count={len(items)}"
        for it in items:
            assert expect_min_block <= it["duration"] <= 90, f"mins={mins} dur={it['duration']}"
            assert it["duration"] % 15 == 0
            assert len(it["title"]) <= 30
            assert it["title"].startswith(f"系统梳理-{mins}")


# —— 票 05：统计聚合 / 周月报 / 健康度 / 精力画像 / 夜间反思免拆解替换惩罚 ——————


def test_split_replaced_task_excluded_from_stats_health_report_and_energy(client, monkeypatch):
    """被任务拆解替代的原大任务（replaced_by_split_at 非空）不计入取消/放弃或拖延惩罚，
    健康度 rhythm、拖延热力图、精力画像与周报均排除原大任务历史事件，由拆解任务块承担执行统计。"""
    from models import BehaviorEvent
    from services import llm as llm_svc, stats as stats_svc

    now = datetime.now().replace(second=0, microsecond=0)
    past_slot = (now - timedelta(days=1)).replace(hour=10, minute=0)
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(
            title="大型年度战略方案",
            duration_mins=180,
            priority=1,
            start_time=now + timedelta(days=1),
            end_time=now + timedelta(days=1, minutes=180),
        ))
        tid = src.id
        # 模拟原大任务被拆解前曾经历 3 次拖延改期与 1 次退回收件箱
        for i in range(3):
            db.add(BehaviorEvent(
                task_id=tid,
                kind="reschedule",
                prev_start=past_slot + timedelta(hours=i),
                new_start=past_slot + timedelta(hours=i + 1),
                created_at=now - timedelta(hours=i + 1),
                context={"weekday": "周一", "period": "上午"},
            ))
        db.add(BehaviorEvent(
            task_id=tid,
            kind="unschedule",
            prev_start=past_slot,
            created_at=now - timedelta(hours=4),
            context={"weekday": "周一", "period": "上午"},
        ))
        # 对照：一个真实普通被放弃的无关任务事件（应保留在统计内，证明只排除 split 替换原任务）
        other = tasks.create_task(db, TaskCreate(title="普通临时任务", duration_mins=30))
        other_id = other.id
        db.add(BehaviorEvent(
            task_id=other_id,
            kind="done",
            prev_start=past_slot,
            created_at=now - timedelta(hours=2),
        ))
        db.commit()

    # 走真实拆解 + 原子采纳替换原大任务（无模型时走规则分块，零内部 mock）
    split_resp = client.post(f"/api/tasks/{tid}/split", json={})
    assert split_resp.status_code == 201, split_resp.text
    prop = split_resp.json()
    dec = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": iid, "action": "accept"} for iid in prop["item_ids"]],
    })
    assert dec.status_code == 200, dec.text
    created_ids = [r["task_id"] for r in dec.json()["receipts"]]
    assert len(created_ids) >= 2

    # 将其中一个拆解任务块标记为昨天已完成，验证实际落地拆解块正常进入执行与完成统计
    with TestingSessionLocal() as db:
        blk = db.get(Task, created_ids[0])
        assert blk is not None
        blk.start_time = past_slot
        blk.end_time = past_slot + timedelta(minutes=blk.duration_mins or 60)
        blk.done_at = past_slot + timedelta(minutes=blk.duration_mins or 60)
        db.commit()

        summary = stats_svc.stats_summary(db, days=30)
        assert summary["behavior"]["reschedules"] == 0
        assert summary["health"]["dimensions"]["rhythm"] == 100
        assert summary["habits"]["defer_slot"] is None
        assert sum(sum(row) for row in summary["habits"]["heatmap_defer"]) == 0
        assert all(d["title"] != "大型年度战略方案" for d in summary["rhythm"]["top_deferred"])
        assert summary["overview"]["events_held"] >= 1
        assert summary["habits"]["priority_completion"]["high"]["done"] >= 1

        # 精力画像中仅保留有效事件，排除原大任务的 reschedule/unschedule
        energy = stats_svc.energy_profile(db, days=30)
        assert energy["sample_count"] == 1
        assert sum(s["defer"] for s in energy["slots"]) == 0

        # 周报生成注入上下文也不含被拆解原任务的拖延/偏差惩罚
        captured: list[str] = []

        def _fake_report_llm(messages, **kw):
            captured.append(messages[-1]["content"])
            return "【总评】本周节奏稳定。\n\n## 概述\n完成良好。\n\n## 建议\n- 保持拆解节奏。"

        monkeypatch.setattr(stats_svc, "call_llm", _fake_report_llm)
        monkeypatch.setattr(llm_svc, "call_llm", _fake_report_llm)
        report = stats_svc.generate_report(db, "week")
        assert report is not None
        assert captured
        assert '"reschedules": 0' in captured[0]
        assert '"deviations": []' in captured[0]


def test_split_replaced_task_excluded_from_nightly_reflection_and_calibrations(client):
    """夜间反思（aggregate_deviations / run_reflection）与周估时校准统一排除已被拆解替换的原大任务。"""
    from agents import reflection
    from models import BehaviorEvent
    from services import ai_data, time_strategy

    now = datetime.now().replace(second=0, microsecond=0)
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(
            title="复杂系统设计文档",
            duration_mins=240,
            priority=1,
        ))
        tid = src.id
        # 制造满足偏差聚类门槛（≥3 次、跨 3 个工作日）的 reschedule 与 resize 事件
        workdays: list[datetime] = []
        cursor = now - timedelta(days=1)
        while len(workdays) < 3:
            if cursor.weekday() < 5:
                workdays.append(cursor)
            cursor -= timedelta(days=1)
        for ev_at in workdays:
            db.add(BehaviorEvent(
                task_id=tid,
                kind="reschedule",
                prev_start=ev_at.replace(hour=9, minute=0),
                new_start=ev_at.replace(hour=14, minute=0),
                created_at=ev_at,
                context={"weekday": "周一", "period": "上午"},
            ))
            db.add(BehaviorEvent(
                task_id=tid,
                kind="resize",
                planned_min=60,
                delta_min=30,
                created_at=ev_at,
            ))
        db.commit()
        assert len(ai_data.aggregate_deviations(db)) == 2
        assert len(time_strategy.weekly_calibrations(db)) == 1

    # 执行拆解并采纳替换原任务
    prop = client.post(f"/api/tasks/{tid}/split", json={}).json()
    dec = client.post(f"/api/ai/proposals/{prop['id']}/decide", json={
        "items": [{"item_id": iid, "action": "accept"} for iid in prop["item_ids"]],
    })
    assert dec.status_code == 200, dec.text

    with TestingSessionLocal() as db:
        assert ai_data.aggregate_deviations(db) == []
        assert time_strategy.weekly_calibrations(db) == []
        # 将当日拆解建议卡置为未决以孤立验证偏差聚类不触发夜间反思 LLM
        from sqlalchemy import select as sa_select
        from models import Proposal
        for p in db.scalars(sa_select(Proposal)).all():
            p.outcome = None
        db.commit()
        rep = reflection.run_reflection(db)
        assert rep.skipped is True


def test_split_endpoint_requests_single_llm_attempt(client, monkeypatch):
    """任务拆解同步端点（前端 130s 截止）：向 call_llm 要单次尝试（retry=False），
    避免慢模型超时时服务端 3×120s 重试比客户端活得久。"""
    from services import llm as llm_svc

    _activate_model()
    seen: dict = {}

    def _capture(messages, **kw):
        seen.update(kw)
        return json.dumps({
            "headline": "两步推进",
            "items": [
                {"title": "第一步", "duration": 45, "priority": 1},
                {"title": "第二步", "duration": 45, "priority": 1},
            ],
            "advice": "",
        }, ensure_ascii=False)

    monkeypatch.setattr(llm_svc, "call_llm", _capture)
    with TestingSessionLocal() as db:
        src = tasks.create_task(db, TaskCreate(title="大型方案文档", duration_mins=120, priority=1))
        tid = src.id
    res = client.post(f"/api/tasks/{tid}/split", json={})
    assert res.status_code == 201
    assert seen.get("retry") is False



