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

import json
import logging
import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta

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
NO_SLOT_REASON = "未来 7 天内暂无合适空档"


class TaskSplitConflictError(ValueError):
    """目标任务状态不允许拆解（已完成 / 已被拆解替换）→ router 翻译为 409。"""


class TaskSplitUnavailableError(RuntimeError):
    """AI 不可用或 LLM 拆解生成失败 → router 翻译为 503。"""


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
        cleaned.append({
            "title": _clamp_title(title, source_title, i),
            "duration": _snap_duration(entry.get("duration"), default=60),
            "priority": default_priority,
            "energy": energy,
            "notes": notes,
        })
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


def _schedule_split_items(
    items: list[dict],
    *,
    source_task: Task,
    env: _SplitScheduleEnv,
) -> list[dict]:
    """按步骤顺序为拆解块分配槽位，严守顺序硬约束、同日 ≥15m 缓冲与 7 天窗口边界。"""
    now = env.now.replace(second=0, microsecond=0)
    # 已排期且位于未来（或今日尚未开始）的原任务：首块优先承接原计划启动时刻
    inherit_start = (
        source_task.start_time is not None
        and not source_task.all_day
        and source_task.start_time >= now
    )
    first_from = source_task.start_time.replace(second=0, microsecond=0) if inherit_start else now
    horizon_dates = {
        first_from.date() + timedelta(days=i) for i in range(SLOT_MAX_DAYS + 1)
    }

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

        def _pick(search_from: datetime, allowed: set[date]) -> datetime | None:
            if not allowed:
                return None
            cands = candidate_slots(
                search_from,
                dur,
                busy_acc,
                day_start_min=env.day_start_min,
                day_end_min=env.day_end_min,
                lunch=env.lunch,
                morning_only=morning,
                same_clock_first=False,
                day_load=day_load,
                day_budget=env.day_budget,
                allowed_dates=allowed,
                anchor_mins=anchors,
                avoid_windows=env.avoid_windows,
                day_high_count=high_counts if is_high else None,
                max_high_per_day=env.max_high_per_day if is_high else None,
                k=1,
            )
            return cands[0] if cands else None

        slot: datetime | None = None
        # 智能跨日分散：default/spread_days 当同日已排足够拆解块时优先顺延次日，无后续槽则回落当日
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


def _supersede_pending_splits(db: Session, source_task_id: str) -> None:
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
    task = tasks_svc.get_task(db, task_id)
    if task is None:
        raise KeyError(task_id)
    if task.done_at is not None:
        raise TaskSplitConflictError("已完成任务无法拆解")
    if task.replaced_by_split_at is not None:
        raise TaskSplitConflictError("该任务已被拆解替换")
    if task.recurrence_rule or task.parent_id is not None:
        raise ValueError("重复系列及其单次例外暂不支持直接拆解")

    s = get_settings(db)
    gate = check_ai(db, settings=s)
    if gate is not None and not allow_rule_fallback:
        raise TaskSplitUnavailableError(gate.message)

    inj = ai_data.injected_rules(db, settings=s)
    energy = stats.energy_peak_low(db)
    proj_name = None
    if task.project_id:
        proj = db.get(Project, task.project_id)
        if proj is not None and not proj.is_deleted:
            proj_name = proj.name

    orig_duration = tasks_svc._task_dur(task) or 120
    default_priority = task.priority or 2
    fallback_rule = False
    fallback_reason: str | None = None
    normalized: list[dict] = []
    headline = ""
    rationale = ""

    if gate is not None:
        fallback_rule = True
        fallback_reason = gate.reason
        normalized = _build_rule_fallback_items(
            task.title, orig_duration, mode=mode, default_priority=default_priority,
        )
        headline = f"按规则将「{task.title}」均分为 {len(normalized)} 块"[:TITLE_MAX_LEN]
        rationale = "当前未开启 AI 或未激活模型，已按 60–90 分钟规则均匀切块并留 15 分钟缓冲排期；配置模型后可按内容语义智能拆解。"
    else:
        subtasks_ctx = [
            {"title": st.title, "done": bool(st.done)}
            for st in getattr(task, "subtasks", None) or []
        ]
        user_payload: dict = {
            "task": {
                "title": task.title,
                "duration_mins": orig_duration,
                "start_time": task.start_time.isoformat(timespec="minutes") if task.start_time else None,
                "end_time": task.end_time.isoformat(timespec="minutes") if task.end_time else None,
                "priority": default_priority,
                "project": proj_name,
                "notes": task.notes,
                "subtasks": subtasks_ctx,
            },
            "memory_rules": clip_rules(inj.all),
            "mode": mode,
        }
        if energy is not None:
            user_payload["energy"] = energy
        if instruction:
            user_payload["instruction"] = instruction

        llm_err_msg: str | None = None
        llm_err_reason = "llm_error"
        raw: str | None = None
        try:
            raw = llm_svc.call_llm(
                [
                    {"role": "system", "content": TASK_SPLIT_PROMPT},
                    {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
                ],
                json_mode=True,
                max_tokens=1000,
            )
        except NoActiveModelError:
            llm_err_msg = "请先配置并激活大模型后再使用智能拆解"
            llm_err_reason = "no_model"
        except Exception as exc:
            logger.warning("[task_split] LLM 调用失败：%s", exc)
            llm_err_msg = "任务拆解生成失败，请稍后重试"

        if raw is not None:
            parsed = loads_obj(raw)
            if isinstance(parsed, dict):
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
                    llm_err_msg = "未能生成有效的拆解步骤，请稍后重试"
            else:
                llm_err_msg = "任务拆解输出解析失败，请稍后重试"

        if not normalized:
            if not allow_rule_fallback:
                raise TaskSplitUnavailableError(llm_err_msg or "任务拆解生成失败，请稍后重试")
            fallback_rule = True
            fallback_reason = llm_err_reason
            normalized = _build_rule_fallback_items(
                task.title, orig_duration, mode=mode, default_priority=default_priority,
            )
            headline = f"按规则将「{task.title}」均分为 {len(normalized)} 块"[:TITLE_MAX_LEN]
            rationale = "智能拆解暂不可用，已按规则均匀切块排期；配置可用模型后可按内容语义智能拆解。"

    now = datetime.now().replace(second=0, microsecond=0)
    # 关键：找槽前精确排除原大任务自身占用的忙碌区间
    days_fwd = SLOT_MAX_DAYS + 2
    if task.start_time is not None and task.start_time.date() > now.date():
        days_fwd = max(days_fwd, (task.start_time.date() - now.date()).days + SLOT_MAX_DAYS + 2)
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
        mode=mode,
        now=now,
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
        "source_duration": orig_duration,
        "source_project_id": task.project_id,
        "source_project_name": proj_name,
        "source_priority": task.priority or 2,
        "source_notes": task.notes,
        "source_key": task.source_key,
        "source_fingerprint": task.source_fingerprint,
        "source_evidence": task.source_evidence,
        "mode": mode,
        "fallback_rule": fallback_rule,
        "fallback_reason": fallback_reason,
        "headline": headline,
        "rationale": rationale,
        "items": scheduled_items,
    }

    _supersede_pending_splits(db, task.id)
    proposal = ai_data.create_proposal(db, kind="split", payload=payload)
    scheduled_n = sum(1 for it in scheduled_items if it["start"])
    unscheduled_n = len(scheduled_items) - scheduled_n
    if fallback_rule:
        summary = f"已按规则将「{task.title}」均分为 {len(scheduled_items)} 个拆解任务块"
    else:
        summary = f"已为「{task.title}」生成 {len(scheduled_items)} 个拆解任务块"
    if unscheduled_n:
        summary += f"（{scheduled_n} 块已排期，{unscheduled_n} 块暂无空档可手选时间或暂入收件箱）"
    else:
        summary += "并完成保序排期，采纳后将替代原任务。"
    if fallback_rule:
        summary += "（配置并开启大模型后可按内容语义智能拆解）"
    ai_data.append_message(db, role="assistant", content=summary, proposal_id=proposal.id)
    if broadcast:
        workflows.broadcast({
            "type": "split",
            "proposal_id": proposal.id,
            "headline": headline,
        })
    logger.info(
        "[task_split] 任务 %s「%s」已生成拆解草案 %s（%d 块，%d 块已排期）",
        task.id, task.title, proposal.id, len(scheduled_items), scheduled_n,
    )
    return proposal
