// 日程提醒悬浮卡片（独立透明置顶提醒窗与纯浏览器 dev 页内兜底共用）：
// 按 DESIGN.md「幕僚案头」规范：两段式结构（上半信息区 + 下半通栏操作栏），
// 10px 圆角、1px 细边框、--surface 实底、6px 案头文具操作件；
// 悬停/聚焦/请求中/报错自动暂停 15s 倒计时；并发 >2 条折叠底部汇总条。
import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BellRing, Check, Clock, Sparkles, X } from "lucide-react";
import type { ReminderEvent } from "../lib/api";
import { isAiPseudoTaskId } from "../lib/sync";
import "./ReminderToast.css";

// 可见时长（入场后停留）与淡出时长
export const TOAST_DISPLAY_MS = 15000;
export const TOAST_FADING_MS = 220;
const RESUME_MIN_MS = 3000;
const MAX_VISIBLE_TOASTS = 2;

export interface ReminderToastItem {
  key: number;
  title: string;
  timeText: string; // 实例开始 "HH:MM"
  leadText: string; // "现在开始" / "15 分钟后" / "稍后 · 原定 HH:MM"
  urgent?: boolean; // 现在开始 / 稍后提醒 → 琥珀语义；提前预告 → 幕僚靛
  projectName?: string;
  prep?: boolean; // 会前准备清单已就绪
  leaving?: boolean; // 离场标记：挂上即播淡出动画，淡完由消费侧移除
  busyAction?: ReminderAction; // 当前请求中的操作（防连点 + 暂停倒计时）
  error?: string; // 操作失败的短提示（保留卡片供重试）
  // —— 操作位：真实日程提醒才可操作（AI 工作流伪提醒 task_id 是 "ai-*" 假 id）——
  taskId?: string;
  refStartIso?: string;
  series?: boolean; // 重复系列：隐藏"完成"按钮，保留稍后
  manual?: boolean;
}

// 提醒卡操作：done = 标记完成；snooze15/30/60 = 只推迟提醒、不移动日程
export type ReminderAction = "done" | "snooze15" | "snooze30" | "snooze60";

const SNOOZE_CHOICES: readonly {
  action: Exclude<ReminderAction, "done">;
  minutes: 15 | 30 | 60;
  label: string;
  title: string;
}[] = [
  { action: "snooze15", minutes: 15, label: "15m", title: "15 分钟后再提醒（不修改日程时间）" },
  { action: "snooze30", minutes: 30, label: "30m", title: "30 分钟后再提醒（不修改日程时间）" },
  { action: "snooze60", minutes: 60, label: "1h", title: "1 小时后再提醒（不修改日程时间）" },
];

export function snoozeMinutesForAction(
  action: Exclude<ReminderAction, "done">,
): 15 | 30 | 60 {
  return SNOOZE_CHOICES.find((c) => c.action === action)!.minutes;
}

const fmtHHMM = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// ReminderEvent（SSE 载荷）→ 悬浮卡片条目
export function toToastItem(ev: ReminderEvent, key: number): ReminderToastItem {
  const timeText = fmtHHMM(ev.start_at);
  const real = !isAiPseudoTaskId(ev.task_id);
  const manual = ev.manual === true;
  const leadMin = ev.lead_min ?? 0;
  const refTimeText = ev.ref_start ? fmtHHMM(ev.ref_start) : timeText;
  return {
    key,
    title: ev.title,
    timeText,
    leadText: manual
      ? `稍后 · 原定 ${refTimeText}`
      : leadMin > 0
        ? `${leadMin} 分钟后`
        : "现在开始",
    urgent: manual || leadMin === 0,
    projectName: ev.project_name ?? undefined,
    prep: Boolean(ev.prep_proposal_id),
    taskId: real ? ev.task_id : undefined,
    refStartIso: real ? (ev.ref_start ?? ev.start_at) : undefined,
    series: real ? ev.recurrence : undefined,
    manual,
  };
}

// —— 按 key 管理的倒计时槽位（防重复触发 + 支持暂停/恢复/清理）——
type TimerEntry = {
  timerId?: number;
  exitTimerId?: number;
  remaining: number;
  startedAt: number;
  paused: boolean;
  leaving: boolean;
};

const timerMap = new Map<number, TimerEntry>();

function clearEntryTimers(entry: TimerEntry) {
  if (entry.timerId !== undefined) {
    window.clearTimeout(entry.timerId);
    entry.timerId = undefined;
  }
  if (entry.exitTimerId !== undefined) {
    window.clearTimeout(entry.exitTimerId);
    entry.exitTimerId = undefined;
  }
}

type UpdateFn = (fn: (prev: ReminderToastItem[]) => ReminderToastItem[]) => void;

// 标记离场（淡出动画启动），淡完后从队列移除——X 手动关、操作完成与到时自动关共用
export function beginToastExit(key: number, update: UpdateFn): void {
  const entry = timerMap.get(key);
  if (entry?.leaving) return;
  if (entry) {
    if (entry.timerId !== undefined) {
      window.clearTimeout(entry.timerId);
      entry.timerId = undefined;
    }
    entry.leaving = true;
  } else {
    timerMap.set(key, { remaining: 0, startedAt: Date.now(), paused: true, leaving: true });
  }
  update((prev) => prev.map((t) => (t.key === key ? { ...t, leaving: true } : t)));
  const exitTimerId = window.setTimeout(() => {
    timerMap.delete(key);
    update((prev) => prev.filter((t) => t.key !== key));
  }, TOAST_FADING_MS);
  const cur = timerMap.get(key);
  if (cur) cur.exitTimerId = exitTimerId;
}

// 到时自动关：先停留 TOAST_DISPLAY_MS 再走离场淡出
export function scheduleToastExit(key: number, update: UpdateFn): void {
  const prev = timerMap.get(key);
  if (prev) clearEntryTimers(prev);
  const entry: TimerEntry = {
    remaining: TOAST_DISPLAY_MS,
    startedAt: Date.now(),
    paused: false,
    leaving: false,
  };
  entry.timerId = window.setTimeout(() => beginToastExit(key, update), TOAST_DISPLAY_MS);
  timerMap.set(key, entry);
}

// 暂停指定卡片自动关闭（悬停 / 聚焦 / 请求中 / 报错）
export function pauseToastExit(key: number): void {
  const entry = timerMap.get(key);
  if (!entry || entry.paused || entry.leaving) return;
  if (entry.timerId !== undefined) {
    window.clearTimeout(entry.timerId);
    entry.timerId = undefined;
  }
  entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt));
  entry.paused = true;
}

// 清理全部倒计时（窗口被原生 Alt+F4 隐藏时同步清空，防残余计时器或暂停卡片滞留）
export function clearAllToastTimers(): void {
  for (const entry of timerMap.values()) {
    clearEntryTimers(entry);
  }
  timerMap.clear();
}

// 恢复指定卡片自动关闭（保底 3s，避免刚移开鼠标立刻消失）
export function resumeToastExit(key: number, update: UpdateFn): void {
  const entry = timerMap.get(key);
  if (!entry || !entry.paused || entry.leaving) return;
  entry.remaining = Math.max(entry.remaining, RESUME_MIN_MS);
  entry.startedAt = Date.now();
  entry.paused = false;
  entry.timerId = window.setTimeout(() => beginToastExit(key, update), entry.remaining);
}

function ReminderToast({
  items,
  onClose,
  onCloseAll,
  onAction,
  onOpenMain,
  onPause,
  onResume,
  onDragStart,
  inline = false,
  corner = false,
}: {
  items: ReminderToastItem[];
  onClose: (key: number) => void;
  onCloseAll?: () => void;
  onAction?: (item: ReminderToastItem, action: ReminderAction) => void;
  onOpenMain?: (item: ReminderToastItem) => void;
  onPause?: (key: number) => void;
  onResume?: (key: number) => void;
  onDragStart?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  inline?: boolean;
  corner?: boolean;
}) {
  const [pausedKeys, setPausedKeys] = useState<Set<number>>(() => new Set());
  const hoveredRef = useRef<Set<number>>(new Set());
  const focusedRef = useRef<Set<number>>(new Set());

  const syncPause = (key: number, item?: ReminderToastItem) => {
    const shouldPause =
      hoveredRef.current.has(key) ||
      focusedRef.current.has(key) ||
      Boolean(item?.busyAction) ||
      Boolean(item?.error);
    setPausedKeys((prev) => {
      if (prev.has(key) === shouldPause) return prev;
      const next = new Set(prev);
      if (shouldPause) next.add(key);
      else next.delete(key);
      return next;
    });
    if (shouldPause) onPause?.(key);
    else onResume?.(key);
  };

  // Esc 关闭最新可见卡片（IME 组合态不抢 Esc）
  useEffect(() => {
    if (items.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      const active = items.filter((it) => !it.leaving);
      const top = active[active.length - 1];
      if (!top) return;
      e.preventDefault();
      onClose(top.key);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [items, onClose]);

  if (items.length === 0) return null;

  const visible = items.slice(0, MAX_VISIBLE_TOASTS);
  const hiddenCount = Math.max(0, items.length - visible.length);

  return (
    <div
      className={`reminder-toasts${inline ? " inline" : ""}${corner ? " corner" : ""}`}
      role="region"
      aria-label="日程提醒"
    >
      {visible.map((it) => {
        const paused =
          pausedKeys.has(it.key) || Boolean(it.busyAction) || Boolean(it.error);
        const busy = Boolean(it.busyAction);
        const hasFooter = Boolean((onAction && it.taskId) || onOpenMain);
        return (
          <div
            key={it.key}
            role="alert"
            aria-live="assertive"
            className={`reminder-toast${it.urgent ? " urgent" : ""}${it.leaving ? " leaving" : ""}${paused ? " paused" : ""}${onDragStart ? " draggable" : ""}`}
            onPointerDown={(e) => {
              if (!onDragStart || e.button !== 0) return;
              if ((e.target as HTMLElement).closest("button")) return;
              onDragStart(e);
            }}
            onPointerEnter={() => {
              hoveredRef.current.add(it.key);
              syncPause(it.key, it);
            }}
            onPointerLeave={() => {
              hoveredRef.current.delete(it.key);
              syncPause(it.key, it);
            }}
            onFocusCapture={() => {
              focusedRef.current.add(it.key);
              syncPause(it.key, it);
            }}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                focusedRef.current.delete(it.key);
                syncPause(it.key, it);
              }
            }}
          >
            <div className="reminder-toast-top">
              <span className="reminder-toast-icon" aria-hidden="true">
                <BellRing size={15} strokeWidth={2} />
              </span>
              <div className="reminder-toast-body">
                <span className="reminder-toast-title" title={it.title}>
                  {it.title}
                </span>
                <span className="reminder-toast-meta">
                  <span className="reminder-toast-time">{it.timeText}</span>
                  <span className="reminder-toast-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className={`reminder-toast-lead${it.urgent ? " urgent" : ""}`}>
                    {it.leadText}
                  </span>
                  {it.projectName && (
                    <span className="reminder-toast-proj" title={it.projectName}>
                      {it.projectName}
                    </span>
                  )}
                </span>
              </div>
              <button
                type="button"
                className="reminder-toast-close"
                onClick={() => onClose(it.key)}
                aria-label="关闭提醒"
                title="关闭 (Esc)"
              >
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            {it.error && (
              <div className="reminder-toast-error" role="status">
                {it.error}
              </div>
            )}
            {hasFooter && (
              <div className="reminder-toast-actions">
                {onAction && it.taskId && !it.series && (
                  <button
                    type="button"
                    className="reminder-toast-act done"
                    disabled={busy}
                    aria-label="标记完成"
                    title="标记该日程为已完成"
                    onClick={() => onAction(it, "done")}
                  >
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                    {it.busyAction === "done" ? "处理中" : "完成"}
                  </button>
                )}
                {onAction && it.taskId && (
                  <div
                    className="reminder-toast-snooze-group"
                    role="group"
                    aria-label="稍后提醒"
                  >
                    <span className="reminder-toast-snooze-label" aria-hidden="true">
                      <Clock size={11} strokeWidth={2} />
                      稍后
                    </span>
                    {SNOOZE_CHOICES.map((choice) => (
                      <button
                        key={choice.action}
                        type="button"
                        className="reminder-toast-snooze"
                        disabled={busy}
                        title={choice.title}
                        aria-label={`稍后 ${choice.label} 再提醒`}
                        onClick={() => onAction(it, choice.action)}
                      >
                        {it.busyAction === choice.action ? "…" : choice.label}
                      </button>
                    ))}
                  </div>
                )}
                {onOpenMain && (
                  <button
                    type="button"
                    className={`reminder-toast-act open${it.prep ? " prep" : ""}`}
                    onClick={() => onOpenMain(it)}
                    aria-label={it.prep ? "查看会前准备" : "打开日程详情"}
                    title={it.prep ? "打开日程并查看会前准备" : "在主界面打开日程详情"}
                  >
                    {it.prep && <Sparkles size={11} strokeWidth={2} aria-hidden="true" />}
                    {it.prep ? "看准备" : "打开"}
                  </button>
                )}
              </div>
            )}
            <span className="reminder-toast-progress" aria-hidden="true" />
          </div>
        );
      })}
      {hiddenCount > 0 && (
        <div className="reminder-toast-more">
          <span>还有 {hiddenCount} 条</span>
          {onCloseAll && (
            <button type="button" onClick={onCloseAll}>
              全部关闭
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(ReminderToast);
