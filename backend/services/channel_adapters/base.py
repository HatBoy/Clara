"""聊天通讯渠道 adapter seam（#03）。

统一的 ``ChannelAdapter`` 协议将飞书 / 钉钉 / 企微 / 微信四个生产平台的
协议解析、鉴权、长连接循环、主动推送与运行态全部隔离在各自 adapter 内；
协调器 ``services.chat_channels.ChannelCoordinator`` 只负责配置持久化、
epoch 守卫、入站公共握手与去重、统一对话轮调用以及定时推送链分发。
"""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, Protocol

NON_TEXT_HINT = "暂只支持文字消息～请用文字和我说。"


@dataclass(slots=True)
class InboundEvent:
    """adapter 解析平台原始事件/帧后向协调器投递的规范入站事件。

    - ``kind == "ok"``：单聊文本消息，交协调器统一保存推送目标并投递对话轮。
    - ``kind == "hint"``：单聊非文本消息，交协调器统一回发 ``NON_TEXT_HINT``。
    - 群聊、自回环、BOT 回显、非消息事件、缺少发送目标等由 adapter 直接静默忽略。

    ``reply_hint`` 供回调线程须非阻塞发送提示的平台使用（例如企微在 SDK loop 线程内
    必须 ``ensure_future`` 避免自等死锁）；未提供时协调器回退使用 ``reply``。
    """

    provider: str
    kind: Literal["ok", "hint"]
    reply: Callable[[str], None]
    text: str | None = None
    message_id: str | None = None
    push_target: dict | None = None
    reply_hint: Callable[[str], None] | None = None


class ChannelAdapter(Protocol):
    """单一聊天通讯平台的标准 adapter 契约。"""

    provider: str
    meta: dict

    def probe(self, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        """探测凭据有效性（纯网络调用，不碰库）。返回 ``(ok, 中文错误摘要)``。"""
        ...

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
        """在协调器拉起的 daemon 线程中运行平台长连接或长轮询循环。"""
        ...

    def push(self, app_id: str, app_secret: str, target: dict, text: str) -> None:
        """主动向缓存目标推送消息（定时简报/预警，尽力而为不抛）。"""
        ...

    def reset_state(self) -> None:
        """清理平台专有内存运行态（停止事件、前次连接、扫码票据、会话令牌等）。"""
        ...


def drain_stopped_loop(loop: asyncio.AbstractEventLoop | None) -> None:
    """已 stop 的事件循环标准收尾（asyncio.run 同款序列）：cancel 全部 task →
    gather 让 finally 落地（ws 关闭 / SDK 缓存 cron 取消）→ close。"""
    if loop is None:
        return
    try:
        pending = [t for t in asyncio.all_tasks(loop) if not t.done()]
        for task in pending:
            task.cancel()
        if pending:
            loop.run_until_complete(
                asyncio.wait_for(asyncio.gather(*pending, return_exceptions=True), 5)
            )
    except Exception:
        pass
    finally:
        loop.close()
