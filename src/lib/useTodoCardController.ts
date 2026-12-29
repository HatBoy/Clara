/**
 * 待办卡片编辑交互控制器（2026-12-21 R3 深化）：
 * 收件箱右栏（InboxPanel）与桌面小部件待办页（WidgetWindow）共用同一套
 * 纯草稿差异计算、切卡自动落盘、点外/窗口失焦/IME-Esc 守卫、标题失焦守卫、单卡异步
 * 防重入锁与列表键盘导航。
 */
import { useEffect, useRef, useState } from "react";
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { durationText, isScheduled, type Task } from "../data/tasks";
import { TODO_MIME } from "./dnd";
import {
  readSortByPriority,
  resolveTodoReorder,
  sortUnscheduledTodos,
  writeSortByPriority,
  type DropPosition,
  type TodoReorderPlan,
} from "./todoSort";

export type InboxQuickFilter = "all" | "high" | "short";

/** 快筛过滤（高优 / ≤30m）：主窗项目模式与收件箱共源。 */
export function applyInboxQuickFilter(
  list: Task[],
  quickFilter: InboxQuickFilter,
): Task[] {
  if (quickFilter === "high") {
    return list.filter((t) => t.priority === "high");
  }
  if (quickFilter === "short") {
    return list.filter(
      (t) => typeof t.minutes === "number" && t.minutes > 0 && t.minutes <= 30,
    );
  }
  return list;
}

/** 收件箱待办列表筛选与排序（主窗 InboxPanel 收件箱模式与桌面小部件收件箱页共源）。 */
export function selectInboxTodos(
  tasks: Task[],
  opts: {
    includeProject: boolean;
    quickFilter: InboxQuickFilter;
    byPriority: boolean;
  },
): Task[] {
  const unscheduled = tasks.filter(
    (t) => !isScheduled(t) && !t.done && (opts.includeProject || !t.project),
  );
  const sorted = sortUnscheduledTodos(unscheduled, opts.byPriority);
  return applyInboxQuickFilter(sorted, opts.quickFilter);
}

export type TodoEditDraft = Pick<
  Task,
  "minutes" | "duration" | "priority" | "recurrence"
>;

export type EstimateHintData = {
  avg_min: number | null;
  count: number;
};

export type EstimateUndoSnapshot = Pick<TodoEditDraft, "minutes" | "duration">;

export type EstimateChipState =
  | { kind: "none" }
  | {
      kind: "hint";
      mode: "fill" | "adjust";
      avgMin: number;
      label: string;
      tooltip: string;
    }
  | {
      kind: "undo";
      tooltip: string;
    };

/** 历史耗时参考紧凑时长格式：整小时显 1h/2h，其余显 Xm。 */
export function formatCompactDuration(minutes: number): string {
  return minutes >= 60 && minutes % 60 === 0
    ? `${minutes / 60}h`
    : `${minutes}m`;
}

/**
 * 历史耗时参考胶囊状态判定（Estimate Hint）：
 * - 仅未排期任务展开态进入判定
 * - 样本 >= 2 且 avg_min > 0 时，未填估时（fill）或相对偏差 > 25%（adjust）显示建议胶囊
 * - 建议胶囊不显示且存在还原快照时，原地切换为还原微胶囊
 */
export function resolveEstimateChipState(params: {
  scheduled: boolean;
  expanded: boolean;
  draft: TodoEditDraft | null;
  hint: EstimateHintData | null;
  undo: EstimateUndoSnapshot | null;
}): EstimateChipState {
  const { scheduled, expanded, draft, hint, undo } = params;
  if (!expanded || !draft || scheduled) return { kind: "none" };

  if (
    hint !== null &&
    hint.count >= 2 &&
    hint.avg_min !== null &&
    hint.avg_min > 0
  ) {
    const hasEstimate = draft.minutes !== undefined;
    const deviated =
      hasEstimate &&
      Math.abs(draft.minutes! - hint.avg_min) / hint.avg_min > 0.25;
    if (!hasEstimate || deviated) {
      const compact = formatCompactDuration(hint.avg_min);
      return {
        kind: "hint",
        mode: hasEstimate ? "adjust" : "fill",
        avgMin: hint.avg_min,
        label: hasEstimate ? `→ 历史约 ${compact}` : `历史约 ${compact}`,
        tooltip: `同类任务近 90 天均值${durationText(hint.avg_min)}（${hint.count} 次），点击采纳`,
      };
    }
  }

  if (undo !== null) {
    return {
      kind: "undo",
      tooltip: undo.duration
        ? `还原为原估时（${undo.duration}）`
        : "清除已采纳的估时",
    };
  }

  return { kind: "none" };
}

/** 采纳历史耗时参考：返回更新后的草稿与采纳前快照（用于原地还原）。 */
export function applyEstimateHint(
  draft: TodoEditDraft,
  avgMin: number,
): { draft: TodoEditDraft; undo: EstimateUndoSnapshot } {
  return {
    draft: {
      ...draft,
      minutes: avgMin,
      duration: durationText(avgMin),
    },
    undo: {
      minutes: draft.minutes,
      duration: draft.duration,
    },
  };
}

/** 还原历史耗时参考：将快照写回草稿（含 undefined 无估时态）。 */
export function restoreEstimateHint(
  draft: TodoEditDraft,
  undo: EstimateUndoSnapshot,
): TodoEditDraft {
  return {
    ...draft,
    minutes: undo.minutes,
    duration: undo.duration,
  };
}

/** 手选预设耗时档位：同档再点清空估时，否则写入档位；恒清除还原快照。 */
export function pickDurationPreset(
  draft: TodoEditDraft,
  preset: { minutes: number; duration: string },
): { draft: TodoEditDraft; undo: null } {
  if (draft.minutes === preset.minutes) {
    return {
      draft: {
        ...draft,
        minutes: undefined,
        duration: undefined,
      },
      undo: null,
    };
  }
  return {
    draft: {
      ...draft,
      minutes: preset.minutes,
      duration: preset.duration,
    },
    undo: null,
  };
}

export type ListKeyAction =
  | { type: "focus"; task: Task }
  | { type: "toggleExpand"; task: Task }
  | { type: "editTitle"; task: Task }
  | { type: "complete"; task: Task }
  | { type: "autoSchedule"; task: Task }
  | { type: "delete"; task: Task };

/**
 * 纯草稿差异计算：
 * - 已排期任务忽略 minutes/duration（后端不变式 duration_mins ≡ end - start）
 * - recurrence 使用深比较（每次修改规则均产新对象）
 * - 显式清空规则保留 recurrence: undefined 键（供 toTaskPatch 译为 null）
 */
export function computeTodoDraftPatch(
  todo: Task,
  draft: TodoEditDraft | null,
): Partial<Task> | null {
  if (!draft) return null;
  const patch: Partial<Task> = {};
  if (
    !isScheduled(todo) &&
    (draft.minutes !== todo.minutes || draft.duration !== todo.duration)
  ) {
    patch.minutes = draft.minutes;
    patch.duration = draft.duration;
  }
  if (draft.priority !== todo.priority) patch.priority = draft.priority;
  if (
    JSON.stringify(draft.recurrence ?? null) !==
    JSON.stringify(todo.recurrence ?? null)
  ) {
    patch.recurrence = draft.recurrence;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** 备注提交差异计算：trim 空归 undefined，幂等不重复写回。 */
export function computeTodoNotePatch(
  todo: Task,
  noteDraft: string,
): { note: string | undefined } | null {
  const note = noteDraft.trim() || undefined;
  return note !== todo.note ? { note } : null;
}

/** 展开卡全局 Esc 守卫：IME 合成期与标题内联编辑中不关闭卡片。 */
export function shouldCloseExpandedOnKey(ev: {
  key: string;
  isComposing: boolean;
  editingId: string | null;
}): boolean {
  return ev.key === "Escape" && !ev.isComposing && ev.editingId === null;
}

/**
 * 展开态外点收起判定：
 * - 当前展开卡内部交互不收起
 * - 点击另一张卡的编辑展开钮时不抢先在 pointerdown 收起（避免布局上移吞掉 click），
 *   交由该按钮 click -> toggleExpand -> openCard 原子落盘旧卡并展开新卡
 */
export function shouldCloseExpandedOnPointerDown(
  target: Pick<Element, "closest">,
): boolean {
  if (target.closest(".inbox-todo.expanded")) return false;
  if (target.closest(".inbox-todo-icon[aria-expanded]")) return false;
  return true;
}

/** 列表键盘导航解析（ArrowDown/j、ArrowUp/k、Enter、F2、x、s、Delete）。 */
export function resolveListKeyAction(
  list: Task[],
  kbFocusId: string | null,
  ev: { key: string; isComposing: boolean; editingId: string | null },
): ListKeyAction | null {
  if (ev.isComposing || ev.editingId !== null || list.length === 0) return null;
  const idx = kbFocusId ? list.findIndex((t) => t.id === kbFocusId) : -1;
  const current = idx >= 0 ? list[idx] : list[0];

  if (ev.key === "ArrowDown" || ev.key === "j") {
    return { type: "focus", task: list[(idx + 1 + list.length) % list.length] };
  }
  if (ev.key === "ArrowUp" || ev.key === "k") {
    return {
      type: "focus",
      task: list[(idx <= 0 ? list.length : idx) - 1],
    };
  }
  if (ev.key === "Enter" && current) {
    return { type: "toggleExpand", task: current };
  }
  if (ev.key === "F2" && current) {
    return { type: "editTitle", task: current };
  }
  if (ev.key === "x" && current && !current.recurrence && !current.done) {
    return { type: "complete", task: current };
  }
  if (ev.key === "s" && current && !isScheduled(current)) {
    return { type: "autoSchedule", task: current };
  }
  if (ev.key === "Delete" && current) {
    return { type: "delete", task: current };
  }
  return null;
}

/** 进程内单卡异步防重入锁（供纯逻辑测试与组件外部复用）。 */
export function createCardActionLock() {
  const active = new Set<string>();
  return {
    has: (id: string) => active.has(id),
    async run<T>(id: string, fn: () => Promise<T>): Promise<T | undefined> {
      if (active.has(id)) return undefined;
      active.add(id);
      try {
        return await fn();
      } finally {
        active.delete(id);
      }
    },
  };
}

export type TodoCardControllerOptions = {
  tasks: Task[];
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void;
  getInitialWhenDraft?: (todo: Task) => string;
  getInitialTimeDraft?: (todo: Task) => string;
};

/** 共享待办卡片编辑与列表键盘导航 Hook。 */
export function useTodoCardController({
  tasks,
  onUpdateTask,
  getInitialWhenDraft,
  getInitialTimeDraft,
}: TodoCardControllerOptions) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [draft, setDraft] = useState<TodoEditDraft | null>(null);
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [whenOpen, setWhenOpen] = useState(false);
  const [whenDraft, setWhenDraft] = useState("");
  const [timeOpen, setTimeOpen] = useState(false);
  const [timeDraft, setTimeDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [kbFocusId, setKbFocusId] = useState<string | null>(null);
  const skipTitleBlur = useRef(false);
  const actionLockRef = useRef(createCardActionLock());
  const [, bumpLockVersion] = useState(0);
  // 最新任务表镜像（口径同 App settingsRef）：下方存活期 effect 的闭包只随草稿/展开/标题态重建，
  // tasks 变化不重建。失焦路径里备注 textarea 自身 onBlur 先提交（乐观更新已进 tasks），closeExpanded
  // 若仍读闭包里的陈旧 tasks，finishNote 会对同一备注再发一次同值 PATCH；点外/Esc 路径先卸载
  // textarea（Chromium 不触发 blur）本无此问题，统一读 ref 一并加固
  const tasksRef = useRef(tasks);
  // eslint-disable-next-line react-hooks/refs -- latest-ref 模式：供存活期 effect 的陈旧闭包读最新任务表
  tasksRef.current = tasks;

  const isCardBusy = (kind: string, id: string): boolean =>
    actionLockRef.current.has(`${kind}:${id}`);

  const runCardLocked = <T,>(
    kind: string,
    id: string,
    fn: () => Promise<T>,
  ): Promise<T | undefined> => {
    const key = `${kind}:${id}`;
    if (actionLockRef.current.has(key)) return Promise.resolve(undefined);
    const promise = actionLockRef.current.run(key, fn).finally(() => {
      bumpLockVersion((v) => v + 1);
    });
    bumpLockVersion((v) => v + 1);
    return promise;
  };

  const finishNote = (todo: Task | undefined) => {
    if (!todo) return;
    const patch = computeTodoNotePatch(todo, noteDraft);
    if (patch) onUpdateTask(todo.id, patch);
  };

  const flushDraft = (todo: Task | undefined) => {
    if (!todo) return;
    const patch = computeTodoDraftPatch(todo, draft);
    if (patch) onUpdateTask(todo.id, patch);
  };

  const openCard = (todo: Task) => {
    if (expandedId !== null && expandedId !== todo.id) {
      const prev = tasks.find((t) => t.id === expandedId);
      finishNote(prev);
      flushDraft(prev);
    }
    setNoteDraft(todo.note ?? "");
    setDraft({
      minutes: todo.minutes,
      duration: todo.duration,
      priority: todo.priority,
      recurrence: todo.recurrence,
    });
    setExpandedId(todo.id);
    setRecurrenceOpen(false);
    setWhenOpen(false);
    setTimeOpen(false);
    setWhenDraft(getInitialWhenDraft ? getInitialWhenDraft(todo) : "");
    setTimeDraft(getInitialTimeDraft ? getInitialTimeDraft(todo) : "");
  };

  const resetExpanded = () => {
    setDraft(null);
    setNoteDraft("");
    setExpandedId(null);
    setRecurrenceOpen(false);
    setWhenOpen(false);
    setTimeOpen(false);
    setWhenDraft("");
    setTimeDraft("");
  };

  const closeExpanded = (todo: Task | undefined) => {
    finishNote(todo);
    flushDraft(todo);
    resetExpanded();
  };

  const toggleExpand = (todo: Task) => {
    if (expandedId === todo.id) closeExpanded(todo);
    else openCard(todo);
  };

  const startTitleEdit = (todo: Task) => {
    skipTitleBlur.current = false;
    setTitleDraft(todo.title);
    setEditingId(todo.id);
  };

  const finishTitle = (todo: Task, commit: boolean) => {
    if (commit) {
      const title = titleDraft.trim();
      if (title && title !== todo.title) onUpdateTask(todo.id, { title });
    }
    skipTitleBlur.current = true;
    setEditingId(null);
  };

  const handleTitleKeyDown = (
    todo: Task,
    e: ReactKeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") finishTitle(todo, true);
    else if (e.key === "Escape") finishTitle(todo, false);
  };

  const handleTitleBlur = (todo: Task) => {
    if (skipTitleBlur.current) {
      skipTitleBlur.current = false;
      return;
    }
    finishTitle(todo, true);
  };

  const handleListKeyDown = (
    list: Task[],
    e: ReactKeyboardEvent<HTMLElement>,
    handlers: {
      onComplete: (todo: Task) => void;
      onAutoSchedule: (todo: Task) => void;
      onDelete?: (todo: Task) => void;
      onFocus?: (todo: Task) => void;
    },
  ) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      target !== e.currentTarget &&
      target.closest(
        'input, textarea, select, button, a, [role="button"], [role="alertdialog"]',
      )
    ) {
      return;
    }
    const action = resolveListKeyAction(list, kbFocusId, {
      key: e.key,
      isComposing: e.nativeEvent.isComposing,
      editingId,
    });
    if (!action) return;
    if (action.type === "delete" && !handlers.onDelete) return;
    e.preventDefault();
    switch (action.type) {
      case "focus":
        setKbFocusId(action.task.id);
        handlers.onFocus?.(action.task);
        break;
      case "toggleExpand":
        toggleExpand(action.task);
        break;
      case "editTitle":
        startTitleEdit(action.task);
        break;
      case "complete":
        handlers.onComplete(action.task);
        break;
      case "autoSchedule":
        handlers.onAutoSchedule(action.task);
        break;
      case "delete":
        handlers.onDelete?.(action.task);
        break;
    }
  };

  // 展开态点卡片外任意处、按 Esc 或窗口失焦 → 自动收起并落盘。
  // 失焦 = 「我离开了 = 编辑结束」（2026-12-28 用户决策）：点桌面 / 切应用 / Alt+Tab / 两窗互切，任何
  // 焦点离开都视同窗内点外，行为完全一致。Esc 路径的 editingId / IME 两道守卫在失焦路径刻意**不设**——
  // - 不设 editingId 守卫：浏览器先派发元素 blur 再派发 window blur，标题 input 自身 onBlur 先提交
  //   标题，再轮到收卡（Esc 拦截是为了让 Esc 只取消标题编辑，失焦没有这层键盘语义）；
  // - 不设 IME 合成守卫：与点外路径口径一致（点外也不挡合成），合成中文本已进 textarea 值。
  // 移动窗口（拖标题栏）不触发：窗口几何变化不改变焦点，不走这里。
  useEffect(() => {
    if (expandedId === null) return;
    const closeTarget = () => closeExpanded(tasksRef.current.find((t) => t.id === expandedId));
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || !shouldCloseExpandedOnPointerDown(target)) return;
      closeTarget();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !shouldCloseExpandedOnKey({
          key: e.key,
          isComposing: e.isComposing,
          editingId,
        })
      ) {
        return;
      }
      closeTarget();
    };
    const onBlur = () => closeTarget();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 依赖为刻意子集：草稿/展开/标题编辑态驱动重建；tasks 经 tasksRef 读最新
  }, [expandedId, noteDraft, draft, editingId]);

  return {
    expandedId,
    noteDraft,
    setNoteDraft,
    draft,
    setDraft,
    recurrenceOpen,
    setRecurrenceOpen,
    whenOpen,
    setWhenOpen,
    whenDraft,
    setWhenDraft,
    timeOpen,
    setTimeOpen,
    timeDraft,
    setTimeDraft,
    editingId,
    titleDraft,
    setTitleDraft,
    kbFocusId,
    setKbFocusId,
    finishNote,
    flushDraft,
    openCard,
    closeExpanded,
    resetExpanded,
    toggleExpand,
    startTitleEdit,
    finishTitle,
    handleTitleKeyDown,
    handleTitleBlur,
    handleListKeyDown,
    isCardBusy,
    runCardLocked,
  };
}

/** 排序开关本机持久化 hook（主窗 InboxPanel 与桌面小部件 WidgetWindow 共用）。 */
export function useSortByPriority(storageKey: string): {
  byPriority: boolean;
  toggleByPriority: () => void;
} {
  const [byPriority, setByPriority] = useState(() =>
    readSortByPriority(storageKey),
  );
  const toggleByPriority = () => {
    setByPriority((prev) => {
      const next = !prev;
      writeSortByPriority(storageKey, next);
      return next;
    });
  };
  return { byPriority, toggleByPriority };
}

/**
 * 列表内待办手动重排拖拽 hook（主窗 InboxPanel 与桌面小部件 WidgetWindow 共用）：
 * - 编辑态（展开/标题编辑）屏蔽 dragstart 冒泡，避免选字拖动误触重排
 * - 拖入已排期/已完成卡片或拖离列表容器时清除插入指示线，不污染日历/侧栏拖拽链路
 */
export function useTodoDragReorder(opts: {
  visibleTodos: Task[];
  byPriority: boolean;
  onReorderTask?: (taskId: string, plan: TodoReorderPlan) => void;
}) {
  const { visibleTodos, byPriority, onReorderTask } = opts;
  const draggingIdRef = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: DropPosition;
  } | null>(null);

  const clearDragReorder = () => {
    draggingIdRef.current = null;
    setDraggingId(null);
    setDropIndicator(null);
  };

  const handleListDragLeave = (e: ReactDragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropIndicator(null);
    }
  };

  const resolveDropAtEvent = (
    e: ReactDragEvent<HTMLElement>,
    targetId: string,
  ): { draggedId: string; position: DropPosition; plan: TodoReorderPlan } | null => {
    const draggedId = draggingIdRef.current;
    if (!draggedId || !onReorderTask) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const position: DropPosition =
      e.clientY < rect.top + rect.height / 2 ? "before" : "after";
    const plan = resolveTodoReorder({
      visibleTodos,
      draggedId,
      targetId,
      position,
      byPriority,
    });
    return plan ? { draggedId, position, plan } : null;
  };

  const handleCardDragStart = (
    e: ReactDragEvent<HTMLElement>,
    todo: Task,
    flags: { editActive: boolean; scheduled?: boolean },
  ) => {
    if (flags.editActive) return;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(
      TODO_MIME,
      JSON.stringify({
        id: todo.id,
        title: todo.title,
        minutes: todo.minutes ?? null,
      }),
    );
    if (!flags.scheduled && !todo.done) {
      draggingIdRef.current = todo.id;
      setDraggingId(todo.id);
    }
  };

  const handleCardDragOver = (
    e: ReactDragEvent<HTMLElement>,
    todo: Task,
    flags?: { scheduled?: boolean },
  ) => {
    if (!draggingIdRef.current) return;
    if (flags?.scheduled || todo.done) {
      if (dropIndicator !== null) setDropIndicator(null);
      return;
    }
    const resolved = resolveDropAtEvent(e, todo.id);
    if (!resolved) {
      if (dropIndicator !== null) setDropIndicator(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (
      dropIndicator?.targetId !== todo.id ||
      dropIndicator.position !== resolved.position
    ) {
      setDropIndicator({ targetId: todo.id, position: resolved.position });
    }
  };

  const handleCardDrop = (
    e: ReactDragEvent<HTMLElement>,
    todo: Task,
    flags?: { scheduled?: boolean },
  ) => {
    if (!draggingIdRef.current) return;
    if (flags?.scheduled || todo.done) {
      clearDragReorder();
      return;
    }
    const resolved = resolveDropAtEvent(e, todo.id);
    clearDragReorder();
    if (!resolved || !onReorderTask) return;
    e.preventDefault();
    e.stopPropagation();
    onReorderTask(resolved.draggedId, resolved.plan);
  };

  return {
    draggingId,
    dropIndicator,
    clearDragReorder,
    handleListDragLeave,
    handleCardDragStart,
    handleCardDragOver,
    handleCardDrop,
  };
}
