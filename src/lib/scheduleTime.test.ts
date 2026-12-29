import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shortDayLabel } from "./scheduleTime";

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
