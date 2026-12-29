import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeDragMoveRange,
  computeDragResizeEnd,
  computeDropStartHour,
  computeTimelineCardHeight,
  fmtTime,
  sameMinute,
  shortDayLabel,
} from "./scheduleTime";

// 「已排入 <日标签> HH:MM」提示的日标签口径（今天固定为 2026-12-29 本地时间，期望值为字面量）
describe("shortDayLabel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 29, 10, 0, 0) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("偏移 0 → 今天", () => {
    expect(shortDayLabel(0)).toBe("今天");
  });

  it("偏移 1 → 明天", () => {
    expect(shortDayLabel(1)).toBe("明天");
  });

  it("更远的日子 → MM-DD（跨年按日历进位）", () => {
    expect(shortDayLabel(3)).toBe("01-01"); // 12-29 → 12-30 → 12-31 → 01-01
  });
});

describe("fmtTime", () => {
  it("5 分钟小数累加贴近整点时不产生 HH:60", () => {
    // 10.999999999999998 应规范进位为 11:00，而不是 10:60
    expect(fmtTime(10.999999999999998)).toBe("11:00");
    expect(fmtTime(8 + 10 / 60)).toBe("08:10");
    expect(fmtTime(8 + 25 / 60)).toBe("08:25");
  });
});

describe("computeDragMoveRange", () => {
  it("默认模式（fine=false）：按 15 分钟绝对刻度四舍五入并保持原时长", () => {
    // 8:00–9:00 下移 10 分钟（10/60 h）→ 四舍五入到 8:15–9:15
    const moved = computeDragMoveRange(8, 9, 10 / 60, 8, 22, false);
    expect(moved.start).toBeCloseTo(8.25, 10);
    expect(moved.end).toBeCloseTo(9.25, 10);

    // 8:00–9:00 下移 7 分钟（7/60 h）→ 四舍五入回 8:00–9:00
    const stayed = computeDragMoveRange(8, 9, 7 / 60, 8, 22, false);
    expect(stayed.start).toBeCloseTo(8, 10);
    expect(stayed.end).toBeCloseTo(9, 10);
  });

  it("默认模式：非刻钟起点日程拖动后归整到 15 分钟绝对刻度", () => {
    // 8:07–9:07 上下微移 1 分钟 → 归整到 8:00–9:00；移到 8:10+2m=8:12 → 归整到 8:15–9:15
    const from807 = computeDragMoveRange(8 + 7 / 60, 9 + 7 / 60, -1 / 60, 8, 22, false);
    expect(from807.start).toBeCloseTo(8, 10);
    expect(from807.end).toBeCloseTo(9, 10);

    const from810 = computeDragMoveRange(8 + 10 / 60, 9 + 10 / 60, 2 / 60, 8, 22, false);
    expect(from810.start).toBeCloseTo(8.25, 10);
    expect(from810.end).toBeCloseTo(9.25, 10);
  });

  it("精细模式（fine=true）：按 5 分钟绝对刻度四舍五入（覆盖 8:10 / 8:20 / 8:25 / 8:45）", () => {
    const to810 = computeDragMoveRange(8, 9, 11 / 60, 8, 22, true);
    expect(fmtTime(to810.start)).toBe("08:10");
    expect(fmtTime(to810.end)).toBe("09:10");

    const to820 = computeDragMoveRange(8, 9, 19 / 60, 8, 22, true);
    expect(fmtTime(to820.start)).toBe("08:20");
    expect(fmtTime(to820.end)).toBe("09:20");

    const to825 = computeDragMoveRange(8, 9, 26 / 60, 8, 22, true);
    expect(fmtTime(to825.start)).toBe("08:25");
    expect(fmtTime(to825.end)).toBe("09:25");

    const to845 = computeDragMoveRange(8, 9, 44 / 60, 8, 22, true);
    expect(fmtTime(to845.start)).toBe("08:45");
    expect(fmtTime(to845.end)).toBe("09:45");
  });

  it("精细模式：非对齐日程拖动后归整到 5 分钟绝对刻度", () => {
    // 8:07–9:07 移动 +1 分钟 = 8:08 → 归整到 8:10–9:10
    const snapped = computeDragMoveRange(8 + 7 / 60, 9 + 7 / 60, 1 / 60, 8, 22, true);
    expect(fmtTime(snapped.start)).toBe("08:10");
    expect(fmtTime(snapped.end)).toBe("09:10");
  });

  it("上下界钳位：默认与精细模式均不越出 [START, END - duration]", () => {
    const topClamp = computeDragMoveRange(8.5, 9.5, -2, 8, 22, true);
    expect(topClamp.start).toBe(8);
    expect(topClamp.end).toBe(9);

    const bottomClamp = computeDragMoveRange(20, 21.5, 3, 8, 22, true);
    expect(bottomClamp.start).toBe(20.5);
    expect(bottomClamp.end).toBe(22);

    const bottomDefault = computeDragMoveRange(21, 22, 1, 8, 22, false);
    expect(bottomDefault.start).toBe(21);
    expect(bottomDefault.end).toBe(22);

    // 日程时长超过时间轴总跨度时仍钳在 axisStart，不倒挂越过起点
    const oversize = computeDragMoveRange(8, 24, 1, 8, 22, true);
    expect(oversize.start).toBe(8);
    expect(oversize.end).toBe(24);
  });
});

describe("sameMinute", () => {
  it("忽略 5 分钟小数表示的 1 ULP 浮点偏差", () => {
    // 1 + 35/60 与 19/12 在 IEEE 754 下差 1 ULP，但代表同一分钟 01:35
    expect(1 + 35 / 60).not.toBe(19 / 12);
    expect(sameMinute(1 + 35 / 60, 19 / 12)).toBe(true);
    expect(sameMinute(8 + 5 / 60, 8 + 10 / 60)).toBe(false);
  });
});

describe("computeDragResizeEnd", () => {
  it("默认模式（fine=false）：按 15 分钟吸附，最短耗时 15 分钟下限且不超轴底", () => {
    expect(computeDragResizeEnd(8, 9, 20 / 60, 22, false)).toBeCloseTo(9.25, 10);
    // 8:00–9:00 往上大幅拉缩 → 最短 8:15
    expect(computeDragResizeEnd(8, 9, -2, 22, false)).toBeCloseTo(8.25, 10);
    // 超轴底 22:00 → 钳在 22:00
    expect(computeDragResizeEnd(21, 21.5, 2, 22, false)).toBe(22);
  });

  it("精细模式（fine=true）：按 5 分钟微调且严格保持 15 分钟最短耗时下限", () => {
    // 8:00 起点拉缩到 8:05 或 8:10 → 严格钳在 8:15
    expect(fmtTime(computeDragResizeEnd(8, 9, -55 / 60, 22, true))).toBe("08:15");
    expect(fmtTime(computeDragResizeEnd(8, 9, -50 / 60, 22, true))).toBe("08:15");
    // 可拉至 8:15 / 8:20 / 8:25 / 8:35
    expect(fmtTime(computeDragResizeEnd(8, 9, -45 / 60, 22, true))).toBe("08:15");
    expect(fmtTime(computeDragResizeEnd(8, 9, -40 / 60, 22, true))).toBe("08:20");
    expect(fmtTime(computeDragResizeEnd(8, 9, -35 / 60, 22, true))).toBe("08:25");
    expect(fmtTime(computeDragResizeEnd(8, 9, -25 / 60, 22, true))).toBe("08:35");
    // 轴底钳位
    expect(computeDragResizeEnd(21, 21.5, 2, 22, true)).toBe(22);
  });
});

describe("computeDropStartHour", () => {
  it("默认 15m / 精细 5m 落点计算与缺省 1h 耗时", () => {
    // offsetY = 13.33px ≈ 10 分钟（80px/h）
    const offset10m = (10 / 60) * 80;
    expect(fmtTime(computeDropStartHour(offset10m, 1, 8, 22, false))).toBe("08:15");
    expect(fmtTime(computeDropStartHour(offset10m, 1, 8, 22, true))).toBe("08:10");
  });

  it("带耗时与缺省耗时在轴顶/轴底严格钳位", () => {
    // 拖到轴顶上方
    expect(computeDropStartHour(-40, 1, 8, 22, true)).toBe(8);
    // 30 分钟任务拖到轴底附近（14h * 80 = 1120px）→ 钳在 21:30
    expect(computeDropStartHour(1120, 0.5, 8, 22, true)).toBe(21.5);
    // 缺省 1h 任务拖到轴底 → 钳在 21:00
    expect(computeDropStartHour(1200, 1, 8, 22, false)).toBe(21);
    // 任务时长超过轴总跨度时钳回 START
    expect(computeDropStartHour(500, 20, 8, 22, true)).toBe(8);
  });
});

describe("computeTimelineCardHeight", () => {
  it("≤30 分钟短卡返回不低于 20px，>30 分钟维持 bottom - top - 8", () => {
    // 15 分钟：top=0, bottom=20 → bottom - top - 8 = 12 → 兜底为 20
    expect(computeTimelineCardHeight(0, 20, 0.25)).toBe(20);
    // 20 分钟：top=0, bottom=26.67 → 18.67 → 兜底为 20
    expect(computeTimelineCardHeight(0, (20 / 60) * 80, 20 / 60)).toBe(20);
    // 30 分钟：top=0, bottom=40 → 40 - 8 = 32（大于 20 取 32）
    expect(computeTimelineCardHeight(0, 40, 0.5)).toBe(32);
    // 60 分钟：top=0, bottom=80 → 72
    expect(computeTimelineCardHeight(0, 80, 1)).toBe(72);
    // 越界折叠成 0 高的长卡（>30m）不强行撑高到 20
    expect(computeTimelineCardHeight(0, 0, 1)).toBe(0);
  });
});
