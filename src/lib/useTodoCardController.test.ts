import { describe, expect, it, vi } from "vitest";
import type { Task } from "../data/tasks";
import {
  applyEstimateHint,
  computeTodoDraftPatch,
  computeTodoNotePatch,
  createCardActionLock,
  formatCompactDuration,
  pickDurationPreset,
  resolveEstimateChipState,
  resolveListKeyAction,
  restoreEstimateHint,
  selectInboxTodos,
  shouldCloseExpandedOnKey,
  shouldCloseExpandedOnPointerDown,
  type TodoEditDraft,
} from "./useTodoCardController";

const baseTodo: Task = {
  id: "t-1",
  title: "撰写方案",
  priority: "medium",
  minutes: 60,
  duration: "约 1 小时",
  note: "初稿",
  recurrence: { freq: "weekly", weekdays: [1] },
};

describe("useTodoCardController pure helpers", () => {
  it("computeTodoDraftPatch returns null when unchanged", () => {
    const draft: TodoEditDraft = {
      minutes: 60,
      duration: "约 1 小时",
      priority: "medium",
      recurrence: { freq: "weekly", weekdays: [1] }, // 新对象但深度相等
    };
    expect(computeTodoDraftPatch(baseTodo, draft)).toBeNull();
    expect(computeTodoDraftPatch(baseTodo, null)).toBeNull();
  });

  it("computeTodoDraftPatch detects priority and deep recurrence changes", () => {
    const draft: TodoEditDraft = {
      minutes: 90,
      duration: "约 90 分钟",
      priority: "high",
      recurrence: { freq: "weekly", weekdays: [1, 3] },
    };
    expect(computeTodoDraftPatch(baseTodo, draft)).toEqual({
      minutes: 90,
      duration: "约 90 分钟",
      priority: "high",
      recurrence: { freq: "weekly", weekdays: [1, 3] },
    });
  });

  it("computeTodoDraftPatch ignores minutes/duration for scheduled tasks", () => {
    const scheduled: Task = {
      ...baseTodo,
      dateOffset: 0,
      start: 9,
      end: 10,
    };
    const draft: TodoEditDraft = {
      minutes: 120,
      duration: "约 2 小时",
      priority: "medium",
      recurrence: { freq: "weekly", weekdays: [1] },
    };
    expect(computeTodoDraftPatch(scheduled, draft)).toBeNull();

    // 若同时改了优先级，仅提交优先级
    expect(
      computeTodoDraftPatch(scheduled, { ...draft, priority: "low" }),
    ).toEqual({ priority: "low" });
  });

  it("computeTodoDraftPatch emits recurrence: undefined when clearing recurrence", () => {
    const draft: TodoEditDraft = {
      minutes: 60,
      duration: "约 1 小时",
      priority: "medium",
      recurrence: undefined,
    };
    const patch = computeTodoDraftPatch(baseTodo, draft);
    expect(patch).not.toBeNull();
    expect("recurrence" in patch!).toBe(true);
    expect(patch!.recurrence).toBeUndefined();
  });

  it("computeTodoNotePatch trims note and maps empty string to undefined", () => {
    expect(computeTodoNotePatch(baseTodo, "  初稿  ")).toBeNull();
    expect(computeTodoNotePatch(baseTodo, "新备注 ")).toEqual({ note: "新备注" });
    expect(computeTodoNotePatch(baseTodo, "   ")).toEqual({ note: undefined });
  });

  it("guards Escape closing during IME composition or title editing", () => {
    expect(
      shouldCloseExpandedOnKey({ key: "Escape", isComposing: false, editingId: null }),
    ).toBe(true);
    expect(
      shouldCloseExpandedOnKey({ key: "Escape", isComposing: true, editingId: null }),
    ).toBe(false);
    expect(
      shouldCloseExpandedOnKey({ key: "Escape", isComposing: false, editingId: "t-1" }),
    ).toBe(false);
    expect(
      shouldCloseExpandedOnKey({ key: "Enter", isComposing: false, editingId: null }),
    ).toBe(false);
  });

  it("shouldCloseExpandedOnPointerDown skips expanded card and other expand toggles", () => {
    const makeTarget = (matches: string[]) => ({
      closest: (selector: string) => (matches.includes(selector) ? ({} as Element) : null),
    });

    expect(shouldCloseExpandedOnPointerDown(makeTarget([".inbox-todo.expanded"]))).toBe(
      false,
    );
    expect(
      shouldCloseExpandedOnPointerDown(makeTarget([".inbox-todo-icon[aria-expanded]"])),
    ).toBe(false);
    expect(shouldCloseExpandedOnPointerDown(makeTarget([]))).toBe(true);
  });

  it("resolveListKeyAction wraps focus and dispatches semantic actions", () => {
    const list: Task[] = [
      { id: "a", title: "A", priority: "high" },
      { id: "b", title: "B", priority: "medium", recurrence: { freq: "daily" } },
      { id: "c", title: "C", priority: "low", dateOffset: 0, start: 10 },
    ];

    expect(
      resolveListKeyAction(list, "c", { key: "ArrowDown", isComposing: false, editingId: null }),
    ).toEqual({ type: "focus", task: list[0] });
    expect(
      resolveListKeyAction(list, "a", { key: "ArrowUp", isComposing: false, editingId: null }),
    ).toEqual({ type: "focus", task: list[2] });
    expect(
      resolveListKeyAction(list, "a", { key: "j", isComposing: false, editingId: null }),
    ).toEqual({ type: "focus", task: list[1] });
    expect(
      resolveListKeyAction(list, "b", { key: "k", isComposing: false, editingId: null }),
    ).toEqual({ type: "focus", task: list[0] });

    // Enter / F2 / Delete
    expect(
      resolveListKeyAction(list, "a", { key: "Enter", isComposing: false, editingId: null }),
    ).toEqual({ type: "toggleExpand", task: list[0] });
    expect(
      resolveListKeyAction(list, "a", { key: "F2", isComposing: false, editingId: null }),
    ).toEqual({ type: "editTitle", task: list[0] });
    expect(
      resolveListKeyAction(list, "a", { key: "Delete", isComposing: false, editingId: null }),
    ).toEqual({ type: "delete", task: list[0] });

    // x 仅非重复未完成任务触发
    expect(
      resolveListKeyAction(list, "a", { key: "x", isComposing: false, editingId: null }),
    ).toEqual({ type: "complete", task: list[0] });
    expect(
      resolveListKeyAction(list, "b", { key: "x", isComposing: false, editingId: null }),
    ).toBeNull();

    // s 仅未排期任务触发
    expect(
      resolveListKeyAction(list, "a", { key: "s", isComposing: false, editingId: null }),
    ).toEqual({ type: "autoSchedule", task: list[0] });
    expect(
      resolveListKeyAction(list, "c", { key: "s", isComposing: false, editingId: null }),
    ).toBeNull();

    // IME 合成期与编辑标题中一律忽略
    expect(
      resolveListKeyAction(list, "a", { key: "Enter", isComposing: true, editingId: null }),
    ).toBeNull();
    expect(
      resolveListKeyAction(list, "a", { key: "ArrowDown", isComposing: false, editingId: "a" }),
    ).toBeNull();
  });

  it("createCardActionLock prevents concurrent re-entry for the same task id", async () => {
    const lock = createCardActionLock();
    const calls: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });

    const p1 = lock.run("t-1", async () => {
      calls.push("start-1");
      await gate;
      calls.push("end-1");
    });
    const p2 = lock.run("t-1", async () => {
      calls.push("start-2");
    });
    expect(lock.has("t-1")).toBe(true);
    expect(calls).toEqual(["start-1"]);

    release();
    await Promise.all([p1, p2]);
    expect(lock.has("t-1")).toBe(false);
    expect(calls).toEqual(["start-1", "end-1"]);

    // 解锁后可再次进入
    const fn = vi.fn(async () => {});
    await lock.run("t-1", fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("estimate hint pure helpers", () => {
  const unscheduledDraft: TodoEditDraft = {
    minutes: 45,
    duration: "约 45 分钟",
    priority: "medium",
    recurrence: undefined,
  };

  it("formatCompactDuration renders whole hours as Nh and others as Nm", () => {
    expect(formatCompactDuration(30)).toBe("30m");
    expect(formatCompactDuration(45)).toBe("45m");
    expect(formatCompactDuration(60)).toBe("1h");
    expect(formatCompactDuration(90)).toBe("90m");
    expect(formatCompactDuration(120)).toBe("2h");
  });

  it("resolveEstimateChipState stays hidden for collapsed, scheduled, missing or low-sample hints", () => {
    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: false,
        draft: unscheduledDraft,
        hint: { avg_min: 90, count: 4 },
        undo: null,
      }),
    ).toEqual({ kind: "none" });

    expect(
      resolveEstimateChipState({
        scheduled: true,
        expanded: true,
        draft: unscheduledDraft,
        hint: { avg_min: 90, count: 4 },
        undo: { minutes: 45, duration: "约 45 分钟" },
      }),
    ).toEqual({ kind: "none" });

    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: unscheduledDraft,
        hint: { avg_min: 90, count: 1 },
        undo: null,
      }),
    ).toEqual({ kind: "none" });

    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: unscheduledDraft,
        hint: { avg_min: null, count: 5 },
        undo: null,
      }),
    ).toEqual({ kind: "none" });

    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: unscheduledDraft,
        hint: { avg_min: 0, count: 5 },
        undo: null,
      }),
    ).toEqual({ kind: "none" });
  });

  it("resolveEstimateChipState shows fill mode when draft has no estimate", () => {
    const emptyDraft: TodoEditDraft = {
      ...unscheduledDraft,
      minutes: undefined,
      duration: undefined,
    };
    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: emptyDraft,
        hint: { avg_min: 60, count: 3 },
        undo: null,
      }),
    ).toEqual({
      kind: "hint",
      mode: "fill",
      avgMin: 60,
      label: "历史约 1h",
      tooltip: "同类任务近 90 天均值约 1 小时（3 次），点击采纳",
    });
  });

  it("resolveEstimateChipState hides when deviation <= 25% and shows adjust mode when > 25%", () => {
    // 精确 25% 边界：|75 - 60| / 60 === 0.25，静默
    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: { ...unscheduledDraft, minutes: 75, duration: "约 75 分钟" },
        hint: { avg_min: 60, count: 2 },
        undo: null,
      }),
    ).toEqual({ kind: "none" });

    // > 25%：|45 - 90| / 90 === 0.50，展示纠偏
    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: unscheduledDraft,
        hint: { avg_min: 90, count: 4 },
        undo: null,
      }),
    ).toEqual({
      kind: "hint",
      mode: "adjust",
      avgMin: 90,
      label: "→ 历史约 90m",
      tooltip: "同类任务近 90 天均值约 90 分钟（4 次），点击采纳",
    });
  });

  it("applyEstimateHint and restoreEstimateHint round-trip non-preset and empty estimates with computeTodoDraftPatch", () => {
    // 非预设档位 45 分钟 → 采纳 90 分钟 → 还原回 45 分钟
    const task45: Task = {
      id: "t-45",
      title: "整理会议纪要",
      priority: "medium",
      minutes: 45,
      duration: "约 45 分钟",
    };
    const adopted = applyEstimateHint(unscheduledDraft, 90);
    expect(adopted.draft.minutes).toBe(90);
    expect(adopted.draft.duration).toBe("约 90 分钟");
    expect(adopted.undo).toEqual({ minutes: 45, duration: "约 45 分钟" });
    expect(computeTodoDraftPatch(task45, adopted.draft)).toEqual({
      minutes: 90,
      duration: "约 90 分钟",
    });
    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: adopted.draft,
        hint: { avg_min: 90, count: 4 },
        undo: adopted.undo,
      }),
    ).toEqual({
      kind: "undo",
      tooltip: "还原为原估时（约 45 分钟）",
    });

    const restored = restoreEstimateHint(adopted.draft, adopted.undo);
    expect(restored.minutes).toBe(45);
    expect(restored.duration).toBe("约 45 分钟");
    expect(computeTodoDraftPatch(task45, restored)).toBeNull();

    // 未填估时 → 采纳 60 分钟 → 还原回 undefined
    const taskEmpty: Task = {
      id: "t-empty",
      title: "梳理需求",
      priority: "low",
    };
    const emptyDraft: TodoEditDraft = {
      minutes: undefined,
      duration: undefined,
      priority: "low",
      recurrence: undefined,
    };
    const filled = applyEstimateHint(emptyDraft, 60);
    expect(filled.undo).toEqual({ minutes: undefined, duration: undefined });
    expect(computeTodoDraftPatch(taskEmpty, filled.draft)).toEqual({
      minutes: 60,
      duration: "约 1 小时",
    });
    expect(
      resolveEstimateChipState({
        scheduled: false,
        expanded: true,
        draft: filled.draft,
        hint: { avg_min: 60, count: 2 },
        undo: filled.undo,
      }),
    ).toEqual({
      kind: "undo",
      tooltip: "清除已采纳的估时",
    });

    const cleared = restoreEstimateHint(filled.draft, filled.undo);
    expect(cleared.minutes).toBeUndefined();
    expect(cleared.duration).toBeUndefined();
    expect(computeTodoDraftPatch(taskEmpty, cleared)).toBeNull();
  });

  it("pickDurationPreset clears undo snapshot and toggles matching preset off", () => {
    const picked = pickDurationPreset(unscheduledDraft, {
      minutes: 60,
      duration: "约 1 小时",
    });
    expect(picked.undo).toBeNull();
    expect(picked.draft.minutes).toBe(60);
    expect(picked.draft.duration).toBe("约 1 小时");

    const toggledOff = pickDurationPreset(picked.draft, {
      minutes: 60,
      duration: "约 1 小时",
    });
    expect(toggledOff.undo).toBeNull();
    expect(toggledOff.draft.minutes).toBeUndefined();
    expect(toggledOff.draft.duration).toBeUndefined();
  });
});

describe("selectInboxTodos（主窗与小部件收件箱共源筛选与排序）", () => {
  const sampleTasks: Task[] = [
    { id: "low-inbox", title: "低优无项目", priority: "low", minutes: 15, sortOrder: 0 },
    { id: "high-proj", title: "高优项目", priority: "high", project: "研发", minutes: 60, sortOrder: 1024 },
    { id: "med-inbox", title: "中优无项目", priority: "medium", minutes: 30, sortOrder: 2048 },
    { id: "high-inbox", title: "高优无项目", priority: "high", minutes: 45, sortOrder: 3072 },
    { id: "done-inbox", title: "已完成", priority: "high", done: true, sortOrder: 4096 },
    { id: "sched-inbox", title: "已排期", priority: "high", dateOffset: 0, start: 10, sortOrder: 5120 },
  ];

  it("默认按优先级高→低排序且隐藏项目/已完成/已排期任务", () => {
    const res = selectInboxTodos(sampleTasks, {
      includeProject: false,
      quickFilter: "all",
      byPriority: true,
    });
    expect(res.map((t) => t.id)).toEqual(["high-inbox", "med-inbox", "low-inbox"]);
  });

  it("关闭优先级排序时显式按 sortOrder 升序排列，不受输入数组顺序影响", () => {
    const res = selectInboxTodos([...sampleTasks].reverse(), {
      includeProject: false,
      quickFilter: "all",
      byPriority: false,
    });
    expect(res.map((t) => t.id)).toEqual(["low-inbox", "med-inbox", "high-inbox"]);
  });

  it("开启「所有待办」后包含归属项目的未排期待办，并与快筛组合生效", () => {
    const allWithProj = selectInboxTodos(sampleTasks, {
      includeProject: true,
      quickFilter: "all",
      byPriority: true,
    });
    expect(allWithProj.map((t) => t.id)).toEqual([
      "high-proj",
      "high-inbox",
      "med-inbox",
      "low-inbox",
    ]);

    const highOnly = selectInboxTodos(sampleTasks, {
      includeProject: true,
      quickFilter: "high",
      byPriority: false,
    });
    expect(highOnly.map((t) => t.id)).toEqual(["high-proj", "high-inbox"]);

    const shortOnly = selectInboxTodos(sampleTasks, {
      includeProject: true,
      quickFilter: "short",
      byPriority: true,
    });
    expect(shortOnly.map((t) => t.id)).toEqual(["med-inbox", "low-inbox"]);
  });
});
