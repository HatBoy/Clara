import { describe, expect, it } from "vitest";
import type { ScheduledTask } from "../data/tasks";
import {
  dayLoad,
  fmtLoadHours,
  loadText,
  loadTextSegments,
  loadTitle,
} from "./scheduleLoad";

// 主窗日程头部与小部件今日页共用同一份负载文案（期望值为字面量，不复算）
const ev = (
  start: number,
  end: number | undefined,
  priority: ScheduledTask["priority"],
  extra: Partial<ScheduledTask> = {},
): ScheduledTask => ({ id: `${start}-${end}`, title: "x", priority, dateOffset: 0, start, end, ...extra });

describe("fmtLoadHours", () => {
  it("一位小数四舍五入、去尾零", () => {
    expect(fmtLoadHours(4)).toBe("4h");
    expect(fmtLoadHours(4.5)).toBe("4.5h");
    expect(fmtLoadHours(8.26)).toBe("8.3h");
  });
});

describe("dayLoad", () => {
  it("按优先级累计耗时（end 缺省按 start+1），全天行不占时段预算", () => {
    const load = dayLoad(
      [ev(9, 10.5, "high"), ev(13, 14, "low"), ev(15, undefined, "medium"), ev(0, 24, "high", { allDay: true })],
      8,
    );
    expect(load.prioHours).toEqual({ high: 1.5, medium: 1, low: 1 });
    expect(load.loadTotal).toBe(3.5);
    expect(load.loadRate).toBeCloseTo(3.5 / 8);
    expect(load.loadDenom).toBe(8);
  });

  it("超工时时分母取总耗时（进度条恒填满不失真）", () => {
    expect(dayLoad([ev(9, 18, "medium")], 8).loadDenom).toBe(9);
  });
});

describe("loadText / loadTitle", () => {
  it("无高优、未超载：只有 共 Y/Z", () => {
    const { prioHours, loadTotal } = dayLoad([ev(9, 11, "low")], 8);
    expect(loadText(prioHours, loadTotal, 8)).toBe("共 2h/8h");
  });

  it("有高优才前缀「高优 Xh · 」", () => {
    const { prioHours, loadTotal } = dayLoad([ev(9, 10.5, "high"), ev(11, 17.8, "medium")], 8);
    expect(loadText(prioHours, loadTotal, 8)).toBe("高优 1.5h · 共 8.3h/8h · 超载 0.3h");
  });

  it("超载才缀「 · 超载 Nh」，恰等于工时不算", () => {
    const exact = dayLoad([ev(9, 17, "medium")], 8);
    expect(loadText(exact.prioHours, exact.loadTotal, 8)).toBe("共 8h/8h");
    const over = dayLoad([ev(9, 17.5, "medium")], 8);
    expect(loadText(over.prioHours, over.loadTotal, 8)).toBe("共 8.5h/8h · 超载 0.5h");
  });

  it("分段返回（小部件按段渲染）：有高优 / 超载才多出对应段，join 后即 loadText", () => {
    const full = dayLoad([ev(9, 10.5, "high"), ev(11, 17.8, "medium")], 8);
    expect(loadTextSegments(full.prioHours, full.loadTotal, 8)).toEqual(["高优 1.5h", "共 8.3h/8h", "超载 0.3h"]);
    const plain = dayLoad([ev(9, 11, "low")], 8);
    expect(loadTextSegments(plain.prioHours, plain.loadTotal, 8)).toEqual(["共 2h/8h"]);
    expect(loadTextSegments(full.prioHours, full.loadTotal, 8).join(" · ")).toBe(loadText(full.prioHours, full.loadTotal, 8));
  });

  it("悬浮明细列三档耗时与每日工时", () => {
    const { prioHours, loadTotal } = dayLoad([ev(9, 10.5, "high"), ev(13, 14, "low")], 8);
    expect(loadTitle(prioHours, loadTotal, 8)).toBe("高优 1.5h · 中优 0h · 低优 1h · 共 2.5h / 每日工时 8h");
  });
});
