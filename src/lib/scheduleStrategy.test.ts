import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScheduledTask } from "../data/tasks";
import type { AiMemoryRule } from "./ai";
import type { EnergyProfile } from "./api";
import {
  avoidLensesForDate,
  energyRailFromProfile,
  lunchWindow,
  meetingBuffersFor,
} from "./scheduleStrategy";

function makeRule(overrides: Partial<AiMemoryRule> = {}): AiMemoryRule {
  return {
    id: "r-1",
    category: "avoid",
    content: "上午专注不排会",
    slot: "avoid",
    source: "user",
    confidence: 0.9,
    evidence: null,
    last_confirmed_at: null,
    created_at: "2026-12-01T00:00:00",
    structured_anchor: {
      workdays: true,
      start_min: 9 * 60,
      end_min: 12 * 60,
    },
    ...overrides,
  } as AiMemoryRule;
}

describe("scheduleStrategy", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 2026-12-16 为周三
    vi.setSystemTime(new Date(2026, 11, 16, 9, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("avoidLensesForDate matches workdays, respects pause_until and expands extra_windows", () => {
    const wed = new Date(2026, 11, 16);
    const sat = new Date(2026, 11, 19);
    const rules = [
      makeRule({
        id: "r-work",
        structured_anchor: {
          workdays: true,
          start_min: 9 * 60,
          end_min: 11 * 60,
          extra_windows: [{ start_min: 14 * 60, end_min: 15 * 60 }],
        },
      }),
      makeRule({
        id: "r-paused",
        pause_until: "2026-12-16",
      }),
    ];

    expect(avoidLensesForDate(rules, wed, 0, 8, 22)).toEqual([
      { key: "r-work-0", startHour: 9, endHour: 11, label: "上午专注不排会" },
      { key: "r-work-1", startHour: 14, endHour: 15, label: "上午专注不排会" },
    ]);
    expect(avoidLensesForDate(rules, sat, 3, 8, 22)).toEqual([]);
  });

  it("energyRailFromProfile supports disabled, custom clipped and auto peak/low modes", () => {
    const profile = {
      peak: { hour: 9, score: 0.9, sample: 8 },
      low: { hour: 14, score: 0.3, sample: 6 },
    } as EnergyProfile;

    expect(
      energyRailFromProfile(profile, 8, 22, {
        energyRailEnabled: false,
        energyMode: "auto",
        energyPeakStart: 9,
        energyPeakEnd: 11,
        energyLowStart: 14,
        energyLowEnd: 16,
      }),
    ).toEqual([]);

    expect(
      energyRailFromProfile(profile, 10, 15, {
        energyRailEnabled: true,
        energyMode: "custom",
        energyPeakStart: 8,
        energyPeakEnd: 12,
        energyLowStart: 13,
        energyLowEnd: 17,
      }),
    ).toEqual([
      { kind: "peak", startHour: 10, endHour: 12, custom: true },
      { kind: "low", startHour: 13, endHour: 15, custom: true },
    ]);

    expect(energyRailFromProfile(profile, 8, 22)).toEqual([
      { kind: "peak", startHour: 9, endHour: 10, rate: 0.9 },
      { kind: "low", startHour: 14, endHour: 15, rate: 0.3 },
    ]);
  });

  it("lunchWindow 跟随设置开关", () => {
    expect(lunchWindow({ lunchEnabled: true, lunchStart: 11.5, lunchEnd: 13.5 })).toEqual({ start: 11.5, end: 13.5 });
    expect(lunchWindow({ lunchEnabled: false, lunchStart: 11.5, lunchEnd: 13.5 })).toBeNull();
  });
});

describe("meetingBuffersFor（会议缓冲虚拟块）", () => {
  const ev = (id: string, start: number, end: number | undefined, over: Partial<ScheduledTask> = {}): ScheduledTask => ({
    id,
    title: "普通日程",
    priority: "medium",
    dateOffset: 0,
    start,
    ...over,
    ...(end !== undefined ? { end } : {}),
  });

  it("重要会议前后间隙不足 10/15 分钟 → 会前/会后缓冲各占满间隙；key 用绝对日期", () => {
    const blocks = meetingBuffersFor(
      [ev("a", 9, 9 + 55 / 60), ev("m", 10, 11.5, { title: "周会" }), ev("b", 11.5 + 10 / 60, 12.5)],
      "2026-12-28",
      new Set(),
    );
    // 会前间隙 5 分钟（<10）→ 缓冲 09:55–10:00；会后间隙 10 分钟（<15）→ 缓冲 11:30–11:40
    expect(blocks).toEqual([
      { key: "m:2026-12-28:pre", kind: "pre", start: 9 + 55 / 60, end: 10, title: "会前缓冲" },
      { key: "m:2026-12-28:post", kind: "post", start: 11.5, end: 11.5 + 10 / 60, title: "会后缓冲" },
    ]);
  });

  it("非重要会议不产生缓冲；间隙达到阈值也不产生", () => {
    // 中优、1h、标题不含会议词 → 非重要；即便前后紧贴也无缓冲
    expect(meetingBuffersFor([ev("a", 9, 9.9), ev("m", 10, 11), ev("b", 11.1, 12)], "2026-12-28", new Set())).toEqual([]);
    // 重要会议但会前间隙 15 分钟（≥10）、会后间隙恰 15 分钟（严格小于不成立）→ 不触发
    expect(
      meetingBuffersFor(
        [ev("a", 9, 9.75), ev("m", 10, 11.5, { priority: "high" }), ev("b", 11.75, 12.5)],
        "2026-12-28",
        new Set(),
      ),
    ).toEqual([]);
  });

  it("全天日程不参与；输入乱序按开始时刻排；隐藏集按 key 剔除", () => {
    const events = [
      ev("m", 10, 11.5, { title: "评审会" }),
      ev("x", 0, undefined, { allDay: true }),
      ev("a", 9, 9.9),
    ];
    expect(meetingBuffersFor(events, "2026-12-28", new Set())).toEqual([
      { key: "m:2026-12-28:pre", kind: "pre", start: 9.9, end: 10, title: "会前缓冲" },
    ]);
    expect(meetingBuffersFor(events, "2026-12-28", new Set(["m:2026-12-28:pre"]))).toEqual([]);
    // 别的日期的隐藏键不命中（跨天不失效）
    expect(meetingBuffersFor(events, "2026-12-28", new Set(["m:2026-12-27:pre"]))).toHaveLength(1);
  });
});
