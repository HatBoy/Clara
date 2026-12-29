/**
 * 任务数据外部 store（2026-11-17 架构批 6；2026-12-21 R3 深化）：
 * tasks/projects/loadedFromDay 的两窗单源 + 全部任务/项目写命令编排。
 *
 * 使用 useSyncExternalStore 订阅（React 19）；每个 WebView 窗口一个模块实例
 * （主窗/widget 是独立 JS 上下文），跨窗一致性由写命令内嵌的 notifyPeer 广播 +
 * 各窗重拉自愈保证。底层通过 TaskStorePort 注入传输与跨窗通知（生产默认 HTTP +
 * Tauri emitTo；测试注入内存假实现）。
 */
import { useSyncExternalStore } from "react";

import {
  durationText,
  isScheduled,
  PROJECT_COLORS,
  shiftDateKey,
  type Project,
  type Task,
} from "../data/tasks";
import {
  autoScheduleTask as apiAutoScheduleTask,
  createProject as apiCreateProject,
  createTask as apiCreateTask,
  dayStartOf,
  deleteProject as apiDeleteProject,
  deleteTask as apiDeleteTask,
  epochDayOf,
  fetchProjects as apiFetchProjects,
  fetchTasks as apiFetchTasks,
  priorityToNum,
  reorderTask as apiReorderTask,
  scheduleToISO,
  toFrontendProject,
  toFrontendTask,
  toTaskPatch,
  updateProject as apiUpdateProject,
  updateTask as apiUpdateTask,
  type ApiProject,
  type ApiTask,
  type ProjectPatchBody,
  type TaskCreateBody,
  type TaskPatchBody,
  type TaskReorderBody,
} from "./api";
import { taskDurationMins } from "./longTaskPrompt";
import { toRrule } from "./rrule";
import { notifyPeer as syncNotifyPeer, type SyncPayload } from "./sync";
import type { ParsedInput } from "./syntax";

// 启动历史回看天数（主窗窗口左边界初值）
export const INITIAL_LOOKBACK_DAYS = 30;

export type WindowSource = "main" | "widget";

/** 重复系列范围三问（拖拽/浮层/删除共用形态） */
export type SeriesOpts = { mode: "this" | "following" | "all"; date: string };

export type TaskStorePort = {
  createTask: (body: TaskCreateBody) => Promise<ApiTask>;
  updateTask: (
    taskId: string,
    body: TaskPatchBody,
    opts?: SeriesOpts,
  ) => Promise<ApiTask>;
  deleteTask: (taskId: string, opts?: SeriesOpts) => Promise<void>;
  autoScheduleTask: (taskId: string) => Promise<ApiTask>;
  reorderTask: (taskId: string, body: TaskReorderBody) => Promise<ApiTask[]>;
  createProject: (name: string, color: string) => Promise<ApiProject>;
  updateProject: (
    projectId: string,
    body: ProjectPatchBody,
  ) => Promise<ApiProject>;
  deleteProject: (projectId: string) => Promise<void>;
  fetchProjects: () => Promise<ApiProject[]>;
  fetchTasks: (params?: {
    unscheduled?: boolean;
    start?: Date;
    end?: Date;
  }) => Promise<ApiTask[]>;
  notifyPeer: (from: WindowSource, payload: SyncPayload) => void;
};

const defaultPort: TaskStorePort = {
  createTask: apiCreateTask,
  updateTask: apiUpdateTask,
  deleteTask: apiDeleteTask,
  autoScheduleTask: apiAutoScheduleTask,
  reorderTask: apiReorderTask,
  createProject: apiCreateProject,
  updateProject: apiUpdateProject,
  deleteProject: apiDeleteProject,
  fetchProjects: apiFetchProjects,
  fetchTasks: apiFetchTasks,
  notifyPeer: syncNotifyPeer,
};

let port: TaskStorePort = defaultPort;

export function setTaskStorePort(next: TaskStorePort): void {
  port = next;
}

export function resetTaskStorePort(): void {
  port = defaultPort;
}

export type TaskStoreSnapshot = {
  tasks: Task[];
  projects: Project[];
  loadedFromDay: number;
};

let tasks: Task[] = [];
let projects: Project[] = [];
let loadedFromDay = epochDayOf(new Date()) - INITIAL_LOOKBACK_DAYS;
let snapshot: TaskStoreSnapshot = { tasks, projects, loadedFromDay };
const listeners = new Set<() => void>();

function commit(): void {
  snapshot = { tasks, projects, loadedFromDay };
  for (const cb of listeners) cb();
}

export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getSnapshot(): TaskStoreSnapshot {
  return snapshot;
}

export function useTaskStore(): TaskStoreSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot);
}

// —— 内部派生映射与纯变换（吸收原 taskWrites.ts）————————————————————

function buildProjectNameById(list: Project[] = projects): Map<string, string> {
  return new Map(list.flatMap((p) => (p.id ? [[p.id, p.name] as const] : [])));
}

function buildProjectIdByName(list: Project[] = projects): Map<string, string> {
  return new Map(list.flatMap((p) => (p.id ? [[p.name, p.id] as const] : [])));
}

/** 用 store 内部最新项目映射把后端任务转为前端形状（消除双窗重复维护映射表）。 */
export function mapApiTask(api: ApiTask): Task {
  return toFrontendTask(api, buildProjectNameById());
}

function carveSeriesRow(t: Task, opts?: SeriesOpts): Task {
  if (!opts) return t;
  if (opts.mode === "this") {
    return { ...t, cancelledDates: [...(t.cancelledDates ?? []), opts.date] };
  }
  if (opts.mode === "following") {
    return t.recurrence
      ? {
          ...t,
          recurrence: { ...t.recurrence, until: shiftDateKey(opts.date, -1) },
        }
      : t;
  }
  return t;
}

function mergeTaskPatch(t: Task, patch: Partial<Task>): Task {
  if ("recurrence" in patch && patch.recurrence === undefined) {
    return { ...t, ...patch, cancelledDates: undefined };
  }
  return { ...t, ...patch };
}

function applyScheduleTime(
  t: Task,
  start: number,
  end: number | undefined,
  dateOffset?: number,
): Task {
  const minutes = end !== undefined ? Math.round((end - start) * 60) : undefined;
  return {
    ...t,
    ...(dateOffset !== undefined ? { dateOffset } : {}),
    start,
    end,
    ...(minutes !== undefined
      ? { minutes, duration: durationText(minutes) }
      : {}),
  };
}

function dropOrCarveTask(
  list: Task[],
  taskId: string,
  opts?: SeriesOpts,
): Task[] {
  const keepRow = opts?.mode === "this" || opts?.mode === "following";
  return keepRow
    ? list.map((t) => (t.id === taskId ? carveSeriesRow(t, opts) : t))
    : list.filter((t) => t.id !== taskId);
}

function buildTaskCreateBody(
  draft: ParsedInput,
  projectId?: string,
): TaskCreateBody {
  return {
    title: draft.title,
    ...(draft.minutes !== undefined ? { duration_mins: draft.minutes } : {}),
    ...(draft.dateOffset !== undefined && draft.startHour !== undefined
      ? {
          start_time: scheduleToISO(draft.dateOffset, draft.startHour),
          ...(draft.endHour !== undefined
            ? { end_time: scheduleToISO(draft.dateOffset, draft.endHour) }
            : {}),
        }
      : {}),
    ...(draft.allDay ? { all_day: true } : {}),
    ...(draft.recurrence
      ? { recurrence_rule: toRrule(draft.recurrence) ?? undefined }
      : {}),
    ...(draft.priority ? { priority: priorityToNum(draft.priority) } : {}),
    ...(projectId ? { project_id: projectId } : {}),
  };
}

// —— 变更原语 ——————————————————————————————————————————————————————————

/** 累积式 upsert：Map 按 id 合并（旧保位、新追加）。 */
export function upsertTasks(incoming: Task[]): void {
  if (incoming.length === 0) return;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of incoming) byId.set(t.id, t);
  tasks = [...byId.values()];
  commit();
}

/** 项目累积式 upsert（口径同 upsertTasks）：Map 按标识合并保序。 */
export function upsertProjects(incoming: Project[]): void {
  if (incoming.length === 0) return;
  const byId = new Map(projects.map((p) => [p.id ?? p.name, p]));
  for (const p of incoming) byId.set(p.id ?? p.name, p);
  projects = [...byId.values()];
  commit();
}

/** 项目全量替换（启动批 / 重拉批纠偏）。 */
export function setProjects(list: Project[]): void {
  projects = list;
  commit();
}

/** 项目列表函数式更新。 */
export function updateProjects(fn: (prev: Project[]) => Project[]): void {
  projects = fn(projects);
  commit();
}

/** 按 id 移除。 */
export function removeTasks(ids: string[]): void {
  const dead = new Set(ids);
  tasks = tasks.filter((t) => !dead.has(t.id));
  commit();
}

/** 单任务乐观变换。 */
export function mapTask(id: string, fn: (t: Task) => Task): void {
  tasks = tasks.map((t) => (t.id === id ? fn(t) : t));
  commit();
}

/** 列表级乐观变换。 */
export function mapTasks(fn: (list: Task[]) => Task[]): void {
  tasks = fn(tasks);
  commit();
}

/** 历史窗口向左扩展（App handleVisibleRangeChange 消费）。 */
export function extendWindow(fromDay: number, batch: Task[]): void {
  upsertTasks(batch);
  if (fromDay < loadedFromDay) {
    loadedFromDay = fromDay;
    commit();
  }
}

// —— peer 分派（数据半边）—————————————————————————————————————————————

export function applyPeer(payload: SyncPayload): void {
  if (payload.kind === "upsert") {
    if (payload.tasks) upsertTasks(payload.tasks);
    if (payload.projects) upsertProjects(payload.projects);
  } else if (payload.kind === "delete") {
    removeTasks(payload.taskIds);
  }
}

// —— 重拉（in-flight 序号守卫：迟到结果丢弃）———————————————————————————

let reloadSeq = 0;

/** 主窗整窗重拉纠偏。 */
export function reloadPruned(): void {
  const seq = ++reloadSeq;
  const fromDay = loadedFromDay;
  port
    .fetchProjects()
    .then((apiProjects) => {
      if (seq !== reloadSeq) return;
      const nameById = new Map(apiProjects.map((p) => [p.id, p.name]));
      setProjects(apiProjects.map(toFrontendProject));
      return Promise.all([
        port.fetchTasks({ unscheduled: true }),
        port.fetchTasks({ start: dayStartOf(fromDay) }),
      ]).then((batches) => {
        if (seq !== reloadSeq) return;
        const fresh = batches.flat().map((t) => toFrontendTask(t, nameById));
        const freshIds = new Set(fresh.map((t) => t.id));
        const minOffset = fromDay - epochDayOf(new Date());
        tasks = [
          ...tasks.filter((t) =>
            freshIds.has(t.id)
              ? false
              : isScheduled(t) && t.dateOffset < minOffset,
          ),
          ...fresh,
        ];
        commit();
      });
    })
    .catch(() => {});
}

/** widget 今日窗重拉（恒今天无翻页）。 */
export function reloadToday(): void {
  const seq = ++reloadSeq;
  const n = new Date();
  const dayStart = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const dayEnd = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
  Promise.all([
    port.fetchProjects(),
    port.fetchTasks({ unscheduled: true }),
    port.fetchTasks({ start: dayStart, end: dayEnd }),
  ])
    .then(([apiProjects, apiUnscheduled, apiToday]) => {
      if (seq !== reloadSeq) return;
      setProjects(apiProjects.map(toFrontendProject));
      const nameById = new Map(apiProjects.map((p) => [p.id, p.name]));
      upsertTasks(
        [...apiUnscheduled, ...apiToday].map((t) =>
          toFrontendTask(t, nameById),
        ),
      );
    })
    .catch((e) => console.error("小部件加载数据失败", e));
}

function reloadFor(source: WindowSource): void {
  if (source === "main") reloadPruned();
  else reloadToday();
}

function recoverFromWriteError(
  source: WindowSource,
  label: string,
  err: unknown,
  onError?: (label: string, err: unknown) => void,
): void {
  if (onError) onError(label, err);
  else console.error(label, err);
  reloadFor(source);
  port.notifyPeer(source, { kind: "reload" });
}

// —— 统一写命令（双窗与报告页单源）—————————————————————————————————————

export type WriteHooks = {
  source: WindowSource;
  onSuccess?: () => void;
  onError?: (label: string, err: unknown) => void;
};

/** 新建项目（非乐观：需 await 后端 UUID 后入列并广播）。 */
export async function addProject(
  name: string,
  opts: { source: WindowSource },
): Promise<Project> {
  const existing = projects.find((p) => p.name === name);
  if (existing) return existing;
  const color =
    PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)];
  const created = await port.createProject(name, color);
  const frontend = toFrontendProject(created);
  updateProjects((prev) =>
    prev.some((p) => p.name === name) ? prev : [...prev, frontend],
  );
  port.notifyPeer(opts.source, { kind: "upsert", projects: [frontend] });
  return frontend;
}

/** 快捷录入创建任务（完整保留 allDay/priority/recurrence/minutes/project）。 */
export async function createTaskFromInput(
  draft: ParsedInput,
  opts: { source: WindowSource; onLongTaskCheck?: (task: Task) => void },
): Promise<Task> {
  let projectId: string | undefined;
  let nameById = buildProjectNameById();
  if (draft.newProject) {
    const created = await addProject(draft.newProject, { source: opts.source });
    projectId = created.id;
    if (created.id) {
      nameById = new Map(nameById);
      nameById.set(created.id, created.name);
    }
  } else if (draft.project) {
    projectId = buildProjectIdByName().get(draft.project);
    if (!projectId) {
      console.warn("项目无后端 id，跳过归属持久化", draft.project);
    }
  }
  const body = buildTaskCreateBody(draft, projectId);
  const created = await port.createTask(body);
  const frontend = toFrontendTask(created, nameById);
  upsertTasks([frontend]);
  port.notifyPeer(opts.source, { kind: "upsert", tasks: [frontend] });
  opts.onLongTaskCheck?.(frontend);
  return frontend;
}

/** 直接按请求体创建任务（报告建议转待办 / 搜索快建共用）。 */
export async function createSimpleTask(
  body: TaskCreateBody,
  opts: { source: WindowSource },
): Promise<Task> {
  const created = await port.createTask(body);
  const frontend = mapApiTask(created);
  upsertTasks([frontend]);
  port.notifyPeer(opts.source, { kind: "upsert", tasks: [frontend] });
  return frontend;
}

/** 统一排期调整：this/following 分支仅在后端写库成功后广播 reload，避免对端读旧数据。 */
export async function scheduleTask(
  taskId: string,
  dateOffset: number,
  start: number,
  end: number | undefined,
  opts: {
    source: WindowSource;
    series?: Exclude<SeriesOpts, { mode: "all" }>;
    onSuccess?: (saved: Task, prevDurationMins: number | null) => void;
    onError?: (label: string, err: unknown) => void;
  },
): Promise<void> {
  const src = tasks.find((t) => t.id === taskId);
  const prevDurationMins = src ? taskDurationMins(src) : null;
  const body: TaskPatchBody = {
    start_time: scheduleToISO(dateOffset, start),
    ...(end !== undefined ? { end_time: scheduleToISO(dateOffset, end) } : {}),
  };

  if (opts.series) {
    mapTask(taskId, (t) => carveSeriesRow(t, opts.series));
    try {
      const created = await port.updateTask(taskId, body, opts.series);
      const frontend = mapApiTask(created);
      upsertTasks([frontend]);
      port.notifyPeer(opts.source, { kind: "reload" });
      opts.onSuccess?.(frontend, prevDurationMins);
    } catch (e) {
      recoverFromWriteError(
        opts.source,
        "重复日程排期写回失败",
        e,
        opts.onError,
      );
    }
    return;
  }

  const apply = (t: Task): Task => applyScheduleTime(t, start, end, dateOffset);
  mapTask(taskId, apply);
  if (src) {
    port.notifyPeer(opts.source, { kind: "upsert", tasks: [apply(src)] });
  }
  try {
    const saved = await port.updateTask(taskId, body);
    opts.onSuccess?.(mapApiTask(saved), prevDurationMins);
  } catch (e) {
    recoverFromWriteError(opts.source, "排期写回后端失败", e, opts.onError);
  }
}

/** 统一字段编辑：使用 store 内部 projectIdByName 映射，杜绝漏传清空项目归属；
 * 若按名称指定的项目缺少后端 id 则警告并跳过 project_id，避免误写 null 清空归属。
 * this/following 分支仅在后端写库成功后广播 reload。 */
export async function updateTaskFields(
  taskId: string,
  patch: Partial<Task>,
  opts: {
    source: WindowSource;
    series?: SeriesOpts;
    onSuccess?: (
      saved: Task,
      prevDurationMins: number | null,
      doneOnly: boolean,
    ) => void;
    onError?: (label: string, err: unknown) => void;
  },
): Promise<void> {
  const isSplit =
    opts.series?.mode === "this" || opts.series?.mode === "following";
  const src = tasks.find((t) => t.id === taskId);
  const prevDurationMins = src ? taskDurationMins(src) : null;
  const doneOnly = Object.keys(patch).length === 1 && "done" in patch;
  const idByName = buildProjectIdByName();
  const patchBody = toTaskPatch(patch, idByName);
  if ("project" in patch && patch.project && !idByName.has(patch.project)) {
    console.warn("项目无后端 id，跳过归属持久化", patch.project);
    delete patchBody.project_id;
  }

  mapTask(taskId, (t) =>
    isSplit ? carveSeriesRow(t, opts.series) : mergeTaskPatch(t, patch),
  );

  if (isSplit) {
    try {
      const created = await port.updateTask(taskId, patchBody, opts.series);
      const frontend = mapApiTask(created);
      upsertTasks([frontend]);
      port.notifyPeer(opts.source, { kind: "reload" });
      opts.onSuccess?.(frontend, prevDurationMins, doneOnly);
    } catch (e) {
      recoverFromWriteError(
        opts.source,
        "任务编辑写回后端失败",
        e,
        opts.onError,
      );
    }
    return;
  }

  if (src) {
    port.notifyPeer(opts.source, {
      kind: "upsert",
      tasks: [mergeTaskPatch(src, patch)],
    });
  }
  try {
    const saved = await port.updateTask(taskId, patchBody);
    const frontend = mapApiTask(saved);
    if (!src && (!frontend.done || isScheduled(frontend))) {
      upsertTasks([frontend]);
      port.notifyPeer(opts.source, { kind: "upsert", tasks: [frontend] });
    }
    opts.onSuccess?.(frontend, prevDurationMins, doneOnly);
  } catch (e) {
    recoverFromWriteError(opts.source, "任务编辑写回后端失败", e, opts.onError);
  }
}

/** 统一删除任务：this/following 挖空截断并在写库成功后广播 reload。 */
export async function deleteTaskById(
  taskId: string,
  opts: {
    source: WindowSource;
    series?: SeriesOpts;
    onSuccess?: () => void;
    onError?: (label: string, err: unknown) => void;
  },
): Promise<void> {
  const keepRow =
    opts.series?.mode === "this" || opts.series?.mode === "following";
  mapTasks((list) => dropOrCarveTask(list, taskId, opts.series));
  if (!keepRow) {
    port.notifyPeer(opts.source, { kind: "delete", taskIds: [taskId] });
  }
  try {
    await port.deleteTask(taskId, opts.series);
    if (keepRow) {
      port.notifyPeer(opts.source, { kind: "reload" });
    }
    opts.onSuccess?.();
  } catch (e) {
    recoverFromWriteError(opts.source, "任务删除写回后端失败", e, opts.onError);
  }
}

/** 一键智能排期（错误向上抛由调用方展示后端 422/409 文案）。 */
export async function autoScheduleTaskById(
  taskId: string,
  opts: { source: WindowSource; onSuccess?: () => void },
): Promise<Task> {
  const updated = await port.autoScheduleTask(taskId);
  const frontend = mapApiTask(updated);
  upsertTasks([frontend]);
  port.notifyPeer(opts.source, { kind: "upsert", tasks: [frontend] });
  opts.onSuccess?.();
  return frontend;
}

/** 待办手动重排：先乐观更新并通知对端，再调后端落库并合并全部变更行（含局部重排多行）；
 * 失败走既有错误自愈流程回滚本窗并向对端发 reload。 */
export async function reorderTodo(
  taskId: string,
  params: {
    beforeId: string | null;
    afterId: string | null;
    optimisticSortOrder: number;
  },
  opts: {
    source: WindowSource;
    onSuccess?: (updated: Task[]) => void;
    onError?: (label: string, err: unknown) => void;
  },
): Promise<void> {
  const src = tasks.find((t) => t.id === taskId);
  mapTask(taskId, (t) => ({ ...t, sortOrder: params.optimisticSortOrder }));
  if (src) {
    port.notifyPeer(opts.source, {
      kind: "upsert",
      tasks: [{ ...src, sortOrder: params.optimisticSortOrder }],
    });
  }
  try {
    const saved = await port.reorderTask(taskId, {
      before_id: params.beforeId,
      after_id: params.afterId,
    });
    const mapped = saved.map(mapApiTask);
    upsertTasks(mapped);
    port.notifyPeer(opts.source, { kind: "upsert", tasks: mapped });
    opts.onSuccess?.(mapped);
  } catch (e) {
    recoverFromWriteError(opts.source, "待办排序保存失败", e, opts.onError);
  }
}

/** 重命名项目（同步更新项目列表与归属任务）。 */
export async function renameProject(
  oldName: string,
  newName: string,
  opts: WriteHooks,
): Promise<void> {
  const project = projects.find((p) => p.name === oldName);
  updateProjects((prev) =>
    prev.map((p) => (p.name === oldName ? { ...p, name: newName } : p)),
  );
  mapTasks((prev) =>
    prev.map((t) => (t.project === oldName ? { ...t, project: newName } : t)),
  );
  if (project?.id) {
    try {
      await port.updateProject(project.id, { name: newName });
      port.notifyPeer(opts.source, { kind: "reload" });
      opts.onSuccess?.();
    } catch (e) {
      recoverFromWriteError(
        opts.source,
        "项目重命名写回后端失败",
        e,
        opts.onError,
      );
    }
  } else {
    port.notifyPeer(opts.source, { kind: "reload" });
  }
}

/** 删除项目（置空归属任务）。 */
export async function deleteProjectByName(
  name: string,
  opts: WriteHooks,
): Promise<void> {
  const project = projects.find((p) => p.name === name);
  updateProjects((prev) => prev.filter((p) => p.name !== name));
  mapTasks((prev) =>
    prev.map((t) => (t.project === name ? { ...t, project: undefined } : t)),
  );
  if (project?.id) {
    try {
      await port.deleteProject(project.id);
      port.notifyPeer(opts.source, { kind: "reload" });
      opts.onSuccess?.();
    } catch (e) {
      recoverFromWriteError(
        opts.source,
        "项目删除写回后端失败",
        e,
        opts.onError,
      );
    }
  } else {
    port.notifyPeer(opts.source, { kind: "reload" });
  }
}

/** 切换项目星标。 */
export async function toggleProjectStar(
  name: string,
  opts: WriteHooks,
): Promise<void> {
  const project = projects.find((p) => p.name === name);
  const nextStarred = !project?.starred;
  updateProjects((prev) =>
    prev.map((p) => (p.name === name ? { ...p, starred: nextStarred } : p)),
  );
  if (project?.id) {
    try {
      await port.updateProject(project.id, { starred: nextStarred });
      opts.onSuccess?.();
    } catch (e) {
      recoverFromWriteError(
        opts.source,
        "项目星标写回后端失败",
        e,
        opts.onError,
      );
    }
  }
}
