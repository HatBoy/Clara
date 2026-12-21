"""个人微信渠道 adapter（官方 ClawBot 插件 iLink 协议，纯同步 httpx 长轮询）。"""

import base64
from collections.abc import Callable
import hashlib
import json
import logging
import os
import re
import struct
import threading
import time
from urllib.parse import quote
from uuid import uuid4

import httpx

from services.channel_adapters.base import InboundEvent

logger = logging.getLogger(__name__)

_PROBE_TIMEOUT = 10.0
ILINK_BASE = "https://ilinkai.weixin.qq.com"
_ILINK_CHANNEL_VERSION = "2.0.0"
_ILINK_CLIENT_VERSION = str(2 << 16)
_LOGIN_TTL = 300.0
_WECHAT_STATE_FILE = "chat_channel_state.json"
WECHAT_TOKEN_TTL_S = 24 * 3600

WECHAT_META: dict = {
    "provider": "wechat",
    "name": "微信",
    "desc": "官方 ClawBot 插件，扫码授权接入个人微信",
    "setup_url": "https://docs.openclaw.ai/zh-CN/channels/wechat",
    "placeholder": False,
    "qr_only": True,
}

# 回复轻清洗表（微信不渲染 markdown——符号级去标记保文本，顺序敏感）
_MD_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"```[a-zA-Z0-9_-]*\n?"), ""),
    (re.compile(r"`([^`\n]+)`"), r"\1"),
    (re.compile(r"(\*\*|__)(.+?)\1"), r"\2"),
    (re.compile(r"(\*|_)([^*\n_]+)\1"), r"\2"),
    (re.compile(r"~~(.+?)~~"), r"\1"),
    (re.compile(r"^#{1,6}\s+", re.M), ""),
    (re.compile(r"^\s*[-*+]\s+", re.M), "· "),
    (re.compile(r"^\s*\d+\.\s+", re.M), ""),
    (re.compile(r"^\s*\|?[:\-\s|]+\|?\s*$", re.M), ""),
    (re.compile(r"\s*\|\s*"), " "),
]


def strip_markdown(text: str) -> str:
    """渠道 markdown → 微信纯文本（render_channel_markdown 的反向伴生）。"""
    for pat, repl in _MD_PATTERNS:
        text = pat.sub(repl, text)
    return text


def _ilink_headers(token: str | None = None) -> dict[str, str]:
    base = {"iLink-App-Id": "bot", "iLink-App-ClientVersion": _ILINK_CLIENT_VERSION}
    if token is None:
        return base
    uin = base64.b64encode(str(struct.unpack(">I", os.urandom(4))[0]).encode()).decode()
    return {
        **base,
        "Content-Type": "application/json",
        "AuthorizationType": "ilink_bot_token",
        "Authorization": f"Bearer {token}",
        "X-WECHAT-UIN": uin,
    }


def _ilink_check(resp: httpx.Response, label: str) -> dict:
    try:
        data = resp.json()
    except ValueError:
        data = {}
    if resp.status_code >= 400:
        raise ValueError(f"{label}失败：{data.get('errmsg') or f'HTTP {resp.status_code}'}")
    ret, errcode = data.get("ret"), data.get("errcode")
    if (isinstance(ret, int) and ret != 0) or (isinstance(errcode, int) and errcode != 0):
        raise ValueError(f"{label}失败：{data.get('errmsg') or f'ret={ret} errcode={errcode}'}")
    return data


def _ilink_get(base: str, path: str, timeout: float = _PROBE_TIMEOUT) -> dict:
    """登录链 GET 小壳（单测打桩锚点）。"""
    with httpx.Client(trust_env=False, timeout=timeout) as client:
        return _ilink_check(client.get(f"{base}{path}", headers=_ilink_headers()), "微信登录")


def _ilink_post(base: str, token: str, path: str, body: dict, timeout: float = 45.0) -> dict:
    """收发 POST 小壳（单测打桩锚点）。"""
    payload = {**body, "base_info": {"channel_version": _ILINK_CHANNEL_VERSION}}
    with httpx.Client(trust_env=False, timeout=timeout) as client:
        resp = client.post(f"{base}{path}", json=payload, headers=_ilink_headers(token))
    try:
        return resp.json()
    except ValueError:
        return {"errcode": -1, "errmsg": f"响应非 JSON（HTTP {resp.status_code}）"}


def _wechat_state_path():
    from config import get_data_dir

    return get_data_dir() / _WECHAT_STATE_FILE


def _token_fp(token: str) -> str:
    """登录令牌指纹（只存摘要，不落明文）。"""
    return hashlib.sha1((token or "").encode("utf-8")).hexdigest()[:16]


def extract_wechat_message(msg: dict) -> tuple[str, str | None, str, str] | None:
    """iLink getupdates 消息 → ``(动作, 文本, 发送者 user_id, client_id)``。

    纯字典解析（不含去重）。
    """
    if msg.get("message_type") != 1:
        return None  # BOT 回显，不进远程轮
    user_id = msg.get("from_user_id") or ""
    if not user_id:
        return None
    client_id = msg.get("client_id", "") or ""
    text = ""
    for item in msg.get("item_list") or []:
        if item.get("type") == 1:
            text = ((item.get("text_item") or {}).get("text") or "").strip()
            break
    if not text:
        return ("hint", None, user_id, client_id)
    return ("ok", text, user_id, client_id)


def send_wechat_message(
    token: str, baseurl: str, user_id: str, context_token: str, text: str
) -> None:
    """sendmessage（iLink 协议：message_type=2 BOT / message_state=2 终稿）。"""
    body = {
        "msg": {
            "from_user_id": "",
            "to_user_id": user_id,
            "client_id": str(uuid4()),
            "message_type": 2,
            "message_state": 2,
            "context_token": context_token,
            "item_list": [{"type": 1, "text_item": {"text": strip_markdown(text)}}],
        }
    }
    data = _ilink_post(baseurl, token, "/ilink/bot/sendmessage", body)
    ret, errcode = data.get("ret"), data.get("errcode")
    if (isinstance(ret, int) and ret != 0) or (isinstance(errcode, int) and errcode != 0):
        logger.warning(
            "[chat-channel] 微信回帖失败：ret=%s errcode=%s %s",
            ret,
            errcode,
            data.get("errmsg"),
        )


def _make_wechat_reply(
    token: str, baseurl: str, user_id: str, tokens: dict[str, str]
) -> Callable[[str], None]:
    def reply(text: str) -> None:
        ct = tokens.get(user_id)
        if not ct:
            logger.warning("[chat-channel] 微信回帖跳过：%s 无会话令牌", user_id)
            return
        send_wechat_message(token, baseurl, user_id, ct, text)

    return reply


class WechatAdapter:
    """个人微信平台 adapter：独占扫码票据、context_token 缓存与本地状态持久化。"""

    provider = "wechat"
    meta = WECHAT_META

    def __init__(self) -> None:
        self._logins: dict[str, dict] = {}
        self._ctx_tokens: dict[str, str] = {}
        self._state_lock = threading.Lock()
        self._persist_state = True

    def _load_state(self) -> dict:
        if not self._persist_state:
            return {}
        try:
            data = json.loads(_wechat_state_path().read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save_state(
        self,
        *,
        cursor: str | None = None,
        tokens: dict[str, str] | None = None,
        token_fp: str | None = None,
    ) -> None:
        if not self._persist_state:
            return
        with self._state_lock:
            cur = self._load_state()
            if cursor is not None:
                cur["cursor"] = cursor
            if token_fp is not None:
                cur["token_fp"] = token_fp
            if tokens is not None:
                cur["tokens"] = {k: v for k, v in tokens.items() if v}
                cur["tokens_at"] = time.time()
            tmp = _wechat_state_path().with_suffix(".tmp")
            try:
                tmp.write_text(json.dumps(cur, ensure_ascii=False), encoding="utf-8")
                os.replace(tmp, _wechat_state_path())
            except OSError:
                logger.warning("[chat-channel] 微信状态落盘失败", exc_info=True)

    def _load_tokens(self) -> dict[str, str]:
        state = self._load_state()
        raw = state.get("tokens")
        if not isinstance(raw, dict):
            return {}
        saved_at = state.get("tokens_at")
        try:
            age = time.time() - float(saved_at) if saved_at is not None else 0.0
        except (TypeError, ValueError):
            age = 0.0
        if age > WECHAT_TOKEN_TTL_S:
            return {}
        return {k: v for k, v in raw.items() if isinstance(k, str) and isinstance(v, str)}

    def start_login(self) -> dict:
        """发起扫码登录：返回 ``{ticket, qr_url}``，票据保存在 adapter 内存态。"""
        qr = _ilink_get(ILINK_BASE, "/ilink/bot/get_bot_qrcode?bot_type=3")
        code, img = qr.get("qrcode") or "", qr.get("qrcode_img_content") or ""
        if not code:
            raise ValueError(f"微信二维码响应异常：{json.dumps(qr, ensure_ascii=False)[:200]}")
        ticket = uuid4().hex
        self._logins[ticket] = {
            "qrcode": code,
            "qr_url": img,
            "poll_base": ILINK_BASE,
            "created": time.time(),
        }
        return {"ticket": ticket, "qr_url": img}

    def poll_login(self, ticket: str, verify_code: str | None = None) -> dict:
        """轮询扫码状态。confirmed 时额外携带 ``token`` 与 ``baseurl`` 供协调器落库。"""
        entry = self._logins.get(ticket)
        if entry is None or time.time() - entry["created"] > _LOGIN_TTL:
            self._logins.pop(ticket, None)
            return {"status": "expired"}
        path = f"/ilink/bot/get_qrcode_status?qrcode={quote(entry['qrcode'], safe='')}"
        if verify_code:
            path += f"&verify_code={quote(verify_code, safe='')}"
        try:
            data = _ilink_get(entry["poll_base"], path, timeout=40.0)
        except httpx.ReadTimeout:
            return {"status": "wait"}
        status = data.get("status") or "wait"
        if status == "scaned_but_redirect":
            host = data.get("redirect_host")
            if host:
                entry["poll_base"] = f"https://{host}"
            return {"status": "scaned"}
        if status == "confirmed":
            token, baseurl = data.get("bot_token") or "", data.get("baseurl") or ILINK_BASE
            if not token:
                raise ValueError("微信登录确认但未返回 token（请重新扫码）")
            self._logins.pop(ticket, None)
            return {"status": "confirmed", "token": token, "baseurl": baseurl}
        return {"status": status}

    def probe(self, app_id: str, app_secret: str) -> tuple[bool, str | None]:
        """getupdates 短超时探测（4s）：ReadTimeout = 正在 hold 有效；-14 = 过期。"""
        try:
            data = _ilink_post(
                app_secret or ILINK_BASE,
                app_id,
                "/ilink/bot/getupdates",
                {"get_updates_buf": ""},
                timeout=4.0,
            )
        except httpx.ReadTimeout:
            return True, None
        except Exception:
            return False, "无法连接微信服务：网络不可达或被代理/防火墙拦截（检查本机网络）"[:200]
        ret, errcode = data.get("ret"), data.get("errcode")
        if isinstance(errcode, int) and errcode == -14:
            return False, "微信登录已过期，请重新扫码"
        if (isinstance(ret, int) and ret != 0) or (isinstance(errcode, int) and errcode != 0):
            return (
                False,
                f"微信凭据校验失败：{data.get('errmsg') or f'ret={ret} errcode={errcode}'}"[:200],
            )
        return True, None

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
        token, baseurl = app_id, app_secret
        fp = _token_fp(token)
        state = self._load_state()
        same_session = state.get("token_fp") == fp
        cursor = (state.get("cursor") or "") if same_session else ""
        if same_session:
            self._ctx_tokens.update(self._load_tokens())
        logger.info("[chat-channel] 微信 worker 启动（epoch=%d，续接=%s）", epoch, bool(cursor))
        while not is_stale():
            try:
                data = _ilink_post(
                    baseurl,
                    token,
                    "/ilink/bot/getupdates",
                    {"get_updates_buf": cursor},
                    timeout=45.0,
                )
            except Exception as e:
                if is_stale():
                    break
                logger.warning("[chat-channel] 微信长轮询异常，3s 后重试：%s", type(e).__name__)
                time.sleep(3)
                continue
            ret, errcode = data.get("ret"), data.get("errcode")
            if isinstance(errcode, int) and errcode == -14:
                on_conn_error("登录已过期，请重新扫码")
                logger.warning("[chat-channel] 微信会话过期（errcode=-14），worker 退出")
                break
            if (isinstance(ret, int) and ret != 0) or (isinstance(errcode, int) and errcode != 0):
                logger.warning(
                    "[chat-channel] 微信 getupdates 错误：ret=%s errcode=%s，3s 后重试",
                    ret,
                    errcode,
                )
                time.sleep(3)
                continue
            new_cursor = data.get("get_updates_buf") or cursor
            if new_cursor != cursor:
                cursor = new_cursor
                self._save_state(cursor=cursor, token_fp=fp)
            for msg in data.get("msgs") or []:
                key = (
                    msg.get("from_user_id")
                    if msg.get("message_type") == 1
                    else msg.get("to_user_id")
                )
                ct = msg.get("context_token") or ""
                if key and ct:
                    self._ctx_tokens[key] = ct
                    self._save_state(tokens=self._ctx_tokens, token_fp=fp)
                try:
                    extracted = extract_wechat_message(msg)
                    if extracted is None:
                        continue
                    action, text, user_id, client_id = extracted
                    reply_fn = _make_wechat_reply(token, baseurl, user_id, self._ctx_tokens)

                    def _reply_hint(hint_text: str, _uid: str = user_id) -> None:
                        tok = self._ctx_tokens.get(_uid, "")
                        if not tok:
                            logger.info("[chat-channel] 微信 hint 跳过：%s 无会话令牌", _uid)
                            return
                        send_wechat_message(token, baseurl, _uid, tok, hint_text)

                    on_event(
                        InboundEvent(
                            provider=self.provider,
                            kind="hint" if action == "hint" else "ok",
                            text=text,
                            reply=reply_fn,
                            reply_hint=_reply_hint,
                            message_id=client_id or None,
                            push_target={"user_id": user_id},
                        )
                    )
                except Exception:
                    logger.exception("[chat-channel] 微信消息处理异常")

    def push(self, app_id: str, app_secret: str, target: dict, text: str) -> None:
        user_id = target.get("user_id") or ""
        ct = self._ctx_tokens.get(user_id, "")
        if user_id and not ct:
            state = self._load_state()
            if state.get("token_fp") == _token_fp(app_id):
                ct = self._load_tokens().get(user_id, "")
                if ct:
                    self._ctx_tokens[user_id] = ct
        if not user_id or not ct:
            logger.info(
                "[chat-channel] 微信推送跳过：%s",
                "目标未缓存" if not user_id else "无有效会话令牌（需近期与机器人对话过）",
            )
            return
        send_wechat_message(app_id, app_secret, user_id, ct, text)

    def reset_state(self) -> None:
        self._persist_state = False
        self._logins.clear()
        self._ctx_tokens.clear()
