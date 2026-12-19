// 桌面小部件窗口根组件：双 tab（收件箱 / 今日）的轻量独立窗口。
// 不跑完整 App——自带最小数据面 + 双窗同步（lib/sync.ts），
// 渲染层 100% 复用主窗共享组件与类族：QuickAdd、TaskEditControls、SubtaskList、
// WhenPicker、SeriesScopeAsk、ConfirmPopover、ScheduleCanvas 的节拍/泳道/刻度。
// 窗口位置与尺寸自管（localStorage 逻辑坐标与宽高），透明直透壁纸 + CSS tint。
import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Flag,
  Home,
  Inbox,
  ListTree,
  Pin,
  PinOff,
  Repeat,
  Timer,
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
  NOTE_MAX_LEN,
  occursOn,
  PRIORITY_COLORS,
  PROJECT_COLORS,
  recurrenceText,
  TITLE_MAX_LEN,
  type ScheduledTask,
  type Task,
} from "../data/tasks";
import {
  autoScheduleTask,
  createProject,
  createTask,
  deleteTask,
  errDetail,
  fetchSettings,
  manualPickToRelative,
  scheduleToISO,
  toFrontendProject,
  toFrontendSettings,
  toFrontendTask,
  toTaskPatch,
  updateTask,
  type TaskCreateBody,
} from "../lib/api";
import { toRrule } from "../lib/rrule";
import { splitTask } from "../lib/ai";
import { applyTheme, DEFAULT_SETTINGS, type Settings } from "../lib/settings";
import { notifyPeer, onPeerSync } from "../lib/sync";
import type { ParsedInput } from "../lib/syntax";
import { fetchWidgetVisible, hideWidgetPersisted, isTauri } from "../lib/tauri";
import * as taskStore from "../lib/taskStore";
import {
  applyScheduleTime,
  carveSeriesRow,
  dropOrCarveTask,
  mergeTaskPatch,
} from "../lib/taskWrites";
import ConfirmPopover from "../components/ConfirmPopover";
import QuickAdd from "../components/QuickAdd";
import {
  assignLanes,
  fmtLoadHours,
  fmtTime,
  HOUR_HEIGHT,
  laneLeft,
  laneRight,
  renderHourMarks,
} from "../components/ScheduleCanvas";
import SeriesScopeAsk, {
  type SeriesScopeMode,
} from "../components/SeriesScopeAsk";
import SubtaskList from "../components/SubtaskList";
import {
  DURATION_PRESETS,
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
const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];

type EditDraft = Pick<Task, "minutes" | "duration" | "priority" | "recurrence">;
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

const PRIORITY_ORDER: Record<Task["priority"], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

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

const pickValueOf = (t: ScheduledTask) => {
  const d = new Date();
  d.setDate(d.getDate() + t.dateOffset);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${iso}T${fmtTime(t.start)}`;
};

const allDaySpan = (e: ScheduledTask) =>
  e.end ? Math.max(1, Math.round(e.end / 24)) : 1;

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

  // —— 收件箱筛选与键盘焦点 ——
  const [quickFilter, setQuickFilter] = useState<"all" | "high" | "short">("all");
  const [includeProject, setIncludeProject] = useState(false);
  const [kbFocusId, setKbFocusId] = useState<string | null>(null);
  const [autoIds, setAutoIds] = useState<Set<string>>(() => new Set());
  const [splitIds, setSplitIds] = useState<Set<string>>(() => new Set());

  // —— 收件箱编辑态（复用主窗草稿模型）——
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [whenDraft, setWhenDraft] = useState("");
  const [whenOpen, setWhenOpen] = useState(false);

  // —— 今日日程详情浮层 ——
  const [detail, setDetail] = useState<{
    id: string;
    left: number;
    top: number;
  } | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [detailWhenOpen, setDetailWhenOpen] = useState(false);
  const [detailWhenDraft, setDetailWhenDraft] = useState("");
  const [allDayExpanded, setAllDayExpanded] = useState(false);
  const [rangeTipExpanded, setRangeTipExpanded] = useState<{
    before: boolean;
    after: boolean;
  }>({ before: false, after: false });

  // —— 重复系列拖拽范围三问 ——
  const [scopeAsk, setScopeAsk] = useState<{
    x: number;
    y: number;
    move: {
      id: string;
      start: number;
      end: number | undefined;
    };
  } | null>(null);

  // —— 编辑草稿（收件箱与详情浮层互斥活跃）——
  const [noteDraft, setNoteDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<Partial<Task> | null>(null);
  const skipTitleBlur = useRef(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const upsertTasks = taskStore.upsertTasks;
  const projectNameById = useMemo(
    () =>
      new Map(projects.flatMap((p) => (p.id ? [[p.id, p.name] as const] : []))),
    [projects],
  );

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
  const lanes = assignLanes(todayInRange);
  const todayCount = todayAllEvents.length + todayAllDayEvents.length;

  const prioHours = { high: 0, medium: 0, low: 0 } as Record<
    Task["priority"],
    number
  >;
  for (const e of todayAllEvents)
    prioHours[e.priority] += (e.end ?? e.start + 1) - e.start;
  const loadTotal = prioHours.high + prioHours.medium + prioHours.low;
  const loadRate = loadTotal / WORK_HOURS;
  const loadDenom = Math.max(loadTotal, WORK_HOURS);
  const loadTooltip = `高优 ${fmtLoadHours(prioHours.high)} / 已排 ${fmtLoadHours(loadTotal)} / 目标 ${fmtLoadHours(WORK_HOURS)}`;

  // —— 派生：收件箱列表 ——
  const rawInboxList = tasks.filter(
    (t) => !isScheduled(t) && !t.done && (includeProject || !t.project),
  );
  let inboxList = [...rawInboxList].sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
  );
  if (quickFilter === "high") {
    inboxList = inboxList.filter((t) => t.priority === "high");
  } else if (quickFilter === "short") {
    inboxList = inboxList.filter(
      (t) => typeof t.minutes === "number" && t.minutes > 0 && t.minutes <= 30,
    );
  }

  // —— 写 handler ——
  const recoverFromWriteError = (label: string, e: unknown) => {
    console.error(label, e);
    setReloadTick((t) => t + 1);
    taskStore.reloadToday();
    notifyPeer("widget", { kind: "reload" });
    showNotice("保存失败，已恢复", true);
  };

  const handleCreateTask = async (draftInput: ParsedInput) => {
    let projectId: string | undefined;
    let nameById = projectNameById;
    if (draftInput.newProject) {
      const color =
        PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)];
      const created = await createProject(draftInput.newProject, color);
      const frontendProject = toFrontendProject(created);
      taskStore.updateProjects((prev) =>
        prev.some((p) => p.name === frontendProject.name)
          ? prev
          : [...prev, frontendProject],
      );
      notifyPeer("widget", { kind: "upsert", projects: [frontendProject] });
      projectId = created.id;
      nameById = new Map(projectNameById);
      nameById.set(created.id, created.name);
    } else if (draftInput.project) {
      projectId = projects.find((p) => p.name === draftInput.project)?.id;
    }
    const body: TaskCreateBody = {
      title: draftInput.title,
      ...(draftInput.minutes !== undefined
        ? { duration_mins: draftInput.minutes }
        : {}),
      ...(draftInput.dateOffset !== undefined && draftInput.startHour !== undefined
        ? {
            start_time: scheduleToISO(draftInput.dateOffset, draftInput.startHour),
            ...(draftInput.endHour !== undefined
              ? { end_time: scheduleToISO(draftInput.dateOffset, draftInput.endHour) }
              : {}),
          }
        : {}),
      ...(draftInput.recurrence
        ? { recurrence_rule: toRrule(draftInput.recurrence) ?? undefined }
        : {}),
      ...(projectId ? { project_id: projectId } : {}),
    };
    const created = await createTask(body);
    const frontend = toFrontendTask(created, nameById);
    upsertTasks([frontend]);
    notifyPeer("widget", { kind: "upsert", tasks: [frontend] });
  };

  const handleScheduleChange = (
    taskId: string,
    dateOffset: number,
    start: number,
    end: number | undefined,
    opts?: { mode: "this" | "following"; date: string },
  ) => {
    const src = tasks.find((t) => t.id === taskId);
    if (!src) return;
    if (opts && isScheduled(src)) {
      const body = {
        start_time: scheduleToISO(dateOffset, start),
        ...(end !== undefined ? { end_time: scheduleToISO(dateOffset, end) } : {}),
      };
      taskStore.mapTask(taskId, (t) => carveSeriesRow(t, opts));
      notifyPeer("widget", { kind: "reload" });
      updateTask(taskId, body, opts)
        .then((created) => {
          upsertTasks([toFrontendTask(created, projectNameById)]);
          notifyPeer("widget", { kind: "reload" });
        })
        .catch((e) => recoverFromWriteError("排期保存失败", e));
      return;
    }
    const updated: Task = {
      ...applyScheduleTime(src, start, end),
      dateOffset,
    };
    taskStore.mapTask(taskId, () => updated);
    notifyPeer("widget", { kind: "upsert", tasks: [updated] });
    const body = {
      start_time: scheduleToISO(dateOffset, start),
      ...(end !== undefined ? { end_time: scheduleToISO(dateOffset, end) } : {}),
    };
    updateTask(taskId, body).catch((e) => recoverFromWriteError("排期保存失败", e));
  };

  const handleUpdateTask = (
    taskId: string,
    patch: Partial<Task>,
    opts?: { mode: "this" | "following" | "all"; date: string },
  ) => {
    taskStore.mapTask(taskId, (t) =>
      opts?.mode === "this" || opts?.mode === "following"
        ? carveSeriesRow(t, opts)
        : mergeTaskPatch(t, patch),
    );
    if (opts?.mode === "this" || opts?.mode === "following") {
      notifyPeer("widget", { kind: "reload" });
      updateTask(taskId, toTaskPatch(patch), opts)
        .then((created) => {
          upsertTasks([toFrontendTask(created, projectNameById)]);
          notifyPeer("widget", { kind: "reload" });
        })
        .catch((e) => recoverFromWriteError("任务保存失败", e));
      return;
    }
    const src = tasks.find((t) => t.id === taskId);
    if (src) {
      notifyPeer("widget", {
        kind: "upsert",
        tasks: [mergeTaskPatch(src, patch)],
      });
    }
    updateTask(taskId, toTaskPatch(patch)).catch((e) =>
      recoverFromWriteError("任务保存失败", e),
    );
  };

  const handleDeleteTask = (
    taskId: string,
    opts?: { mode: "this" | "following" | "all"; date: string },
  ) => {
    const keepRow = opts?.mode === "this" || opts?.mode === "following";
    taskStore.mapTasks((list) => dropOrCarveTask(list, taskId, opts));
    notifyPeer(
      "widget",
      keepRow ? { kind: "reload" } : { kind: "delete", taskIds: [taskId] },
    );
    deleteTask(taskId, opts).catch((e) =>
      recoverFromWriteError("任务删除失败", e),
    );
  };

  const completeTodo = (todo: Task) => {
    handleUpdateTask(todo.id, { done: true });
    showNotice(`已完成「${todo.title}」`, false, { taskId: todo.id });
  };

  const runAutoSchedule = async (todo: Task) => {
    if (autoIds.has(todo.id)) return;
    setAutoIds((prev) => new Set(prev).add(todo.id));
    try {
      const apiTask = await autoScheduleTask(todo.id);
      const frontend = toFrontendTask(apiTask, projectNameById);
      upsertTasks([frontend]);
      notifyPeer("widget", { kind: "upsert", tasks: [frontend] });
      if (isScheduled(frontend)) {
        const day =
          frontend.dateOffset === 0
            ? "今天"
            : frontend.dateOffset === 1
              ? "明天"
              : dateKeyOfOffset(frontend.dateOffset).slice(5);
        showNotice(`已排入 ${day} ${fmtTime(frontend.start)}`);
      } else {
        showNotice("已安排");
      }
    } catch (e) {
      showNotice(errDetail(e, "安排失败，请重试"), true);
    } finally {
      setAutoIds((prev) => {
        const next = new Set(prev);
        next.delete(todo.id);
        return next;
      });
    }
  };

  const runSplitTask = async (todo: Task) => {
    if (splitIds.has(todo.id)) return;
    if (isTauri()) {
      notifyPeer("widget", { kind: "split", taskId: todo.id });
      await openMain();
      showNotice("已在主界面发起拆解");
      return;
    }
    setSplitIds((prev) => new Set(prev).add(todo.id));
    try {
      await splitTask(todo.id);
      showNotice("已生成拆解草案");
    } catch (e) {
      showNotice(errDetail(e, "拆解失败，请重试"), true);
    } finally {
      setSplitIds((prev) => {
        const next = new Set(prev);
        next.delete(todo.id);
        return next;
      });
    }
  };

  // —— 收件箱草稿提交与开合（对齐 InboxPanel）——
  const finishNote = (todo: Task | undefined) => {
    if (!todo) return;
    const note = noteDraft.trim() || undefined;
    if (note !== todo.note) handleUpdateTask(todo.id, { note });
  };

  const flushDraft = (todo: Task | undefined) => {
    if (!todo || !draft) return;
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
    if (Object.keys(patch).length) handleUpdateTask(todo.id, patch);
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
    setWhenDraft("");
  };

  const closeExpanded = (todo: Task | undefined) => {
    finishNote(todo);
    flushDraft(todo);
    setDraft(null);
    setExpandedId(null);
    setRecurrenceOpen(false);
    setWhenOpen(false);
    setWhenDraft("");
  };

  const toggleExpand = (todo: Task) => {
    if (expandedId === todo.id) closeExpanded(todo);
    else openCard(todo);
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

  // 展开态点外或 Esc 自动收起
  useEffect(() => {
    if (expandedId === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest(".inbox-todo.expanded")) return;
      closeExpanded(tasks.find((t) => t.id === expandedId));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || editingId !== null) return;
      closeExpanded(tasks.find((t) => t.id === expandedId));
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId, noteDraft, draft, editingId]);

  const finishTodoTitle = (todo: Task, commit: boolean) => {
    if (commit) {
      const title = titleDraft.trim();
      if (title && title !== todo.title) handleUpdateTask(todo.id, { title });
    }
    skipTitleBlur.current = true;
    setEditingId(null);
  };

  // —— 今日详情浮层 ——
  const detailTask = detail
    ? [...todayAllEvents, ...todayAllDayEvents].find((ev) => ev.id === detail.id)
    : undefined;
  const detailProject = detailTask?.project
    ? projects.find((p) => p.name === detailTask.project)
    : undefined;
  const detailDateText = `今天 周${WEEKDAY_NAMES[now.getDay()]}`;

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
    setNoteDraft(task.note ?? "");
    setDetailWhenDraft(task.allDay ? "" : pickValueOf(task));
    setDetailWhenOpen(false);
    setProjectMenuOpen(false);
    setEditingTitle(false);
    setRecurrenceOpen(false);
    setPendingEdit(null);
    setDetail({ id, left, top });
  };

  const queueEdit = (patch: Partial<Task>): boolean => {
    if (!detailTask) return false;
    if (detailTask.recurrence) {
      setPendingEdit((p) => ({ ...(p ?? {}), ...patch }));
      return true;
    }
    handleUpdateTask(detailTask.id, patch);
    return false;
  };

  const commitNote = (): boolean => {
    if (!detailTask) return false;
    const note = noteDraft.trim() || undefined;
    if (note === detailTask.note) return false;
    return queueEdit({ note });
  };

  const finishDetailTitle = (commit: boolean): boolean => {
    let queued = false;
    if (commit && detailTask) {
      const title = titleDraft.trim();
      if (title && title !== detailTask.title) queued = queueEdit({ title });
    }
    skipTitleBlur.current = true;
    setEditingTitle(false);
    return queued;
  };

  const closeDetail = (commit: boolean, force = false) => {
    if (!detail) return;
    let queued = false;
    if (commit) {
      if (editingTitle) queued = finishDetailTitle(true);
      queued = commitNote() || queued;
    }
    if ((queued || pendingEdit !== null) && !force) return;
    setDetail(null);
    setProjectMenuOpen(false);
    setDetailWhenOpen(false);
  };

  const detailWhenChanged = Boolean(
    detailTask &&
      !detailTask.allDay &&
      detailWhenDraft &&
      detailWhenDraft !== pickValueOf(detailTask),
  );

  const applyDetailWhen = () => {
    if (!detailTask || detailTask.allDay) return;
    const rel = manualPickToRelative(detailWhenDraft);
    if (!rel) return;
    const dur =
      detailTask.end !== undefined ? detailTask.end - detailTask.start : undefined;
    const newEnd = dur !== undefined ? rel.start + dur : undefined;
    if (detailTask.recurrence) {
      setScopeAsk({
        x: (detail?.left ?? 16) + 12,
        y: (detail?.top ?? 80) + 180,
        move: { id: detailTask.id, start: rel.start, end: newEnd },
      });
      return;
    }
    handleScheduleChange(detailTask.id, rel.dateOffset, rel.start, newEnd);
    setDetail(null);
  };

  const applyDetailDuration = (minutes: number) => {
    if (!detailTask || detailTask.allDay) return;
    const newEnd = detailTask.start + minutes / 60;
    if (detailTask.recurrence) {
      setScopeAsk({
        x: (detail?.left ?? 16) + 12,
        y: (detail?.top ?? 80) + 140,
        move: { id: detailTask.id, start: detailTask.start, end: newEnd },
      });
      return;
    }
    handleScheduleChange(detailTask.id, detailTask.dateOffset, detailTask.start, newEnd);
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
        move: { id: src.id, start: current.start, end: newEnd },
      });
      return;
    }
    setDrag(null);
    handleScheduleChange(src.id, src.dateOffset, current.start, newEnd);
  };

  const applyScopePick = (
    mode: SeriesScopeMode,
    move: { id: string; start: number; end: number | undefined },
  ) => {
    setScopeAsk(null);
    setDrag(null);
    setDetail(null);
    const src = tasks.find((t) => t.id === move.id);
    if (!src || !isScheduled(src)) return;
    if (mode === "all") {
      handleScheduleChange(move.id, src.dateOffset, move.start, move.end);
    } else {
      handleScheduleChange(move.id, 0, move.start, move.end, {
        mode,
        date: dateKeyOfOffset(0),
      });
    }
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
    const hasConflict = dragging && dragConflicts.length > 0;
    return (
      <div
        key={event.id}
        role="button"
        tabIndex={0}
        aria-label={`${event.title} ${fmtTime(start)}`}
        className={`timeline-event card prio-${event.priority}${narrow ? " narrow" : ""}${dragging ? " dragging" : ""}${hasConflict ? " conflict" : ""}${detail?.id === event.id ? " detailing" : ""}${event.done ? " done" : ""}${isPastEvent(end) ? " past" : ""}`}
        style={{
          top: top + 4,
          height: Math.max(0, bottom - top - 8),
          left: laneLeft(lane),
          right: laneRight(lane),
        }}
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
        {event.done && (
          <span className="timeline-event-done-badge" aria-hidden="true">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
        {hasConflict && (
          <span
            className="timeline-event-conflict-badge"
            title={`与 ${dragConflicts.length} 项日程冲突`}
          >
            {dragConflicts.length}
          </span>
        )}
        <div className="timeline-event-title-row">
          <span className="timeline-event-title">{event.title}</span>
          {event.project && (
            <span className="timeline-event-tag">{event.project}</span>
          )}
        </div>
        <span className="timeline-event-meta">
          <Clock size={12} strokeWidth={2} aria-hidden="true" />
          {event.end || (dragging && drag!.mode === "resize")
            ? `${fmtTime(start)} – ${fmtTime(end)}`
            : fmtTime(start)}
          {event.recurrence && (
            <>
              <Repeat size={12} strokeWidth={2} aria-hidden="true" />
              {recurrenceText(event.recurrence, event.dateOffset)}
            </>
          )}
        </span>
        <div
          className="timeline-event-resize"
          onPointerDown={(e) => onResizePointerDown(e, event)}
        />
      </div>
    );
  };

  // 时间轴初始滚动到当前时刻
  useEffect(() => {
    if (tab !== "today") return;
    const el = scrollRef.current;
    if (el) el.scrollTop = nowTop - el.clientHeight / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // 浮层存活期全局关闭路由
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) closeDetail(true);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (detailRef.current?.contains(target)) return;
      if (target.closest(".schedule-detail-project-menu")) return;
      closeDetail(true);
    };
    const onScroll = () => closeDetail(true, true);
    const scroller = scrollRef.current;
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    scroller?.addEventListener("scroll", onScroll);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
      scroller?.removeEventListener("scroll", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, noteDraft, titleDraft, editingTitle, pendingEdit]);

  useEffect(() => {
    closeDetail(true, true);
    setExpandedId(null);
    setDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            onCreateTask={handleCreateTask}
            onJumpDate={(offset) => {
              if (offset === 0) setTab("today");
            }}
            hours={{ start: START, end: END }}
            placeholder="添加待办… 支持 #项目 @时间 ~耗时"
          />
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
                onClick={() => setQuickFilter(id)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={includeProject}
              className={`widget-filter-pill right${includeProject ? " on" : ""}`}
              onClick={() => setIncludeProject((v) => !v)}
              title="显示已归属项目的未排期待办"
            >
              含项目
            </button>
          </div>
          <div
            className="inbox-list widget-inbox-list"
            role="listbox"
            aria-label="待办列表"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || editingId !== null) return;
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
              if (inboxList.length === 0) return;
              const idx = kbFocusId
                ? inboxList.findIndex((t) => t.id === kbFocusId)
                : -1;
              const cur = idx >= 0 ? inboxList[idx] : inboxList[0];
              if (e.key === "ArrowDown" || e.key === "j") {
                e.preventDefault();
                const next = inboxList[(idx + 1 + inboxList.length) % inboxList.length];
                setKbFocusId(next.id);
              } else if (e.key === "ArrowUp" || e.key === "k") {
                e.preventDefault();
                const prev =
                  inboxList[(idx <= 0 ? inboxList.length : idx) - 1];
                setKbFocusId(prev.id);
              } else if (e.key === "Enter" && cur) {
                e.preventDefault();
                toggleExpand(cur);
              } else if (e.key === "F2" && cur) {
                e.preventDefault();
                skipTitleBlur.current = false;
                setTitleDraft(cur.title);
                setEditingId(cur.id);
              } else if (e.key === "x" && cur && !cur.recurrence) {
                e.preventDefault();
                completeTodo(cur);
              } else if (e.key === "s" && cur) {
                e.preventDefault();
                void runAutoSchedule(cur);
              }
            }}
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
                      disabled={autoIds.has(todo.id)}
                      onClick={() => void runAutoSchedule(todo)}
                    >
                      <CalendarClock
                        size={14}
                        strokeWidth={2}
                        className={autoIds.has(todo.id) ? "inbox-spin" : undefined}
                        aria-hidden="true"
                      />
                    </button>
                    {!todo.done && !todo.recurrence && !todo.isException && (
                      <button
                        type="button"
                        className="inbox-todo-icon"
                        aria-label="拆解任务"
                        title="AI 拆解"
                        disabled={splitIds.has(todo.id)}
                        onClick={() => void runSplitTask(todo)}
                      >
                        <ListTree
                          size={14}
                          strokeWidth={2}
                          className={splitIds.has(todo.id) ? "inbox-spin" : undefined}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    <ConfirmPopover
                      message="确认删除？"
                      onConfirm={() => {
                        handleDeleteTask(todo.id);
                        if (expanded) closeExpanded(undefined);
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
                return (
                  <div
                    key={todo.id}
                    role="option"
                    aria-selected={kbFocusId === todo.id}
                    onClick={() => setKbFocusId(todo.id)}
                    className={`inbox-todo prio-${todo.priority}${expanded ? " expanded" : ""}${!hasMeta && !expanded ? " slim" : ""}${kbFocusId === todo.id ? " kb-focus" : ""} widget-todo`}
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
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === "Enter") finishTodoTitle(todo, true);
                            else if (e.key === "Escape")
                              finishTodoTitle(todo, false);
                          }}
                          onBlur={() => {
                            if (skipTitleBlur.current) {
                              skipTitleBlur.current = false;
                              return;
                            }
                            finishTodoTitle(todo, true);
                          }}
                        />
                      ) : (
                        <p
                          className="inbox-todo-title"
                          title="双击编辑标题"
                          onDoubleClick={() => {
                            skipTitleBlur.current = false;
                            setTitleDraft(todo.title);
                            setEditingId(todo.id);
                          }}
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
          <div className="widget-today-bar" title={loadTooltip}>
            <span className="widget-today-date">{todayDateText}</span>
            <div className="schedule-load widget-load" aria-label="今日负载">
              <div
                className={`schedule-load-bar${loadRate > 0.8 ? " over" : ""}`}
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
              >
                {fmtLoadHours(loadTotal)}/{fmtLoadHours(WORK_HOURS)}
                {loadRate > 1
                  ? ` 超${fmtLoadHours(loadTotal - WORK_HOURS)}`
                  : ""}
              </span>
            </div>
          </div>

          {todayAllDayEvents.length > 0 && (
            <div className="widget-allday">
              <button
                type="button"
                className="widget-allday-toggle"
                aria-expanded={allDayExpanded}
                onClick={() => {
                  if (todayAllDayEvents.length === 1) {
                    const rect = document
                      .querySelector(".widget-allday")
                      ?.getBoundingClientRect();
                    if (rect) openDetail(todayAllDayEvents[0].id, rect);
                  } else {
                    setAllDayExpanded((v) => !v);
                  }
                }}
              >
                <span className="widget-allday-badge">全天</span>
                <span className="widget-allday-title">
                  {todayAllDayEvents[0].title}
                </span>
                {todayAllDayEvents.length > 1 && (
                  <span className="widget-allday-more">
                    +{todayAllDayEvents.length - 1}
                  </span>
                )}
              </button>
              {allDayExpanded && todayAllDayEvents.length > 1 && (
                <div className="widget-allday-list">
                  {todayAllDayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      className={`widget-allday-item${ev.done ? " done" : ""}`}
                      onClick={(e) =>
                        openDetail(ev.id, e.currentTarget.getBoundingClientRect())
                      }
                    >
                      {ev.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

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

          {detail && detailTask && (
            <div
              className="schedule-detail"
              role="dialog"
              aria-label="日程详情"
              ref={detailRef}
              style={{ left: detail.left, top: detail.top }}
            >
              <div className="schedule-detail-topbar">
                {!detailTask.recurrence && (
                  <button
                    type="button"
                    className={`schedule-detail-done${detailTask.done ? " on" : ""}`}
                    aria-label={detailTask.done ? "撤销完成" : "标记完成"}
                    title={detailTask.done ? "撤销完成" : "完成"}
                    onClick={() =>
                      handleUpdateTask(detailTask.id, { done: !detailTask.done })
                    }
                  >
                    <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="关闭详情"
                  title="关闭 (Esc)"
                  onClick={() => closeDetail(true)}
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              {editingTitle ? (
                <input
                  className="schedule-detail-title-input"
                  aria-label="日程标题"
                  value={titleDraft}
                  maxLength={TITLE_MAX_LEN}
                  autoFocus
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") finishDetailTitle(true);
                    else if (e.key === "Escape") {
                      e.stopPropagation();
                      finishDetailTitle(false);
                    }
                  }}
                  onBlur={() => {
                    if (skipTitleBlur.current) {
                      skipTitleBlur.current = false;
                      return;
                    }
                    finishDetailTitle(true);
                  }}
                />
              ) : (
                <p
                  className="schedule-detail-title"
                  role="button"
                  tabIndex={0}
                  title="点击编辑标题"
                  onClick={() => {
                    skipTitleBlur.current = false;
                    setTitleDraft(detailTask.title);
                    setEditingTitle(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      skipTitleBlur.current = false;
                      setTitleDraft(detailTask.title);
                      setEditingTitle(true);
                    }
                  }}
                >
                  {detailTask.title}
                </p>
              )}
              <div className="schedule-detail-meta">
                <Clock size={13} strokeWidth={2} aria-hidden="true" />
                <span>
                  {detailTask.allDay
                    ? `${detailDateText} 全天`
                    : `${detailDateText} ${fmtTime(detailTask.start)}${detailTask.end ? ` – ${fmtTime(detailTask.end)}` : ""}`}
                </span>
                <div className="schedule-detail-project-wrap">
                  <button
                    type="button"
                    className="schedule-detail-project-btn"
                    aria-expanded={projectMenuOpen}
                    onClick={() => setProjectMenuOpen((v) => !v)}
                  >
                    {detailProject ? (
                      <>
                        <i style={{ background: detailProject.color }} />
                        <span>{detailProject.name}</span>
                      </>
                    ) : (
                      <span>无项目</span>
                    )}
                    <ChevronDown size={11} strokeWidth={2} aria-hidden="true" />
                  </button>
                  {projectMenuOpen && (
                    <div
                      className="widget-project-menu"
                      role="menu"
                      aria-label="选择项目"
                    >
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={!detailTask.project}
                        className={`schedule-detail-project-opt${!detailTask.project ? " on" : ""}`}
                        onClick={() => {
                          setProjectMenuOpen(false);
                          if (detailTask.project) {
                            handleUpdateTask(detailTask.id, { project: undefined });
                          }
                        }}
                      >
                        无项目
                      </button>
                      {projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={detailTask.project === p.name}
                          className={`schedule-detail-project-opt${detailTask.project === p.name ? " on" : ""}`}
                          onClick={() => {
                            setProjectMenuOpen(false);
                            if (detailTask.project !== p.name) {
                              handleUpdateTask(detailTask.id, { project: p.name });
                            }
                          }}
                        >
                          <i style={{ background: p.color }} />
                          <span>{p.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="schedule-detail-allday">
                <span className="schedule-detail-allday-label">全天</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!detailTask.allDay}
                  aria-label="全天"
                  className={`schedule-detail-switch${detailTask.allDay ? " on" : ""}`}
                  onClick={() =>
                    handleUpdateTask(detailTask.id, { allDay: !detailTask.allDay })
                  }
                />
              </div>
              <div className="schedule-detail-note-wrap">
                <textarea
                  className="schedule-detail-note"
                  aria-label="备注"
                  value={noteDraft}
                  maxLength={NOTE_MAX_LEN}
                  rows={2}
                  placeholder="添加备注…"
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={commitNote}
                />
                <span className="schedule-detail-note-count">
                  {noteDraft.length}/{NOTE_MAX_LEN}
                </span>
              </div>
              <div className="schedule-detail-subtasks">
                <SubtaskList
                  items={detailTask.checklist ?? []}
                  onChange={(rows) =>
                    handleUpdateTask(detailTask.id, { checklist: rows })
                  }
                />
              </div>
              <div className="schedule-detail-attrs">
                <div className="inbox-todo-attr-row">
                  {!detailTask.allDay && (
                    <div className="inbox-pill-group" role="group" aria-label="耗时">
                      <Timer
                        size={14}
                        strokeWidth={2}
                        className="inbox-pill-icon"
                        aria-hidden="true"
                      />
                      {DURATION_PRESETS.map((p) => {
                        const active =
                          detailTask.end !== undefined &&
                          Math.round((detailTask.end - detailTask.start) * 60) ===
                            p.minutes;
                        return (
                          <button
                            key={p.minutes}
                            type="button"
                            aria-pressed={active}
                            className={`inbox-todo-duration${active ? " on" : ""}`}
                            onClick={() => applyDetailDuration(p.minutes)}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="inbox-pill-group" role="group" aria-label="优先级">
                    <Flag
                      size={14}
                      strokeWidth={2}
                      className="inbox-pill-icon"
                      aria-hidden="true"
                    />
                    {(["high", "medium", "low"] as const).map((pl) => (
                      <button
                        key={pl}
                        type="button"
                        aria-pressed={detailTask.priority === pl}
                        style={{ color: PRIORITY_COLORS[pl] }}
                        className={`inbox-todo-prio-item${detailTask.priority === pl ? " on" : ""}`}
                        aria-label={`优先级${{ high: "高", medium: "中", low: "低" }[pl]}`}
                        onClick={() => {
                          if (pl !== detailTask.priority)
                            queueEdit({ priority: pl });
                        }}
                      >
                        <i />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="inbox-todo-time-row">
                  <RecurrenceTrigger
                    recurrence={detailTask.recurrence}
                    anchorOffset={detailTask.dateOffset}
                    open={recurrenceOpen}
                    disabled={detailTask.isException}
                    disabledLabel="单次例外"
                    onToggle={() => {
                      setRecurrenceOpen((v) => !v);
                      setDetailWhenOpen(false);
                    }}
                  />
                  {!detailTask.allDay && (
                    <WhenPicker
                      value={detailWhenDraft}
                      onChange={setDetailWhenDraft}
                      open={detailWhenOpen}
                      onOpenChange={(o) => {
                        setDetailWhenOpen(o);
                        if (o) setRecurrenceOpen(false);
                      }}
                      confirmDisabled={!detailWhenChanged}
                      onConfirm={() => {
                        applyDetailWhen();
                        setDetailWhenOpen(false);
                      }}
                    />
                  )}
                  {!detailTask.isException && (
                    <RecurrencePanel
                      recurrence={detailTask.recurrence}
                      anchorOffset={detailTask.dateOffset}
                      open={recurrenceOpen}
                      onClose={() => setRecurrenceOpen(false)}
                      onChange={(next) => {
                        if (!next && detailTask.recurrence) {
                          handleUpdateTask(
                            detailTask.id,
                            { recurrence: undefined },
                            { mode: "following", date: dateKeyOfOffset(0) },
                          );
                          return;
                        }
                        handleUpdateTask(detailTask.id, { recurrence: next });
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="schedule-detail-footer">
                {!detailTask.recurrence && (
                  <button
                    type="button"
                    className="widget-detail-back-btn"
                    title="退回收件箱"
                    onClick={() => {
                      handleUpdateTask(detailTask.id, {
                        start: undefined,
                        end: undefined,
                        dateOffset: undefined,
                      });
                      setDetail(null);
                    }}
                  >
                    <Inbox size={13} strokeWidth={2} aria-hidden="true" />
                    <span>退回</span>
                  </button>
                )}
                <ConfirmPopover
                  message={
                    detailTask.recurrence ? "删除重复日程" : "确认删除？"
                  }
                  actions={
                    detailTask.recurrence
                      ? [
                          {
                            text: "仅本次",
                            tone: "danger-outline",
                            onClick: () => {
                              handleDeleteTask(detailTask.id, {
                                mode: "this",
                                date: dateKeyOfOffset(0),
                              });
                              setDetail(null);
                            },
                          },
                          {
                            text: "本次及后续",
                            tone: "danger-outline",
                            onClick: () => {
                              handleDeleteTask(detailTask.id, {
                                mode: "following",
                                date: dateKeyOfOffset(0),
                              });
                              setDetail(null);
                            },
                          },
                          {
                            text: "全部",
                            onClick: () => {
                              handleDeleteTask(detailTask.id);
                              setDetail(null);
                            },
                          },
                        ]
                      : undefined
                  }
                  onConfirm={() => {
                    handleDeleteTask(detailTask.id);
                    setDetail(null);
                  }}
                  buttonClass="schedule-detail-delete"
                  buttonTitle="删除"
                  icon={<Trash2 size={13} strokeWidth={2} aria-hidden="true" />}
                  label="删除"
                />
              </div>
              {pendingEdit && (
                <div
                  className="schedule-detail-apply"
                  role="dialog"
                  aria-label="修改范围"
                >
                  <p className="schedule-detail-apply-message">修改范围</p>
                  <div className="schedule-detail-apply-actions">
                    <button
                      type="button"
                      className="schedule-detail-apply-action"
                      onClick={() => {
                        handleUpdateTask(detailTask.id, pendingEdit, {
                          mode: "this",
                          date: dateKeyOfOffset(0),
                        });
                        setPendingEdit(null);
                        setDetail(null);
                      }}
                    >
                      仅本次
                    </button>
                    <button
                      type="button"
                      className="schedule-detail-apply-action"
                      onClick={() => {
                        handleUpdateTask(detailTask.id, pendingEdit, {
                          mode: "following",
                          date: dateKeyOfOffset(0),
                        });
                        setPendingEdit(null);
                        setDetail(null);
                      }}
                    >
                      本次及后续
                    </button>
                    <button
                      type="button"
                      className="schedule-detail-apply-action"
                      onClick={() => {
                        handleUpdateTask(detailTask.id, pendingEdit);
                        setPendingEdit(null);
                      }}
                    >
                      全部
                    </button>
                    <button
                      type="button"
                      className="schedule-detail-apply-cancel"
                      onClick={() => {
                        setPendingEdit(null);
                        setNoteDraft(detailTask.note ?? "");
                      }}
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {scopeAsk && (
            <SeriesScopeAsk
              x={scopeAsk.x}
              y={scopeAsk.y}
              title="修改范围"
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
