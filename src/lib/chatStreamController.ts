/**
 * 聊天流式缓冲与消息日期分割控制器（2026-12-21 R3 #05）：
 * 主对话面板（CopilotPanel）与统计问答面板（StatsChatPanel）共用的进程内辅助：
 * - 基于 requestAnimationFrame 的增量文本合并缓冲
 * - 主动中止时保留已输出文本并阻断后续滞后帧
 * - 错误轮标记与结束后的历史重拉判定（停止轮 / 错误轮不重拉，保留本地气泡）
 * - 错误重试时回溯最近一条用户消息
 * - O(n) 单遍线性自然日分隔线标注
 */

export type DayDividerMeta = {
  dayKey: string;
  showDivider: boolean;
  label: string;
};

function msgDayKey(iso?: string): string {
  if (!iso) return "";
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function computeDayKeys(now: Date = new Date()): {
  todayKey: string;
  yesterdayKey: string;
} {
  const todayKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = `${yest.getFullYear()}-${pad2(yest.getMonth() + 1)}-${pad2(yest.getDate())}`;
  return { todayKey, yesterdayKey };
}

function formatDayDivider(
  dayKey: string,
  todayKey: string,
  yesterdayKey: string,
): string {
  if (dayKey === todayKey) return "今天";
  if (dayKey === yesterdayKey) return "昨天";
  const [, mm, dd] = dayKey.split("-");
  return `${Number(mm)}月${Number(dd)}日`;
}

/** O(n) 单遍标注自然日分隔线（跳过无时间戳消息但不中断前日比较）。 */
export function annotateDayDividers<T extends { createdAt?: string }>(
  items: readonly T[],
  now: Date = new Date(),
): DayDividerMeta[] {
  const { todayKey, yesterdayKey } = computeDayKeys(now);
  let lastNonEmptyDay = "";
  const result: DayDividerMeta[] = new Array(items.length);
  for (let i = 0; i < items.length; i++) {
    const dayKey = msgDayKey(items[i].createdAt);
    const showDivider = Boolean(dayKey && dayKey !== lastNonEmptyDay);
    if (dayKey) lastNonEmptyDay = dayKey;
    result[i] = {
      dayKey,
      showDivider,
      label: showDivider ? formatDayDivider(dayKey, todayKey, yesterdayKey) : "",
    };
  }
  return result;
}

/** 错误气泡点击「重试」时，向前定位最近一条用户消息内容。 */
export function findRetryUserContent(
  messages: readonly { role: "user" | "assistant"; content: string }[],
  errorIdx: number,
): string | null {
  for (let i = errorIdx - 1; i >= 0; i--) {
    if (messages[i].role === "user") return messages[i].content;
  }
  return null;
}

export type ChatStreamBuffer = {
  /** 追加流式增量文本，并合并到同一动画帧一次刷新；stop() 后自动忽略滞后增量 */
  append: (delta: string) => void;
  /** 取消挂起的动画帧而不触发刷新 */
  cancel: () => void;
  /** 主动停止：置位停止标记、取消挂起帧、中止 AbortController 并返回已累积文本 */
  stop: () => string;
  /** 标记本轮以错误收尾（error 帧 / 网络失败）：不碰缓冲、挂起帧与中止信号，只影响 shouldReloadHistory */
  markErrored: () => void;
  /** 使用权威整段文本覆盖缓冲（reply / error 帧），同时取消挂起帧 */
  replace: (text: string) => void;
  /** 读取当前已累积文本 */
  getText: () => string;
  /** 是否已调用过 stop() */
  isStopped: () => boolean;
  /** 发送结束后是否以服务端历史整组重拉：正常完成为 true；主动停止 / 错误轮为 false——
   *  整组替换会抹掉本地停止反馈与警示气泡（及其前导 user 气泡，重试靠两者相邻定位） */
  shouldReloadHistory: () => boolean;
  /** 传给底层 SSE/fetch 请求的中止信号 */
  readonly signal: AbortSignal;
};

export function createChatStreamBuffer(
  onFlush: (text: string) => void,
  deps?: {
    raf?: (cb: FrameRequestCallback) => number;
    cancelRaf?: (id: number) => void;
  },
): ChatStreamBuffer {
  const raf = deps?.raf ?? requestAnimationFrame;
  const cancelRaf = deps?.cancelRaf ?? cancelAnimationFrame;
  const controller = new AbortController();
  let accumulated = "";
  let stopped = false;
  let errored = false;
  let rafId: number | null = null;

  const cancel = () => {
    if (rafId !== null) {
      cancelRaf(rafId);
      rafId = null;
    }
  };

  return {
    append(delta: string) {
      if (stopped || !delta) return;
      accumulated += delta;
      if (rafId === null) {
        rafId = raf(() => {
          rafId = null;
          if (stopped) return;
          onFlush(accumulated);
        });
      }
    },
    cancel,
    stop() {
      stopped = true;
      cancel();
      controller.abort();
      return accumulated;
    },
    markErrored() {
      errored = true;
    },
    replace(text: string) {
      cancel();
      accumulated = text;
    },
    getText() {
      return accumulated;
    },
    isStopped() {
      return stopped;
    },
    shouldReloadHistory() {
      return !stopped && !errored;
    },
    get signal() {
      return controller.signal;
    },
  };
}
