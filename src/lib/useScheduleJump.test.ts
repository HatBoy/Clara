import { describe, expect, it } from "vitest";
import { jumpScrollTop } from "./useScheduleJump";

// 主窗回归护栏：落点公式是抽取 hook 时唯一被搬动的逻辑（期望值为手算字面量，不复算）
describe("jumpScrollTop", () => {
  it("早段钟点落点为负时钳到 0（时间轴顶）", () => {
    // (8 − 8) × 80 − 400 × 0.35 = −140 → 0
    expect(jumpScrollTop(8, 8, 400)).toBe(0);
  });

  it("中段钟点按 35% 视口偏移落点", () => {
    // (16 − 8) × 80 − 400 × 0.35 = 640 − 140
    expect(jumpScrollTop(16, 8, 400)).toBe(500);
  });

  it("视口越高落点越靠上（同一钟点）", () => {
    // 640 − 600 × 0.35 = 640 − 210
    expect(jumpScrollTop(16, 8, 600)).toBe(430);
  });
});
