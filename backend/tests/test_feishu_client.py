"""feishu_client 协议与客户端单元测试（Phase 3A）。"""

import asyncio
import json
import threading
from types import SimpleNamespace

import pytest

from services.channel_adapters.feishu import extract_feishu_event, send_feishu_message
from services import feishu_client as fc


def _manual_ping_golden(service_id: int) -> bytes:
    """按 pbbp2.proto wire 规范手工构造 PING 控制帧黄金字节流：
    SeqID(1)=0, LogID(2)=0, service(3)=service_id, method(4)=0,
    headers(5)={key(1)="type", value(2)="ping"}。"""
    def _varint(n: int) -> bytes:
        out = bytearray()
        while n >= 0x80:
            out.append((n & 0x7F) | 0x80)
            n >>= 7
        out.append(n)
        return bytes(out)

    hdr = b"\x0a\x04type\x12\x04ping"
    return (
        b"\x08\x00"
        b"\x10\x00"
        b"\x18" + _varint(service_id) +
        b"\x20\x00"
        b"\x2a" + _varint(len(hdr)) + hdr
    )


def test_frame_encode_matches_golden_wire_bytes():
    ping = fc.Frame(
        seq_id=0,
        log_id=0,
        service=33554678,
        method=0,
        headers=[("type", "ping")],
    )
    encoded = fc.encode_frame(ping)
    assert encoded == _manual_ping_golden(33554678)

    decoded = fc.decode_frame(encoded)
    assert decoded == ping


def test_frame_roundtrip_all_nine_fields():
    frame = fc.Frame(
        seq_id=1234567890123456789,
        log_id=9876543210987654321,
        service=100200300,
        method=1,
        headers=[
            ("type", "event"),
            ("message_id", "msg_abc_123"),
            ("sum", "2"),
            ("seq", "0"),
            ("trace_id", "tr-999"),
        ],
        payload_encoding="json",
        payload_type="im.message.receive_v1",
        payload='{"text":"你好飞书"}'.encode("utf-8"),
        log_id_new="202612192326050001",
    )
    raw = fc.encode_frame(frame)
    decoded = fc.decode_frame(raw)
    assert decoded == frame
    assert decoded.get_header("message_id") == "msg_abc_123"
    assert decoded.get_header("missing", "fallback") == "fallback"


def test_token_cache_and_send_retry_on_expired(monkeypatch):
    fc.clear_token_cache()
    calls: list[tuple[str, dict]] = []

    class _FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    class _FakeClient:
        def __init__(self, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, **kwargs):
            calls.append((url, kwargs))
            if "tenant_access_token" in url:
                token = f"tok_{len(calls)}"
                return _FakeResp(200, {"code": 0, "tenant_access_token": token, "expire": 7200})
            auth = kwargs["headers"]["Authorization"]
            # 第一次发送模拟 token 过期，第二次成功
            if auth == "Bearer tok_1":
                return _FakeResp(200, {"code": 99991663, "msg": "token expired"})
            return _FakeResp(200, {"code": 0, "msg": "ok"})

    monkeypatch.setattr(fc.httpx, "Client", _FakeClient)

    ok, msg = fc.send_message("app1", "sec1", "ou_1", "text", {"text": "hi"})
    assert ok is True and msg == ""
    assert len([u for u, _ in calls if "tenant_access_token" in u]) == 2

    # 再次发送应复用缓存的新 token，不再请求鉴权接口
    ok2, _ = fc.send_message("app1", "sec1", "ou_1", "text", {"text": "hi2"})
    assert ok2 is True
    assert len([u for u, _ in calls if "tenant_access_token" in u]) == 2


def test_ws_handle_event_and_ack_frame():
    received = []
    client = fc.FeishuWsClient("id", "sec", received.append)
    sent_frames: list[bytes] = []

    class _FakeWs:
        async def send(self, data: bytes):
            sent_frames.append(data)

    event_payload = {
        "header": {"event_type": "im.message.receive_v1"},
        "event": {
            "sender": {"sender_type": "user", "sender_id": {"open_id": "ou_test"}},
            "message": {
                "message_id": "om_123",
                "chat_type": "p2p",
                "message_type": "text",
                "content": json.dumps({"text": "明天上午9点开会"}, ensure_ascii=False),
            },
        },
    }
    frame = fc.Frame(
        seq_id=42,
        log_id=99,
        service=7,
        method=fc._FRAME_DATA,
        headers=[("type", "event"), ("message_id", "om_123"), ("sum", "1"), ("seq", "0")],
        payload=json.dumps(event_payload, ensure_ascii=False).encode("utf-8"),
    )
    asyncio.run(client._handle_raw_message(_FakeWs(), fc.encode_frame(frame)))

    assert len(received) == 1
    # 确认可直接被 FeishuAdapter 解析器消费
    assert extract_feishu_event(received[0]) == ("ok", "明天上午9点开会", "ou_test", "om_123")

    assert len(sent_frames) == 1
    ack = fc.decode_frame(sent_frames[0])
    assert ack.seq_id == 42 and ack.log_id == 99 and ack.service == 7
    assert ack.get_header("biz_rt") != ""
    assert json.loads(ack.payload.decode("utf-8")) == {"code": 200}


def test_ws_combine_out_of_order_chunks_and_pong_config():
    received = []
    client = fc.FeishuWsClient("id", "sec", received.append)
    sent_frames: list[bytes] = []

    class _FakeWs:
        async def send(self, data: bytes):
            sent_frames.append(data)

    # 先验证 pong 更新心跳间隔
    pong = fc.Frame(
        method=fc._FRAME_CONTROL,
        headers=[("type", "pong")],
        payload=json.dumps({"PingInterval": 45}).encode("utf-8"),
    )
    asyncio.run(client._handle_raw_message(_FakeWs(), fc.encode_frame(pong)))
    assert client._ping_interval == 45.0

    # 分片乱序到达（seq=2, 0, 1）
    full = json.dumps({"header": {"event_type": "im.message.receive_v1"}, "event": {}}).encode("utf-8")
    p0, p1, p2 = full[:15], full[15:30], full[30:]
    ws = _FakeWs()
    for seq, part in [(2, p2), (0, p0), (1, p1)]:
        f = fc.Frame(
            seq_id=seq,
            log_id=1,
            service=1,
            method=fc._FRAME_DATA,
            headers=[("type", "event"), ("message_id", "chunk_1"), ("sum", "3"), ("seq", str(seq))],
            payload=part,
        )
        asyncio.run(client._handle_raw_message(ws, fc.encode_frame(f)))

    assert len(received) == 1
    assert len(sent_frames) == 1


def test_ws_ignored_events_still_ack_200():
    received = []
    client = fc.FeishuWsClient("id", "sec", received.append)
    sent_frames: list[bytes] = []

    class _FakeWs:
        async def send(self, data: bytes):
            sent_frames.append(data)

    for ev_type in ("im.message.message_read_v1", "im.chat.access_event.bot_p2p_chat_entered_v1"):
        f = fc.Frame(
            method=fc._FRAME_DATA,
            headers=[("type", "event"), ("message_id", ev_type), ("sum", "1"), ("seq", "0")],
            payload=json.dumps({"header": {"event_type": ev_type}}).encode("utf-8"),
        )
        asyncio.run(client._handle_raw_message(_FakeWs(), fc.encode_frame(f)))

    assert received == []
    assert len(sent_frames) == 2
    for raw in sent_frames:
        assert json.loads(fc.decode_frame(raw).payload.decode("utf-8")) == {"code": 200}


def test_ws_non_retryable_errors():
    # 握手 403 / 514+1000040350
    err_403 = SimpleNamespace(headers={"handshake-status": "403", "handshake-msg": "forbidden"})
    with pytest.raises(fc.FeishuClientError, match="403"):
        fc._check_handshake_error(err_403)

    err_limit = SimpleNamespace(
        response=SimpleNamespace(
            headers={
                "handshake-status": "514",
                "handshake-msg": "too many",
                "handshake-autherrcode": "1000040350",
            }
        )
    )
    with pytest.raises(fc.FeishuClientError, match="超限"):
        fc._check_handshake_error(err_limit)

    # stop_event 置位后 start 立即退出
    stop = threading.Event()
    stop.set()
    fc.FeishuWsClient("id", "sec", lambda _: None, stop_event=stop).start()


def test_feishu_send_fallback_to_plain_text(monkeypatch):
    calls: list[tuple[str, dict]] = []

    def _fake_send(_app_id, _secret, _open_id, msg_type, content):
        calls.append((msg_type, content))
        return (False, "card error") if msg_type == "interactive" else (True, "")

    monkeypatch.setattr(fc, "send_message", _fake_send)
    send_feishu_message("id", "sec", "ou_1", "你好")
    assert [c[0] for c in calls] == ["interactive", "text"]
    assert calls[1][1] == {"text": "你好"}
