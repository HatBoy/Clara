// 专注块熔断（Batch 4 提案 2；主窗画布与桌面小部件共用，2026-12-28 两面一致）：
// 拖拽期每变一次落点防抖 140ms 查 GET /api/strategy/focus——目标日最长连续空档有变即出
// 预览提示条；松手时若「最后一段完整专注时间将消失」→ 8 秒可交互熔断胶囊（一键移至推荐槽）。
// 新建 / 收件箱拖入排期走 checkCreated（created=true 让后端 before 排除新建任务本身）
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Hourglass, X } from "lucide-react";
import { dateKeyOfOffset } from "../data/tasks";
import { getJson } from "../lib/api";
import { dayLabelOfOffset } from "../lib/scheduleTime";

type FocusMeta = {
  before: number;
  after: number;
  last_focus: boolean;
  alternative: string | null;
};

export type FocusAlert = {
  taskId: string;
  dayOffset: number;
  durationHours: number;
  text: string;
  alternative: string | null;
};

/** 拖拽期预览条数据：目标日最长连续空档 挪动前 / 后（分钟），只在两者不等时产出 */
export type FocusPreview = {
  targetLabel: string; // 今日 / 明日 / M月D日 周X
  before: number;
  after: number;
  lastFocus: boolean; // 该日最后一段完整专注时间将消失
  alternative: string | null; // 后端给的保专注推荐槽 HH:MM
};

const buildFocusAlert = (
  taskId: string,
  dayOffset: number,
  durationHours: number,
  before: number,
  after: number,
  alternative: string | null,
): FocusAlert => ({
  taskId,
  dayOffset,
  durationHours,
  text: `${dayLabelOfOffset(dayOffset)}最后一段完整专注时间被切碎（最长空档 ${before} → ${after} 分钟）`,
  alternative,
});

/** drag = 拖拽态（位置真变过才查，base 为按下时的原始时刻）；sourceOffset / targetOffset =
 *  起始实例日 / 落点日（跨天拖动时不同，日视图与拉伸恒等） */
export function useFocusGuard(
  drag: { eventId: string; start: number; end: number } | null,
  baseRef: RefObject<{ origStart: number; origEnd: number; allDay?: boolean } | null>,
  sourceOffset: number,
  targetOffset: number,
) {
  const [preview, setPreview] = useState<FocusPreview | null>(null);
  // 松手后保留 8 秒可交互专注熔断胶囊（带一键移至推荐槽按钮）
  const [alert, setAlert] = useState<FocusAlert | null>(null);
  useEffect(() => {
    if (!alert) return;
    const timer = window.setTimeout(() => setAlert(null), 8000);
    return () => window.clearTimeout(timer);
  }, [alert]);
  const lastMetaRef = useRef<(FocusMeta & {
    taskId: string;
    dayOffset: number;
    durationHours: number;
  }) | null>(null);

  useEffect(() => {
    setPreview(null);
    lastMetaRef.current = null;
    const base = baseRef.current;
    if (
      !drag ||
      !base ||
      base.allDay ||
      (targetOffset === sourceOffset &&
        drag.start === base.origStart &&
        drag.end === base.origEnd)
    )
      return;
    let active = true;
    const durHours = Math.max(0.25, drag.end - drag.start);
    const qs = new URLSearchParams({
      task_id: drag.eventId,
      original: dateKeyOfOffset(sourceOffset),
      day: dateKeyOfOffset(targetOffset),
      start: String(Math.round(drag.start * 60)),
      end: String(Math.round(drag.end * 60)),
    });
    const timer = window.setTimeout(() => {
      void getJson<FocusMeta>(`/api/strategy/focus?${qs}`)
        .then((v) => {
          if (!active) return;
          lastMetaRef.current = {
            taskId: drag.eventId,
            dayOffset: targetOffset,
            durationHours: durHours,
            ...v,
          };
          if (v.before !== v.after) {
            setPreview({
              targetLabel: dayLabelOfOffset(targetOffset),
              before: v.before,
              after: v.after,
              lastFocus: v.last_focus,
              alternative: v.alternative,
            });
          }
        })
        .catch(() => {});
    }, 140);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [drag, baseRef, sourceOffset, targetOffset]);

  /** 非重复任务拖拽松手直发后调用：拖拽期查到「最后一段完整专注将消失」→ 熔断胶囊 */
  const noteDropped = (taskId: string) => {
    const fm = lastMetaRef.current;
    if (fm && fm.taskId === taskId && fm.last_focus)
      setAlert(
        buildFocusAlert(
          taskId,
          fm.dayOffset,
          fm.durationHours,
          fm.before,
          fm.after,
          fm.alternative,
        ),
      );
  };

  const checkCreated = useCallback(
    (taskId: string, dayOffset: number, startHour: number, endHour?: number) => {
      const durHours = Math.max(0.25, (endHour ?? startHour + 1) - startHour);
      const dayKey = dateKeyOfOffset(dayOffset);
      const qs = new URLSearchParams({
        task_id: taskId,
        original: dayKey,
        day: dayKey,
        start: String(Math.round(startHour * 60)),
        end: String(Math.round((startHour + durHours) * 60)),
        created: "true",
      });
      void getJson<FocusMeta>(`/api/strategy/focus?${qs}`)
        .then((v) => {
          if (!v.last_focus) return;
          setAlert(
            buildFocusAlert(
              taskId,
              dayOffset,
              durHours,
              v.before,
              v.after,
              v.alternative,
            ),
          );
        })
        .catch(() => {});
    },
    [],
  );

  const dismiss = useCallback(() => setAlert(null), []);
  return { preview, alert, noteDropped, checkCreated, dismiss };
}

/** 拖拽期预览提示条（dragging 时，琥珀 tint 分段排布：图标 + 「今日最长连续空档」+ 前后分钟数，
 *  空档缩小时后值琥珀加重；文本节点间留空格让 textContent / 读屏成句）/ 松手后熔断胶囊（非拖拽时）；
 *  移至推荐槽 = 改排到 alternative 钟点、时长不变（钳到时间轴末端 END） */
export function FocusGuardNote({
  dragging,
  preview,
  alert,
  endHour,
  onScheduleChange,
  onDismiss,
}: {
  dragging: boolean;
  preview: FocusPreview | null;
  alert: FocusAlert | null;
  endHour: number;
  onScheduleChange: (
    taskId: string,
    dateOffset: number,
    start: number,
    end: number | undefined,
  ) => void;
  onDismiss: () => void;
}) {
  if (dragging) {
    if (!preview) return null;
    return (
      <div role="status" className="focus-preview-note">
        <Hourglass
          size={13}
          strokeWidth={2}
          className="focus-preview-icon"
          aria-hidden="true"
        />
        <span className="focus-preview-label">
          {preview.targetLabel}最长连续空档
        </span>{" "}
        <span className="focus-preview-nums">
          <span className="focus-preview-before">{preview.before}</span>
          <span className="focus-preview-arrow"> → </span>
          <span
            className={`focus-preview-after${preview.after < preview.before ? " shrink" : ""}`}
          >
            {preview.after}
          </span>{" "}
          <span className="focus-preview-unit">分钟</span>
        </span>
        {/* 段间的 {" "}：flex 容器里的纯空白文本节点不渲染，但让 textContent / 读屏成句 */}
        {preview.lastFocus && (
          <>
            {" "}
            <span className="focus-preview-warn">
              · 最后一段完整专注时间将消失
            </span>
          </>
        )}
        {preview.alternative && (
          <span className="focus-preview-alt">
            ，可改到 {preview.alternative}
          </span>
        )}
      </div>
    );
  }
  if (!alert) return null;
  return (
    <div role="status" className="focus-breaker-bar">
      <span>{alert.text}</span>
      {alert.alternative && (
        <button
          type="button"
          className="empty-state-btn primary"
          onClick={() => {
            const [hh, mm] = alert.alternative!.split(":").map(Number);
            if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
              const sH = hh + mm / 60;
              onScheduleChange(
                alert.taskId,
                alert.dayOffset,
                sH,
                Math.min(endHour, sH + alert.durationHours),
              );
            }
            onDismiss();
          }}
        >
          移至 {alert.alternative} 保住专注
        </button>
      )}
      <button
        type="button"
        className="focus-breaker-close"
        aria-label="关闭专注提示"
        onClick={onDismiss}
      >
        <X size={13} strokeWidth={2} />
      </button>
    </div>
  );
}
