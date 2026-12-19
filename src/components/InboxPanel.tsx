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
  durationText,
} from "../data/tasks";
import { TODO_MIME } from "../lib/dnd";
import { errDetail, fetchEstimateHint, manualPickToRelative, scheduleToISO } from "../lib/api";
import { dispatchCanvasJump } from "../lib/shortcuts";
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

// 展开卡属性草稿类型（draft state）：四键全量装载，收起时与原任务对比提交
type EditDraft = Pick<Task, "minutes" | "duration" | "priority" | "recurrence">;

// 透传给 CopilotPanel 等既有调用方（单源在 TaskEditControls.tsx）
export { DURATION_PRESETS };

// 优先级排序权重（高 → 低），同优先级保持原序（sort 稳定）
const PRIORITY_ORDER: Record<Task["priority"], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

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
  // 视口 + 短暂高亮。props 驱动（seq 依赖）——挂载后必达且同 id 可重复触发
  focusTask?: { id: string; seq: number } | null;
  // 空态动作（2026-11-17 批 1）：快速添加 / 去数据源 / 启动失败重试
  onQuickAdd?: () => void;
  onOpenData?: () => void;
  loadError?: string | null;
  onRetry?: () => void;
}) {
  // 快筛胶囊（Batch 3）：全部 / 高优 / ≤30m 碎片任务
  const [quickFilter, setQuickFilter] = useState<"all" | "high" | "short">("all");
  // 头部开关（默认关）：inbox=只看未归属项目的，project=只看未排期的；
  // project 模式受控化（2026-11-10 项目筛选联动）——App 传入 projectToggleOn 时
  // 开关值走 App 态（打开同步触发中栏日历过滤），本地 state 仅 inbox 模式使用
  const [toggleOn, setToggleOn] = useState(false);
  const toggleValue =
    mode === "project" && projectToggleOn !== undefined
      ? projectToggleOn
      : toggleOn;
  // 列表排序（默认按优先级高→低，仅作用于未排期组；再点头部按钮切回原序）
  const [byPriority, setByPriority] = useState(true);
  // 编辑区单开（同时只展开一张卡）；noteDraft 为展开卡的备注草稿（onBlur 提交，展开时装载）
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  // 重复规则面板展开态（换目标/收起/删除即收起）
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  // 「安排时间」手选草稿（datetime-local 格式串 "YYYY-MM-DDTHH:mm"；换目标/收起即
  // 清空——手选是即时动作不落任务，无需像 noteDraft 那样显式落盘）
  const [whenDraft, setWhenDraft] = useState("");
  // 重复系列执行时刻手选草稿（"HH:mm"；展开时装载当前执行时刻——改期钮确认提交，
  // 同 whenDraft 草稿生命周期）。2026-11-11 统一批：时刻面板点时/分写草稿不提交
  const [timeDraft, setTimeDraft] = useState("");
  // 日期面板开合态（2026-10-26 抽 WhenPicker 共享组件：月历/时间列/滚动定位/
  // 点外即收全部内置，开合受控留在消费侧——管与重复面板的互斥）
  const [whenOpen, setWhenOpen] = useState(false);
  // 重复系列执行时刻面板开合态（2026-11-10 问题 2：WhenTimePicker 时刻版，同互斥管理）
  const [timeOpen, setTimeOpen] = useState(false);
  // 标题内联编辑单开（双击进入）；titleDraft 为草稿
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  // 展开卡属性草稿（2026-10-26 四点完善第 4 点）：耗时/优先级/重复编辑中不实时
  // PATCH——优先级直发会立即触发列表重排、卡片跳位打断编辑；收起编辑区时统一
  // 对比提交（备注 noteDraft 与手选 whenDraft 本就是草稿态，各走各的提交点）
  const [draft, setDraft] = useState<EditDraft | null>(null);
  // Enter/Esc 主动退出标题编辑后，吞掉 input 卸载可能触发的 blur，防二次提交
  const skipTitleBlur = useRef(false);
  // 智能安排在途态（按卡 id 集合独立锁定，不再锁死整页其他待办）
  const [autoIds, setAutoIds] = useState<Set<string>>(() => new Set());
  const [iceIds, setIceIds] = useState<Set<string>>(() => new Set());
  const [splitIds, setSplitIds] = useState<Set<string>>(() => new Set());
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

  // 键盘流焦点行 id（非编辑态 ↑/↓/j/k 游走、Enter 展开、F2 改标题、x 完成、s 智能安排、Delete 触发确认删除）
  const [kbFocusId, setKbFocusId] = useState<string | null>(null);
  const showSchedToast = (text: string, iso: string) => {
    setNotice({ text, jumpIso: iso, durationMs: 6000 });
  };

  // 共用按卡在途锁封装（消除 runAutoSchedule / runIcebreak 重复锁与提示计时）
  const runCardAction = async (
    todo: Task,
    busySet: Set<string>,
    setBusy: React.Dispatch<React.SetStateAction<Set<string>>>,
    exec: () => Promise<Task | void>,
    formatScheduled: (t: Task) => string,
    fallbackDone: string,
    fallbackErr: string,
  ) => {
    if (busySet.has(todo.id)) return;
    setBusy((prev) => new Set(prev).add(todo.id));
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
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(todo.id);
        return next;
      });
    }
  };

  // 单卡智能安排：按卡独立在途态，不锁全页
  const runAutoSchedule = (todo: Task) =>
    runCardAction(
      todo,
      autoIds,
      setAutoIds,
      () => onAutoSchedule(todo.id),
      (res) => `已排入 ${scheduleText(res as ScheduledTask)}`,
      `已安排「${todo.title}」`,
      "安排失败，请重试",
    );

  const runIcebreak = (todo: Task) => {
    if (!onIcebreakTask) return;
    return runCardAction(
      todo,
      iceIds,
      setIceIds,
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

  // 备注提交：trim 空归 undefined 抹字段，仅变更才写回（幂等）。收起路径必须显式调用——
  // 收起即卸载 textarea，聚焦元素被移除时 Chromium 不触发 blur，onBlur 提交永不执行
  //（此前假设"blur 先于收起"是错的，收起即丢稿的根因）
  const finishNote = (todo: Task | undefined) => {
    if (!todo) return;
    const note = noteDraft.trim() || undefined;
    if (note !== todo.note) onUpdateTask(todo.id, { note });
  };

  // 属性草稿统一提交：与原任务逐键对比，变更键组装单次 patch 合并 PATCH（含
  // 「不重复」→ recurrence: undefined——toTaskPatch 按 in 判键翻译 null 清空）；
  // recurrence 深比较（setRecurrenceFreq 每次产新对象，浅比较必误判）。
  // 已排期任务跳过 minutes/duration 键——后端不变式 duration_mins ≡ end-start
  // 强制重算，此通道发了也会被覆盖（陈旧草稿回写反致前后端漂移）；改时长走
  // 耗时档位直发 onScheduleChange（见 attr-row），与卡片拉伸同链路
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
    )
      patch.recurrence = draft.recurrence;
    if (Object.keys(patch).length) onUpdateTask(todo.id, patch);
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

  // 统一展开单点（列表点击与搜索定位共用）：先落盘旧卡备注/属性草稿，再原子装载新卡
  // 全部编辑态；不静默提交 whenDraft（日期排期/改期必须显式点击确认按钮）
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
    // 已排期非重复卡（含例外实体行，recurrence_rule=NULL 天然单次）：日期药丸装载
    // 当前排期时刻作改期基准；重复系列时刻药丸装载当前执行时刻作改时间基准
    setWhenDraft(
      isScheduled(todo) && !todo.recurrence ? scheduledPickValue(todo) : "",
    );
    setTimeDraft(
      isScheduled(todo) && todo.recurrence ? fmtTime(todo.start) : "",
    );
  };

  // 统一收起单点：显式落盘备注与属性草稿（不静默排期/改期），清空全部编辑态
  const closeExpanded = (todo: Task | undefined) => {
    finishNote(todo);
    flushDraft(todo);
    setDraft(null);
    setExpandedId(null);
    setRecurrenceOpen(false);
    setWhenOpen(false);
    setTimeOpen(false);
    setWhenDraft("");
    setTimeDraft("");
  };

  // 编辑区开关：点已展开卡收起，点新卡换目标并装载该卡草稿
  const toggleExpand = (todo: Task) => {
    if (expandedId === todo.id) {
      closeExpanded(todo);
      return;
    }
    openCard(todo);
  };

  // 展开态点卡片外任意处或按 Esc 自动收起（子面板/确认气泡在 capture 阶段先处理 Esc）
  useEffect(() => {
    if (expandedId === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest(".inbox-todo.expanded")) return;
      const todo = tasks.find((t) => t.id === expandedId);
      closeExpanded(todo);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || editingId !== null) return;
      const todo = tasks.find((t) => t.id === expandedId);
      closeExpanded(todo);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 依赖为刻意子集：草稿/展开/标题编辑态驱动重建；closeExpanded/tasks 用收起时刻闭包快照
  }, [expandedId, noteDraft, draft, editingId]);

  // 搜索定位（2026-11-06 搜索批）：App 递增 seq 触发——展开目标卡、滚入视口、
  // 短暂高亮。scrollIntoView 走 data-task-id 直查（切页刚挂载时任务已在 App 内存
  // state，首渲染即含目标卡，effect 时 DOM 已提交）；目标不可见（如收件箱页开关
  // 过滤）时静默无操作，用户再点一次同结果——可接受的小缝隙
  const [focusFlash, setFocusFlash] = useState<string | null>(null);
  // 预估校准提示（2026-11-06 批 E1）：展开时按任务标题拉同类历史时长；已填估时
  // 与均值偏差 >25% 且样本 ≥2 才展示「同类均值 X · 采纳」——采纳写入属性草稿
  // （收起时 flushDraft 统一提交，与估时药丸同一条链路）
  const [estHint, setEstHint] = useState<{
    avg_min: number | null;
    count: number;
  } | null>(null);
  useEffect(() => {
    setEstHint(null);
    if (expandedId === null) return;
    const todo = tasks.find((t) => t.id === expandedId);
    if (!todo) return;
    let alive = true;
    fetchEstimateHint(todo.title)
      .then((h) => alive && setEstHint(h))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tasks 变化不重拉：展开时刻快照即可，下次展开自然刷新（同 title 口径）
  }, [expandedId]); // title 变更不重拉（编辑中提示跳变扰人）；下次展开自然刷新
  useEffect(() => {
    if (!focusTask) return;
    const target = tasks.find((t) => t.id === focusTask.id);
    if (target) {
      openCard(target);
    }
    setFocusFlash(focusTask.id);
    document
      .querySelector(`[data-task-id="${focusTask.id}"]`)
      ?.scrollIntoView({ block: "center" });
    const t = window.setTimeout(() => setFocusFlash(null), 1600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTask?.seq]);

  // 标题编辑收尾：commit 时 trim 非空且有变更才写回，否则保留原标题
  const finishTitle = (todo: Task, commit: boolean) => {
    if (commit) {
      const title = titleDraft.trim();
      if (title && title !== todo.title) onUpdateTask(todo.id, { title });
    }
    skipTitleBlur.current = true;
    setEditingId(null);
  };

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
    // 已排期是时间承诺，两种排序下恒保持时间序；未排期组默认按优先级高→低（可切回原序）
    list = mine.sort((a, b) => {
      if (isScheduled(a) !== isScheduled(b)) return isScheduled(a) ? 1 : -1;
      if (isScheduled(a) && isScheduled(b))
        return a.dateOffset - b.dateOffset || a.start - b.start;
      return byPriority
        ? PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
        : 0;
    });
  } else {
    // filter 返回新数组，原地排序无副作用；已完成行隐藏（口径同 project 分支注释）
    list = tasks.filter(
      (t) => !isScheduled(t) && !t.done && (toggleOn || !t.project),
    );
    if (byPriority)
      list = list.sort(
        (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
      );
  }
  if (quickFilter === "high") {
    list = list.filter((t) => t.priority === "high");
  } else if (quickFilter === "short") {
    list = list.filter((t) => typeof t.minutes === "number" && t.minutes > 0 && t.minutes <= 30);
  }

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
            className={`inbox-sort${byPriority ? " on" : ""}`}
            title={byPriority ? "按优先级排序" : "按默认排序"}
            aria-label="切换优先级排序"
            aria-pressed={byPriority}
            onClick={() => setByPriority((v) => !v)}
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
              aria-pressed={quickFilter === id}
              className={`inbox-filter-pill${quickFilter === id ? " active" : ""}`}
              onClick={() => setQuickFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="inbox-list"
          role="listbox"
          aria-label={mode === "project" ? "项目任务列表" : "收件箱待办列表"}
          aria-activedescendant={kbFocusId ? `inbox-item-${kbFocusId}` : undefined}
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
            )
              return;
            if (list.length === 0) return;
            const idx = kbFocusId ? list.findIndex((t) => t.id === kbFocusId) : -1;
            const current = idx >= 0 ? list[idx] : list[0];
            if (e.key === "ArrowDown" || e.key === "j") {
              e.preventDefault();
              const next = list[(idx + 1 + list.length) % list.length];
              setKbFocusId(next.id);
              document
                .querySelector(`.inbox-todo[data-task-id="${next.id}"]`)
                ?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "ArrowUp" || e.key === "k") {
              e.preventDefault();
              const prev = list[(idx <= 0 ? list.length : idx) - 1];
              setKbFocusId(prev.id);
              document
                .querySelector(`.inbox-todo[data-task-id="${prev.id}"]`)
                ?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter" && current) {
              e.preventDefault();
              toggleExpand(current);
            } else if (e.key === "F2" && current) {
              e.preventDefault();
              skipTitleBlur.current = false;
              setTitleDraft(current.title);
              setEditingId(current.id);
            } else if (e.key === "x" && current && !current.recurrence && !current.done) {
              e.preventDefault();
              completeTodo(current);
            } else if (e.key === "s" && current && !isScheduled(current)) {
              e.preventDefault();
              void runAutoSchedule(current);
            } else if (e.key === "Delete" && current) {
              e.preventDefault();
              const delBtn = document.querySelector<HTMLButtonElement>(
                `.inbox-todo[data-task-id="${current.id}"] .inbox-todo-icon.del`,
              );
              delBtn?.click();
            }
          }}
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
              const hasMeta = Boolean(
                todo.duration || scheduled || proj || stalled || hasChecklist,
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
                      disabled={autoIds.has(todo.id)}
                      onClick={() => void runAutoSchedule(todo)}
                    >
                      <CalendarClock
                        size={14}
                        strokeWidth={2}
                        className={
                          autoIds.has(todo.id) ? "inbox-spin" : undefined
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
                      disabled={splitIds.has(todo.id)}
                      onClick={() => {
                        if (splitIds.has(todo.id)) return;
                        setSplitIds((prev) => new Set(prev).add(todo.id));
                        void onSplitTask(todo.id)
                          .catch((e) =>
                            showNotice(
                              errDetail(e, "拆解失败，请重试"),
                              true,
                            ),
                          )
                          .finally(() =>
                            setSplitIds((prev) => {
                              const next = new Set(prev);
                              next.delete(todo.id);
                              return next;
                            }),
                          );
                      }}
                    >
                      <ListTree
                        size={14}
                        strokeWidth={2}
                        className={
                          splitIds.has(todo.id) ? "inbox-spin" : undefined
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
                      if (expanded) {
                        setExpandedId(null);
                        setNoteDraft("");
                        setDraft(null);
                        setRecurrenceOpen(false);
                        setWhenOpen(false);
                        setTimeOpen(false);
                        setWhenDraft("");
                        setTimeDraft("");
                      }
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
              return (
                <div
                  key={todo.id}
                  id={`inbox-item-${todo.id}`}
                  role="option"
                  aria-selected={kbFocusId === todo.id}
                  className={`inbox-todo prio-${todo.priority}${scheduled && todo.recurrence ? " plain" : ""}${todo.done ? " done" : ""}${expanded ? " expanded" : ""}${!hasMeta && !expanded ? " slim" : ""}${focusFlash === todo.id ? " focus-flash" : ""}${kbFocusId === todo.id ? " kb-focus" : ""}`}
                  data-task-id={todo.id}
                  onClick={() => setKbFocusId(todo.id)}
                  /* 拖拽（2026-11-10 已排期单次行放开，与待办一致）：未排期全可拖
                     （含系列——拖入日历 = 首次排期，规则成系列预设）；已排期仅单次
                     可拖（拖入 = 保时长平移改期，时长靠不变式 minutes ≡ end-start
                     在落点换算保真）；已排期重复系列禁拖——列表行是系列语义，拖一下
                     = 重锚定整系列基准日（所有实例跟着挪），误伤面太大，实例级改期
                     走日历拖拽既有能力 */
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
                        }
                  }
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
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return; // IME 组合中不抢输入法的 Enter/Esc
                          if (e.key === "Enter") finishTitle(todo, true);
                          else if (e.key === "Escape") finishTitle(todo, false);
                        }}
                        onBlur={() => {
                          // Enter/Esc 已主动退出的卸载 blur 被吞掉，仅失焦路径走到这里（保存）
                          if (skipTitleBlur.current) {
                            skipTitleBlur.current = false;
                            return;
                          }
                          finishTitle(todo, true);
                        }}
                      />
                    ) : (
                      <p
                        className="inbox-todo-title"
                        title="双击编辑标题"
                        onDoubleClick={() => {
                          // 重置守卫，防上次残留误吞本次编辑的失焦保存
                          skipTitleBlur.current = false;
                          setTitleDraft(todo.title);
                          setEditingId(todo.id);
                        }}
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
                            disabled={!onIcebreakTask || iceIds.has(todo.id)}
                            title={`推迟 ${todo.rescheduleCount} 次 · 15m 破冰`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void runIcebreak(todo);
                            }}
                          >
                            <Zap size={10} strokeWidth={2} />
                            {iceIds.has(todo.id) ? "破冰中…" : `×${todo.rescheduleCount} 破冰`}
                          </button>
                        )}
                        {scheduled || todo.duration ? (
                          <>
                            <Clock size={13} strokeWidth={2} />
                            <span>
                              {scheduled ? scheduleText(todo) : todo.duration}
                            </span>
                          </>
                        ) : null}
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
                            if (draft.minutes === p.minutes) {
                              setDraft({
                                ...draft,
                                minutes: undefined,
                                duration: undefined,
                              });
                              return;
                            }
                            setDraft({
                              ...draft,
                              minutes: p.minutes,
                              duration: p.duration,
                            });
                          }}
                          onPickPriority={(p) =>
                            setDraft({ ...draft, priority: p })
                          }
                        />
                        {/* 预估校准提示（批 E1）：已填估时与同类历史均值偏差 >25% 且
                            样本 ≥2 时显示；采纳写入属性草稿（flushDraft 统一提交） */}
                        {!scheduled &&
                          draft.minutes !== undefined &&
                          estHint !== null &&
                          estHint.count >= 2 &&
                          estHint.avg_min !== null &&
                          Math.abs(draft.minutes - estHint.avg_min) /
                            estHint.avg_min >
                            0.25 && (
                            <div className="inbox-est-hint">
                              <span>
                                历史均值 {durationText(estHint.avg_min)}（{estHint.count} 次）
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    minutes: estHint.avg_min!,
                                    duration: durationText(estHint.avg_min!),
                                  })
                                }
                              >
                                采纳
                              </button>
                            </div>
                          )}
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
        <Calendar size={13} strokeWidth={2} />
        <span>拖入日历排期 · 方向键 / Enter 导航</span>
      </footer>
    </section>
  );
}

// （ui-convergence 票 03）memo：条件挂载面板，外壳无关提交不再陪跑；tasks/项目
// 数据变化照常重渲染
export default memo(InboxPanel);
