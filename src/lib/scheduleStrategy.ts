// 画布时间策略视觉派生纯函数（从 ScheduleCanvas.tsx 抽离，瘦身渲染组件）：
// 只做后端策略数据的展示映射，不写排重/过载等业务判断逻辑。
// 主窗画布与桌面小部件今日页共用（2026-12-28 两面一致）。
import { dateKeyOfOffset, type ScheduledTask } from "../data/tasks";
import type { AiMemoryRule } from "./ai";
import type { EnergyProfile } from "./api";
import type { Settings } from "./settings";

export type AvoidLensSegment = {
  key: string;
  startHour: number;
  endHour: number;
  label: string;
};

export type EnergyRailSegment = {
  kind: "peak" | "low";
  startHour: number;
  endHour: number;
  rate?: number;
  custom?: boolean;
};

/** 某日命中的已落锚记忆避让窗展开（含例外挖空后的 extra_windows 全量分段） */
export function avoidLensesForDate(
  rules: AiMemoryRule[],
  date: Date,
  offset: number,
  startHour: number,
  endHour: number,
): AvoidLensSegment[] {
  const dayKey = dateKeyOfOffset(offset);
  const wd = (date.getDay() + 6) % 7;
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const out: AvoidLensSegment[] = [];
  for (const r of rules) {
    const a = r.structured_anchor;
    if (!a) continue;
    if (r.pause_until && r.pause_until >= dayKey) continue;
    const match = a.workdays
      ? wd < 5
      : typeof a.month_last_days === "number"
        ? daysInMonth - date.getDate() < a.month_last_days
        : a.weekday === null || a.weekday === undefined || a.weekday === wd;
    if (!match) continue;
    const segs = [
      { start_min: a.start_min, end_min: a.end_min },
      ...(a.extra_windows ?? []),
    ];
    segs.forEach((seg, idx) => {
      const sH = Math.max(startHour, (seg.start_min ?? 0) / 60);
      const eH = Math.min(endHour, (seg.end_min ?? 1440) / 60);
      if (eH > sH) {
        out.push({ key: `${r.id}-${idx}`, startHour: sH, endHour: eH, label: r.content });
      }
    });
  }
  return out;
}

/** 生物钟精力轨道派生：
 * - energyRailEnabled === false → 返回 []（隐藏轨道与拖拽专注区）
 * - energyMode === "custom" → 使用用户自定义黄金/低谷时间段（裁剪到可视范围）
 * - energyMode === "auto" → 独立峰谷证据驱动的 1h 轨道
 */
export function energyRailFromProfile(
  profile: EnergyProfile | null,
  startHour: number,
  endHour: number,
  settings?: Pick<
    Settings,
    | "energyRailEnabled"
    | "energyMode"
    | "energyPeakStart"
    | "energyPeakEnd"
    | "energyLowStart"
    | "energyLowEnd"
  >,
): EnergyRailSegment[] {
  if (settings && !settings.energyRailEnabled) return [];
  if (settings && settings.energyMode === "custom") {
    const raw: EnergyRailSegment[] = [
      {
        kind: "peak",
        startHour: Math.max(startHour, settings.energyPeakStart),
        endHour: Math.min(endHour, settings.energyPeakEnd),
        custom: true,
      },
      {
        kind: "low",
        startHour: Math.max(startHour, settings.energyLowStart),
        endHour: Math.min(endHour, settings.energyLowEnd),
        custom: true,
      },
    ];
    return raw.filter((it) => it.endHour > it.startHour);
  }
  if (!profile || !profile.peak || !profile.low) return [];
  const items: EnergyRailSegment[] = [
    {
      kind: "peak",
      startHour: profile.peak.hour,
      endHour: profile.peak.hour + 1,
      rate: profile.peak.score,
    },
  ];
  if (profile.low.hour !== profile.peak.hour) {
    items.push({
      kind: "low",
      startHour: profile.low.hour,
      endHour: profile.low.hour + 1,
      rate: profile.low.score,
    });
  }
  return items
    .map((it) => ({
      ...it,
      startHour: Math.max(startHour, it.startHour),
      endHour: Math.min(endHour, it.endHour),
    }))
    .filter((it) => it.endHour > it.startHour);
}

/** 午休建议块窗口（设置驱动；关闭时 null——不渲染、不参与泳道分列） */
export const lunchWindow = (
  settings: Pick<Settings, "lunchEnabled" | "lunchStart" | "lunchEnd">,
) => (settings.lunchEnabled ? { start: settings.lunchStart, end: settings.lunchEnd } : null);

// —— 会议缓冲虚拟块（2026-11-17 批 2）——
export type VirtualBlock = {
  key: string;
  kind: "pre" | "post";
  start: number;
  end: number;
  title: string;
};

const MEETING_TITLE_RE = /会议|评审|汇报|路演|面试|答辩|复盘|review|1:1/i;
const BUFFER_PRE_MIN = 10;
const BUFFER_POST_MIN = 15;

function isImportantMeeting(t: ScheduledTask): boolean {
  const dur = (t.end ?? t.start + 1) - t.start;
  return t.priority === "high" || dur >= 1.5 || MEETING_TITLE_RE.test(t.title);
}

/** 某日时间轴日程的会前/会后缓冲：重要会议与前后相邻日程的间隙不足 10/15 分钟时，在间隙内
    给出缓冲块。纯渲染不落库：不进收件箱/统计/提醒，不参与拖拽冲突计数。hidden 为已隐藏 key 集——
    key 用绝对日期 dayKey（相对今天偏移跨天即失效且死键堆积） */
export function meetingBuffersFor(
  dayEvents: ScheduledTask[],
  dayKey: string,
  hidden: Set<string>,
): VirtualBlock[] {
  const blocks: VirtualBlock[] = [];
  const evs = dayEvents
    .filter((e) => !e.allDay)
    .sort((a, b) => a.start - b.start);
  for (const m of evs.filter(isImportantMeeting)) {
    const mEnd = m.end ?? m.start + 1;
    const idx = evs.indexOf(m);
    const prev = idx > 0 ? evs[idx - 1] : undefined;
    const next = idx >= 0 && idx < evs.length - 1 ? evs[idx + 1] : undefined;
    const prevEnd = prev ? (prev.end ?? prev.start + 1) : 0;
    const gapBefore = prev ? m.start - prevEnd : Infinity;
    if (prev && gapBefore > 0 && gapBefore < BUFFER_PRE_MIN / 60) {
      const key = `${m.id}:${dayKey}:pre`;
      if (!hidden.has(key)) {
        blocks.push({
          key,
          kind: "pre",
          start: Math.max(prevEnd, m.start - BUFFER_PRE_MIN / 60),
          end: m.start,
          title: "会前缓冲",
        });
      }
    }
    const gapAfter = next ? next.start - mEnd : Infinity;
    if (next && gapAfter > 0 && gapAfter < BUFFER_POST_MIN / 60) {
      const key = `${m.id}:${dayKey}:post`;
      if (!hidden.has(key)) {
        blocks.push({
          key,
          kind: "post",
          start: mEnd,
          end: Math.min(next.start, mEnd + BUFFER_POST_MIN / 60),
          title: "会后缓冲",
        });
      }
    }
  }
  return blocks;
}
