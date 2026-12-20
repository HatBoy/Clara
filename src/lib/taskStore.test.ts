import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, Task } from "../data/tasks";
import {
  applyPeer,
  extendWindow,
  getSnapshot,
  mapTask,
  removeTasks,
  setProjects,
  subscribe,
  upsertProjects,
  upsertTasks,
} from "./taskStore";

function makeTask(id: string, title: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title,
    priority: "medium",
    ...overrides,
  };
}

describe("taskStore", () => {
  beforeEach(() => {
    // 经公开原语重置可见状态，避免依赖任何私有变量
    const existingIds = getSnapshot().tasks.map((t) => t.id);
    if (existingIds.length > 0) removeTasks(existingIds);
    setProjects([]);
  });

  it("upsertTasks preserves insertion order, replaces by id, and notifies subscribers", () => {
    const listener = vi.fn();
    const unsub = subscribe(listener);

    upsertTasks([makeTask("a", "第一"), makeTask("b", "第二")]);
    upsertTasks([makeTask("a", "第一-改"), makeTask("c", "第三")]);

    const snap = getSnapshot();
    expect(snap.tasks.map((t) => `${t.id}:${t.title}`)).toEqual([
      "a:第一-改",
      "b:第二",
      "c:第三",
    ]);
    expect(listener).toHaveBeenCalledTimes(2);

    // 空数组不触发通知
    upsertTasks([]);
    expect(listener).toHaveBeenCalledTimes(2);
    unsub();
  });

  it("upsertProjects merges by id and falls back to name when id is absent", () => {
    const p1: Project = { id: "p-1", name: "研发", color: "#3b82f6" };
    const p2: Project = { name: "个人", color: "#22c55e" };
    upsertProjects([p1, p2]);
    upsertProjects([{ id: "p-1", name: "研发-重命名", color: "#6366f1" }]);

    expect(getSnapshot().projects).toEqual([
      { id: "p-1", name: "研发-重命名", color: "#6366f1" },
      { name: "个人", color: "#22c55e" },
    ]);
  });

  it("mapTask updates only the matching task", () => {
    upsertTasks([makeTask("a", "A"), makeTask("b", "B")]);
    mapTask("b", (t) => ({ ...t, title: "B-新", dateOffset: 1, start: 9 }));

    expect(getSnapshot().tasks).toEqual([
      makeTask("a", "A"),
      makeTask("b", "B-新", { dateOffset: 1, start: 9 }),
    ]);
  });

  it("extendWindow upserts batch and only moves loadedFromDay leftward", () => {
    const initialFrom = getSnapshot().loadedFromDay;
    extendWindow(initialFrom - 14, [makeTask("hist-1", "历史任务")]);

    expect(getSnapshot().loadedFromDay).toBe(initialFrom - 14);
    expect(getSnapshot().tasks.map((t) => t.id)).toEqual(["hist-1"]);

    // 向右值不覆盖左边界
    extendWindow(initialFrom + 10, [makeTask("hist-2", "较近任务")]);
    expect(getSnapshot().loadedFromDay).toBe(initialFrom - 14);
    expect(getSnapshot().tasks.map((t) => t.id)).toEqual(["hist-1", "hist-2"]);
  });

  it("applyPeer handles upsert (tasks/projects) and delete payloads", () => {
    applyPeer({
      kind: "upsert",
      tasks: [makeTask("p-t1", "小部件新建", { dateOffset: 0, start: 10 })],
      projects: [{ id: "proj-1", name: "小部件项目", color: "#f97316" }],
    });
    expect(getSnapshot().tasks.map((t) => t.id)).toEqual(["p-t1"]);
    expect(getSnapshot().projects.map((p) => p.name)).toEqual(["小部件项目"]);

    applyPeer({ kind: "delete", taskIds: ["p-t1"] });
    expect(getSnapshot().tasks).toEqual([]);
  });
});
