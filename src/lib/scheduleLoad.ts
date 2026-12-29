// 日视图负载指示器的口径与文案（主窗日程头部 / 桌面小部件今日页共用单源，2026-12-29 用户要求两面一致）：
// 分段进度条的分母、可读化文本、悬浮明细都在这里算，画布与小部件只负责布局（小部件省去「N个日程」——tab 徽标已计数）。
import type { ScheduledTask, Task } from "../data/tasks";

export type LoadHours = Record<Task["priority"], number>;

// 小时（小数）→ 负载指示器耗时文本："4h" / "4.5h"（一位小数四舍五入、去尾零——
// 两位小数过细无决策价值，2026-11-10 用户要求收窄）
export const fmtLoadHours = (h: number) => `${Number(h.toFixed(1))}h`;

/** 某日日程负载：按优先级累计耗时（end 缺省按 start+1，与卡片几何一致）；全天 / 跨天行不占时段预算；
 *  loadRate = 总耗时 / 每日工时；loadDenom = 进度条分母 max(总耗时, 工时)——超工时按总耗时归一化恒填满
 *  （各优先级相对占比不失真），不足工时补空闲段 */
export function dayLoad(events: ScheduledTask[], workHours: number) {
  const prioHours: LoadHours = { high: 0, medium: 0, low: 0 };
  for (const e of events) {
    if (e.allDay) continue;
    prioHours[e.priority] += (e.end ?? e.start + 1) - e.start;
  }
  const loadTotal = prioHours.high + prioHours.medium + prioHours.low;
  return {
    prioHours,
    loadTotal,
    loadRate: loadTotal / workHours,
    loadDenom: Math.max(loadTotal, workHours),
  };
}

// 文案段之间的分隔符（主窗 join 成一行；小部件按段渲染时用它回插，窄窗换行只落在分隔处）
export const LOAD_TEXT_SEP = " · ";

// 悬浮明细（进度条与文本共用）
export const loadTitle = (prioHours: LoadHours, loadTotal: number, workHours: number) =>
  `高优 ${fmtLoadHours(prioHours.high)}${LOAD_TEXT_SEP}中优 ${fmtLoadHours(prioHours.medium)}${LOAD_TEXT_SEP}低优 ${fmtLoadHours(prioHours.low)}${LOAD_TEXT_SEP}共 ${fmtLoadHours(loadTotal)} / 每日工时 ${fmtLoadHours(workHours)}`;

// 可读化负载文本（F8）：消除 4h/7h/8h 误读为「已完成/总计」——有高优才前缀「高优 Xh」，超工时才缀「超载 Nh」
export function loadTextSegments(
  prioHours: LoadHours,
  loadTotal: number,
  workHours: number,
): string[] {
  const segs: string[] = [];
  if (prioHours.high > 0) segs.push(`高优 ${fmtLoadHours(prioHours.high)}`);
  segs.push(`共 ${fmtLoadHours(loadTotal)}/${fmtLoadHours(workHours)}`);
  if (loadTotal > workHours)
    segs.push(`超载 ${fmtLoadHours(loadTotal - workHours)}`);
  return segs;
}

export const loadText = (
  prioHours: LoadHours,
  loadTotal: number,
  workHours: number,
) => loadTextSegments(prioHours, loadTotal, workHours).join(LOAD_TEXT_SEP);
