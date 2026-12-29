"""待办手动序与重排接口测试（POST /api/tasks/{task_id}/reorder + 新建置顶 + 退回保位 + 单行写不变量）。"""

from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from conftest import TestingSessionLocal
from models import Task
from services import row_codec, sync_engine


def _create_todo(client: TestClient, title: str, priority: int = 2) -> dict:
    resp = client.post("/api/tasks", json={"title": title, "priority": priority})
    assert resp.status_code == 201
    return resp.json()


def test_create_todo_lands_at_top_and_exposes_sort_order(client: TestClient):
    a = _create_todo(client, "第一条")
    b = _create_todo(client, "第二条")
    c = _create_todo(client, "第三条")

    assert "sort_order" in a
    assert c["sort_order"] < b["sort_order"] < a["sort_order"]

    listed = client.get("/api/tasks", params={"unscheduled": "true"}).json()
    assert [t["id"] for t in listed] == [c["id"], b["id"], a["id"]]


def test_unschedule_preserves_original_sort_order(client: TestClient):
    a = _create_todo(client, "旧待办")
    b = _create_todo(client, "中待办")
    c = _create_todo(client, "新待办")
    orig_b_order = b["sort_order"]

    # 排期后从日历退回（start_time=null, end_time=null），sort_order 应保持不变
    start = (datetime.now() + timedelta(days=1)).replace(hour=10, minute=0, second=0, microsecond=0)
    end = start + timedelta(hours=1)
    r1 = client.patch(
        f"/api/tasks/{b['id']}",
        json={"start_time": start.isoformat(), "end_time": end.isoformat()},
    )
    assert r1.status_code == 200
    assert r1.json()["sort_order"] == orig_b_order

    r2 = client.patch(
        f"/api/tasks/{b['id']}",
        json={"start_time": None, "end_time": None},
    )
    assert r2.status_code == 200
    assert r2.json()["sort_order"] == orig_b_order

    listed = client.get("/api/tasks", params={"unscheduled": "true"}).json()
    assert [t["id"] for t in listed] == [c["id"], b["id"], a["id"]]


def test_reorder_between_top_and_bottom(client: TestClient):
    a = _create_todo(client, "A")  # 最旧，在底部
    b = _create_todo(client, "B")  # 中间
    c = _create_todo(client, "C")  # 最新，在顶部
    # 初始顺序: [C, B, A]

    # 1. 把 A 移到 C 和 B 之间
    resp = client.post(
        f"/api/tasks/{a['id']}/reorder",
        json={"before_id": c["id"], "after_id": b["id"]},
    )
    assert resp.status_code == 200
    changed = resp.json()
    assert [t["id"] for t in changed] == [a["id"]]
    assert c["sort_order"] < changed[0]["sort_order"] < b["sort_order"]
    listed = client.get("/api/tasks", params={"unscheduled": "true"}).json()
    assert [t["id"] for t in listed] == [c["id"], a["id"], b["id"]]

    # 2. 把 B 移到顶部（before_id=None, after_id=C）
    resp = client.post(
        f"/api/tasks/{b['id']}/reorder",
        json={"before_id": None, "after_id": c["id"]},
    )
    assert resp.status_code == 200
    assert [t["id"] for t in resp.json()] == [b["id"]]
    listed = client.get("/api/tasks", params={"unscheduled": "true"}).json()
    assert [t["id"] for t in listed] == [b["id"], c["id"], a["id"]]

    # 3. 把 C 移到底部（before_id=A, after_id=None）
    resp = client.post(
        f"/api/tasks/{c['id']}/reorder",
        json={"before_id": a["id"], "after_id": None},
    )
    assert resp.status_code == 200
    assert [t["id"] for t in resp.json()] == [c["id"]]
    listed = client.get("/api/tasks", params={"unscheduled": "true"}).json()
    assert [t["id"] for t in listed] == [b["id"], a["id"], c["id"]]


def test_reorder_dense_legacy_data_rebalances_and_returns_changed_rows(client: TestClient):
    # 模拟历史密排数据 0, 1, 2, 3
    with TestingSessionLocal() as db:
        rows = [Task(title=f"旧-{i}", sort_order=i) for i in range(4)]
        db.add_all(rows)
        db.commit()
        ids = [r.id for r in rows]

    # 把 旧-3 插到 旧-0 和 旧-1 之间（区间差值为 1，触发局部稀疏拉开）
    resp = client.post(
        f"/api/tasks/{ids[3]}/reorder",
        json={"before_id": ids[0], "after_id": ids[1]},
    )
    assert resp.status_code == 200
    changed = resp.json()
    assert len(changed) >= 2
    assert ids[3] in [t["id"] for t in changed]

    listed = client.get("/api/tasks", params={"unscheduled": "true"}).json()
    assert [t["id"] for t in listed] == [ids[0], ids[3], ids[1], ids[2]]
    orders = [t["sort_order"] for t in listed]
    assert orders == sorted(orders) and len(set(orders)) == 4


def test_reorder_noop_does_not_bump_updated_at(client: TestClient):
    a = _create_todo(client, "A")
    b = _create_todo(client, "B")
    c = _create_todo(client, "C")
    # 当前顺序: [C, B, A]
    old_ts = datetime(2026, 1, 1, 10, 0, 0)
    with TestingSessionLocal() as db:
        for tid in (a["id"], b["id"], c["id"]):
            t = db.get(Task, tid)
            t.updated_at = old_ts
        db.commit()

    # B 已经在 C 和 A 之间，重复提交应静默 no-op，不刷新 updated_at
    resp = client.post(
        f"/api/tasks/{b['id']}/reorder",
        json={"before_id": c["id"], "after_id": a["id"]},
    )
    assert resp.status_code == 200
    with TestingSessionLocal() as db:
        assert db.get(Task, b["id"]).updated_at == old_ts


def test_reorder_validation_errors(client: TestClient):
    a = _create_todo(client, "A")
    b = _create_todo(client, "B")
    # 顺序: [B, A]

    # 1. 不存在的任务 → 404
    assert client.post(
        "/api/tasks/non-existent-id/reorder",
        json={"before_id": b["id"], "after_id": None},
    ).status_code == 404

    # 2. before_id 与 after_id 同空 → 422
    assert client.post(
        f"/api/tasks/{a['id']}/reorder",
        json={"before_id": None, "after_id": None},
    ).status_code == 422

    # 3. 邻居等于自身 → 422
    assert client.post(
        f"/api/tasks/{a['id']}/reorder",
        json={"before_id": a["id"], "after_id": None},
    ).status_code == 422

    # 4. 邻居序倒置（A.sort_order > B.sort_order，传 before=A, after=B）→ 422
    c = _create_todo(client, "C")
    assert client.post(
        f"/api/tasks/{c['id']}/reorder",
        json={"before_id": a["id"], "after_id": b["id"]},
    ).status_code == 422

    # 5. 已排期任务不可重排 → 422
    start = (datetime.now() + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
    sched = client.post("/api/tasks", json={"title": "日程", "start_time": start.isoformat()}).json()
    assert client.post(
        f"/api/tasks/{sched['id']}/reorder",
        json={"before_id": b["id"], "after_id": None},
    ).status_code == 422

    # 6. 以已排期任务作为邻居 → 422
    assert client.post(
        f"/api/tasks/{a['id']}/reorder",
        json={"before_id": sched["id"], "after_id": None},
    ).status_code == 422


def test_reorder_single_row_write_and_webdav_merge_safety(client: TestClient):
    a = _create_todo(client, "任务A")
    b = _create_todo(client, "任务B")
    c = _create_todo(client, "任务C")
    # 顺序: [C, B, A]

    base_ts = datetime(2026, 6, 1, 10, 0, 0)
    with TestingSessionLocal() as db:
        for tid in (a["id"], b["id"], c["id"]):
            row = db.get(Task, tid)
            row.updated_at = base_ts
        db.commit()
        base_rows = row_codec.dump_table(db, "tasks")

    # 本地设备把 A 拖到 C 与 B 之间（仅修改 A 一行）
    resp = client.post(
        f"/api/tasks/{a['id']}/reorder",
        json={"before_id": c["id"], "after_id": b["id"]},
    )
    assert resp.status_code == 200

    with TestingSessionLocal() as db:
        assert db.get(Task, a["id"]).updated_at > base_ts
        assert db.get(Task, b["id"]).updated_at == base_ts
        assert db.get(Task, c["id"]).updated_at == base_ts
        local_rows = row_codec.dump_table(db, "tasks")

    # 另一台设备同期修改了任务 B 的标题与备注（时间晚于 base_ts）
    remote_rows = [dict(r) for r in base_rows]
    for r in remote_rows:
        if r["id"] == b["id"]:
            r["title"] = "任务B-远端修改"
            r["notes"] = "远端新增备注"
            r["updated_at"] = "2026-06-01T10:05:00"

    merged = sync_engine._merge_table(
        "tasks", local_rows, base_rows, remote_rows,
    )["merged"]
    by_id = {r["id"]: r for r in merged}
    # 本地对 A 的手动排序保留，同时远端对 B 的标题与备注修改完好无损
    assert by_id[c["id"]]["sort_order"] < by_id[a["id"]]["sort_order"] < by_id[b["id"]]["sort_order"]
    assert by_id[b["id"]]["title"] == "任务B-远端修改"
    assert by_id[b["id"]]["notes"] == "远端新增备注"
