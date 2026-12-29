import { memo, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  ArrowUpDown,
  Calendar,
  CalendarClock,
  CalendarPlus,
  CalendarSync,
  Check,
  ChevronDown,
  Clock,
  Folder,
  GripVertical,
  Inbox,
  ListTree,
  PanelRightClose,
  RotateCcw,
  Trash2,
  Zap,
} from "lucide-react";
import EmptyState from "./EmptyState";
import {
  isScheduled,
  recurrenceText,
  seriesAlive,
  TITLE_MAX_LEN,
  type Project,
  type ScheduledTask,
  type Task,
} from "../data/tasks";
import { TODO_MIME } from "../lib/dnd";
import {
  errDetail,
  fetchEstimateHint,
  fetchTask,
  fetchTasks,
  formatDoneAt,
  manualPickToRelative,
  scheduleToISO,
  toFrontendTask,
} from "../lib/api";
import {
  applyCompletedPage,
  buildCompletedQueryParams,
  buildCompletedScopeKey,
  mergeFocusedCompletedTodo,
  removeCompletedItem,
} from "../lib/completedTodos";
import { dispatchCanvasJump } from "../lib/shortcuts";
import {
  MAIN_SORT_PREF_KEY,
  compareManualOrder,
  readSortByPriority,
  resolveTodoReorder,
  sortButtonAriaLabel,
  sortButtonTitle,
  writeSortByPriority,
  type DropPosition,
} from "../lib/todoSort";
import {
  applyEstimateHint,
  applyInboxQuickFilter,
  pickDurationPreset,
  PRIORITY_ORDER,
  resolveEstimateChipState,
  restoreEstimateHint,
  selectInboxTodos,
  useTodoCardController,
  type EstimateHintData,
  type EstimateUndoSnapshot,
  type InboxQuickFilter,
} from "../lib/useTodoCardController";
import ConfirmPopover from "./ConfirmPopover";
import SubtaskList from "./SubtaskList";
import {
  DURATION_PRESETS,
  RecurrencePanel,
  RecurrenceTrigger,
  TaskAttrRow,
  TaskNoteInput,
} from "./TaskEditControls";
import WhenPicker, { WhenTimePicker } from "./WhenPicker";
import "./InboxPanel.css";

// 透传给 CopilotPanel 等既有调用方（单源在 TaskEditControls.tsx）
export { DURATION_PRESETS };

// 小时（小数）→ "HH:MM"（与 ScheduleCanvas 同口径的本地实现，仅供已排期任务列表展示）
const fmtTime = (hour: number) =>
  `${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;

// 已排期任务的列表展示文本："今天 14:00 – 15:00"（dateOffset 相对运行当天换算）；
// 重复任务显示规则文本（如 "每天 09:30 – 10:30"）——列表语义是系列规则而非某个单日，
// 基准日多为过去日，显示绝对日期反而误导
const scheduleText = (t: ScheduledTask) => {
  if (t.recurrence)
    return `${recurrenceText(t.recurrence, t.dateOffset)} ${fmtTime(t.start)}${t.end ? ` – ${fmtTime(t.end)}` : ""}`;
  const d = new Date();
  d.setDate(d.getDate() + t.dateOffset);
  const dayLabel =
    t.dateOffset === 0
      ? "今天"
      : t.dateOffset === 1
        ? "明天"
        : t.dateOffset === -1
          ? "昨天"
          : `${d.getMonth() + 1}月${d.getDate()}日`;
  return `${dayLabel} ${fmtTime(t.start)}${t.end ? ` – ${fmtTime(t.end)}` : ""}`;
};

// 已排期任务当前排期 → WhenPicker 值（"YYYY-MM-DDTHH:mm"，manualPickToRelative 互逆）：
// 编辑区日期药丸装载初始值用——已排期卡药丸直接显示当前排期时刻，改选后「改期」提交
const scheduledPickValue = (t: ScheduledTask) => {
  const d = new Date();
  d.setDate(d.getDate() + t.dateOffset);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${iso}T${fmtTime(t.start)}`;
};

type CompletedListState = {
  items: Task[];
  offset: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
};

const EMPTY_COMPLETED_STATE: CompletedListState = {
  items: [],
  offset: 0,
  hasMore: false,
  loading: false,
  loadingMore: false,
  error: null,
};

const buildProjectNameMap = (projects: Project[]) =>
  new Map(projects.flatMap((p) => (p.id ? [[p.id, p.name] as const] : [])));

async function fetchFocusedCompletedTodo(
  taskId: string,
  nameById: Map<string, string>,
): Promise<Task | null> {
  try {
    const single = await fetchTask(taskId);
    if (!single.done_at || single.start_time) return null;
    return toFrontendTask(single, nameById);
  } catch {
    return null;
  }
}

// 已完成未排期待办只读轻操作卡：支持取消完成、只读展开查看备注与清单、二次确认删除；
// 禁拖、无原地编辑与排期类行动按钮。导出供组件回归测试直测。
export function CompletedTodoCard({
  todo,
  mode,
  project,
  expanded,
  focusFlash,
  onToggleExpand,
  onUncomplete,
  onDelete,
}: {
  todo: Task;
  mode: "inbox" | "project";
  project?: Project;
  expanded: boolean;
  focusFlash: boolean;
  onToggleExpand: (id: string) => void;
  onUncomplete: (todo: Task) => void;
  onDelete: (todo: Task) => void;
}) {
  const doneTimeText = formatDoneAt(todo.doneAt);
  const checklist = todo.checklist ?? [];
  const doneSubtasks = checklist.filter((c) => c.done).length;
  const proj = mode === "inbox" ? project : undefined;
  const hasMeta = Boolean(doneTimeText || checklist.length > 0 || proj);

  return (
    <div
      id={`inbox-item-${todo.id}`}
      role="option"
      aria-selected={expanded}
      className={`inbox-todo prio-${todo.priority} plain done completed-card${expanded ? " expanded" : ""}${!hasMeta && !expanded ? " slim" : ""}${focusFlash ? " focus-flash" : ""}`}
      data-task-id={todo.id}
      draggable={false}
      onClick={() => onToggleExpand(todo.id)}
    >
      <button
        type="button"
        className="inbox-todo-check on"
        aria-label="取消完成"
        title="取消完成"
        onClick={(e) => {
          e.stopPropagation();
          onUncomplete(todo);
        }}
      >
        <Check size={13} strokeWidth={2.5} />
      </button>
      <div className="inbox-todo-body">
        <p className="inbox-todo-title">{todo.title}</p>
        {hasMeta ? (
          <div className="inbox-todo-meta">
            {doneTimeText ? (
              <>
                <Clock size={13} strokeWidth={2} />
                <span>{doneTimeText}</span>
              </>
            ) : null}
            {checklist.length > 0 ? (
              <span className="inbox-todo-checklist-badge">
                子任务 {doneSubtasks}/{checklist.length}
              </span>
            ) : null}
            {proj ? (
              <span className="inbox-todo-project">
                <i style={{ background: proj.color }} />
                {proj.name}
              </span>
            ) : null}
          </div>
        ) : null}
        {expanded ? (
          <div
            className="inbox-completed-detail"
            onClick={(e) => e.stopPropagation()}
          >
            {todo.note ? (
              <p className="inbox-completed-note">{todo.note}</p>
            ) : null}
            {checklist.length > 0 ? (
              <ul className="inbox-completed-checklist" aria-label="子任务清单">
                {checklist.map((item, idx) => (
                  <li
                    key={item.id ?? `${item.title}-${idx}`}
                    className={`inbox-completed-subtask${item.done ? " done" : ""}`}
                  >
                    <span
                      className="inbox-completed-subtask-mark"
                      aria-hidden="true"
                    >
                      {item.done ? <Check size={11} strokeWidth={2.5} /> : null}
                    </span>
                    <span>{item.title}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {!todo.note && checklist.length === 0 ? (
              <p className="inbox-completed-empty-note">无备注或子任务</p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        className="inbox-todo-actions"
        onClick={(e) => e.stopPropagation()}
      >
        <ConfirmPopover
          message="确认删除？"
          onConfirm={() => onDelete(todo)}
          buttonClass="inbox-todo-icon del"
          buttonTitle="删除"
          icon={<Trash2 size={14} strokeWidth={2} />}
        />
        <button
          type="button"
          className="inbox-todo-icon"
          aria-label={expanded ? "收起" : "查看详情"}
          aria-expanded={expanded}
          title={expanded ? "收起" : "查看详情"}
          onClick={() => onToggleExpand(todo.id)}
        >
          <ChevronDown
            size={14}
            strokeWidth={2}
            className={`inbox-todo-chevron${expanded ? " open" : ""}`}
          />
        </button>
      </div>
    </div>
  );
}

// 收件箱/项目两页共用的任务清单面板：
// inbox 模式 = 未排期任务（开关开时含已归属项目的），project 模式 = 该项目任务（开关开时含已排期的）
function InboxPanel({
  style,
  onCollapse,
  tasks,
  mode,
  project,
  projects,
  onUpdateTask,
  onReorderTask,
  onDeleteTask,
  onAutoSchedule,
  onIcebreakTask,
  onSplitTask,
  onScheduleChange,
  projectToggleOn,
  onProjectToggleChange,
  focusTask,
  onQuickAdd,
  onOpenData,
  loadError,
  onRetry,
}: {
  style?: CSSProperties;
  onCollapse: () => void;
  // 全量任务（含已排期）：项目页"已排期"开关需要看到排期中的任务，过滤在面板内做
  tasks: Task[];
  mode: "inbox" | "project";
  // project 模式下当前项目（必有）
  project?: Project;
  // 项目列表：卡片项目标识的色点取色用
  projects: Project[];
  // 待办字段编辑（patch 合并：title/note/minutes+duration/priority）
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void;
  // 待办手动重排（未排期未完成待办列表内拖拽）
  onReorderTask?: (
    taskId: string,
    params: {
      beforeId: string | null;
      afterId: string | null;
      optimisticSortOrder: number;
    },
  ) => void;
  // 删除待办
  onDeleteTask: (taskId: string) => void;
  // 一键智能安排（统一排期引擎，纯规则直落）：返回排期后的任务供精准提示与定位
  onAutoSchedule: (taskId: string) => Promise<Task | void>;
  // 滞留任务一键 15m 破冰（Batch 4 提案 3，收口 App 写回契约）
  onIcebreakTask?: (taskId: string) => Promise<Task | void>;
  // 手动触发任务拆解（ADR-0002）：生成 split 草案卡并展开右栏日程助手
  onSplitTask?: (taskId: string) => Promise<void>;
  // 手动选时间排期（2026-10-24）：编辑区「安排时间」行提交，与拖拽同一写回链路
  onScheduleChange: (
    taskId: string,
    dateOffset: number,
    start: number,
    end: number | undefined,
  ) => void;
  // 项目页"已排期"开关受控（2026-11-10 项目筛选联动）：成对传入时 project 模式
  // 开关走 App 态（打开 = 中栏日历过滤为该项目）；inbox 模式开关恒本地态不受影响
  projectToggleOn?: boolean;
  onProjectToggleChange?: (on: boolean) => void;
  // 搜索定位请求（2026-11-06 搜索批，App 递增 seq 触发）：展开目标卡 + 滚入
  // 视口 + 短暂高亮；done=true 时自动切入已完成回看视图并兜底单条加载。props 驱动
  focusTask?: { id: string; seq: number; done?: boolean } | null;
  // 空态动作（2026-11-17 批 1）：快速添加 / 去数据源 / 启动失败重试
  onQuickAdd?: () => void;
  onOpenData?: () => void;
  loadError?: string | null;
  onRetry?: () => void;
}) {
  // 快筛胶囊（Batch 3）：全部 / 高优 / ≤30m 碎片任务；右侧互斥「已完成」回看视图
  const [quickFilter, setQuickFilter] = useState<InboxQuickFilter>("all");
  const [showCompleted, setShowCompleted] = useState(false);
  const [completed, setCompleted] = useState<CompletedListState>(EMPTY_COMPLETED_STATE);
  const [completedExpandedId, setCompletedExpandedId] = useState<string | null>(null);
  const [completedRetrySeq, setCompletedRetrySeq] = useState(0);
  const completedReqSeqRef = useRef(0);
  const loadedScopeKeyRef = useRef<string | null>(null);
  const completedLoadingRef = useRef(false);
  const pendingDoneFocusIdRef = useRef<string | null>(null);
  const projectsRef = useRef(projects);
  // eslint-disable-next-line react-hooks/refs -- latest-ref 模式：供异步分页请求回调映射最新项目名
  projectsRef.current = projects;
  // 头部开关（默认关）：inbox=只看未归属项目的，project=只看未排期的；
  // project 模式受控化（2026-11-10 项目筛选联动）——App 传入 projectToggleOn 时
  // 开关值走 App 态（打开同步触发中栏日历过滤），本地 state 仅 inbox 模式使用
  const [toggleOn, setToggleOn] = useState(false);
  const toggleValue =
    mode === "project" && projectToggleOn !== undefined
      ? projectToggleOn
      : toggleOn;
  // 列表排序（默认按优先级高→低，同优先级内按待办手动序；本机持久化记忆）
  const [byPriority, setByPriority] = useState(() =>
    readSortByPriority(MAIN_SORT_PREF_KEY),
  );
  const toggleByPriority = () => {
    setByPriority((prev) => {
      const next = !prev;
      writeSortByPriority(MAIN_SORT_PREF_KEY, next);
      return next;
    });
  };
  // 列表内待办手动重排拖拽状态（仅未排期未完成待办触发；拖离列表入日历/侧栏时自动清除指示线）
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
  // 共享待办卡片编辑与列表键盘导航控制器（与 WidgetWindow 共用单源）
  const {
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
    openCard,
    resetExpanded,
    toggleExpand,
    startTitleEdit,
    handleTitleKeyDown,
    handleTitleBlur,
    handleListKeyDown,
    isCardBusy,
    runCardLocked,
  } = useTodoCardController({
    tasks,
    onUpdateTask,
    getInitialWhenDraft: (todo) =>
      isScheduled(todo) && !todo.recurrence ? scheduledPickValue(todo) : "",
    getInitialTimeDraft: (todo) =>
      isScheduled(todo) && todo.recurrence ? fmtTime(todo.start) : "",
  });
  // 底部单一反馈槽位（合并原 schedToast 与 notice）：支持完成撤销与排期定位
  const [notice, setNotice] = useState<{
    text: string;
    bad?: boolean;
    undo?: { taskId: string; title: string };
    jumpIso?: string;
    durationMs?: number;
  } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), notice.durationMs ?? 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const showNotice = (
    text: string,
    bad = false,
    undo?: { taskId: string; title: string },
  ) => {
    setNotice({ text, bad, undo, durationMs: 4000 });
  };

  // 勾选完成：乐观标 done（列表过滤即消失）+ 提示条挂撤销锚；系列任务入口已
  // 隐藏，此处仅余单次行（与后端 422 闸互为双保险）
  const completeTodo = (todo: Task) => {
    onUpdateTask(todo.id, { done: true });
    showNotice(`已完成「${todo.title}」`, false, {
      taskId: todo.id,
      title: todo.title,
    });
  };

  const showSchedToast = (text: string, iso: string) => {
    setNotice({ text, jumpIso: iso, durationMs: 6000 });
  };

  // 共用按卡在途锁封装（委托控制器同步防重入锁）
  const runCardAction = (
    kind: string,
    todo: Task,
    exec: () => Promise<Task | void>,
    formatScheduled: (t: Task) => string,
    fallbackDone: string,
    fallbackErr: string,
  ) =>
    runCardLocked(kind, todo.id, async () => {
      try {
        const result = await exec();
        if (result && isScheduled(result)) {
          showSchedToast(
            formatScheduled(result),
            scheduleToISO(result.dateOffset, result.start),
          );
        } else {
          showNotice(fallbackDone);
        }
      } catch (e) {
        showNotice(errDetail(e, fallbackErr), true);
      }
    });

  // 单卡智能安排：按卡独立在途态，不锁全页
  const runAutoSchedule = (todo: Task) =>
    runCardAction(
      "auto",
      todo,
      () => onAutoSchedule(todo.id),
      (res) => `已排入 ${scheduleText(res as ScheduledTask)}`,
      `已安排「${todo.title}」`,
      "安排失败，请重试",
    );

  const runIcebreak = (todo: Task) => {
    if (!onIcebreakTask) return;
    return runCardAction(
      "ice",
      todo,
      () => onIcebreakTask(todo.id),
      (res) => `已安排 15m 破冰块（${scheduleText(res as ScheduledTask)}）`,
      `已创建「${todo.title}」15m 破冰`,
      "破冰失败，请重试",
    );
  };

  // 手动选时间排期（2026-10-24 需求：拖拽之外补日期手选）：datetime-local 值换算
  // 前端排期坐标走 onScheduleChange——与拖拽同一条写回链路（乐观更新 + 持久化 +
  // widget 同步全继承）；耗时已知给 end，无耗时只有开始时刻（一小时卡展示规则）
  const applyManualWhen = (todo: Task) => {
    const rel = manualPickToRelative(whenDraft);
    if (!rel) {
      showNotice("先选择日期和时间再排期", true);
      return;
    }
    onScheduleChange(
      todo.id,
      rel.dateOffset,
      rel.start,
      todo.minutes ? rel.start + todo.minutes / 60 : undefined,
    );
    showNotice(`已安排「${todo.title}」到 ${whenDraft.replace("T", " ")}`);
  };

  // 已排期日程改期（2026-11-10 编辑区补齐）：日期药丸改选后经操作行「改期」提交，
  // 平移语义——保时长（end-start 原样平移，与日历拖拽同式）走 onScheduleChange
  // 同一条写回链路（乐观更新 + PATCH + widget 同步全继承）；改时长走耗时档位另路
  const applyReschedule = (todo: Task) => {
    if (!isScheduled(todo)) return;
    const rel = manualPickToRelative(whenDraft);
    if (!rel) {
      showNotice("先选择日期和时间再改期", true);
      return;
    }
    const dur = todo.end !== undefined ? todo.end - todo.start : undefined;
    if (rel.dateOffset === todo.dateOffset && rel.start === todo.start) {
      showNotice("未修改排期时间");
      return;
    }
    onScheduleChange(
      todo.id,
      rel.dateOffset,
      rel.start,
      dur !== undefined ? rel.start + dur : undefined,
    );
    showNotice(`已将「${todo.title}」改期到 ${whenDraft.replace("T", " ")}`);
  };

  // 重复系列执行时刻改点（2026-11-10 问题 2）：只改时刻——dateOffset 基准日与
  // 星期规则不动（改天走重复面板圆钮、整体挪移走日历实例拖拽），end 随时长平移；
  // 全系列生效（列表本就是系列语义，同重复药丸 all 直发口径）
  const applySeriesTime = (todo: Task, hhmm: string) => {
    if (!isScheduled(todo)) return;
    const [h, m] = hhmm.split(":").map(Number);
    const newStart = h + m / 60;
    if (newStart === todo.start) {
      showNotice("未修改执行时间");
      return;
    }
    const dur = todo.end !== undefined ? todo.end - todo.start : undefined;
    onScheduleChange(
      todo.id,
      todo.dateOffset,
      newStart,
      dur !== undefined ? newStart + dur : undefined,
    );
    showNotice(`已将「${todo.title}」执行时间改到 ${hhmm}`);
  };

  // 搜索定位（2026-11-06 搜索批）：App 递增 seq 触发——展开目标卡、滚入视口、
  // 短暂高亮。scrollIntoView 走 data-task-id 直查（切页刚挂载时任务已在 App 内存
  // state，首渲染即含目标卡，effect 时 DOM 已提交）；目标不可见（如收件箱页开关
  // 过滤）时静默无操作，用户再点一次同结果——可接受的小缝隙
  const [focusFlash, setFocusFlash] = useState<string | null>(null);
  // 历史耗时参考（Estimate Hint）：展开时按任务标题拉近 90 天同类已完成任务
  // 实际耗时均值；未填估时或已填估时与均值偏差 >25% 且样本 ≥2 时，在顶部元信息行
  // 以虚线浅靛胶囊展示，点击采纳写入草稿并可原地一键还原
  const [estHint, setEstHint] = useState<EstimateHintData | null>(null);
  const [estUndo, setEstUndo] = useState<EstimateUndoSnapshot | null>(null);
  useEffect(() => {
    setEstHint(null);
    setEstUndo(null);
    if (expandedId === null) return;
    const todo = tasks.find((t) => t.id === expandedId);
    if (!todo || isScheduled(todo)) return;
    let alive = true;
    fetchEstimateHint(todo.title)
      .then((h) => alive && setEstHint(h))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tasks 变化不重拉：展开时刻快照即可，下次展开自然刷新（同 title 口径）
  }, [expandedId]); // title 变更不重拉（编辑中提示跳变扰人）；下次展开自然刷新
  const focusFlashTimerRef = useRef<number | null>(null);
  const triggerFocusFlash = (id: string) => {
    setFocusFlash(id);
    if (focusFlashTimerRef.current !== null) {
      window.clearTimeout(focusFlashTimerRef.current);
    }
    focusFlashTimerRef.current = window.setTimeout(() => {
      setFocusFlash(null);
      focusFlashTimerRef.current = null;
    }, 1600);
    window.requestAnimationFrame(() => {
      document
        .querySelector(`[data-task-id="${id}"]`)
        ?.scrollIntoView({ block: "center" });
    });
  };

  useEffect(
    () => () => {
      if (focusFlashTimerRef.current !== null) {
        window.clearTimeout(focusFlashTimerRef.current);
      }
    },
    [],
  );

  // 已完成待办按需加载：仅在 showCompleted=true 时拉取首屏 50 条；
  // inbox 模式响应「所有待办」开关，project 模式固定按当前项目查且不受「已排期」开关影响
  const completedProjectId = mode === "project" ? project?.id : undefined;
  const completedInboxToggle = mode === "inbox" ? toggleOn : false;
  const completedScopeKey = buildCompletedScopeKey({
    mode,
    toggleOn: completedInboxToggle,
    projectId: completedProjectId,
  });

  useEffect(() => {
    if (!showCompleted) {
      loadedScopeKeyRef.current = null;
      completedLoadingRef.current = false;
      return;
    }
    const seq = ++completedReqSeqRef.current;
    if (mode === "project" && !completedProjectId) {
      loadedScopeKeyRef.current = completedScopeKey;
      completedLoadingRef.current = false;
      setCompleted(EMPTY_COMPLETED_STATE);
      return;
    }
    completedLoadingRef.current = true;
    setCompleted((prev) => ({
      ...prev,
      loading: true,
      loadingMore: false,
      error: null,
    }));
    if (!pendingDoneFocusIdRef.current) {
      setCompletedExpandedId(null);
    }
    const query = buildCompletedQueryParams(
      { mode, toggleOn: completedInboxToggle, projectId: completedProjectId },
      0,
    );
    fetchTasks(query)
      .then(async (apiRows) => {
        if (seq !== completedReqSeqRef.current) return;
        const nameById = buildProjectNameMap(projectsRef.current);
        const mapped = apiRows.map((t) => toFrontendTask(t, nameById));
        const page = applyCompletedPage([], mapped, 0);
        let finalItems = page.items;
        const pendingFocusId = pendingDoneFocusIdRef.current;
        if (pendingFocusId) {
          pendingDoneFocusIdRef.current = null;
          if (!finalItems.some((t) => t.id === pendingFocusId)) {
            const single = await fetchFocusedCompletedTodo(pendingFocusId, nameById);
            if (seq !== completedReqSeqRef.current) return;
            if (single) {
              finalItems = mergeFocusedCompletedTodo(finalItems, single);
            }
          }
          if (finalItems.some((t) => t.id === pendingFocusId)) {
            setCompletedExpandedId(pendingFocusId);
            triggerFocusFlash(pendingFocusId);
          }
        }
        loadedScopeKeyRef.current = completedScopeKey;
        completedLoadingRef.current = false;
        setCompleted({
          items: finalItems,
          offset: page.nextOffset,
          hasMore: page.hasMore,
          loading: false,
          loadingMore: false,
          error: null,
        });
      })
      .catch((e) => {
        if (seq !== completedReqSeqRef.current) return;
        completedLoadingRef.current = false;
        setCompleted((prev) => ({
          ...prev,
          loading: false,
          loadingMore: false,
          error: errDetail(e, "已完成待办加载失败"),
        }));
      });
  }, [
    showCompleted,
    mode,
    completedProjectId,
    completedInboxToggle,
    completedScopeKey,
    completedRetrySeq,
  ]);

  const loadMoreCompleted = () => {
    if (completed.loading || completed.loadingMore || !completed.hasMore) return;
    if (mode === "project" && !completedProjectId) return;
    const seq = completedReqSeqRef.current;
    const offset = completed.offset;
    setCompleted((prev) => ({ ...prev, loadingMore: true }));
    const query = buildCompletedQueryParams(
      { mode, toggleOn: completedInboxToggle, projectId: completedProjectId },
      offset,
    );
    fetchTasks(query)
      .then((apiRows) => {
        if (seq !== completedReqSeqRef.current) return;
        const nameById = buildProjectNameMap(projectsRef.current);
        const mapped = apiRows.map((t) => toFrontendTask(t, nameById));
        setCompleted((prev) => {
          const next = applyCompletedPage(prev.items, mapped, offset);
          return {
            ...prev,
            items: next.items,
            offset: next.nextOffset,
            hasMore: next.hasMore,
            loadingMore: false,
          };
        });
      })
      .catch((e) => {
        if (seq !== completedReqSeqRef.current) return;
        setCompleted((prev) => ({ ...prev, loadingMore: false }));
        showNotice(errDetail(e, "加载更多失败，请重试"), true);
      });
  };

  const uncompleteTodo = (todo: Task) => {
    setCompleted((prev) => {
      const next = removeCompletedItem(prev.items, prev.offset, todo.id);
      return { ...prev, items: next.items, offset: next.offset };
    });
    if (completedExpandedId === todo.id) setCompletedExpandedId(null);
    onUpdateTask(todo.id, { done: false });
    showNotice(`已恢复「${todo.title}」为待办`);
  };

  const deleteCompletedTodo = (todo: Task) => {
    setCompleted((prev) => {
      const next = removeCompletedItem(prev.items, prev.offset, todo.id);
      return { ...prev, items: next.items, offset: next.offset };
    });
    if (completedExpandedId === todo.id) setCompletedExpandedId(null);
    onDeleteTask(todo.id);
  };

  useEffect(() => {
    if (!focusTask) return;
    if (focusTask.done) {
      resetExpanded();
      // 未进入已完成视图、正在加载或刚切换归属范围时，统一交给首屏加载 effect 落盘后定位，防竞态覆盖
      if (
        !showCompleted ||
        completedLoadingRef.current ||
        loadedScopeKeyRef.current !== completedScopeKey
      ) {
        pendingDoneFocusIdRef.current = focusTask.id;
        if (!showCompleted) setShowCompleted(true);
        return;
      }
      if (completed.items.some((t) => t.id === focusTask.id)) {
        setCompletedExpandedId(focusTask.id);
        triggerFocusFlash(focusTask.id);
        return;
      }
      // 已在同范围已完成视图且目标早于当前已加载分页：按单条 ID 兜底并入
      const seq = completedReqSeqRef.current;
      const nameById = buildProjectNameMap(projectsRef.current);
      void fetchFocusedCompletedTodo(focusTask.id, nameById).then((mapped) => {
        if (seq !== completedReqSeqRef.current || !mapped) return;
        setCompleted((prev) => ({
          ...prev,
          items: mergeFocusedCompletedTodo(prev.items, mapped),
        }));
        setCompletedExpandedId(mapped.id);
        triggerFocusFlash(mapped.id);
      });
      return;
    }
    pendingDoneFocusIdRef.current = null;
    if (showCompleted) setShowCompleted(false);
    const target = tasks.find((t) => t.id === focusTask.id);
    if (target) {
      openCard(target);
    }
    triggerFocusFlash(focusTask.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTask?.seq]);

  let list: Task[];
  if (mode === "project") {
    // "已排期"开关只放行今天及以后的排期（dateOffset 相对当天）：过期任务去日历翻过去日期回看，列表长度天然有界；
    // 重复任务例外放行——基准日多在过去但系列今天起仍发生，一条规则一条记录不破坏长度有界，
    // 但 UNTIL 截断后的死系列不放行（seriesAlive，日历 occursOn 已天然隐藏，此处补列表侧）
    const mine = tasks.filter(
      (t) =>
        t.project === project?.name &&
        // 未排期且已完成：从列表隐藏（完成 ≠ 删除，数据仍在——撤销/日历历史不受影响）
        !(t.done && !isScheduled(t)) &&
        (!isScheduled(t) ||
          (toggleValue &&
            (t.recurrence !== undefined ? seriesAlive(t) : t.dateOffset >= 0))),
    );
    // 未排期在前（需行动优先），已排期按 dateOffset+start 升序垫后（近 → 远）——
    // 已排期是时间承诺，两种排序下恒保持时间序；未排期组按待办手动序（开启优先级时主序高→低，同级按手动序）
    list = mine.sort((a, b) => {
      if (isScheduled(a) !== isScheduled(b)) return isScheduled(a) ? 1 : -1;
      if (isScheduled(a) && isScheduled(b))
        return a.dateOffset - b.dateOffset || a.start - b.start;
      if (byPriority) {
        const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (pDiff !== 0) return pDiff;
      }
      return compareManualOrder(a, b);
    });
    list = applyInboxQuickFilter(list, quickFilter);
  } else {
    // 收件箱模式与桌面小部件收件箱页共源筛选与排序（selectInboxTodos）
    list = selectInboxTodos(tasks, {
      includeProject: toggleOn,
      quickFilter,
      byPriority,
    });
  }
  // 当前可见的未排期未完成待办子集（用于拖拽重排边界解析，已排期与已完成段不参与）
  const unscheduledVisible = list.filter((t) => !isScheduled(t) && !t.done);

  const filteredEmpty =
    mode === "inbox" &&
    !toggleOn &&
    quickFilter === "all" &&
    list.length === 0 &&
    tasks.some((t) => !isScheduled(t) && !t.done && t.project);
  const quickFilterEmpty = quickFilter !== "all" && list.length === 0;

  return (
    <section className="inbox" style={style}>
      <header className="inbox-header">
        <div className="inbox-title">
          <div
            className="inbox-title-icon"
            style={
              mode === "project" && project?.color
                ? {
                    background: `color-mix(in srgb, ${project.color} 16%, transparent)`,
                    color: project.color,
                  }
                : undefined
            }
          >
            {mode === "project" ? (
              <Folder size={15} strokeWidth={2} />
            ) : (
              <Inbox size={15} strokeWidth={2} />
            )}
          </div>
          <span className="inbox-title-text">
            {mode === "project" ? project?.name : "收件箱"}
          </span>
        </div>

        <div className="inbox-header-actions">
          <button
            type="button"
            className={`inbox-sort${!showCompleted && byPriority ? " on" : ""}`}
            title={sortButtonTitle(byPriority, showCompleted)}
            aria-label={sortButtonAriaLabel(byPriority)}
            aria-pressed={!showCompleted && byPriority}
            disabled={showCompleted}
            onClick={toggleByPriority}
          >
            <ArrowUpDown size={16} strokeWidth={2} />
          </button>
          <div className="inbox-toggle-group">
            <span className="inbox-toggle-label">
              {mode === "inbox" ? "所有待办" : "已排期"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={toggleValue}
              aria-label={mode === "inbox" ? "所有待办" : "已排期"}
              className={`inbox-toggle${toggleValue ? " on" : ""}`}
              onClick={() =>
                mode === "project" && onProjectToggleChange
                  ? onProjectToggleChange(!toggleValue)
                  : setToggleOn((v) => !v)
              }
            />
          </div>
          <span className="inbox-header-divider" />
          <button
            type="button"
            className="inbox-collapse"
            onClick={onCollapse}
            aria-label={mode === "project" ? "折叠项目面板" : "折叠收件箱面板"}
          >
            <PanelRightClose size={18} strokeWidth={2} />
          </button>
        </div>
      </header>

      <div className="inbox-main">
        <div className="inbox-quick-filters" role="group" aria-label="快捷筛选">
          {(
            [
              ["all", "全部"],
              ["high", "高优"],
              ["short", "≤30m"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={!showCompleted && quickFilter === id}
              className={`inbox-filter-pill${!showCompleted && quickFilter === id ? " active" : ""}`}
              onClick={() => {
                setShowCompleted(false);
                setQuickFilter(id);
              }}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={showCompleted}
            className={`inbox-filter-pill completed${showCompleted ? " active" : ""}`}
            onClick={() => {
              if (!showCompleted) {
                resetExpanded();
                setShowCompleted(true);
              }
            }}
          >
            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
            <span>已完成</span>
          </button>
        </div>
        {showCompleted ? (
          <div
            className="inbox-list"
            role="listbox"
            aria-label={mode === "project" ? "项目已完成待办列表" : "收件箱已完成待办列表"}
          >
            {completed.loading ? (
              <p className="inbox-empty">加载中…</p>
            ) : completed.error ? (
              <EmptyState
                compact
                tone="error"
                title="已完成待办加载失败"
                description={completed.error}
                action={{
                  label: "重试",
                  onClick: () => setCompletedRetrySeq((n) => n + 1),
                }}
              />
            ) : completed.items.length === 0 ? (
              <EmptyState
                compact
                icon={<Check size={22} strokeWidth={1.6} />}
                title="暂无已完成待办"
                description={
                  mode === "inbox" && !toggleOn
                    ? "当前仅展示未归属项目的已完成待办"
                    : "勾选完成的未排期待办会出现在这里"
                }
                action={
                  mode === "inbox" && !toggleOn
                    ? { label: "显示所有待办", onClick: () => setToggleOn(true) }
                    : undefined
                }
              />
            ) : (
              <>
                {completed.items.map((todo) => (
                  <CompletedTodoCard
                    key={todo.id}
                    todo={todo}
                    mode={mode}
                    project={
                      mode === "inbox" && todo.project
                        ? projects.find((p) => p.name === todo.project)
                        : undefined
                    }
                    expanded={completedExpandedId === todo.id}
                    focusFlash={focusFlash === todo.id}
                    onToggleExpand={(id) =>
                      setCompletedExpandedId((cur) => (cur === id ? null : id))
                    }
                    onUncomplete={uncompleteTodo}
                    onDelete={deleteCompletedTodo}
                  />
                ))}
                {completed.hasMore ? (
                  <button
                    type="button"
                    className="inbox-load-more"
                    disabled={completed.loadingMore}
                    onClick={loadMoreCompleted}
                  >
                    {completed.loadingMore ? "加载中…" : "加载更多"}
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : (
        <div
          className="inbox-list"
          role="listbox"
          aria-label={mode === "project" ? "项目任务列表" : "收件箱待办列表"}
          aria-activedescendant={kbFocusId ? `inbox-item-${kbFocusId}` : undefined}
          tabIndex={0}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropIndicator(null);
            }
          }}
          onKeyDown={(e) =>
            handleListKeyDown(list, e, {
              onFocus: (next) => {
                document
                  .querySelector(`.inbox-todo[data-task-id="${next.id}"]`)
                  ?.scrollIntoView({ block: "nearest" });
              },
              onComplete: completeTodo,
              onAutoSchedule: (cur) => void runAutoSchedule(cur),
              onDelete: (cur) => {
                const delBtn = document.querySelector<HTMLButtonElement>(
                  `.inbox-todo[data-task-id="${cur.id}"] .inbox-todo-icon.del`,
                );
                delBtn?.click();
              },
            })
          }
        >
          {loadError ? (
            <EmptyState
              compact
              tone="error"
              title="待办加载失败"
              description={loadError}
              action={onRetry ? { label: "重试", onClick: onRetry } : undefined}
            />
          ) : list.length === 0 ? (
            <EmptyState
              compact
              icon={<Inbox size={22} strokeWidth={1.6} />}
              title={
                quickFilterEmpty
                  ? "无匹配待办"
                  : filteredEmpty
                    ? "项目待办已隐藏"
                    : mode === "inbox"
                      ? "收件箱是空的"
                      : "暂无项目任务"
              }
              description={
                quickFilterEmpty
                  ? "可切换或重置筛选条件"
                  : filteredEmpty
                    ? "当前仅显示未归属项目的待办"
                    : mode === "inbox"
                      ? "随手记一条，或去数据源查看建议"
                      : "添加项目待办，或直接拖入日历"
              }
              action={
                quickFilterEmpty
                  ? { label: "重置筛选", onClick: () => setQuickFilter("all") }
                  : filteredEmpty
                    ? { label: "显示全部", onClick: () => setToggleOn(true) }
                    : mode === "inbox" && onQuickAdd
                      ? { label: "快速添加", onClick: onQuickAdd }
                      : undefined
              }
              secondaryAction={
                !quickFilterEmpty && mode === "inbox" && onOpenData
                  ? { label: "查看数据源", onClick: onOpenData }
                  : undefined
              }
            />
          ) : (
            list.map((todo) => {
              const scheduled = isScheduled(todo);
              const expanded = expandedId === todo.id;
              // 编辑态（展开编辑区或标题编辑中）整卡禁拖：卡内选文本/输入不再误触发原生拖拽
              const editActive = expanded || editingId === todo.id;
              // 项目标识仅在收件箱页显示（"所有待办"混排时区分归属；项目页整列同项目，头部已标识）
              const proj =
                mode === "inbox" && todo.project
                  ? projects.find((p) => p.name === todo.project)
                  : undefined;
              const stalled = !todo.done && (todo.rescheduleCount ?? 0) >= 3;
              const hasChecklist = Boolean(todo.checklist && todo.checklist.length > 0);
              const displayDuration =
                expanded && draft && !scheduled ? draft.duration : todo.duration;
              const estChip = resolveEstimateChipState({
                scheduled,
                expanded,
                draft,
                hint: estHint,
                undo: estUndo,
              });
              const hasMeta = Boolean(
                displayDuration ||
                  scheduled ||
                  proj ||
                  stalled ||
                  hasChecklist ||
                  estChip.kind !== "none",
              );
              // 操作按钮组双形态（2026-10-26 三次修订）：非展开卡 = 卡右下角悬浮
              //（hover/focus 显隐）；展开卡 = 编辑区底部静态行——原悬浮态四钮
              //（宽约 104px）叠压日期+重复行尾部、且行宽让位参差，行内化后内容
              // 行全宽统一（第 3 点）、按钮恒可见。手动排期仅行内版渲染（悬浮版
              // 无展开态可选日期，灰钮无意义）
              const renderActions = (inline: boolean) => (
                <>
                  {/* 手动排期（行内版第一位，四次修订排序：手动 → 智能 → 删除
                      → 展开；已排期卡为 改期 → 删除 → 展开）：选了日期（行内版即
                      展开态）才可用；提交走 applyManualWhen——与拖拽/日期行
                      Enter 同链路 */}
                  {inline && !scheduled && (
                    <button
                      type="button"
                      className={
                        whenDraft
                          ? "copilot-prop-btn primary inbox-todo-when-confirm"
                          : "inbox-todo-icon"
                      }
                      aria-label="手动排期"
                      title={
                        whenDraft ? "确认排期" : "先选时间"
                      }
                      disabled={!whenDraft}
                      onClick={() => applyManualWhen(todo)}
                    >
                      <CalendarPlus size={14} strokeWidth={2} />
                      {whenDraft && <span>确认排期</span>}
                    </button>
                  )}
                  {inline && scheduled && !todo.recurrence && (() => {
                    const dirty = Boolean(whenDraft && whenDraft !== scheduledPickValue(todo));
                    return (
                      <button
                        type="button"
                        className={
                          dirty
                            ? "copilot-prop-btn primary inbox-todo-when-confirm"
                            : "inbox-todo-icon"
                        }
                        aria-label="改期"
                        title={
                          whenDraft ? "确认改期" : "先选时间"
                        }
                        disabled={!whenDraft}
                        onClick={() => applyReschedule(todo)}
                      >
                        <CalendarSync size={14} strokeWidth={2} />
                        {dirty && <span>确认改期</span>}
                      </button>
                    );
                  })()}
                  {inline && scheduled && todo.recurrence && (
                    <button
                      type="button"
                      className="inbox-todo-icon"
                      aria-label="改时间"
                      title="改全系列时间"
                      disabled={!timeDraft}
                      onClick={() => applySeriesTime(todo, timeDraft)}
                    >
                      <CalendarSync size={14} strokeWidth={2} />
                    </button>
                  )}
                  {/* 一键智能安排（统一排期引擎，收件箱/项目页未排期卡同享——
                      2026-11-11 统一批放开项目页）：规则层找空档直落日历（毫秒级）；
                      无空档 422 / 已排期 409 文案进底部提示条。多任务批量排期走对话
                      （见 footer 引导） */}
                  {!scheduled && (
                    <button
                      type="button"
                      className="inbox-todo-icon"
                      aria-label="智能安排"
                      title="智能安排"
                      disabled={isCardBusy("auto", todo.id)}
                      onClick={() => void runAutoSchedule(todo)}
                    >
                      <CalendarClock
                        size={14}
                        strokeWidth={2}
                        className={
                          isCardBusy("auto", todo.id) ? "inbox-spin" : undefined
                        }
                      />
                    </button>
                  )}
                  {/* 手动任务拆解（ADR-0002）：未完成非重复/非例外单次任务均可一键发起 AI 拆解，
                      触发后展开右栏日程助手并渲染画布幽灵预览 */}
                  {!todo.done && !todo.recurrence && !todo.isException && onSplitTask && (
                    <button
                      type="button"
                      className="inbox-todo-icon"
                      aria-label="拆解任务"
                      title="AI 拆解"
                      disabled={isCardBusy("split", todo.id)}
                      onClick={() => {
                        void runCardLocked("split", todo.id, () =>
                          onSplitTask(todo.id).catch((e) =>
                            showNotice(
                              errDetail(e, "拆解失败，请重试"),
                              true,
                            ),
                          ),
                        );
                      }}
                    >
                      <ListTree
                        size={14}
                        strokeWidth={2}
                        className={
                          isCardBusy("split", todo.id) ? "inbox-spin" : undefined
                        }
                      />
                    </button>
                  )}
                  {/* 删除待办：二次确认气泡（原删除逻辑移入 onConfirm）。列表是系列语义、
                      无具体实例，已排期的重复系列不提供"仅删本次"（那在日历实例卡上），
                      但文案提醒删的是整个系列；任务即删，属性草稿随之丢弃 */}
                  <ConfirmPopover
                    message={
                      isScheduled(todo) && todo.recurrence
                        ? "确认删除整个重复系列？"
                        : "确认删除？"
                    }
                    onConfirm={() => {
                      onDeleteTask(todo.id);
                      if (expanded) resetExpanded();
                    }}
                    buttonClass="inbox-todo-icon del"
                    buttonTitle="删除"
                    icon={<Trash2 size={14} strokeWidth={2} />}
                  />
                  <button
                    type="button"
                    className="inbox-todo-icon"
                    aria-label={expanded ? "收起" : "编辑"}
                    aria-expanded={expanded}
                    title={expanded ? "收起" : "编辑"}
                    onClick={() => toggleExpand(todo)}
                  >
                    <ChevronDown
                      size={14}
                      strokeWidth={2}
                      className={`inbox-todo-chevron${expanded ? " open" : ""}`}
                    />
                  </button>
                </>
              );
              const isDragging = draggingId === todo.id;
              const dropPos =
                dropIndicator?.targetId === todo.id
                  ? dropIndicator.position
                  : null;
              return (
                <div
                  key={todo.id}
                  id={`inbox-item-${todo.id}`}
                  role="option"
                  aria-selected={kbFocusId === todo.id}
                  className={`inbox-todo prio-${todo.priority}${scheduled && todo.recurrence ? " plain" : ""}${todo.done ? " done" : ""}${expanded ? " expanded" : ""}${!hasMeta && !expanded ? " slim" : ""}${focusFlash === todo.id ? " focus-flash" : ""}${kbFocusId === todo.id ? " kb-focus" : ""}${isDragging ? " dragging" : ""}${dropPos === "before" ? " drop-before" : ""}${dropPos === "after" ? " drop-after" : ""}`}
                  data-task-id={todo.id}
                  onClick={() => setKbFocusId(todo.id)}
                  /* 拖拽（2026-11-10 已排期单次行放开，与待办一致）：未排期全可拖
                     （列表内拖拽触发待办手动排序，拖往日历 = 首次排期，拖往侧栏 = 归属项目）；
                     已排期仅单次可拖（仅拖往日历保时长平移改期，不参与列表手动排序）；
                     已排期重复系列禁拖——列表行是系列语义，实例级改期走日历拖拽 */
                  draggable={!editActive && (!scheduled || !todo.recurrence)}
                  onDragStart={
                    scheduled && todo.recurrence
                      ? undefined
                      : (e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData(
                            TODO_MIME,
                            JSON.stringify({
                              id: todo.id,
                              title: todo.title,
                              // 已排期单次行：minutes 即时长（后端不变式 ≡ end-start），
                              // 落点 end = start + minutes/60 = 保时长平移改期
                              minutes: todo.minutes ?? null,
                            }),
                          );
                          if (!scheduled && !todo.done) {
                            draggingIdRef.current = todo.id;
                            setDraggingId(todo.id);
                          }
                        }
                  }
                  onDragOver={
                    !scheduled && !todo.done && onReorderTask
                      ? (e) => {
                          const draggedId = draggingIdRef.current;
                          if (!draggedId) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position: DropPosition =
                            e.clientY < rect.top + rect.height / 2
                              ? "before"
                              : "after";
                          const plan = resolveTodoReorder({
                            visibleTodos: unscheduledVisible,
                            draggedId,
                            targetId: todo.id,
                            position,
                            byPriority,
                          });
                          if (!plan) {
                            if (dropIndicator !== null) setDropIndicator(null);
                            return;
                          }
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (
                            dropIndicator?.targetId !== todo.id ||
                            dropIndicator.position !== position
                          ) {
                            setDropIndicator({ targetId: todo.id, position });
                          }
                        }
                      : undefined
                  }
                  onDrop={
                    !scheduled && !todo.done && onReorderTask
                      ? (e) => {
                          const draggedId = draggingIdRef.current;
                          if (!draggedId) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position: DropPosition =
                            e.clientY < rect.top + rect.height / 2
                              ? "before"
                              : "after";
                          const plan = resolveTodoReorder({
                            visibleTodos: unscheduledVisible,
                            draggedId,
                            targetId: todo.id,
                            position,
                            byPriority,
                          });
                          clearDragReorder();
                          if (!plan) return;
                          e.preventDefault();
                          e.stopPropagation();
                          onReorderTask(draggedId, plan);
                        }
                      : undefined
                  }
                  onDragEnd={clearDragReorder}
                >
                  {/* 行首完成钮（2026-11-10 已排期单次行补齐，与未排期一致）：
                      未完成单次行（未排期/已排期，含例外实体行——后端 recurrence
                      NULL 天然单次）= 空心圆钮点击完成；重复系列行（两种）= 同宽
                      占位（列表是系列语义无"标哪天"语境，后端整系列 done 422，实例
                      级完成走日历详情浮层 mode=this；直接消失会整卡左移，占位保
                      标题列对齐）；已完成已排期行 = 绿勾钮可点撤销（卡片保留在
                      列表，作 4 秒撤销窗外的恢复入口）；已完成未排期行被过滤
                      不可达，静态绿勾分支保守保留 */}
                  {todo.done ? (
                    scheduled ? (
                      <button
                        type="button"
                        className="inbox-todo-check on"
                        aria-label="撤销完成"
                        title="撤销完成"
                        onClick={() => onUpdateTask(todo.id, { done: false })}
                      >
                        <Check size={13} strokeWidth={2.5} />
                      </button>
                    ) : (
                      <Check
                        size={13}
                        strokeWidth={2.5}
                        className="inbox-todo-done-mark"
                      />
                    )
                  ) : todo.recurrence ? (
                    <span
                      className="inbox-todo-check-spacer"
                      aria-hidden="true"
                    />
                  ) : (
                    <button
                      type="button"
                      className="inbox-todo-check"
                      aria-label="标记完成"
                      title="标记完成"
                      onClick={() => completeTodo(todo)}
                    >
                      <Check size={11} strokeWidth={2.5} />
                    </button>
                  )}
                  {/* 手柄与 draggable 同条件（单次已排期行也有手柄，系列已排期无——
                      视觉区分可拖性） */}
                  {scheduled && todo.recurrence ? null : (
                    <GripVertical
                      size={14}
                      strokeWidth={2}
                      className="inbox-todo-grip"
                    />
                  )}
                  <div className="inbox-todo-body">
                    {editingId === todo.id ? (
                      <input
                        className="inbox-todo-title-input"
                        aria-label="待办标题"
                        value={titleDraft}
                        maxLength={TITLE_MAX_LEN}
                        autoFocus
                        onChange={(e) => setTitleDraft(e.target.value)}
                        onKeyDown={(e) => handleTitleKeyDown(todo, e)}
                        onBlur={() => handleTitleBlur(todo)}
                      />
                    ) : (
                      <p
                        className="inbox-todo-title"
                        title="双击编辑标题"
                        onDoubleClick={() => startTitleEdit(todo)}
                      >
                        {todo.title}
                      </p>
                    )}
                    {hasMeta ? (
                      <div className="inbox-todo-meta">
                        {stalled && (
                          <button
                            type="button"
                            className="inbox-todo-stalled"
                            disabled={!onIcebreakTask || isCardBusy("ice", todo.id)}
                            title={`推迟 ${todo.rescheduleCount} 次 · 15m 破冰`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void runIcebreak(todo);
                            }}
                          >
                            <Zap size={10} strokeWidth={2} />
                            {isCardBusy("ice", todo.id) ? "破冰中…" : `×${todo.rescheduleCount} 破冰`}
                          </button>
                        )}
                        {scheduled || displayDuration ? (
                          <>
                            <Clock size={13} strokeWidth={2} />
                            <span>
                              {scheduled ? scheduleText(todo) : displayDuration}
                            </span>
                          </>
                        ) : null}
                        {estChip.kind === "hint" && draft && (
                          <button
                            type="button"
                            className="inbox-est-chip"
                            title={estChip.tooltip}
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = applyEstimateHint(draft, estChip.avgMin);
                              setEstUndo(next.undo);
                              setDraft(next.draft);
                            }}
                          >
                            {estChip.mode === "fill" && (
                              <Clock size={11} strokeWidth={2} aria-hidden="true" />
                            )}
                            <span>{estChip.label}</span>
                          </button>
                        )}
                        {estChip.kind === "undo" && draft && estUndo && (
                          <button
                            type="button"
                            className="inbox-est-chip undo"
                            title={estChip.tooltip}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDraft(restoreEstimateHint(draft, estUndo));
                              setEstUndo(null);
                            }}
                          >
                            <RotateCcw size={10} strokeWidth={2} aria-hidden="true" />
                            <span>还原</span>
                          </button>
                        )}
                        {todo.checklist && todo.checklist.length > 0 ? (
                          <span className="inbox-todo-checklist-badge">
                            子任务 {todo.checklist.filter((c) => c.done).length}
                            /{todo.checklist.length}
                          </span>
                        ) : null}
                        {proj ? (
                          <span className="inbox-todo-project">
                            <i style={{ background: proj.color }} />
                            {proj.name}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {expanded && draft ? (
                      <div className="inbox-todo-edit">
                        <TaskNoteInput
                          value={noteDraft}
                          autoFocus
                          onChange={setNoteDraft}
                          onBlur={() => {
                            const note = noteDraft.trim() || undefined;
                            if (note !== todo.note)
                              onUpdateTask(todo.id, { note });
                          }}
                        />
                        {/* 子任务清单（批 C）：勾选/删行/添加即时提交——全量替换语义，
                            收件箱编辑区无三问缓冲直发 */}
                        <SubtaskList
                          items={todo.checklist ?? []}
                          onChange={(rows) =>
                            onUpdateTask(todo.id, { checklist: rows })
                          }
                        />
                        {/* 任务属性行（共享 TaskAttrRow）：未排期读写草稿、再点可清空；
                            已排期耗时直发改时长（保日保起点改 end），优先级仍走草稿 */}
                        <TaskAttrRow
                          activeMinutes={
                            scheduled
                              ? todo.end !== undefined
                                ? Math.round((todo.end - todo.start) * 60)
                                : todo.minutes
                              : draft.minutes
                          }
                          priority={draft.priority}
                          onPickDuration={(p) => {
                            if (isScheduled(todo)) {
                              onScheduleChange(
                                todo.id,
                                todo.dateOffset,
                                todo.start,
                                todo.start + p.minutes / 60,
                              );
                              return;
                            }
                            const next = pickDurationPreset(draft, p);
                            setEstUndo(next.undo);
                            setDraft(next.draft);
                          }}
                          onPickPriority={(p) =>
                            setDraft({ ...draft, priority: p })
                          }
                        />
                        {/* 时间行（2026-10-26 五次修订）：重复在前、日期在后，CSS Grid
                            1fr 1fr 双列与属性行同一轨道模板——列边界数学强制对齐
                            （flex 平分受内容/wrap 干扰，无结构保证）；两药丸各自整钮
                            开合面板，面板移至 time-row 顶层独立轨道占满整行——曾嵌
                            列内：7×26px 星期圆钮 + 22px 缩进 ≈228px 超列宽 ~211px，
                            flex 默认 shrink 把圆钮压成椭圆（「变形 + 超右界」根因） */}
                        <div className="inbox-todo-time-row">
                          <RecurrenceTrigger
                            recurrence={draft.recurrence}
                            anchorOffset={todo.dateOffset}
                            open={recurrenceOpen}
                            disabled={todo.isException}
                            disabledLabel="单次例外"
                            title={
                              todo.isException
                                ? "单次例外，不可改重复"
                                : undefined
                            }
                            onToggle={() => {
                              setRecurrenceOpen((v) => !v);
                              setWhenOpen(false);
                              setTimeOpen(false);
                            }}
                          />
                          {!scheduled || !todo.recurrence ? (
                            <WhenPicker
                              value={whenDraft}
                              onChange={setWhenDraft}
                              open={whenOpen}
                              onOpenChange={(o) => {
                                setWhenOpen(o);
                                if (o) setRecurrenceOpen(false);
                              }}
                            />
                          ) : (
                            <WhenTimePicker
                              value={timeDraft}
                              open={timeOpen}
                              onOpenChange={(o) => {
                                setTimeOpen(o);
                                if (o) setRecurrenceOpen(false);
                              }}
                              onChange={setTimeDraft}
                            />
                          )}
                          {!todo.isException && (
                            <RecurrencePanel
                              recurrence={draft.recurrence}
                              anchorOffset={todo.dateOffset}
                              open={recurrenceOpen}
                              onClose={() => setRecurrenceOpen(false)}
                              onChange={(next) =>
                                setDraft({ ...draft, recurrence: next })
                              }
                            />
                          )}
                        </div>
                        {/* 展开卡操作行（编辑区底部静态，替代悬浮组——行宽统一
                            且不与内容行叠压） */}
                        <div className="inbox-todo-edit-actions">
                          {renderActions(true)}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  {/* 操作按钮组：非展开卡悬浮卡片右下角（展开卡由编辑区底部静态
                      操作行接替，按钮内容由 renderActions 单源供给） */}
                  {!expanded && (
                    <div className="inbox-todo-actions">
                      {renderActions(false)}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        )}
      </div>

      {/* 底部单一瞬时反馈槽位（合并排期定位与完成撤销） */}
      {notice && (
        <div
          className={`inbox-notice${notice.bad ? " bad" : ""}`}
          role="status"
        >
          <span>{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              className="inbox-notice-undo"
              onClick={() => {
                onUpdateTask(notice.undo!.taskId, { done: false });
                setNotice(null);
              }}
            >
              撤销
            </button>
          )}
          {notice.jumpIso && (
            <button
              type="button"
              className="inbox-notice-undo"
              onClick={() => {
                dispatchCanvasJump(notice.jumpIso!);
                setNotice(null);
              }}
            >
              定位
            </button>
          )}
        </div>
      )}

      <footer className="inbox-footer">
        {showCompleted ? (
          <>
            <Check size={13} strokeWidth={2} />
            <span>按完成时间倒序 · 点击卡片查看备注与清单</span>
          </>
        ) : (
          <>
            <Calendar size={13} strokeWidth={2} />
            <span>拖入日历排期 · 方向键 / Enter 导航</span>
          </>
        )}
      </footer>
    </section>
  );
}

// （ui-convergence 票 03）memo：条件挂载面板，外壳无关提交不再陪跑；tasks/项目
// 数据变化照常重渲染
export default memo(InboxPanel);
