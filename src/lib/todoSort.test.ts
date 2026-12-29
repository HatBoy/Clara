import { beforeEach, describe, expect, it } from "vitest";
import type { Task } from "../data/tasks";
import {
  MAIN_SORT_PREF_KEY,
  WIDGET_SORT_PREF_KEY,
  canDropTodoOnTarget,
  compareManualOrder,
  readSortByPriority,
  resolveTodoReorder,
  sortButtonAriaLabel,
  sortButtonTitle,
  sortProjectTasks,
  sortUnscheduledTodos,
  writeSortByPriority,
} from "./todoSort";

function makeTodo(
  id: string,
  overrides: Partial<Task> = {},
): Task {
  return {
    id,
    title: id,
    priority: "medium",
    sortOrder: 0,
    ...overrides,
  };
}

describe("todoSort: 手动序比较与列表排序", () => {
  it("关闭优先级排序时严格按 sortOrder 升序排列，跨越优先级", () => {
    const list = [
      makeTodo("a", { priority: "high", sortOrder: 3072 }),
      makeTodo("b", { priority: "low", sortOrder: 1024 }),
      makeTodo("c", { priority: "medium", sortOrder: 2048 }),
    ];
    const sorted = sortUnscheduledTodos(list, false);
    expect(sorted.map((t) => t.id)).toEqual(["b", "c", "a"]);
  });

  it("开启优先级排序时主序高→中→低，同优先级内按 sortOrder 升序", () => {
    const list = [
      makeTodo("m2", { priority: "medium", sortOrder: 2048 }),
      makeTodo("h2", { priority: "high", sortOrder: 3072 }),
      makeTodo("l1", { priority: "low", sortOrder: 512 }),
      makeTodo("h1", { priority: "high", sortOrder: 1024 }),
      makeTodo("m1", { priority: "medium", sortOrder: 0 }),
    ];
    const sorted = sortUnscheduledTodos(list, true);
    expect(sorted.map((t) => t.id)).toEqual(["h1", "h2", "m1", "m2", "l1"]);
  });

  it("sortOrder 相等时按 createdAt 与 id 稳定兜底", () => {
    const list = [
      makeTodo("id-b", { sortOrder: 100, createdAt: "2026-12-01T10:00:00" }),
      makeTodo("id-a", { sortOrder: 100, createdAt: "2026-12-01T10:00:00" }),
      makeTodo("id-c", { sortOrder: 100, createdAt: "2026-11-30T10:00:00" }),
    ];
    expect([...list].sort(compareManualOrder).map((t) => t.id)).toEqual([
      "id-c",
      "id-a",
      "id-b",
    ]);
  });

  it("项目视图未排期段按手动序/优先级排序，已排期段恒垫后并按排期时间升序隔离", () => {
    const items = [
      makeTodo("s-late", { priority: "high", sortOrder: -9999, dateOffset: 1, start: 9 }),
      makeTodo("u-low", { priority: "low", sortOrder: 100 }),
      makeTodo("s-early", { priority: "low", sortOrder: 9999, dateOffset: 0, start: 14 }),
      makeTodo("u-high", { priority: "high", sortOrder: 200 }),
    ];
    expect(sortProjectTasks(items, false).map((t) => t.id)).toEqual([
      "u-low",
      "u-high",
      "s-early",
      "s-late",
    ]);
    expect(sortProjectTasks(items, true).map((t) => t.id)).toEqual([
      "u-high",
      "u-low",
      "s-early",
      "s-late",
    ]);
  });
});

describe("todoSort: 拖拽合法性与落点边界解析", () => {
  it("开启优先级排序时拦截跨优先级落位，关闭时允许跨优先级落位", () => {
    const high = makeTodo("h1", { priority: "high", sortOrder: 1024 });
    const med = makeTodo("m1", { priority: "medium", sortOrder: 2048 });
    expect(canDropTodoOnTarget({ dragged: high, target: med, byPriority: true })).toBe(false);
    expect(canDropTodoOnTarget({ dragged: high, target: med, byPriority: false })).toBe(true);
  });

  it("已排期或已完成卡片不参与重排落位", () => {
    const todo = makeTodo("u1", { sortOrder: 0 });
    const scheduled = makeTodo("s1", { dateOffset: 0, start: 9, sortOrder: 1024 });
    const done = makeTodo("d1", { done: true, sortOrder: 2048 });
    expect(canDropTodoOnTarget({ dragged: todo, target: scheduled, byPriority: false })).toBe(false);
    expect(canDropTodoOnTarget({ dragged: scheduled, target: todo, byPriority: false })).toBe(false);
    expect(canDropTodoOnTarget({ dragged: todo, target: done, byPriority: false })).toBe(false);
  });

  it("拖回自身紧邻上方或下方视为无位移 no-op", () => {
    const visible = [
      makeTodo("a", { sortOrder: 1024 }),
      makeTodo("b", { sortOrder: 2048 }),
      makeTodo("c", { sortOrder: 3072 }),
    ];
    // b 拖到 a 下方 = 原位；b 拖到 c 上方 = 原位；b 拖到自身 = 原位
    expect(
      resolveTodoReorder({ visibleTodos: visible, draggedId: "b", targetId: "a", position: "after", byPriority: false }),
    ).toBeNull();
    expect(
      resolveTodoReorder({ visibleTodos: visible, draggedId: "b", targetId: "c", position: "before", byPriority: false }),
    ).toBeNull();
    expect(
      resolveTodoReorder({ visibleTodos: visible, draggedId: "b", targetId: "b", position: "before", byPriority: false }),
    ).toBeNull();
  });

  it("关闭优先级排序时正确解析顶部、底部、两卡之间与历史密排乐观值", () => {
    const visible = [
      makeTodo("a", { sortOrder: 1024 }),
      makeTodo("b", { sortOrder: 2048 }),
      makeTodo("c", { sortOrder: 3072 }),
    ];

    // c 拖到 a 上方 → 移至顶部
    const toTop = resolveTodoReorder({
      visibleTodos: visible,
      draggedId: "c",
      targetId: "a",
      position: "before",
      byPriority: false,
    });
    expect(toTop).not.toBeNull();
    expect(toTop!.beforeId).toBeNull();
    expect(toTop!.afterId).toBe("a");
    expect(toTop!.optimisticSortOrder).toBeLessThan(1024);

    // a 拖到 c 下方 → 移至底部
    const toBottom = resolveTodoReorder({
      visibleTodos: visible,
      draggedId: "a",
      targetId: "c",
      position: "after",
      byPriority: false,
    });
    expect(toBottom).not.toBeNull();
    expect(toBottom!.beforeId).toBe("c");
    expect(toBottom!.afterId).toBeNull();
    expect(toBottom!.optimisticSortOrder).toBeGreaterThan(3072);

    // c 拖到 a 和 b 之间（b 上方）
    const mid = resolveTodoReorder({
      visibleTodos: visible,
      draggedId: "c",
      targetId: "b",
      position: "before",
      byPriority: false,
    });
    expect(mid).toEqual({
      beforeId: "a",
      afterId: "b",
      optimisticSortOrder: 1536,
    });

    // 历史密排 0, 1, 2：把 2 插到 0 和 1 之间，乐观值仍严格落在 (0, 1)
    const dense = [
      makeTodo("d0", { sortOrder: 0 }),
      makeTodo("d1", { sortOrder: 1 }),
      makeTodo("d2", { sortOrder: 2 }),
    ];
    const denseMid = resolveTodoReorder({
      visibleTodos: dense,
      draggedId: "d2",
      targetId: "d1",
      position: "before",
      byPriority: false,
    });
    expect(denseMid).not.toBeNull();
    expect(denseMid!.beforeId).toBe("d0");
    expect(denseMid!.afterId).toBe("d1");
    expect(denseMid!.optimisticSortOrder).toBeGreaterThan(0);
    expect(denseMid!.optimisticSortOrder).toBeLessThan(1);
  });

  it("开启优先级排序时，同优先级组顶/底不跨组借用异优先级邻居（避免 sortOrder 倒置）", () => {
    // 高优 H2(500) 排在 中优 M1(200) 前面；若把 M2(600) 拖到 M1 上方，
    // 前驱不能取 H2(500)，否则 before(500) > after(200) 倒置！应置 beforeId=null
    const visible = sortUnscheduledTodos(
      [
        makeTodo("h1", { priority: "high", sortOrder: 100 }),
        makeTodo("h2", { priority: "high", sortOrder: 500 }),
        makeTodo("m1", { priority: "medium", sortOrder: 200 }),
        makeTodo("m2", { priority: "medium", sortOrder: 600 }),
        makeTodo("l1", { priority: "low", sortOrder: 50 }),
      ],
      true,
    );

    const m2ToMedTop = resolveTodoReorder({
      visibleTodos: visible,
      draggedId: "m2",
      targetId: "m1",
      position: "before",
      byPriority: true,
    });
    expect(m2ToMedTop).not.toBeNull();
    expect(m2ToMedTop!.beforeId).toBeNull();
    expect(m2ToMedTop!.afterId).toBe("m1");
    expect(m2ToMedTop!.optimisticSortOrder).toBeLessThan(200);

    // 把 m1 拖到 m2 下方：后继不能取 l1(50)，应置 afterId=null
    const m1ToMedBottom = resolveTodoReorder({
      visibleTodos: visible,
      draggedId: "m1",
      targetId: "m2",
      position: "after",
      byPriority: true,
    });
    expect(m1ToMedBottom).not.toBeNull();
    expect(m1ToMedBottom!.beforeId).toBe("m2");
    expect(m1ToMedBottom!.afterId).toBeNull();
    expect(m1ToMedBottom!.optimisticSortOrder).toBeGreaterThan(600);
  });

  it("快筛子集下仅基于当前可见邻居解析 before/after", () => {
    const visibleShort = [
      makeTodo("s1", { minutes: 15, sortOrder: 100 }),
      makeTodo("s2", { minutes: 30, sortOrder: 500 }),
      makeTodo("s3", { minutes: 20, sortOrder: 900 }),
    ];
    const res = resolveTodoReorder({
      visibleTodos: visibleShort,
      draggedId: "s3",
      targetId: "s1",
      position: "after",
      byPriority: false,
    });
    expect(res).toEqual({
      beforeId: "s1",
      afterId: "s2",
      optimisticSortOrder: 300,
    });
  });
});

describe("todoSort: 排序开关本机持久化与按钮文案", () => {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (i) => [...store.keys()][i] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  beforeEach(() => {
    store.clear();
  });

  it("默认按优先级排序（true），主窗与小部件键独立读写", () => {
    expect(MAIN_SORT_PREF_KEY).not.toBe(WIDGET_SORT_PREF_KEY);
    expect(readSortByPriority(MAIN_SORT_PREF_KEY, mockStorage)).toBe(true);
    expect(readSortByPriority(WIDGET_SORT_PREF_KEY, mockStorage)).toBe(true);

    writeSortByPriority(MAIN_SORT_PREF_KEY, false, mockStorage);
    expect(readSortByPriority(MAIN_SORT_PREF_KEY, mockStorage)).toBe(false);
    expect(readSortByPriority(WIDGET_SORT_PREF_KEY, mockStorage)).toBe(true);

    writeSortByPriority(WIDGET_SORT_PREF_KEY, false, mockStorage);
    expect(readSortByPriority(WIDGET_SORT_PREF_KEY, mockStorage)).toBe(false);
  });

  it("排序按钮提示文案清晰反映按手动排序 / 按优先级排序", () => {
    expect(sortButtonTitle(true)).toContain("按优先级排序");
    expect(sortButtonTitle(true)).toContain("手动排序");
    expect(sortButtonTitle(false)).toBe("按手动排序");
    expect(sortButtonTitle(true, true)).toBe("已完成列表固定按完成时间倒序");
    expect(sortButtonAriaLabel(true)).toContain("按优先级排序");
    expect(sortButtonAriaLabel(false)).toContain("按手动排序");
  });
});
