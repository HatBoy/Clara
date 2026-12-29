// 时间轴时刻格式化与详情浮层改期药丸初值：ScheduleCanvas / ScheduleDetailPopover /
// 小部件今日页共用单源（浮层组件不能反向 import 画布——成环）
import type { ScheduledTask } from "../data/tasks";

// 时间轴底边拉伸把手提示文案（主窗画布与桌面小部件今日页共用单源）
export const TIMELINE_RESIZE_HANDLE_TITLE =
  "拖动调整结束时间 · 按住 Alt 可 5 分钟微调";

// 时间轴节拍：每小时 80px（固定）。区间（START/END）、每日工时与午休块由设置驱动；
// 主窗画布、小部件今日页与定位链 hook（useScheduleJump）共用同一节拍
export const HOUR_HEIGHT = 80;

// 时间轴拖拽/拉伸/外部拖入吸附常量（主窗画布与小部件今日页唯一真源）：
// 默认 15 分钟（每小时 4 格），按住 Alt 精细 5 分钟（每小时 12 格）；底边拉伸最短耗时 15 分钟
const SNAP_DEFAULT_SLOTS = 4;
const SNAP_FINE_SLOTS = 12;
const MIN_RESIZE_DURATION_HOURS = 0.25;
const SHORT_CARD_MAX_HOURS = 0.5;
const SHORT_CARD_MIN_HEIGHT_PX = 20;

const snapHour = (hour: number, fine: boolean) => {
  const slots = fine ? SNAP_FINE_SLOTS : SNAP_DEFAULT_SLOTS;
  return Math.round(hour * slots) / slots;
};

// 卡片垂直移动区间计算：按绝对刻度四舍五入吸附起点，保持原时长并钳位在 [axisStart, axisEnd - duration]
export const computeDragMoveRange = (
  origStart: number,
  origEnd: number,
  deltaHours: number,
  axisStart: number,
  axisEnd: number,
  fine: boolean,
): { start: number; end: number } => {
  const duration = origEnd - origStart;
  const snapped = snapHour(origStart + deltaHours, fine);
  const start = Math.min(Math.max(snapped, axisStart), Math.max(axisEnd - duration, axisStart));
  return { start, end: start + duration };
};

// 卡片底边拉伸终点计算：按绝对刻度四舍五入吸附终点，最短耗时固定 15 分钟下限并钳位至 axisEnd
export const computeDragResizeEnd = (
  origStart: number,
  origEnd: number,
  deltaHours: number,
  axisEnd: number,
  fine: boolean,
): number => {
  const snapped = snapHour(origEnd + deltaHours, fine);
  return Math.min(Math.max(snapped, origStart + MIN_RESIZE_DURATION_HOURS), axisEnd);
};

// 外部拖入（收件箱 / 数据源建议）落点时刻计算：offsetY 相对时间轴顶部，按绝对刻度吸附并钳位
export const computeDropStartHour = (
  offsetY: number,
  durationHours: number,
  axisStart: number,
  axisEnd: number,
  fine: boolean,
): number => {
  const snapped = snapHour(axisStart + offsetY / HOUR_HEIGHT, fine);
  return Math.min(Math.max(snapped, axisStart), Math.max(axisEnd - durationHours, axisStart));
};

// 时间轴普通卡片渲染高度（主窗与小部件同一口径）：≤30 分钟短卡保底 20px，其余维持 max(0, bottom - top - 8)
export const computeTimelineCardHeight = (
  top: number,
  bottom: number,
  durationHours: number,
): number => {
  const minHeight = durationHours <= SHORT_CARD_MAX_HOURS ? SHORT_CARD_MIN_HEIGHT_PX : 0;
  return Math.max(minHeight, bottom - top - 8);
};

// 周几单字标签（下标 = Date#getDay()）
export const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];

// 小时（小数）→ "HH:MM"（先归整总分钟数再拆时分，避免 5 分钟小数累加贴近整点时出现 HH:60）
export const fmtTime = (hour: number) => {
  const totalMinutes = Math.round(hour * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

// 分钟级相等比较：消除 5 分钟分数（如 1 + 35/60 与 19/12）的 1 ULP 浮点偏差
export const sameMinute = (a: number, b: number) =>
  Math.round(a * 60) === Math.round(b * 60);

// 全天/跨天行的覆盖天数：end 为跨整天数×24（后端归一），空 = 单日
export const allDaySpan = (e: ScheduledTask) =>
  e.end ? Math.max(1, Math.round(e.end / 24)) : 1;

// 浮层实例当前排期 → WhenPicker 值（"YYYY-MM-DDTHH:mm"，manualPickToRelative
// 互逆；同 InboxPanel scheduledPickValue 口径）——打开浮层时装载改期草稿基准
export const detailPickValue = (t: ScheduledTask) => {
  const d = new Date();
  d.setDate(d.getDate() + t.dateOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${fmtTime(t.start)}`;
};

// 相对今天偏移 → 日标签（专注熔断提示文案用：今日 / 明日 / M月D日 周X）
export const dayLabelOfOffset = (dayOffset: number): string => {
  if (dayOffset === 1) return "明日";
  if (dayOffset === 0) return "今日";
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${d.getMonth() + 1}月${d.getDate()}日 周${WEEKDAY_NAMES[d.getDay()]}`;
};

// 相对今天偏移 → 短日标签（小部件「已排入 <日标签> HH:MM」提示用：今天 / 明天 / MM-DD）
export const shortDayLabel = (dayOffset: number): string => {
  if (dayOffset === 0) return "今天";
  if (dayOffset === 1) return "明天";
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
