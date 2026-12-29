import type { Task } from "../data/tasks";

/** 已完成未排期待办每页加载条数 */
export const COMPLETED_PAGE_SIZE = 50;

export type CompletedScope = {
  mode: "inbox" | "project";
  /** inbox 模式下为「所有待办」开关；project 模式下忽略（「已排期」开关不影响已完成回看） */
  toggleOn: boolean;
  projectId?: string;
};

export type CompletedQueryParams = {
  unscheduled: true;
  done: true;
  projectId?: string;
  noProject?: boolean;
  limit: number;
  offset: number;
};

/** 计算已完成列表作用域键，用于判定当前已加载页是否与目标上下文匹配。 */
export function buildCompletedScopeKey(scope: CompletedScope): string {
  if (scope.mode === "project") {
    return `project:${scope.projectId ?? ""}`;
  }
  return `inbox:${scope.toggleOn ? "all" : "none"}`;
}

/** 构造已完成未排期待办分页查询参数（多请求 1 条用于精确判定 hasMore）。 */
export function buildCompletedQueryParams(
  scope: CompletedScope,
  offset: number,
  pageSize = COMPLETED_PAGE_SIZE,
): CompletedQueryParams {
  const base: CompletedQueryParams = {
    unscheduled: true,
    done: true,
    limit: pageSize + 1,
    offset,
  };
  if (scope.mode === "project") {
    if (scope.projectId) base.projectId = scope.projectId;
    return base;
  }
  if (!scope.toggleOn) {
    base.noProject = true;
  }
  return base;
}

/** 合并一页已完成待办结果（截断 limit+1 探测条、翻页追加按 id 去重）。 */
export function applyCompletedPage(
  prev: Task[],
  fetched: Task[],
  offset: number,
  pageSize = COMPLETED_PAGE_SIZE,
): { items: Task[]; hasMore: boolean; nextOffset: number } {
  const hasMore = fetched.length > pageSize;
  const page = hasMore ? fetched.slice(0, pageSize) : fetched;
  if (offset === 0) {
    return { items: page, hasMore, nextOffset: page.length };
  }
  const seen = new Set(prev.map((t) => t.id));
  const appended = page.filter((t) => !seen.has(t.id));
  return {
    items: [...prev, ...appended],
    hasMore,
    nextOffset: offset + page.length,
  };
}

/** 搜索定位跨分页兜底：将目标已完成待办并入列表（保持 doneAt 倒序，已存在则不重复）。 */
export function mergeFocusedCompletedTodo(items: Task[], target: Task): Task[] {
  if (items.some((t) => t.id === target.id)) return items;
  return [...items, target].sort((a, b) => {
    const ta = a.doneAt ?? "";
    const tb = b.doneAt ?? "";
    if (ta !== tb) return tb.localeCompare(ta);
    return b.id.localeCompare(a.id);
  });
}

/** 从已完成列表移除单条并同步扣减后端 OFFSET，防后续「加载更多」跳过已前移的条目。 */
export function removeCompletedItem(
  items: Task[],
  offset: number,
  taskId: string,
): { items: Task[]; offset: number } {
  const nextItems = items.filter((t) => t.id !== taskId);
  const removed = items.length - nextItems.length;
  return {
    items: nextItems,
    offset: Math.max(0, offset - removed),
  };
}
