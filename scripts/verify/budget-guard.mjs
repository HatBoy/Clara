// chat-plan-draft 前置护栏：规划视野内每日展开负荷与预算余量（纯函数，不读库）。
// 镜像后端口径——services.tasks._task_dur（全天 0 → duration_mins → end−start）、busy 区间 =
// start + 时长、day_busy_minutes（跨午夜按日拆分）、expand_occurrences 的 DAILY 子集（自基准日起
// 逐日、cancelled_dates 当日挖空）。只计无重复行与 FREQ=DAILY 系列：其它频率少算只会让护栏
// 不触发、旅程照旧跑，不会误拒。空日余量为 null（is_valid_slot 预算闸对空日豁免）。
// 日期一律按 ISO 串的 UTC 日处理，与本机时区无关。

const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" / "YYYY-MM-DDTHH:MM:SS"（后端 naive 本地时间串）→ UTC 毫秒，绕开 Date 解析的时区歧义 */
function utcMs(iso) {
  const [d, t] = iso.split("T");
  const [y, m, dd] = d.split("-").map(Number);
  const [hh = 0, mm = 0] = (t ?? "").split(":").map(Number);
  return Date.UTC(y, m - 1, dd, hh, mm);
}

const dayStr = (dayIdx) => new Date(dayIdx * DAY_MS).toISOString().slice(0, 10);

/** 单行占用分钟数（_task_dur 口径） */
function taskDur(t) {
  if (t.all_day) return 0;
  if (t.duration_mins > 0) return t.duration_mins;
  return t.start_time && t.end_time ? Math.max(0, Math.round((utcMs(t.end_time) - utcMs(t.start_time)) / 60_000)) : 0;
}

/**
 * @param {Array<object>} rows `/api/tasks?start=&end=` 行（start_time / end_time / duration_mins / all_day / recurrence_rule / cancelled_dates）
 * @param {{ fromDay: string, days: number, budgetMin: number }} opts fromDay 起 days 天；budgetMin = work_minutes_per_day
 * @returns {Array<{ day: string, loadMin: number, headroomMin: number | null }>}
 */
export function dayHeadroom(rows, { fromDay, days, budgetMin }) {
  const fromIdx = Math.floor(utcMs(fromDay) / DAY_MS);
  const loads = Array.from({ length: days }, () => 0);
  const add = (dayIdx, min) => {
    const i = dayIdx - fromIdx;
    if (i >= 0 && i < days) loads[i] += min;
  };
  for (const t of rows) {
    if (!t.start_time) continue;
    const dur = taskDur(t);
    if (dur === 0) continue;
    const startIdx = Math.floor(utcMs(t.start_time) / DAY_MS);
    if (t.recurrence_rule) {
      if (!/FREQ=DAILY/.test(t.recurrence_rule)) continue;
      const cancelled = new Set(t.cancelled_dates ?? []);
      for (let i = 0; i < days; i++) {
        const idx = fromIdx + i;
        if (idx >= startIdx && !cancelled.has(dayStr(idx))) loads[i] += dur;
      }
      continue;
    }
    // 单次行：[start, start + 时长) 跨午夜时按日拆分
    let cur = utcMs(t.start_time);
    const end = cur + dur * 60_000;
    while (cur < end) {
      const segEnd = Math.min(end, Math.floor(cur / DAY_MS) * DAY_MS + DAY_MS);
      add(Math.floor(cur / DAY_MS), Math.round((segEnd - cur) / 60_000));
      cur = segEnd;
    }
  }
  return loads.map((loadMin, i) => ({
    day: dayStr(fromIdx + i),
    loadMin,
    headroomMin: loadMin === 0 ? null : budgetMin - loadMin,
  }));
}
