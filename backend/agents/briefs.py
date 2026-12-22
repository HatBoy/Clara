"""非对话图定时简报与纪要提炼模块（独立于对话状态图 agents/graph.py）。

收拢五类独立运行器及其提示构建与输出解析：
1. 晨间预检 / 前夜综述：run_preflight（含零 LLM 生日/纪念日前瞻 _birthday_inbox_items）
2. 会前准备：run_meeting_prep + build_prep_brief + _parse_prep_out
3. 会后纪要：run_meeting_minutes + build_minutes_brief + _parse_minutes_out
4. 高难任务拆解入口：run_hard_task + build_hardtask_brief + _parse_hardtask_out
5. 自定义简报：run_custom_brief + build_custom_brief + _parse_brief_out

分层纪律：
- 本模块只经 services.* seam 读取数据，零直接 ORM 查询；
- services 一律函数内延迟 import——调用时点解析模块属性，便于测试替身注入；
- 所有非空 LLM 输出经 loads_obj 三层防御解析。
"""

import json
import logging
import re
from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from agents.parsing import loads_obj
from agents.prompts import assemble_system_prompt

logger = logging.getLogger(__name__)

# —— 生日/纪念日前瞻（晨间零 LLM） ——————————————————————————————————————————

_BIRTHDAY_RE = re.compile(r"生日|纪念日")
_BIRTHDAY_LOOKAHEAD_DAYS = 7

# —— 输出 token 预算 ————————————————————————————————————————————————————————

_PREP_MAX_TOKENS = 1200
_MINUTES_MAX_TOKENS = 1200
_HARDTASK_MAX_TOKENS = 800
_BRIEF_MAX_TOKENS = 800


# —— 1. 晨间简报 / 前夜综述 ——————————————————————————————————————————————————


def _birthday_inbox_items(db: Session, day: date) -> list[dict]:
    """未来 7 天已排期任务标题命中生日/纪念日 → 礼物准备待办条目（去重：近
    7 天已出的 kind=inbox 卡里有同名条目不再重出）。纯规则零 LLM。"""
    from services.ai_data import recent_inbox_proposal_titles
    from services.tasks import expand_occurrences, list_tasks

    lo = datetime(day.year, day.month, day.day)
    hi = lo + timedelta(days=_BIRTHDAY_LOOKAHEAD_DAYS + 1)
    hits: list[dict] = []
    seen_occ: set[tuple[str, date]] = set()
    for t in list_tasks(db, start=lo, end=hi):
        if not _BIRTHDAY_RE.search(t.title or ""):
            continue
        if getattr(t, "recurrence_rule", None):
            occs = expand_occurrences(t, lo, hi)
        else:
            occs = [t.start_time] if t.start_time and lo <= t.start_time < hi else []
        for occ in occs:
            k = (t.title, occ.date())
            if k in seen_occ:
                continue
            seen_occ.add(k)
            hits.append({
                "title": f"为「{t.title[:22]}」准备礼物",
                "duration": 30,
                "notes": f"{occ:%m-%d} {t.title}，提前选购与包装",
            })
    if not hits:
        return []
    seen = recent_inbox_proposal_titles(db, days=_BIRTHDAY_LOOKAHEAD_DAYS)
    return [h for h in hits if h["title"] not in seen]


def run_preflight(db: Session, day: date) -> dict:
    """晨间简报 / 前夜综述独立入口（services/workflows.py 消费，签名冻结）：
    调用 strategist 子图 cron 形态（morning / nightly），保留静好分支零 LLM 早退、
    晨间生日前瞻礼物卡（低介入档跳过）与 memory 问询 question 行锚定。"""
    from services.ai_data import append_message, create_proposal, injected_rules, trust_tier
    from services.tasks import expand_occurrences, list_tasks

    lo = datetime(day.year, day.month, day.day)
    hi = lo + timedelta(days=1)
    tasks = [
        t for t in list_tasks(db, start=lo, end=hi)
        if not getattr(t, "recurrence_rule", None) or expand_occurrences(t, lo, hi)
    ]
    is_eve = day > date.today()
    birthday_note = ""
    if not is_eve:
        if trust_tier(db) == "low":
            logger.info("[preflight] 低介入档：生日前瞻卡跳过（近14天采纳率<30%）")
        else:
            gifts = _birthday_inbox_items(db, day)
            if gifts:
                gift_prop = create_proposal(db, kind="inbox", payload={"items": gifts})
                append_message(
                    db,
                    role="assistant",
                    content=f"未来 {_BIRTHDAY_LOOKAHEAD_DAYS} 天内有生日/纪念日事项，已出「准备礼物」待办卡，记得提前安排～",
                    proposal_id=gift_prop.id,
                )
                birthday_note = f"（另：未来 {len(gifts)} 项生日/纪念日，已出礼物准备待办卡）"
    if not tasks:
        quiet = f"{day.month}月{day.day}日没有已排期日程，节奏放松"
        return {
            "preflight": {"headline": f"{quiet}～", "checklist": []},
            "final_reply": f"{quiet}的一天，无需特别准备。{birthday_note}".rstrip(),
        }

    rules = injected_rules(db).all
    from agents.strategist import strategist_app

    result = strategist_app.invoke({
        "user_input": "",
        "memory_rules": rules,
        "pending": None,
        "trigger": "nightly" if is_eve else "morning",
    })
    out = {
        "preflight": result.get("preflight") or {"headline": "简报生成失败", "checklist": []},
        "final_reply": result.get("final_reply") or "",
    }
    if birthday_note:
        out["final_reply"] += birthday_note
    question = result.get("question_plan")
    if isinstance(question, dict) and question.get("kind") == "memory":
        row = create_proposal(
            db,
            kind="question",
            payload={
                "kind": "memory",
                "entries": [],
                "rule": question.get("rule") or {},
                "ask_text": question.get("ask_text") or out["final_reply"],
            },
        )
        out["question_proposal_id"] = row.id
    return out


# —— 2. 会前准备（prep 定时流） ——————————————————————————————————————————————


def _parse_prep_out(out: str, valid_ids: set[str]) -> tuple[list[dict], str]:
    """会前准备 LLM 输出解析 → (meetings 条目, reply)。
    task_id 不在白名单、headline 非法或 checklist 全空的会议整条丢弃。"""
    data = loads_obj(out)
    if data is None:
        return [], ""
    meetings: list[dict] = []
    for m in data.get("meetings") or []:
        if not isinstance(m, dict):
            continue
        tid = m.get("task_id")
        headline = m.get("headline")
        if not isinstance(tid, str) or tid not in valid_ids:
            continue
        if not isinstance(headline, str) or not headline.strip():
            continue
        checklist = []
        for item in (m.get("checklist") or [])[:6]:
            if isinstance(item, str) and item.strip():
                checklist.append(item.strip()[:40])
        if not checklist:
            continue
        meetings.append({
            "task_id": tid,
            "headline": headline.strip()[:30],
            "checklist": checklist,
        })
    reply = data.get("reply")
    return meetings, (reply.strip() if isinstance(reply, str) else "")


def build_prep_brief(
    meetings_payload: list[dict],
    memory_rules: list[str],
    target_day_iso: str,
    *,
    core_rules: list[str] | None = None,
) -> tuple[list[dict], str]:
    """会前准备核心：多会议合并单次 LLM → (meetings 条目, reply)。"""
    from agents.prompts import PREP_PROMPT
    from services.llm import call_llm

    system_content = assemble_system_prompt(
        memory_rules, PREP_PROMPT, core_rules=core_rules
    )
    out = call_llm(
        [
            {"role": "system", "content": system_content},
            {
                "role": "user",
                "content": json.dumps(
                    {"target_date": target_day_iso, "meetings": meetings_payload},
                    ensure_ascii=False,
                ),
            },
        ],
        json_mode=True,
        max_tokens=_PREP_MAX_TOKENS,
    )
    return _parse_prep_out(out, {m["task_id"] for m in meetings_payload})


def run_meeting_prep(db: Session, day: date) -> dict:
    """会前准备独立入口（services/workflows.py prep 流消费，签名冻结）：
    规则识别重要会议 → 回放近期已决 prep 史与上期纪要行动项 → 单次 LLM 生成准备清单。"""
    from services.ai_data import injected_rules, recent_prep_history
    from services.job_rules import pick_important_meetings
    from services.tasks import _task_dur, minutes_carryover_for_task

    meetings = pick_important_meetings(db, day)
    if not meetings:
        return {"meetings": [], "final_reply": ""}

    hist = recent_prep_history(db, days=30, limit=20)
    payload = []
    for t, occ in meetings:
        entry = {
            "task_id": t.id,
            "title": t.title,
            "start": occ.isoformat(),
            "priority": t.priority,
            "duration_mins": _task_dur(t),
            "notes": (t.notes or "").strip()[:60],
            "recurrence": t.recurrence_rule is not None,
        }
        if t.id in hist:
            entry["history"] = hist[t.id]
        carry = minutes_carryover_for_task(db, t.id)
        if carry:
            entry["minutes_carryover"] = carry
        payload.append(entry)

    inj = injected_rules(db)
    parsed, reply = build_prep_brief(
        payload, inj.all, day.isoformat(), core_rules=inj.core
    )
    by_id = {p["task_id"]: p for p in payload}
    meetings_out = [
        {
            "task_id": m["task_id"],
            "title": by_id[m["task_id"]]["title"],
            "start": by_id[m["task_id"]]["start"],
            "headline": m["headline"],
            "checklist": m["checklist"],
        }
        for m in parsed
    ]
    return {"meetings": meetings_out, "final_reply": reply}


# —— 3. 会后纪要行动项提炼 ——————————————————————————————————————————————————


def _parse_minutes_out(out: str) -> tuple[str, list[dict], str]:
    """会后纪要 LLM 输出解析 → (headline, items, reply)。"""
    data = loads_obj(out)
    if data is None:
        return "", [], ""
    headline = data.get("headline")
    headline = headline.strip()[:30] if isinstance(headline, str) else ""
    items: list[dict] = []
    for it in (data.get("items") or [])[:8]:
        if not isinstance(it, dict):
            continue
        title = it.get("title")
        if not isinstance(title, str) or not title.strip():
            continue
        dur = it.get("duration")
        if isinstance(dur, bool) or not isinstance(dur, int) or dur < 1:
            dur = None
        else:
            dur = min(dur, 1440)
        prio = it.get("priority")
        prio = prio if isinstance(prio, int) and prio in (1, 2, 3) else 2
        notes = it.get("notes")
        notes = (
            notes.strip()[:60]
            if isinstance(notes, str) and notes.strip()
            else None
        )
        items.append({
            "title": title.strip()[:30],
            "duration": dur,
            "priority": prio,
            "notes": notes,
        })
    reply = data.get("reply")
    return headline, items, (reply.strip() if isinstance(reply, str) else "")


def build_minutes_brief(
    meeting_payload: dict | None,
    minutes_text: str,
    memory_rules: list[str],
    *,
    core_rules: list[str] | None = None,
    existing_titles: list[str] | None = None,
    retry: bool = True,
) -> tuple[str, list[dict], str]:
    """会后行动项提炼核心（浮层 / 聊天入口共用）：单次 LLM 提取行动项。"""
    from agents.prompts import MINUTES_PROMPT
    from services.llm import call_llm

    system_content = assemble_system_prompt(
        memory_rules, MINUTES_PROMPT, core_rules=core_rules
    )
    out = call_llm(
        [
            {"role": "system", "content": system_content},
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "meeting": meeting_payload,
                        "minutes_text": minutes_text,
                        "existing_titles": existing_titles or [],
                    },
                    ensure_ascii=False,
                ),
            },
        ],
        json_mode=True,
        max_tokens=_MINUTES_MAX_TOKENS,
        retry=retry,
    )
    return _parse_minutes_out(out)


def run_meeting_minutes(db: Session, task_id: str | None, text: str) -> dict:
    """会后纪要提炼独立入口（routers/ai_coach.py meeting-minutes 端点消费）。"""
    from services.ai_data import injected_rules
    from services.tasks import _task_dur, get_task, list_tasks

    meeting_out: dict | None = None
    meeting_payload: dict | None = None
    if task_id:
        t = get_task(db, task_id)
        if t is not None:
            meeting_payload = {
                "title": t.title,
                "start": t.start_time.isoformat() if t.start_time else None,
                "duration_mins": _task_dur(t),
                "priority": t.priority,
                "notes": (t.notes or "").strip()[:60],
            }
            meeting_out = {
                "task_id": t.id,
                "title": t.title,
                "start": meeting_payload["start"],
            }
    inj = injected_rules(db)
    existing = [t.title for t in list_tasks(db, unscheduled=True)[:20]]
    headline, items, reply = build_minutes_brief(
        meeting_payload,
        text,
        inj.all,
        core_rules=inj.core,
        existing_titles=existing,
        retry=False,
    )
    return {
        "headline": headline,
        "items": items,
        "final_reply": reply,
        "meeting": meeting_out,
    }


# —— 4. 高难任务拆解协助 ————————————————————————————————————————————————————


def _parse_hardtask_out(out: str) -> dict | None:
    """高难协助 LLM 输出解析 → {headline, steps, advice} 或 None（skip/解析失败）。"""
    data = loads_obj(out)
    if not isinstance(data, dict) or data.get("skip") is True:
        return None
    headline = data.get("headline")
    if not isinstance(headline, str) or not headline.strip():
        return None
    steps = []
    for item in (data.get("steps") or [])[:6]:
        if isinstance(item, str) and item.strip():
            steps.append(item.strip()[:30])
    if not steps:
        return None
    advice = data.get("advice")
    return {
        "headline": headline.strip()[:30],
        "steps": steps,
        "advice": advice.strip()[:80] if isinstance(advice, str) else "",
    }


def build_hardtask_brief(
    task_payload: dict,
    memory_rules: list[str],
    today_iso: str,
    *,
    core_rules: list[str] | None = None,
    retry: bool = True,
) -> dict | None:
    """高难协助 / 滞留破冰单任务拆步核心（单次 LLM → 内容 dict 或 None）。"""
    from agents.prompts import HARDTASK_PROMPT
    from services.llm import call_llm

    system_content = assemble_system_prompt(
        memory_rules, HARDTASK_PROMPT, core_rules=core_rules
    )
    out = call_llm(
        [
            {"role": "system", "content": system_content},
            {
                "role": "user",
                "content": json.dumps(
                    {"task": task_payload, "today": today_iso},
                    ensure_ascii=False,
                ),
            },
        ],
        json_mode=True,
        max_tokens=_HARDTASK_MAX_TOKENS,
        retry=retry,
    )
    return _parse_hardtask_out(out)


def run_hard_task(db: Session, task_id: str) -> dict | None:
    """高难协助入口（workflows hardtask 流消费，签名冻结；收编至统一 task_split 服务）。"""
    from services import task_split, tasks as tasks_svc
    from services.job_rules import hard_task_score
    from services.llm import NoActiveModelError

    task = tasks_svc.get_task(db, task_id)
    if task is None or hard_task_score(task, datetime.now()) is None:
        return None
    try:
        payload, summary = task_split.build_split_plan(
            db,
            task.id,
            mode="auto",
            allow_rule_fallback=False,
            allow_skip=True,
        )
    except (
        task_split.TaskSplitSkippedError,
        task_split.TaskSplitUnavailableError,
        task_split.TaskSplitConflictError,
        NoActiveModelError,
        KeyError,
        ValueError,
    ):
        return None
    payload = {**payload, "workflow_source": "hardtask"}
    return {
        "task_id": task.id,
        "title": task.title,
        "headline": payload["headline"],
        "payload": payload,
        "summary": summary,
    }


# —— 5. 自定义每日简报 ——————————————————————————————————————————————————————


def _parse_brief_out(out: str) -> dict | None:
    """自定义简报 LLM 输出解析 → {headline, body} 或 None（解析失败）。"""
    data = loads_obj(out)
    if not isinstance(data, dict):
        return None
    headline = data.get("headline")
    body = data.get("body")
    if not isinstance(headline, str) or not headline.strip():
        return None
    if not isinstance(body, str) or not body.strip():
        return None
    return {"headline": headline.strip()[:30], "body": body.strip()}


def build_custom_brief(
    instruction: str,
    tasks_payload: list[dict],
    load_ratio: float | None,
    unscheduled_count: int,
    memory_rules: list[str],
    today_iso: str,
    *,
    core_rules: list[str] | None = None,
) -> dict | None:
    """自定义简报核心（brief:<uuid> 定时流专用）：指令 + 当日数据单次 LLM。"""
    from agents.prompts import BRIEF_PROMPT
    from services.llm import call_llm

    system_content = assemble_system_prompt(
        memory_rules, BRIEF_PROMPT, core_rules=core_rules
    )
    out = call_llm(
        [
            {"role": "system", "content": system_content},
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "instruction": instruction,
                        "tasks": tasks_payload,
                        "load_ratio": load_ratio,
                        "unscheduled_count": unscheduled_count,
                        "today": today_iso,
                    },
                    ensure_ascii=False,
                ),
            },
        ],
        json_mode=True,
        max_tokens=_BRIEF_MAX_TOKENS,
    )
    return _parse_brief_out(out)


def run_custom_brief(db: Session, brief_id: str) -> dict | None:
    """自定义简报入口（workflows brief 流消费，签名冻结）：行已删/停用静默 None。"""
    from services.ai_data import injected_rules
    from services.jobs import get_brief
    from services.tasks import list_tasks
    from services.workflows import load_ratio

    brief = get_brief(db, brief_id)
    if brief is None or not brief.enabled:
        return None
    day0 = datetime.combine(date.today(), datetime.min.time())
    tasks_today = list_tasks(db, start=day0, end=day0 + timedelta(days=1))[:20]
    unscheduled = list_tasks(db, unscheduled=True)
    tasks_payload = [
        {
            "title": t.title,
            "start": t.start_time.isoformat() if t.start_time else None,
            "priority": t.priority,
            "duration_mins": t.duration_mins,
        }
        for t in tasks_today
    ]
    inj = injected_rules(db)
    parsed = build_custom_brief(
        brief.instruction,
        tasks_payload,
        load_ratio(db, date.today()),
        len(unscheduled),
        inj.all,
        date.today().isoformat(),
        core_rules=inj.core,
    )
    if parsed is None:
        return None
    return {"headline": parsed["headline"], "body": parsed["body"]}
