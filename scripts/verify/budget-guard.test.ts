// chat-plan-draft 前置护栏的每日展开负荷纯函数——镜像后端口径（services.tasks._task_dur /
// day_busy_minutes / expand_occurrences 的 DAILY 子集），期望值按该口径手算：
// 时长 = 全天 0 → duration_mins → end−start；跨午夜区间按日拆分；DAILY 系列自基准日起逐日展开、
// cancelled_dates 当日挖空；空日预算闸豁免（headroomMin = null）。
import { describe, expect, it } from "vitest";
import { dayHeadroom, type TaskRow } from "./budget-guard.mjs";

const row = (start_time: string, end_time: string, extra: Partial<TaskRow> = {}): TaskRow => ({
  start_time,
  end_time,
  ...extra,
});

describe("dayHeadroom（每日展开负荷与预算余量）", () => {
  it("无重复行按时长口径计负荷：种子日 5 场 = 375 分钟，480 预算余 105", () => {
    const rows = [
      row("2027-01-05T09:00:00", "2027-01-05T10:00:00"),
      row("2027-01-05T10:30:00", "2027-01-05T12:00:00"),
      row("2027-01-05T13:00:00", "2027-01-05T14:00:00"),
      row("2027-01-05T15:00:00", "2027-01-05T17:00:00"),
      row("2027-01-05T16:30:00", "2027-01-05T17:15:00"),
    ];
    expect(dayHeadroom(rows, { fromDay: "2027-01-05", days: 1, budgetMin: 480 })).toEqual([
      { day: "2027-01-05", loadMin: 375, headroomMin: 105 },
    ]);
  });

  it("FREQ=DAILY 系列自基准日起逐日展开、cancelled_dates 当日挖空；基准日之前不计；空日余量为 null", () => {
    const rows = [
      row("2026-12-30T18:00:00", "2026-12-30T19:00:00", { recurrence_rule: "FREQ=DAILY", cancelled_dates: ["2027-01-02"] }),
    ];
    const out = dayHeadroom(rows, { fromDay: "2026-12-29", days: 6, budgetMin: 480 });
    expect(out.map((d) => [d.day, d.loadMin, d.headroomMin])).toEqual([
      ["2026-12-29", 0, null],
      ["2026-12-30", 60, 420],
      ["2026-12-31", 60, 420],
      ["2027-01-01", 60, 420],
      ["2027-01-02", 0, null],
      ["2027-01-03", 60, 420],
    ]);
  });

  it("时长口径同 _task_dur：全天 0、duration_mins 优先于 end−start、跨午夜按日拆分；非 DAILY 频率不计", () => {
    const rows = [
      row("2027-01-05T00:00:00", "2027-01-06T00:00:00", { all_day: true }),
      row("2027-01-05T09:00:00", "2027-01-05T10:00:00", { duration_mins: 30 }),
      row("2027-01-05T23:00:00", "2027-01-06T01:00:00"),
      row("2027-01-05T10:00:00", "2027-01-05T11:00:00", { recurrence_rule: "FREQ=WEEKLY;BYDAY=TU" }),
    ];
    const out = dayHeadroom(rows, { fromDay: "2027-01-05", days: 2, budgetMin: 480 });
    // 01-05：0（全天）+ 30（duration_mins）+ 60（23:00–24:00）；01-06：60（00:00–01:00）
    expect(out.map((d) => d.loadMin)).toEqual([90, 60]);
  });

  it("2026-12-29 实测形态：种子 375 + 9 条 DAILY×60 = 915，余量为负——护栏据此报前置不满足而非白等", () => {
    const seed = [
      row("2027-01-05T09:00:00", "2027-01-05T10:00:00"),
      row("2027-01-05T10:30:00", "2027-01-05T12:00:00"),
      row("2027-01-05T13:00:00", "2027-01-05T14:00:00"),
      row("2027-01-05T15:00:00", "2027-01-05T17:00:00"),
      row("2027-01-05T16:30:00", "2027-01-05T17:15:00"),
    ];
    const series = Array.from({ length: 9 }, (_, i) =>
      row(`2026-12-29T0${i}:00:00`, `2026-12-29T0${i + 1}:00:00`, { recurrence_rule: "FREQ=DAILY" }),
    );
    const out = dayHeadroom([...seed, ...series], { fromDay: "2027-01-05", days: 1, budgetMin: 480 });
    expect(out[0].loadMin).toBe(915);
    expect(out[0].headroomMin).toBe(-435);
  });

  it("FREQ=DAILY;UNTIL 在截断日（含）之后不再计（_rule_occurs 口径；前端「删除此日程及后续」会产出该形态）", () => {
    const rows = [row("2026-12-30T18:00:00", "2026-12-30T19:00:00", { recurrence_rule: "FREQ=DAILY;UNTIL=20270101T235959" })];
    const out = dayHeadroom(rows, { fromDay: "2026-12-30", days: 4, budgetMin: 480 });
    expect(out.map((d) => d.loadMin)).toEqual([60, 60, 60, 0]);
  });

  it("DAILY 实例跨午夜时与单次行同样按日拆分（day_busy_minutes 口径）：23:00 起 90 分钟 → 发生日 60 / 次日 30", () => {
    const rows = [row("2026-12-30T23:00:00", "2026-12-31T00:30:00", { recurrence_rule: "FREQ=DAILY" })];
    const out = dayHeadroom(rows, { fromDay: "2026-12-30", days: 3, budgetMin: 480 });
    // 12-30 实例 → 60 落 12-30、30 落 12-31；12-31 实例 → 60 落 12-31、30 落 01-01；01-01 实例 → 60 落 01-01
    expect(out.map((d) => d.loadMin)).toEqual([60, 90, 90]);
  });
});
