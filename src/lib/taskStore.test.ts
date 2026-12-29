import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, Task } from "../data/tasks";
import type { ApiProject, ApiTask } from "./api";
import type { SyncPayload } from "./sync";
import {
  addProject,
  applyPeer,
  autoScheduleTaskById,
  createSimpleTask,
  createTaskFromInput,
  deleteProjectByName,
  deleteTaskById,
  extendWindow,
  getSnapshot,
  mapTask,
  removeTasks,
  renameProject,
  reorderTodo,
  resetTaskStorePort,
  scheduleTask,
  setProjects,
  setTaskStorePort,
  subscribe,
  toggleProjectStar,
  updateTaskFields,
  upsertProjects,
  upsertTasks,
  type TaskStorePort,
} from "./taskStore";

function makeTask(id: string, title: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title,
    priority: "medium",
    ...overrides,
  };
}

function makeApiTask(overrides: Partial<ApiTask> = {}): ApiTask {
  return {
    id: "api-1",
    title: "测试任务",
    priority: "medium",
    duration_mins: 60,
    notes: null,
    start_time: null,
    end_time: null,
    recurrence_rule: null,
    all_day: false,
    subtasks: [],
    parent_id: null,
    cancelled_dates: [],
    done_at: null,
    project_id: null,
    source_key: null,
    reschedule_count: 0,
    ...overrides,
  };
}

function makeApiProject(overrides: Partial<ApiProject> = {}): ApiProject {
  return {
    id: "p-1",
    name: "研发",
    color: "#3b82f6",
    starred: false,
    ...overrides,
  };
}

function createMemoryPort() {
  const peerEvents: Array<{ from: "main" | "widget"; payload: SyncPayload }> = [];
  const port: TaskStorePort = {
    createTask: vi.fn(async (body) =>
      makeApiTask({
        id: "created-1",
        title: body.title,
        duration_mins: body.duration_mins ?? null,
        all_day: body.all_day ?? false,
        priority:
          body.priority === 1 ? "high" : body.priority === 3 ? "low" : "medium",
        project_id: body.project_id ?? null,
        start_time: body.start_time ?? null,
        end_time: body.end_time ?? null,
        recurrence_rule: body.recurrence_rule ?? null,
      }),
    ),
    updateTask: vi.fn(async (id, body) =>
      makeApiTask({
        id,
        title: body.title ?? "测试任务",
        project_id: body.project_id ?? null,
        start_time: body.start_time ?? null,
        end_time: body.end_time ?? null,
        done_at: body.done ? "2026-12-21T10:00:00" : null,
      }),
    ),
    deleteTask: vi.fn(async () => undefined),
    autoScheduleTask: vi.fn(async (id) =>
      makeApiTask({
        id,
        title: "已排期",
        start_time: "2026-12-21T10:00:00",
        end_time: "2026-12-21T11:00:00",
        duration_mins: 60,
      }),
    ),
    reorderTask: vi.fn(async (id) => [
      makeApiTask({ id, title: "重排任务", sort_order: 1536 }),
    ]),
    createProject: vi.fn(async (name, color) =>
      makeApiProject({ id: "p-new", name, color }),
    ),
    updateProject: vi.fn(async (id, body) =>
      makeApiProject({
        id,
        name: body.name ?? "研发",
        starred: body.starred ?? false,
      }),
    ),
    deleteProject: vi.fn(async () => undefined),
    fetchProjects: vi.fn(async () => []),
    fetchTasks: vi.fn(async () => []),
    notifyPeer: vi.fn((from, payload) => {
      peerEvents.push({ from, payload });
    }),
  };
  return { port, peerEvents };
}

describe("taskStore", () => {
  beforeEach(() => {
    // 经公开原语重置可见状态，避免依赖任何私有变量
    const existingIds = getSnapshot().tasks.map((t) => t.id);
    if (existingIds.length > 0) removeTasks(existingIds);
    setProjects([]);
  });

  afterEach(() => {
    resetTaskStorePort();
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

  it("updateTaskFields resolves project name to project_id from store (regression: widget project wipe)", async () => {
    const { port, peerEvents } = createMemoryPort();
    setTaskStorePort(port);
    setProjects([
      { id: "p-1", name: "研发", color: "#3b82f6" },
      { id: "p-2", name: "产品", color: "#22c55e" },
    ]);
    upsertTasks([makeTask("t-1", "写文档", { project: "研发" })]);

    await updateTaskFields("t-1", { project: "产品" }, { source: "widget" });

    expect(port.updateTask).toHaveBeenCalledWith("t-1", { project_id: "p-2" });
    expect(getSnapshot().tasks[0].project).toBe("产品");
    expect(peerEvents).toEqual([
      {
        from: "widget",
        payload: {
          kind: "upsert",
          tasks: [makeTask("t-1", "写文档", { project: "产品" })],
        },
      },
    ]);
  });

  it("updateTaskFields clears cancelledDates when recurrence is explicitly cleared", async () => {
    const { port } = createMemoryPort();
    setTaskStorePort(port);
    upsertTasks([
      makeTask("t-series", "晨会", {
        dateOffset: 0,
        start: 9,
        end: 10,
        recurrence: { freq: "daily" },
        cancelledDates: ["2026-12-20"],
      }),
    ]);

    await updateTaskFields(
      "t-series",
      { recurrence: undefined },
      { source: "main" },
    );

    const updated = getSnapshot().tasks[0];
    expect(updated.recurrence).toBeUndefined();
    expect(updated.cancelledDates).toBeUndefined();
  });

  it("createTaskFromInput preserves allDay and priority for widget and main (regression: widget quick-add drop)", async () => {
    const { port, peerEvents } = createMemoryPort();
    setTaskStorePort(port);
    setProjects([{ id: "p-1", name: "研发", color: "#3b82f6" }]);

    const created = await createTaskFromInput(
      {
        title: "年度规划",
        allDay: true,
        priority: "high",
        project: "研发",
        dateOffset: 0,
        startHour: 0,
        tokens: [],
      },
      { source: "widget" },
    );

    expect(port.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "年度规划",
        all_day: true,
        priority: 1,
        project_id: "p-1",
      }),
    );
    expect(created.allDay).toBe(true);
    expect(created.priority).toBe("high");
    expect(created.project).toBe("研发");
    expect(peerEvents).toHaveLength(1);
    expect(peerEvents[0]).toEqual({
      from: "widget",
      payload: { kind: "upsert", tasks: [created] },
    });
  });

  it("createTaskFromInput creates newProject first and links project_id", async () => {
    const { port, peerEvents } = createMemoryPort();
    setTaskStorePort(port);

    const created = await createTaskFromInput(
      { title: "初始化", newProject: "新项目", tokens: [] },
      { source: "main" },
    );

    expect(port.createProject).toHaveBeenCalledWith("新项目", expect.any(String));
    expect(port.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ title: "初始化", project_id: "p-new" }),
    );
    expect(created.project).toBe("新项目");
    expect(getSnapshot().projects.map((p) => p.name)).toEqual(["新项目"]);
    expect(peerEvents.map((e) => e.payload.kind)).toEqual(["upsert", "upsert"]);
  });

  it("createSimpleTask upserts and broadcasts task for ReportsPanel reuse", async () => {
    const { port, peerEvents } = createMemoryPort();
    setTaskStorePort(port);
    setProjects([{ id: "p-1", name: "研发", color: "#3b82f6" }]);

    const created = await createSimpleTask(
      { title: "复盘建议", project_id: "p-1" },
      { source: "main" },
    );

    expect(created.project).toBe("研发");
    expect(getSnapshot().tasks).toEqual([created]);
    expect(peerEvents).toEqual([
      { from: "main", payload: { kind: "upsert", tasks: [created] } },
    ]);
  });

  it("scheduleTask with series mode broadcasts reload only AFTER backend resolves (regression: stale peer read)", async () => {
    const { port, peerEvents } = createMemoryPort();
    let resolveUpdate!: (v: ApiTask) => void;
    port.updateTask = vi.fn(
      () =>
        new Promise<ApiTask>((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    setTaskStorePort(port);
    upsertTasks([
      makeTask("t-series", "站会", {
        dateOffset: 0,
        start: 9,
        end: 10,
        minutes: 60,
        duration: "约 1 小时",
        recurrence: { freq: "daily" },
      }),
    ]);

    const pending = scheduleTask("t-series", 0, 10, 11, {
      source: "main",
      series: { mode: "this", date: "2026-12-21" },
    });

    // 后端未返回前：本地乐观挖空已生效，但绝不广播 reload
    expect(getSnapshot().tasks[0].cancelledDates).toEqual(["2026-12-21"]);
    expect(peerEvents).toEqual([]);

    resolveUpdate(
      makeApiTask({
        id: "t-exc",
        title: "站会",
        start_time: "2026-12-21T10:00:00",
        end_time: "2026-12-21T11:00:00",
        duration_mins: 60,
      }),
    );
    await pending;

    expect(getSnapshot().tasks.map((t) => t.id)).toContain("t-exc");
    expect(peerEvents).toEqual([{ from: "main", payload: { kind: "reload" } }]);
  });

  it("updateTaskFields with series mode broadcasts reload only AFTER backend resolves", async () => {
    const { port, peerEvents } = createMemoryPort();
    let resolveUpdate!: (v: ApiTask) => void;
    port.updateTask = vi.fn(
      () =>
        new Promise<ApiTask>((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    setTaskStorePort(port);
    upsertTasks([
      makeTask("t-series", "周会", {
        dateOffset: 0,
        start: 14,
        end: 15,
        recurrence: { freq: "weekly", weekdays: [1] },
      }),
    ]);

    const pending = updateTaskFields(
      "t-series",
      { title: "周会-改" },
      { source: "main", series: { mode: "following", date: "2026-12-21" } },
    );

    expect(getSnapshot().tasks[0].recurrence?.until).toBe("2026-12-20");
    expect(peerEvents).toEqual([]);

    resolveUpdate(makeApiTask({ id: "t-new-series", title: "周会-改" }));
    await pending;

    expect(getSnapshot().tasks.map((t) => t.id)).toContain("t-new-series");
    expect(peerEvents).toEqual([{ from: "main", payload: { kind: "reload" } }]);
  });

  it("deleteTaskById carves series row and notifies reload only after backend success; non-series drops immediately", async () => {
    const { port, peerEvents } = createMemoryPort();
    let resolveDel!: () => void;
    port.deleteTask = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDel = resolve;
        }),
    );
    setTaskStorePort(port);
    upsertTasks([
      makeTask("t-series", "日会", {
        dateOffset: 0,
        start: 9,
        end: 10,
        recurrence: { freq: "daily" },
      }),
    ]);

    const pending = deleteTaskById("t-series", {
      source: "main",
      series: { mode: "this", date: "2026-12-21" },
    });
    expect(getSnapshot().tasks).toHaveLength(1);
    expect(getSnapshot().tasks[0].cancelledDates).toEqual(["2026-12-21"]);
    expect(peerEvents).toEqual([]);
    resolveDel();
    await pending;
    expect(peerEvents).toEqual([{ from: "main", payload: { kind: "reload" } }]);

    peerEvents.length = 0;
    port.deleteTask = vi.fn(async () => undefined);
    await deleteTaskById("t-series", { source: "widget" });
    expect(getSnapshot().tasks).toEqual([]);
    expect(peerEvents).toEqual([
      { from: "widget", payload: { kind: "delete", taskIds: ["t-series"] } },
    ]);
  });

  it("recovers consistently via reload and peer broadcast when backend write fails", async () => {
    const { port, peerEvents } = createMemoryPort();
    port.updateTask = vi.fn(async () => {
      throw new Error("HTTP 500");
    });
    port.fetchProjects = vi.fn(async () => [makeApiProject({ id: "p-1", name: "研发" })]);
    port.fetchTasks = vi.fn(async (params) =>
      params?.unscheduled ? [makeApiTask({ id: "t-1", title: "后端真值" })] : [],
    );
    setTaskStorePort(port);
    upsertTasks([makeTask("t-1", "旧标题")]);
    const onError = vi.fn();

    await updateTaskFields(
      "t-1",
      { title: "坏标题" },
      { source: "main", onError },
    );

    // 异步自愈微任务完成
    await vi.waitFor(() => {
      expect(getSnapshot().tasks[0]?.title).toBe("后端真值");
    });
    expect(onError).toHaveBeenCalledWith("任务编辑写回后端失败", expect.any(Error));
    expect(peerEvents).toContainEqual({
      from: "main",
      payload: { kind: "reload" },
    });
  });

  it("updateTaskFields omits project_id instead of clearing when named project lacks backend id", async () => {
    const { port } = createMemoryPort();
    setTaskStorePort(port);
    setProjects([{ name: "未落库项目", color: "#3b82f6" }]);
    upsertTasks([makeTask("t-1", "任务")]);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await updateTaskFields("t-1", { project: "未落库项目" }, { source: "main" });

    expect(port.updateTask).toHaveBeenCalledWith("t-1", {});
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("supports project add/rename/delete/star and autoScheduleTaskById", async () => {
    const { port, peerEvents } = createMemoryPort();
    setTaskStorePort(port);

    const p = await addProject("研发", { source: "main" });
    expect(p.id).toBe("p-new");
    upsertTasks([makeTask("t-1", "任务", { project: "研发" })]);

    await renameProject("研发", "核心研发", { source: "main" });
    expect(getSnapshot().projects[0].name).toBe("核心研发");
    expect(getSnapshot().tasks[0].project).toBe("核心研发");

    await toggleProjectStar("核心研发", { source: "main" });
    expect(getSnapshot().projects[0].starred).toBe(true);

    await deleteProjectByName("核心研发", { source: "main" });
    expect(getSnapshot().projects).toEqual([]);
    expect(getSnapshot().tasks[0].project).toBeUndefined();

    const scheduled = await autoScheduleTaskById("t-1", { source: "widget" });
    expect(scheduled.start).toBe(10);
    expect(peerEvents.some((e) => e.from === "widget" && e.payload.kind === "upsert")).toBe(
      true,
    );
  });

  it("updateTaskFields uncompletes an off-store completed todo, inserts it into store, and notifies peer", async () => {
    const { port, peerEvents } = createMemoryPort();
    port.updateTask = vi.fn(async (id) =>
      makeApiTask({
        id,
        title: "已恢复的待办",
        project_id: "p-1",
        done_at: null,
      }),
    );
    setTaskStorePort(port);
    setProjects([{ id: "p-1", name: "研发", color: "#3b82f6" }]);
    upsertTasks([makeTask("t-active", "现有待办")]);

    await updateTaskFields("t-done-1", { done: false }, { source: "main" });

    expect(port.updateTask).toHaveBeenCalledWith("t-done-1", { done: false });
    const snap = getSnapshot();
    expect(snap.tasks.map((t) => t.id)).toEqual(["t-active", "t-done-1"]);
    const restored = snap.tasks.find((t) => t.id === "t-done-1");
    expect(restored?.title).toBe("已恢复的待办");
    expect(restored?.project).toBe("研发");
    expect(restored?.done).toBeUndefined();
    expect(peerEvents).toEqual([
      {
        from: "main",
        payload: {
          kind: "upsert",
          tasks: [restored!],
        },
      },
    ]);
  });

  it("deleteTaskById on an off-store completed todo preserves existing tasks and notifies peer", async () => {
    const { port, peerEvents } = createMemoryPort();
    setTaskStorePort(port);
    upsertTasks([makeTask("t-active", "现有待办")]);

    await deleteTaskById("t-done-off", { source: "main" });

    expect(port.deleteTask).toHaveBeenCalledWith("t-done-off", undefined);
    expect(getSnapshot().tasks.map((t) => t.id)).toEqual(["t-active"]);
    expect(peerEvents).toEqual([
      { from: "main", payload: { kind: "delete", taskIds: ["t-done-off"] } },
    ]);
  });

  it("reorderTodo optimistically updates sortOrder, merges server rebalance rows, and broadcasts upsert", async () => {
    const { port, peerEvents } = createMemoryPort();
    port.reorderTask = vi.fn(async () => [
      makeApiTask({ id: "t-a", title: "A", sort_order: 0 }),
      makeApiTask({ id: "t-c", title: "C", sort_order: 1024 }),
      makeApiTask({ id: "t-b", title: "B", sort_order: 2048 }),
    ]);
    setTaskStorePort(port);
    upsertTasks([
      makeTask("t-a", "A", { sortOrder: 0 }),
      makeTask("t-b", "B", { sortOrder: 1 }),
      makeTask("t-c", "C", { sortOrder: 2 }),
    ]);

    const promise = reorderTodo(
      "t-c",
      { beforeId: "t-a", afterId: "t-b", optimisticSortOrder: 0.5 },
      { source: "widget" },
    );

    // 同步乐观更新已落地
    expect(getSnapshot().tasks.find((t) => t.id === "t-c")?.sortOrder).toBe(0.5);

    await promise;

    expect(port.reorderTask).toHaveBeenCalledWith("t-c", {
      before_id: "t-a",
      after_id: "t-b",
    });
    const byId = new Map(getSnapshot().tasks.map((t) => [t.id, t]));
    expect(byId.get("t-a")?.sortOrder).toBe(0);
    expect(byId.get("t-c")?.sortOrder).toBe(1024);
    expect(byId.get("t-b")?.sortOrder).toBe(2048);

    // 广播包含全部重排变更行
    const lastPeer = peerEvents[peerEvents.length - 1];
    expect(lastPeer.from).toBe("widget");
    expect(lastPeer.payload.kind).toBe("upsert");
    if (lastPeer.payload.kind === "upsert") {
      expect(lastPeer.payload.tasks?.map((t) => [t.id, t.sortOrder])).toEqual([
        ["t-a", 0],
        ["t-c", 1024],
        ["t-b", 2048],
      ]);
    }
  });

  it("reorderTodo rolls back via backend refetch and broadcasts reload on error", async () => {
    const { port, peerEvents } = createMemoryPort();
    port.reorderTask = vi.fn(async () => {
      throw new Error("network down");
    });
    port.fetchTasks = vi.fn(async (params) =>
      params?.unscheduled
        ? [
            makeApiTask({ id: "t-a", title: "A", sort_order: 1024 }),
            makeApiTask({ id: "t-b", title: "B", sort_order: 2048 }),
          ]
        : [],
    );
    setTaskStorePort(port);
    upsertTasks([
      makeTask("t-a", "A", { sortOrder: 1024 }),
      makeTask("t-b", "B", { sortOrder: 2048 }),
    ]);

    const onError = vi.fn();
    await reorderTodo(
      "t-b",
      { beforeId: null, afterId: "t-a", optimisticSortOrder: 0 },
      { source: "main", onError },
    );

    // 失败后从后端回滚为真实 sortOrder，并通知对端 reload
    await vi.waitFor(() => {
      expect(getSnapshot().tasks.find((t) => t.id === "t-b")?.sortOrder).toBe(2048);
    });
    expect(onError).toHaveBeenCalled();
    expect(peerEvents.some((e) => e.from === "main" && e.payload.kind === "reload")).toBe(true);
  });
});
