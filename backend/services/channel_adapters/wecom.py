"""企业微信渠道 adapter（wecom-aibot-python-sdk WSClient 手动 loop + 互踢防线）。"""

import asyncio
from collections.abc import Callable
import logging
import time

from services.channel_adapters.base import InboundEvent, drain_stopped_loop

logger = logging.getLogger(__name__)

_PROBE_TIMEOUT = 10.0

WECOM_META: dict = {
    "provider": "wecom",
    "name": "企业微信",
    "desc": "智能机器人 API 模式长连接，收发消息",
    "setup_url": "https://developer.work.weixin.qq.com/document/path/101463",
    "placeholder": False,
}


def extract_wecom_frame(frame: dict) -> tuple[str, str | None, dict, str, str] | None:
    """企微智能机器人回调帧 → ``(动作, 文本, 原帧, msgid, userid)``。

    纯字典解析（不含去重）：字段照官方文档 101463 + aibot 1.0.2 实装核验。
    """
    body = frame.get("body") or {}
    if body.get("chattype") != "single":
        return None  # 仅单聊，群聊不响应
    if body.get("compat_info") is not None:
        return None  # 智能助理等非普通用户消息
    msgid = body.get("msgid", "") or ""
    userid = (body.get("from") or {}).get("userid") or ""
    if body.get("msgtype") != "text":
        return ("hint", None, frame, msgid, userid)
    text = ((body.get("text") or {}).get("content") or "").strip()
    if not text:
        return None
    return ("ok", text, frame, msgid, userid)


def make_wecom_reply(client, loop, frame) -> Callable[[str], None]:
    """构造同步 reply 闭包（由 handle_incoming 在 to_thread 工作线程调用）。"""

    def reply(text: str) -> None:
        async def _send() -> None:
            await client.reply(
                frame, {"msgtype": "markdown", "markdown": {"content": text[:20000]}}
            )

        try:
            asyncio.run_coroutine_threadsafe(_send(), loop).result(timeout=15)
        except Exception:
            logger.exception("[chat-channel] 企微回帖异常")

    return reply


def _wecom_probe(bot_id: str, secret: str) -> tuple[bool, str | None]:
    """企微智能机器人凭据探测：WSClient 建连 + aibot_subscribe 认证一次。"""
    state: dict = {}

    async def _run() -> None:
        from aibot import WSClient, WSClientOptions

        done = asyncio.Event()

        def _on_authenticated() -> None:
            state["ok"] = True
            done.set()

        def _on_error(err: Exception) -> None:
            if "ok" not in state:
                state["error"] = str(err)
                done.set()

        client = WSClient(WSClientOptions(bot_id=bot_id, secret=secret))
        client.on("authenticated", _on_authenticated)
        client.on("error", _on_error)
        try:
            await asyncio.wait_for(client.connect(), timeout=_PROBE_TIMEOUT)
            await asyncio.wait_for(done.wait(), timeout=_PROBE_TIMEOUT)
        finally:
            try:
                client.disconnect()
                await asyncio.sleep(0.2)
            except Exception:
                pass

    try:
        asyncio.run(_run())
    except Exception:
        return False, "无法连接企业微信：网络不可达或被代理/防火墙拦截（检查本机网络）"[:200]
    if state.get("ok"):
        return True, None
    return False, f"企业微信凭据校验失败：{state.get('error') or '认证超时'}"[:200]


class WecomAdapter:
    """企业微信平台 adapter：独占 ``_prev`` 在线连接引用以实现互踢防线与推送复用。"""

    provider = "wecom"
    meta = WECOM_META

    def __init__(self) -> None:
        self._prev: tuple | None = None

    def probe(self, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        return _wecom_probe(app_id, app_secret)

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
        del is_stale  # 企微由协调器在 on_event 中拦截旧代消息
        prev = self._prev
        self._prev = None
        if prev is not None:
            prev_client, prev_loop = prev
            try:
                prev_loop.call_soon_threadsafe(prev_client.disconnect)
            except RuntimeError:
                pass  # 旧 loop 已随旧线程收尾，无需断
            time.sleep(1.0)

        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        my_client = None
        try:
            from aibot import WSClient, WSClientOptions

            def _on_message(frame: dict) -> None:
                try:
                    extracted = extract_wecom_frame(frame)
                    if extracted is None:
                        return
                    action, text, cb, msgid, userid = extracted
                    reply_fn = make_wecom_reply(my_client, loop, cb)

                    def _reply_hint(hint_text: str) -> None:
                        # hint 在 SDK loop 线程内必须 ensure_future，禁止 .result() 自等死锁
                        async def _hint() -> None:
                            try:
                                await my_client.reply(
                                    cb,
                                    {
                                        "msgtype": "markdown",
                                        "markdown": {"content": hint_text},
                                    },
                                )
                            except Exception:
                                logger.warning("[chat-channel] 企微 hint 回复失败", exc_info=True)

                        asyncio.ensure_future(_hint())

                    on_event(
                        InboundEvent(
                            provider=self.provider,
                            kind="hint" if action == "hint" else "ok",
                            text=text,
                            reply=reply_fn,
                            reply_hint=_reply_hint,
                            message_id=msgid or None,
                            push_target={"userid": userid} if userid else None,
                        )
                    )
                except Exception:
                    logger.exception("[chat-channel] 企微回调异常")

            def _on_error(err: Exception) -> None:
                msg = str(err)
                logger.warning("[chat-channel] 企微连接错误（epoch=%d）：%s", epoch, msg)
                if "Authentication failed" in msg or "Max reconnect" in msg:
                    on_conn_error(f"企业微信连接失效：{msg}")
                    try:
                        my_client.disconnect()
                        loop.call_later(0.5, loop.stop)
                    except Exception:
                        loop.stop()

            client = WSClient(WSClientOptions(bot_id=app_id, secret=app_secret))
            my_client = client
            self._prev = (client, loop)
            client.on("message", _on_message)
            client.on("error", _on_error)
            logger.info("[chat-channel] 企微 worker 启动（epoch=%d）", epoch)
            loop.run_until_complete(client.connect())
            loop.run_forever()
        except Exception:
            logger.exception("[chat-channel] 企微 worker 异常退出")
        finally:
            if self._prev is not None and self._prev[0] is my_client:
                self._prev = None
            try:
                if my_client is not None:
                    my_client.disconnect()
            except Exception:
                pass
            drain_stopped_loop(loop)

    def push_message(self, bot_id: str, secret: str, userid: str, text: str) -> None:
        """企微主动推送：优先复用在线 worker 长连接，不在线则独立短连发完即断。"""
        prev = self._prev
        if prev is not None:
            client, loop = prev

            async def _send_on(c) -> None:
                await c.send_message(
                    userid, {"msgtype": "markdown", "markdown": {"content": text}}
                )

            try:
                asyncio.run_coroutine_threadsafe(_send_on(client), loop).result(timeout=30)
                return
            except Exception:
                logger.warning(
                    "[chat-channel] 企微推送走在线连接失败，改独立短连", exc_info=True
                )
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            from aibot import WSClient, WSClientOptions

            async def _run() -> None:
                client = WSClient(WSClientOptions(bot_id=bot_id, secret=secret))
                await client.connect()
                await client.send_message(
                    userid, {"msgtype": "markdown", "markdown": {"content": text}}
                )
                await client.disconnect()

            loop.run_until_complete(_run())
        except Exception:
            logger.exception("[chat-channel] 企微推送失败")
        finally:
            drain_stopped_loop(loop)

    def push(self, app_id: str, app_secret: str, target: dict, text: str) -> None:
        userid = target.get("userid") or ""
        if not userid:
            logger.info("[chat-channel] 企微推送跳过：目标未缓存")
            return
        self.push_message(app_id, app_secret, userid, text)

    def reset_state(self) -> None:
        self._prev = None
