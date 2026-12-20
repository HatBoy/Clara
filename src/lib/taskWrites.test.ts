import { describe, expect, it } from "vitest";
import type { Task } from "../data/tasks";
import {
  applyScheduleTime,
  carveSeriesRow,
  dropOrCarveTask,
  mergeTaskPatch,
} from "./taskWrites";

const baseSeries: Task = {
  id: "t-series",
  title: "晨会",
  priority: "medium",
  recurrence: { freq: "daily" },
  dateOffset: 0,
  start: 9,
  end: 10,
  minutes: 60,
  duration: "约 1 小时",
};

describe("taskWrites", () => {
  it("carveSeriesRow handles this, following, all and omitted opts", () => {
    expect(carveSeriesRow(baseSeries)).toBe(baseSeries);
    expect(carveSeriesRow(baseSeries, { mode: "all", date: "2026-12-16" })).toBe(baseSeries);

    const carved = carveSeriesRow(baseSeries, { mode: "this", date: "2026-12-16" });
    expect(carved.cancelledDates).toEqual(["2026-12-16"]);
    expect(baseSeries.cancelledDates).toBeUndefined();

    const truncated = carveSeriesRow(baseSeries, { mode: "following", date: "2026-12-16" });
    expect(truncated.recurrence).toEqual({ freq: "daily", until: "2026-12-15" });

    const nonSeries: Task = { id: "t-1", title: "单次", priority: "low" };
    expect(carveSeriesRow(nonSeries, { mode: "following", date: "2026-12-16" })).toBe(nonSeries);
  });

  it("mergeTaskPatch clears cancelledDates when recurrence is explicitly cleared", () => {
    const withCancelled: Task = {
      ...baseSeries,
      cancelledDates: ["2026-12-15"],
    };
    const cleared = mergeTaskPatch(withCancelled, { recurrence: undefined });
    expect(cleared.recurrence).toBeUndefined();
    expect(cleared.cancelledDates).toBeUndefined();

    const kept = mergeTaskPatch(withCancelled, { title: "新标题" });
    expect(kept.title).toBe("新标题");
    expect(kept.cancelledDates).toEqual(["2026-12-15"]);
  });

  it("applyScheduleTime recalculates minutes/duration when end is present and preserves dateOffset when omitted", () => {
    const scheduled = applyScheduleTime(baseSeries, 10, 11.5);
    expect(scheduled.dateOffset).toBe(0);
    expect(scheduled.start).toBe(10);
    expect(scheduled.end).toBe(11.5);
    expect(scheduled.minutes).toBe(90);
    expect(scheduled.duration).toBe("约 90 分钟");

    const moved = applyScheduleTime(baseSeries, 14, undefined, 3);
    expect(moved.dateOffset).toBe(3);
    expect(moved.start).toBe(14);
    expect(moved.end).toBeUndefined();
    expect(moved.minutes).toBe(60);
    expect(moved.duration).toBe("约 1 小时");
  });

  it("dropOrCarveTask keeps and carves on this/following, removes on all/undefined", () => {
    const list: Task[] = [
      baseSeries,
      { id: "t-other", title: "其他", priority: "low" },
    ];

    const afterThis = dropOrCarveTask(list, "t-series", { mode: "this", date: "2026-12-18" });
    expect(afterThis).toHaveLength(2);
    expect(afterThis[0].cancelledDates).toEqual(["2026-12-18"]);

    const afterFollowing = dropOrCarveTask(list, "t-series", { mode: "following", date: "2026-12-18" });
    expect(afterFollowing).toHaveLength(2);
    expect(afterFollowing[0].recurrence?.until).toBe("2026-12-17");

    const afterAll = dropOrCarveTask(list, "t-series", { mode: "all", date: "2026-12-18" });
    expect(afterAll.map((t) => t.id)).toEqual(["t-other"]);

    const afterDefault = dropOrCarveTask(list, "t-series");
    expect(afterDefault.map((t) => t.id)).toEqual(["t-other"]);
  });
});
