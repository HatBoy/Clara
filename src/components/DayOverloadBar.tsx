// 日视图会议过载提示条（Batch 4 提案 2；主窗画布与桌面小部件今日页共用，2026-12-28 两面一致）：
// 检测已下沉后端 GET /api/strategy/overload（前端零业务判断），sig 为该日时间轴日程签名——
// 变化即防抖 180ms 重查；忽略按日记忆（当日不再提示）
import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { fetchDayOverload, type DayOverload } from "../lib/api";

export type OverloadChain = {
  dayKey: string;
  reason: string;
  bufStart: number;
  bufEnd: number;
};

export function useDayOverload(
  active: boolean,
  dayKey: string,
  sig: string,
) {
  const [dismissedDay, setDismissedDay] = useState<string | null>(null);
  const [serverOverload, setServerOverload] = useState<DayOverload | null>(
    null,
  );
  useEffect(() => {
    if (!active || dismissedDay === dayKey) {
      setServerOverload(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      fetchDayOverload(dayKey)
        .then((res) => {
          if (alive) setServerOverload(res);
        })
        .catch(() => {
          if (alive) setServerOverload(null);
        });
    }, 180);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [active, dayKey, sig, dismissedDay]);

  const chain =
    active &&
    serverOverload &&
    serverOverload.day === dayKey &&
    dismissedDay !== dayKey
      ? {
          dayKey: serverOverload.day,
          reason: serverOverload.reason,
          bufStart: serverOverload.buf_start_min / 60,
          bufEnd: serverOverload.buf_end_min / 60,
        }
      : null;
  const dismiss = useCallback(() => setDismissedDay(dayKey), [dayKey]);
  return { chain, dismiss };
}

export function DayOverloadBar({
  chain,
  onInsertBuffer,
  onDismiss,
}: {
  chain: OverloadChain | null;
  onInsertBuffer: (chain: OverloadChain) => void;
  onDismiss: () => void;
}) {
  if (!chain) return null;
  return (
    <div className="schedule-overload-bar" role="status">
      <span>{chain.reason}</span>
      <div className="schedule-overload-actions">
        <button
          type="button"
          className="empty-state-btn"
          onClick={() => onInsertBuffer(chain)}
        >
          插入 30m 缓冲
        </button>
        <button
          type="button"
          className="schedule-overload-close"
          aria-label="忽略提示"
          onClick={onDismiss}
        >
          <X size={13} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
