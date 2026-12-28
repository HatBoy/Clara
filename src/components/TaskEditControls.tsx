// 收件箱（InboxPanel）与数据源（DataSourcePanel）共享的编辑区纯受控积木：
// 1. DURATION_PRESETS：统一 4 档（15m / 30m / 1h / 2h）
// 2. TaskNoteInput：自适应高度备注框 + 字数计数 + aria-label
// 3. TaskAttrRow：耗时 4 档 + 优先级三圆点（Grid 1fr 1fr，含 aria-pressed 与 title）
// 4. RecurrenceControl：重复药丸（aria-expanded）+ 整行展开面板（外点与 Esc 收起）
// 样式全部沿用 InboxPanel.css 单源类族（.inbox-todo-* / .inbox-pill-group）。
import { useEffect, useLayoutEffect, useRef } from "react";
import type { MouseEvent } from "react";
import { ChevronDown, Flag, Repeat, Timer } from "lucide-react";
import {
  NOTE_MAX_LEN,
  PRIORITY_COLORS,
  RECURRENCE_FREQ_OPTIONS,
  RECURRENCE_WEEKDAY_LABELS,
  recurrenceText,
  setRecurrenceFreq,
  toggleWeekday,
  durationText,
  type Recurrence,
  type Task,
} from "../data/tasks";

export const DURATION_PRESETS = [
  { minutes: 15, label: "15m", duration: durationText(15) },
  { minutes: 30, label: "30m", duration: durationText(30) },
  { minutes: 60, label: "1h", duration: durationText(60) },
  { minutes: 120, label: "2h", duration: durationText(120) },
] as const;

const PRIORITY_LABELS: Record<Task["priority"], string> = {
  high: "高",
  medium: "中",
  low: "低",
};

const WEEKDAY_ARIA: Record<number, string> = {
  1: "周一",
  2: "周二",
  3: "周三",
  4: "周四",
  5: "周五",
  6: "周六",
  7: "周日",
};

const fitNoteHeight = (el: HTMLTextAreaElement | null) => {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
};

export function TaskNoteInput({
  value,
  onChange,
  onBlur,
  autoFocus,
  placeholder = "添加备注...",
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    fitNoteHeight(ref.current);
  }, [value]);
  return (
    <div className="inbox-todo-note-wrap">
      <textarea
        className="inbox-todo-note"
        aria-label="执行备注"
        value={value}
        maxLength={NOTE_MAX_LEN}
        autoFocus={autoFocus}
        rows={2}
        ref={ref}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onInput={(e) => fitNoteHeight(e.currentTarget)}
        onBlur={onBlur}
      />
      <span className="inbox-todo-note-count">
        {value.length}/{NOTE_MAX_LEN}
      </span>
    </div>
  );
}

export function TaskAttrRow({
  activeMinutes,
  priority,
  onPickDuration,
  onPickPriority,
  showDuration = true,
}: {
  activeMinutes: number | undefined;
  priority: Task["priority"];
  /** 第二参为点击事件：需要按触发钮定位气泡的调用方（日程详情浮层三问）用，其余调用方忽略 */
  onPickDuration: (
    preset: (typeof DURATION_PRESETS)[number],
    e: MouseEvent<HTMLButtonElement>,
  ) => void;
  onPickPriority: (priority: Task["priority"]) => void;
  /** 全天日程无钟点耗时语义时不渲染耗时组（日程详情浮层口径），优先级组单列铺满 */
  showDuration?: boolean;
}) {
  return (
    <div className="inbox-todo-edit-row inbox-todo-attr-row">
      {showDuration && (
        <div className="inbox-pill-group" role="group" aria-label="预计耗时">
          <Timer
            size={14}
            strokeWidth={2}
            className="inbox-pill-icon"
            aria-hidden="true"
          />
          {DURATION_PRESETS.map((p) => {
            const active = activeMinutes === p.minutes;
            return (
              <button
                key={p.minutes}
                type="button"
                aria-pressed={active}
                className={`inbox-todo-duration${active ? " on" : ""}`}
                onClick={(e) => onPickDuration(p, e)}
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
        {(Object.keys(PRIORITY_COLORS) as Task["priority"][]).map((p) => {
          const active = priority === p;
          return (
            <button
              key={p}
              type="button"
              style={{ color: PRIORITY_COLORS[p] }}
              className={`inbox-todo-prio-item${active ? " on" : ""}`}
              aria-label={`优先级${PRIORITY_LABELS[p]}`}
              aria-pressed={active}
              title={`设为${PRIORITY_LABELS[p]}优先级`}
              onClick={() => onPickPriority(p)}
            >
              <i />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RecurrenceTrigger({
  recurrence,
  anchorOffset,
  open,
  disabled,
  disabledLabel,
  title,
  onToggle,
}: {
  recurrence: Recurrence | undefined;
  anchorOffset?: number;
  open: boolean;
  disabled?: boolean;
  disabledLabel?: string;
  title?: string;
  onToggle: () => void;
}) {
  return (
    <div className="inbox-todo-repeat-setting">
      <button
        type="button"
        className="inbox-todo-repeat-bar"
        aria-expanded={disabled ? undefined : open}
        aria-label="重复规则"
        title={title}
        onClick={onToggle}
        disabled={disabled}
      >
        <Repeat
          size={14}
          strokeWidth={2}
          className="inbox-pill-icon"
          aria-hidden="true"
        />
        <span
          className={`inbox-todo-repeat-bar-value${recurrence ? "" : " muted"}`}
        >
          {disabled && disabledLabel
            ? disabledLabel
            : recurrence
              ? recurrence.freq === "weekly"
                ? "每周"
                : recurrenceText(recurrence, anchorOffset, "、")
              : "不重复"}
        </span>
        {!disabled && (
          <ChevronDown
            size={13}
            strokeWidth={2}
            className={`inbox-todo-chevron${open ? " open" : ""}`}
          />
        )}
      </button>
    </div>
  );
}

export function RecurrencePanel({
  recurrence,
  anchorOffset,
  open,
  onClose,
  onChange,
}: {
  recurrence: Recurrence | undefined;
  anchorOffset?: number;
  open: boolean;
  onClose: () => void;
  onChange: (next: Recurrence | undefined) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (
        el.closest(
          ".inbox-todo-repeat-panel, .inbox-todo-repeat-bar, .inbox-todo-when",
        )
      )
        return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div className="inbox-todo-repeat-panel" role="group" aria-label="重复频率">
      {RECURRENCE_FREQ_OPTIONS.map((opt) => {
        const active = recurrence
          ? recurrence.freq === opt.value
          : opt.value === "none";
        const weeklyRule =
          opt.value === "weekly" && recurrence?.freq === "weekly"
            ? recurrence
            : undefined;
        return (
          <div key={opt.value}>
            <button
              type="button"
              aria-pressed={active}
              className={`inbox-todo-repeat-option${active ? " on" : ""}`}
              onClick={() =>
                onChange(
                  setRecurrenceFreq(recurrence, opt.value, anchorOffset),
                )
              }
            >
              <i className="inbox-todo-repeat-dot" />
              {opt.label}
            </button>
            {weeklyRule && (
              <div
                className="inbox-todo-repeat-weekdays"
                role="group"
                aria-label="选择重复星期"
              >
                {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
                  const n = i + 1;
                  const on = weeklyRule.weekdays.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={on}
                      aria-label={WEEKDAY_ARIA[n]}
                      className={`inbox-todo-repeat-weekday${on ? " on" : ""}`}
                      onClick={() => {
                        const next = toggleWeekday(weeklyRule.weekdays, n);
                        if (next)
                          onChange({
                            freq: "weekly",
                            weekdays: next,
                          });
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
