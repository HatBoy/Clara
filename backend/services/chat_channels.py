"""聊天通讯渠道协调器（2026-10-23 增；2026-12-21 #03 建立 ChannelAdapter seam）。

职责边界（docs/chat-comm.md）：
- 平台协议解析、鉴权、长连接循环、停止信号、互踢防线、扫码票据、会话令牌
  全部封装在 ``services/channel_adapters/`` 的四个独立 ``ChannelAdapter`` 内。
- 本模块只承担 ``ChannelCoordinator`` 的公共编排：
  1. 渠道配置 CRUD 与元数据目录（单一事实源）；
  2. 重启 epoch 代际守卫与 worker daemon 线程生命周期；
  3. 入站公共握手（epoch/关闭拦截 → 消息幂等去重 → 非文本规范提示 →
     缓存推送目标 → 投递主循环执行统一对话轮）；
  4. 草案/拆解/删除卡片纯文本渲染与定时任务推送链分发。

死锁三禁（回调线程 ↔ 主循环，docs/chat-comm.md）：
① 回调内不 ``.result()`` 等待投递 future；② 主循环不 join worker 线程；
③ ``to_thread`` 工作线程内不 ``create_task`` 不碰 asyncio 原语。
"""

import asyncio
from collections import OrderedDict
from collections.abc import Callable, Coroutine, Sequence
from datetime import datetime
import json
import logging
import threading
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import select
from sqlalchemy.orm import Session

from models import ChatChannel
from services.channel_adapters import (
    ChannelAdapter,
    InboundEvent,
    NON_TEXT_HINT,
    default_adapters,
)

logger = logging.getLogger(__name__)

# 消息去重 LRU 容量（防止 SDK 重投同 message_id）
_SEEN_CAP = 512
# 渠道消息与回复的长度闸
_MAX_TEXT = 4000

# 渠道侧无助手可用时的引导文案
_DISABLED_HINT = "AI 功能当前已关闭，请到桌面端「设置 → 智能体」开启后再聊～"
_NO_MODEL_HINT = "还没有激活任何模型，请先到桌面端「设置 → 模型接入」激活模型～"
_NOT_READY_HINT = "日程助手尚未就绪（智能体管道未装配完成），请稍后再试～"
_TURN_ERROR_HINT = "助手这轮开小差了（运行异常），请稍后重试或到桌面端查看详情。"


# —— 纯文本渲染（卡片 / 回复 markdown） ——————————————————————————————————


def render_channel_markdown(text: str, has_cards: bool = False) -> str:
    """回复文本 → 渠道 markdown：4000 字截断 + 尾注；有建议卡时附脚注。"""
    body = text.strip() or "（助手本轮没有文字回复，请到桌面端查看建议卡片）"
    if len(body) > _MAX_TEXT:
        body = body[:_MAX_TEXT] + "…（已截断，完整内容见桌面端）"
    if has_cards:
        body += "\n\n---\n（草案/建议卡可在桌面端查看采纳，或继续对话调整）"
    return body


def _format_card_line(
    idx: int,
    item: dict,
    *,
    unscheduled_label: str = "",
) -> str | None:
    """将单条排期/拆解草案项格式化为渠道纯文本行。"""
    if not isinstance(item, dict):
        return None
    title = str(item.get("title") or "").strip()
    if not title:
        return None
    when = ""
    start = item.get("start")
    if isinstance(start, str) and len(start) >= 16:
        try:
            when = datetime.fromisoformat(start).strftime("%m-%d %H:%M")
        except ValueError:
            pass
    elif unscheduled_label:
        when = unscheduled_label
    dur = item.get("duration")
    if isinstance(dur, int) and dur:
        when += f"（{dur}分钟）"
    return f"{idx}. {title} {when}".rstrip()


def format_split_card_text(
    payload: dict,
    *,
    headline: str | None = None,
    include_rationale: bool = False,
) -> str:
    """将 ``kind="split"`` 草案载荷格式化为渠道文本（对话确认与夜间推送共用单源）。"""
    lines = [
        ln
        for i, it in enumerate(payload.get("items") or [], 1)
        if (ln := _format_card_line(i, it, unscheduled_label="暂无空档·暂入收件箱"))
    ]
    if not lines:
        return ""
    if headline:
        head = f"✂️ {headline}"
    else:
        src_title = str(payload.get("source_title") or "").strip()
        head = f"✂️ 任务拆解草案（原任务：{src_title}）：" if src_title else "✂️ 任务拆解草案："
    parts = [head, "\n".join(lines)]
    if include_rationale and payload.get("rationale"):
        parts.append(f"💡 {payload['rationale']}")
    parts.append(
        "\n回复「确认」替换原任务并写入日历；要调整直接说（如「全排今天」「第 2 步挪到周五上午」）；回复「算了」取消。"
    )
    return "\n".join(parts)


def _channel_cards_text(events: list[dict]) -> str:
    """远程轮建议卡 → 渠道文本化（draft / split / delete 卡）。"""
    parts: list[str] = []
    for e in events:
        if e.get("type") == "draft":
            lines = [
                ln
                for i, d in enumerate(e.get("draft_plan") or [], 1)
                if (ln := _format_card_line(i, d))
            ]
            if lines:
                parts.append(
                    "📋 待确认草案：\n"
                    + "\n".join(lines)
                    + "\n\n回复「确认」写入日历；要调整直接说（如「体检改到下午3点」）；回复「算了」取消。"
                )
        elif e.get("type") == "proposal" and e.get("kind") == "split":
            text = format_split_card_text(e.get("payload") or {})
            if text:
                parts.append(text)
        elif e.get("type") == "proposal" and e.get("kind") == "delete":
            titles = "、".join(
                str(t.get("title") or "").strip()
                for t in (e.get("payload") or {}).get("tasks") or []
                if t.get("title")
            )
            if titles:
                parts.append(
                    f"🗑 待删除：{titles}\n确认要删请回复「确认删除」，回复「算了」保留。"
                )
    return "\n\n".join(parts)[:_MAX_TEXT]


# —— 数据库访问辅助 ————————————————————————————————————————————————————————


def get_channel(db: Session, provider: str) -> ChatChannel | None:
    return db.execute(
        select(ChatChannel).where(ChatChannel.provider == provider)
    ).scalar_one_or_none()


def _write_probe_result(db: Session, row: ChatChannel, ok: bool, error: str | None) -> None:
    row.conn_ok = ok
    row.conn_error = error
    row.conn_at = datetime.now()
    db.commit()


def _mark_channel_conn_db(provider: str, reason: str) -> None:
    """worker 侧终态连接状态回写（短事务直写，异常只记日志）。"""
    try:
        from database import SessionLocal

        with SessionLocal() as db:
            row = get_channel(db, provider)
            if row is not None:
                row.conn_ok = False
                row.conn_error = reason[:200]
                row.conn_at = datetime.now()
                db.commit()
    except Exception:
        logger.exception("[chat-channel] %s 连接状态回写失败", provider)


def _append_user_sync(provider: str, text: str, message_id: str | None = None) -> bool:
    """远程轮段1：用户消息即时落库（带 message_id 时走持久幂等认领）。"""
    from database import SessionLocal
    from services import ai_data

    with SessionLocal() as db:
        if message_id:
            from sqlalchemy.dialects.sqlite import insert
            from models import Message

            key = str(uuid5(NAMESPACE_URL, f"clara:inbound:{provider}:{message_id}"))
            row = db.execute(
                insert(Message)
                .values(id=key, role="user", content=text, source=provider)
                .on_conflict_do_nothing(index_elements=[Message.id])
            )
            db.commit()
            if not row.rowcount:
                return False
        else:
            ai_data.append_message(db, role="user", content=text, source=provider)
        logger.info("[chat-channel] %s 新对话轮：%s", provider, text[:60])
        return True


def _run_turn_sync(provider: str, text: str, graph) -> tuple[list[dict], str]:
    """远程轮段2主体（to_thread 工作线程跑；非流式 invoke + finalize）。"""
    from database import SessionLocal
    from services import chat_turn

    with SessionLocal() as db:
        state = chat_turn.build_initial_state(db, text)
        final = graph().invoke(state)
        events = chat_turn.finalize_turn(db, final, source=provider)
        reply_text = next(
            (e.get("content") for e in events if e.get("type") == "reply"), ""
        )
        return events, reply_text


async def _execute_incoming_turn(
    provider: str,
    text: str,
    reply: Callable[[str], None],
    *,
    message_id: str | None = None,
) -> None:
    """远程渠道消息 → 对话轮（快查三连 → 串行锁落库与 invoke → 回发与同步广播）。"""
    from database import SessionLocal
    from services import chat_turn, workflows
    from services.llm import check_ai

    with SessionLocal() as db:
        gate = check_ai(db)
        if gate is not None:
            hint = _DISABLED_HINT if gate.reason == "disabled" else _NO_MODEL_HINT
            await asyncio.to_thread(reply, hint)
            return
    try:
        graph = chat_turn.load_graph()
    except (ImportError, AttributeError):
        await asyncio.to_thread(reply, _NOT_READY_HINT)
        return

    async with chat_turn.get_turn_lock():
        try:
            if not await asyncio.to_thread(_append_user_sync, provider, text, message_id):
                return
            workflows.broadcast({"type": "chat_sync", "provider": provider})
            events, reply_text = await asyncio.to_thread(
                _run_turn_sync, provider, text, graph
            )
        except Exception:
            logger.exception("[chat-channel] %s 轮次异常（输入：%s）", provider, text[:50])
            await asyncio.to_thread(reply, _TURN_ERROR_HINT)
            return

    cards_text = _channel_cards_text(events)
    has_cards = any(e.get("type") in ("draft", "proposal", "applied") for e in events)
    body = render_channel_markdown(reply_text, has_cards and not cards_text)
    if cards_text:
        body = f"{body}\n\n{cards_text}" if reply_text.strip() else cards_text
    await asyncio.to_thread(reply, body)

    sync_payload: dict = {"type": "chat_sync", "provider": provider}
    if any(e.get("type") == "applied" for e in events):
        sync_payload["tasks_changed"] = True
    workflows.broadcast(sync_payload)
    chat_turn.schedule_compaction()


# —— 渠道协调器（deep module） ————————————————————————————————————————————


class ChannelCoordinator:
    """聊天通讯渠道协调器：封装目录、epoch 守卫、去重、入站公共握手与推送分发。"""

    def __init__(
        self,
        adapters: Sequence[ChannelAdapter],
        *,
        turn_handler: Callable[..., Coroutine[Any, Any, None]] | None = None,
        push_target_writer: Callable[[str, dict], None] | None = None,
        conn_error_marker: Callable[[str, str], None] | None = None,
    ) -> None:
        self._adapters: dict[str, ChannelAdapter] = {a.provider: a for a in adapters}
        self._catalog: list[dict] = [a.meta for a in adapters]
        self._turn_handler = turn_handler
        self._push_target_writer = push_target_writer
        self._conn_error_marker = conn_error_marker or _mark_channel_conn_db

        self._main_loop: asyncio.AbstractEventLoop | None = None
        self._closing = False
        self._epoch = 0
        self._seen: OrderedDict[tuple[str, str], None] = OrderedDict()
        self._seen_lock = threading.Lock()
        self._push_targets: dict[str, str] = {}

    @property
    def catalog(self) -> list[dict]:
        return self._catalog

    @property
    def epoch(self) -> int:
        return self._epoch

    def adapter(self, provider: str) -> ChannelAdapter | None:
        return self._adapters.get(provider)

    def meta_of(self, provider: str) -> dict:
        adapter = self._adapters.get(provider)
        if adapter is not None:
            return adapter.meta
        return {
            "provider": provider,
            "name": provider,
            "desc": "",
            "setup_url": None,
            "placeholder": True,
        }

    def row_to_out(self, row: ChatChannel | None, meta: dict) -> dict:
        return {
            "provider": meta["provider"],
            "name": meta["name"],
            "desc": meta["desc"],
            "setup_url": meta["setup_url"],
            "placeholder": meta["placeholder"],
            "configured": bool(row and row.app_id and row.app_secret),
            "app_id": row.app_id if row and not meta.get("qr_only") else None,
            "enabled": row.enabled if row else False,
            "push_enabled": row.push_enabled if row else False,
            "push_ready": bool(row.push_target) if row else False,
            "conn_ok": row.conn_ok if row else None,
            "conn_error": row.conn_error if row else None,
            "conn_at": row.conn_at if row else None,
        }

    def probe(self, provider: str, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        adapter = self._adapters.get(provider)
        if adapter is None:
            return False, f"未知渠道：{provider}"
        return adapter.probe(app_id, app_secret)

    def dedup(self, message_id: str, *, provider: str = "") -> bool:
        """首见放行 True，重投 False；空 message_id 直接放行且不占位。"""
        if not message_id:
            return True
        key = (provider, message_id)
        with self._seen_lock:
            if key in self._seen:
                self._seen.move_to_end(key)
                return False
            self._seen[key] = None
            while len(self._seen) > _SEEN_CAP:
                self._seen.popitem(last=False)
            return True

    def save_push_target(self, provider: str, target: dict) -> None:
        """缓存推送目标（相同 JSON 串命中内存缓存短路跳过写库）。"""
        if not target:
            return
        encoded = json.dumps(target, ensure_ascii=False)
        if self._push_targets.get(provider) == encoded:
            return
        if self._push_target_writer is not None:
            self._push_target_writer(provider, target)
            self._push_targets[provider] = encoded
            return
        try:
            from database import SessionLocal

            with SessionLocal() as db:
                row = get_channel(db, provider)
                if row is not None:
                    row.push_target = encoded
                    db.commit()
            self._push_targets[provider] = encoded
        except Exception:
            logger.warning("[chat-channel] %s 推送目标缓存失败", provider, exc_info=True)

    def is_stale(self, epoch: int) -> bool:
        return self._closing or epoch != self._epoch

    async def handle_incoming(
        self,
        provider: str,
        text: str,
        reply: Callable[[str], None],
        epoch: int | None = None,
        message_id: str | None = None,
    ) -> None:
        if epoch is not None and epoch != self._epoch:
            return
        if self._turn_handler is not None:
            await self._turn_handler(provider, text, reply, epoch=epoch, message_id=message_id)
            return
        await _execute_incoming_turn(provider, text, reply, message_id=message_id)

    def deliver(
        self,
        provider: str,
        text: str,
        reply: Callable[[str], None],
        epoch: int,
        message_id: str | None = None,
    ) -> None:
        """回调线程 → 主事件循环非阻塞投递（死锁三禁①：不等待 future）。"""
        if self._closing or epoch != self._epoch or self._main_loop is None:
            return
        try:
            asyncio.run_coroutine_threadsafe(
                self.handle_incoming(provider, text, reply, epoch=epoch, message_id=message_id),
                self._main_loop,
            )
        except RuntimeError:
            logger.warning("[chat-channel] 主循环不可用，%s 消息丢弃", provider)

    def dispatch_inbound(self, event: InboundEvent, epoch: int) -> bool:
        """统一入站公共握手：epoch/关闭拦截 → 去重 → 非文本提示 → 存目标 → 投递。"""
        if self.is_stale(epoch):
            return False
        if not self.dedup(event.message_id or "", provider=event.provider):
            return False
        if event.kind == "hint":
            sender = event.reply_hint or event.reply
            sender(NON_TEXT_HINT)
            return True
        text = (event.text or "").strip()
        if not text:
            return False
        if event.push_target:
            self.save_push_target(event.provider, event.push_target)
        self.deliver(event.provider, text[:_MAX_TEXT], event.reply, epoch, event.message_id)
        return True

    def notify_config_changed(self) -> None:
        if self._main_loop is not None and not self._closing:
            self.restart_workers()

    def restart_workers(self) -> None:
        """全量重启：epoch+1（旧 worker 失活）→ 读 enabled 行拉起对应 adapter 线程。"""
        self._epoch += 1
        current_epoch = self._epoch
        from database import SessionLocal

        with SessionLocal() as db:
            rows = db.execute(select(ChatChannel).where(ChatChannel.enabled)).scalars().all()
        for row in rows:
            adapter = self._adapters.get(row.provider)
            if adapter is None or not row.app_id or not row.app_secret:
                continue
            threading.Thread(
                target=adapter.start_worker,
                name=f"chat-channel-{row.provider}",
                args=(
                    row.app_id,
                    row.app_secret,
                    current_epoch,
                    lambda ev, ep=current_epoch: self.dispatch_inbound(ev, ep),
                ),
                kwargs={
                    "is_stale": lambda ep=current_epoch: self.is_stale(ep),
                    "on_conn_error": lambda reason, p=row.provider: self._conn_error_marker(p, reason),
                },
                daemon=True,
            ).start()
        if rows:
            logger.info(
                "[chat-channel] worker 全量重启：%s（epoch=%d）",
                "、".join(r.provider for r in rows),
                current_epoch,
            )

    def push_to_channels(
        self,
        text: str,
        *,
        rows: Sequence[tuple[str, str, str, str | None]] | None = None,
    ) -> None:
        """定时任务主动推送入口：遍历 ``push_enabled=True`` 行并分发至对应 adapter。"""
        text = text[:_MAX_TEXT]
        if rows is None:
            from database import SessionLocal

            loaded: list[tuple[str, str, str, str | None]] = []
            try:
                with SessionLocal() as db:
                    for row in db.execute(
                        select(ChatChannel).where(ChatChannel.push_enabled.is_(True))
                    ).scalars():
                        loaded.append((row.provider, row.app_id, row.app_secret, row.push_target))
            except Exception:
                logger.warning("[chat-channel] 推送行读取失败", exc_info=True)
                return
            rows = loaded

        for provider, app_id, app_secret, target_raw in rows:
            adapter = self._adapters.get(provider)
            if adapter is None:
                continue
            try:
                adapter.push(app_id, app_secret, json.loads(target_raw or "{}"), text)
            except Exception:
                logger.warning("[chat-channel] %s 推送失败", provider, exc_info=True)

    async def start_all(self) -> None:
        self._main_loop = asyncio.get_running_loop()
        self.restart_workers()

    def shutdown(self) -> None:
        self._closing = True

    def invalidate(self) -> None:
        self.notify_config_changed()

    def reset(self) -> None:
        self._epoch = 0
        self._closing = False
        self._main_loop = None
        self._push_targets.clear()
        with self._seen_lock:
            self._seen.clear()
        for adapter in self._adapters.values():
            adapter.reset_state()


# —— 默认生产协调器与模块级薄门面 ————————————————————————————————————

_coordinator = ChannelCoordinator(default_adapters())
CHANNEL_CATALOG: list[dict] = _coordinator.catalog


def probe_channel(provider: str, app_id: str, app_secret: str) -> tuple[bool, str | None]:
    return _coordinator.probe(provider, app_id, app_secret)


def describe_channel(db: Session, provider: str) -> dict:
    return _coordinator.row_to_out(get_channel(db, provider), _coordinator.meta_of(provider))


def list_channels(db: Session) -> list[dict]:
    rows = {r.provider: r for r in db.execute(select(ChatChannel)).scalars()}
    return [_coordinator.row_to_out(rows.get(m["provider"]), m) for m in CHANNEL_CATALOG]


def upsert_channel(
    db: Session, provider: str, app_id: str, app_secret: str
) -> tuple[ChatChannel, bool]:
    """保存/更新凭据并立即探测。ValueError → 422 由 router 翻译。"""
    adapter = _coordinator.adapter(provider)
    if adapter is None or adapter.meta.get("placeholder"):
        raise ValueError(f"未知渠道：{provider}")
    if adapter.meta.get("qr_only"):
        raise ValueError(f"{adapter.meta['name']}为扫码接入，无需粘贴凭据（点击卡片上的扫码按钮）")
    row = get_channel(db, provider)
    secret = app_secret.strip()
    if row is None:
        if not app_id.strip() or not secret:
            raise ValueError("App ID 与 App Secret 均不能为空")
        row = ChatChannel(provider=provider, app_id=app_id.strip(), app_secret=secret)
        db.add(row)
    else:
        if not app_id.strip():
            raise ValueError("App ID 不能为空")
        if app_id.strip() != row.app_id and not secret:
            raise ValueError("更换应用身份需要重新填写凭证")
        row.app_id = app_id.strip()
        if secret:
            row.app_secret = secret
    db.commit()
    ok, error = probe_channel(provider, row.app_id, row.app_secret)
    _write_probe_result(db, row, ok, error)
    logger.info("[chat-channel] %s 凭据已保存，探测%s", provider, "通过" if ok else f"失败：{error}")
    _coordinator.notify_config_changed()
    return row, ok


def test_channel(db: Session, provider: str) -> tuple[ChatChannel, bool]:
    """「测试」按钮：对已存凭据重新探测并回写。未配置由 router 翻 404。"""
    row = get_channel(db, provider)
    if row is None:
        raise LookupError(provider)
    ok, error = probe_channel(provider, row.app_id, row.app_secret)
    _write_probe_result(db, row, ok, error)
    _coordinator.notify_config_changed()
    return row, ok


def set_enabled(db: Session, provider: str, enabled: bool) -> ChatChannel:
    """启停（False = worker 不监听该渠道；行保留凭据与探测史）。"""
    row = get_channel(db, provider)
    if row is None:
        raise LookupError(provider)
    row.enabled = enabled
    db.commit()
    logger.info("[chat-channel] %s 已%s", provider, "启用" if enabled else "停用")
    _coordinator.notify_config_changed()
    return row


def set_push_enabled(db: Session, provider: str, enabled: bool) -> ChatChannel:
    """定时任务推送开关（与监听启停正交，不重启 worker）。"""
    row = get_channel(db, provider)
    if row is None:
        raise LookupError(provider)
    row.push_enabled = enabled
    db.commit()
    logger.info("[chat-channel] %s 推送已%s", provider, "开启" if enabled else "关闭")
    return row


def delete_channel(db: Session, provider: str) -> None:
    """删除接入（硬删，无业务数据引用）。"""
    row = get_channel(db, provider)
    if row is None:
        raise LookupError(provider)
    db.delete(row)
    db.commit()
    logger.info("[chat-channel] %s 接入已删除", provider)
    _coordinator.notify_config_changed()


def _wechat_adapter():
    from services.channel_adapters.wechat import WechatAdapter

    adapter = _coordinator.adapter("wechat")
    if not isinstance(adapter, WechatAdapter):
        raise ValueError("微信渠道未注册")
    return adapter


def start_wechat_login() -> dict:
    """发起微信扫码登录（委托 WechatAdapter）。"""
    return _wechat_adapter().start_login()


def poll_wechat_login(
    db: Session, ticket: str, verify_code: str | None = None
) -> dict:
    """轮询微信扫码状态；confirmed 时落库凭据并触发重启。"""
    result = _wechat_adapter().poll_login(ticket, verify_code)
    if result.get("status") != "confirmed":
        return result
    token, baseurl = result["token"], result["baseurl"]
    row = get_channel(db, "wechat")
    if row is None:
        row = ChatChannel(provider="wechat", app_id=token, app_secret=baseurl)
        db.add(row)
    else:
        row.app_id, row.app_secret = token, baseurl
    row.enabled = True
    row.conn_ok = True
    row.conn_error = None
    row.conn_at = datetime.now()
    db.commit()
    logger.info("[chat-channel] 微信扫码登录成功，token 已落库")
    _coordinator.notify_config_changed()
    return {"status": "confirmed"}


async def handle_incoming(
    provider: str,
    text: str,
    reply: Callable[[str], None],
    epoch: int | None = None,
    message_id: str | None = None,
) -> None:
    await _coordinator.handle_incoming(provider, text, reply, epoch=epoch, message_id=message_id)


def push_to_channels(text: str) -> None:
    _coordinator.push_to_channels(text)


async def start_all() -> None:
    await _coordinator.start_all()


def shutdown() -> None:
    _coordinator.shutdown()


def invalidate() -> None:
    _coordinator.invalidate()


def _reset_for_tests() -> None:
    """测试间清协调器与四平台 adapter 内存态（conftest autouse 调用）。"""
    _coordinator.reset()
    from services.channel_adapters.wechat import WechatAdapter

    wechat = _coordinator.adapter("wechat")
    if isinstance(wechat, WechatAdapter):
        wechat._persist_state = False
