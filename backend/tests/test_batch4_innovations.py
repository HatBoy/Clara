"""Batch 4 高价值微创新后端回归测试（reschedule_count 透传 + 15 分钟微启动破冰）。"""

from datetime import datetime, timedelta

from conftest import TestingSessionLocal
from models import Project, Task


def test_task_out_exposes_reschedule_count_and_icebreak_endpoint(client):
    """TaskOut 暴露 reschedule_count；POST /api/strategy/tasks/{id}/icebreak 生成 15m 破冰块。"""
    start = (datetime.now() + timedelta(days=1)).replace(hour=10, minute=0, second=0, microsecond=0)
    with TestingSessionLocal() as db:
        db.add(Project(id="p-core", name="核心项目", color="#4f46e5"))
        db.add(Task(
            id="t-stalled", title="撰写年度架构演进白皮书",
            project_id="p-core",
            start_time=start, end_time=start + timedelta(hours=2),
            duration_mins=120, priority=1, reschedule_count=3,
        ))
        db.commit()

    r_list = client.get("/api/tasks")
    assert r_list.status_code == 200
    hit = next(x for x in r_list.json() if x["id"] == "t-stalled")
    assert hit["reschedule_count"] == 3

    r_ice = client.post("/api/strategy/tasks/t-stalled/icebreak")
    assert r_ice.status_code == 200
    ice = r_ice.json()
    assert ice["title"].startswith("破冰·")
    assert ice["duration_mins"] == 15
    assert ice["project_id"] == "p-core"
    assert ice["priority"] == "high"
    assert ice["start_time"] is not None and ice["end_time"] is not None

    # 原任务应同步获得一条 15 分钟破冰启动子任务
    r_after = client.get("/api/tasks/t-stalled")
    assert r_after.status_code == 200
    assert any("15 分钟启动" in s["title"] for s in r_after.json()["subtasks"])

    # 不存在任务 → 404
    assert client.post("/api/strategy/tasks/not-exist/icebreak").status_code == 404
