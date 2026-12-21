"""钉钉渠道 adapter（dingtalk-stream 长连接 + oToMessages/batchSend 主动推送）。"""

import asyncio
from collections.abc import Callable
import json
import logging

import httpx

from services.channel_adapters.base import InboundEvent

logger = logging.getLogger(__name__)

_PROBE_TIMEOUT = 10.0

DINGTALK_META: dict = {
    "provider": "dingtalk",
    "name": "钉钉",
    "desc": "企业内部应用机器人，Stream 模式收发消息",
    "setup_url": "https://open.dingtalk.com/document/orgapp/the-creation-and-acquisition-of-the-corporate-internal-app",
    "placeholder": False,
}


def _post_json(url: str, payload: dict) -> httpx.Response:
    """同步 POST JSON（直连不走环境代理，独立成函数供单测替身打桩）。"""
    with httpx.Client(trust_env=False, timeout=_PROBE_TIMEOUT) as client:
        return client.post(url, json=payload)


def extract_dingtalk_message(msg) -> tuple[str, str | None, str, str, str] | None:
    """ChatbotMessage → ``(动作, 文本, session_webhook, message_id, staff_id)``。

    纯属性解析（不含去重）：字段名以 SDK 1.x 实测 snake_case 为准。
    """
    if getattr(msg, "conversation_type", "") != "1":
        return None  # "1" = 单聊，群聊不响应
    mtype = (getattr(msg, "message_type", "") or "").lower()
    webhook = getattr(msg, "session_webhook", "") or ""
    message_id = getattr(msg, "message_id", "") or ""
    staff_id = getattr(msg, "sender_staff_id", "") or ""
    if mtype and mtype != "text":
        return ("hint", None, webhook, message_id, staff_id) if webhook else None
    text = (getattr(getattr(msg, "text", None), "content", "") or "").strip()
    if not text or not webhook:
        return None
    return ("ok", text, webhook, message_id, staff_id)


def send_dingtalk_reply(session_webhook: str, text: str) -> None:
    """session_webhook 回帖（httpx 直连，90 分钟有效期内够用）。"""
    try:
        with httpx.Client(trust_env=False, timeout=15) as client:
            resp = client.post(
                session_webhook,
                json={
                    "msgtype": "markdown",
                    "markdown": {"title": "日程助手", "text": text},
                },
            )
            data = resp.json()
            if data.get("errcode") not in (0, None):
                logger.warning("[chat-channel] 钉钉回帖失败：%s", data)
    except Exception:
        logger.exception("[chat-channel] 钉钉回帖异常")


def push_dingtalk_message(app_id: str, app_secret: str, staff_id: str, text: str) -> None:
    """钉钉主动推送：换 accessToken → oToMessages/batchSend 单聊推送。"""
    try:
        with httpx.Client(trust_env=False, timeout=15) as client:
            resp = client.post(
                "https://api.dingtalk.com/v1.0-0.0/oauth2/accessToken",
                json={"appKey": app_id, "appSecret": app_secret},
            )
            access_token = resp.json().get("accessToken") or ""
            if not access_token:
                logger.warning("[chat-channel] 钉钉 accessToken 获取失败：%s", resp.text[:200])
                return
            resp = client.post(
                "https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend",
                headers={"x-acs-dingtalk-access-token": access_token},
                json={
                    "robotCode": app_id,
                    "userIds": [staff_id],
                    "msgKey": "sampleMarkdown",
                    "msgParam": json.dumps(
                        {"title": "日程助手", "text": text}, ensure_ascii=False
                    ),
                },
            )
            if not resp.is_success:
                logger.warning(
                    "[chat-channel] 钉钉推送失败：HTTP %s %s",
                    resp.status_code,
                    resp.text[:200],
                )
    except Exception:
        logger.exception("[chat-channel] 钉钉推送异常")


class DingtalkAdapter:
    """钉钉平台 adapter（无跨线程运行态）。"""

    provider = "dingtalk"
    meta = DINGTALK_META

    def probe(self, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        try:
            resp = _post_json(
                "https://oapi.dingtalk.com/v1.0/getAccessToken",
                {"appKey": app_id, "appSecret": app_secret},
            )
            data = resp.json()
            if resp.status_code == 200 and data.get("accessToken"):
                return True, None
            detail = data.get("message") or data.get("msg") or f"HTTP {resp.status_code}"
            code = data.get("code", "")
            return False, f"钉钉凭据校验失败：{detail}（{code}）"[:200]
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
        del is_stale, on_conn_error  # 钉钉由协调器在 on_event 中做 epoch 拦截，SDK 自重连
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            from dingtalk_stream import ChatbotMessage, Credential, DingTalkStreamClient

            async def _on_message(_session, message: ChatbotMessage) -> None:
                try:
                    extracted = extract_dingtalk_message(message)
                    if extracted is None:
                        return
                    action, text, webhook, message_id, staff_id = extracted
                    sender = lambda t: send_dingtalk_reply(webhook, t)  # noqa: E731
                    on_event(
                        InboundEvent(
                            provider=self.provider,
                            kind="hint" if action == "hint" else "ok",
                            text=text,
                            reply=sender,
                            message_id=message_id or None,
                            push_target={"staff_id": staff_id} if staff_id else None,
                        )
                    )
                except Exception:
                    logger.exception("[chat-channel] 钉钉回调异常")

            client = DingTalkStreamClient(Credential(app_id, app_secret))
            client.register_callback_handler(ChatbotMessage.TOPIC, _on_message)
            logger.info("[chat-channel] 钉钉 worker 启动（epoch=%d）", epoch)
            loop.run_until_complete(client.start_forever())
        except Exception:
            logger.exception("[chat-channel] 钉钉 worker 异常退出")
        finally:
            loop.close()

    def push(self, app_id: str, app_secret: str, target: dict, text: str) -> None:
        staff_id = target.get("staff_id") or ""
        if not staff_id:
            logger.info("[chat-channel] 钉钉推送跳过：目标未缓存")
            return
        push_dingtalk_message(app_id, app_secret, staff_id, text)

    def reset_state(self) -> None:
        return None
