"""模块 05：外部数据接入与通讯渠道 自动化测试（对照 .scratch/test-plan.md）。

覆盖边界（Seam）：
- HTTP API：
  - POST /api/ingest/run, POST /api/ingest/ics, GET/PUT /api/ingest/sources/{key}
  - GET/POST/PATCH/DELETE /api/mcp, GET/PUT/POST /api/mcp/local-folder
  - GET/POST/PUT/DELETE /api/cli/tools/...
  - GET/PUT/DELETE /api/chat-channels/{provider},
    POST /api/chat-channels/{provider}/test,
    PUT /api/chat-channels/{provider}/enabled,
    PUT /api/chat-channels/{provider}/push
  - GET /api/integrations/key, GET /api/integrations/connections,
    GET /api/integrations/apps, POST /api/integrations/connect
- Service 公开入口：
  - services.ics_import.import_ics_file
  - services.cli_tools（discover_bin / render_argv / run_cli / static_tokens_denied）
  - services.local_folder（list_files_in / read_file_as_markdown）
  - services.doc_converter（convert_file_to_markdown / UnsupportedFormatError）
  - services.data_ingest（on_proposal_settled / fetch_recent）
"""

import asyncio
import json
import os
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from conftest import TestingSessionLocal
from models import IngestionItem, ModelProvider, Task
from services import (
    chat_channels,
    cli_tools,
    data_ingest,
    doc_converter,
    ics_import,
    llm as llm_svc,
    local_folder,
)
from services.settings import get_settings


class _FakeResp:
    """_post_json 替身返回体。"""

    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self) -> dict:
        return self._payload


def _enable_ai_for_ingest(client):
    """启用每日采集 + 插入测试激活模型（LLM 调用由单点替身接管）。"""
    with TestingSessionLocal() as db:
        s = get_settings(db)
        s.ai_enabled = True
        s.ingest_enabled = True
        db.add(
            ModelProvider(
                name="test-llm",
                model_name="openai/gpt-test",
                api_key="sk-test-only",
                is_active=True,
            )
        )
        db.commit()
    llm_svc._init_cache = None


# —— Happy Path 1：.ics 日历文件导入与去重 ——


def test_ics_import_tzid_allday_rrule_and_dedup(client, tmp_path):
    """导入含 TZID、全天单日/多日、WEEKLY 重复规则与 VTODO 的 .ics，重导按 UID 去重。"""
    ics_file = tmp_path / "team_schedule.ics"
    ics_file.write_text(
        "\n".join(
            [
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Clara Test//EN",
                "X-WR-CALNAME:测试日历",
                "X-WR-TIMEZONE:Asia/Shanghai",
                "BEGIN:VEVENT",
                "UID:ev-tzid-1@clara.test",
                "DTSTART;TZID=Asia/Shanghai:20261222T093000",
                "DTEND;TZID=Asia/Shanghai:20261222T110000",
                "SUMMARY:跨时区评审会",
                "LOCATION:3F 会议室",
                "END:VEVENT",
                "BEGIN:VEVENT",
                "UID:ev-allday-1@clara.test",
                "DTSTART;VALUE=DATE:20261225",
                "DTEND;VALUE=DATE:20261226",
                "SUMMARY:圣诞假期",
                "END:VEVENT",
                "BEGIN:VEVENT",
                "UID:ev-allday-multi@clara.test",
                "DTSTART;VALUE=DATE:20261228",
                "DTEND;VALUE=DATE:20261230",
                "SUMMARY:年终盘点周",
                "END:VEVENT",
                "BEGIN:VEVENT",
                "UID:ev-rrule-1@clara.test",
                "DTSTART;TZID=Asia/Shanghai:20261221T140000",
                "DTEND;TZID=Asia/Shanghai:20261221T150000",
                "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4",
                "SUMMARY:双周例会",
                "END:VEVENT",
                "BEGIN:VTODO",
                "UID:td-1@clara.test",
                "SUMMARY:整理年度总结",
                "PRIORITY:2",
                "END:VTODO",
                "END:VCALENDAR",
            ]
        ),
        encoding="utf-8",
        newline="\r\n",
    )

    resp = client.post("/api/ingest/ics", json={"path": str(ics_file)})
    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["calendar"] == "测试日历"
    assert body["parsed_events"] == 4
    assert body["parsed_todos"] == 1
    assert body["created_events"] == 4
    assert body["created_todos"] == 1
    assert body["skipped_duplicates"] == 0
    assert body["skipped_invalid"] == 0
    assert body["degraded_recurring"] == 0

    tasks = client.get("/api/tasks").json()
    by_title = {t["title"]: t for t in tasks}
    assert "跨时区评审会" in by_title
    assert by_title["跨时区评审会"]["notes"] == "地点：3F 会议室"
    assert by_title["跨时区评审会"]["all_day"] is False

    # 全天单日：end_time 归一化为 None
    assert by_title["圣诞假期"]["all_day"] is True
    assert by_title["圣诞假期"]["end_time"] is None

    # 全天多日：保留半开区间 [start, end)
    assert by_title["年终盘点周"]["all_day"] is True
    assert by_title["年终盘点周"]["end_time"] is not None

    # WEEKLY BYDAY + COUNT=4 转为带 UNTIL 的子集规则
    rrule_task = by_title["双周例会"]
    assert rrule_task["recurrence_rule"] is not None
    assert rrule_task["recurrence_rule"].startswith("FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=")

    # VTODO 落收件箱（start_time 为空，PRIORITY=2 → Clara 高优 "high"）
    todo_task = by_title["整理年度总结"]
    assert todo_task["start_time"] is None
    assert todo_task["priority"] == "high"

    # 重复导入同一文件：全部命中指纹去重，不产生双份日程
    resp2 = client.post("/api/ingest/ics", json={"path": str(ics_file)})
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert body2["created_events"] == 0
    assert body2["created_todos"] == 0
    assert body2["skipped_duplicates"] == 5

    tasks_after = client.get("/api/tasks").json()
    assert len(tasks_after) == len(tasks)


def test_ics_import_service_seam_vtodo_and_dedup(tmp_path):
    """直接调用 services.ics_import.import_ics_file 公开入口验证 UTC 归一与去重。"""
    ics_file = tmp_path / "utc.ics"
    ics_file.write_text(
        "\n".join(
            [
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Clara Test//EN",
                "BEGIN:VEVENT",
                "UID:ev-utc@clara.test",
                "DTSTART:20261223T010000Z",
                "DURATION:PT45M",
                "SUMMARY:UTC 同步会",
                "END:VEVENT",
                "END:VCALENDAR",
            ]
        ),
        encoding="utf-8",
        newline="\r\n",
    )
    expected_local = (
        datetime(2026, 12, 23, 1, 0, tzinfo=timezone.utc).astimezone().replace(tzinfo=None)
    )
    with TestingSessionLocal() as db:
        first = ics_import.import_ics_file(db, str(ics_file))
        assert first["created_events"] == 1
        assert first["skipped_duplicates"] == 0
        row = db.execute(select(Task).where(Task.title == "UTC 同步会")).scalar_one()
        assert row.start_time == expected_local
        assert row.end_time == expected_local.replace(minute=45)

        second = ics_import.import_ics_file(db, str(ics_file))
        assert second["created_events"] == 0
        assert second["skipped_duplicates"] == 1


# —— Happy Path 2：数据采集台账与条目级拒绝隔离 ——


def test_ingest_run_ledger_item_rejection_isolates_rerun(client, tmp_path, monkeypatch):
    """采集产出待审草案 → 拒绝 1 条并采纳其余 → rejected_at 精确置位且二轮不再重复产出。"""
    _enable_ai_for_ingest(client)

    # 使用真实本地文件夹作为数据源，零 mock data_ingest 内部函数
    notes_dir = tmp_path / "ingest_notes"
    notes_dir.mkdir()
    (notes_dir / "meeting.md").write_text(
        "- [ ] 客户需求评审：周三下午两点与客户评审 Q1 需求\n", encoding="utf-8"
    )
    (notes_dir / "expense.md").write_text(
        "TODO: 报销发票整理，周五前提交本月差旅发票\n", encoding="utf-8"
    )
    assert (
        client.put(
            "/api/mcp/local-folder",
            json={"paths": [str(notes_dir)], "enabled": True},
        ).status_code
        == 200
    )

    # 单点注入 LLM 替身：返回合法的采集汇总 JSON
    def _fake_call_llm(prompt: str, **kwargs):
        return json.dumps(
            {
                "summary": "发现 2 条待办事项",
                "draft_plan": [],
                "inbox_items": [
                    {
                        "title": "客户需求评审",
                        "duration_mins": 60,
                        "notes": "与客户评审 Q1 需求",
                        "source_key": "local_folder",
                    },
                    {
                        "title": "报销发票整理",
                        "duration_mins": 30,
                        "notes": "提交本月差旅发票",
                        "source_key": "local_folder",
                    },
                ],
            },
            ensure_ascii=False,
        )

    monkeypatch.setattr(llm_svc, "call_llm", _fake_call_llm)

    # 通过公开接口确认源枚举可用
    src_resp = client.get("/api/ingest/sources")
    assert src_resp.status_code == 200

    # 第一轮手动采集
    run1 = client.post("/api/ingest/run?wait=true")
    assert run1.status_code in (200, 202)

    # 校验台账已登记两条唯一指纹
    with TestingSessionLocal() as db:
        ledger_rows = db.execute(
            select(IngestionItem).where(IngestionItem.source_key == "local_folder")
        ).scalars().all()
        assert len(ledger_rows) == 2
        fp0, fp1 = ledger_rows[0].fingerprint, ledger_rows[1].fingerprint
        assert fp0 and fp1 and fp0 != fp1

    # 拒绝第一条、采纳第二条（走公开结算入口，契约：kind="inbox" + items[].source_ref）
    with TestingSessionLocal() as db:
        data_ingest.on_proposal_settled(
            db,
            "inbox",
            {"items": [{"source_ref": {"source_key": "local_folder", "fingerprint": fp0}}]},
            "rejected",
        )
        data_ingest.on_proposal_settled(
            db,
            "inbox",
            {"items": [{"source_ref": {"source_key": "local_folder", "fingerprint": fp1}}]},
            "accepted",
        )
        r0 = db.execute(
            select(IngestionItem).where(IngestionItem.fingerprint == fp0)
        ).scalar_one()
        r1 = db.execute(
            select(IngestionItem).where(IngestionItem.fingerprint == fp1)
        ).scalar_one()
        assert r0.rejected_at is not None
        assert r1.rejected_at is None

    # 第二轮采集同一批文件：两条指纹都应被台账隔离，零新草案产出
    run2 = client.post("/api/ingest/run?wait=true")
    assert run2.status_code in (200, 202)
    result2 = run2.json()
    assert result2.get("drafts", 0) == 0
    assert result2.get("inbox", 0) == 0


# —— Happy Path 3：通讯渠道配置持久化、连通性测试与密钥脱敏 ——


def test_chat_channel_feishu_upsert_test_and_secret_redaction(client, monkeypatch):
    """PUT 保存飞书凭据 → POST /test 验证结构化连通结果 → GET 不回显明文密钥。"""
    secret_value = "SUPER_SECRET_FEISHU_KEY_987654"
    from services.channel_adapters import feishu as feishu_adapter

    monkeypatch.setattr(
        feishu_adapter,
        "_post_json",
        lambda url, payload: _FakeResp(200, {"code": 0, "tenant_access_token": "t-ok"}),
    )

    # 1. 保存配置（保存即探测）
    saved = client.put(
        "/api/chat-channels/feishu",
        json={"app_id": "cli_feishu_01", "app_secret": secret_value},
    )
    assert saved.status_code == 200
    body = saved.json()
    assert body["provider"] == "feishu"
    assert body["configured"] is True
    assert body["app_id"] == "cli_feishu_01"
    assert body["conn_ok"] is True
    assert body["conn_error"] is None
    assert body["conn_at"] is not None
    assert secret_value not in saved.text
    assert "app_secret" not in body

    # 2. 重测已存凭据
    tested = client.post("/api/chat-channels/feishu/test")
    assert tested.status_code == 200
    t_body = tested.json()
    assert t_body["configured"] is True
    assert t_body["conn_ok"] is True
    assert secret_value not in tested.text

    # 3. 列表查询脱敏：绝不回显 app_secret 明文
    listed = client.get("/api/chat-channels")
    assert listed.status_code == 200
    assert secret_value not in listed.text
    feishu = next(item for item in listed.json() if item["provider"] == "feishu")
    assert feishu["configured"] is True
    assert "app_secret" not in feishu

    # 4. 推送开关与监听启停正交
    push_res = client.put("/api/chat-channels/feishu/push", json={"push_enabled": True})
    assert push_res.status_code == 200
    assert push_res.json()["push_enabled"] is True

    # 5. 删除接入后，后续 test/enabled/delete 均返回 404
    deleted = client.delete("/api/chat-channels/feishu")
    assert deleted.status_code == 204
    assert client.post("/api/chat-channels/feishu/test").status_code == 404
    assert client.put("/api/chat-channels/feishu/enabled", json={"enabled": False}).status_code == 404
    assert client.delete("/api/chat-channels/feishu").status_code == 404


def test_wechat_bot_token_redacted_in_channel_list(client, monkeypatch):
    """微信 app_id 列存 bot_token，GET /api/chat-channels 必须将其脱敏置空。"""
    token = "wechat_bot_secret_token_xyz"
    from services.channel_adapters import wechat as wechat_adapter

    monkeypatch.setattr(
        wechat_adapter,
        "_ilink_get",
        lambda base, path, timeout=10.0: {
            "qrcode": "ticket-1",
            "qrcode_img_content": "https://qr.example/1",
        }
        if "get_bot_qrcode" in path
        else {
            "status": "confirmed",
            "bot_token": token,
            "baseurl": "https://ilinkai.weixin.qq.com",
        },
    )
    start = client.post("/api/chat-channels/wechat/login")
    assert start.status_code == 200
    ticket = start.json()["ticket"]

    poll = client.get("/api/chat-channels/wechat/login/status", params={"ticket": ticket})
    assert poll.status_code == 200
    assert poll.json()["status"] == "confirmed"

    listed = client.get("/api/chat-channels")
    assert listed.status_code == 200
    assert token not in listed.text
    wechat = next(item for item in listed.json() if item["provider"] == "wechat")
    assert wechat["configured"] is True
    assert wechat["app_id"] is None


# —— Edge 1：本地文件夹路径越界、不支持格式与 MCP CRUD ——


def test_local_folder_validation_and_mcp_crud(client, tmp_path):
    """本地文件夹配置校验（相对路径/不存在/启用无路径/超 10 目录）与 MCP 服务 CRUD。"""
    # 相对路径 → 422
    assert client.put("/api/mcp/local-folder", json={"paths": ["relative/dir"], "enabled": False}).status_code == 422
    # 不存在目录 → 422
    missing = tmp_path / "does_not_exist"
    assert client.put("/api/mcp/local-folder", json={"paths": [str(missing)], "enabled": False}).status_code == 422
    # 启用但路径为空 → 422
    assert client.put("/api/mcp/local-folder", json={"paths": [], "enabled": True}).status_code == 422
    # 超过 10 个目录 → 422
    dirs = []
    for i in range(11):
        d = tmp_path / f"dir_{i}"
        d.mkdir()
        dirs.append(str(d))
    assert client.put("/api/mcp/local-folder", json={"paths": dirs, "enabled": False}).status_code == 422

    # 合法单目录保存与测试
    valid_dir = tmp_path / "notes"
    valid_dir.mkdir()
    (valid_dir / "a.md").write_text("# hello", encoding="utf-8")
    saved = client.put("/api/mcp/local-folder", json={"paths": [str(valid_dir)], "enabled": True})
    assert saved.status_code == 200
    assert saved.json()["enabled"] is True

    tested = client.post("/api/mcp/local-folder/test")
    assert tested.status_code == 200
    assert tested.json()["ok"] is True
    assert tested.json()["files_count"] == 1

    # MCP 服务 CRUD + 重名 409 + 不存在 404
    created = client.post(
        "/api/mcp",
        json={"name": "DemoMCP", "transport": "streamable_http", "url": "http://127.0.0.1:9999/mcp"},
    )
    assert created.status_code == 201
    sid = created.json()["id"]

    dup = client.post(
        "/api/mcp",
        json={"name": "DemoMCP", "transport": "streamable_http", "url": "http://127.0.0.1:9999/mcp"},
    )
    assert dup.status_code == 409

    patched = client.patch(f"/api/mcp/{sid}", json={"enabled": False})
    assert patched.status_code == 200
    assert patched.json()["enabled"] is False

    deleted = client.delete(f"/api/mcp/{sid}")
    assert deleted.status_code == 204
    assert client.delete(f"/api/mcp/{sid}").status_code == 404


def test_local_folder_traversal_blocked(tmp_path):
    """read_file_as_markdown 必须拦截 ../ 穿越与根外绝对路径。"""
    root = tmp_path / "allowed"
    root.mkdir()
    outside = tmp_path / "secret.txt"
    outside.write_text("TOP SECRET", encoding="utf-8")

    # ../ 路径穿越
    with pytest.raises(ValueError, match="路径越界"):
        local_folder.read_file_as_markdown([root], str(root / ".." / "secret.txt"))

    # 根外绝对路径
    with pytest.raises(ValueError, match="路径越界"):
        local_folder.read_file_as_markdown([root], str(outside))


def test_local_folder_symlink_escape_blocked(tmp_path):
    """read_file_as_markdown 必须拦截指向根目录之外的符号链接逃逸。"""
    root = tmp_path / "allowed"
    root.mkdir()
    outside = tmp_path / "secret.txt"
    outside.write_text("TOP SECRET", encoding="utf-8")

    link = root / "escape.txt"
    try:
        os.symlink(outside, link)
    except OSError:
        pytest.skip("当前系统环境不允许创建符号链接")
    with pytest.raises(ValueError, match="路径越界"):
        local_folder.read_file_as_markdown([root], str(link))


def test_doc_converter_unsupported_and_corrupted_office_files(tmp_path):
    """不支持的扩展名、伪装文本二进制、损坏的 docx/pdf/xlsx 必须安全拒绝不崩溃。"""
    root = tmp_path / "docs"
    root.mkdir()

    # 不支持的后缀
    bin_file = root / "payload.bin"
    bin_file.write_bytes(b"\x01\x02\x03\x04")
    with pytest.raises(doc_converter.UnsupportedFormatError):
        doc_converter.convert_file_to_markdown(bin_file)
    with pytest.raises(ValueError, match="暂不支持该文件格式"):
        local_folder.read_file_as_markdown([root], str(bin_file))

    # 伪装成 .txt 的二进制内容（含 NUL 字节）
    fake_txt = root / "fake.txt"
    fake_txt.write_bytes(b"hello\x00world")
    with pytest.raises(doc_converter.UnsupportedFormatError):
        doc_converter.convert_file_to_markdown(fake_txt)

    # 损坏的 .docx / .pdf / .xlsx：通过 read_file_as_markdown 应被翻译为中文 ValueError
    for name in ("broken.docx", "broken.pdf", "broken.xlsx"):
        f = root / name
        f.write_bytes(b"not-a-valid-office-or-pdf-file")
        with pytest.raises(ValueError, match="文件解析失败"):
            local_folder.read_file_as_markdown([root], str(f))


# —— Edge 2：CLI 自定义只读命令注入防护与安全执行器 ——


def test_cli_custom_blocks_write_verbs_and_invalid_placeholders(client):
    """自定义只读命令拦截写操作特征词、{arg_*} 占位与空 argv。"""
    # 空 argv
    assert client.post(
        "/api/cli/tools/custom",
        json={"name": "空命令", "bin_path": sys.executable, "argv": []},
    ).status_code == 422

    # {arg_*} 占位禁止
    assert client.post(
        "/api/cli/tools/custom",
        json={"name": "带占位", "bin_path": sys.executable, "argv": ["--q", "{arg_query}"]},
    ).status_code == 422

    # 写操作特征词（保存闸与表单直测闸同源 422）
    for bad_argv in (
        ["calendar", "create", "--title", "x"],
        ["tasks", "delete", "--id", "1"],
        ["mail", "send", "--to", "a@b.com"],
        ["files", "upload", "a.txt"],
    ):
        r_save = client.post(
            "/api/cli/tools/custom",
            json={"name": "危险写命令", "bin_path": "my-cli", "argv": bad_argv},
        )
        assert r_save.status_code == 422, f"期望拦截 {bad_argv}，实际 {r_save.status_code}"
        r_test = client.post(
            "/api/cli/tools/custom/test",
            json={"name": "危险写命令", "bin_path": "my-cli", "argv": bad_argv},
        )
        assert r_test.status_code == 422, f"期望直测拦截 {bad_argv}，实际 {r_test.status_code}"


def test_cli_custom_blocks_shell_injection_tokens(client):
    """提交含 shell 管道/重定向/串联符的参数至自定义只读命令应被拒绝（422）。"""
    for bad_argv in (
        ["; rm -rf /"],
        ["list", "&&", "whoami"],
        ["list", "|", "cat"],
        ["list", ">", "out.txt"],
    ):
        resp = client.post(
            "/api/cli/tools/custom",
            json={"name": "注入测试", "bin_path": "echo", "argv": bad_argv},
        )
        assert resp.status_code == 422, f"未拦截危险参数 {bad_argv}: {resp.status_code}"
        resp_test = client.post(
            "/api/cli/tools/custom/test",
            json={"name": "注入测试", "bin_path": "echo", "argv": bad_argv},
        )
        assert resp_test.status_code == 422, f"直测未拦截危险参数 {bad_argv}: {resp_test.status_code}"


def test_cli_custom_blocks_shell_interpreter_bin(client):
    """自定义只读命令拒绝直接调用 shell 解释器（cmd/powershell/pwsh/bash/sh）。"""
    for bad_bin in ("cmd.exe", "powershell.exe", "pwsh", "/bin/bash", "sh"):
        resp = client.post(
            "/api/cli/tools/custom",
            json={"name": "解释器测试", "bin_path": bad_bin, "argv": ["-c", "echo ok"]},
        )
        assert resp.status_code == 422, f"未拦截 shell 解释器 {bad_bin}: {resp.status_code}"


def test_cli_run_timeout_truncation_and_stderr_cap():
    """run_cli 超时树杀、>2MB stdout 截断、stderr ≤200 字符摘要，以及 render_argv 防半渲染。"""
    spec = cli_tools.CliAdapter(
        adapter_id="test",
        name="Test",
        description="",
        launchers=((sys.executable, ()),),
    )

    # 1. render_argv 拒绝未知占位
    assert cli_tools.render_argv(["--from", "{unknown}"]) is None

    # 2. 超时终止
    t0 = time.monotonic()
    ok, _out, err = cli_tools.run_cli(
        spec, [sys.executable, "-c", "import time; time.sleep(10)"], timeout_s=0.4
    )
    elapsed = time.monotonic() - t0
    assert ok is False
    assert "超时" in err
    assert elapsed < 4.0

    # 3. stdout > 2MB 截断
    ok2, out2, err2 = cli_tools.run_cli(
        spec,
        [sys.executable, "-c", "import sys; sys.stdout.write('A' * (2 * 1024 * 1024 + 512))"],
        timeout_s=5.0,
    )
    assert ok2 is True
    assert err2 == ""
    assert "已截断" in out2
    assert len(out2) < 2 * 1024 * 1024 + 200

    # 4. 非零退出码 stderr 截断至 ≤200 字符
    ok3, _out3, err3 = cli_tools.run_cli(
        spec,
        [sys.executable, "-c", "import sys; sys.stderr.write('E' * 500); sys.exit(2)"],
        timeout_s=5.0,
    )
    assert ok3 is False
    assert len(err3) <= 200


# —— Edge 3：畸形 .ics 与超大载荷 ——


def test_ics_malformed_empty_encoding_missing_dtstart_and_oversized(client, tmp_path, monkeypatch):
    """畸形/空/非法编码/超大/缺路径/非 .ics 均返回 422 且不落脏数据；缺 DTSTART 安全跳过。"""
    # 1. 相对路径 / 后缀错误 / 不存在
    assert client.post("/api/ingest/ics", json={"path": "relative.ics"}).status_code == 422
    txt = tmp_path / "not_ics.txt"
    txt.write_text("hello", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(txt)}).status_code == 422
    assert client.post("/api/ingest/ics", json={"path": str(tmp_path / "missing.ics")}).status_code == 422

    # 2. 空文件
    empty = tmp_path / "empty.ics"
    empty.write_text("", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(empty)}).status_code == 422

    # 3. 非 UTF-8 / 非 GB18030 乱码字节
    bad_enc = tmp_path / "bad_enc.ics"
    bad_enc.write_bytes(b"\xff\xfe\x81\x00\x80\xff\xfe")
    assert client.post("/api/ingest/ics", json={"path": str(bad_enc)}).status_code == 422

    # 4. 非法 iCalendar 语法
    bad_syntax = tmp_path / "bad_syntax.ics"
    bad_syntax.write_text("NOT A VCALENDAR FILE", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(bad_syntax)}).status_code == 422

    # 5. 空 VCALENDAR（零 VEVENT / VTODO）
    zero = tmp_path / "zero.ics"
    zero.write_text("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(zero)}).status_code == 422

    # 6. 超过文件大小上限
    monkeypatch.setattr(ics_import, "_MAX_FILE_BYTES", 32)
    big = tmp_path / "big.ics"
    big.write_text("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + "X-PAD:1234567890\r\n" * 5 + "END:VCALENDAR", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(big)}).status_code == 422
    monkeypatch.setattr(ics_import, "_MAX_FILE_BYTES", 20 * 1024 * 1024)

    # 7. 缺少 DTSTART 的 VEVENT：单独导入时零脏记录（尽力而为返回 skipped_invalid=1）
    no_dtstart = tmp_path / "no_dtstart.ics"
    no_dtstart.write_text(
        "\n".join(
            [
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Clara Test//EN",
                "BEGIN:VEVENT",
                "UID:bad-no-dtstart@clara.test",
                "SUMMARY:没有开始时间的坏事件",
                "END:VEVENT",
                "END:VCALENDAR",
            ]
        ),
        encoding="utf-8",
        newline="\r\n",
    )
    resp = client.post("/api/ingest/ics", json={"path": str(no_dtstart)})
    assert resp.status_code == 200
    assert resp.json()["created_events"] == 0
    assert resp.json()["skipped_invalid"] == 1
    assert client.get("/api/tasks").json() == []


# —— Edge 4：渠道 Worker 重复启停与 Epoch 守卫 ——


def test_chat_channel_rapid_toggle_and_epoch_guard(client, monkeypatch):
    """快速启停切换时 epoch 递增，旧代回调被丢弃，不泄漏常驻后台线程。"""
    from services.channel_adapters import feishu as feishu_adapter

    monkeypatch.setattr(
        feishu_adapter,
        "_post_json",
        lambda url, payload: _FakeResp(200, {"code": 0, "tenant_access_token": "t-ok"}),
    )

    started_epochs: list[int] = []
    started_event = threading.Event()

    def _fake_worker(app_id, app_secret, epoch, on_event, *, is_stale, on_conn_error) -> None:
        started_epochs.append(epoch)
        started_event.set()
        # 立即退出，不留残活线程

    monkeypatch.setattr(chat_channels._coordinator.adapter("feishu"), "start_worker", _fake_worker)

    # 保存凭据
    res = client.put("/api/chat-channels/feishu", json={"app_id": "cli_e", "app_secret": "sec_e"})
    assert res.status_code == 200

    # 激活一个运行中事件循环以便 notify_config_changed 真正触发 worker 重启与 epoch 守卫
    loop = asyncio.new_event_loop()
    loop_thread = threading.Thread(target=loop.run_forever, daemon=True)
    loop_thread.start()
    try:
        coord = chat_channels._coordinator
        coord._main_loop = loop
        base_epoch = coord.epoch

        # 快速连续切换：开 → 关 → 开
        for flag in (True, False, True):
            r = client.put("/api/chat-channels/feishu/enabled", json={"enabled": flag})
            assert r.status_code == 200
            assert r.json()["enabled"] is flag

        assert started_event.wait(timeout=2.0)
        assert coord.epoch >= base_epoch + 3
        latest_epoch = coord.epoch

        # 旧 epoch 投递必须被守卫静默丢弃（不调用 run_coroutine_threadsafe）
        dispatched: list[str] = []
        monkeypatch.setattr(
            asyncio,
            "run_coroutine_threadsafe",
            lambda coro, lp: (dispatched.append("called"), coro.close())[0],
        )
        coord.deliver("feishu", "stale message", lambda _t: None, epoch=base_epoch)
        assert dispatched == []

        # 当前 epoch 投递应正常进入调度
        coord.deliver("feishu", "fresh message", lambda _t: None, epoch=latest_epoch)
        assert dispatched == ["called"]
    finally:
        chat_channels.shutdown()
        loop.call_soon_threadsafe(loop.stop)
        loop_thread.join(timeout=2.0)
        loop.close()


# —— 补充 Seam：/api/integrations 未配置 Key 契约 ——


def test_integrations_unconfigured_key_contracts(client):
    """未配置 Composio Key 时：GET /key 正常返回未配置态，GET /connections 归空，主动动作返回 409。"""
    key_res = client.get("/api/integrations/key")
    assert key_res.status_code == 200
    assert key_res.json()["api_key_set"] is False

    conns = client.get("/api/integrations/connections")
    assert conns.status_code == 200
    assert conns.json() == []

    apps = client.get("/api/integrations/apps", params={"search": "gmail"})
    assert apps.status_code == 409

    connect = client.post("/api/integrations/connect", json={"toolkit_slug": "gmail"})
    assert connect.status_code == 409
