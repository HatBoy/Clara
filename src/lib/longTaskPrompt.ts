// 长任务（>2h）主动拆解轻提醒判定与防打扰记忆（long-task-split 票 03）：
// 纯逻辑模块（零 React 依赖），覆盖资格边界、按任务忽略记忆（再次拉长 ≥60m 才重弹）
// 与跨不同长任务连续 3 次点击「不用了」的一键静音触发。
import type { Task } from "../data/tasks";

/** 长任务触发门槛（分钟）：严格 > 120 才触发，恰好 = 120（如收件箱 2h 档）不触发。 */
export const LONG_TASK_MIN_MINS = 120;

/** 同任务忽略后重新提醒的最小耗时增幅（分钟）。 */
export const REPROMPT_DELTA_MINS = 60;

/** 跨不同长任务连续点击「不用了」达到该次数后，胶囊顺带展示「暂停自动提醒」。 */
export const MUTE_OFFER_THRESHOLD = 3;

/** 轻提醒胶囊默认停留时长（毫秒，处于 8–10 秒区间；悬停/聚焦暂停）。 */
export const PROMPT_DURATION_MS = 9_000;

/** 会议类豁免关键词（与后端 services/job_rules.MEETING_KEYWORDS_RE 保持同口径）。 */
export const MEETING_TITLE_RE =
  /会议|评审|汇报|路演|面试|答辩|复盘|review|1:1/i;

const STORAGE_KEY = "clara.longTaskPromptMemory.v1";
const MAX_DISMISSED_ENTRIES = 200;

export type LongTaskPromptMemory = {
  /** 按任务粒度的忽略快照：记录忽略时耗时（分钟）与时间戳 */
  dismissed: Record<string, { duration: number; at: number }>;
  /** 跨不同长任务连续点击「不用了」的任务 id 列表；点击「帮我拆解」清零 */
  rejectedTaskIds: string[];
};

export function emptyLongTaskPromptMemory(): LongTaskPromptMemory {
  return { dismissed: {}, rejectedTaskIds: [] };
}

export function loadLongTaskPromptMemory(): LongTaskPromptMemory {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyLongTaskPromptMemory();
    const parsed = JSON.parse(raw) as Partial<LongTaskPromptMemory> | null;
    if (!parsed || typeof parsed !== "object") return emptyLongTaskPromptMemory();
    const dismissed: Record<string, { duration: number; at: number }> = {};
    if (parsed.dismissed && typeof parsed.dismissed === "object") {
      for (const [k, v] of Object.entries(parsed.dismissed)) {
        if (
          v &&
          typeof v === "object" &&
          typeof v.duration === "number" &&
          Number.isFinite(v.duration)
        ) {
          dismissed[k] = {
            duration: v.duration,
            at: typeof v.at === "number" ? v.at : 0,
          };
        }
      }
    }
    const rejectedTaskIds = Array.isArray(parsed.rejectedTaskIds)
      ? parsed.rejectedTaskIds.filter((x): x is string => typeof x === "string")
      : [];
    return { dismissed, rejectedTaskIds };
  } catch {
    return emptyLongTaskPromptMemory();
  }
}

export function saveLongTaskPromptMemory(memory: LongTaskPromptMemory): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    /* 隐私模式或存储受限时降级为内存态 */
  }
}

/** 计算任务有效预计耗时（分钟）；全天或跨天日程返回 null。 */
export function taskDurationMins(task: Task): number | null {
  if (task.allDay) return null;
  if (typeof task.end === "number" && task.end > 24) return null;
  if (typeof task.start === "number" && typeof task.end === "number") {
    const mins = Math.round((task.end - task.start) * 60);
    return mins > 0 ? mins : null;
  }
  if (typeof task.minutes === "number" && task.minutes > 0) {
    return Math.round(task.minutes);
  }
  return null;
}

/** 判定任务是否满足长任务自动拆解轻提醒资格：
 *  预计耗时 > 120m、单次非重复/非例外、非全天/跨天、未完成、标题不命中会议关键词。 */
export function isEligibleLongTask(task: Task): boolean {
  if (task.done) return false;
  if (task.allDay) return false;
  if (typeof task.end === "number" && task.end > 24) return false;
  if (task.recurrence || task.isException) return false;
  if (MEETING_TITLE_RE.test(task.title)) return false;
  const mins = taskDurationMins(task);
  return mins !== null && mins > LONG_TASK_MIN_MINS;
}

export type PromptCheckOptions = {
  /** 应用设置 long_task_split_prompt 开关 */
  enabled: boolean;
  /** AI 可用性闸门（ai_enabled && 存在激活模型） */
  aiAvailable: boolean;
  /** true = 新建落库（快捷录入 / 对话快录）；false = 编辑/拉伸落库 */
  isCreate: boolean;
  /** 更新前的预计耗时（分钟），用于拦截非调长操作（改备注/改优先级/拖拽改期/缩短） */
  prevDurationMins?: number | null;
};

/** 综合判定本次任务落库后是否应弹出长任务轻提醒胶囊。 */
export function shouldPromptLongTask(
  task: Task,
  memory: LongTaskPromptMemory,
  opts: PromptCheckOptions,
): boolean {
  if (!opts.enabled || !opts.aiAvailable) return false;
  if (!isEligibleLongTask(task)) return false;
  const mins = taskDurationMins(task);
  if (mins === null) return false;
  if (!opts.isCreate) {
    const prev = opts.prevDurationMins ?? 0;
    if (mins <= prev) return false;
  }
  const prevIgnored = memory.dismissed[task.id];
  if (prevIgnored && mins < prevIgnored.duration + REPROMPT_DELTA_MINS) {
    return false;
  }
  return true;
}

/** 记录用户点击「不用了」或胶囊自动淡出；仅点击「不用了」计入跨任务连续拒绝。 */
export function recordTaskIgnored(
  memory: LongTaskPromptMemory,
  taskId: string,
  durationMins: number,
  kind: "reject" | "timeout",
  now = Date.now(),
): LongTaskPromptMemory {
  const nextDismissed: Record<string, { duration: number; at: number }> = {
    ...memory.dismissed,
    [taskId]: { duration: durationMins, at: now },
  };
  const entries = Object.entries(nextDismissed);
  if (entries.length > MAX_DISMISSED_ENTRIES) {
    entries.sort((a, b) => b[1].at - a[1].at);
    const trimmed: Record<string, { duration: number; at: number }> = {};
    for (const [k, v] of entries.slice(0, MAX_DISMISSED_ENTRIES)) {
      trimmed[k] = v;
    }
    return {
      dismissed: trimmed,
      rejectedTaskIds:
        kind === "reject" && !memory.rejectedTaskIds.includes(taskId)
          ? [...memory.rejectedTaskIds, taskId]
          : [...memory.rejectedTaskIds],
    };
  }
  return {
    dismissed: nextDismissed,
    rejectedTaskIds:
      kind === "reject" && !memory.rejectedTaskIds.includes(taskId)
        ? [...memory.rejectedTaskIds, taskId]
        : [...memory.rejectedTaskIds],
  };
}

/** 点击「帮我拆解」：清零跨任务连续拒绝计数，并移除该任务的忽略记录。 */
export function recordSplitAccepted(
  memory: LongTaskPromptMemory,
  taskId: string,
): LongTaskPromptMemory {
  const nextDismissed = { ...memory.dismissed };
  delete nextDismissed[taskId];
  return {
    dismissed: nextDismissed,
    rejectedTaskIds: [],
  };
}

/** 是否已达到跨不同长任务连续 3 次拒绝阈值，应在胶囊顺带展示「暂停自动提醒」。 */
export function shouldOfferMute(memory: LongTaskPromptMemory): boolean {
  return memory.rejectedTaskIds.length >= MUTE_OFFER_THRESHOLD;
}

/** 长任务耗时友好文案（如 150 → "2.5 小时"，180 → "3 小时"，135 → "2 小时 15 分钟"）。 */
export function formatLongDuration(mins: number): string {
  if (mins % 60 === 0) return `${mins / 60} 小时`;
  if (mins % 30 === 0) return `${mins / 60} 小时`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} 小时 ${m} 分钟` : `${m} 分钟`;
}
