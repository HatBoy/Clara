"""聊天通讯渠道 adapter 包。"""

from services.channel_adapters.base import (
    ChannelAdapter,
    InboundEvent,
    NON_TEXT_HINT,
    drain_stopped_loop,
)
from services.channel_adapters.dingtalk import DingtalkAdapter
from services.channel_adapters.feishu import FeishuAdapter
from services.channel_adapters.wechat import WechatAdapter
from services.channel_adapters.wecom import WecomAdapter


def default_adapters() -> list[ChannelAdapter]:
    """按展示顺序返回四个生产平台 adapter 实例。"""
    return [
        FeishuAdapter(),
        DingtalkAdapter(),
        WecomAdapter(),
        WechatAdapter(),
    ]


__all__ = [
    "ChannelAdapter",
    "InboundEvent",
    "NON_TEXT_HINT",
    "drain_stopped_loop",
    "default_adapters",
    "FeishuAdapter",
    "DingtalkAdapter",
    "WecomAdapter",
    "WechatAdapter",
]
