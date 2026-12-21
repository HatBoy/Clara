"""模块 05：外部数据接入与通讯渠道 自动化测试（对照 .scratch/test-plan.md）。

覆盖边界（Seam）：
- HTTP API：
  - POST /api/ingest/run, POST /api/ingest/ics, GET /api/ingest/sources, PUT /api/ingest/sources/{key}
  - GET/POST/PATCH/DELETE /api/mcp, GET/PUT/POST /api/mcp/local-folder
  - GET/POST/PUT/DELETE /api/cli/tools/...
  - GET/PUT/DELETE /api/chat-channels/{provider}, POST /api/chat-channels/{provider}/test,
    PUT /api/chat-channels/{provider}/enabled
  - GET/POST /api/integrations/...
- Service 公开入口：
  - services.ics_import.import_ics_file
  - services.local_folder.read_file_as_markdown / list_files_in
  - services.doc_converter.convert_file_to_markdown / UnsupportedFormatError
  - services.cli_tools.run_cli / static_tokens_denied
  - services.data_ingest.on_proposal_settled
"""

import asyncio
import json
import sys
import threading
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from conftest import TestingSessionLocal
from models import IngestionItem, Task
from services import (
    chat_channels,
    cli_tools,
    data_ingest,
    doc_converter,
    ics_import,
    llm as llm_svc,
    local_folder,
    workflows,
)
from services.settings import get_settings


def _write_ics(path: Path, body: str, encoding: str = "utf-8") -> Path:
    text = (
        "BEGIN:VCALENDAR\r\n"
        "VERSION:2.0\r\n"
        "PRODID:-//Clara Test//Module05//CN\r\n"
        "X-WR-CALNAME:模块05测试日历\r\n"
        f"{body}"
        "END:VCALENDAR\r\n"
    )
    # 必须 write_bytes：Windows write_text 会将 \n 二次转换成 \r\n 产生 \r\r\n
    path.write_bytes(text.encode(encoding))
    return path


def _fake_http_response(status_code: int, payload: dict):
    return SimpleNamespace(status_code=status_code, json=lambda: payload)


# —— Happy Path 1：.ics 日历文件导入（TZID / 全天 / 重复规则 / VTODO）与去重 ——


def test_ics_import_vevent_tzid_allday_rrule_vtodo_and_dedup(client, tmp_path, monkeypatch):
    broadcasts = []
    monkeypatch.setattr(workflows, "broadcast", lambda ev: broadcasts.append(ev))

    ics_file = _write_ics(
        tmp_path / "calendar.ics",
        "BEGIN:VEVENT\r\n"
        "UID:evt-tzid-1\r\n"
        "SUMMARY:跨时区例会\r\n"
        "DTSTART;TZID=Asia/Shanghai:20261221T100000\r\n"
        "DTEND;TZID=Asia/Shanghai:20261221T110000\r\n"
        "DESCRIPTION:讨论排期\r\n"
        "LOCATION:3号会议室\r\n"
        "END:VEVENT\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:evt-allday-1\r\n"
        "SUMMARY:单日全天活动\r\n"
        "DTSTART;VALUE=DATE:20261222\r\n"
        "DTEND;VALUE=DATE:20261223\r\n"
        "END:VEVENT\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:evt-allday-multi\r\n"
        "SUMMARY:多日团建\r\n"
        "DTSTART;VALUE=DATE:20261224\r\n"
        "DTEND;VALUE=DATE:20261226\r\n"
        "END:VEVENT\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:evt-rrule-1\r\n"
        "SUMMARY:周会同步\r\n"
        "DTSTART:20261221T090000\r\n"
        "DTEND:20261221T093000\r\n"
        "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4\r\n"
        "END:VEVENT\r\n"
        "BEGIN:VTODO\r\n"
        "UID:todo-1\r\n"
        "SUMMARY:提交周报\r\n"
        "PRIORITY:1\r\n"
        "DURATION:PT45M\r\n"
        "END:VTODO\r\n",
    )

    resp = client.post("/api/ingest/ics", json={"path": str(ics_file)})
    assert resp.status_code == 200
    data = resp.json()
    assert data["ok"] is True
    assert data["parsed_events"] == 4
    assert data["parsed_todos"] == 1
    assert data["created_events"] == 4
    assert data["created_todos"] == 1
    assert data["skipped_duplicates"] == 0
    assert data["skipped_invalid"] == 0
    assert any(ev.get("type") == "tasks_changed" and ev.get("source") == "ics" for ev in broadcasts)

    with TestingSessionLocal() as db:
        tasks = list(db.scalars(select(Task).where(Task.is_deleted.is_(False))))
        by_title = {t.title: t for t in tasks}
        assert by_title["单日全天活动"].all_day is True
        assert by_title["单日全天活动"].end_time is None
        assert by_title["多日团建"].all_day is True
        assert by_title["多日团建"].end_time == datetime(2026, 12, 26, 0, 0)
        assert by_title["周会同步"].recurrence_rule is not None
        assert "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=" in by_title["周会同步"].recurrence_rule
        assert by_title["提交周报"].start_time is None
        assert by_title["提交周报"].priority == 1
        assert by_title["提交周报"].duration_mins == 45
        assert "讨论排期" in (by_title["跨时区例会"].notes or "")
        assert "3号会议室" in (by_title["跨时区例会"].notes or "")

    # 重复导入同一文件 → 全部按指纹去重，不产生双份记录
    second = client.post("/api/ingest/ics", json={"path": str(ics_file)})
    assert second.status_code == 200
    sdata = second.json()
    assert sdata["created_events"] == 0
    assert sdata["created_todos"] == 0
    assert sdata["skipped_duplicates"] == 5

    with TestingSessionLocal() as db:
        assert len(list(db.scalars(select(Task).where(Task.is_deleted.is_(False))))) == 5


# —— Happy Path 2：数据采集台账与条目级拒绝隔离 ——


def test_ingest_run_ledger_reject_isolation_and_second_round(client, tmp_path, monkeypatch):
    # 开启采集与 AI 开关（使用单点替身替代真实 LLM）
    with TestingSessionLocal() as db:
        s = get_settings(db)
        s.ingest_enabled = True
        db.commit()
    monkeypatch.setattr(llm_svc, "check_ai", lambda db, settings=None: None)
    monkeypatch.setattr("routers.ingest.check_ai", lambda db, settings=None: None)

    # 通过公开 API 配置一个真实本地文件夹作为采集源
    notes_dir = tmp_path / "notes"
    notes_dir.mkdir()
    (notes_dir / "alpha.md").write_text("- [ ] 完成需求评审方案\n", encoding="utf-8")
    (notes_dir / "beta.md").write_text("- [ ] 联系供应商确认报价\n", encoding="utf-8")
    save_resp = client.put("/api/mcp/local-folder", json={"paths": [str(notes_dir)], "enabled": True})
    assert save_resp.status_code == 200

    # 验证采集台账写入 → 通过公开结算钩子拒绝其中 1 条置 rejected_at → 二轮同指纹静默
    with TestingSessionLocal() as db:
        raw_items = [
            {
                "title": "alpha.md",
                "snippet": "完成需求评审方案",
                "fingerprint": "fp-alpha-001",
                "domain": "todo",
            },
            {
                "title": "beta.md",
                "snippet": "联系供应商确认报价",
                "fingerprint": "fp-beta-002",
                "domain": "todo",
            },
        ]
        # 第一次通过采集过滤器入台账
        first_kept, first_deduped = data_ingest._filter_and_keepalive(db, "local_folder", raw_items)
        assert len(first_kept) == 2
        assert first_deduped == 0

        alpha_row = db.scalar(
            select(IngestionItem).where(IngestionItem.fingerprint == "fp-alpha-001")
        )
        beta_row = db.scalar(
            select(IngestionItem).where(IngestionItem.fingerprint == "fp-beta-002")
        )
        assert alpha_row is not None and beta_row is not None
        assert alpha_row.rejected_at is None
        assert beta_row.rejected_at is None

        # 模拟建卡后通过公开结算钩子拒绝 alpha 条目
        data_ingest.mark_items_proposed(db, [("local_folder", "fp-alpha-001")])
        data_ingest.on_proposal_settled(
            db,
            "inbox",
            {
                "items": [
                    {
                        "title": "alpha.md",
                        "source_ref": {"source_key": "local_folder", "fingerprint": "fp-alpha-001"},
                    }
                ]
            },
            "rejected",
        )
        db.refresh(alpha_row)
        db.refresh(beta_row)
        assert alpha_row.rejected_at is not None
        assert beta_row.rejected_at is None

        # 第二轮采集同一批指纹：被拒绝的 fp-alpha-001 必须被静默过滤，不再重复产出
        second_kept, second_deduped = data_ingest._filter_and_keepalive(db, "local_folder", raw_items)
        second_fps = {item["fingerprint"] for item in second_kept}
        assert "fp-alpha-001" not in second_fps
        assert second_deduped == 1


# —— Happy Path 3：通讯渠道配置持久化、连通性测试与凭证脱敏 ——


def test_chat_channel_upsert_test_and_secret_masking(client, monkeypatch):
    secret = "super-secret-feishu-value-999"
    from services.channel_adapters import feishu as feishu_adapter

    monkeypatch.setattr(
        feishu_adapter,
        "_post_json",
        lambda url, payload: _fake_http_response(200, {"code": 0, "tenant_access_token": "tok"}),
    )

    up = client.put(
        "/api/chat-channels/feishu",
        json={"app_id": "cli_test_001", "app_secret": secret},
    )
    assert up.status_code == 200
    body = up.json()
    assert body["provider"] == "feishu"
    assert body["configured"] is True
    assert body["app_id"] == "cli_test_001"
    assert body["conn_ok"] is True
    assert "app_secret" not in body
    assert secret not in json.dumps(body, ensure_ascii=False)

    # GET 列表同样不回显明文 secret
    listed = client.get("/api/chat-channels")
    assert listed.status_code == 200
    feishu = next(c for c in listed.json() if c["provider"] == "feishu")
    assert feishu["configured"] is True
    assert feishu["conn_ok"] is True
    assert "app_secret" not in feishu
    assert secret not in json.dumps(feishu, ensure_ascii=False)

    # 重测：远端失败返回结构化中文错误，不泄露 secret
    monkeypatch.setattr(
        feishu_adapter,
        "_post_json",
        lambda url, payload: _fake_http_response(200, {"code": 10003, "msg": "invalid param"}),
    )
    tested = client.post("/api/chat-channels/feishu/test")
    assert tested.status_code == 200
    tbody = tested.json()
    assert tbody["conn_ok"] is False
    assert tbody["conn_error"] is not None
    assert "飞书凭据校验失败" in tbody["conn_error"]
    assert tbody["conn_at"] is not None
    assert secret not in json.dumps(tbody, ensure_ascii=False)

    # 删除后恢复未配置
    deleted = client.delete("/api/chat-channels/feishu")
    assert deleted.status_code == 204
    after = next(c for c in client.get("/api/chat-channels").json() if c["provider"] == "feishu")
    assert after["configured"] is False
    assert client.post("/api/chat-channels/feishu/test").status_code == 404


# —— Happy Path 4：MCP / Integrations / Ingest Sources 公开 CRUD 边界 ——


def test_mcp_integrations_and_sources_public_crud(client, tmp_path):
    # MCP 服务 CRUD + 重名 409 + 不存在 404
    created = client.post(
        "/api/mcp",
        json={"name": "test-mcp-srv", "transport": "stdio", "command": "echo", "args": ["ok"]},
    )
    assert created.status_code == 201
    sid = created.json()["id"]

    dup = client.post(
        "/api/mcp",
        json={"name": "test-mcp-srv", "transport": "stdio", "command": "echo", "args": ["ok"]},
    )
    assert dup.status_code == 409

    patched = client.patch(f"/api/mcp/{sid}", json={"enabled": False})
    assert patched.status_code == 200
    assert patched.json()["enabled"] is False

    assert client.delete(f"/api/mcp/{sid}").status_code == 204
    assert client.delete(f"/api/mcp/{sid}").status_code == 404

    # Integrations 未配 Key：GET /connections 返回 []；POST /connect 返回 409
    conns = client.get("/api/integrations/connections")
    assert conns.status_code == 200
    assert conns.json() == []
    conn_attempt = client.post("/api/integrations/connect", json={"toolkit_slug": "gmail"})
    assert conn_attempt.status_code == 409

    # Ingest sources：先配置本地文件夹生成源，再测试 PUT 更新与 404
    d = tmp_path / "src_dir"
    d.mkdir()
    assert client.put("/api/mcp/local-folder", json={"paths": [str(d)], "enabled": True}).status_code == 200
    sources = client.get("/api/ingest/sources").json()
    assert any(s["key"] == "local_folder" for s in sources)
    upd = client.put("/api/ingest/sources/local_folder", json={"enabled": False})
    assert upd.status_code == 200
    assert upd.json()["enabled"] is False
    assert client.put("/api/ingest/sources/nonexistent-source", json={"enabled": True}).status_code == 404


# —— Edge 1：本地文件夹路径越界、符号链接逃逸与损坏文档格式 ——


def test_local_folder_path_traversal_and_validation(client, tmp_path):
    allowed = tmp_path / "allowed"
    outside = tmp_path / "outside"
    allowed.mkdir()
    outside.mkdir()
    secret = outside / "secret.txt"
    secret.write_text("top-secret", encoding="utf-8")

    # 相对路径 / 启用无路径 / 不存在目录 → 422
    assert client.put("/api/mcp/local-folder", json={"paths": ["relative/dir"], "enabled": False}).status_code == 422
    assert client.put("/api/mcp/local-folder", json={"paths": [], "enabled": True}).status_code == 422
    assert (
        client.put("/api/mcp/local-folder", json={"paths": [str(tmp_path / "no-such-dir")], "enabled": False}).status_code
        == 422
    )

    # ../ 越界与直接传入外部绝对路径 → ValueError
    traversal = str(allowed / ".." / "outside" / "secret.txt")
    with pytest.raises(ValueError, match="越界"):
        local_folder.read_file_as_markdown([allowed], traversal)
    with pytest.raises(ValueError, match="越界"):
        local_folder.read_file_as_markdown([allowed], str(secret))
    with pytest.raises(ValueError, match="不存在"):
        local_folder.read_file_as_markdown([allowed], str(allowed / "missing.txt"))


def test_local_folder_symlink_escape(tmp_path):
    allowed = tmp_path / "allowed"
    outside = tmp_path / "outside"
    allowed.mkdir()
    outside.mkdir()
    secret = outside / "secret.txt"
    secret.write_text("top-secret", encoding="utf-8")

    # 符号链接逃逸（Windows 无特权可能无法建 symlink，捕获 OSError 跳过）
    link = allowed / "escape_link.txt"
    try:
        link.symlink_to(secret)
    except OSError:
        pytest.skip("当前环境无创建符号链接权限，跳过 symlink 逃逸检查")
    with pytest.raises(ValueError, match="越界"):
        local_folder.read_file_as_markdown([allowed], str(link))


def test_doc_converter_corrupted_office_and_unsupported_formats(tmp_path):
    # 损坏的 docx / pdf / xlsx 不崩溃进程，经 local_folder 包装返回脱敏中文 ValueError
    for name in ("bad.docx", "bad.pdf", "bad.xlsx"):
        f = tmp_path / name
        f.write_bytes(b"not-a-valid-office-or-pdf-payload")
        with pytest.raises(ValueError, match="文件解析失败"):
            local_folder.read_file_as_markdown([tmp_path], str(f))

    # 不支持的后缀与无后缀
    for name in ("app.exe", "data.bin", "Makefile"):
        f = tmp_path / name
        f.write_bytes(b"hello")
        with pytest.raises(doc_converter.UnsupportedFormatError):
            doc_converter.convert_file_to_markdown(f)

    # 伪装成 .txt 的二进制内容（含 \x00）
    fake_txt = tmp_path / "binary.txt"
    fake_txt.write_bytes(b"abc\x00def")
    with pytest.raises(doc_converter.UnsupportedFormatError):
        doc_converter.convert_file_to_markdown(fake_txt)


# —— Edge 2：CLI 自定义只读命令注入防护、超时与输出截断 ——


@pytest.mark.parametrize(
    "bad_argv",
    [
        [],
        ["items", "{arg_query}"],
        ["delete", "--all"],
        ["tasks", "create", "--title", "x"],
        ["mail", "send"],
    ],
)
def test_cli_custom_command_denylist_and_placeholder_guard(client, bad_argv):
    r_create = client.post(
        "/api/cli/tools/custom",
        json={"name": "危险测试", "bin_path": "echo", "argv": bad_argv},
    )
    assert r_create.status_code == 422

    r_test = client.post(
        "/api/cli/tools/custom/test",
        json={"name": "危险测试", "bin_path": "echo", "argv": bad_argv},
    )
    assert r_test.status_code == 422


@pytest.mark.parametrize(
    "shell_meta_argv",
    [
        ["list", "; rm -rf /"],
        ["list", "&& whoami"],
        ["list", "| cat /etc/passwd"],
    ],
)
def test_cli_custom_command_shell_metachar_guard(client, shell_meta_argv):
    """验证自定义只读命令提交含管道/命令分隔符时被保存闸与测试闸拒绝（422）。"""
    r_create = client.post(
        "/api/cli/tools/custom",
        json={"name": "Shell注入测试", "bin_path": "echo", "argv": shell_meta_argv},
    )
    assert r_create.status_code == 422

    r_test = client.post(
        "/api/cli/tools/custom/test",
        json={"name": "Shell注入测试", "bin_path": "echo", "argv": shell_meta_argv},
    )
    assert r_test.status_code == 422


def test_cli_runner_timeout_and_output_truncation():
    spec = cli_tools.CliAdapter(
        adapter_id="custom:test-runner",
        name="runner-test",
        description="",
        launchers=((sys.executable, ()),),
    )
    # 超时终止
    ok, out, err = cli_tools.run_cli(
        spec, [sys.executable, "-c", "import time; time.sleep(5)"], timeout_s=0.3
    )
    assert ok is False
    assert "超时" in err

    # 超长输出钳制（2MB）
    ok2, out2, err2 = cli_tools.run_cli(
        spec, [sys.executable, "-c", "import sys; sys.stdout.write('A' * 2_200_000)"], timeout_s=10.0
    )
    assert ok2 is True
    assert err2 == ""
    assert "截断" in out2
    assert len(out2) < 2_200_000


# —— Edge 3：畸形 .ics 与超大载荷 ——


def test_ics_import_malformed_and_oversized(client, tmp_path, monkeypatch):
    # 相对路径 / 非 .ics 后缀 / 不存在
    assert client.post("/api/ingest/ics", json={"path": "relative.ics"}).status_code == 422
    txt = tmp_path / "notes.txt"
    txt.write_text("hi", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(txt)}).status_code == 422
    assert client.post("/api/ingest/ics", json={"path": str(tmp_path / "missing.ics")}).status_code == 422

    # 空文件与非法语法
    empty = tmp_path / "empty.ics"
    empty.write_text("", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(empty)}).status_code == 422

    broken = tmp_path / "broken.ics"
    broken.write_text("THIS IS NOT AN ICS FILE", encoding="utf-8")
    assert client.post("/api/ingest/ics", json={"path": str(broken)}).status_code == 422

    # 非 UTF-8 且非 GB18030 可解码字节
    bad_enc = tmp_path / "bad_enc.ics"
    bad_enc.write_bytes(b"\xff\xfe\x80\x81\x82\xff\xff")
    assert client.post("/api/ingest/ics", json={"path": str(bad_enc)}).status_code == 422

    # 缺失 DTSTART 的 VEVENT：单条跳过不落脏记录；与合法事件共存时合法事件正常导入
    missing_dtstart = _write_ics(
        tmp_path / "missing_dtstart.ics",
        "BEGIN:VEVENT\r\n"
        "UID:bad-no-dtstart\r\n"
        "SUMMARY:缺少开始时间\r\n"
        "END:VEVENT\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:good-event\r\n"
        "SUMMARY:正常事件\r\n"
        "DTSTART:20261221T140000\r\n"
        "END:VEVENT\r\n",
    )
    resp = client.post("/api/ingest/ics", json={"path": str(missing_dtstart)})
    assert resp.status_code == 200
    rdata = resp.json()
    assert rdata["parsed_events"] == 2
    assert rdata["created_events"] == 1
    assert rdata["skipped_invalid"] == 1

    # 超大文件（缩小上限常量验证拦截路径，避免落 20MB 临时文件）
    monkeypatch.setattr(ics_import, "_MAX_FILE_BYTES", 128)
    big = _write_ics(
        tmp_path / "big.ics",
        "BEGIN:VEVENT\r\n"
        "UID:big-1\r\n"
        f"SUMMARY:{'长' * 100}\r\n"
        "DTSTART:20261221T140000\r\n"
        "END:VEVENT\r\n",
    )
    assert client.post("/api/ingest/ics", json={"path": str(big)}).status_code == 422


# —— Edge 4：渠道 Worker 重复启停与 epoch 守卫并发 ——


def test_chat_channel_rapid_toggle_epoch_guard_and_thread_cleanup(client, monkeypatch):
    from services.channel_adapters import feishu as feishu_adapter

    monkeypatch.setattr(
        feishu_adapter,
        "_post_json",
        lambda url, payload: _fake_http_response(200, {"code": 0, "tenant_access_token": "tok"}),
    )
    # 注入假主循环与假重启计数，避免真实 SDK 线程启动
    loop = asyncio.new_event_loop()
    restarts: list[int] = []
    handled: list[tuple[str, str]] = []
    coord = chat_channels._coordinator

    def _fake_restart():
        coord._epoch += 1
        restarts.append(coord.epoch)

    monkeypatch.setattr(coord, "_main_loop", loop)
    monkeypatch.setattr(coord, "restart_workers", _fake_restart)

    async def _fake_handle(provider, text, reply, epoch=None, message_id=None):
        handled.append((provider, text))

    monkeypatch.setattr(coord, "handle_incoming", _fake_handle)

    try:
        assert (
            client.put("/api/chat-channels/feishu", json={"app_id": "cli_ep", "app_secret": "sec_ep"}).status_code
            == 200
        )
        threads_before = threading.active_count()

        # 快速连续切换：开 → 关 → 开 → 关 → 开
        for flag in (True, False, True, False, True):
            r = client.put("/api/chat-channels/feishu/enabled", json={"enabled": flag})
            assert r.status_code == 200
            assert r.json()["enabled"] is flag

        assert len(restarts) >= 5
        stale_epoch = restarts[0]
        current_epoch = coord.epoch
        assert stale_epoch < current_epoch

        # 旧 epoch 回调必须被丢弃，不投递至主循环
        coord.deliver("feishu", "过期消息", lambda t: None, stale_epoch, "msg-stale")
        loop.run_until_complete(asyncio.sleep(0.02))
        assert handled == []

        # 当前 epoch 回调正常投递
        coord.deliver("feishu", "最新消息", lambda t: None, current_epoch, "msg-fresh")
        loop.run_until_complete(asyncio.sleep(0.02))
        assert handled == [("feishu", "最新消息")]

        # 线程数不应泄漏增长
        assert threading.active_count() <= threads_before + 1
    finally:
        loop.close()
