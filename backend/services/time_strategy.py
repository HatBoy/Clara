"""在不写日历的前提下对照候选排期，以及用户实际调整过的计划时长。"""
import logging
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.orm import Session

from models import AppSettings, BehaviorEvent, EstimatePreference, MemoryRule, Subtask, Task

logger = logging.getLogger(__name__)
from services.job_rules import MEETING_KEYWORDS_RE
from services.settings import DEFAULTS
from services.tasks import expand_occurrences, list_tasks, normalize_title

FOCUS_MIN = 60


def _longest(lo, hi, busy):
    cursor, longest = lo, 0
    for start, end in sorted(busy):
        if start >= hi:
            break
        if end <= cursor:
            continue
        longest = max(longest, (start - cursor).total_seconds() / 60)
        cursor = max(cursor, end)
    return int(max(longest, (hi - cursor).total_seconds() / 60))


def focus_preview(db: Session, task_id: str, original: date, day: date, start_min: int, end_min: int, *, earlier=()):
    task = db.get(Task, task_id)
    if not task or task.is_deleted or task.all_day or end_min <= start_min:
        raise ValueError('无效的候选区间或任务')
    midnight = datetime.combine(day, time.min)
    settings = db.get(AppSettings, 1)
    def setting(key):
        return getattr(settings, key) if settings else DEFAULTS[key]
    def at(minute):
        return midnight + timedelta(minutes=minute)
    def buffered(begin, end, title):
        if setting('meeting_buffer_enabled') and MEETING_KEYWORDS_RE.search(title):
            from agents.engine import MEETING_HEAD_MIN, MEETING_TAIL_MIN
            return begin - timedelta(minutes=MEETING_HEAD_MIN), end + timedelta(minutes=MEETING_TAIL_MIN)
        return begin, end
    lo, hi = at(setting('calendar_start_min')), at(setting('calendar_end_min'))
    others = [(at(setting('lunch_start_min')), at(setting('lunch_end_min')))] if setting('lunch_enabled') else []
    removed = []
    for row in list_tasks(db, start=midnight, end=at(1440)):
        if not row.start_time:
            continue
        span = (row.end_time - row.start_time if row.end_time else
                timedelta(minutes=1440 if row.all_day else row.duration_mins or 60))
        starts = (expand_occurrences(row, midnight - span, at(1440)) if row.recurrence_rule else [row.start_time])
        for begin in starts:
            dest = removed if row.id == task_id and begin.date() == original else others
            dest.append(buffered(begin, begin + span, row.title))
    others.extend(buffered(begin, end, title) for begin, end, title in earlier)
    new = buffered(at(start_min), at(end_min), task.title)
    before = _longest(lo, hi, others + removed)
    after = _longest(lo, hi, others + [new])
    lost = day == date.today() + timedelta(days=1) and before >= FOCUS_MIN > after
    alternative = None
    if lost:
        for m in sorted(range(setting('calendar_start_min'), setting('calendar_end_min'), 15), key=lambda x: abs(x-start_min)):
            candidate = buffered(at(m), at(m+end_min-start_min), task.title)
            if (candidate[0] < lo or candidate[1] > hi or
                    any(a < candidate[1] and candidate[0] < b for a,b in others)):
                continue
            if _longest(lo, hi, others + [candidate]) >= FOCUS_MIN:
                alternative = at(m).strftime('%H:%M')
                break
    return {'before':before, 'after':after, 'last_focus':lost, 'alternative':alternative}


def nightly_focus_note(db, draft, tomorrow):
    """同日夜间认领只写一张卡；只对确实会占掉明日末段专注时间的预排出声。"""
    earlier = []
    for item in draft:
        if not item.get('task_id') or not item.get('start'):
            continue
        start = datetime.fromisoformat(item['start'])
        if start.date() != tomorrow:
            continue
        minute = start.hour * 60 + start.minute
        end = minute + int(item.get('duration') or 60)
        if end > 1440:
            continue
        proposed = (start, start + timedelta(minutes=end-minute), item.get('title') or '')
        if not MEETING_KEYWORDS_RE.search(proposed[2]):
            earlier.append(proposed)
            continue
        try:
            delta = focus_preview(db, item['task_id'], tomorrow, tomorrow, minute, end, earlier=earlier)
        except ValueError:
            continue
        earlier.append(proposed)
        if delta['last_focus']:
            alt = f"；可考虑 {delta['alternative']}" if delta['alternative'] else '；当日未找到保留完整专注时间的替代槽'
            return f"若采纳「{item['title']}」，明天最长连续空档由 {delta['before']} 缩至 {delta['after']} 分钟{alt}。日历尚未修改。"
    return None


def weekly_calibrations(db: Session, *, now=None):
    now = now or datetime.now()
    rows = db.execute(select(BehaviorEvent, Task.title).join(Task, Task.id == BehaviorEvent.task_id).where(
        BehaviorEvent.created_at >= now - timedelta(days=7), BehaviorEvent.created_at <= now,
        BehaviorEvent.kind == 'resize', BehaviorEvent.planned_min.is_not(None)))
    groups = defaultdict(lambda: defaultdict(list))
    names = {}
    for event, title in rows:
        key = normalize_title(title)
        if (event.context or {}).get("temporary_exception"):
            continue
        if not key or not event.planned_min or not event.delta_min or event.created_at.weekday() >= 5:
            continue
        names[key] = title
        groups[key][event.created_at.date()].append((event.planned_min,event.planned_min+event.delta_min))
    result = []
    for key, days in groups.items():
        if len(days) < 3:
            continue
        old, new = (round(median([median(v[i] for v in events) for events in days.values()])) for i in (0,1))
        if 0 < new <= 1440 and abs(new-old) >= 5 and calibrated_estimate(db,names[key]) != new:
            result.append({'title':names[key], 'previous':old, 'minutes':new, 'days':len(days)})
    return sorted(result, key=lambda item:(-item['days'],item['title']))


def calibrated_estimate(db: Session, title: str):
    row = db.get(EstimatePreference, normalize_title(title))
    return row.minutes if row else None


def accept_calibration(db: Session, title: str, minutes: int):
    if not any(item['title'] == title and item['minutes'] == minutes for item in weekly_calibrations(db)):
        if calibrated_estimate(db, title) == minutes:
            return
        raise ValueError('估时证据已变化，请刷新')
    db.merge(EstimatePreference(title_key=normalize_title(title), minutes=minutes))
    db.commit()


def pause_this_week(db: Session, rule_id: str, pause: bool):
    row = db.get(MemoryRule, rule_id)
    if not row:
        raise ValueError('规则已不存在')
    row.pause_until = date.today() + timedelta(days=6-date.today().weekday()) if pause else None
    db.commit()
    return row


def day_overload_check(db: Session, day: date) -> dict | None:
    """日视图会议过载检测（Standards 硬违规 2 下沉后端单源）：
    ① 连续 ≥3 场活跃会议且相邻间隔 <30m；② 上午（<12:00）或下午（≥12:00）会议累计 ≥3.5h。
    当日已存在「精力恢复」任务时直接返回 None。"""
    midnight = datetime.combine(day, time.min)
    day_end_dt = midnight + timedelta(days=1)
    settings = db.get(AppSettings, 1)
    end_min = settings.calendar_end_min if settings else DEFAULTS["calendar_end_min"]
    start_min = settings.calendar_start_min if settings else DEFAULTS["calendar_start_min"]

    active: list[tuple[int, int, str]] = []
    for row in list_tasks(db, start=midnight, end=day_end_dt):
        if row.is_deleted or row.done_at is not None or row.all_day or row.start_time is None:
            continue
        span_min = (
            int((row.end_time - row.start_time).total_seconds() // 60)
            if row.end_time and row.end_time > row.start_time
            else (row.duration_mins or 60)
        )
        starts = (
            expand_occurrences(row, midnight - timedelta(minutes=span_min), day_end_dt)
            if row.recurrence_rule
            else [row.start_time]
        )
        for s in starts:
            if s.date() != day:
                continue
            if "精力恢复" in (row.title or ""):
                return None
            s_min = s.hour * 60 + s.minute
            e_min = min(1440, s_min + max(15, span_min))
            active.append((s_min, e_min, row.title or ""))

    meetings = sorted(
        [(s, e, t) for s, e, t in active if MEETING_KEYWORDS_RE.search(t)],
        key=lambda x: x[0],
    )
    if len(meetings) < 2:
        return None

    def _fmt(m: int) -> str:
        return f"{m // 60:02d}:{m % 60:02d}"

    def _clamp_buf(anchor: int) -> tuple[int, int]:
        lo = max(start_min, min(anchor, end_min - 30))
        return lo, min(lo + 30, end_min)

    # 条件 1：连续 ≥3 场会议且相邻间隔 <30m
    chain = [meetings[0]]
    chain_end = meetings[0][1]
    for cur in meetings[1:]:
        if cur[0] - chain_end < 30:
            chain.append(cur)
            chain_end = max(chain_end, cur[1])
        else:
            if len(chain) >= 3:
                break
            chain = [cur]
            chain_end = cur[1]
    if len(chain) >= 3:
        b_start, b_end = _clamp_buf(chain_end)
        return {
            "day": day.isoformat(),
            "reason": f"检测到连续 {len(chain)} 场背靠背会议（{_fmt(chain[0][0])}–{_fmt(chain_end)}），建议留出恢复缓冲",
            "buf_start_min": b_start,
            "buf_end_min": b_end,
        }

    # 条件 2：单半天会议累计 ≥3.5h（210m）
    am_mins = pm_mins = 0
    am_last = pm_last = 720
    for s_min, e_min, _ in meetings:
        dur = max(0, e_min - s_min)
        if s_min < 720:
            am_mins += dur
            am_last = max(am_last, e_min)
        else:
            pm_mins += dur
            pm_last = max(pm_last, e_min)
    if am_mins >= 210 or pm_mins >= 210:
        is_am = am_mins >= pm_mins
        hrs = round((am_mins if is_am else pm_mins) / 60, 1)
        b_start, b_end = _clamp_buf(am_last if is_am else pm_last)
        return {
            "day": day.isoformat(),
            "reason": f"{'上午' if is_am else '下午'}会议累计已达 {hrs:g}h，建议插入 30m 精力缓冲",
            "buf_start_min": b_start,
            "buf_end_min": b_end,
        }
    return None


def icebreak_stalled_task(db: Session, task_id: str) -> Task:
    """滞留任务 15 分钟微启动破冰（Batch 4 提案 3 智能混合版）：
    模型已激活时尝试调 build_hardtask_brief 拆 2–5 步并全部挂入原任务子任务清单，
    提取第 1 步作为 15 分钟微启动破冰块自动落位；未激活或 LLM 失败时无缝降级零 LLM 规则破冰。"""
    from agents import nodes as agents_nodes
    from agents.engine import plan_slots
    from schemas import TaskCreate
    from services.ai_data import injected_rules
    from services.llm import check_ai
    from services.settings import get_settings
    from services.tasks import SLOT_MAX_DAYS, busy_intervals, create_task, get_task

    src = get_task(db, task_id)
    if src is None:
        raise KeyError('任务不存在或已删除')
    short = (src.title or '任务').strip()[:18]
    s = get_settings(db)
    now = datetime.now().replace(second=0, microsecond=0)
    inj = injected_rules(db, settings=s, with_personality=False)

    # 智能混合：模型可用时优先拆解具体执行阶梯，失败静默降级零 LLM 确定性破冰
    llm_steps: list[str] = []
    if check_ai(db, settings=s) is None:
        try:
            payload = {
                "task_id": src.id,
                "title": src.title,
                "duration_mins": src.duration_mins,
                "priority": src.priority,
                "notes": (src.notes or "").strip()[:60],
                "created_at": (src.created_at.date().isoformat()
                               if src.created_at else now.date().isoformat()),
                "reschedule_count": src.reschedule_count or 0,
            }
            parsed = agents_nodes.build_hardtask_brief(
                payload, inj.all, now.date().isoformat(), core_rules=inj.core
            )
            if parsed and isinstance(parsed.get("steps"), list):
                llm_steps = [
                    str(st).strip()[:40] for st in parsed["steps"]
                    if isinstance(st, str) and str(st).strip()
                ][:5]
        except Exception as exc:
            logger.warning("破冰 LLM 拆步失败，降级零 LLM 破冰：%s", exc)

    first_step = llm_steps[0] if llm_steps else None
    ice_title = f'破冰·{(first_step or short)[:25]}'[:30]
    busy = busy_intervals(db, days_back=0, days_fwd=SLOT_MAX_DAYS + 1)
    lunch = (s.lunch_start_min, s.lunch_end_min) if s.lunch_enabled else None
    finals = plan_slots(
        entries=[{
            'key': 'ice', 'title': ice_title, 'priority': 1,
            'duration': 15, 'from': now, 'same_clock_first': False,
        }],
        busy=busy, now=now,
        day_start_min=s.calendar_start_min, day_end_min=s.calendar_end_min,
        lunch=lunch, use_ai=False, day_budget=s.work_minutes_per_day,
        rules=inj.all,
    )
    slot = finals.get('ice')
    body = TaskCreate(
        title=ice_title,
        duration_mins=15,
        start_time=slot,
        end_time=(slot + timedelta(minutes=15)) if slot is not None else None,
        project_id=src.project_id,
        priority=1,
        notes=(
            f'针对「{src.title}」的 15 分钟微启动第一步：{first_step}'
            if first_step
            else f'针对「{src.title}」的 15 分钟最小启动破冰块：只做第一步打开局面，不追求一次做完。'
        ),
    )
    created = create_task(db, body)
    # 同步将拆解步骤（或默认启动项）写入原任务子任务清单（去重）
    steps_to_add = llm_steps if llm_steps else [f'15 分钟启动：{short}']
    existing_subs = list(db.scalars(select(Subtask).where(Subtask.task_id == src.id)))
    existing_titles = {sub.title for sub in existing_subs}
    added = 0
    for st in steps_to_add:
        if st not in existing_titles:
            db.add(Subtask(task_id=src.id, title=st, sort_order=len(existing_subs) + added))
            existing_titles.add(st)
            added += 1
    if added:
        db.commit()
    logger.info(
        '滞留任务破冰：src=%s「%s」→ ice=%s（%s，steps=%d）',
        src.id, src.title, created.id,
        slot.isoformat(timespec='minutes') if slot else '收件箱',
        len(steps_to_add),
    )
    return created
