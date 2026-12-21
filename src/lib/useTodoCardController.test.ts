import { describe, expect, it, vi } from "vitest";
import type { Task } from "../data/tasks";
import {
  computeTodoDraftPatch,
  computeTodoNotePatch,
  createCardActionLock,
  resolveListKeyAction,
  shouldCloseExpandedOnKey,
  shouldIgnoreTitleKey,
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

  it("ignores title key events while IME is composing", () => {
    expect(shouldIgnoreTitleKey(true)).toBe(true);
    expect(shouldIgnoreTitleKey(false)).toBe(false);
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
