// 长任务（>2h）即时非阻断轻提醒胶囊（long-task-split 票 03）：
// 9 秒自动淡出，鼠标悬停或键盘聚焦暂停倒计时；点击「帮我拆解」复用核心拆解链路，
// 点击「不用了」或超时记录防打扰记忆，连续 3 次跨任务拒绝后顺带展示「暂停自动提醒」。
import { useEffect, useRef } from "react";
import { ListTree } from "lucide-react";
import { formatLongDuration, PROMPT_DURATION_MS } from "../lib/longTaskPrompt";
import "./LongTaskPromptBar.css";

export default function LongTaskPromptBar({
  taskId,
  title,
  durationMins,
  showMute,
  busy,
  hasUndoAbove,
  onSplit,
  onReject,
  onTimeout,
  onMute,
}: {
  taskId: string;
  title: string;
  durationMins: number;
  showMute: boolean;
  busy: boolean;
  hasUndoAbove: boolean;
  onSplit: () => void;
  onReject: () => void;
  onTimeout: () => void;
  onMute: () => void;
}) {
  const remainingRef = useRef(PROMPT_DURATION_MS);
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);
  // eslint-disable-next-line react-hooks/refs -- latest-ref 模式：定时器回调始终读取最新 onTimeout 闭包
  onTimeoutRef.current = onTimeout;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const startTimer = () => {
    clearTimer();
    if (pausedRef.current || remainingRef.current <= 0) return;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      startedAtRef.current = null;
      remainingRef.current = 0;
      onTimeoutRef.current();
    }, remainingRef.current);
  };

  const pauseTimer = () => {
    pausedRef.current = true;
    if (startedAtRef.current !== null) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      startedAtRef.current = null;
    }
    clearTimer();
  };

  const resumeTimer = () => {
    pausedRef.current = false;
    if (remainingRef.current > 0) startTimer();
  };

  // 目标任务或耗时刷新时重置 9 秒倒计时；拆解提交中保持暂停不误淡出
  useEffect(() => {
    remainingRef.current = PROMPT_DURATION_MS;
    if (busy) {
      pauseTimer();
    } else if (!pausedRef.current) {
      startTimer();
    }
    return () => clearTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅随新目标或 busy 切换重置/暂停定时器
  }, [taskId, durationMins, busy]);

  return (
    <div
      className={`long-task-prompt${hasUndoAbove ? " above-undo" : ""}`}
      role="status"
      aria-live="polite"
      onMouseEnter={pauseTimer}
      onMouseLeave={() => {
        if (!busy) resumeTimer();
      }}
      onFocus={pauseTimer}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !busy) {
          resumeTimer();
        }
      }}
    >
      <ListTree
        size={15}
        strokeWidth={2}
        className="long-task-prompt-icon"
        aria-hidden="true"
      />
      <span className="long-task-prompt-text">
        「<span className="long-task-prompt-title" title={title}>{title}</span>」预计 {formatLongDuration(durationMins)}，要拆成小块排期吗？
      </span>
      <div className="long-task-prompt-actions">
        <button
          type="button"
          className="copilot-prop-btn primary long-task-prompt-btn"
          disabled={busy}
          onClick={onSplit}
        >
          {busy ? "拆解中…" : "帮我拆解"}
        </button>
        <button
          type="button"
          className="copilot-prop-btn ghost long-task-prompt-btn"
          disabled={busy}
          onClick={onReject}
        >
          不用了
        </button>
        {showMute && (
          <button
            type="button"
            className="copilot-prop-btn ghost long-task-prompt-btn long-task-prompt-mute"
            disabled={busy}
            onClick={onMute}
          >
            暂停自动提醒
          </button>
        )}
      </div>
    </div>
  );
}
