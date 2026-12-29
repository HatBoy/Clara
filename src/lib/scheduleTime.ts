// 时间轴时刻格式化与详情浮层改期药丸初值：ScheduleCanvas / ScheduleDetailPopover /
// 小部件今日页共用单源（浮层组件不能反向 import 画布——成环）
import type { ScheduledTask } from "../data/tasks";

// 时间轴节拍：每小时 80px（固定）。区间（START/END）、每日工时与午休块由设置驱动；
// 主窗画布、小部件今日页与定位链 hook（useScheduleJump）共用同一节拍
export const HOUR_HEIGHT = 80;

// 周几单字标签（下标 = Date#getDay()）
export const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];

// 小时（小数）→ "HH:MM"
export const fmtTime = (hour: number) =>
  `${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;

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
