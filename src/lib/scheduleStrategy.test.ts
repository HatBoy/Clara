import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiMemoryRule } from "./ai";
import type { EnergyProfile } from "./api";
import { avoidLensesForDate, energyRailFromProfile } from "./scheduleStrategy";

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
});
