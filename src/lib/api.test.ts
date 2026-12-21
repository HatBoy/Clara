import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dayStartOf,
  epochDayOf,
  errDetail,
  formatRelativeDay,
  getJson,
  priorityToNum,
  request,
  toFrontendProject,
  toFrontendTask,
  toNaiveLocalISO,
  type ApiTask,
} from "./api";

function makeApiTask(overrides: Partial<ApiTask> = {}): ApiTask {
  return {
    id: "t-1",
    title: "测试任务",
    priority: "medium",
    duration_mins: 60,
    notes: null,
    start_time: null,
    end_time: null,
    recurrence_rule: null,
    all_day: false,
    subtasks: [],
    parent_id: null,
    cancelled_dates: null,
    done_at: null,
    project_id: null,
    source_key: null,
    ...overrides,
  };
}

describe("api pure helpers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 10, 30, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("toNaiveLocalISO formats local time without UTC shift", () => {
    expect(toNaiveLocalISO(new Date(2026, 11, 16, 0, 5, 0))).toBe("2026-12-16T00:05:00");
    expect(toNaiveLocalISO(new Date(2026, 0, 3, 23, 59, 0))).toBe("2026-01-03T23:59:00");
  });

  it("epochDayOf and dayStartOf round-trip cleanly at local midnight", () => {
    const d = new Date(2026, 11, 16, 18, 45, 0);
    const day = epochDayOf(d);
    const back = dayStartOf(day);
    expect(back.getFullYear()).toBe(2026);
    expect(back.getMonth()).toBe(11);
    expect(back.getDate()).toBe(16);
    expect(back.getHours()).toBe(0);
    expect(back.getMinutes()).toBe(0);
  });

  it("formatRelativeDay handles today, tomorrow, after tomorrow, yesterday, MM-DD and invalid strings", () => {
    const today = epochDayOf(new Date(2026, 11, 16));
    expect(formatRelativeDay("2026-12-16T09:00:00", today)).toBe("今天");
    expect(formatRelativeDay("2026-12-17T09:00:00", today)).toBe("明天");
    expect(formatRelativeDay("2026-12-18T09:00:00", today)).toBe("后天");
    expect(formatRelativeDay("2026-12-15T09:00:00", today)).toBe("昨天");
    expect(formatRelativeDay("2026-12-25T09:00:00", today)).toBe("12-25");
    expect(formatRelativeDay("not-a-date", today)).toBe("");
  });

  it("errDetail extracts non-empty string detail or falls back", () => {
    expect(errDetail({ detail: "时间冲突" }, "失败")).toBe("时间冲突");
    expect(errDetail({ detail: "" }, "失败")).toBe("失败");
    expect(errDetail({ detail: 123 }, "失败")).toBe("失败");
    expect(errDetail(null, "失败")).toBe("失败");
  });

  it("priorityToNum maps high/medium/low to 1/2/3", () => {
    expect(priorityToNum("high")).toBe(1);
    expect(priorityToNum("medium")).toBe(2);
    expect(priorityToNum("low")).toBe(3);
  });

  it("toFrontendProject preserves id, name, color and starred", () => {
    expect(
      toFrontendProject({ id: "p-1", name: "核心研发", color: "#3b82f6", starred: true }),
    ).toEqual({ id: "p-1", name: "核心研发", color: "#3b82f6", starred: true });
  });

  it("toFrontendTask maps scheduled, unscheduled, recurring, exception and cross-day fields", () => {
    const map = new Map([["p-1", "Alpha"]]);

    const unscheduled = toFrontendTask(makeApiTask({ project_id: "p-1", duration_mins: 90 }), map);
    expect(unscheduled.project).toBe("Alpha");
    expect(unscheduled.minutes).toBe(90);
    expect(unscheduled.duration).toBe("约 90 分钟");
    expect(unscheduled.dateOffset).toBeUndefined();
    expect(unscheduled.start).toBeUndefined();

    const scheduled = toFrontendTask(
      makeApiTask({
        id: "t-2",
        priority: "high",
        start_time: "2026-12-17T09:30:00",
        end_time: "2026-12-18T01:00:00",
        duration_mins: 120,
        recurrence_rule: "FREQ=WEEKLY;BYDAY=MO,WE",
        parent_id: "parent-1",
        cancelled_dates: ["2026-12-21"],
        done_at: "2026-12-17T11:00:00",
        subtasks: [{ id: "s1", title: "子项", done: false }],
        source_key: "minutes:m1",
        reschedule_count: 3,
      }),
      map,
    );
    expect(scheduled.dateOffset).toBe(1);
    expect(scheduled.start).toBe(9.5);
    expect(scheduled.end).toBe(25);
    expect(scheduled.duration).toBe("约 2 小时");
    expect(scheduled.recurrence).toEqual({ freq: "weekly", weekdays: [1, 3], until: undefined });
    expect(scheduled.isException).toBe(true);
    expect(scheduled.cancelledDates).toEqual(["2026-12-21"]);
    expect(scheduled.done).toBe(true);
    expect(scheduled.checklist).toEqual([{ id: "s1", title: "子项", done: false }]);
    expect(scheduled.sourceKey).toBe("minutes:m1");
    expect(scheduled.rescheduleCount).toBe(3);
  });
});

// —— 请求底座：超时与用户取消必须可区分（2026-12-21 BUG-1）——————————————
// 此前两者都是裸 AbortError，调用方把超时当「取消」静默 return，统计洞察卡
// 超时后落到「暂无小结」空态。fetch 替身按平台契约模拟：signal 中止即以
// signal.reason 拒绝（lib/sse.ts 的超时 reason 同样依赖该契约）。
describe("api request base: timeout vs cancel", () => {
  function stubPendingFetch() {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
      ),
    );
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** 拨表到超时并取回拒绝值（handler 先于拨表挂上，避免未处理拒绝告警；
   *  没超时反而 resolve 时明确失败） */
  async function rejectAfter(ms: number, p: Promise<unknown>) {
    const caught = p.then(
      () => {
        throw new Error("应当超时拒绝，却 resolve 了");
      },
      (e: unknown) => e as { name: string; message: string },
    );
    await vi.advanceTimersByTimeAsync(ms);
    return caught;
  }

  it("getJson 超时抛 TimeoutError（非 AbortError），文案带路径与秒数", async () => {
    vi.useFakeTimers();
    stubPendingFetch();
    const err = await rejectAfter(130_000, getJson("/api/stats/insight?days=30", 130_000));
    expect(err).toBeInstanceOf(DOMException);
    expect(err.name).toBe("TimeoutError");
    expect(err.message).toContain("超时");
    expect(err.message).toContain("/api/stats/insight?days=30");
  });

  it("getJson 外部 signal 取消仍是 AbortError", async () => {
    stubPendingFetch();
    const ac = new AbortController();
    const p = getJson("/api/projects", 0, ac.signal).catch((e: unknown) => e);
    ac.abort();
    const err = (await p) as { name: string };
    expect(err.name).toBe("AbortError");
  });

  it("request 超时抛 TimeoutError（非 AbortError）", async () => {
    vi.useFakeTimers();
    stubPendingFetch();
    const err = await rejectAfter(
      130_000,
      request("POST", "/api/stats/reports", { period: "week" }, 130_000),
    );
    expect(err.name).toBe("TimeoutError");
    expect(err.message).toContain("POST /api/stats/reports");
  });
});
