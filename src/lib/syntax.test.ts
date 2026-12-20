import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseInput } from "./syntax";

describe("parseInput", () => {
  const projects = [
    { name: "Alpha" },
    { name: "Alpha Launch" },
    { name: "产品设计" },
  ];

  beforeEach(() => {
    // 固定锚点：2026-12-16（周三）09:00 本地时间
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 9, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("parses combined title, project, duration, time and priority tokens", () => {
    const out = parseInput("写周报 #产品设计 ~1.5h @明天14:30 !高", projects);
    expect(out.title).toBe("写周报");
    expect(out.project).toBe("产品设计");
    expect(out.minutes).toBe(90);
    expect(out.dateOffset).toBe(1);
    expect(out.startHour).toBe(14.5);
    expect(out.endHour).toBe(16);
    expect(out.priority).toBe("high");
    expect(out.tokens.map((t) => t.kind)).toEqual([
      "project",
      "duration",
      "when",
      "priority",
    ]);
  });

  it("matches the longest existing project prefix including spaces", () => {
    const out = parseInput("发布复盘 #Alpha Launch ~30m", projects);
    expect(out.project).toBe("Alpha Launch");
    expect(out.title).toBe("发布复盘");
    expect(out.minutes).toBe(30);
    expect(out.tokens.some((t) => t.kind === "project")).toBe(true);
  });

  it("captures unknown valid #project as newProject and leaves >20 chars in title", () => {
    const ok = parseInput("调研 #新专项", projects);
    expect(ok.project).toBeUndefined();
    expect(ok.newProject).toBe("新专项");
    expect(ok.title).toBe("调研");

    const tooLongName = "a".repeat(21);
    const tooLong = parseInput(`调研 #${tooLongName}`, projects);
    expect(tooLong.newProject).toBeUndefined();
    expect(tooLong.title).toBe(`调研 #${tooLongName}`);
  });

  it("supports duration formats and enforces 1..1440 minute bounds", () => {
    expect(parseInput("t ~30m", []).minutes).toBe(30);
    expect(parseInput("t ~2h", []).minutes).toBe(120);
    expect(parseInput("t ~2h30m", []).minutes).toBe(150);
    expect(parseInput("t ~1m", []).minutes).toBe(1);
    expect(parseInput("t ~1440m", []).minutes).toBe(1440);

    expect(parseInput("t ~0m", []).minutes).toBeUndefined();
    expect(parseInput("t ~1441m", []).minutes).toBeUndefined();
  });

  it("supports full-width and English priority tokens", () => {
    expect(parseInput("t !1", []).priority).toBe("high");
    expect(parseInput("t !中", []).priority).toBe("medium");
    expect(parseInput("t !2", []).priority).toBe("medium");
    expect(parseInput("t !低", []).priority).toBe("low");
    expect(parseInput("t !3", []).priority).toBe("low");
    expect(parseInput("t ！HIGH", []).priority).toBe("high");
  });

  it("parses relative dates, weekdays, MMDD and clamps default hour", () => {
    const tomorrow = parseInput("开会 @明天", []);
    expect(tomorrow.dateOffset).toBe(1);
    expect(tomorrow.startHour).toBe(9);

    // 锚点是周三：周五 = +2；周一已过顺延下周一 = +5；下周一 = +5
    expect(parseInput("t @周五", []).dateOffset).toBe(2);
    expect(parseInput("t @周一", []).dateOffset).toBe(5);
    expect(parseInput("t @下周三", []).dateOffset).toBe(7);

    expect(parseInput("t @12月20日", []).dateOffset).toBe(4);
    expect(parseInput("t @1220", []).dateOffset).toBe(4);
  });

  it("parses recurrence specs including weekly multi-day dedup & sort", () => {
    const daily = parseInput("晨读 @每天", []);
    expect(daily.recurrence).toEqual({ freq: "daily" });
    expect(daily.dateOffset).toBe(0);
    expect(daily.startHour).toBe(9);

    const weekly = parseInput("站会 @每周五一三一10:00", []);
    expect(weekly.recurrence).toEqual({ freq: "weekly", weekdays: [1, 3, 5] });
    expect(weekly.startHour).toBe(10);

    const monthly = parseInput("月结 @每月15:00", []);
    expect(monthly.recurrence).toEqual({ freq: "monthly" });
    expect(monthly.startHour).toBe(15);

    // 裸 @每周 无星期限定按未识别处理
    const bare = parseInput("站会 @每周", []);
    expect(bare.recurrence).toBeUndefined();
    expect(bare.title).toBe("站会 @每周");
  });

  it("handles @全天 and spaced @后天 全天 by setting startHour=0 and clearing minutes/endHour", () => {
    const today = parseInput("年假 @全天 ~2h", []);
    expect(today.allDay).toBe(true);
    expect(today.dateOffset).toBe(0);
    expect(today.startHour).toBe(0);
    expect(today.minutes).toBeUndefined();
    expect(today.endHour).toBeUndefined();

    const spaced = parseInput("团建 @后天 全天", []);
    expect(spaced.allDay).toBe(true);
    expect(spaced.dateOffset).toBe(2);
    expect(spaced.startHour).toBe(0);
    expect(spaced.title).toBe("团建");
  });

  it("clamps endHour to bounds.end when duration overflows timeline end", () => {
    const out = parseInput("加班 @21:00 ~2h", []);
    expect(out.startHour).toBe(21);
    expect(out.endHour).toBe(22);
  });

  it("leaves unrecognized tokens, mid-word symbols and invalid dates in title", () => {
    expect(parseInput("联系 a@b.com", []).title).toBe("联系 a@b.com");
    expect(parseInput("学习 C# 入门", []).title).toBe("学习 C# 入门");
    expect(parseInput("测试 @7:00", []).dateOffset).toBeUndefined();
    expect(parseInput("测试 @22:00", []).dateOffset).toBeUndefined();
    expect(parseInput("测试 @2月30日", []).dateOffset).toBeUndefined();
  });

  it("lets the latter token win when duplicate kinds appear", () => {
    const out = parseInput("任务 ~30m ~2h !低 !高", []);
    expect(out.title).toBe("任务");
    expect(out.minutes).toBe(120);
    expect(out.priority).toBe("high");
  });
});
