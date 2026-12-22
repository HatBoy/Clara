"""统一任务拆解服务（ADR-0002，2026-12-12）：四入口共用的拆解与保序排期核心编排器。

职责边界：
- 上下文装载：目标原任务（含原备注与既有清单子项）、所属项目、注入上下文（InjectedRules）、
  日历设置、精力峰谷与剔除原任务自身占用后的忙碌区间；
- 内容生成：经 services.llm.call_llm（单一外部接缝）生成结构化步骤，强钳制 2–6 块、
  30–90 分钟（15 分钟步长）与 ≤30 字自包含标题；
- 保序与缓冲排期：复用 services.tasks.candidate_slots 找槽单源——已排期原任务优先由首块
  承接原计划启动、后续块结合精力峰谷、每日工时预算与偏好避让窗智能分散；严格保证步骤
  先后顺序（后块开始 ≥ 前块结束）与同日相邻块 ≥15 分钟缓冲；未来 7 天内无合法空档的条目
  保留在同一张 split 草案卡内（start=None + unscheduled_reason），不分裂多卡；
- 草案落库：自动作废同一原任务上旧的未决 split 草案，建新 Proposal(kind="split")，
  追加锚定该建议卡的助手消息并广播刷新信号。
"""

import difflib
import json
import logging
import math
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import NamedTuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from agents.common import bump_day_load
from agents.parsing import loads_obj
from agents.prompts import TASK_SPLIT_PROMPT, clip_rules
from models import Project, Proposal, Task
from services import ai_data, llm as llm_svc, stats, tasks as tasks_svc, workflows
from services.llm import NoActiveModelError, check_ai
from services.preference_slots import parse_avoid_windows
from services.settings import get_settings
from services.tasks import (
    SLOT_MAX_DAYS,
    busy_intervals,
    candidate_slots,
    day_busy_minutes,
    day_high_priority_counts,
    title_morning_only,
)

logger = logging.getLogger(__name__)

TITLE_MAX_LEN = 30
MIN_SPLIT_BLOCKS = 2
MAX_SPLIT_BLOCKS = 6
MIN_BLOCK_MINS = 30
MAX_BLOCK_MINS = 90
BLOCK_STEP_MINS = 15
SAME_DAY_GAP_MINS = 15
MAX_PREF_AHEAD_DAYS = 14
NO_SLOT_REASON = "未来 7 天内暂无合适空档"


class TaskSplitConflictError(ValueError):
    """目标任务状态不允许拆解（已完成 / 已被拆解替换）→ router 翻译为 409。"""


class TaskSplitUnavailableError(RuntimeError):
    """AI 不可用或 LLM 拆解生成失败 → router 翻译为 503。"""


class TaskSplitSkippedError(ValueError):
    """AI 在夜间高难协助自动扫描（allow_skip=True）下判定该任务无需拆解，应静默跳过。"""


def _snap_duration(raw: object, default: int = 60) -> int:
    """将时长钳制到 [30, 90] 并归整到 15 分钟粒度。"""
    try:
        val = int(raw)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        val = default
    snapped = round(val / BLOCK_STEP_MINS) * BLOCK_STEP_MINS
    return max(MIN_BLOCK_MINS, min(MAX_BLOCK_MINS, snapped))


def _clamp_title(raw: object, fallback_prefix: str, idx: int) -> str:
    text = str(raw or "").strip()
    if not text:
        prefix = (fallback_prefix or "任务").strip()[: TITLE_MAX_LEN - 3]
        return f"{prefix}·{idx + 1}"[:TITLE_MAX_LEN]
    return text[:TITLE_MAX_LEN]


def _normalize_items(
    raw_items: object,
    *,
    source_title: str,
    default_priority: int,
) -> list[dict]:
    """将 LLM 输出的原始步骤列表强钳制为 2–6 条合法拆解任务块。"""
    if not isinstance(raw_items, list):
        return []
    cleaned: list[dict] = []
    for i, entry in enumerate(raw_items):
        if not isinstance(entry, dict):
            continue
        title = str(entry.get("title") or "").strip()
        if not title:
            continue
        energy = entry.get("energy")
        energy = energy if energy in ("high", "medium", "low") else "medium"
        raw_notes = entry.get("notes")
        notes = str(raw_notes).strip()[:200] if isinstance(raw_notes, str) and raw_notes.strip() else None
        item_dict: dict = {
            "title": _clamp_title(title, source_title, i),
            "duration": _snap_duration(entry.get("duration"), default=60),
            "priority": default_priority,
            "energy": energy,
            "notes": notes,
        }
        pref_start = _parse_naive_iso(entry.get("preferred_start"))
        if pref_start is not None:
            item_dict["preferred_start"] = pref_start
            item_dict["preferred_date"] = pref_start.date()
        else:
            pref_date = _parse_iso_date(entry.get("preferred_date"))
            if pref_date is not None:
                item_dict["preferred_date"] = pref_date
        pref_period = entry.get("preferred_period")
        if pref_period in ("morning", "afternoon", "evening"):
            item_dict["preferred_period"] = pref_period
        cleaned.append(item_dict)
        if len(cleaned) >= MAX_SPLIT_BLOCKS:
            break

    if not cleaned:
        return []

    # 若模型只产出 1 条，按 15 分钟粒度均匀拆成 2 条以守住 2–6 块契约
    if len(cleaned) == 1:
        only = cleaned[0]
        half = _snap_duration(only["duration"] // 2, default=45)
        base = only["title"][: TITLE_MAX_LEN - 2]
        cleaned = [
            {**only, "title": f"{base}·1"[:TITLE_MAX_LEN], "duration": half},
            {**only, "title": f"{base}·2"[:TITLE_MAX_LEN], "duration": half},
        ]
    return cleaned


def _build_rule_fallback_items(
    source_title: str,
    total_mins: int,
    *,
    mode: str,
    default_priority: int,
) -> list[dict]:
    """零 LLM 确定性均匀分块兜底：
    - 长任务（>120m，非 finer 模式）严格按 60–90 分钟切 2–6 块（15m 步长）；
    - 短任务或 finer 模式在 [30, 90] 分钟（15m 步长）内均匀切 2–6 块；
    - 标题保留原标题精炼前缀 + 阶段序号，严格 ≤30 字。
    """
    effective = max(60, int(total_mins or 120))
    if mode == "finer":
        n = max(3, min(MAX_SPLIT_BLOCKS, round(effective / 45)))
        min_unit, max_unit = MIN_BLOCK_MINS // BLOCK_STEP_MINS, MAX_BLOCK_MINS // BLOCK_STEP_MINS
    elif effective >= 120:
        min_n = max(MIN_SPLIT_BLOCKS, math.ceil(effective / MAX_BLOCK_MINS))
        max_n = min(MAX_SPLIT_BLOCKS, max(MIN_SPLIT_BLOCKS, effective // 60))
        target_n = round(effective / 75)
        n = max(min(min_n, MAX_SPLIT_BLOCKS), min(max_n, target_n))
        n = max(MIN_SPLIT_BLOCKS, min(MAX_SPLIT_BLOCKS, n))
        min_unit, max_unit = 60 // BLOCK_STEP_MINS, MAX_BLOCK_MINS // BLOCK_STEP_MINS
    else:
        n = MIN_SPLIT_BLOCKS
        min_unit, max_unit = MIN_BLOCK_MINS // BLOCK_STEP_MINS, MAX_BLOCK_MINS // BLOCK_STEP_MINS

    raw_units = round(effective / BLOCK_STEP_MINS)
    total_units = max(n * min_unit, min(n * max_unit, raw_units))
    base_u, rem = divmod(total_units, n)
    energy = "high" if default_priority == 1 else "medium"
    clean_title = (source_title or "任务").strip() or "任务"

    items: list[dict] = []
    for idx in range(n):
        dur = (base_u + (1 if idx < rem else 0)) * BLOCK_STEP_MINS
        suffix = f"·阶段 {idx + 1}/{n}"
        prefix = clean_title[: max(1, TITLE_MAX_LEN - len(suffix))]
        items.append({
            "title": f"{prefix}{suffix}"[:TITLE_MAX_LEN],
            "duration": dur,
            "priority": default_priority,
            "energy": energy,
            "notes": None,
        })
    return items


_WEEKDAY_CHARS = {"一": 0, "二": 1, "三": 2, "四": 3, "五": 4, "六": 5, "日": 6, "天": 6}
_STEP_NUM_CHARS = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6,
                   "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6}
_COMPACT_TODAY_RE = re.compile(
    r"集中.{0,4}(?:今天|当天|一块|一起)"
    r"|全[部都]?.{0,3}(?:排|放|挪|改)?.{0,2}(?:今天|当天)"
    r"|(?:今天|当天).{0,3}(?:搞定|做完|完成|排完)"
)
_SPREAD_DAYS_RE = re.compile(
    r"分散.{0,4}(?:多[天日]|几天|排)|分[多几]天|拆到多天|别放同一天|每天一[块步]"
)
_FINER_RE = re.compile(r"再拆细|拆细一点|拆得更细|切更小|拆小一点")
_STEP_TOKEN_RE = re.compile(r"第\s*([一二三四五六1-6])\s*[步块条个]")
_CLAUSE_SPLIT_RE = re.compile(r"[，,；;。！？!?]+")
_WEEKDAY_HINT_RE = re.compile(r"(下)?(?:周|星期)([一二三四五六日天])")
_DEADLINE_BEFORE_RE = re.compile(
    r"(?:(下)?(?:周|星期)([一二三四五六日天])|(大后天|后天|明天|明日|今天|当天|今日))(?:之?前|以前)"
)
_PERIOD_MORNING_RE = re.compile(r"上午|早上|清晨|早间")
_PERIOD_AFTERNOON_RE = re.compile(r"下午|午后")
_PERIOD_EVENING_RE = re.compile(r"晚上|晚间|傍晚")
_TITLE_STRIP_RE = re.compile(
    r"帮我|请你?|麻烦|把|将|这个|那个|一下|大任务|任务|待办|日程"
    r"|重新|再|拆解|拆分|分解|拆成|拆一下|帮我拆|分成|切成|合并|合一下|改成|调成"
    r"|几[个步块条段半]|[一二三四五六1-6两][个步块条段半]|小任务|小块|步骤"
    r"|排到|安排到|放到|排在|安排在|今天|明天|后天|大后天|下?周[一二三四五六日天]|星期[一二三四五六日天]"
    r"|上午|下午|晚上|早上|集中|分散|多日|搞定|完成|并|然后|并且|的"
)


class _DatePeriodHint(NamedTuple):
    target_date: date | None
    period: str | None
    weekday: int | None


def _parse_naive_iso(raw: object) -> datetime | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.strip())
    except ValueError:
        return None
    if dt.tzinfo is not None:
        return None
    return dt.replace(second=0, microsecond=0)


def _parse_iso_date(raw: object) -> date | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        return date.fromisoformat(raw.strip()[:10])
    except ValueError:
        return None


def infer_split_mode(text: str | None, default: str = "auto") -> str:
    """从自然语言指令推导拆解排期模式，未命中时保留 default。"""
    s = (text or "").strip()
    if not s:
        return default
    if _COMPACT_TODAY_RE.search(s):
        return "compact_today"
    if _SPREAD_DAYS_RE.search(s):
        return "spread_days"
    if _FINER_RE.search(s):
        return "finer"
    return default


def _resolve_weekday(today: date, wd: int, *, is_next: bool, period: str | None, now: datetime) -> date:
    if is_next:
        days = (7 - today.weekday()) + wd
    else:
        days = (wd - today.weekday()) % 7
        if days == 0 and period == "morning" and now.hour >= 12:
            days = 7
    return today + timedelta(days=days)


def _parse_date_period_hint(text: str, now: datetime) -> _DatePeriodHint:
    """解析中文相对日期、时段与星期倾向（忽略带「前」的截止语义，避免把截止日当起点）。"""
    period: str | None = None
    if _PERIOD_MORNING_RE.search(text):
        period = "morning"
    elif _PERIOD_AFTERNOON_RE.search(text):
        period = "afternoon"
    elif _PERIOD_EVENING_RE.search(text):
        period = "evening"

    target: date | None = None
    weekday: int | None = None
    today = now.date()
    if re.search(r"大后天(?!之?前|以前)", text):
        target = today + timedelta(days=3)
    elif re.search(r"后天(?!之?前|以前)", text):
        target = today + timedelta(days=2)
    elif re.search(r"(?:明天|明日)(?!之?前|以前)", text):
        target = today + timedelta(days=1)
    elif re.search(r"(?:今天|当天|今日)(?!之?前|以前)", text):
        target = today
    else:
        m = _WEEKDAY_HINT_RE.search(text)
        if m and not re.match(r"之?前|以前", text[m.end():]):
            weekday = _WEEKDAY_CHARS[m.group(2)]
            target = _resolve_weekday(today, weekday, is_next=bool(m.group(1)), period=period, now=now)
    return _DatePeriodHint(target, period, weekday)


def _parse_deadline_hint(text: str | None, now: datetime) -> date | None:
    """解析截止日表达（如「全排在周三前」「明天前搞定」）为最晚排期日。"""
    if not text:
        return None
    m = _DEADLINE_BEFORE_RE.search(text)
    if not m:
        return None
    today = now.date()
    if m.group(2):
        wd = _WEEKDAY_CHARS[m.group(2)]
        return _resolve_weekday(today, wd, is_next=bool(m.group(1)), period=None, now=now)
    rel = m.group(3)
    if rel == "大后天":
        return today + timedelta(days=3)
    if rel == "后天":
        return today + timedelta(days=2)
    if rel in ("明天", "明日"):
        return today + timedelta(days=1)
    return today


def _extract_step_overrides(
    instruction: str | None, now: datetime,
) -> dict[int, _DatePeriodHint]:
    """提取指令中针对具体步骤的日期与时段覆盖（支持同分句多步，如「第 1 步和第 2 步都挪到明天上午」）。"""
    if not instruction:
        return {}
    out: dict[int, _DatePeriodHint] = {}
    for clause in _CLAUSE_SPLIT_RE.split(instruction):
        tokens = list(_STEP_TOKEN_RE.finditer(clause))
        if not tokens:
            continue
        tail = clause[tokens[-1].end():]
        hint = _parse_date_period_hint(tail, now)
        if hint.target_date is None and hint.period is None:
            continue
        for m in tokens:
            step_no = _STEP_NUM_CHARS.get(m.group(1))
            if step_no:
                out[step_no - 1] = hint
    return out


def _period_bounds(
    period: str | None,
    day_start_min: int,
    day_end_min: int,
    lunch: tuple[int, int] | None,
) -> tuple[int, int]:
    if period == "morning":
        lo, hi = day_start_min, min(day_end_min, 720)
    elif period == "afternoon":
        lo = max(day_start_min, lunch[1] if lunch else 780)
        hi = min(day_end_min, 1080)
    elif period == "evening":
        lo, hi = max(day_start_min, 1080), day_end_min
    else:
        return day_start_min, day_end_min
    return (lo, hi) if lo < hi else (day_start_min, day_end_min)


# —— 对话拆解意图分类与轮次处理（单一规则源，供 center_router 与 strategist_node 共用） ————

_SPLIT_VERB_RE = re.compile(r"拆解|拆分|分解|拆成|拆一下|帮我拆")
_SPLIT_QA_GUARD_RE = re.compile(
    r"(?:拆解后|拆出来|拆好的|拆完后|拆出的).{0,10}(?:什么|哪|多少|吗|呢|有没有|有哪些)"
)
_STEP_REMOVE_RE = re.compile(
    r"(?:去掉|删掉|移除|不要).{0,6}(?:第\s*[一二三四五六1-6]\s*[步块条个]|最后一步|那[一]?[步块])"
)
_SPLIT_REFINE_RE = re.compile(
    r"第\s*[一二三四五六1-6]\s*[步块条个]"
    r"|合并成?|再拆|拆细|拆成|拆少|拆多|太细|太粗|太碎|太长|太短"
    r"|集中.{0,4}(?:今天|当天|明天|一块|一起)|分散.{0,4}(?:多[天日]|几天|排)"
    r"|全[部都]?.{0,3}(?:排|放|挪|改|搞定|完成)"
    r"|(?:挪|移|调|改)[到成在].{0,8}(?:今天|明天|后天|大后天|周[一二三四五六日天]|星期[一二三四五六日天]|上午|下午|晚上|\d+\s*[点时分钟块步])"
    r"|^(?:帮我|请你?|麻烦)?(?:排到|排在|安排到|安排在|放到).{0,8}(?:今天|明天|后天|大后天|周[一二三四五六日天]|星期[一二三四五六日天]|上午|下午|晚上)"
    r"|(?:今天|明天|后天|周[一二三四五六日天]|星期[一二三四五六日天]).{0,3}(?:排完|搞定|做完)"
    r"|(?:去掉|删掉|移除|不要).{0,6}(?:第\s*[一二三四五六1-6]\s*[步块条个]|最后一步|那[一]?[步块])"
    r"|每[步块].{0,4}\d+\s*分钟"
)
_COACH_NON_SPLIT_RE = re.compile(r"复盘|总结|拖延|写不动|破局|领导|面谈|谈判|拒绝同事|怎么准备")


def _has_active_split(active_split: dict | None) -> bool:
    return isinstance(active_split, dict) and bool(active_split.get("source_task_id"))


def _classify_split_turn(
    raw: str, active_split: dict | None
) -> tuple[str | None, bool]:
    """对话拆解单一分类器：返回 ('refine' | 'new' | None, has_split_verb)。

    路由谓词 should_preroute_split 与执行处理器 try_handle_split_turn 共用此函数，
    消除预路由命中拆解却在执行期漏判给通用大模型的语义缝隙。"""
    from agents.nodes import _DELETE_VERB_RE, _PREF_NEG_RE, _QUESTION_RE, _TIME_HINT_RE
    from agents.strategist.classifier import _CRISIS_RE

    text = (raw or "").strip()
    if not text:
        return None, False
    has_split_verb = bool(
        _SPLIT_VERB_RE.search(text) and not _SPLIT_QA_GUARD_RE.search(text)
    )
    delete_hit = bool(_DELETE_VERB_RE.search(text))
    neg_hit = bool(_PREF_NEG_RE.search(text))
    crisis_hit = bool(_CRISIS_RE.search(text))
    step_remove_hit = bool(_STEP_REMOVE_RE.search(text))
    question_hit = bool(_QUESTION_RE.search(text))
    time_hit = bool(_TIME_HINT_RE.search(text))

    if (
        _has_active_split(active_split)
        and not _COACH_NON_SPLIT_RE.search(text)
        and (not neg_hit or step_remove_hit)
        and not crisis_hit
        and (
            bool(_SPLIT_REFINE_RE.search(text))
            or has_split_verb
            or infer_split_mode(text, default="") != ""
            or (time_hit and not delete_hit and not question_hit)
        )
    ):
        return "refine", has_split_verb

    if has_split_verb and not delete_hit and not neg_hit and not crisis_hit:
        return "new", has_split_verb
    return None, has_split_verb


def should_preroute_split(raw: str, active_split: dict | None = None) -> str | None:
    """供中枢路由调用的单一拆解预路由判定谓词：返回 'refine' | 'new' | None。"""
    kind, _ = _classify_split_turn(raw, active_split)
    return kind


def try_handle_split_turn(
    db: Session,
    raw: str,
    active_split: dict | None,
    *,
    status_cb=None,
) -> dict | None:
    """对话拆解轮次尝试处理器（供 strategist_node 调用）。

    - 命中活跃拆解草案微调且未改指其他任务 → 就地生成新版 split 草案替代旧卡；
    - 命中库内单次未完成任务的拆解诉求 → 产出 kind='split' 替换式草案；
    - 其余情形返回 None，由调用方交还幕僚长子图处理。"""
    text = (raw or "").strip()
    kind, has_split_verb = _classify_split_turn(text, active_split)
    if kind is None:
        return None

    matched_new = match_split_target_task(db, text) if has_split_verb else None

    if (
        kind == "refine"
        and _has_active_split(active_split)
        and (matched_new is None or matched_new.id == active_split["source_task_id"])
    ):
        if status_cb is not None:
            status_cb("正在根据你的要求重新调整拆解草案…")
        next_mode = infer_split_mode(text, default="auto")
        try:
            payload, summary = build_split_plan(
                db,
                str(active_split["source_task_id"]),
                mode=next_mode,
                instruction=text,
                previous_items=active_split.get("items") or [],
                previous_mode=active_split.get("mode") or "auto",
                allow_rule_fallback=False,
            )
        except (KeyError, TaskSplitConflictError):
            return {
                "resolved_proposal": {
                    "proposal_id": active_split["proposal_id"],
                    "outcome": "ignored",
                },
                "final_reply": "原任务已变更或已完成，无法继续调整该拆解草案，请刷新查看。",
            }
        except ValueError as exc:
            return {"final_reply": f"暂时无法调整该拆解草案：{exc}"}
        return {"split_proposal": payload, "final_reply": summary}

    if matched_new is not None:
        if status_cb is not None:
            status_cb("正在拆解任务并保序排期…")
        try:
            payload, summary = build_split_plan(
                db,
                matched_new.id,
                mode=infer_split_mode(text, default="auto"),
                instruction=text,
                allow_rule_fallback=False,
            )
        except (KeyError, TaskSplitConflictError, ValueError) as exc:
            return {"final_reply": f"暂时无法拆解「{matched_new.title}」：{exc}"}
        return {"split_proposal": payload, "final_reply": summary}

    return None


def match_split_target_task(db: Session, user_input: str) -> Task | None:
    """在当前未完成单次任务中定位对话拆解所指的原大任务；无明确匹配时返回 None。"""
    from services.tasks import normalize_title

    raw = (user_input or "").strip()
    if not raw:
        return None
    norm_input = normalize_title(raw)
    if not norm_input:
        return None

    now = datetime.now()
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)
    pool_map: dict[str, Task] = {}
    for t in tasks_svc.list_tasks(db, unscheduled=True):
        pool_map[t.id] = t
    for t in tasks_svc.list_tasks(db, start=day0 - timedelta(days=30), end=day0 + timedelta(days=30)):
        pool_map[t.id] = t

    candidates = [
        t for t in pool_map.values()
        if t.done_at is None
        and t.replaced_by_split_at is None
        and not t.recurrence_rule
        and t.parent_id is None
    ]
    if not candidates:
        return None

    stripped = normalize_title(_TITLE_STRIP_RE.sub("", raw))
    best: tuple[float, Task] | None = None
    for t in candidates:
        nt = normalize_title(t.title)
        if len(nt) < 2:
            continue
        score = 0.0
        if nt in norm_input:
            score = 1.0 + len(nt) / 100.0
        elif stripped and len(stripped) >= 2 and stripped in nt:
            score = 0.85 + (len(stripped) / len(nt)) * 0.1
        elif stripped and len(stripped) >= 2:
            ratio = difflib.SequenceMatcher(None, stripped, nt).ratio()
            if ratio >= 0.55:
                score = ratio
        if score > 0 and (best is None or score > best[0]):
            best = (score, t)
    return best[1] if best is not None else None


@dataclass(frozen=True)
class _SplitScheduleEnv:
    """拆解排期引擎共享环境参数（收敛排期边界/预算/避让窗/精力配置）。"""

    busy: list[tuple[datetime, datetime]]
    day_start_min: int
    day_end_min: int
    lunch: tuple[int, int] | None
    day_budget: int | None
    avoid_windows: list[dict]
    energy: dict | None
    day_high_count: dict[date, int] | None
    max_high_per_day: int | None
    mode: str
    now: datetime
    target_date: date | None = None
    target_period: str | None = None
    deadline_date: date | None = None


def _schedule_split_items(
    items: list[dict],
    *,
    source_task: Task,
    env: _SplitScheduleEnv,
) -> list[dict]:
    """按步骤顺序为拆解块分配槽位，严守顺序硬约束、同日 ≥15m 缓冲与 7 天窗口边界。"""
    now = env.now.replace(second=0, microsecond=0)
    first_pref_date = items[0].get("preferred_date") if items else None
    first_pref_period = items[0].get("preferred_period") if items else None
    first_pref_start = items[0].get("preferred_start") if items else None
    # 显式目标日期 / 首步提前偏好 / 截止日约束 / compact_today 均优先于未来原计划继承
    if env.target_date is not None and env.target_date >= now.date():
        p_lo, _ = _period_bounds(env.target_period, env.day_start_min, env.day_end_min, env.lunch)
        target_floor = datetime(
            env.target_date.year, env.target_date.month, env.target_date.day,
        ) + timedelta(minutes=p_lo)
        inherit_start = False
        first_from = max(now, target_floor)
    elif (
        isinstance(first_pref_date, date)
        and first_pref_date >= now.date()
        and (
            source_task.start_time is None
            or first_pref_date < source_task.start_time.date()
        )
    ):
        p_lo, _ = _period_bounds(first_pref_period, env.day_start_min, env.day_end_min, env.lunch)
        pref_floor = (
            first_pref_start
            if isinstance(first_pref_start, datetime) and first_pref_start.date() == first_pref_date
            else datetime(first_pref_date.year, first_pref_date.month, first_pref_date.day) + timedelta(minutes=p_lo)
        )
        inherit_start = False
        first_from = max(now, pref_floor)
    elif env.mode == "compact_today" or (env.deadline_date is not None and env.deadline_date >= now.date()):
        inherit_start = False
        first_from = now
    else:
        inherit_start = (
            source_task.start_time is not None
            and not source_task.all_day
            and source_task.start_time >= now
        )
        first_from = source_task.start_time.replace(second=0, microsecond=0) if inherit_start else now

    horizon_dates = {
        first_from.date() + timedelta(days=i) for i in range(SLOT_MAX_DAYS + 1)
    }
    max_pref_day = now.date() + timedelta(days=MAX_PREF_AHEAD_DAYS)
    for it in items:
        pd = it.get("preferred_date")
        if isinstance(pd, date) and now.date() <= pd <= max_pref_day:
            candidates_d = [pd]
            if isinstance(it.get("preferred_weekday"), int) and pd + timedelta(days=7) <= max_pref_day:
                candidates_d.append(pd + timedelta(days=7))
            for base_d in candidates_d:
                for offset in range(3):
                    cand_d = base_d + timedelta(days=offset)
                    if cand_d <= max_pref_day:
                        horizon_dates.add(cand_d)
    if env.deadline_date is not None and env.deadline_date >= now.date():
        capped = {d for d in horizon_dates if d <= env.deadline_date}
        if capped:
            horizon_dates = capped

    busy_acc = list(env.busy)
    day_load = day_busy_minutes(env.busy) if env.day_budget is not None else None
    high_counts = dict(env.day_high_count) if env.day_high_count is not None else None
    split_day_count: dict[date, int] = {}
    split_day_mins: dict[date, int] = {}

    peak_hour = ((env.energy or {}).get("peak") or {}).get("hour")
    low_hour = ((env.energy or {}).get("low") or {}).get("hour")

    prev_end: datetime | None = None
    tail_unscheduled = False
    scheduled_items: list[dict] = []

    for idx, item in enumerate(items):
        dur = item["duration"]
        priority = item["priority"]
        is_high = priority == 1
        out_item = {
            "title": item["title"],
            "duration": dur,
            "start": None,
            "priority": priority,
            "notes": item.get("notes"),
            "unscheduled_reason": None,
        }
        if tail_unscheduled:
            out_item["unscheduled_reason"] = NO_SLOT_REASON
            scheduled_items.append(out_item)
            continue

        if idx == 0:
            not_before = first_from
        else:
            assert prev_end is not None
            not_before = prev_end + timedelta(minutes=SAME_DAY_GAP_MINS)

        # 精力锚点：首块承接原计划时不抢原时刻，其余块结合精力峰谷选锚
        anchors: list[int] | None = None
        if not (idx == 0 and inherit_start):
            item_energy = item.get("energy") or "medium"
            if (item_energy == "high" or is_high) and isinstance(peak_hour, int):
                anchors = [peak_hour * 60]
            elif item_energy == "low":
                if isinstance(low_hour, int):
                    anchors = [low_hour * 60]
                elif env.lunch is not None:
                    anchors = [env.lunch[1]]

        morning = title_morning_only(item["title"])
        valid_dates = {d for d in horizon_dates if d >= not_before.date()}
        effective_budget = None if env.mode == "compact_today" else env.day_budget
        effective_load = None if env.mode == "compact_today" else day_load

        def _pick(
            search_from: datetime,
            allowed: set[date],
            *,
            start_min: int | None = None,
            end_min: int | None = None,
            anchor_override: list[int] | None = None,
        ) -> datetime | None:
            if not allowed:
                return None
            cands = candidate_slots(
                search_from,
                dur,
                busy_acc,
                day_start_min=env.day_start_min if start_min is None else start_min,
                day_end_min=env.day_end_min if end_min is None else end_min,
                lunch=env.lunch,
                morning_only=morning,
                same_clock_first=False,
                day_load=effective_load,
                day_budget=effective_budget,
                allowed_dates=allowed,
                anchor_mins=anchors if anchor_override is None else anchor_override,
                avoid_windows=env.avoid_windows,
                day_high_count=high_counts if is_high else None,
                max_high_per_day=env.max_high_per_day if is_high else None,
                k=1,
            )
            return cands[0] if cands else None

        slot: datetime | None = None
        pref_date = item.get("preferred_date")
        pref_period = item.get("preferred_period")
        pref_start = item.get("preferred_start")
        pref_wd = item.get("preferred_weekday")
        if (
            isinstance(pref_date, date)
            and isinstance(pref_wd, int)
            and pref_date < not_before.date()
        ):
            delta = (pref_wd - not_before.date().weekday()) % 7
            rolled = not_before.date() + timedelta(days=delta)
            if rolled <= max_pref_day:
                pref_date = rolled
        if isinstance(pref_date, date) and pref_date >= not_before.date() and pref_date in valid_dates:
            p_lo, p_hi = _period_bounds(pref_period, env.day_start_min, env.day_end_min, env.lunch)
            pref_floor = (
                pref_start
                if isinstance(pref_start, datetime) and pref_start.date() == pref_date
                else datetime(pref_date.year, pref_date.month, pref_date.day) + timedelta(minutes=p_lo)
            )
            pref_anchor = (
                [pref_start.hour * 60 + pref_start.minute]
                if isinstance(pref_start, datetime) and pref_start.date() == pref_date
                else None
            )
            slot = _pick(
                max(not_before, pref_floor),
                {pref_date},
                start_min=p_lo,
                end_min=p_hi,
                anchor_override=pref_anchor,
            )
            if slot is None:
                day_floor = datetime(pref_date.year, pref_date.month, pref_date.day) + timedelta(minutes=env.day_start_min)
                slot = _pick(max(not_before, day_floor), {pref_date})
        elif idx == 0 and env.target_date is not None and env.target_period is not None and env.target_date in valid_dates:
            p_lo, p_hi = _period_bounds(env.target_period, env.day_start_min, env.day_end_min, env.lunch)
            slot = _pick(not_before, {env.target_date}, start_min=p_lo, end_min=p_hi)

        # 智能跨日分散：default/spread_days 当同日已排足够拆解块时优先顺延次日，无后续槽则回落当日
        if slot is None:
            prefer_next_day = False
            if idx > 0 and prev_end is not None and env.mode != "compact_today":
                prev_day = prev_end.date()
                if env.mode == "spread_days":
                    prefer_next_day = split_day_count.get(prev_day, 0) >= 1
                else:
                    prefer_next_day = (
                        split_day_count.get(prev_day, 0) >= 2
                        or split_day_mins.get(prev_day, 0) >= 120
                    )

            if prefer_next_day and prev_end is not None:
                next_day = prev_end.date() + timedelta(days=1)
                next_dates = {d for d in valid_dates if d >= next_day}
                if next_dates:
                    next_start = datetime(
                        next_day.year, next_day.month, next_day.day
                    ) + timedelta(minutes=env.day_start_min)
                    slot = _pick(max(next_start, not_before), next_dates)

            if slot is None:
                slot = _pick(not_before, valid_dates)

        if slot is None:
            # 后续块须严格晚于前块；前块 7 天无槽时，后续块留在同卡标为无空档，绝不倒挂排期
            tail_unscheduled = True
            out_item["unscheduled_reason"] = NO_SLOT_REASON
        else:
            end = slot + timedelta(minutes=dur)
            out_item["start"] = slot.isoformat(timespec="seconds")
            busy_acc.append((slot, end))
            bump_day_load(day_load, slot.date(), dur)
            split_day_count[slot.date()] = split_day_count.get(slot.date(), 0) + 1
            split_day_mins[slot.date()] = split_day_mins.get(slot.date(), 0) + dur
            if is_high and high_counts is not None:
                high_counts[slot.date()] = high_counts.get(slot.date(), 0) + 1
            prev_end = end

        scheduled_items.append(out_item)

    return scheduled_items


def supersede_pending_splits(db: Session, source_task_id: str) -> None:
    """将同一原任务上尚未结算的旧 split 草案置为 ignored，避免多张过期草案并存。"""
    now = datetime.now()
    rows = db.scalars(
        select(Proposal).where(
            Proposal.kind == "split",
            Proposal.outcome.is_(None),
        )
    ).all()
    changed = False
    for row in rows:
        if isinstance(row.payload, dict) and row.payload.get("source_task_id") == source_task_id:
            row.outcome = "ignored"
            row.resolved_at = now
            changed = True
    if changed:
        db.commit()


_supersede_pending_splits = supersede_pending_splits


def build_split_plan(
    db: Session,
    task_id: str,
    *,
    mode: str = "auto",
    instruction: str | None = None,
    previous_items: list[dict] | None = None,
    previous_mode: str | None = None,
    allow_rule_fallback: bool = True,
    allow_skip: bool = False,
    retry: bool = True,
) -> tuple[dict, str]:
    """生成拆解草案载荷与助手摘要（不写 Proposal / Message，供直接端点与对话流共用）。"""
    task = tasks_svc.get_task(db, task_id)
    if task is None:
        raise KeyError(task_id)
    if task.done_at is not None:
        raise TaskSplitConflictError("已完成任务无法拆解")
    if task.replaced_by_split_at is not None:
        raise TaskSplitConflictError("该任务已被拆解替换")
    if task.recurrence_rule or task.parent_id is not None:
        raise ValueError("重复系列及其单次例外暂不支持直接拆解")

    effective_mode = infer_split_mode(instruction, default=mode) if mode == "auto" else mode
    s = get_settings(db)
    gate = check_ai(db, settings=s)
    if gate is not None and not allow_rule_fallback:
        if gate.reason == "no_model":
            raise NoActiveModelError(gate.message)
        raise TaskSplitUnavailableError(gate.message)

    inj = ai_data.injected_rules(db, settings=s)
    energy = stats.energy_peak_low(db)
    proj_name = None
    if task.project_id:
        proj = db.get(Project, task.project_id)
        if proj is not None and not proj.is_deleted:
            proj_name = proj.name

    actual_duration = tasks_svc._task_dur(task) or None
    fallback_duration = actual_duration or 120
    default_priority = task.priority or 2
    fallback_rule = False
    normalized: list[dict] = []
    headline = ""
    rationale = ""
    unavailable_msg: str | None = gate.message if gate is not None else None
    now = datetime.now().replace(second=0, microsecond=0)
    weekday_cn = "一二三四五六日"[now.weekday()]

    if gate is None:
        subtasks_ctx = [
            {"title": st.title, "done": bool(st.done)}
            for st in getattr(task, "subtasks", None) or []
        ]
        user_payload: dict = {
            "today": f"{now.date().isoformat()} 周{weekday_cn}",
            "task": {
                "title": task.title,
                "duration_mins": actual_duration,
                "start_time": task.start_time.isoformat(timespec="minutes") if task.start_time else None,
                "end_time": task.end_time.isoformat(timespec="minutes") if task.end_time else None,
                "priority": default_priority,
                "project": proj_name,
                "notes": task.notes,
                "subtasks": subtasks_ctx,
            },
            "memory_rules": clip_rules(inj.all),
            "mode": effective_mode,
        }
        if energy is not None:
            user_payload["energy"] = energy
        if allow_skip:
            user_payload["allow_skip"] = True
        if instruction:
            user_payload["instruction"] = instruction
        if previous_items:
            user_payload["previous_draft"] = {
                "mode": previous_mode or "auto",
                "items": [
                    {
                        "idx": i + 1,
                        "title": it.get("title"),
                        "duration": it.get("duration"),
                        "start": it.get("start"),
                    }
                    for i, it in enumerate(previous_items)
                    if isinstance(it, dict)
                ],
            }

        raw: str | None = None
        try:
            raw = llm_svc.call_llm(
                [
                    {"role": "system", "content": TASK_SPLIT_PROMPT},
                    {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
                ],
                json_mode=True,
                max_tokens=1000,
                retry=retry,
            )
        except NoActiveModelError:
            if not allow_rule_fallback:
                raise
            unavailable_msg = "请先配置并激活大模型后再使用智能拆解"
        except Exception as exc:
            logger.warning("[task_split] LLM 调用失败：%s", exc)
            unavailable_msg = "任务拆解生成失败，请稍后重试"

        if raw is not None:
            parsed = loads_obj(raw)
            if isinstance(parsed, dict):
                if allow_skip and parsed.get("skip") is True:
                    raise TaskSplitSkippedError("AI 判定该任务无需拆解")
                normalized = _normalize_items(
                    parsed.get("items"),
                    source_title=task.title,
                    default_priority=default_priority,
                )
                if normalized:
                    headline = (
                        str(parsed.get("headline") or "").strip()[:TITLE_MAX_LEN]
                        or f"将「{task.title}」拆为 {len(normalized)} 步"[:TITLE_MAX_LEN]
                    )
                    rationale = str(parsed.get("rationale") or "").strip()[:120]
                else:
                    unavailable_msg = "未能生成有效的拆解步骤，请稍后重试"
            else:
                unavailable_msg = "任务拆解输出解析失败，请稍后重试"

    if not normalized:
        if not allow_rule_fallback:
            raise TaskSplitUnavailableError(unavailable_msg or "任务拆解生成失败，请稍后重试")
        fallback_rule = True
        normalized = _build_rule_fallback_items(
            task.title, fallback_duration, mode=effective_mode, default_priority=default_priority,
        )
        headline = f"按规则将「{task.title}」均分为 {len(normalized)} 块"[:TITLE_MAX_LEN]
        rationale = (
            "当前未开启 AI 或未激活模型，已按 60–90 分钟规则均匀切块并留 15 分钟缓冲排期；配置模型后可按内容语义智能拆解。"
            if gate is not None
            else "智能拆解暂不可用，已按规则均匀切块排期；配置可用模型后可按内容语义智能拆解。"
        )

    # 确定性解析自然语言中的单步/全局目标日期、时段与截止日提示
    step_overrides = _extract_step_overrides(instruction, now)
    for idx_ov, ov_hint in step_overrides.items():
        if 0 <= idx_ov < len(normalized):
            if ov_hint.target_date is not None and "preferred_date" not in normalized[idx_ov]:
                normalized[idx_ov]["preferred_date"] = ov_hint.target_date
            if ov_hint.period is not None and "preferred_period" not in normalized[idx_ov]:
                normalized[idx_ov]["preferred_period"] = ov_hint.period
            if ov_hint.weekday is not None and "preferred_weekday" not in normalized[idx_ov]:
                normalized[idx_ov]["preferred_weekday"] = ov_hint.weekday

    target_date: date | None = None
    target_period: str | None = None
    deadline_date = _parse_deadline_hint(instruction, now)
    if instruction and not step_overrides:
        global_hint = _parse_date_period_hint(instruction, now)
        target_date, target_period = global_hint.target_date, global_hint.period

    # 关键：找槽前精确排除原大任务自身占用的忙碌区间，并确保忙碌窗口覆盖所有目标日期（含跨周星期顺延）
    days_fwd = SLOT_MAX_DAYS + 2
    anchor_dates = [d for d in [
        task.start_time.date() if task.start_time else None,
        target_date,
        deadline_date,
        *(it.get("preferred_date") for it in normalized if isinstance(it.get("preferred_date"), date)),
        *(
            it["preferred_date"] + timedelta(days=7)
            for it in normalized
            if isinstance(it.get("preferred_date"), date) and isinstance(it.get("preferred_weekday"), int)
        ),
    ] if d is not None and d > now.date()]
    if anchor_dates:
        max_ahead = (max(anchor_dates) - now.date()).days
        days_fwd = max(days_fwd, min(max_ahead, MAX_PREF_AHEAD_DAYS) + SLOT_MAX_DAYS + 2)
    busy = busy_intervals(db, days_back=0, days_fwd=days_fwd, exclude_task_id=task.id)
    lunch = (s.lunch_start_min, s.lunch_end_min) if s.lunch_enabled else None
    avoid = parse_avoid_windows(inj.all)
    phil_ids = {p.strip() for p in (s.ai_philosophy or "").split(",") if p.strip()}
    mit3 = "mit-3" in phil_ids
    high_counts = (
        day_high_priority_counts(db, days_back=0, days_fwd=days_fwd, exclude_task_id=task.id)
        if mit3
        else None
    )

    env = _SplitScheduleEnv(
        busy=busy,
        day_start_min=s.calendar_start_min,
        day_end_min=s.calendar_end_min,
        lunch=lunch,
        day_budget=s.work_minutes_per_day,
        avoid_windows=avoid,
        energy=energy,
        day_high_count=high_counts,
        max_high_per_day=3 if mit3 else None,
        mode=effective_mode,
        now=now,
        target_date=target_date,
        target_period=target_period,
        deadline_date=deadline_date,
    )
    scheduled_items = _schedule_split_items(
        normalized,
        source_task=task,
        env=env,
    )

    payload = {
        "source_task_id": task.id,
        "source_title": task.title,
        "source_start": task.start_time.isoformat(timespec="seconds") if task.start_time else None,
        "source_end": task.end_time.isoformat(timespec="seconds") if task.end_time else None,
        "source_duration": actual_duration,
        "source_project_id": task.project_id,
        "source_project_name": proj_name,
        "source_priority": task.priority or 2,
        "source_notes": task.notes,
        "source_key": task.source_key,
        "source_fingerprint": task.source_fingerprint,
        "source_evidence": task.source_evidence,
        "mode": effective_mode,
        "fallback_rule": fallback_rule,
        "headline": headline,
        "rationale": rationale,
        "items": scheduled_items,
    }
    scheduled_n = sum(1 for it in scheduled_items if it["start"])
    unscheduled_n = len(scheduled_items) - scheduled_n
    if fallback_rule:
        summary = f"已按规则将「{task.title}」均分为 {len(scheduled_items)} 个拆解任务块"
    elif previous_items:
        summary = f"已按你的要求重新调整「{task.title}」的拆解方案（共 {len(scheduled_items)} 块）"
    else:
        summary = f"已为「{task.title}」生成 {len(scheduled_items)} 个拆解任务块"
    if unscheduled_n:
        summary += f"（{scheduled_n} 块已排期，{unscheduled_n} 块暂无空档可手选时间或暂入收件箱）"
    else:
        summary += "并完成保序排期，采纳后将替代原任务。"
    if fallback_rule:
        summary += "（配置并开启大模型后可按内容语义智能拆解）"
    return payload, summary


def create_split_proposal(
    db: Session,
    task_id: str,
    *,
    mode: str = "auto",
    instruction: str | None = None,
    allow_rule_fallback: bool = True,
    broadcast: bool = False,
) -> Proposal:
    """对指定任务执行 AI 拆解（或 AI 不可用时零 LLM 规则兜底）与保序排期，生成 kind="split" 草案卡并落锚点消息。"""
    payload, summary = build_split_plan(
        db,
        task_id,
        mode=mode,
        instruction=instruction,
        allow_rule_fallback=allow_rule_fallback,
        retry=False,
    )
    _supersede_pending_splits(db, payload["source_task_id"])
    proposal = ai_data.create_proposal(db, kind="split", payload=payload)
    ai_data.append_message(db, role="assistant", content=summary, proposal_id=proposal.id)
    if broadcast:
        workflows.broadcast({
            "type": "split",
            "proposal_id": proposal.id,
            "headline": payload["headline"],
        })
    scheduled_n = sum(1 for it in payload["items"] if it["start"])
    logger.info(
        "[task_split] 任务 %s「%s」已生成拆解草案 %s（%d 块，%d 块已排期）",
        payload["source_task_id"], payload["source_title"], proposal.id,
        len(payload["items"]), scheduled_n,
    )
    return proposal
