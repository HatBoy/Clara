import { beforeEach, describe, expect, it } from "vitest";
import {
  INSIGHT_CACHE_TTL_MS,
  clearStatsInsightCache,
  formatInsightTime,
  getCachedInsight,
  isInsightFresh,
  setCachedInsight,
} from "./statsInsightCache";

describe("statsInsightCache", () => {
  beforeEach(() => {
    clearStatsInsightCache();
  });

  it("reuses entry within 4h on the same calendar day and isolates windows", () => {
    const base = new Date(2026, 11, 22, 10, 0, 0);
    setCachedInsight(7, {
      insight: "【总评】近 7 天平稳。",
      generatedAt: "2026-12-22T10:00:00",
      cached: false,
    });

    const withinTtl = new Date(base.getTime() + INSIGHT_CACHE_TTL_MS - 1000);
    expect(getCachedInsight(7, withinTtl)).toEqual({
      insight: "【总评】近 7 天平稳。",
      generatedAt: "2026-12-22T10:00:00",
      cached: false,
    });
    expect(getCachedInsight(30, withinTtl)).toBeNull();
  });

  it("expires entry at 4h TTL boundary", () => {
    const base = new Date(2026, 11, 22, 10, 0, 0);
    setCachedInsight(30, {
      insight: "【总评】30 天。",
      generatedAt: "2026-12-22T10:00:00",
      cached: true,
    });

    const expired = new Date(base.getTime() + INSIGHT_CACHE_TTL_MS);
    expect(isInsightFresh("2026-12-22T10:00:00", expired)).toBe(false);
    expect(getCachedInsight(30, expired)).toBeNull();
  });

  it("expires entry across midnight even within 4h", () => {
    setCachedInsight(7, {
      insight: "【总评】夜间。",
      generatedAt: "2026-12-22T23:30:00",
      cached: false,
    });

    const nextDay = new Date(2026, 11, 23, 0, 5, 0);
    expect(isInsightFresh("2026-12-22T23:30:00", nextDay)).toBe(false);
    expect(getCachedInsight(7, nextDay)).toBeNull();
  });

  it("ignores entries without a valid generatedAt timestamp", () => {
    setCachedInsight(7, { insight: "降级文案", generatedAt: null });
    setCachedInsight(30, { insight: "非法时间", generatedAt: "not-a-date" });
    expect(getCachedInsight(7, new Date(2026, 11, 22, 10, 0, 0))).toBeNull();
    expect(getCachedInsight(30, new Date(2026, 11, 22, 10, 0, 0))).toBeNull();
  });

  it("formats same-day and cross-day timestamps", () => {
    const now = new Date(2026, 11, 22, 15, 0, 0);
    expect(formatInsightTime("2026-12-22T09:05:00", now)).toBe("09:05");
    expect(formatInsightTime("2026-12-21T23:45:00", now)).toBe("12-21 23:45");
    expect(formatInsightTime(null, now)).toBeNull();
    expect(formatInsightTime("invalid", now)).toBeNull();
  });
});
