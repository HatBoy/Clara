// 双窗口同步协议（main ↔ widget，Tauri emitTo 定向事件）：主界面与桌面小部件
// 各自持有一份数据副本，用户写操作完成后把结果广播给对端，接收方纯读应用、
// 绝不回发 → 天然无回环。零后端改动（事件不过边车）；非 Tauri（纯浏览器 dev）
// 全 no-op。载荷里的 tasks/projects 一律前端形状（project 已解析 name），收方
// 零转换直接按 id upsert。2026-10-22 批 2 增第三来源 "reminder"（提醒窗完成/
// 推迟按钮写库后通知 main 重拉——单向，不参与 main↔widget 双向协议）
import { emitTo, listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Project, Task } from "../data/tasks";
import type { Settings } from "./settings";
import { isTauri } from "./tauri";

// 判别联合：upsert = 任务/项目增量合并；delete = 任务整删；settings 仅 main →
// widget（主题/时间轴区间/负载基准跟随）；reload = 收方重拉自己的小窗口
//（Clone & Override 删除/项目重命名删除等派生变化，不值得对端复刻推导）
export type SyncPayload =
  | { kind: "upsert"; tasks?: Task[]; projects?: Project[] }
  | { kind: "delete"; taskIds: string[] }
  | { kind: "settings"; settings: Settings }
  | { kind: "reload" }
  | { kind: "split"; taskId: string }
  | { kind: "open-reminder"; taskId?: string; startIso?: string; prep?: boolean };

export type ReminderOpenPlan = {
  switchToSchedule: boolean;
  expandAssistant: boolean;
  jump: { dateISO: string; taskId: string; openDetail: true } | null;
};

/** 判定任务 ID 是否为 AI 工作流伪提醒（taskId 缺失或以 "ai-" 开头）。 */
export function isAiPseudoTaskId(taskId?: string | null): boolean {
  return !taskId || taskId.startsWith("ai-");
}

/** 提醒卡「打开 / 看准备」的目标导航判定（纯函数，主窗跨窗接收与页内兜底共用）：
 *  - 真实日程：切至日程视图、跳至目标日期并打开日程详情浮层；含会前准备时同时展开右侧助手面板
 *  - AI 伪提醒：切至日程视图（CopilotPanel 仅在日程视图可见）并展开右侧助手面板 */
export function resolveReminderOpenPlan(payload: {
  taskId?: string;
  startIso?: string;
  prep?: boolean;
}): ReminderOpenPlan {
  if (isAiPseudoTaskId(payload.taskId)) {
    return {
      switchToSchedule: true,
      expandAssistant: true,
      jump: null,
    };
  }
  const hasValidStart = Boolean(
    payload.startIso && !Number.isNaN(new Date(payload.startIso).getTime()),
  );
  return {
    switchToSchedule: true,
    expandAssistant: Boolean(payload.prep),
    jump: hasValidStart
      ? {
          dateISO: payload.startIso!,
          taskId: payload.taskId!,
          openDetail: true,
        }
      : null,
  };
}

const SYNC_EVENT = "peer-sync";

/** 把写操作结果广播给对端窗口（fire-and-forget，失败仅日志；非 Tauri no-op）。
 * reminder 来源只会发给 main（提醒窗无数据副本，无需双向）；main 发 settings 时
 * 同步给 widget 与 reminder，确保主题与悬浮框位置（居中/右下角）实时生效。 */
export function notifyPeer(
  from: "main" | "widget" | "reminder",
  payload: SyncPayload,
): void {
  if (!isTauri()) return;
  const targets =
    from === "main"
      ? payload.kind === "settings"
        ? (["widget", "reminder"] as const)
        : (["widget"] as const)
      : (["main"] as const);
  for (const to of targets) {
    emitTo(to, SYNC_EVENT, payload).catch((e) =>
      console.error("双窗口同步事件发送失败", e),
    );
  }
}

/** 订阅对端同步事件（返回取消订阅函数；非 Tauri 返回空函数，effect 清理安全） */
export function onPeerSync(
  handler: (payload: SyncPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(() => {});
  return listen<SyncPayload>(SYNC_EVENT, (e) => handler(e.payload));
}
