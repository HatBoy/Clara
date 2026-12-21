"""聊天通讯渠道测试：目录 / CRUD / 凭据探测 / 快照纳管 / 四平台 adapter /
ChannelCoordinator（含基于内存 FakeChannelAdapter 的零全局 monkeypatch 测试）。"""

import asyncio
import json
import sys
import threading
from types import ModuleType, SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import select

from conftest import TestingSessionLocal
from models import ChatChannel, Message, ModelProvider
from services import chat_channels
from services.channel_adapters import (
    InboundEvent,
    NON_TEXT_HINT,
    dingtalk as dingtalk_adapter,
    drain_stopped_loop,
    feishu as feishu_adapter,
    wechat as wechat_adapter,
    wecom as wecom_adapter,
)
from services.config_backup import dump_config, restore_config


class _FakeResp:
    """HTTP POST 替身返回体。"""

    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self) -> dict:
        return self._payload


def _patch_probe(monkeypatch, status_code: int, payload: dict):
    fake = lambda url, body: _FakeResp(status_code, payload)  # noqa: E731
    monkeypatch.setattr(feishu_adapter, "_post_json", fake)
    monkeypatch.setattr(dingtalk_adapter, "_post_json", fake)


def _coord() -> chat_channels.ChannelCoordinator:
    return chat_channels._coordinator


# —— 目录 ——


def test_catalog_four_providers(client):
    """四渠道目录固定四行；wechat 转正式（扫码形态，placeholder=False）。"""
    res = client.get("/api/chat-channels")
    assert res.status_code == 200
    items = res.json()
    assert [it["provider"] for it in items] == ["feishu", "dingtalk", "wecom", "wechat"]
    assert all(it["placeholder"] is False for it in items)
    assert all(it["configured"] is False for it in items)
    wecom, wechat = items[2], items[3]
    assert wecom["setup_url"].startswith("https://developer.work.weixin.qq.com")
    assert wechat["setup_url"]


# —— 凭据保存（保存即探测） ——


def test_upsert_feishu_probe_ok_persists(client, monkeypatch):
    _patch_probe(monkeypatch, 200, {"code": 0, "tenant_access_token": "t-x"})
    res = client.put("/api/chat-channels/feishu", json={"app_id": "cli_a1", "app_secret": "sk-1"})
    assert res.status_code == 200
    body = res.json()
    assert body["configured"] is True and body["app_id"] == "cli_a1"
    assert body["enabled"] is True
    assert body["conn_ok"] is True and body["conn_error"] is None
    assert body["conn_at"] is not None


def test_upsert_probe_failure_still_saves_with_error(client, monkeypatch):
    _patch_probe(monkeypatch, 400, {"message": "invalid appSecret"})
    res = client.put("/api/chat-channels/dingtalk", json={"app_id": "dk1", "app_secret": "bad"})
    assert res.status_code == 200
    body = res.json()
    assert body["configured"] is True and body["conn_ok"] is False
    assert "钉钉凭据校验失败" in body["conn_error"]
    assert "invalid appSecret" in body["conn_error"]


def test_upsert_network_error_returns_summary(client, monkeypatch):
    def _boom(url, body):
        raise httpx.ConnectError("refused")

    monkeypatch.setattr(feishu_adapter, "_post_json", _boom)
    res = client.put("/api/chat-channels/feishu", json={"app_id": "cli_a1", "app_secret": "sk-1"})
    assert res.status_code == 200
    assert res.json()["conn_ok"] is False
    assert "无法连接" in res.json()["conn_error"]


def test_upsert_rejects_wechat_and_unknown(client):
    res = client.put("/api/chat-channels/wechat", json={"app_id": "x", "app_secret": "y"})
    assert res.status_code == 422 and "扫码" in res.json()["detail"]
    assert client.put("/api/chat-channels/qqmail", json={"app_id": "x", "app_secret": "y"}).status_code == 422


def test_upsert_wecom_probe_ok_persists(client, monkeypatch):
    monkeypatch.setattr(wecom_adapter, "_wecom_probe", lambda bid, sec: (True, None))
    res = client.put("/api/chat-channels/wecom", json={"app_id": "bot-1", "app_secret": "sk-1"})
    assert res.status_code == 200
    body = res.json()
    assert body["configured"] is True and body["app_id"] == "bot-1"
    assert body["enabled"] is True and body["conn_ok"] is True


def test_upsert_wecom_probe_failure_still_saves(client, monkeypatch):
    monkeypatch.setattr(
        wecom_adapter,
        "_wecom_probe",
        lambda bid, sec: (False, "企业微信凭据校验失败：Authentication failed (code: 40001)"),
    )
    res = client.put("/api/chat-channels/wecom", json={"app_id": "bot-1", "app_secret": "bad"})
    assert res.status_code == 200
    body = res.json()
    assert body["configured"] is True and body["conn_ok"] is False
    assert "企业微信凭据校验失败" in body["conn_error"]


def test_upsert_empty_credentials_422(client):
    res = client.put("/api/chat-channels/feishu", json={"app_id": "  ", "app_secret": "s"})
    assert res.status_code == 422


def test_upsert_overwrites_existing_row(client, monkeypatch):
    _patch_probe(monkeypatch, 200, {"code": 0})
    client.put("/api/chat-channels/feishu", json={"app_id": "old", "app_secret": "s1"})
    res = client.put("/api/chat-channels/feishu", json={"app_id": "new", "app_secret": "s2"})
    assert res.status_code == 200
    assert res.json()["app_id"] == "new"
    assert len([it for it in client.get("/api/chat-channels").json() if it["configured"]]) == 1


def test_upsert_edit_empty_secret_keeps_old(client, monkeypatch):
    sent_payloads: list = []

    def _capture(url, body):
        sent_payloads.append(body)
        return _FakeResp(200, {"code": 0})

    monkeypatch.setattr(feishu_adapter, "_post_json", _capture)
    client.put("/api/chat-channels/feishu", json={"app_id": "cli", "app_secret": "s1"})
    res = client.put("/api/chat-channels/feishu", json={"app_id": "cli", "app_secret": ""})
    assert res.status_code == 200
    assert sent_payloads[-1] == {"app_id": "cli", "app_secret": "s1"}


def test_channel_list_omits_secrets(client, monkeypatch):
    _patch_probe(monkeypatch, 200, {"code": 0})
    response = client.put("/api/chat-channels/feishu", json={"app_id": "cli", "app_secret": "qa-secret-marker"})
    assert response.status_code == 200 and "qa-secret-marker" not in response.text
    listing = client.get("/api/chat-channels")
    assert all("app_secret" not in item for item in listing.json())
    assert "qa-secret-marker" not in listing.text


# —— 测试 / 启停 / 删除 ——


def test_endpoint_not_configured_404(client):
    assert client.post("/api/chat-channels/feishu/test").status_code == 404
    assert client.put("/api/chat-channels/feishu/enabled", json={"enabled": False}).status_code == 404
    assert client.delete("/api/chat-channels/feishu").status_code == 404


def test_probe_refreshes_on_demand(client, monkeypatch):
    _patch_probe(monkeypatch, 200, {"code": 20027, "msg": "app secret invalid"})
    client.put("/api/chat-channels/feishu", json={"app_id": "cli", "app_secret": "bad"})
    _patch_probe(monkeypatch, 200, {"code": 0, "tenant_access_token": "t"})
    res = client.post("/api/chat-channels/feishu/test")
    assert res.status_code == 200
    assert res.json()["conn_ok"] is True and res.json()["conn_error"] is None


def test_disable_and_delete(client, monkeypatch):
    _patch_probe(monkeypatch, 200, {"code": 0})
    client.put("/api/chat-channels/feishu", json={"app_id": "cli", "app_secret": "s"})
    res = client.put("/api/chat-channels/feishu/enabled", json={"enabled": False})
    assert res.status_code == 200 and res.json()["enabled"] is False
    assert client.delete("/api/chat-channels/feishu").status_code == 204
    assert client.delete("/api/chat-channels/feishu").status_code == 404
    item = [it for it in client.get("/api/chat-channels").json() if it["provider"] == "feishu"][0]
    assert item["configured"] is False and item["app_id"] is None


# —— 配置快照纳管 ——


def test_snapshot_roundtrip_includes_chat_channels(monkeypatch):
    _patch_probe(monkeypatch, 200, {"expireIn": 7200, "accessToken": "at-x"})
    with TestingSessionLocal() as db:
        chat_channels.upsert_channel(db, "dingtalk", "dk1", "sk-1")
        snap = dump_config(db)
    assert any(r["provider"] == "dingtalk" for r in snap["chat_channels"])

    with TestingSessionLocal() as db:
        restore_config(db, snap)
        row = chat_channels.get_channel(db, "dingtalk")
        assert row is not None
        assert (row.app_id, row.app_secret, row.conn_ok) == ("", "", None)
        assert row.conn_at is None


def test_snapshot_restore_null_bool_backfills_false(monkeypatch):
    with TestingSessionLocal() as db:
        snap = dump_config(db)
    snap["chat_channels"] = [{
        "id": "c1", "provider": "feishu", "app_id": "f1", "app_secret": "fs",
        "enabled": True, "push_enabled": None, "push_target": None,
        "conn_ok": None, "conn_error": None, "conn_at": None,
        "created_at": "2026-10-23T00:00:00", "updated_at": "2026-10-23T00:00:00",
    }]
    with TestingSessionLocal() as db:
        restore_config(db, snap)
        row = chat_channels.get_channel(db, "feishu")
        assert row.push_enabled is False and row.push_target is None


def test_drain_stopped_loop():
    loop = asyncio.new_event_loop()
    landed: list = []

    async def _hang():
        try:
            await asyncio.sleep(3600)
        except asyncio.CancelledError:
            landed.append("cancelled")
            raise

    task = loop.create_task(_hang())
    timer = threading.Timer(0.05, lambda: loop.call_soon_threadsafe(loop.stop))
    timer.start()
    try:
        loop.run_until_complete(asyncio.shield(task))
    except RuntimeError:
        pass
    timer.join()
    drain_stopped_loop(loop)
    assert loop.is_closed()
    assert landed == ["cancelled"]


# —— 远程对话轮（FakeGraph + Fake reply） ————————————————————————————


class _FakeGraph:
    def __init__(self, final=None, raiser=None):
        self._final = final or {}
        self._raiser = raiser

    def __call__(self):
        return self

    def invoke(self, state):
        if self._raiser:
            raise self._raiser
        return self._final


def _activate_model() -> None:
    with TestingSessionLocal() as db:
        db.add(ModelProvider(
            name=f"m-{uuid4().hex[:6]}",
            model_name="deepseek/deepseek-chat",
            is_active=True,
        ))
        db.commit()


def test_handle_incoming_full_round(monkeypatch):
    from services import chat_turn, workflows

    _activate_model()
    monkeypatch.setattr(chat_turn, "load_graph", lambda: _FakeGraph({
        "final_reply": "已出草案", "draft_plan": [{"title": "体检"}]}))
    compacted: list = []
    monkeypatch.setattr(chat_turn, "schedule_compaction", lambda: compacted.append(1))
    casts: list = []
    monkeypatch.setattr(workflows, "broadcast", lambda ev: casts.append(ev))
    sent: list = []
    asyncio.run(chat_channels.handle_incoming("feishu", "明天上午10点体检", sent.append))

    assert len(sent) == 1 and sent[0].startswith("已出草案")
    assert "待确认草案" in sent[0] and "1. 体检" in sent[0]
    assert "回复「确认」" in sent[0] and "桌面端查看采纳" not in sent[0]
    assert casts == [{"type": "chat_sync", "provider": "feishu"}] * 2
    assert compacted == [1]
    with TestingSessionLocal() as db:
        rows = db.execute(select(Message).order_by(Message.created_at)).scalars().all()
        assert [(r.role, r.source, r.content) for r in rows] == [
            ("user", "feishu", "明天上午10点体检"),
            ("assistant", "feishu", "已出草案"),
        ]


def test_handle_incoming_disabled_hint():
    from services.settings import get_settings

    with TestingSessionLocal() as db:
        get_settings(db).ai_enabled = False
        db.commit()
    sent: list = []
    asyncio.run(chat_channels.handle_incoming("dingtalk", "在吗", sent.append))
    assert sent == [chat_channels._DISABLED_HINT]


def test_handle_incoming_no_model_hint():
    sent: list = []
    asyncio.run(chat_channels.handle_incoming("feishu", "hi", sent.append))
    assert sent == [chat_channels._NO_MODEL_HINT]


def test_handle_incoming_not_ready_hint(monkeypatch):
    from services import chat_turn

    _activate_model()

    def _boom():
        raise ImportError("agents.graph missing")

    monkeypatch.setattr(chat_turn, "load_graph", _boom)
    sent: list = []
    asyncio.run(chat_channels.handle_incoming("feishu", "hi", sent.append))
    assert sent == [chat_channels._NOT_READY_HINT]


def test_handle_incoming_turn_error_hint(monkeypatch):
    from services import chat_turn

    _activate_model()
    monkeypatch.setattr(chat_turn, "load_graph", lambda: _FakeGraph(raiser=RuntimeError("boom")))
    sent: list = []
    asyncio.run(chat_channels.handle_incoming("dingtalk", "hi", sent.append))
    assert sent == [chat_channels._TURN_ERROR_HINT]


def test_handle_incoming_stale_epoch_dropped():
    _activate_model()
    sent: list = []
    asyncio.run(chat_channels.handle_incoming(
        "feishu", "hi", sent.append, epoch=_coord().epoch - 1))
    assert sent == []
    with TestingSessionLocal() as db:
        assert db.execute(select(Message)).scalars().first() is None


def test_render_channel_markdown():
    render = chat_channels.render_channel_markdown
    assert "没有文字回复" in render("")
    long = "字" * 4100
    assert len(render(long)) < 4100 and "已截断" in render(long)
    assert "桌面端" in render("短回复", has_cards=True)


def test_dedup_lru_cap():
    coord = _coord()
    coord.reset()
    assert coord.dedup("m1") is True
    assert coord.dedup("m1") is False
    for i in range(chat_channels._SEEN_CAP):
        coord.dedup(f"x{i}")
    assert coord.dedup("m1") is True


# —— 四平台事件提取纯函数测试 ————————————————————————————————————————


def _feishu_event(chat_type="p2p", sender_type="user", msg_type="text",
                  content=None, message_id="m-1", open_id="ou_1"):
    return SimpleNamespace(event=SimpleNamespace(
        message=SimpleNamespace(
            chat_type=chat_type, message_type=msg_type,
            content=content if content is not None else json.dumps({"text": "你好"}),
            message_id=message_id),
        sender=SimpleNamespace(
            sender_type=sender_type,
            sender_id=SimpleNamespace(open_id=open_id))))


def test_feishu_extract_filters():
    ext = feishu_adapter.extract_feishu_event
    assert ext(_feishu_event(chat_type="group")) is None
    assert ext(_feishu_event(sender_type="app")) is None
    assert ext(_feishu_event(message_id="m-2")) == ("ok", "你好", "ou_1", "m-2")
    assert ext(_feishu_event(msg_type="image", message_id="m-3")) == ("hint", None, "ou_1", "m-3")
    assert ext(_feishu_event(open_id="", message_id="m-5")) is None


def _dingtalk_msg(conv="1", mtype="text", text="你好", mid="d-1",
                  webhook="https://oapi.dingtalk.com/wh", staff_id="s-1"):
    return SimpleNamespace(
        conversation_type=conv,
        message_type=mtype,
        text=SimpleNamespace(content=text),
        message_id=mid,
        session_webhook=webhook,
        sender_staff_id=staff_id,
    )


def test_dingtalk_extract_filters():
    ext = dingtalk_adapter.extract_dingtalk_message
    assert ext(_dingtalk_msg(conv="2")) is None
    assert ext(_dingtalk_msg(mtype="picture", mid="d-2")) == (
        "hint", None, "https://oapi.dingtalk.com/wh", "d-2", "s-1")
    assert ext(_dingtalk_msg(mid="d-3")) == (
        "ok", "你好", "https://oapi.dingtalk.com/wh", "d-3", "s-1")
    assert ext(_dingtalk_msg(text="  ", mid="d-4")) is None


def _wecom_frame(chattype="single", msgtype="text", content="你好",
                 msgid="w-1", compat=None):
    return {
        "cmd": "aibot_msg_callback",
        "headers": {"req_id": "r-1"},
        "body": {
            "chattype": chattype,
            "msgtype": msgtype,
            "msgid": msgid,
            "compat_info": compat,
            "text": {"content": content},
            "from": {"userid": "u1"},
        },
    }


def test_wecom_extract_filters():
    ext = wecom_adapter.extract_wecom_frame
    assert ext(_wecom_frame(chattype="group", msgid="w-2")) is None
    assert ext(_wecom_frame(compat={"src": 1}, msgid="w-3")) is None
    frame = _wecom_frame(msgid="w-4")
    assert ext(frame) == ("ok", "你好", frame, "w-4", "u1")
    hint_frame = _wecom_frame(msgtype="voice", msgid="w-5")
    assert ext(hint_frame) == ("hint", None, hint_frame, "w-5", "u1")
    assert ext(_wecom_frame(content="  ", msgid="w-6")) is None


def test_deliver_epoch_guard(monkeypatch):
    coord = _coord()
    coord.reset()
    monkeypatch.setattr(coord, "_main_loop", None)
    coord.deliver("feishu", "hi", lambda t: None, epoch=0)
    coord.deliver("feishu", "hi", lambda t: None, epoch=-1)


def test_restart_workers_launches_enabled_rows(monkeypatch):
    coord = _coord()
    coord.reset()
    started: list = []
    done = threading.Event()

    def fake_worker(app_id, app_secret, epoch, on_event, *, is_stale, on_conn_error):
        started.append((app_id, app_secret, epoch))
        done.set()

    monkeypatch.setattr(coord.adapter("feishu"), "start_worker", fake_worker)
    monkeypatch.setattr(coord, "_main_loop", "loop-sentinel")
    with TestingSessionLocal() as db:
        db.add(ChatChannel(provider="feishu", app_id="f1", app_secret="fs"))
        db.add(ChatChannel(provider="dingtalk", app_id="d1", app_secret="ds", enabled=False))
        db.commit()
    coord.restart_workers()
    assert done.wait(2)
    assert started == [("f1", "fs", 1)]
    assert coord.epoch == 1
    coord.reset()


def test_notify_config_changed_noop_without_loop():
    coord = _coord()
    coord.reset()
    coord.notify_config_changed()
    assert coord.epoch == 0


def test_shutdown_blocks_restart(monkeypatch):
    coord = _coord()
    coord.reset()
    chat_channels.shutdown()
    monkeypatch.setattr(coord, "_main_loop", "loop-sentinel")
    coord.notify_config_changed()
    assert coord.epoch == 0
    coord.reset()


# —— 微信 iLink 登录链 ——————————————————————————————————————————————


def test_wechat_login_roundtrip_and_persist(client, monkeypatch):
    monkeypatch.setattr(
        wechat_adapter,
        "_ilink_get",
        lambda base, path: {"ret": 0, "qrcode": "qr-1", "qrcode_img_content": "https://wx/qr"},
    )
    res = client.post("/api/chat-channels/wechat/login")
    assert res.status_code == 200
    body = res.json()
    assert body["ticket"] and body["qr_url"] == "https://wx/qr"
    ticket = body["ticket"]
    seq = iter(["wait", "scaned"])
    calls: list = []

    def fake_get(base, path, timeout=10.0):
        calls.append((base, path, timeout))
        try:
            return {"ret": 0, "status": next(seq)}
        except StopIteration:
            return {
                "ret": 0,
                "status": "confirmed",
                "bot_token": "tk-1",
                "baseurl": "https://ilink2.weixin.qq.com",
            }

    monkeypatch.setattr(wechat_adapter, "_ilink_get", fake_get)
    url = "/api/chat-channels/wechat/login/status"
    assert client.get(url, params={"ticket": ticket}).json()["status"] == "wait"
    assert client.get(url, params={"ticket": ticket}).json()["status"] == "scaned"
    assert client.get(url, params={"ticket": ticket}).json()["status"] == "confirmed"
    assert calls[0][0] == wechat_adapter.ILINK_BASE
    assert "qrcode=qr-1" in calls[0][1]
    assert calls[0][2] == 40.0
    with TestingSessionLocal() as db:
        row = db.execute(select(ChatChannel).where(ChatChannel.provider == "wechat")).scalar_one()
    assert "tk-1" not in client.get("/api/chat-channels").text
    assert row.app_id == "tk-1"
    assert row.app_secret == "https://ilink2.weixin.qq.com"
    assert row.conn_ok is True and row.enabled is True and row.conn_error is None
    assert client.get(url, params={"ticket": ticket}).json()["status"] == "expired"


def test_wechat_login_states(client, monkeypatch):
    assert client.get("/api/chat-channels/wechat/login/status", params={"ticket": "none"}).json()["status"] == "expired"
    monkeypatch.setattr(
        wechat_adapter,
        "_ilink_get",
        lambda base, path: {"ret": 0, "qrcode": "q9", "qrcode_img_content": "u9"},
    )
    ticket = client.post("/api/chat-channels/wechat/login").json()["ticket"]
    paths: list = []

    def fake_get(base, path, timeout=10.0):
        paths.append((base, path))
        if "verify_code=123" in path:
            return {"ret": 0, "status": "need_verifycode"}
        return {"ret": 0, "status": "scaned_but_redirect", "redirect_host": "ilink-sh.example.com"}

    monkeypatch.setattr(wechat_adapter, "_ilink_get", fake_get)
    url = "/api/chat-channels/wechat/login/status"
    assert client.get(url, params={"ticket": ticket}).json()["status"] == "scaned"
    assert _coord().adapter("wechat")._logins[ticket]["poll_base"] == "https://ilink-sh.example.com"
    assert client.get(url, params={"ticket": ticket, "verify_code": "123"}).json()["status"] == "need_verifycode"
    assert "verify_code=123" in paths[-1][1]


def test_wechat_login_error_422(client, monkeypatch):
    monkeypatch.setattr(
        wechat_adapter,
        "_ilink_get",
        lambda base, path, timeout=10.0: {"ret": 1, "errmsg": "稍后再试"},
    )
    res = client.post("/api/chat-channels/wechat/login")
    assert res.status_code == 422 and "稍后再试" in res.json()["detail"]
    monkeypatch.setattr(
        wechat_adapter,
        "_ilink_get",
        lambda base, path, timeout=10.0: {"ret": 0, "qrcode": ""},
    )
    assert client.post("/api/chat-channels/wechat/login").status_code == 422


def test_wechat_login_hold_timeout_is_wait(client, monkeypatch):
    monkeypatch.setattr(
        wechat_adapter,
        "_ilink_get",
        lambda base, path: {"ret": 0, "qrcode": "qh", "qrcode_img_content": "uh"},
    )
    ticket = client.post("/api/chat-channels/wechat/login").json()["ticket"]

    def hold(base, path, timeout=10.0):
        raise httpx.ReadTimeout("hold")

    monkeypatch.setattr(wechat_adapter, "_ilink_get", hold)
    res = client.get("/api/chat-channels/wechat/login/status", params={"ticket": ticket})
    assert res.status_code == 200 and res.json()["status"] == "wait"


# —— 微信 iLink 收发 worker ——————————————————————————————————————————


def _wechat_msg(mtype=1, uid="u9", ct="ct-1", cid="c-1", text="你好"):
    items = [{"type": 1, "text_item": {"text": text}}] if text is not None else [
        {"type": 2, "image_item": {"url": "http://img"}}
    ]
    return {
        "message_type": mtype,
        "from_user_id": uid,
        "to_user_id": "bot-1",
        "context_token": ct,
        "client_id": cid,
        "item_list": items,
    }


def test_wechat_extract_filters():
    ext = wechat_adapter.extract_wechat_message
    assert ext(_wechat_msg(mtype=2, cid="c-2")) is None
    assert ext(_wechat_msg(uid="", cid="c-3")) is None
    assert ext(_wechat_msg(cid="c-4")) == ("ok", "你好", "u9", "c-4")
    assert ext(_wechat_msg(text=None, cid="c-5")) == ("hint", None, "u9", "c-5")


def test_strip_markdown_samples():
    strip = wechat_adapter.strip_markdown
    assert strip("**加粗**与*斜体*") == "加粗与斜体"
    assert strip("# 标题\n正文") == "标题\n正文"
    assert strip("- 事项一\n- 事项二") == "· 事项一\n· 事项二"
    assert strip("1. 甲\n2. 乙") == "甲\n乙"
    assert strip("`code`") == "code"
    assert strip("```python\nprint(1)\n```") == "print(1)\n"
    assert strip("~~误~~") == "误"
    out = strip("| A | B |\n|---|---|\n| 1 | 2 |")
    assert "|" not in out and "---" not in out
    assert "A" in out and "2" in out


def test_wechat_worker_loop_and_expired(monkeypatch):
    adapter = wechat_adapter.WechatAdapter()
    adapter.reset_state()
    seq = [
        {"ret": 0, "msgs": [], "get_updates_buf": "cur-1"},
        {"ret": 0, "msgs": [_wechat_msg(cid="w-1", ct="ct-9")], "get_updates_buf": "cur-2"},
        {"ret": 0, "errcode": -14, "errmsg": "expired"},
    ]
    posts: list = []

    def fake_post(base, token, path, body, timeout=45.0):
        posts.append((path, dict(body)))
        return seq.pop(0)

    monkeypatch.setattr(wechat_adapter, "_ilink_post", fake_post)
    events: list[InboundEvent] = []
    errors: list[str] = []
    adapter.start_worker(
        "tk-9",
        "https://b.example",
        0,
        events.append,
        is_stale=lambda: False,
        on_conn_error=errors.append,
    )
    assert posts[0][1]["get_updates_buf"] == ""
    assert posts[1][1]["get_updates_buf"] == "cur-1"
    assert len(events) == 1 and events[0].provider == "wechat"
    assert events[0].text == "你好"
    assert events[0].push_target == {"user_id": "u9"}

    sent: list = []
    monkeypatch.setattr(
        wechat_adapter,
        "send_wechat_message",
        lambda token, baseurl, user_id, context_token, text: sent.append((user_id, context_token, text)),
    )
    events[0].reply("回复")
    assert sent == [("u9", "ct-9", "回复")]
    assert len(errors) == 1 and "重新扫码" in errors[0]


def test_wechat_probe_three_forms(monkeypatch):
    adapter = wechat_adapter.WechatAdapter()

    def raise_read_timeout(base, token, path, body, timeout=45.0):
        raise httpx.ReadTimeout("hold")

    monkeypatch.setattr(wechat_adapter, "_ilink_post", raise_read_timeout)
    assert adapter.probe("tk", "https://b") == (True, None)

    monkeypatch.setattr(wechat_adapter, "_ilink_post", lambda *a, **k: {"ret": 0, "errcode": -14})
    ok, err = adapter.probe("tk", "https://b")
    assert ok is False and "重新扫码" in err

    monkeypatch.setattr(wechat_adapter, "_ilink_post", lambda *a, **k: {"ret": -2, "errcode": 0, "errmsg": "参数错误"})
    ok, err = adapter.probe("tk", "https://b")
    assert ok is False and "参数错误" in err

    monkeypatch.setattr(wechat_adapter, "_ilink_post", lambda *a, **k: {"ret": 0, "msgs": []})
    assert adapter.probe("tk", "https://b") == (True, None)


# —— 建议卡渠道文本化 ————————————————————————————————————————————————


def test_channel_cards_text_forms():
    draft_ev = {"type": "draft", "proposal_id": "p1", "draft_plan": [
        {"title": "体检", "start": "2026-10-24T10:00:00", "duration": 30},
        {"title": "取快递"},
        {"title": ""},
    ]}
    out = chat_channels._channel_cards_text([draft_ev])
    assert "📋 待确认草案：" in out
    assert "1. 体检 10-24 10:00（30分钟）" in out
    assert "2. 取快递" in out and "3." not in out
    assert "回复「确认」" in out and "「算了」取消" in out

    del_ev = {"type": "proposal", "proposal_id": "p2", "kind": "delete",
              "payload": {"tasks": [{"task_id": "t1", "title": "旧复盘"}]}}
    out2 = chat_channels._channel_cards_text([del_ev])
    assert "🗑 待删除：旧复盘" in out2 and "「确认删除」" in out2

    assert chat_channels._channel_cards_text([
        {"type": "applied", "proposal_id": "p3", "tasks": []},
        {"type": "proposal", "kind": "inbox", "payload": {"items": [{"title": "礼物"}]}},
    ]) == ""


def test_handle_incoming_delete_card_guide(monkeypatch):
    from services import chat_turn

    _activate_model()
    monkeypatch.setattr(chat_turn, "load_graph", lambda: _FakeGraph({
        "final_reply": "找到 1 个任务", "delete_plan": [{"task_id": "t-1", "title": "旧复盘"}]}))
    sent: list = []
    asyncio.run(chat_channels.handle_incoming("feishu", "删掉旧复盘", sent.append))
    assert len(sent) == 1
    assert "🗑 待删除：旧复盘" in sent[0] and "「确认删除」" in sent[0]
    assert "待确认草案" not in sent[0]


# —— 定时任务推送链 ——————————————————————————————————————————————————


def test_push_columns_and_toggle():
    with TestingSessionLocal() as db:
        db.add(ChatChannel(provider="feishu", app_id="f1", app_secret="fs"))
        db.commit()
        row = chat_channels.get_channel(db, "feishu")
        assert row.push_enabled is False and row.push_target is None
        out = _coord().row_to_out(row, _coord().meta_of("feishu"))
        assert out["push_enabled"] is False and out["push_ready"] is False
        chat_channels.set_push_enabled(db, "feishu", True)
        assert row.push_enabled is True
    with pytest.raises(LookupError):
        with TestingSessionLocal() as db:
            chat_channels.set_push_enabled(db, "dingtalk", True)


def test_save_push_target_cache_and_skip(monkeypatch):
    coord = _coord()
    coord.reset()
    with TestingSessionLocal() as db:
        db.add(ChatChannel(provider="feishu", app_id="f1", app_secret="fs"))
        db.commit()

    coord.save_push_target("feishu", {"open_id": "ou-1"})
    with TestingSessionLocal() as db:
        assert chat_channels.get_channel(db, "feishu").push_target == '{"open_id": "ou-1"}'

    real = chat_channels.get_channel
    probed: list = []
    monkeypatch.setattr(chat_channels, "get_channel", lambda db, p: probed.append(p) or real(db, p))
    coord.save_push_target("feishu", {"open_id": "ou-1"})
    assert probed == []

    coord.save_push_target("feishu", {"open_id": "ou-2"})
    coord.save_push_target("feishu", {})
    with TestingSessionLocal() as db:
        assert chat_channels.get_channel(db, "feishu").push_target == '{"open_id": "ou-2"}'


def test_push_to_channels_dispatch(monkeypatch):
    coord = _coord()
    coord.reset()
    with TestingSessionLocal() as db:
        db.add(ChatChannel(provider="feishu", app_id="f-id", app_secret="f-sec",
                           push_enabled=True, push_target='{"open_id": "ou-1"}'))
        db.add(ChatChannel(provider="dingtalk", app_id="d-id", app_secret="d-sec",
                           push_enabled=True, push_target='{"staff_id": "s-1"}'))
        db.add(ChatChannel(provider="wechat", app_id="w-tk", app_secret="w-base",
                           push_enabled=True, push_target='{"user_id": "u-9"}'))
        db.add(ChatChannel(provider="wecom", app_id="wc-1", app_secret="wc-sec",
                           enabled=False, push_enabled=True, push_target='{"userid": "wcu"}'))
        db.commit()

    sent: list = []
    monkeypatch.setattr(feishu_adapter, "send_feishu_message", lambda *a: sent.append(("feishu", a)))
    monkeypatch.setattr(dingtalk_adapter, "push_dingtalk_message", lambda *a: sent.append(("dingtalk", a)))
    monkeypatch.setattr(coord.adapter("wecom"), "push_message", lambda *a: sent.append(("wecom", a)))
    monkeypatch.setattr(wechat_adapter, "send_wechat_message", lambda *a: sent.append(("wechat", a)))

    chat_channels.push_to_channels("早报内容")
    assert {s[0] for s in sent} == {"feishu", "dingtalk", "wecom"}
    assert [s for s in sent if s[0] == "feishu"][0][1] == ("f-id", "f-sec", "ou-1", "早报内容")

    coord.adapter("wechat")._ctx_tokens["u-9"] = "ct-1"
    sent.clear()
    chat_channels.push_to_channels("早报内容")
    assert {s[0] for s in sent} == {"feishu", "dingtalk", "wecom", "wechat"}
    assert [s for s in sent if s[0] == "wechat"][0][1] == ("w-tk", "w-base", "u-9", "ct-1", "早报内容")

    with TestingSessionLocal() as db:
        chat_channels.set_push_enabled(db, "wechat", False)
    sent.clear()
    chat_channels.push_to_channels("早报内容")
    assert {s[0] for s in sent} == {"feishu", "dingtalk", "wecom"}


def test_dingtalk_push_request_shape(monkeypatch):
    posts: list = []

    class _FakeClient:
        def __init__(self, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, url, json=None, headers=None):
            posts.append((url, json, headers))
            if "accessToken" in url:
                return SimpleNamespace(status_code=200, is_success=True,
                                       json=lambda: {"accessToken": "tk-1"}, text="")
            return SimpleNamespace(status_code=200, is_success=True,
                                   json=lambda: {"processQueryKey": "q"}, text="")

    monkeypatch.setattr(dingtalk_adapter.httpx, "Client", _FakeClient)
    dingtalk_adapter.push_dingtalk_message("app-1", "sec", "staff-9", "早报")
    assert posts[0][0].endswith("/v1.0-0.0/oauth2/accessToken")
    assert posts[0][1] == {"appKey": "app-1", "appSecret": "sec"}
    url, body, headers = posts[1]
    assert url.endswith("/robot/oToMessages/batchSend")
    assert headers == {"x-acs-dingtalk-access-token": "tk-1"}
    assert body["robotCode"] == "app-1"
    assert body["userIds"] == ["staff-9"]
    assert body["msgKey"] == "sampleMarkdown"
    assert json.loads(body["msgParam"]) == {"title": "日程助手", "text": "早报"}


def test_wecom_push_reuses_live_client():
    adapter = wecom_adapter.WecomAdapter()
    sent: list = []

    class _FakeClient:
        async def send_message(self, chatid, body):
            sent.append((chatid, body))

    loop = asyncio.new_event_loop()
    t = threading.Thread(target=loop.run_forever, daemon=True)
    t.start()
    try:
        adapter._prev = (_FakeClient(), loop)
        adapter.push_message("b1", "s1", "u1", "早报")
        assert sent == [("u1", {"msgtype": "markdown", "markdown": {"content": "早报"}})]
    finally:
        loop.call_soon_threadsafe(loop.stop)
        t.join(timeout=5)
        drain_stopped_loop(loop)


def test_wecom_push_short_connect(monkeypatch):
    adapter = wecom_adapter.WecomAdapter()
    calls: list = []

    class _FakeWS:
        def __init__(self, opts):
            calls.append(("init", opts.bot_id, opts.secret))

        async def connect(self):
            calls.append(("connect",))

        async def send_message(self, chatid, body):
            calls.append(("send", chatid, body))

        async def disconnect(self):
            calls.append(("disconnect",))

    fake = ModuleType("aibot")
    fake.WSClient = _FakeWS
    fake.WSClientOptions = SimpleNamespace
    monkeypatch.setitem(sys.modules, "aibot", fake)
    adapter.push_message("b1", "s1", "u1", "早报")
    assert ("send", "u1", {"msgtype": "markdown", "markdown": {"content": "早报"}}) in calls
    assert calls[-1] == ("disconnect",)


def test_push_endpoint_toggle(client, monkeypatch):
    _patch_probe(monkeypatch, 200, {"code": 0, "tenant_access_token": "t-x"})
    client.put("/api/chat-channels/feishu", json={"app_id": "f1", "app_secret": "fs"})
    res = client.put("/api/chat-channels/feishu/push", json={"push_enabled": True})
    assert res.status_code == 200
    body = res.json()
    assert body["push_enabled"] is True and body["push_ready"] is False
    assert client.put("/api/chat-channels/dingtalk/push", json={"push_enabled": True}).status_code == 404
    with TestingSessionLocal() as db:
        assert chat_channels.get_channel(db, "feishu").push_enabled is True


def test_fire_push_background(monkeypatch):
    from services import workflows as wf

    pushed: list = []
    monkeypatch.setattr(chat_channels, "push_to_channels", lambda text: pushed.append(text))

    async def main():
        wf._fire_push("早报全文")
        await asyncio.sleep(0.05)

    asyncio.run(main())
    assert pushed == ["早报全文"]
    wf._fire_push("   ")
    assert pushed == ["早报全文"]
    wf._fire_push("非空文本但无循环")
    assert pushed == ["早报全文"]


# —— 空 id 去重、代际转发与微信状态持久化 ——————————————————————————


def test_empty_message_id_not_swallowed():
    coord = _coord()
    coord.reset()
    assert coord.dedup("") is True
    assert coord.dedup("") is True
    assert coord.dedup("m-1") is True
    assert coord.dedup("m-1") is False


def test_deliver_forwards_epoch(monkeypatch):
    coord = _coord()
    coord.reset()
    coord._main_loop = object()
    coord._epoch = 7
    captured: dict = {}

    def fake_handle(provider, text, reply, epoch=None, message_id=None):
        captured.update(provider=provider, epoch=epoch)

        async def _noop():
            return None

        return _noop()

    monkeypatch.setattr(coord, "handle_incoming", fake_handle)
    monkeypatch.setattr(asyncio, "run_coroutine_threadsafe", lambda coro, loop: coro.close())
    coord.deliver("feishu", "hi", lambda t: None, 7)
    assert captured == {"provider": "feishu", "epoch": 7}


def test_wechat_state_roundtrip_and_expiry(tmp_path, monkeypatch):
    import time as _time

    adapter = wechat_adapter.WechatAdapter()
    adapter._persist_state = True
    monkeypatch.setattr(wechat_adapter, "_wechat_state_path", lambda: tmp_path / "state.json")
    adapter._save_state(cursor="cur-1", tokens={"u1": "tk-1"}, token_fp="fp-1")
    state = adapter._load_state()
    assert state["cursor"] == "cur-1" and state["token_fp"] == "fp-1"
    assert adapter._load_tokens() == {"u1": "tk-1"}
    state["tokens_at"] = _time.time() - wechat_adapter.WECHAT_TOKEN_TTL_S - 10
    (tmp_path / "state.json").write_text(json.dumps(state), encoding="utf-8")
    assert adapter._load_tokens() == {}


def test_duplicate_ids_are_scoped_to_each_gateway():
    coord = _coord()
    coord.reset()
    mid = "验收-42"
    for provider in ("feishu", "dingtalk", "wecom", "wechat"):
        assert coord.dedup(mid, provider=provider) is True
        assert coord.dedup(mid, provider=provider) is False


@pytest.mark.parametrize("provider", ["feishu", "dingtalk", "wecom", "wechat"])
def test_replayed_delivery_after_cache_reset_runs_one_turn(monkeypatch, provider):
    from services import chat_turn

    _activate_model()
    monkeypatch.setattr(
        chat_turn,
        "load_graph",
        lambda: _FakeGraph({"final_reply": "已出草案", "draft_plan": [{"title": "合成项目对齐"}]}),
    )
    monkeypatch.setattr(chat_turn, "schedule_compaction", lambda: None)
    sent = []
    for _ in range(2):
        chat_channels._reset_for_tests()
        asyncio.run(chat_channels.handle_incoming(provider, "请安排项目对齐", sent.append, message_id="平台重投"))
    assert len(sent) == 1
    with TestingSessionLocal() as db:
        messages = list(db.scalars(select(Message).where(Message.source == provider)))
        assert sorted(m.role for m in messages) == ["assistant", "user"]
        assert sum(bool(m.proposal_id) for m in messages) == 1


# —— #03 新增：内存 FakeChannelAdapter 协调器测试（零全局 monkeypatch） ————


class _FakeChannelAdapter:
    """实现 ChannelAdapter 协议的纯内存测试替身。"""

    def __init__(self, provider: str, *, fail_push: bool = False):
        self.provider = provider
        self.meta = {
            "provider": provider,
            "name": f"Fake-{provider}",
            "desc": "内存替身",
            "setup_url": None,
            "placeholder": False,
        }
        self.fail_push = fail_push
        self.pushed: list[tuple[dict, str]] = []
        self.reset_count = 0

    def probe(self, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        return (app_id == "ok" and app_secret == "secret"), None if app_id == "ok" else "bad creds"

    def start_worker(self, app_id, app_secret, epoch, on_event, *, is_stale, on_conn_error):
        return None

    def push(self, app_id: str, app_secret: str, target: dict, text: str) -> None:
        if self.fail_push:
            raise RuntimeError("push boom")
        self.pushed.append((target, text))

    def reset_state(self) -> None:
        self.reset_count += 1


def test_coordinator_with_fake_adapter_handshake_and_epoch():
    """零全局 monkeypatch：验证 epoch 拦截、幂等去重、文本回发、目标缓存与非文本提示。"""
    alpha = _FakeChannelAdapter("alpha")
    beta = _FakeChannelAdapter("beta")
    saved_targets: list[tuple[str, dict]] = []
    turns: list[tuple[str, str, str | None]] = []

    async def fake_turn(provider, text, reply, epoch=None, message_id=None):
        turns.append((provider, text, message_id))
        reply(f"echo:{text}")

    coord = chat_channels.ChannelCoordinator(
        [alpha, beta],
        turn_handler=fake_turn,
        push_target_writer=lambda p, t: saved_targets.append((p, t)),
    )

    loop = asyncio.new_event_loop()
    thread = threading.Thread(target=loop.run_forever, daemon=True)
    thread.start()
    try:
        coord._main_loop = loop
        coord._epoch = 2

        sent: list[str] = []
        hint_sent: list[str] = []

        # 1. epoch 过期消息静默丢弃
        stale = InboundEvent(provider="alpha", kind="ok", text="old", reply=sent.append, message_id="m-stale")
        assert coord.dispatch_inbound(stale, epoch=1) is False
        assert sent == [] and turns == []

        # 2. 入站文本：缓存目标 + 投递对话轮 + 回发
        ev = InboundEvent(
            provider="alpha",
            kind="ok",
            text="你好世界",
            reply=sent.append,
            message_id="m-1",
            push_target={"uid": "u-1"},
        )
        assert coord.dispatch_inbound(ev, epoch=2) is True
        # 同平台同 ID 重投被幂等拦截
        assert coord.dispatch_inbound(ev, epoch=2) is False
        # 跨平台同 ID 放行
        ev_beta = InboundEvent(
            provider="beta",
            kind="ok",
            text="另一渠道",
            reply=sent.append,
            message_id="m-1",
        )
        assert coord.dispatch_inbound(ev_beta, epoch=2) is True

        # 等待主循环执行协程
        future = asyncio.run_coroutine_threadsafe(asyncio.sleep(0.05), loop)
        future.result(timeout=2)

        assert saved_targets == [("alpha", {"uid": "u-1"})]
        assert turns == [("alpha", "你好世界", "m-1"), ("beta", "另一渠道", "m-1")]
        assert sent == ["echo:你好世界", "echo:另一渠道"]

        # 3. 非文本消息优先走 reply_hint，回发规范提示
        hint_ev = InboundEvent(
            provider="alpha",
            kind="hint",
            reply=lambda _t: pytest.fail("hint should prefer reply_hint"),
            reply_hint=hint_sent.append,
            message_id="m-hint",
        )
        assert coord.dispatch_inbound(hint_ev, epoch=2) is True
        assert hint_sent == [NON_TEXT_HINT]

        # 4. reset 联动清理全部 adapter 状态
        coord.reset()
        assert alpha.reset_count == 1 and beta.reset_count == 1
        assert coord.epoch == 0
    finally:
        loop.call_soon_threadsafe(loop.stop)
        thread.join(timeout=2)
        drain_stopped_loop(loop)


def test_coordinator_with_fake_adapter_push_dispatch_and_isolation():
    """零全局 monkeypatch：推送分发到对应 adapter，单渠道异常不影响其他渠道。"""
    ok_adapter = _FakeChannelAdapter("okch")
    bad_adapter = _FakeChannelAdapter("badch", fail_push=True)
    coord = chat_channels.ChannelCoordinator([ok_adapter, bad_adapter])

    coord.push_to_channels(
        "简报" * 3000,
        rows=[
            ("badch", "id1", "s1", '{"u": "1"}'),
            ("missing", "id2", "s2", "{}"),
            ("okch", "id3", "s3", '{"u": "2"}'),
        ],
    )
    assert len(ok_adapter.pushed) == 1
    target, text = ok_adapter.pushed[0]
    assert target == {"u": "2"}
    assert len(text) == chat_channels._MAX_TEXT
