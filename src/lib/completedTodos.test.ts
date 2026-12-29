import { describe, expect, it } from "vitest";
import type { Task } from "../data/tasks";
import { epochDayOf, formatDoneAt } from "./api";
import {
  applyCompletedPage,
  buildCompletedQueryParams,
  buildCompletedScopeKey,
  COMPLETED_PAGE_SIZE,
  mergeFocusedCompletedTodo,
  removeCompletedItem,
} from "./completedTodos";

function makeDoneTodo(id: string, doneAt: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: `任务-${id}`,
    priority: "medium",
    done: true,
    doneAt,
    ...overrides,
  };
}

describe("completedTodos helpers", () => {
  it("buildCompletedQueryParams respects inbox toggleOn and ignores project toggleOn", () => {
    expect(
      buildCompletedQueryParams({ mode: "inbox", toggleOn: false }, 0),
    ).toEqual({
      unscheduled: true,
      done: true,
      noProject: true,
      limit: COMPLETED_PAGE_SIZE + 1,
      offset: 0,
    });

    expect(
      buildCompletedQueryParams({ mode: "inbox", toggleOn: true }, 50),
    ).toEqual({
      unscheduled: true,
      done: true,
      limit: COMPLETED_PAGE_SIZE + 1,
      offset: 50,
    });

    // 项目页无论「已排期」开关是开是关，均只查该项目的未排期已完成待办
    expect(
      buildCompletedQueryParams(
        { mode: "project", toggleOn: false, projectId: "proj-1" },
        0,
      ),
    ).toEqual({
      unscheduled: true,
      done: true,
      projectId: "proj-1",
      limit: COMPLETED_PAGE_SIZE + 1,
      offset: 0,
    });
    expect(
      buildCompletedQueryParams(
        { mode: "project", toggleOn: true, projectId: "proj-1" },
        0,
      ),
    ).toEqual({
      unscheduled: true,
      done: true,
      projectId: "proj-1",
      limit: COMPLETED_PAGE_SIZE + 1,
      offset: 0,
    });
  });

  it("applyCompletedPage slices pageSize+1 to detect hasMore and deduplicates on append", () => {
    const firstBatch = [
      makeDoneTodo("1", "2026-12-29T12:00:00"),
      makeDoneTodo("2", "2026-12-29T11:00:00"),
      makeDoneTodo("3", "2026-12-29T10:00:00"),
    ];
    const page1 = applyCompletedPage([], firstBatch, 0, 2);
    expect(page1.items.map((t) => t.id)).toEqual(["1", "2"]);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextOffset).toBe(2);

    // 翻页追加：包含重复项 "2" 时去重，不足 pageSize+1 时 hasMore=false
    const page2 = applyCompletedPage(
      page1.items,
      [
        makeDoneTodo("2", "2026-12-29T11:00:00"),
        makeDoneTodo("3", "2026-12-29T10:00:00"),
      ],
      page1.nextOffset,
      2,
    );
    expect(page2.items.map((t) => t.id)).toEqual(["1", "2", "3"]);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextOffset).toBe(4);
  });

  it("mergeFocusedCompletedTodo inserts out-of-page target in doneAt desc order without duplicating", () => {
    const loaded = [
      makeDoneTodo("newest", "2026-12-29T15:00:00"),
      makeDoneTodo("mid", "2026-12-28T10:00:00"),
    ];
    const older = makeDoneTodo("old", "2026-11-01T09:00:00");
    const merged = mergeFocusedCompletedTodo(loaded, older);
    expect(merged.map((t) => t.id)).toEqual(["newest", "mid", "old"]);

    // 已存在时不重复插入
    expect(mergeFocusedCompletedTodo(merged, loaded[0]).map((t) => t.id)).toEqual([
      "newest",
      "mid",
      "old",
    ]);
  });

  it("formatDoneAt formats today, yesterday, same-year, and cross-year timestamps", () => {
    const today = epochDayOf(new Date(2026, 11, 29));
    expect(formatDoneAt("2026-12-29T14:20:00", today, 2026)).toBe("今天 14:20");
    expect(formatDoneAt("2026-12-28T09:05:00", today, 2026)).toBe("昨天 09:05");
    expect(formatDoneAt("2026-12-27T18:00:00", today, 2026)).toBe("前天 18:00");
    expect(formatDoneAt("2026-12-20T16:30:00", today, 2026)).toBe("12月20日 16:30");
    expect(formatDoneAt("2025-11-03T08:00:00", today, 2026)).toBe("2025年11月3日 08:00");
    expect(formatDoneAt(undefined, today, 2026)).toBe("");
  });

  it("removeCompletedItem removes target and decrements offset without going negative", () => {
    const items = [
      makeDoneTodo("1", "2026-12-29T12:00:00"),
      makeDoneTodo("2", "2026-12-29T11:00:00"),
    ];
    const afterRemove = removeCompletedItem(items, 50, "1");
    expect(afterRemove.items.map((t) => t.id)).toEqual(["2"]);
    expect(afterRemove.offset).toBe(49);

    // 不存在的 id 不扣减 offset
    const noOp = removeCompletedItem(afterRemove.items, 49, "missing");
    expect(noOp.offset).toBe(49);

    // offset 为 0 时不变成负数
    const clamped = removeCompletedItem(afterRemove.items, 0, "2");
    expect(clamped.items).toEqual([]);
    expect(clamped.offset).toBe(0);
  });

  it("buildCompletedScopeKey distinguishes inbox toggle and ignores project toggle", () => {
    expect(buildCompletedScopeKey({ mode: "inbox", toggleOn: false })).toBe("inbox:none");
    expect(buildCompletedScopeKey({ mode: "inbox", toggleOn: true })).toBe("inbox:all");
    expect(
      buildCompletedScopeKey({ mode: "project", toggleOn: false, projectId: "p-1" }),
    ).toBe("project:p-1");
    expect(
      buildCompletedScopeKey({ mode: "project", toggleOn: true, projectId: "p-1" }),
    ).toBe("project:p-1");
  });
});
