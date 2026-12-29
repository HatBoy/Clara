// 桌面小部件窗口根组件：双 tab（收件箱 / 今日）的轻量独立窗口。
// 不跑完整 App——自带最小数据面 + 双窗同步（lib/sync.ts），
// 渲染层 100% 复用主窗共享组件与类族：QuickAdd、TaskEditControls、SubtaskList、
// WhenPicker、SeriesScopeAsk、ConfirmPopover、ScheduleCanvas 的节拍/泳道/刻度，
// 今日页时间轴引导层（精力轨道 / 透镜 / 午休 / 会议缓冲 TimelineGuides）、
// 专注熔断 FocusGuard、会议过载 DayOverloadBar 同样与主窗同一组件（两面一致）。
// 窗口位置与尺寸自管（localStorage 逻辑坐标与宽高），透明直透壁纸 + CSS tint。
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowUpDown,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Home,
  Inbox,
  ListTree,
  Pin,
  PinOff,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import {
  getCurrentWebviewWindow,
  WebviewWindow,
} from "@tauri-apps/api/webviewWindow";
import { availableMonitors, currentMonitor } from "@tauri-apps/api/window";
import { LogicalPosition, LogicalSize } from "@tauri-apps/api/dpi";
import {
  dateKeyOfOffset,
  isScheduled,
  occursOn,
  TITLE_MAX_LEN,
  type ScheduledTask,
  type Task,
} from "../data/tasks";
import {
  errDetail,
  fetchSettings,
  icebreakTask,
  manualPickToRelative,
  toFrontendSettings,
} from "../lib/api";
import { splitTask } from "../lib/ai";
import { applyTheme, DEFAULT_SETTINGS, type Settings } from "../lib/settings";
import { lunchWindow } from "../lib/scheduleStrategy";
import { notifyPeer, onPeerSync } from "../lib/sync";
import type { ParsedInput } from "../lib/syntax";
import { fetchWidgetVisible, hideWidgetPersisted, isTauri } from "../lib/tauri";
import * as taskStore from "../lib/taskStore";
import { TODO_MIME } from "../lib/dnd";
import {
  WIDGET_SORT_PREF_KEY,
  readSortByPriority,
  resolveTodoReorder,
  sortButtonAriaLabel,
  sortButtonTitle,
  writeSortByPriority,
  type DropPosition,
} from "../lib/todoSort";
import {
  selectInboxTodos,
  useTodoCardController,
  type InboxQuickFilter,
} from "../lib/useTodoCardController";
import ConfirmPopover from "../components/ConfirmPopover";
import { DayOverloadBar, useDayOverload } from "../components/DayOverloadBar";
import { FocusGuardNote, useFocusGuard } from "../components/FocusGuard";
import QuickAdd from "../components/QuickAdd";
import {
  allDaySpan,
  fmtTime,
  HOUR_HEIGHT,
  shortDayLabel,
  WEEKDAY_NAMES,
} from "../lib/scheduleTime";
import { useScheduleJump } from "../lib/useScheduleJump";
import { useNowFollow } from "../lib/useNowFollow";
import { dayLoad, LOAD_TEXT_SEP, loadTextSegments, loadTitle } from "../lib/scheduleLoad";
import {
  assignLanes,
  laneLeft,
  laneRight,
  renderHourMarks,
} from "../components/ScheduleCanvas";
import {
  LunchSuggestion,
  MeetingBuffers,
  TimelineGuides,
  useMeetingBuffers,
  useTimelineGuides,
} from "../components/TimelineGuides";
import ScheduleDetailPopover, {
  type DetailScopeMove,
  type ScheduleDetailPopoverHandle,
} from "../components/ScheduleDetailPopover";
import TimelineEventCardBody, {
  eventCardLabel,
  eventConflictTip,
} from "../components/TimelineEventCardBody";
import SeriesScopeAsk, {
  type SeriesScopeMode,
} from "../components/SeriesScopeAsk";
import SubtaskList from "../components/SubtaskList";
import {
  RecurrencePanel,
  RecurrenceTrigger,
  TaskAttrRow,
  TaskNoteInput,
} from "../components/TaskEditControls";
import WhenPicker from "../components/WhenPicker";

const WINDOW_W = 360;
const WINDOW_H = 540;
const MIN_W = 300;
const MIN_H = 420;
const EDGE_MARGIN = 16;
const POS_KEY = "clara:widget-pos";
const PIN_KEY = "clara:widget-pinned";
const DETAIL_W = 300;

type WidgetTab = "inbox" | "today";
type ResizeDir =
  | "North"
  | "South"
  | "East"
  | "West"
  | "NorthEast"
  | "NorthWest"
  | "SouthEast"
  | "SouthWest";

const RESIZE_EDGES: { cls: string; dir: ResizeDir }[] = [
  { cls: "n", dir: "North" },
  { cls: "s", dir: "South" },
  { cls: "e", dir: "East" },
  { cls: "w", dir: "West" },
  { cls: "ne", dir: "NorthEast" },
  { cls: "nw", dir: "NorthWest" },
  { cls: "se", dir: "SouthEast" },
  { cls: "sw", dir: "SouthWest" },
];

/** 桌面小部件收件箱快筛与排序栏（左侧快筛胶囊；右侧排序钮 + 「所有待办」开关，与主窗收件箱一致）。 */
export function WidgetInboxFilterBar({
  quickFilter,
  byPriority,
  includeProject,
  onSelectFilter,
  onToggleSort,
  onToggleAllTodos,
}: {
  quickFilter: InboxQuickFilter;
  byPriority: boolean;
  includeProject: boolean;
  onSelectFilter: (next: InboxQuickFilter) => void;
  onToggleSort: () => void;
  onToggleAllTodos: () => void;
}) {
  return (
    <div className="widget-filter-bar" role="group" aria-label="筛选">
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
          aria-pressed={quickFilter === id}
          className={`widget-filter-pill${quickFilter === id ? " on" : ""}`}
          onClick={() => onSelectFilter(id)}
        >
          {label}
        </button>
      ))}
      <div className="widget-filter-right">
        <button
          type="button"
          className={`inbox-sort${byPriority ? " on" : ""}`}
          title={sortButtonTitle(byPriority)}
          aria-label={sortButtonAriaLabel(byPriority)}
          aria-pressed={byPriority}
          onClick={onToggleSort}
        >
          <ArrowUpDown size={14} strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-pressed={includeProject}
          className={`widget-filter-pill${includeProject ? " on" : ""}`}
          onClick={onToggleAllTodos}
          title="显示已归属项目的未排期待办"
        >
          所有待办
        </button>
      </div>
    </div>
  );
}

const readSavedPinned = (): boolean => {
  try {
    return localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
};

const readSavedRect = (): {
  x: number;
  y: number;
  w: number;
  h: number;
} | null => {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as {
      x?: unknown;
      y?: unknown;
      w?: unknown;
      h?: unknown;
    };
    if (typeof v.x !== "number" || typeof v.y !== "number") return null;
    return {
      x: v.x,
      y: v.y,
      w: typeof v.w === "number" ? v.w : WINDOW_W,
      h: typeof v.h === "number" ? v.h : WINDOW_H,
    };
  } catch {
    return null;
  }
};

function WidgetWindow() {
  const [tab, setTab] = useState<WidgetTab>("inbox");
  const [onTop, setOnTop] = useState(readSavedPinned);
  const { tasks, projects } = taskStore.useTaskStore();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [reloadTick, setReloadTick] = useState(0);

  // —— 反馈提示条（完成撤销 / 排期成功 / 写失败恢复）——
  const [notice, setNotice] = useState<{
    text: string;
    bad?: boolean;
    undo?: { taskId: string };
  } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);
  const showNotice = (text: string, bad = false, undo?: { taskId: string }) =>
    setNotice({ text, bad, undo });

  // —— 收件箱筛选、排序与共享待办卡片编辑控制器 ——
  const [quickFilter, setQuickFilter] = useState<InboxQuickFilter>("all");
  const [includeProject, setIncludeProject] = useState(false);
  const [byPriority, setByPriority] = useState(() =>
    readSortByPriority(WIDGET_SORT_PREF_KEY),
  );
  const toggleByPriority = () => {
    setByPriority((prev) => {
      const next = !prev;
      writeSortByPriority(WIDGET_SORT_PREF_KEY, next);
      return next;
    });
  };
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

  const handleWriteError = (label: string, e: unknown) => {
    console.error(label, e);
    showNotice("保存失败，已恢复", true);
  };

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
    editingId,
    titleDraft,
    setTitleDraft,
    kbFocusId,
    setKbFocusId,
    closeExpanded,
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
    onUpdateTask: (taskId, patch) => {
      void taskStore.updateTaskFields(taskId, patch, {
        source: "widget",
        onError: handleWriteError,
      });
    },
  });

  // —— 今日日程详情浮层 ——
  // detail 为浮层锚点（任务 id + fixed 定位坐标 + 打开序号）；浮层本体是与主窗共享的 ScheduleDetailPopover
  //（状态机 / 关闭路由 / 焦点管理全在组件内，ADR-0003），今日页只管定位、按打开序号重挂与切 tab 强收
  const [detail, setDetail] = useState<{
    id: string;
    left: number;
    top: number;
    seq: number;
  } | null>(null);
  const [allDayExpanded, setAllDayExpanded] = useState(false);
  const [rangeTipExpanded, setRangeTipExpanded] = useState<{
    before: boolean;
    after: boolean;
  }>({ before: false, after: false });

  // —— 重复系列拖拽 / 浮层改期范围三问（与主窗同 DetailScopeMove 载荷） ——
  const [scopeAsk, setScopeAsk] = useState<{
    x: number;
    y: number;
    move: DetailScopeMove;
  } | null>(null);
  const detailRef = useRef<ScheduleDetailPopoverHandle>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // —— 数据拉取 ——
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      taskStore.reloadToday(),
      fetchSettings()
        .then((apiSettings) => {
          if (!cancelled) setSettings(toFrontendSettings(apiSettings));
        })
        .catch((e) => console.error("小部件加载设置失败", e)),
    ]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  // 主题跟随
  useEffect(() => {
    applyTheme(settings.themeMode);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(settings.themeMode);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings.themeMode]);

  // 小部件透明度注入
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--widget-transparency",
      String(settings.widgetTransparency / 100),
    );
  }, [settings.widgetTransparency]);

  // now tick
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(new Date());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // 双窗同步监听
  useEffect(() => {
    let unlisten: () => void = () => {};
    let disposed = false;
    onPeerSync((payload) => {
      if (payload.kind === "settings") {
        setSettings(payload.settings);
      } else if (payload.kind === "reload") {
        setReloadTick((t) => t + 1);
        taskStore.reloadToday();
      } else {
        taskStore.applyPeer(payload);
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten();
    };
  }, []);

  // 窗口几何与显隐恢复
  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWebviewWindow();
    let unlistenMoved: (() => void) | null = null;
    let unlistenResized: (() => void) | null = null;
    let timer: number | undefined;
    let disposed = false;
    (async () => {
      try {
        const mon = await currentMonitor();
        if (!mon) return;
        const rects = (await availableMonitors()).map((m) => ({
          x: m.position.x / m.scaleFactor,
          y: m.position.y / m.scaleFactor,
          w: m.size.width / m.scaleFactor,
          h: m.size.height / m.scaleFactor,
        }));
        const saved = readSavedRect();
        const fits =
          saved !== null &&
          rects.some(
            (r) =>
              saved.x < r.x + r.w &&
              saved.x + saved.w > r.x &&
              saved.y < r.y + r.h &&
              saved.y + saved.h > r.y,
          );
        const sf = mon.scaleFactor;
        const wx = mon.workArea.position.x / sf;
        const wy = mon.workArea.position.y / sf;
        const ww = mon.workArea.size.width / sf;
        const wh = mon.workArea.size.height / sf;
        const pos = fits
          ? saved
          : {
              x: Math.round(wx + ww - WINDOW_W - EDGE_MARGIN),
              y: Math.round(wy + EDGE_MARGIN),
            };
        const size = fits
          ? {
              w: Math.min(Math.max(saved.w, MIN_W), Math.round(ww)),
              h: Math.min(Math.max(saved.h, MIN_H), Math.round(wh)),
            }
          : { w: WINDOW_W, h: WINDOW_H };
        await win.setPosition(new LogicalPosition(pos.x, pos.y));
        await win.setSize(new LogicalSize(size.w, size.h));
        const save = () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            void (async () => {
              try {
                const [p, sz, s] = await Promise.all([
                  win.outerPosition(),
                  win.outerSize(),
                  win.scaleFactor(),
                ]);
                localStorage.setItem(
                  POS_KEY,
                  JSON.stringify({
                    x: Math.round(p.x / s),
                    y: Math.round(p.y / s),
                    w: Math.round(sz.width / s),
                    h: Math.round(sz.height / s),
                  }),
                );
              } catch {
                // 忽略
              }
            })();
          }, 300);
        };
        unlistenMoved = await win.onMoved(save);
        unlistenResized = await win.onResized(save);
        if (disposed) {
          unlistenMoved();
          unlistenResized();
        }
      } catch {
        // 定位失败静默
      } finally {
        try {
          if (await fetchWidgetVisible()) await win.show();
        } catch {
          // 忽略
        }
      }
    })();
    return () => {
      disposed = true;
      unlistenMoved?.();
      unlistenResized?.();
      window.clearTimeout(timer);
    };
  }, []);

  // 置顶记忆恢复
  useEffect(() => {
    if (!isTauri() || !onTop) return;
    void getCurrentWebviewWindow()
      .setAlwaysOnTop(true)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // —— 派生：今日日程 ——
  const START = settings.dayStart;
  const END = settings.dayEnd;
  const WORK_HOURS = settings.workHours;
  const hours = Array.from(
    { length: Math.floor(END) - Math.ceil(START) + 1 },
    (_, i) => Math.ceil(START) + i,
  );
  const y = (hour: number) => (hour - START) * HOUR_HEIGHT;
  const axisHeight = (END - START) * HOUR_HEIGHT;
  const nowTop = (now.getHours() + now.getMinutes() / 60 - START) * HOUR_HEIGHT;
  const nowLabel = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const todayDateText = `${now.getMonth() + 1}/${now.getDate()} 周${WEEKDAY_NAMES[now.getDay()]}`;
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const isPastEvent = (endHour: number) =>
    todayStart + endHour * 3_600_000 <= now.getTime();

  const todayAllEvents: ScheduledTask[] = [];
  const todayAllDayEvents: ScheduledTask[] = [];
  for (const t of tasks) {
    if (!isScheduled(t)) continue;
    if (t.allDay) {
      const hit = t.recurrence
        ? occursOn(t, 0)
        : t.dateOffset <= 0 && 0 < t.dateOffset + allDaySpan(t);
      if (hit) todayAllDayEvents.push(t.dateOffset === 0 ? t : { ...t, dateOffset: 0 });
    } else if (occursOn(t, 0)) {
      todayAllEvents.push(t.dateOffset === 0 ? t : { ...t, dateOffset: 0 });
    }
  }
  const todayInRange: ScheduledTask[] = [];
  const beforeRangeEvents: ScheduledTask[] = [];
  const afterRangeEvents: ScheduledTask[] = [];
  for (const e of todayAllEvents) {
    const end = e.end ?? e.start + 1;
    if (end <= START) beforeRangeEvents.push(e);
    else if (e.start >= END) afterRangeEvents.push(e);
    else todayInRange.push(e);
  }
  // 午休建议块参与泳道分列（与主窗同式：重叠日程并排，午休关闭时不占列）
  const lunch = lunchWindow(settings);
  const lanes = assignLanes([...(lunch ? [lunch] : []), ...todayInRange]);
  const lunchLane = lunch ? lanes.get(lunch) : undefined;
  const todayCount = todayAllEvents.length + todayAllDayEvents.length;

  // 负载口径与文案 = lib/scheduleLoad（与主窗日程头部同一份：分段进度条 + 「高优 · 共 · 超载」文本，省去「N个日程」——tab 徽标已计数）
  const { prioHours, loadTotal, loadRate, loadDenom } = dayLoad(
    todayAllEvents,
    WORK_HOURS,
  );

  // —— 时间轴引导层（与主窗同源 hook / 组件，两面一致）：生物钟精力轨道 + 记忆红线透镜、
  // 会议缓冲虚拟块（隐藏集 localStorage 与主窗共键）、会议过载检测（签名只随日程变）——
  const { energyRail, peakRail, lensesFor } = useTimelineGuides(
    settings,
    START,
    END,
  );
  const todayLenses = lensesFor(new Date(todayStart), 0);
  const { blocksFor: virtualBlocksFor, hideBuffer } = useMeetingBuffers(
    settings.meetingBufferEnabled,
  );
  const todayVirtualBlocks = virtualBlocksFor(todayAllEvents, 0);
  const todaySig = todayAllEvents
    .map((e) => `${e.id}:${e.title}:${e.start}:${e.end ?? ""}:${e.done ? 1 : 0}`)
    .join("|");
  const { chain: overloadChain, dismiss: dismissOverload } = useDayOverload(
    tab === "today",
    dateKeyOfOffset(0),
    todaySig,
  );

  // —— 派生：收件箱列表（与主窗 InboxPanel 收件箱模式共源筛选与排序） ——
  const rawInboxList = selectInboxTodos(tasks, {
    includeProject,
    quickFilter: "all",
    byPriority: false,
  });
  const inboxList = selectInboxTodos(tasks, {
    includeProject,
    quickFilter,
    byPriority,
  });

  // —— 写 handler（统一收归 taskStore 写命令）——
  const handleCreateTask = (draftInput: ParsedInput) =>
    taskStore.createTaskFromInput(draftInput, { source: "widget" });

  const handleScheduleChange = (
    taskId: string,
    dateOffset: number,
    start: number,
    end: number | undefined,
    opts?: { mode: "this" | "following"; date: string },
  ) => {
    void taskStore.scheduleTask(taskId, dateOffset, start, end, {
      source: "widget",
      series: opts,
      onError: handleWriteError,
    });
  };

  const handleUpdateTask = (
    taskId: string,
    patch: Partial<Task>,
    opts?: { mode: "this" | "following" | "all"; date: string },
  ) => {
    void taskStore.updateTaskFields(taskId, patch, {
      source: "widget",
      series: opts,
      onError: handleWriteError,
    });
  };

  const handleReorderTask = (
    taskId: string,
    params: {
      beforeId: string | null;
      afterId: string | null;
      optimisticSortOrder: number;
    },
  ) => {
    void taskStore.reorderTodo(taskId, params, {
      source: "widget",
      onError: handleWriteError,
    });
  };

  const handleDeleteTask = (
    taskId: string,
    opts?: { mode: "this" | "following" | "all"; date: string },
  ) => {
    void taskStore.deleteTaskById(taskId, {
      source: "widget",
      series: opts,
      onError: handleWriteError,
    });
  };

  const completeTodo = (todo: Task) => {
    handleUpdateTask(todo.id, { done: true });
    showNotice(`已完成「${todo.title}」`, false, { taskId: todo.id });
  };

  const runAutoSchedule = (todo: Task) =>
    runCardLocked("auto", todo.id, async () => {
      try {
        const frontend = await taskStore.autoScheduleTaskById(todo.id, {
          source: "widget",
        });
        if (isScheduled(frontend)) {
          showNotice(`已排入 ${shortDayLabel(frontend.dateOffset)} ${fmtTime(frontend.start)}`);
        } else {
          showNotice("已安排");
        }
      } catch (e) {
        showNotice(errDetail(e, "安排失败，请重试"), true);
      }
    });

  // Tauri 下拆解委派主窗（草案结果面只在主窗助手面板）：通知主窗 + 拉起主窗口；焦点转移触发
  // 今日页浮层 blur 收起。待办卡与详情浮层共用
  const delegateSplit = async (taskId: string) => {
    notifyPeer("widget", { kind: "split", taskId });
    await openMain();
    showNotice("已转到主界面拆解");
  };

  const runSplitTask = async (todo: Task) => {
    if (isTauri()) {
      await delegateSplit(todo.id);
      return;
    }
    await runCardLocked("split", todo.id, async () => {
      try {
        await splitTask(todo.id);
        showNotice("已生成拆解草案");
      } catch (e) {
        showNotice(errDetail(e, "拆解失败，请重试"), true);
      }
    });
  };

  // 详情浮层拆解：Tauri 委派主窗；纯浏览器 dev 直调（失败由浮层底栏提示）
  const splitFromDetail = async (taskId: string) => {
    if (isTauri()) {
      await delegateSplit(taskId);
      return;
    }
    await splitTask(taskId);
    showNotice("已生成拆解草案");
  };

  // 详情浮层破冰：直调既有 icebreak API → 本地 upsert + 通知主窗 → 重拉今日 → 按落位提示
  //（零 LLM 规则找槽：今日预算已满时块落收件箱，通知不得谎称「已排」）；无主页面那种跳转到
  // 破冰块的动作（小部件无画布跳转语义）；失败提示后原样抛出，浮层保持打开
  const runIcebreak = async (taskId: string): Promise<Task> => {
    try {
      const created = await icebreakTask(taskId);
      const frontend = taskStore.mapApiTask(created);
      taskStore.upsertTasks([frontend]);
      notifyPeer("widget", { kind: "upsert", tasks: [frontend] });
      taskStore.reloadToday();
      showNotice(isScheduled(frontend) ? "已排 15 分钟" : "已加入收件箱");
      return frontend;
    } catch (e) {
      showNotice(errDetail(e, "安排失败，请重试"), true);
      throw e;
    }
  };

  const applyManualWhen = (todo: Task) => {
    const rel = manualPickToRelative(whenDraft);
    if (!rel) {
      showNotice("先选择日期和时间", true);
      return;
    }
    handleScheduleChange(
      todo.id,
      rel.dateOffset,
      rel.start,
      todo.minutes ? rel.start + todo.minutes / 60 : undefined,
    );
    showNotice(`已排入 ${whenDraft.replace("T", " ")}`);
    setWhenOpen(false);
    setWhenDraft("");
  };

  // —— 今日详情浮层 ——
  const detailTask = detail
    ? [...todayAllEvents, ...todayAllDayEvents].find((ev) => ev.id === detail.id)
    : undefined;
  const openDetail = (id: string, rect: DOMRect) => {
    const task = [...todayAllEvents, ...todayAllDayEvents].find(
      (ev) => ev.id === id,
    );
    if (!task) return;
    const left = Math.max(
      8,
      Math.min(rect.right + 8, window.innerWidth - DETAIL_W - 8),
    );
    const top = Math.min(
      Math.max(rect.top, 12),
      Math.max(window.innerHeight - 12 - 380, 12),
    );
    // seq 随上一次打开递增（浮层开着再开别的卡 = 新 key 重挂，草稿全部复位）
    setDetail((prev) => ({ id, left, top, seq: (prev?.seq ?? 0) + 1 }));
  };

  // —— 卡片拖拽/拉伸 + 冲突检测 ——
  const [drag, setDrag] = useState<{
    eventId: string;
    mode: "move" | "resize";
    start: number;
    end: number;
  } | null>(null);
  const dragBaseRef = useRef<{
    mode: "move" | "resize";
    pointerX0: number;
    pointerY0: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const dragConflicts = useMemo(() => {
    if (!drag) return [];
    return todayAllEvents.filter((t) => {
      if (t.id === drag.eventId) return false;
      const tEnd = t.end ?? t.start + 1;
      return drag.start < tEnd && t.start < drag.end;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, tasks]);

  // 专注块熔断（与主窗同源 useFocusGuard）：拖拽期预览提示 + 松手后 8 秒胶囊；
  // 小部件只呈现今天，起始日 / 落点日恒为今天
  const focus = useFocusGuard(drag, dragBaseRef, 0, 0);

  // 定位链 = 与主窗画布同一 hook（滚到录入时刻 + 新卡 2.5s 脉冲）。收件箱页带今天日期录入要经
  // QuickAdd.onJumpDate 切回今日才有时间轴可滚：先记待定位项，今日页挂载 effect 优先消费（主窗
  // 月 → 日待滚动同款）
  const { jumpTo, highlightedTaskId } = useScheduleJump(scrollRef, START);
  const pendingJumpRef = useRef<{ startHour: number; id: string } | null>(null);
  // 「现在」线跟随（与主窗同一 hook）：今日 tab 激活即红线落在视口 30% 并随分钟对齐、窗口尺寸变化时按当前视口重算；手动滚离暂停，
  // 切回今日 tab / 跨日（日期键变化）重新跟随
  useNowFollow(scrollRef, START, tab === "today", dateKeyOfOffset(0));

  // 两处挂载点（收件箱页 / 今日页）共用的快捷录入提交后处理：建任务 → 定位链（只对今天的录入：今日页直接跳、
  // 收件箱页记待定位项；非今日日期无处可跳，只提示）→ 专注熔断（与主窗同一条 checkCreated、同宽）→ 裸输入 /
  // 非今日日期两种提示。输入框保持聚焦、不切页；切页只由 QuickAdd 的 onJumpDate（带今天日期）决定
  const handleQuickAddCreate = async (draft: ParsedInput) => {
    const created = await handleCreateTask(draft);
    const { dateOffset, startHour } = draft;
    const dated = dateOffset !== undefined && startHour !== undefined;
    if (dated) {
      // 定位链只对今天的录入（周期录入定位到今天的实例）；非今日日期无处可跳，只提示
      if (dateOffset === 0) {
        if (tab === "today") jumpTo(startHour, created.id);
        else pendingJumpRef.current = { startHour, id: created.id };
      }
      // 专注熔断与主窗同一条 checkCreated、同宽（任何带日期的非全天录入都查）：后端 last_focus 只对明日判定，
      // 故 @明天 录入会在今日页头部正下方弹 8 秒胶囊（与预览条同基准，可一键移至推荐槽）
      if (!draft.allDay)
        focus.checkCreated(created.id, dateOffset, startHour, draft.endHour);
    }
    if (!dated) showNotice("已加入收件箱");
    else if (dateOffset !== 0)
      showNotice(
        `已排入 ${shortDayLabel(dateOffset)} ${draft.allDay ? "全天" : fmtTime(startHour)}`,
      );
    return created;
  };

  const onCardPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    event: ScheduledTask,
  ) => {
    if (e.button !== 0) return;
    if (scopeAsk) setScopeAsk(null);
    const origEnd = event.end ?? event.start + 1;
    dragBaseRef.current = {
      mode: "move",
      pointerX0: e.clientX,
      pointerY0: e.clientY,
      origStart: event.start,
      origEnd,
    };
    setDrag({
      eventId: event.id,
      mode: "move",
      start: event.start,
      end: origEnd,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onResizePointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    event: ScheduledTask,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const origEnd = event.end ?? event.start + 1;
    dragBaseRef.current = {
      mode: "resize",
      pointerX0: e.clientX,
      pointerY0: e.clientY,
      origStart: event.start,
      origEnd,
    };
    setDrag({
      eventId: event.id,
      mode: "resize",
      start: event.start,
      end: origEnd,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const base = dragBaseRef.current;
    if (!base) return;
    const deltaHours = (e.clientY - base.pointerY0) / HOUR_HEIGHT;
    if (base.mode === "move") {
      const snapped = Math.round((base.origStart + deltaHours) * 4) / 4;
      const duration = base.origEnd - base.origStart;
      const start = Math.min(Math.max(snapped, START), END - duration);
      setDrag((d) =>
        d && d.start !== start ? { ...d, start, end: start + duration } : d,
      );
    } else {
      const snapped = Math.round((base.origEnd + deltaHours) * 4) / 4;
      const end = Math.min(Math.max(snapped, base.origStart + 0.25), END);
      setDrag((d) => (d && d.end !== end ? { ...d, end } : d));
    }
  };

  const onCardPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const base = dragBaseRef.current;
    if (!base) return;
    const current = drag;
    dragBaseRef.current = null;
    if (!current) {
      setDrag(null);
      return;
    }
    if (e.type === "pointerup") {
      const moved = Math.hypot(
        e.clientX - base.pointerX0,
        e.clientY - base.pointerY0,
      );
      if (moved < 4) {
        setDrag(null);
        openDetail(current.eventId, e.currentTarget.getBoundingClientRect());
        return;
      }
    }
    const src = tasks.find((t) => t.id === current.eventId);
    if (!src || !isScheduled(src)) {
      setDrag(null);
      return;
    }
    const changed =
      base.mode === "move"
        ? current.start !== src.start
        : current.end !== (src.end ?? src.start + 1);
    if (!changed) {
      setDrag(null);
      return;
    }
    const newEnd = base.mode === "move" && src.end === undefined ? undefined : current.end;
    if (src.recurrence) {
      setScopeAsk({
        x: e.clientX + 8,
        y: e.clientY + 8,
        // 纯调时刻：this/following 落今天（被拖实例日），all 保主行原基准日（与主窗拖拽同式）
        move: { id: src.id, fromOffset: 0, newOffset: 0, allOffset: src.dateOffset, start: current.start, end: newEnd },
      });
      return;
    }
    setDrag(null);
    handleScheduleChange(src.id, src.dateOffset, current.start, newEnd);
    focus.noteDropped(src.id);
  };

  // 三问气泡选范围后的统一分流（与主窗同式）：all = 保主行基准日重锚定直发；this/following = 落 move.newOffset、
  // date 取原实例日（小部件只呈现今天，拖拽路径 from/new 恒 0；浮层改期可指向别的日子）
  const applyScopePick = (mode: SeriesScopeMode, move: DetailScopeMove) => {
    setScopeAsk(null);
    setDrag(null);
    const src = tasks.find((t) => t.id === move.id);
    if (!src || !isScheduled(src)) return;
    handleScheduleChange(
      move.id,
      mode === "all" ? (move.allOffset ?? move.newOffset) : move.newOffset,
      move.start,
      move.end,
      mode === "all" ? undefined : { mode, date: dateKeyOfOffset(move.fromOffset) },
    );
  };

  const renderEventCard = (
    event: ScheduledTask,
    lane: { column: number; columns: number },
  ) => {
    const dragging = drag?.eventId === event.id;
    const start = dragging ? drag!.start : event.start;
    const end = dragging ? drag!.end : (event.end ?? event.start + 1);
    const top = Math.min(Math.max(y(start), 0), axisHeight);
    const bottom = Math.min(Math.max(y(end), 0), axisHeight);
    const narrow = lane.columns >= 3;
    const isShort = end - start <= 0.5; // 短卡紧凑单行档（与主窗同阈值）
    // 拖动落点冲突（仅提示不阻止）：红描边 + 冲突数徽标，title 列冲突日程名——与主窗同口径
    const conflicts = dragging ? dragConflicts : [];
    return (
      <div
        key={event.id}
        role="button"
        tabIndex={0}
        aria-label={eventCardLabel(event, start, end)}
        className={`timeline-event card prio-${event.priority}${narrow ? " narrow" : ""}${isShort ? " short" : ""}${dragging ? " dragging" : ""}${conflicts.length > 0 ? " conflict" : ""}${detail?.id === event.id ? " detailing" : ""}${highlightedTaskId === event.id ? " split-highlight" : ""}${event.done ? " done" : ""}${isPastEvent(end) ? " past" : ""}`}
        style={{
          top: top + 4,
          height: Math.max(0, bottom - top - 8),
          left: laneLeft(lane),
          right: laneRight(lane),
        }}
        title={eventConflictTip(conflicts)}
        onPointerDown={(e) => onCardPointerDown(e, event)}
        onPointerMove={onCardPointerMove}
        onPointerUp={onCardPointerUp}
        onPointerCancel={onCardPointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openDetail(event.id, e.currentTarget.getBoundingClientRect());
          }
        }}
      >
        <TimelineEventCardBody
          event={event}
          start={start}
          end={end}
          resizing={dragging && drag!.mode === "resize"}
          conflictCount={conflicts.length}
          replacing={false}
        />
        <div
          className="timeline-event-resize"
          onPointerDown={(e) => onResizePointerDown(e, event)}
        />
      </div>
    );
  };

  // 收件箱页带今天日期录入切回时消费待定位项（滚到录入时刻 + 脉冲新卡）：「现在」线跟随已在挂载时把视图
  // 放到现在（layout 对齐），这里再从那里平滑滚到录入时刻
  useEffect(() => {
    if (tab !== "today") return;
    const pending = pendingJumpRef.current;
    if (pending) {
      pendingJumpRef.current = null;
      jumpTo(pending.startHour, pending.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅 tab 变化触发；jumpTo 取当次渲染值
  }, [tab]);

  // 切 tab：两页展开态先落盘再收——浮层 force 关（锚点随页失效）；待办卡走 closeExpanded 而非直接
  // resetExpanded（此前属性草稿静默丢失：鼠标点 tab 钮会先经点外收起掩盖了这条路，键盘 ←/→ 切 tab 必现）
  useEffect(() => {
    detailRef.current?.close(true, true);
    closeExpanded(tasks.find((t) => t.id === expandedId));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅 tab 变化触发；tasks/expandedId 取当次渲染值
  }, [tab]);

  // —— header 三钮 + 拖动 + 边缘缩放 ——
  const openMain = async () => {
    if (!isTauri()) return;
    try {
      const main = await WebviewWindow.getByLabel("main");
      if (!main) return;
      await main.show();
      await main.unminimize();
      await main.setFocus();
    } catch {
      // 忽略
    }
  };

  const toggleOnTop = () => {
    if (!isTauri()) return;
    const next = !onTop;
    setOnTop(next);
    try {
      localStorage.setItem(PIN_KEY, next ? "1" : "0");
    } catch {
      // 忽略
    }
    void getCurrentWebviewWindow()
      .setAlwaysOnTop(next)
      .catch(() => {});
  };

  const hideWidget = () => {
    if (!isTauri()) return;
    hideWidgetPersisted().catch((e) => {
      console.error("hide_widget 失败，回落纯隐藏", e);
      void getCurrentWebviewWindow()
        .hide()
        .catch(() => {});
    });
  };

  const onHeaderPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!isTauri() || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    void getCurrentWebviewWindow()
      .startDragging()
      .catch(() => {});
  };

  const onResizeEdgePointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    dir: ResizeDir,
  ) => {
    if (!isTauri() || e.button !== 0) return;
    void getCurrentWebviewWindow()
      .startResizeDragging(dir)
      .catch(() => {});
  };

  return (
    <div className="widget-shell">
      <header className="widget-header" onPointerDown={onHeaderPointerDown}>
        <div
          className="widget-tabs"
          role="tablist"
          aria-label="小部件视图"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              setTab((t) => (t === "inbox" ? "today" : "inbox"));
            }
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "inbox"}
            className={`widget-tab${tab === "inbox" ? " on" : ""}`}
            onClick={() => setTab("inbox")}
          >
            <Inbox size={13} strokeWidth={2} aria-hidden="true" />
            <span>收件箱</span>
            {rawInboxList.length > 0 && (
              <span className="widget-tab-badge">{rawInboxList.length}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "today"}
            className={`widget-tab${tab === "today" ? " on" : ""}`}
            onClick={() => setTab("today")}
          >
            <CalendarDays size={13} strokeWidth={2} aria-hidden="true" />
            <span>今日</span>
            {todayCount > 0 && (
              <span className="widget-tab-badge">{todayCount}</span>
            )}
          </button>
        </div>
        <div className="widget-actions">
          <button
            type="button"
            className="widget-icon-btn"
            aria-label="打开主界面"
            title="打开主界面"
            onClick={openMain}
          >
            <Home size={13} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`widget-icon-btn${onTop ? " on" : ""}`}
            aria-label={onTop ? "取消置顶" : "置顶"}
            aria-pressed={onTop}
            title={onTop ? "取消置顶" : "置顶"}
            onClick={toggleOnTop}
          >
            {onTop ? (
              <PinOff size={13} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Pin size={13} strokeWidth={2} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="widget-icon-btn"
            aria-label="隐藏小部件"
            title="隐藏"
            onClick={hideWidget}
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </header>

      {tab === "inbox" ? (
        <div className="widget-page" role="tabpanel" aria-label="收件箱">
          <QuickAdd
            projects={projects}
            onCreateTask={handleQuickAddCreate}
            onJumpDate={(offset) => {
              if (offset === 0) setTab("today");
            }}
            hours={{ start: START, end: END }}
            placeholder="添加待办… 支持 #项目 @时间 ~耗时"
          />
          <WidgetInboxFilterBar
            quickFilter={quickFilter}
            byPriority={byPriority}
            includeProject={includeProject}
            onSelectFilter={setQuickFilter}
            onToggleSort={toggleByPriority}
            onToggleAllTodos={() => setIncludeProject((v) => !v)}
          />
          <div
            className="inbox-list widget-inbox-list"
            role="listbox"
            aria-label="待办列表"
            tabIndex={0}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDropIndicator(null);
              }
            }}
            onKeyDown={(e) =>
              handleListKeyDown(inboxList, e, {
                onComplete: completeTodo,
                onAutoSchedule: (cur) => void runAutoSchedule(cur),
              })
            }
          >
            {loading ? (
              <p className="widget-empty-hint">加载中…</p>
            ) : inboxList.length === 0 ? (
              <div className="widget-empty">
                <p className="widget-empty-title">
                  {quickFilter !== "all" ? "无匹配待办" : "还没有待办"}
                </p>
                <p className="widget-empty-sub">
                  {quickFilter !== "all"
                    ? "换个筛选条件试试"
                    : "上方直接输入，回车保存"}
                </p>
                {quickFilter !== "all" && (
                  <button
                    type="button"
                    className="widget-filter-pill"
                    onClick={() => setQuickFilter("all")}
                  >
                    重置筛选
                  </button>
                )}
              </div>
            ) : (
              inboxList.map((todo) => {
                const expanded = expandedId === todo.id;
                const proj =
                  includeProject && todo.project
                    ? projects.find((p) => p.name === todo.project)
                    : undefined;
                const stalled = (todo.rescheduleCount ?? 0) >= 3;
                const hasChecklist = Boolean(
                  todo.checklist && todo.checklist.length > 0,
                );
                const hasMeta = Boolean(
                  todo.duration || proj || stalled || hasChecklist,
                );
                const renderActions = (inline: boolean) => (
                  <>
                    {inline && (
                      <button
                        type="button"
                        className={
                          whenDraft
                            ? "copilot-prop-btn primary inbox-todo-when-confirm"
                            : "inbox-todo-icon"
                        }
                        aria-label="手动排期"
                        title={whenDraft ? "确认排期" : "先选时间"}
                        disabled={!whenDraft}
                        onClick={() => applyManualWhen(todo)}
                      >
                        <CalendarPlus size={14} strokeWidth={2} aria-hidden="true" />
                        {whenDraft && <span>确认排期</span>}
                      </button>
                    )}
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
                        className={isCardBusy("auto", todo.id) ? "inbox-spin" : undefined}
                        aria-hidden="true"
                      />
                    </button>
                    {!todo.done && !todo.recurrence && !todo.isException && (
                      <button
                        type="button"
                        className="inbox-todo-icon"
                        aria-label="拆解任务"
                        title="AI 拆解"
                        disabled={isCardBusy("split", todo.id)}
                        onClick={() => void runSplitTask(todo)}
                      >
                        <ListTree
                          size={14}
                          strokeWidth={2}
                          className={isCardBusy("split", todo.id) ? "inbox-spin" : undefined}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    <ConfirmPopover
                      message="确认删除？"
                      onConfirm={() => {
                        handleDeleteTask(todo.id);
                        if (expanded) resetExpanded();
                      }}
                      buttonClass="inbox-todo-icon del"
                      buttonTitle="删除"
                      icon={<Trash2 size={14} strokeWidth={2} aria-hidden="true" />}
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
                        aria-hidden="true"
                      />
                    </button>
                  </>
                );
                const editActive = expanded || editingId === todo.id;
                const isDragging = draggingId === todo.id;
                const dropPos =
                  dropIndicator?.targetId === todo.id
                    ? dropIndicator.position
                    : null;
                return (
                  <div
                    key={todo.id}
                    role="option"
                    aria-selected={kbFocusId === todo.id}
                    data-task-id={todo.id}
                    onClick={() => setKbFocusId(todo.id)}
                    draggable={!editActive}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData(
                        TODO_MIME,
                        JSON.stringify({
                          id: todo.id,
                          title: todo.title,
                          minutes: todo.minutes ?? null,
                        }),
                      );
                      draggingIdRef.current = todo.id;
                      setDraggingId(todo.id);
                    }}
                    onDragOver={(e) => {
                      const draggedId = draggingIdRef.current;
                      if (!draggedId) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const position: DropPosition =
                        e.clientY < rect.top + rect.height / 2
                          ? "before"
                          : "after";
                      const plan = resolveTodoReorder({
                        visibleTodos: inboxList,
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
                    }}
                    onDrop={(e) => {
                      const draggedId = draggingIdRef.current;
                      if (!draggedId) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const position: DropPosition =
                        e.clientY < rect.top + rect.height / 2
                          ? "before"
                          : "after";
                      const plan = resolveTodoReorder({
                        visibleTodos: inboxList,
                        draggedId,
                        targetId: todo.id,
                        position,
                        byPriority,
                      });
                      clearDragReorder();
                      if (!plan) return;
                      e.preventDefault();
                      e.stopPropagation();
                      handleReorderTask(draggedId, plan);
                    }}
                    onDragEnd={clearDragReorder}
                    className={`inbox-todo prio-${todo.priority}${expanded ? " expanded" : ""}${!hasMeta && !expanded ? " slim" : ""}${kbFocusId === todo.id ? " kb-focus" : ""}${isDragging ? " dragging" : ""}${dropPos === "before" ? " drop-before" : ""}${dropPos === "after" ? " drop-after" : ""} widget-todo`}
                  >
                    {todo.recurrence ? (
                      <span
                        className="inbox-todo-check-spacer"
                        aria-hidden="true"
                      />
                    ) : (
                      <button
                        type="button"
                        className="inbox-todo-check"
                        aria-label="标记完成"
                        title="完成"
                        onClick={(e) => {
                          e.stopPropagation();
                          completeTodo(todo);
                        }}
                      >
                        <Check size={11} strokeWidth={2.5} aria-hidden="true" />
                      </button>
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
                      {hasMeta && (
                        <div className="inbox-todo-meta">
                          {todo.duration && (
                            <>
                              <Clock size={12} strokeWidth={2} aria-hidden="true" />
                              <span>{todo.duration}</span>
                            </>
                          )}
                          {hasChecklist && (
                            <span className="inbox-todo-checklist-badge">
                              子任务{" "}
                              {todo.checklist!.filter((c) => c.done).length}/
                              {todo.checklist!.length}
                            </span>
                          )}
                          {stalled && (
                            <span className="widget-stalled-tag">
                              顺延×{todo.rescheduleCount}
                            </span>
                          )}
                          {proj && (
                            <span className="inbox-todo-project">
                              <i style={{ background: proj.color }} />
                              {proj.name}
                            </span>
                          )}
                        </div>
                      )}
                      {expanded && draft && (
                        <div className="inbox-todo-edit">
                          <TaskNoteInput
                            value={noteDraft}
                            autoFocus
                            placeholder="添加备注…"
                            onChange={setNoteDraft}
                            onBlur={() => {
                              const note = noteDraft.trim() || undefined;
                              if (note !== todo.note)
                                handleUpdateTask(todo.id, { note });
                            }}
                          />
                          <SubtaskList
                            items={todo.checklist ?? []}
                            onChange={(rows) =>
                              handleUpdateTask(todo.id, { checklist: rows })
                            }
                          />
                          <TaskAttrRow
                            activeMinutes={draft.minutes}
                            priority={draft.priority}
                            onPickDuration={(p) => {
                              if (draft.minutes === p.minutes) {
                                setDraft({
                                  ...draft,
                                  minutes: undefined,
                                  duration: undefined,
                                });
                              } else {
                                setDraft({
                                  ...draft,
                                  minutes: p.minutes,
                                  duration: p.duration,
                                });
                              }
                            }}
                            onPickPriority={(p) =>
                              setDraft({ ...draft, priority: p })
                            }
                          />
                          <div className="inbox-todo-time-row">
                            <RecurrenceTrigger
                              recurrence={draft.recurrence}
                              anchorOffset={todo.dateOffset}
                              open={recurrenceOpen}
                              disabled={todo.isException}
                              disabledLabel="单次例外"
                              onToggle={() => {
                                setRecurrenceOpen((v) => !v);
                                setWhenOpen(false);
                              }}
                            />
                            <WhenPicker
                              value={whenDraft}
                              onChange={setWhenDraft}
                              open={whenOpen}
                              onOpenChange={(o) => {
                                setWhenOpen(o);
                                if (o) setRecurrenceOpen(false);
                              }}
                            />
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
                          <div className="inbox-todo-edit-actions">
                            {renderActions(true)}
                          </div>
                        </div>
                      )}
                    </div>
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
        </div>
      ) : (
        <div className="widget-page" role="tabpanel" aria-label="今日">
          {/* 今日头部（relative = 拖拽期专注预览条的定位基准，与主窗控制台同义）：顶栏 + 快捷录入 + 会议过载条 + 专注提示 */}
          <div className="widget-today-head">
            <div className="widget-today-bar">
              <span className="widget-today-date">{todayDateText}</span>
              <div className="schedule-load widget-load" aria-label="今日负载">
                <div
                  className={`schedule-load-bar${loadRate > 0.8 ? " over" : ""}`}
                  title={loadTitle(prioHours, loadTotal, WORK_HOURS)}
                >
                  {(["high", "medium", "low"] as const).map((p) => (
                    <span
                      key={p}
                      className={`schedule-load-seg ${p}`}
                      style={{ width: `${(prioHours[p] / loadDenom) * 100}%` }}
                    />
                  ))}
                  <span
                    className="schedule-load-seg free"
                    style={{
                      width: `${Math.max(0, 1 - loadTotal / loadDenom) * 100}%`,
                    }}
                  />
                </div>
                <span
                  className={`schedule-load-text${
                    loadRate > 0.8 ? " danger" : loadRate > 0.5 ? " warn" : ""
                  }`}
                  title={loadTitle(prioHours, loadTotal, WORK_HOURS)}
                >
                  {/* 文本与主窗同一份；按段渲染（段内不换行，窄窗只在分隔处断），分隔符与段来自 lib/scheduleLoad 同一常量 */}
                  {loadTextSegments(prioHours, loadTotal, WORK_HOURS).map(
                    (seg, i) => (
                      <Fragment key={seg}>
                        {i > 0 && LOAD_TEXT_SEP}
                        <span className="widget-load-text-seg">{seg}</span>
                      </Fragment>
                    ),
                  )}
                </span>
              </div>
            </div>
            {/* 快捷录入（与主窗控制台同序：日期 → 快捷录入 → 过载条 → 专注提示；与收件箱页同在 tab 栏正下方）：
                同一组件、同一文法、同一提交后包装；placeholder 用小部件短式（主窗默认约 45 字按中栏宽度设计，360px 必截断）。
                不传 onJumpDate——今日页无处可切 */}
            <QuickAdd
              projects={projects}
              onCreateTask={handleQuickAddCreate}
              hours={{ start: START, end: END }}
              placeholder="添加日程… 支持 #项目 @时间 ~耗时"
            />
            {/* 会议过载提示条（与主窗日视图同一组件）：检测在后端，忽略按日记忆；插入缓冲走快捷录入同一条建任务链 */}
            <DayOverloadBar
              chain={overloadChain}
              onInsertBuffer={(chain) => {
                void handleCreateTask({
                  title: "精力恢复缓冲",
                  priority: "low",
                  minutes: 30,
                  dateOffset: 0,
                  startHour: chain.bufStart,
                  endHour: chain.bufEnd,
                  tokens: [],
                });
                dismissOverload();
              }}
              onDismiss={dismissOverload}
            />
            {/* 专注提示（拖拽期预览条 / 松手熔断胶囊）：预览条 absolute 悬在头部正下方（输入框 / 过载条之下），
                不挤压布局——拖拽中插入流内会让时间轴在指针下跳动 */}
            <FocusGuardNote
              dragging={drag !== null}
              preview={focus.preview}
              alert={focus.alert}
              endHour={END}
              onScheduleChange={handleScheduleChange}
              onDismiss={focus.dismiss}
            />
          </div>

          {todayAllDayEvents.length > 0 && (() => {
            const renderAllDayCard = (ev: ScheduledTask) => (
              <button
                key={ev.id}
                type="button"
                aria-label={`${ev.title}，全天${ev.done ? "，已完成" : ""}`}
                className={`timeline-event card allday prio-${ev.priority}${detail?.id === ev.id ? " detailing" : ""}${ev.done ? " done" : ""}`}
                onClick={(e) =>
                  openDetail(ev.id, e.currentTarget.getBoundingClientRect())
                }
              >
                <span className="timeline-event-title">{ev.title}</span>
                <span className="allday-tail">
                  {allDaySpan(ev) > 1 && (
                    <span className="allday-span">跨{allDaySpan(ev)}天</span>
                  )}
                  {ev.recurrence && (
                    <span className="allday-span" aria-hidden="true">
                      <Repeat size={11} strokeWidth={2} />
                    </span>
                  )}
                  {ev.done && (
                    <Check
                      size={12}
                      strokeWidth={2.5}
                      className="timeline-event-done-mark"
                    />
                  )}
                </span>
              </button>
            );
            return (
              <div className="widget-allday">
                <span className="allday-gutter-label" aria-hidden="true">
                  全天
                </span>
                <div className="widget-allday-cards">
                  <div className="widget-allday-row">
                    {renderAllDayCard(todayAllDayEvents[0])}
                    {todayAllDayEvents.length > 1 && (
                      <button
                        type="button"
                        className={`widget-allday-more-btn${allDayExpanded ? " expanded" : ""}`}
                        aria-expanded={allDayExpanded}
                        aria-label={
                          allDayExpanded
                            ? "收起其余全天日程"
                            : `展开其余 ${todayAllDayEvents.length - 1} 项全天日程`
                        }
                        onClick={() => setAllDayExpanded((v) => !v)}
                      >
                        <span>+{todayAllDayEvents.length - 1}</span>
                        <ChevronDown
                          size={11}
                          strokeWidth={2.2}
                          className="widget-allday-chevron"
                        />
                      </button>
                    )}
                  </div>
                  {allDayExpanded &&
                    todayAllDayEvents.slice(1).map(renderAllDayCard)}
                </div>
              </div>
            );
          })()}

          {beforeRangeEvents.length > 0 && (
            <div className="widget-range-tip">
              <button
                type="button"
                className="widget-range-tip-btn"
                onClick={() =>
                  setRangeTipExpanded((s) => ({ ...s, before: !s.before }))
                }
              >
                早于 {String(Math.ceil(START)).padStart(2, "0")}:00 ·{" "}
                {beforeRangeEvents.length} 项
              </button>
              {rangeTipExpanded.before &&
                beforeRangeEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className="widget-range-tip-item"
                    onClick={(e) =>
                      openDetail(ev.id, e.currentTarget.getBoundingClientRect())
                    }
                  >
                    {fmtTime(ev.start)} {ev.title}
                  </button>
                ))}
            </div>
          )}

          <div className="schedule-scroll widget-scroll" ref={scrollRef}>
            <div className="timeline" style={{ height: axisHeight + 40 }}>
              {renderHourMarks(hours, START)}
              {/* 引导层与主窗日视图同序同款（TimelineGuides / LunchSuggestion / MeetingBuffers 共用组件）：
                  精力轨道平时常显；拖拽高优日程时黄金专注区高亮、任意拖拽时记忆红线透镜浮现 */}
              <TimelineGuides
                energyRail={energyRail}
                peakRail={peakRail}
                lenses={todayLenses}
                showLenses={drag !== null}
                showPeak={
                  todayAllEvents.find((ev) => ev.id === drag?.eventId)?.priority ===
                  "high"
                }
                y={y}
              />
              {lunch && lunchLane && (
                <LunchSuggestion
                  start={lunch.start}
                  end={lunch.end}
                  y={y}
                  left={laneLeft(lunchLane)}
                  right={laneRight(lunchLane)}
                />
              )}
              <MeetingBuffers
                blocks={todayVirtualBlocks}
                y={y}
                onHide={hideBuffer}
              />
              {todayInRange.map((event) =>
                renderEventCard(event, lanes.get(event)!),
              )}
              {todayCount === 0 && !loading && (
                <div className="widget-timeline-empty" aria-hidden="true">
                  今天还没有安排
                </div>
              )}
              <span className="timeline-now-label" style={{ top: nowTop - 15 }}>
                {nowLabel}
              </span>
              <div className="timeline-now-line" style={{ top: nowTop }} />
              <div className="timeline-now-dot" style={{ top: nowTop - 3.4 }} />
            </div>
          </div>

          {afterRangeEvents.length > 0 && (
            <div className="widget-range-tip bottom">
              <button
                type="button"
                className="widget-range-tip-btn"
                onClick={() =>
                  setRangeTipExpanded((s) => ({ ...s, after: !s.after }))
                }
              >
                晚于 {String(Math.floor(END)).padStart(2, "0")}:00 ·{" "}
                {afterRangeEvents.length} 项
              </button>
              {rangeTipExpanded.after &&
                afterRangeEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className="widget-range-tip-item"
                    onClick={(e) =>
                      openDetail(ev.id, e.currentTarget.getBoundingClientRect())
                    }
                  >
                    {fmtTime(ev.start)} {ev.title}
                  </button>
                ))}
            </div>
          )}

          {/* 日程详情浮层：与主窗同一共享组件（ADR-0003）——状态机 / 关闭路由 / 焦点 / 动态 maxHeight
              全在组件内；小部件只保留定位、无会后纪要能力（canMinutes=false，结果面只在主窗助手面板）、
              拆解走委派（notifyPeer split + 拉起主窗，焦点转移触发浮层 blur 收起）、破冰直调 API 后通知；
              三问气泡由下方 scopeAsk 与拖拽统一渲染 */}
          {detail && detailTask && (
            <ScheduleDetailPopover
              key={detail.seq}
              ref={detailRef}
              task={detailTask}
              offset={0}
              left={detail.left}
              top={detail.top}
              projects={projects}
              canMinutes={false}
              scrollRef={scrollRef}
              onClose={() => setDetail(null)}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onScheduleChange={handleScheduleChange}
              onSplitTask={splitFromDetail}
              onIcebreakTask={runIcebreak}
              onAskScope={(x, y, move) => setScopeAsk({ x, y, move })}
            />
          )}
          {scopeAsk && (
            <SeriesScopeAsk
              x={scopeAsk.x}
              y={scopeAsk.y}
              title="修改范围："
              onPick={(m) => applyScopePick(m, scopeAsk.move)}
              onCancel={() => {
                setScopeAsk(null);
                setDrag(null);
              }}
            />
          )}
        </div>
      )}

      {notice && (
        <div
          className={`widget-notice${notice.bad ? " bad" : ""}`}
          role="status"
        >
          <span>{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              onClick={() => {
                handleUpdateTask(notice.undo!.taskId, { done: false });
                setNotice(null);
              }}
            >
              撤销
            </button>
          )}
        </div>
      )}

      {RESIZE_EDGES.map(({ cls, dir }) => (
        <div
          key={cls}
          className={`widget-resize ${cls}`}
          onPointerDown={(e) => onResizeEdgePointerDown(e, dir)}
        />
      ))}
    </div>
  );
}

export default WidgetWindow;
