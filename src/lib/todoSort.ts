/**
 * 待办手动序（Manual Order）排序、拖拽落点解析与排序开关本机持久化纯函数模块。
 *
 * 主窗收件箱、主窗项目视图未排期段、桌面小部件收件箱共用同一套规则：
 * - 关闭「按优先级排序」：严格按 sortOrder 升序（允许跨优先级自由拖拽）
 * - 开启「按优先级排序」：主序 高→中→低，同优先级内按 sortOrder 升序（仅限同优先级内拖拽）
 * - sortOrder 相等时以 createdAt + id 稳定兜底
 */
import { isScheduled, type Task } from "../data/tasks";

/** 优先级排序权重（高 → 低）。 */
export const PRIORITY_ORDER: Record<Task["priority"], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/** 稀疏步长（用于乐观更新计算首/尾落位临时值，与后端 SORT_ORDER_STEP 同量级）。 */
const OPTIMISTIC_STEP = 1024;

/** 主窗与桌面小部件各自独立的排序开关 localStorage 键名。 */
export const MAIN_SORT_PREF_KEY = "clara:inbox-sort-by-priority";
export const WIDGET_SORT_PREF_KEY = "clara:widget-sort-by-priority";

export type DropPosition = "before" | "after";

export type TodoReorderPlan = {
  beforeId: string | null;
  afterId: string | null;
  optimisticSortOrder: number;
};

/** 待办手动序比较器：sortOrder 升序，相等时按 createdAt 与 id 稳定兜底。 */
export function compareManualOrder(a: Task, b: Task): number {
  const diff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (diff !== 0) return diff;
  const createdCmp = (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
  if (createdCmp !== 0) return createdCmp;
  return a.id.localeCompare(b.id);
}

/** 对未排期未完成待办列表按当前排序模式排序（返回新数组，不修改入参）。 */
export function sortUnscheduledTodos(list: Task[], byPriority: boolean): Task[] {
  return [...list].sort((a, b) => {
    if (byPriority) {
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
    }
    return compareManualOrder(a, b);
  });
}

/** 项目视图分段排序：未排期在前按待办手动序（受 byPriority 控制），已排期垫后恒按排期时间升序。 */
export function sortProjectTasks(list: Task[], byPriority: boolean): Task[] {
  return [...list].sort((a, b) => {
    if (isScheduled(a) !== isScheduled(b)) return isScheduled(a) ? 1 : -1;
    if (isScheduled(a) && isScheduled(b)) {
      return a.dateOffset - b.dateOffset || a.start - b.start;
    }
    if (byPriority) {
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
    }
    return compareManualOrder(a, b);
  });
}

/** 判定某次列表内重排拖拽落点是否合法。 */
export function canDropTodoOnTarget(params: {
  dragged: Task;
  target: Task;
  byPriority: boolean;
}): boolean {
  const { dragged, target, byPriority } = params;
  if (dragged.id === target.id) return false;
  if (isScheduled(dragged) || dragged.done) return false;
  if (isScheduled(target) || target.done) return false;
  if (byPriority && dragged.priority !== target.priority) return false;
  return true;
}

/**
 * 解析拖拽落点对应的后端重排边界（beforeId / afterId）与前端乐观 sortOrder。
 *
 * - 若落点非法或无实质位移（落回自身紧邻前/后位），返回 null（静默 no-op）。
 * - 开启优先级排序时，边界邻居严格限定在同一优先级内，避免跨组借用导致
 *   before.sortOrder > after.sortOrder 的倒置错误。
 */
export function resolveTodoReorder(params: {
  visibleTodos: Task[];
  draggedId: string;
  targetId: string;
  position: DropPosition;
  byPriority: boolean;
}): TodoReorderPlan | null {
  const { visibleTodos, draggedId, targetId, position, byPriority } = params;
  const dragIdx = visibleTodos.findIndex((t) => t.id === draggedId);
  const targetIdx = visibleTodos.findIndex((t) => t.id === targetId);
  if (dragIdx === -1 || targetIdx === -1) return null;

  const dragged = visibleTodos[dragIdx];
  const target = visibleTodos[targetIdx];
  if (!canDropTodoOnTarget({ dragged, target, byPriority })) return null;

  // 拖回自身紧邻位 = 无实质位移
  if (
    (position === "before" && targetIdx === dragIdx + 1) ||
    (position === "after" && targetIdx === dragIdx - 1)
  ) {
    return null;
  }

  const others = visibleTodos.filter((t) => t.id !== draggedId);
  const nextTargetIdx = others.findIndex((t) => t.id === targetId);
  if (nextTargetIdx === -1) return null;

  const insertIdx = position === "before" ? nextTargetIdx : nextTargetIdx + 1;
  let before: Task | null = insertIdx > 0 ? others[insertIdx - 1] : null;
  let after: Task | null = insertIdx < others.length ? others[insertIdx] : null;

  if (byPriority) {
    if (before && before.priority !== dragged.priority) before = null;
    if (after && after.priority !== dragged.priority) after = null;
  }

  if (!before && !after) return null;

  let optimisticSortOrder: number;
  if (before && after) {
    const bVal = before.sortOrder ?? 0;
    const aVal = after.sortOrder ?? 0;
    optimisticSortOrder =
      aVal - bVal > 1 ? Math.floor((aVal + bVal) / 2) : (aVal + bVal) / 2;
  } else if (!before && after) {
    const minVisible = others.reduce(
      (min, t) => Math.min(min, t.sortOrder ?? 0),
      after.sortOrder ?? 0,
    );
    optimisticSortOrder = Math.min(minVisible, after.sortOrder ?? 0) - OPTIMISTIC_STEP;
  } else {
    const bVal = before!.sortOrder ?? 0;
    const maxVisible = others.reduce(
      (max, t) => Math.max(max, t.sortOrder ?? 0),
      bVal,
    );
    optimisticSortOrder = Math.max(maxVisible, bVal) + OPTIMISTIC_STEP;
  }

  return {
    beforeId: before ? before.id : null,
    afterId: after ? after.id : null,
    optimisticSortOrder,
  };
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** 读取本机持久化的「按优先级排序」开关（默认 true 兼容老用户习惯）。 */
export function readSortByPriority(
  key: string,
  storage: Storage | null = defaultStorage(),
): boolean {
  try {
    const raw = storage?.getItem(key);
    if (raw === "0") return false;
    if (raw === "1") return true;
    return true;
  } catch {
    return true;
  }
}

/** 持久化「按优先级排序」开关至 localStorage。 */
export function writeSortByPriority(
  key: string,
  value: boolean,
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.setItem(key, value ? "1" : "0");
  } catch {
    // 无痕或存储受限时静默忽略
  }
}

/** 排序按钮悬停提示文案（主窗与小部件共用）。 */
export function sortButtonTitle(byPriority: boolean, disabled = false): string {
  if (disabled) return "已完成列表固定按完成时间倒序";
  return byPriority ? "按优先级排序（同优先级按手动排序）" : "按手动排序";
}

/** 排序按钮无障碍标签（主窗与小部件共用）。 */
export function sortButtonAriaLabel(byPriority: boolean): string {
  return byPriority
    ? "当前按优先级排序，切换为按手动排序"
    : "当前按手动排序，切换为按优先级排序";
}
