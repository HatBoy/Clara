// 画布时间策略视觉派生纯函数（从 ScheduleCanvas.tsx 抽离，瘦身渲染组件）：
// 只做后端策略数据的展示映射，不写排重/过载等业务判断逻辑。
import { dateKeyOfOffset } from "../data/tasks";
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
