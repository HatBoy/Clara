// 日程详情浮层（主窗日历三视图与桌面小部件「今日」页共用的编辑浮层，ADR-0003）：
// 状态机（备注 / 标题 / 改期草稿、重复面板开关、三问缓冲 pendingEdit、项目菜单、会后纪要
// 录入与提炼、拆解进行态与报错、破冰进行态）、存活期关闭路由（Esc / 窗内点外 / 无未决
// 编辑时滚动 / 窗口失焦 force / 子菜单分层关闭）、焦点移入与归还、切换日程时的状态重置
// 全部自持——两处只用同一份，主页面曾先后收到的四项修复（滚动未决编辑拦截、焦点移入 /
// 归还、动态 maxHeight、重复实例完成 mode=this）不再漂移。表面（画布 / 小部件今日页）只
// 保留：定位坐标、SeriesScopeAsk 渲染（与拖拽共用 applyScopePick）、宽度 CSS 覆盖、能力
// 开关 canMinutes（会后纪要结果面只在主窗助手面板）、写回回调。
// 每次打开由表面以新 key 挂载（detail.seq）——重置即重挂，openDetail 复位草稿的旧语义不变。
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type {
  MouseEvent as ReactMouseEvent,
  RefObject,
} from "react";
import {
  Check,
  ChevronDown,
  Clock,
  Inbox,
  ListTree,
  MoreHorizontal,
  NotebookPen,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  dateKeyOfOffset,
  NOTE_MAX_LEN,
  TITLE_MAX_LEN,
  type Project,
  type ScheduledTask,
  type Task,
} from "../data/tasks";
import { errDetail, manualPickToRelative } from "../lib/api";
import { submitMinutes } from "../lib/ai";
import { allDaySpan, detailPickValue, fmtTime, WEEKDAY_NAMES } from "../lib/scheduleTime";
import ConfirmPopover from "./ConfirmPopover";
import SubtaskList from "./SubtaskList";
import {
  RecurrencePanel,
  RecurrenceTrigger,
  TaskAttrRow,
} from "./TaskEditControls";
import WhenPicker from "./WhenPicker";

// 三问气泡（SeriesScopeAsk）的待应用改动：由表面渲染气泡（画布与拖拽 / 拉伸共用同一
// 气泡与 applyScopePick），浮层只算出落点与 move 载荷
export type DetailScopeMove = {
  id: string;
  fromOffset: number; // 原实例日（this 挖空/截断锚）
  newOffset: number; // 仅此/及后续的目标日
  allOffset?: number; // 「所有」分支的重锚定基准日（纯调时刻时与 newOffset 不同）
  start: number;
  end: number | undefined;
};

export type ScheduleDetailPopoverHandle = {
  /** 切视图 / 切 tab 强收：commit=true 先落盘草稿，force=true 丢弃未决重复系列编辑 */
  close: (commit: boolean, force?: boolean) => void;
};

type Props = {
  // 任务本体：重复系列为 events.find(id) 命中的主行（已删则表面不渲染）
  task: ScheduledTask;
  // 被点实例日（相对今天）：纪要入口 / 改期确认 / this·following 的 date 全按它，
  // 不用主行 dateOffset（基准日在过去会让未来实例误判）
  offset: number;
  left: number;
  top: number;
  projects: Project[];
  // 全量任务：会后纪要回看区块按 sourceKey 前缀筛该会议的行动项；不传则区块不显示
  tasks?: Task[];
  // 会后纪要能力开关（仅主页面——结果面只在主窗助手面板，小部件点了看不到产物）
  canMinutes: boolean;
  // 表面的滚动容器：滚动即 force 关（浮层不随滚动移动、锚点漂移必须关）
  scrollRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onUpdateTask: (
    taskId: string,
    patch: Partial<Task>,
    opts?: { mode: "this" | "following" | "all"; date: string },
  ) => void;
  onDeleteTask: (
    taskId: string,
    opts?: { mode: "this" | "following" | "all"; date: string },
  ) => void;
  onScheduleChange: (
    taskId: string,
    dateOffset: number,
    start: number,
    end: number | undefined,
    opts?: { mode: "this" | "following"; date: string },
  ) => void;
  onSplitTask?: (taskId: string) => Promise<void>;
  onIcebreakTask?: (taskId: string) => Promise<Task | void>;
  // 破冰成功且浮层已关闭后的表面副作用（主页面画布跳转到破冰块；小部件无）
  onIcebreakDone?: (front: Task | void) => void;
  // 重复系列改期 / 改耗时：把三问气泡交给表面（与拖拽 / 拉伸同组件同文案）
  onAskScope: (x: number, y: number, move: DetailScopeMove) => void;
};

const ScheduleDetailPopover = forwardRef<ScheduleDetailPopoverHandle, Props>(
  function ScheduleDetailPopover(
    {
      task,
      offset,
      left,
      top,
      projects,
      tasks,
      canMinutes,
      scrollRef,
      onClose,
      onUpdateTask,
      onDeleteTask,
      onScheduleChange,
      onSplitTask,
      onIcebreakTask,
      onIcebreakDone,
      onAskScope,
    },
    ref,
  ) {
    // 备注草稿（打开时装载，失焦/关闭时提交）
    const [noteDraft, setNoteDraft] = useState(task.note ?? "");
    // 标题内联编辑（点击进入）；titleDraft 为草稿
    const [editingTitle, setEditingTitle] = useState(false);
    const [titleDraft, setTitleDraft] = useState("");
    // Enter/Esc 主动退出标题编辑后，吞掉 input 卸载可能触发的 blur，防二次提交（口径同收件箱）
    const skipTitleBlur = useRef(false);
    // 浮层根节点：document 点外关闭时判断落点是否在浮层内；挂载即聚焦
    const rootRef = useRef<HTMLDivElement>(null);
    const lastFocusedRef = useRef<HTMLElement | null>(null);
    // 浮层打开时记下焦点源并移入浮层，关闭（卸载）时归还焦点（F28 键盘/读屏闭环）
    useEffect(() => {
      if (document.activeElement instanceof HTMLElement) {
        lastFocusedRef.current = document.activeElement;
      }
      rootRef.current?.focus({ preventScroll: true });
      return () => {
        const el = lastFocusedRef.current;
        if (el?.isConnected) el.focus({ preventScroll: true });
      };
    }, []);
    // 重复规则面板展开态（每次打开浮层默认收起）
    const [recurrenceOpen, setRecurrenceOpen] = useState(false);
    // 时间编辑行（2026-11-11 四处统一批）：WhenPicker 药丸开合 + 改期草稿
    //（"YYYY-MM-DDTHH:mm"，打开浮层时装载当前排期时刻）——与重复面板互斥。
    // 药丸装载被点实例日（offset）而非主行基准日——重复系列点未来实例时药丸须显示该实例的日期
    const [whenOpen, setWhenOpen] = useState(false);
    const [whenDraft, setWhenDraft] = useState(() =>
      task.allDay ? "" : detailPickValue({ ...task, dateOffset: offset }),
    );
    // 重复系列待应用编辑（三问缓冲）：浮层内改备注/标题/优先级先聚合到此，用户在应用
    // 范围气泡选"仅此 / 及后续 / 所有"才真正提交；有未决编辑时点外/Esc/X 被拦截不关浮层
    //（防丢稿），仅滚动/切视图（锚点失效）与窗口失焦（「我离开了 = 编辑结束」）才真正丢弃；
    // 单次日程与例外实体（无 recurrence）不经此缓冲直发；重复规则编辑也无单次语义直发
    const [pendingEdit, setPendingEdit] = useState<Partial<Task> | null>(null);
    // 会后纪要录入态（2026-11-10）：已结束日程的浮层内联入口——粘贴纪要原文提交
    // 提炼（minutes 卡落助手面板）；浮层重开即复位（同 noteDraft 惯例）。
    // 刻意不挂卸载 abort：在途提炼不随浮层关闭中断（成功本就关浮层，结果落助手面板）
    const [minutesOpen, setMinutesOpen] = useState(false);
    const [minutesText, setMinutesText] = useState("");
    const [minutesBusy, setMinutesBusy] = useState(false);
    const [minutesError, setMinutesError] = useState<string | null>(null);
    const minutesAbortRef = useRef<AbortController | null>(null);
    const [projectMenuOpen, setProjectMenuOpen] = useState(false);
    const [projectMenuPos, setProjectMenuPos] = useState<{
      left: number;
      top: number;
    } | null>(null);
    const [moreMenuOpen, setMoreMenuOpen] = useState(false);
    const [splitting, setSplitting] = useState(false);
    const [splitError, setSplitError] = useState<string | null>(null);
    const [icebreaking, setIcebreaking] = useState(false);
    const detailProject = task.project
      ? projects.find((p) => p.name === task.project)
      : undefined;

    // 浮层内子菜单（项目下拉 / 底栏更多）点外即收 + capture Esc 分层关闭（F21）
    useEffect(() => {
      if (!projectMenuOpen && !moreMenuOpen) return;
      const onDown = (e: PointerEvent) => {
        const target = e.target as HTMLElement;
        if (
          projectMenuOpen &&
          !target.closest(
            ".schedule-detail-project-menu, .schedule-detail-project-btn",
          )
        ) {
          setProjectMenuOpen(false);
        }
        if (
          moreMenuOpen &&
          !target.closest(".schedule-detail-more-menu, .schedule-detail-more-btn")
        ) {
          setMoreMenuOpen(false);
        }
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape" && !e.isComposing) {
          e.stopPropagation();
          setProjectMenuOpen(false);
          setMoreMenuOpen(false);
        }
      };
      document.addEventListener("pointerdown", onDown);
      document.addEventListener("keydown", onKey, true);
      return () => {
        document.removeEventListener("pointerdown", onDown);
        document.removeEventListener("keydown", onKey, true);
      };
    }, [projectMenuOpen, moreMenuOpen]);

    // 浮层时间行用绝对日期 + 周几（周/月视图点开时"哪天"比"今天/明天"信息量大）
    const detailDate = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getMonth() + 1}月${d.getDate()}日 周${WEEKDAY_NAMES[d.getDay()]}`;
    };

    // 改期确认钮可用态（时间属性行日期药丸 → footer 钮确认）：草稿换算与**被点
    // 实例**（offset）不同才可确认——重复系列主行 dateOffset 是基准日，
    // 用它对比会误判（点未来实例选未来另一天 = 与基准同 ≠ 未修改）
    const whenRel =
      task.allDay || !whenDraft ? null : manualPickToRelative(whenDraft);
    const whenChanged =
      !!whenRel && (whenRel.dateOffset !== offset || whenRel.start !== task.start);

    // 编辑提交入口：重复系列的备注/标题/优先级先进三问缓冲（多字段聚合，等范围选择），
    // 单次日程/例外实体直发——例外实体已是物理行，编辑即改自己，无三问。
    // 返回是否进了缓冲（closeDetail 据此拦截关闭防丢稿）。读 ref 而非渲染闭包：失焦路径的
    // closeDetail 来自挂载一次的监听闭包，对端窗若刚改了同一日程的重复规则，按旧值会误路由
    const taskRef = useRef(task);
    taskRef.current = task; // latest-ref 模式：供挂载一次的关闭监听闭包读最新日程
    const queueEdit = (patch: Partial<Task>): boolean => {
      const t = taskRef.current;
      if (t.recurrence) {
        setPendingEdit((p) => ({ ...(p ?? {}), ...patch }));
        return true;
      }
      onUpdateTask(t.id, patch);
      return false;
    };

    // 备注提交：trim 空归 undefined 抹字段，仅变更才写回（幂等）；重复系列经 queueEdit 进缓冲
    const commitNote = (): boolean => {
      const t = taskRef.current;
      const note = noteDraft.trim() || undefined;
      if (note === t.note) return false;
      return queueEdit({ note });
    };

    // 标题编辑收尾（口径同收件箱）：commit 时 trim 非空且有变更才写回；重复系列经 queueEdit 进缓冲
    const finishTitle = (commit: boolean): boolean => {
      let queued = false;
      const t = taskRef.current;
      if (commit) {
        const title = titleDraft.trim();
        if (title && title !== t.title) queued = queueEdit({ title });
      }
      skipTitleBlur.current = true;
      setEditingTitle(false);
      return queued;
    };

    // —— 时间编辑行（2026-11-11 四处统一批；2026-11-12 三问批）：耗时档位 +
    // WhenPicker 日期药丸 + 改期确认钮——与收件箱已排期卡同构。重复系列 → 范围
    // 三问（SeriesScopeAsk 弹浮层左侧，与拖拽/拉伸同组件同文案，用户拍板同步）；
    // 非重复 → onScheduleChange 直发 ——

    // 耗时档位点击：保日保起点改 end（时长 ≡ end-start 后端不变式，与拉伸同式）。
    // 重复系列三问语义：this/following = 被点实例日的新时长（例外行/新系列），
    // all = 保主行基准改系列时长（allOffset 专设，防重锚丢过去实例）
    const applyDetailDuration = (minutes: number, e?: ReactMouseEvent) => {
      if (task.allDay) return;
      const end = task.start + minutes / 60;
      if (task.recurrence) {
        // 三问气泡贴触发钮（耗时档位）正下方弹出——真机批修正：此前按浮层左侧
        // 偏移定位，浮层靠视口左缘时被钳位推走「飞」到别处
        const rect = e?.currentTarget.getBoundingClientRect();
        onAskScope(
          rect?.left ?? left,
          (rect?.bottom ?? top + 80) + 6,
          {
            id: task.id,
            fromOffset: offset,
            newOffset: offset,
            allOffset: task.dateOffset,
            start: task.start,
            end,
          },
        );
        return;
      }
      onScheduleChange(task.id, task.dateOffset, task.start, end);
    };

    // 改期确认：草稿换算相对日 + 时刻，保时长平移（end-start 差值原样平移）。
    // 重复系列三问语义：this = 被点实例挖空 + 例外行落新日新时刻；following =
    // 截断 + 新系列从新日新时刻起；all = 重锚定到新日（BYDAY 后端跟随平移）
    const applyDetailWhen = (e?: ReactMouseEvent) => {
      const rel = manualPickToRelative(whenDraft);
      if (!rel) return;
      const dur =
        task.end !== undefined ? task.end - task.start : undefined;
      const end = dur !== undefined ? rel.start + dur : undefined;
      if (task.recurrence) {
        // 三问气泡贴触发钮（footer 改期钮）正下方弹出（定位修正同 applyDetailDuration）
        const rect = e?.currentTarget.getBoundingClientRect();
        onAskScope(rect?.left ?? left, (rect?.bottom ?? top + 80) + 6, {
          id: task.id,
          fromOffset: offset,
          newOffset: rel.dateOffset,
          start: rel.start,
          end,
        });
        return;
      }
      onScheduleChange(task.id, rel.dateOffset, rel.start, end);
    };

    // 统一关闭：提交路径先显式落盘草稿——点外/Esc/滚动路径 textarea 是卸载不走 blur，不提交必丢稿。
    // 重复系列有未决编辑（本次刚聚合进缓冲，或缓冲已有存量）时不关闭浮层：点外收起是"保存"的
    // 肌肉记忆（单次日程如此），静默丢弃 = 丢稿——浮层保留、应用范围气泡常显，由用户显式选范围
    //（或"取消修改"放弃）后再关闭；滚动/切视图锚点失效走 force=true 直接关（罕见场景，丢弃为既定取舍）。
    // 窗口失焦同样 force 关并丢弃未决编辑（2026-12-28 用户决策「我离开了 = 编辑结束」，非遗漏）：
    // 失焦时不该留一个模态提问等人回来，重做成本低——后续勿「修正」成与点外/Esc 一致
    const closeDetail = (commit: boolean, force = false) => {
      let queued = false;
      if (commit) {
        if (editingTitle) queued = finishTitle(true);
        queued = commitNote() || queued;
      }
      if ((queued || pendingEdit !== null) && !force) return;
      onClose();
    };
    // 存活期监听挂载一次：经 ref 调最新闭包（草稿 / pendingEdit 已在闭包内，日程经 taskRef）
    const closeRef = useRef(closeDetail);
    closeRef.current = closeDetail; // latest-ref 模式：挂载一次的监听读最新闭包
    const pendingEditRef = useRef(pendingEdit);
    pendingEditRef.current = pendingEdit; // latest-ref 模式：滚动监听读最新未决编辑态
    useImperativeHandle(ref, () => ({ close: (c, f) => closeRef.current(c, f) }), []);

    // 浮层存活期的全局关闭路由：Esc / 点浮层外 / 中栏滚动（scroll 不冒泡，须直接挂滚动容器）/ 窗口失焦。
    // 点外关闭天然覆盖"点另一张卡换目标"（卡片 pointerdown 落点不在浮层内 → 关旧，抬起 <4px → 开新）。
    // 失焦（点桌面 / 切应用 / Alt+Tab / 两窗互切，任何焦点离开）= 「我离开了 = 编辑结束」：与滚动同走
    // force 关，未决重复系列编辑一并丢弃（取舍见 closeDetail 注释）；子菜单（项目下拉 / 更多）不单独处理，
    // 浮层关闭即卸载、监听随之拆除；在途会后纪要提炼不守卫（成功本就关浮层，结果落助手面板）
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape" && !e.isComposing) closeRef.current(true); // IME 组合态 Esc 是清拼音
      };
      const onPointerDown = (e: PointerEvent) => {
        if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
          closeRef.current(true);
        }
      };
      const onScroll = () => {
        // 有未决重复系列编辑时拦截滚轮强制关闭，避免误触滚轮静默丢稿（F21）
        if (pendingEditRef.current) return;
        closeRef.current(true, true);
      };
      const onBlur = () => closeRef.current(true, true);
      const scroller = scrollRef.current; // 卸载时 ref 可能已置空（滚动容器随页面同卸），按挂载时节点摘监听
      document.addEventListener("keydown", onKey);
      document.addEventListener("pointerdown", onPointerDown);
      scroller?.addEventListener("scroll", onScroll);
      window.addEventListener("blur", onBlur);
      return () => {
        document.removeEventListener("keydown", onKey);
        document.removeEventListener("pointerdown", onPointerDown);
        scroller?.removeEventListener("scroll", onScroll);
        window.removeEventListener("blur", onBlur);
      };
    }, [scrollRef]); // 挂载一次；处理经 closeRef / pendingEditRef 读最新

    // 「会后纪要」入口判定（2026-11-12 实例日纠偏 + 放宽）：过去与今天的非全天
    // 恒显（会议可能提前结束而日程时间没改，不必等过点）；未来的与全天不显示。
    // 必须用 offset（被点实例日）——task 是主行，重复系列主行 dateOffset 是基准日：
    // 基准日在过去的系列会让未来实例浮层误显按钮（真机批发现）
    const detailEnded = offset <= 0 && !task.allDay;

    // 提交纪要原文 → minutes 卡（助手面板）。P1-7：挂 AbortController 支持取消中断请求
    const submitMinutesText = async () => {
      if (minutesBusy) return;
      const text = minutesText.trim();
      if (text.length < 10) {
        setMinutesError("纪要原文至少 10 字");
        return;
      }
      minutesAbortRef.current?.abort();
      const ac = new AbortController();
      minutesAbortRef.current = ac;
      setMinutesBusy(true);
      setMinutesError(null);
      try {
        await submitMinutes(task.id, text, undefined, ac.signal);
        onClose();
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
        const msg = (e as { detail?: string }).detail;
        setMinutesError(msg || "提炼失败，请稍后重试");
      } finally {
        if (minutesAbortRef.current === ac) minutesAbortRef.current = null;
        setMinutesBusy(false);
      }
    };

    // maxHeight 随 top 动态约束（2026-11-12 修复）：打开时 top 按 360px 内容估算钳位，内容
    // 动态增高（纪要录入/面板展开）后 100vh-24 的静态上限兜不住「top+高度超视口底」
    //（晚上低位卡片必现，底边按钮无法操作）——inline 上限改为视口底 - top - 12，内容超高时自身内滚
    return (
      <div
        className="schedule-detail"
        ref={rootRef}
        role="dialog"
        aria-label="日程详情"
        tabIndex={-1}
        style={{
          left,
          top,
          maxHeight: `calc(100vh - 12px - ${top}px)`,
        }}
      >
        {/* 顶栏两钮（2026-10-22 二次修订：完成与关闭并列——轻动作聚合；删除回归
            底部 footer，破坏性操作远离关闭热区 + 确认气泡回向上弹主路径）。
            完成 = 即时 PATCH done 不走三问缓冲；未完成系列实例走 mode=this 实体化
            单次行标完成（主行与其余实例不动，后端闸同日放开）且收起浮层（锚点
            语境已换行）；已完成取消直发——此时要么非系列要么已是例外实体 */}
        <div className="schedule-detail-topbar">
          <button
            type="button"
            className={`schedule-detail-done${task.done ? " on" : ""}`}
            aria-pressed={!!task.done}
            aria-label={task.done ? "取消完成" : "标记完成"}
            title={task.done ? "取消完成" : "标记完成"}
            onClick={() => {
              if (task.recurrence && !task.done) {
                onUpdateTask(
                  task.id,
                  { done: true },
                  { mode: "this", date: dateKeyOfOffset(offset) },
                );
                onClose();
              } else {
                onUpdateTask(task.id, { done: !task.done });
              }
            }}
          >
            <Check size={14} strokeWidth={2.5} />
          </button>
          <button
            type="button"
            className="schedule-detail-close"
            aria-label="关闭详情"
            onClick={() => closeDetail(true)}
          >
            <X size={14} strokeWidth={2} />
          </button>
        </div>
        {editingTitle ? (
          <input
            className="schedule-detail-title-input"
            value={titleDraft}
            maxLength={TITLE_MAX_LEN}
            autoFocus
            onChange={(e) => setTitleDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return; // IME 组合中不抢输入法的 Enter/Esc
              if (e.key === "Enter") finishTitle(true);
              else if (e.key === "Escape") {
                // 标题编辑中的 Esc 只取消编辑：阻止冒泡到 document 的关闭监听（root 处截断）
                e.stopPropagation();
                finishTitle(false);
              }
            }}
            onBlur={() => {
              // Enter/Esc 已主动退出的卸载 blur 被吞掉，仅失焦路径走到这里（保存）
              if (skipTitleBlur.current) {
                skipTitleBlur.current = false;
                return;
              }
              finishTitle(true);
            }}
          />
        ) : (
          <p
            className="schedule-detail-title"
            role="button"
            tabIndex={0}
            title="点击或按回车编辑标题"
            onClick={() => {
              skipTitleBlur.current = false;
              setTitleDraft(task.title);
              setEditingTitle(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                skipTitleBlur.current = false;
                setTitleDraft(task.title);
                setEditingTitle(true);
              }
            }}
          >
            {task.title}
          </p>
        )}
        <div className="schedule-detail-meta">
          <Clock size={13} strokeWidth={2} />
          {task.allDay ? (
            /* 全天态显示日期区（钟点无意义）；跨天附止日与天数 */
            <span>
              {detailDate(offset)} 全天
              {allDaySpan(task) > 1 &&
                ` – ${detailDate(offset + allDaySpan(task) - 1)} · 跨 ${allDaySpan(task)} 天`}
            </span>
          ) : (
            <span>
              {detailDate(offset)} {fmtTime(task.start)}
              {task.end ? ` – ${fmtTime(task.end)}` : ""}
            </span>
          )}
          <div className="schedule-detail-project-wrap">
            <button
              type="button"
              className="schedule-detail-project-btn"
              title="点击修改所属项目"
              aria-expanded={projectMenuOpen}
              aria-haspopup="menu"
              onClick={(e) => {
                const next = !projectMenuOpen;
                if (next) {
                  const r = e.currentTarget.getBoundingClientRect();
                  setProjectMenuPos({
                    left: Math.min(
                      Math.max(r.left, 12),
                      Math.max(window.innerWidth - 172, 12),
                    ),
                    top: Math.min(
                      r.bottom + 4,
                      Math.max(window.innerHeight - 200, 12),
                    ),
                  });
                }
                setProjectMenuOpen(next);
                setMoreMenuOpen(false);
              }}
            >
              {detailProject ? (
                <>
                  <i style={{ background: detailProject.color }} />
                  <span>{detailProject.name}</span>
                </>
              ) : (
                <span>无项目</span>
              )}
              <ChevronDown size={11} strokeWidth={2} />
            </button>
            {projectMenuOpen && projectMenuPos && (
              <div
                className="schedule-detail-project-menu"
                role="menu"
                style={{ left: projectMenuPos.left, top: projectMenuPos.top }}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!task.project}
                  className={`schedule-detail-project-opt${!task.project ? " on" : ""}`}
                  onClick={() => {
                    setProjectMenuOpen(false);
                    if (task.project) {
                      onUpdateTask(task.id, { project: undefined });
                    }
                  }}
                >
                  <span>无项目</span>
                </button>
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={task.project === p.name}
                    className={`schedule-detail-project-opt${task.project === p.name ? " on" : ""}`}
                    onClick={() => {
                      setProjectMenuOpen(false);
                      if (task.project !== p.name) {
                        onUpdateTask(task.id, { project: p.name });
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
        {/* Batch 4 提案 3：滞留任务 15 分钟微启动破冰条（≥3 次改期且未完成时温和提示） */}
        {!task.done && (task.rescheduleCount ?? 0) >= 3 && onIcebreakTask && (
          <div className="schedule-detail-icebreak">
            <span>已顺延 {task.rescheduleCount} 次，先破个冰？</span>
            <button
              type="button"
              className="empty-state-btn primary"
              title="一键安排 15 分钟最小启动块"
              disabled={icebreaking}
              onClick={async () => {
                setIcebreaking(true);
                try {
                  const front = await onIcebreakTask(task.id);
                  onClose();
                  onIcebreakDone?.(front);
                } catch (err) {
                  console.error("生成破冰块失败", err);
                } finally {
                  setIcebreaking(false);
                }
              }}
            >
              <Zap size={12} strokeWidth={2} />
              {icebreaking ? "安排中…" : "15m 破冰"}
            </button>
          </div>
        )}
        {/* 全天/跨天开关（批 B；F22 改用 DESIGN.md 标准 32×18 Toggle 开关，左缘齐平） */}
        <div className="schedule-detail-allday">
          <span className="schedule-detail-allday-label">全天日程</span>
          <button
            type="button"
            role="switch"
            aria-checked={!!task.allDay}
            aria-label="全天日程"
            className={`schedule-detail-switch${task.allDay ? " on" : ""}`}
            onClick={() => onUpdateTask(task.id, { allDay: !task.allDay })}
          />
        </div>
        {task.recurrence && (
          <p className="schedule-detail-series-hint">
            项目/全天/子任务/重复改动同步全系列
          </p>
        )}
        <div className="schedule-detail-note-wrap">
          <textarea
            className="schedule-detail-note"
            value={noteDraft}
            maxLength={NOTE_MAX_LEN}
            rows={3}
            placeholder="添加执行备注 (如注意点、参考链接)..."
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={commitNote}
          />
          <span className="schedule-detail-note-count">
            {noteDraft.length}/{NOTE_MAX_LEN}
          </span>
        </div>
        {/* 子任务清单（批 C；真机批改直发）：清单是任务级属性（无单次实例语义），
            重复系列也 all 直发——与重复规则编辑同款先例；此前走 queueEdit 三问
            缓冲会让系列日程的勾选/添加无视觉反馈（pendingEdit 不更新浮层态） */}
        <div className="schedule-detail-subtasks">
          <SubtaskList
            items={task.checklist ?? []}
            onChange={(rows) => onUpdateTask(task.id, { checklist: rows })}
          />
        </div>
        {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
            attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
            （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
            edit-actions 位）；重复面板/日期面板展开占满整行 */}
        <div className={`schedule-detail-attrs${task.allDay ? " all-day" : ""}`}>
          <TaskAttrRow
            showDuration={!task.allDay}
            activeMinutes={
              task.end !== undefined
                ? Math.round((task.end - task.start) * 60)
                : undefined
            }
            priority={task.priority}
            onPickDuration={(p, e) => applyDetailDuration(p.minutes, e)}
            onPickPriority={(pl) => {
              // 点已激活优先级不进三问缓冲（口径同 commitNote/finishTitle
              // 的变更守卫）——否则"仅修改此日程"会实体化一条零变更例外行
              if (pl !== task.priority) queueEdit({ priority: pl });
            }}
          />
          <div className="inbox-todo-time-row">
            {/* 重复规则药丸（复用 RecurrenceTrigger，与收件箱/数据源/小部件同源 30px 灰底药丸）：
                例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），禁用只读 */}
            <RecurrenceTrigger
              recurrence={task.recurrence}
              anchorOffset={task.dateOffset}
              open={recurrenceOpen}
              disabled={task.isException}
              disabledLabel="单次例外"
              title={
                task.isException
                  ? "重复系列的单次例外，不支持修改重复规则"
                  : undefined
              }
              onToggle={() => {
                setRecurrenceOpen((v) => !v);
                setWhenOpen(false); // 与日期药丸面板互斥
              }}
            />
            {!task.allDay && (
              <WhenPicker
                value={whenDraft}
                onChange={setWhenDraft}
                open={whenOpen}
                onOpenChange={(o) => {
                  setWhenOpen(o);
                  if (o) setRecurrenceOpen(false);
                }}
                confirmDisabled={!whenChanged}
                onConfirm={() => {
                  applyDetailWhen();
                  setWhenOpen(false);
                }}
              />
            )}
            {/* 重复面板（共享 RecurrencePanel，与收件箱 / 小部件同源）：整行展开。
                「不重复」对已排期系列走 mode=following 拆分（2026-12-07 修复）：重复系列不能
                all 直发抹规则——主行会退回创建基准日（多在过去），被点实例随规则一起消失
                （用户视角「日程没了」）；following = 老系列 UNTIL 截断（被点日前的历史实例保留）
                + 新行无规则单次落被点实例日，即「此日程及后续不再重复，保留眼前这条」；mode=this
                被 422 闸拦（例外行不支持改规则），单次退出系列语义由拖拽/删除三问承担 */}
            {!task.isException && (
              <RecurrencePanel
                recurrence={task.recurrence}
                anchorOffset={task.dateOffset}
                open={recurrenceOpen}
                onClose={() => setRecurrenceOpen(false)}
                onChange={(next) => {
                  if (!next) {
                    if (!task.recurrence) return; // 零变更守卫（口径同优先级圆点）
                    onUpdateTask(
                      task.id,
                      { recurrence: undefined },
                      { mode: "following", date: dateKeyOfOffset(offset) },
                    );
                    return;
                  }
                  onUpdateTask(task.id, { recurrence: next });
                }}
              />
            )}
          </div>
        </div>
        {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
            已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
            守反定位）；录入区展开（minutesOpen）或回看区块有内容（批 2：该会议
            已采纳的纪要行动项 sourceKey 前缀匹配清单 + 完成态勾选可切换）时
            才渲染本块——收起态零占位，不再有独立文字钮行 */}
        {detailEnded &&
          canMinutes &&
          (minutesOpen ||
            (tasks ?? []).some((t) => t.sourceKey === `minutes:${task.id}`)) && (
            <div className="schedule-detail-minutes">
              {(() => {
                const mTasks = (tasks ?? []).filter(
                  (t) => t.sourceKey === `minutes:${task.id}`,
                );
                if (!mTasks.length) return null;
                const doneN = mTasks.filter((t) => t.done).length;
                return (
                  <>
                    <p className="schedule-detail-minutes-summary">
                      纪要行动项 {doneN}/{mTasks.length} 完成
                    </p>
                    <ul className="schedule-detail-minutes-list">
                      {mTasks.map((t) => (
                        <li key={t.id} className="schedule-detail-minutes-row">
                          <button
                            type="button"
                            className={`schedule-detail-minutes-done${t.done ? " on" : ""}`}
                            aria-label={t.done ? "撤销完成" : "标记完成"}
                            title={t.done ? "撤销完成" : "标记完成"}
                            onClick={() => onUpdateTask(t.id, { done: !t.done })}
                          >
                            <Check size={11} strokeWidth={2.5} />
                          </button>
                          <span
                            className={`schedule-detail-minutes-title${t.done ? " done" : ""}`}
                          >
                            {t.title}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                );
              })()}
              {minutesOpen && (
                <>
                  <div className="schedule-detail-minutes-wrap">
                    <textarea
                      className="schedule-detail-minutes-input"
                      placeholder="粘贴纪要原文…（Ctrl+Enter 提炼）"
                      maxLength={8000}
                      value={minutesText}
                      autoFocus
                      onChange={(e) => {
                        setMinutesText(e.target.value);
                        if (minutesError) setMinutesError(null);
                      }}
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          (e.ctrlKey || e.metaKey) &&
                          !e.nativeEvent.isComposing
                        )
                          void submitMinutesText();
                      }}
                    />
                    <span className="schedule-detail-minutes-count">
                      {minutesText.length}/8000
                    </span>
                  </div>
                  <div className="schedule-detail-minutes-actions">
                    <button
                      type="button"
                      className="schedule-detail-minutes-cancel"
                      onClick={() => {
                        minutesAbortRef.current?.abort();
                        setMinutesBusy(false);
                        setMinutesOpen(false);
                        setMinutesError(null);
                      }}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="schedule-detail-minutes-submit"
                      disabled={minutesBusy}
                      onClick={() => void submitMinutesText()}
                    >
                      {minutesBusy ? "提炼中…" : "提炼行动项"}
                    </button>
                  </div>
                  {minutesError && (
                    <p className="schedule-detail-minutes-error">{minutesError}</p>
                  )}
                </>
              )}
            </div>
          )}
        <div className="schedule-detail-footer">
          {detailEnded && canMinutes && (
            <button
              type="button"
              className="schedule-detail-footer-btn"
              aria-label="会后纪要"
              title="会后纪要"
              onClick={() => {
                setMinutesOpen(true);
                setMinutesError(null);
              }}
            >
              <NotebookPen size={14} strokeWidth={2} />
              <span>纪要</span>
            </button>
          )}
          {/* 低频动作收口「更多」菜单（F18）：底栏控制在 ≤3 个清晰决策项 */}
          {!task.recurrence && (
            <div className="schedule-detail-more-wrap">
              <button
                type="button"
                className="inbox-todo-icon schedule-detail-more-btn"
                aria-label="更多操作"
                title="更多操作"
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                onClick={() => setMoreMenuOpen((v) => !v)}
              >
                <MoreHorizontal size={15} strokeWidth={2} />
              </button>
              {moreMenuOpen && (
                <div className="schedule-detail-more-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="schedule-detail-more-opt"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onUpdateTask(task.id, {
                        start: undefined,
                        end: undefined,
                        dateOffset: undefined,
                      });
                      onClose();
                    }}
                  >
                    <Inbox size={13} strokeWidth={2} />
                    <span>退回收件箱</span>
                  </button>
                  {!task.done && !task.isException && onSplitTask && (
                    <button
                      type="button"
                      role="menuitem"
                      className="schedule-detail-more-opt"
                      disabled={splitting}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        if (splitting) return;
                        setSplitting(true);
                        setSplitError(null);
                        void onSplitTask(task.id)
                          .then(() => onClose())
                          .catch((e) =>
                            setSplitError(errDetail(e, "任务拆解失败，请稍后重试")),
                          )
                          .finally(() => setSplitting(false));
                      }}
                    >
                      <ListTree
                        size={13}
                        strokeWidth={2}
                        className={splitting ? "inbox-spin" : undefined}
                      />
                      <span>{splitting ? "拆解中…" : "AI 拆解任务"}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {splitError && (
            <span className="schedule-detail-split-err" role="alert">
              {splitError}
            </span>
          )}
          {/* 删除日程：二次确认气泡（任务已删草稿无意义，确认后不走 closeDetail 提交路径）；
              重复系列纵向三选——仅删本次 = 后端墓碑挖空该日实例（系列行保留）、删及后续 =
              UNTIL 截断到被删日前一天、删除所有 = 整任务删（后端按生命周期判定物理删/软删）；
              非重复维持两钮直接删；2026-10-22 曾短暂迁顶栏后回归（破坏性操作远离关闭热区，
              底部带「删除」文字更明确） */}
          <ConfirmPopover
            message={
              task.recurrence ? "该日程属于重复系列" : "确认删除该日程？"
            }
            actions={
              task.recurrence
                ? [
                    {
                      text: "仅删除本次",
                      tone: "danger-outline",
                      onClick: () => {
                        onDeleteTask(task.id, {
                          mode: "this",
                          date: dateKeyOfOffset(offset),
                        });
                        onClose();
                      },
                    },
                    {
                      text: "删本次及后续",
                      tone: "danger-outline",
                      onClick: () => {
                        onDeleteTask(task.id, {
                          mode: "following",
                          date: dateKeyOfOffset(offset),
                        });
                        onClose();
                      },
                    },
                    {
                      text: "删除所有",
                      onClick: () => {
                        onDeleteTask(task.id);
                        onClose();
                      },
                    },
                  ]
                : undefined
            }
            onConfirm={() => {
              onDeleteTask(task.id);
              onClose();
            }}
            buttonClass="schedule-detail-delete"
            buttonTitle="删除"
            icon={<Trash2 size={13} strokeWidth={2} />}
            label="删除"
          />
        </div>
        {/* 应用范围气泡（重复系列编辑三问）：pendingEdit 聚合了待应用的编辑，选范围后
            统一提交——this/following 后端已换成新行（例外实体/新主记录），关浮层（锚点
            失效）；all 更新主记录本体、浮层保持打开即时联动；取消丢弃编辑并回滚备注草稿 */}
        {pendingEdit && (
          <div
            className="schedule-detail-apply"
            role="dialog"
            aria-label="选择修改应用范围"
          >
            <p className="schedule-detail-apply-message">修改应用于？</p>
            <div className="schedule-detail-apply-actions">
              <button
                type="button"
                className="schedule-detail-apply-action"
                onClick={() => {
                  onUpdateTask(task.id, pendingEdit, {
                    mode: "this",
                    date: dateKeyOfOffset(offset),
                  });
                  setPendingEdit(null);
                  onClose();
                }}
              >
                仅改本次
              </button>
              <button
                type="button"
                className="schedule-detail-apply-action"
                onClick={() => {
                  onUpdateTask(task.id, pendingEdit, {
                    mode: "following",
                    date: dateKeyOfOffset(offset),
                  });
                  setPendingEdit(null);
                  onClose();
                }}
              >
                改本次及后续
              </button>
              <button
                type="button"
                className="schedule-detail-apply-action"
                onClick={() => {
                  onUpdateTask(task.id, pendingEdit);
                  setPendingEdit(null);
                }}
              >
                改全部日程
              </button>
              <button
                type="button"
                className="schedule-detail-apply-cancel"
                onClick={() => {
                  setPendingEdit(null);
                  setNoteDraft(task.note ?? "");
                }}
              >
                取消修改
              </button>
            </div>
          </div>
        )}
      </div>
    );
  },
);

export default ScheduleDetailPopover;
