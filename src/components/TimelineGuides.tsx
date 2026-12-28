// 时间轴引导层（主窗画布日/周视图与桌面小部件今日页共用，2026-12-28 两面一致）：
// 生物钟精力轨道 + 拖拽期黄金专注区高亮 / 记忆红线边界透镜 + 午休建议块 + 会议缓冲虚拟块。
// 数据拉取与派生收敛为两个 hook（useTimelineGuides / useMeetingBuffers），各表面只决定
// 「何时显形」（拖拽态）与几何（y 公式零点 START）——此前小部件今日页只有刻度 + 卡片 + 当前线，
// 精力段 / 透镜 / 午休 / 缓冲块全部缺席
import { useCallback, useEffect, useMemo, useState } from "react";
import { Coffee, X } from "lucide-react";
import { dateKeyOfOffset, type ScheduledTask } from "../data/tasks";
import { fetchMemoryRules, type AiMemoryRule } from "../lib/ai";
import { fetchEnergyProfile, type EnergyProfile } from "../lib/api";
import {
  avoidLensesForDate,
  energyRailFromProfile,
  meetingBuffersFor,
  type AvoidLensSegment,
  type EnergyRailSegment,
  type VirtualBlock,
} from "../lib/scheduleStrategy";
import type { Settings } from "../lib/settings";
import { fmtTime } from "../lib/scheduleTime";

type EnergySettings = Pick<
  Settings,
  | "energyRailEnabled"
  | "energyMode"
  | "energyPeakStart"
  | "energyPeakEnd"
  | "energyLowStart"
  | "energyLowEnd"
>;

/** 生物钟精力轨道（30 天档案 + 设置开关/自动/自定义模式）与记忆红线透镜派生：
 *  energyRail = 轨道分段；peakRail = 黄金段；lensesFor(date, offset) = 某日命中的已落锚避让窗 */
export function useTimelineGuides(
  settings: EnergySettings,
  START: number,
  END: number,
) {
  const [energyProfile, setEnergyProfile] = useState<EnergyProfile | null>(
    null,
  );
  const [memoryRules, setMemoryRules] = useState<AiMemoryRule[]>([]);
  useEffect(() => {
    let alive = true;
    fetchEnergyProfile(30)
      .then((p) => alive && setEnergyProfile(p))
      .catch(() => {});
    fetchMemoryRules()
      .then((rs) => alive && setMemoryRules(rs))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const energyRail = useMemo(
    () => energyRailFromProfile(energyProfile, START, END, settings),
    [energyProfile, START, END, settings],
  );
  const peakRail = useMemo(
    () => energyRail.find((s) => s.kind === "peak") ?? null,
    [energyRail],
  );
  const lensesFor = useCallback(
    (date: Date, offset: number) =>
      avoidLensesForDate(memoryRules, date, offset, START, END),
    [memoryRules, START, END],
  );
  return { energyRail, peakRail, lensesFor };
}

/** 精力轨道 + 拖拽期透镜（平时零占位）：showPeak = 拖拽高优日程 / 待办悬停时黄金专注区高亮；
 *  showLenses = 任意拖拽时记忆红线透镜。周列窄（variant="week"）：2px 轨道、标签走 title */
export function TimelineGuides({
  energyRail,
  peakRail,
  lenses,
  showPeak,
  showLenses,
  y,
  variant = "day",
}: {
  energyRail: EnergyRailSegment[];
  peakRail: EnergyRailSegment | null;
  lenses: AvoidLensSegment[];
  showPeak: boolean;
  showLenses: boolean;
  y: (hour: number) => number;
  variant?: "day" | "week";
}) {
  const week = variant === "week";
  // 周列窄：悬浮提示不带历史完成倾向；日视图给足「黄金精力段 09:00–10:00 · 历史完成倾向 90%」
  const segTitle = (seg: EnergyRailSegment) => {
    const span = `${fmtTime(seg.startHour)}–${fmtTime(seg.endHour)}`;
    if (week)
      return `${seg.kind === "peak" ? "黄金精力段" : "精力低谷段"} ${span}${seg.custom ? "（自定义）" : ""}`;
    const rate = seg.custom ? "（自定义）" : ` · 历史完成倾向 ${seg.rate}%`;
    return seg.kind === "peak"
      ? `黄金精力段 ${span}${rate}`
      : `精力低谷段 ${span}${rate}，建议安排低能耗杂务`;
  };
  return (
    <>
      {energyRail.map((seg) => (
        <div
          key={`erail-${seg.kind}-${seg.startHour}`}
          className={`schedule-energy-rail ${seg.kind}${week ? " week" : ""}`}
          style={{
            top: y(seg.startHour),
            height: y(seg.endHour) - y(seg.startHour),
          }}
          title={segTitle(seg)}
        />
      ))}

      {showLenses && showPeak && peakRail && (
        <div
          className={`schedule-peak-lens${week ? " week" : ""}`}
          style={{
            top: y(peakRail.startHour),
            height: y(peakRail.endHour) - y(peakRail.startHour),
          }}
          title={
            week
              ? `黄金专注区 · ${fmtTime(peakRail.startHour)}–${fmtTime(peakRail.endHour)}`
              : undefined
          }
        >
          {!week && (
            <span className="schedule-peak-label">
              黄金专注区 · {fmtTime(peakRail.startHour)}–{fmtTime(peakRail.endHour)}
            </span>
          )}
        </div>
      )}

      {showLenses &&
        lenses.map((lens) => (
          <div
            key={`lens-${lens.key}`}
            className={`schedule-boundary-lens${week ? " week" : ""}`}
            style={{
              top: y(lens.startHour),
              height: Math.max(week ? 20 : 24, y(lens.endHour) - y(lens.startHour)),
            }}
            title={week ? `记忆红线 · ${lens.label}` : undefined}
          >
            {!week && (
              <span className="schedule-boundary-label">
                记忆红线 · {lens.label}
              </span>
            )}
          </div>
        ))}
    </>
  );
}

/** 午休建议块（设置驱动；不参与已过灰化，恒为浅绿虚线卡） */
export function LunchSuggestion({
  start,
  end,
  y,
  left,
  right,
}: {
  start: number;
  end: number;
  y: (hour: number) => number;
  left: string;
  right: string;
}) {
  return (
    <div
      className="timeline-event suggestion"
      style={{
        top: y(start),
        height: y(end) - y(start),
        left,
        right,
      }}
    >
      <div className="timeline-suggestion-inner">
        <Coffee size={14} strokeWidth={2} className="timeline-suggestion-icon" />
        <span className="timeline-suggestion-text">建议午休时间</span>
      </div>
    </div>
  );
}

const BUFFER_HIDE_KEY = "clara.bufferHidden";

/** 会议缓冲虚拟块的隐藏集（localStorage，单次解析缓存；tick 只在 hide 写入后递增触发重算）与
 *  某日缓冲块派生（enabled = settings.meetingBufferEnabled，关闭时恒空） */
export function useMeetingBuffers(enabled: boolean) {
  const [hiddenTick, setHiddenTick] = useState(0);
  const hiddenBufferKeys = useMemo<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem(BUFFER_HIDE_KEY);
      const arr = raw ? (JSON.parse(raw) as string[]) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 旧版每次判定都 JSON.parse，拖拽期间逐帧重复解析；tick 只在 hide 写后递增
  }, [hiddenTick]);
  const hideBuffer = (key: string) => {
    try {
      const raw = window.localStorage.getItem(BUFFER_HIDE_KEY);
      const arr = raw ? (JSON.parse(raw) as string[]) : [];
      if (!arr.includes(key)) arr.push(key);
      window.localStorage.setItem(
        BUFFER_HIDE_KEY,
        JSON.stringify(arr.slice(-200)),
      );
    } catch {
      /* 隐私模式不可用：仅本次会话不隐藏 */
    }
    setHiddenTick((t) => t + 1);
  };
  const blocksFor = useCallback(
    (dayEvents: ScheduledTask[], offset: number) =>
      enabled
        ? meetingBuffersFor(dayEvents, dateKeyOfOffset(offset), hiddenBufferKeys)
        : [],
    [enabled, hiddenBufferKeys],
  );
  return { blocksFor, hideBuffer };
}

/** 会议缓冲虚拟块：位于真实卡下层；日视图与事件区左 64 / 右 20 严格对齐并带隐藏钮，
 *  周列内 2px 内边距、无隐藏钮（窄列省略，title 兜底） */
export function MeetingBuffers({
  blocks,
  y,
  variant = "day",
  onHide,
}: {
  blocks: VirtualBlock[];
  y: (hour: number) => number;
  variant?: "day" | "week";
  onHide?: (key: string) => void;
}) {
  const week = variant === "week";
  return (
    <>
      {blocks.map((b) => (
        <div
          key={b.key}
          className={`timeline-event virtual-block ${b.kind}${week ? " week" : ""}`}
          style={{
            top: y(b.start),
            height: Math.max(week ? 8 : 10, y(b.end) - y(b.start)),
            ...(week ? { left: 2, right: 2 } : { left: 64, right: 20 }),
          }}
          title={week ? b.title : undefined}
        >
          <span className="virtual-block-title">{b.title}</span>
          {onHide && (
            <button
              type="button"
              className="virtual-block-close"
              onClick={() => onHide(b.key)}
              aria-label="隐藏缓冲块"
            >
              <X size={10} strokeWidth={2} />
            </button>
          )}
        </div>
      ))}
    </>
  );
}
