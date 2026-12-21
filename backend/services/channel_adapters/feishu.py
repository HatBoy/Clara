"""飞书渠道 adapter（轻量自研 feishu_client，零 lark_oapi 依赖）。"""

from collections.abc import Callable
import json
import logging
import threading

import httpx

from services.channel_adapters.base import InboundEvent

logger = logging.getLogger(__name__)

_PROBE_TIMEOUT = 10.0

FEISHU_META: dict = {
    "provider": "feishu",
    "name": "飞书",
    "desc": "开放平台自建应用机器人，长连接收发消息",
    "setup_url": "https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/im-v1/message/events/receive",
    "placeholder": False,
}


def _post_json(url: str, payload: dict) -> httpx.Response:
    """同步 POST JSON（直连不走环境代理，独立成函数供单测替身打桩）。"""
    with httpx.Client(trust_env=False, timeout=_PROBE_TIMEOUT) as client:
        return client.post(url, json=payload)


def extract_feishu_event(event) -> tuple[str, str | None, str, str] | None:
    """事件对象 → ``(动作, 文本, open_id, message_id)``。

    纯属性解析（不含去重，去重由协调器统一执行）：
    返回 None = 静默忽略（群聊/自回环/字段缺失）；
    ``("hint", None, open_id, message_id)`` = 非文本消息；
    ``("ok", text, open_id, message_id)`` = 单聊文本消息。
    """
    msg = getattr(getattr(event, "event", None), "message", None)
    sender = getattr(getattr(event, "event", None), "sender", None)
    if msg is None or sender is None:
        return None
    if getattr(msg, "chat_type", "") != "p2p":
        return None  # 仅单聊，群聊不响应
    if getattr(sender, "sender_type", "") == "app":
        return None  # 防自回环：自己发的消息不再进轮
    open_id = getattr(getattr(sender, "sender_id", None), "open_id", "")
    message_id = getattr(msg, "message_id", "") or ""
    if getattr(msg, "message_type", "") != "text":
        return ("hint", None, open_id, message_id) if open_id else None
    try:
        text = json.loads(getattr(msg, "content", "") or "{}").get("text") or ""
    except (json.JSONDecodeError, AttributeError):
        return None
    if not text.strip() or not open_id:
        return None
    return ("ok", text, open_id, message_id)


def send_feishu_message(app_id: str, app_secret: str, open_id: str, text: str) -> None:
    """im API 主动回复：interactive 卡片单 markdown element，失败降级纯 text。"""
    try:
        from services import feishu_client

        ok, msg = feishu_client.send_message(
            app_id,
            app_secret,
            open_id,
            "interactive",
            {"elements": [{"tag": "markdown", "content": text}]},
        )
        if not ok:
            logger.warning("[chat-channel] 飞书卡片发送失败（%s），尝试降级纯文本", msg)
            ok2, msg2 = feishu_client.send_message(
                app_id, app_secret, open_id, "text", {"text": text}
            )
            if not ok2:
                logger.warning("[chat-channel] 飞书发送降级仍失败：%s", msg2)
    except Exception:
        logger.exception("[chat-channel] 飞书发送异常")


class FeishuAdapter:
    """飞书平台 adapter：独占 ``_stop_event`` 以在重启时平滑停止上一代长连接。"""

    provider = "feishu"
    meta = FEISHU_META

    def __init__(self) -> None:
        self._stop_event: threading.Event | None = None

    def probe(self, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        try:
            resp = _post_json(
                "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
                {"app_id": app_id, "app_secret": app_secret},
            )
            data = resp.json()
            if resp.status_code == 200 and data.get("code") == 0:
                return True, None
            detail = data.get("msg") or data.get("message") or f"HTTP {resp.status_code}"
            code = data.get("code")
            return False, f"飞书凭据校验失败：{detail}（code={code}）"[:200]
        except httpx.HTTPError:
            return False, "无法连接开放平台：网络不可达或被代理/防火墙拦截（检查本机网络）"[:200]

    def start_worker(
        self,
        app_id: str,
        app_secret: str,
        epoch: int,
        on_event: Callable[[InboundEvent], None],
        *,
        is_stale: Callable[[], bool],
        on_conn_error: Callable[[str], None],
    ) -> None:
        del on_conn_error  # 飞书长连接内部自重连
        prev_stop = self._stop_event
        my_stop = threading.Event()
        self._stop_event = my_stop
        if prev_stop is not None:
            prev_stop.set()

        try:
            from services.feishu_client import FeishuWsClient

            def _on_message(data) -> None:
                try:
                    if is_stale():
                        my_stop.set()
                        return
                    extracted = extract_feishu_event(data)
                    if extracted is None:
                        return
                    action, text, open_id, message_id = extracted
                    sender = lambda t: send_feishu_message(app_id, app_secret, open_id, t)  # noqa: E731
                    on_event(
                        InboundEvent(
                            provider=self.provider,
                            kind="hint" if action == "hint" else "ok",
                            text=text,
                            reply=sender,
                            message_id=message_id or None,
                            push_target={"open_id": open_id},
                        )
                    )
                except Exception:
                    logger.exception("[chat-channel] 飞书回调异常")

            client = FeishuWsClient(app_id, app_secret, _on_message, stop_event=my_stop)
            logger.info("[chat-channel] 飞书 worker 启动（epoch=%d）", epoch)
            client.start()
            logger.info("[chat-channel] 飞书 worker 已停止（epoch=%d）", epoch)
        except Exception:
            logger.exception("[chat-channel] 飞书 worker 异常退出")

    def push(self, app_id: str, app_secret: str, target: dict, text: str) -> None:
        open_id = target.get("open_id") or ""
        if not open_id:
            logger.info("[chat-channel] 飞书推送跳过：目标未缓存")
            return
        send_feishu_message(app_id, app_secret, open_id, text)

    def reset_state(self) -> None:
        if self._stop_event is not None:
            self._stop_event.set()
        self._stop_event = None
