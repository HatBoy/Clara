import { afterEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../data/tasks";
import {
  emptyLongTaskPromptMemory,
  formatLongDuration,
  isEligibleLongTask,
  loadLongTaskPromptMemory,
  recordPromptMuted,
  recordSplitAccepted,
  recordTaskIgnored,
  saveLongTaskPromptMemory,
  shouldOfferMute,
  shouldPromptLongTask,
} from "./longTaskPrompt";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "撰写年度架构白皮书",
    priority: "medium",
    dateOffset: 0,
    start: 9,
    end: 12,
    minutes: 180,
    ...overrides,
  };
}

describe("longTaskPrompt", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("excludes =120m, meetings, all-day, cross-day, done, recurring and exception tasks", () => {
    expect(isEligibleLongTask(makeTask({ start: 9, end: 11, minutes: 120 }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ start: 9, end: 11.5, minutes: 150 }))).toBe(true);
    expect(isEligibleLongTask(makeTask({ title: "季度评审会" }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ title: "Design Review" }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ allDay: true }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ end: 25 }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ done: true }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ recurrence: { freq: "daily" } }))).toBe(false);
    expect(isEligibleLongTask(makeTask({ isException: true }))).toBe(false);
  });

  it("suppresses reprompt after ignore until duration grows by >=60m", () => {
    const task = makeTask({ minutes: 150, start: 9, end: 11.5 });
    let mem = emptyLongTaskPromptMemory();
    const opts = { enabled: true, aiAvailable: true, isCreate: true };

    expect(shouldPromptLongTask(task, mem, opts)).toBe(true);
    mem = recordTaskIgnored(mem, task.id, 150, "reject", 1000);

    // 仅改属性或增幅不足 60m 不重弹
    expect(shouldPromptLongTask(makeTask({ start: 9, end: 12.25 }), mem, {
      enabled: true,
      aiAvailable: true,
      isCreate: false,
      prevDurationMins: 150,
    })).toBe(false);

    // 拉长 ≥60m（150 → 210）允许重弹
    expect(shouldPromptLongTask(makeTask({ start: 9, end: 12.5 }), mem, {
      enabled: true,
      aiAvailable: true,
      isCreate: false,
      prevDurationMins: 150,
    })).toBe(true);
  });

  it("offers mute after rejecting 3 distinct long tasks and resets on accept or mute", () => {
    let mem = emptyLongTaskPromptMemory();
    mem = recordTaskIgnored(mem, "a", 150, "reject", 1);
    mem = recordTaskIgnored(mem, "a", 180, "reject", 2); // 同任务重复忽略不重复计数
    mem = recordTaskIgnored(mem, "b", 150, "timeout", 3); // 超时淡出不计入连续拒绝
    expect(shouldOfferMute(mem)).toBe(false);

    mem = recordTaskIgnored(mem, "b", 150, "reject", 4);
    expect(shouldOfferMute(mem)).toBe(false);

    mem = recordTaskIgnored(mem, "c", 150, "reject", 5);
    expect(shouldOfferMute(mem)).toBe(true);

    const accepted = recordSplitAccepted(mem, "c");
    expect(shouldOfferMute(accepted)).toBe(false);
    expect(accepted.dismissed["c"]).toBeUndefined();

    const muted = recordPromptMuted(mem);
    expect(shouldOfferMute(muted)).toBe(false);
  });

  it("persists memory via localStorage and falls back safely on corrupt JSON", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });

    const mem = recordTaskIgnored(emptyLongTaskPromptMemory(), "t1", 180, "reject", 42);
    saveLongTaskPromptMemory(mem);
    expect(loadLongTaskPromptMemory()).toEqual(mem);

    store.set("clara.longTaskPromptMemory.v1", "{bad-json");
    expect(loadLongTaskPromptMemory()).toEqual(emptyLongTaskPromptMemory());
  });

  it("formats long durations cleanly", () => {
    expect(formatLongDuration(150)).toBe("2.5 小时");
    expect(formatLongDuration(180)).toBe("3 小时");
    expect(formatLongDuration(135)).toBe("2 小时 15 分钟");
  });
});
