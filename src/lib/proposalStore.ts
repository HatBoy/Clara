/**
 * 草案与幽灵块外部 store（2026-12-21 R3 #05）：
 * 待审草案列表、激活幽灵预览块（含任务拆解待替换目标标识）、批量确认草案与
 * 派生数据源待审计数的唯一数据源。
 *
 * 使用 useSyncExternalStore 订阅（React 19）；底层通过 ProposalStorePort 注入
 * 传输适配（生产默认 HTTP；测试注入内存替身）。
 */
import { useSyncExternalStore } from "react";
import {
  decideProposal as apiDecideProposal,
  entryHasSource,
  fetchAiProposals as apiFetchAiProposals,
  ingestItemsOf,
  isIngestProposal,
  resolveProposal as apiResolveProposal,
  splitProposalToDraft,
  type AiProposal,
  type DecisionResult,
  type DraftPlanItem,
  type ProposalDecision,
} from "./ai";
import { epochDayOf, formatRelativeDay, type ApiTask } from "./api";

export type ActiveDraft = {
  proposalId: string;
  items: DraftPlanItem[];
  kind?: "schedule" | "split";
  replacingTaskId?: string | null;
};

export type BulkDraft = {
  proposalId: string;
  items: DraftPlanItem[];
  ids: string[];
};

export type SplitAdoptItem = {
  taskId: string;
  startTime: string | null;
  scheduled: boolean;
};

export type SplitAdoptReceipt = {
  acceptedCount: number;
  scheduled: Array<{ taskId: string; startTime: string }>;
  summaryLabel: string;
  jumpTarget: {
    startTime: string;
    taskId: string;
    onlyIfDifferentDay: true;
  } | null;
};

export type ProposalStorePort = {
  fetchProposals: (unresolved?: boolean) => Promise<AiProposal[]>;
  decideProposal: (
    id: string,
    items: ProposalDecision[],
  ) => Promise<DecisionResult>;
  resolveProposal: (
    id: string,
    outcome: "accepted" | "rejected",
    reason?: string,
  ) => Promise<AiProposal>;
};

export type ProposalStoreSnapshot = {
  proposals: AiProposal[];
  dsPendingCount: number;
  activeDraft: ActiveDraft | null;
  bulkDraft: BulkDraft | null;
  loadError: string | null;
};

const defaultPort: ProposalStorePort = {
  fetchProposals: apiFetchAiProposals,
  decideProposal: apiDecideProposal,
  resolveProposal: apiResolveProposal,
};

let port: ProposalStorePort = defaultPort;

export function setProposalStorePort(next: ProposalStorePort): void {
  port = next;
}

export function resetProposalStorePort(): void {
  port = defaultPort;
}

let proposals: AiProposal[] = [];
let dsPendingCount = 0;
let activeDraft: ActiveDraft | null = null;
let bulkDraft: BulkDraft | null = null;
let loadError: string | null = null;
let readGeneration = 0;

let snapshot: ProposalStoreSnapshot = {
  proposals,
  dsPendingCount,
  activeDraft,
  bulkDraft,
  loadError,
};
const listeners = new Set<() => void>();

function computeDsPendingCount(rows: readonly AiProposal[]): number {
  return rows
    .filter((p) => isIngestProposal(p))
    .reduce(
      (n, p) =>
        n + ingestItemsOf(p).filter((_, i) => entryHasSource(p, i)).length,
      0,
    );
}

function commit(): void {
  dsPendingCount = computeDsPendingCount(proposals);
  snapshot = { proposals, dsPendingCount, activeDraft, bulkDraft, loadError };
  for (const cb of listeners) cb();
}

export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getSnapshot(): ProposalStoreSnapshot {
  return snapshot;
}

export function useProposalStore(): ProposalStoreSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** 测试隔离专用：清空 store 内全部内存状态与代数计数器。 */
export function resetProposalStoreState(): void {
  proposals = [];
  dsPendingCount = 0;
  activeDraft = null;
  bulkDraft = null;
  loadError = null;
  readGeneration = 0;
  snapshot = { proposals, dsPendingCount, activeDraft, bulkDraft, loadError };
}

/** 任务拆解采纳后的统一回执计算（卡片确认与 SSE applied 双路径共用）。 */
export function computeSplitAdoptReceipt(
  items: readonly SplitAdoptItem[],
  now: Date = new Date(),
): SplitAdoptReceipt {
  const scheduled = items
    .filter((it): it is SplitAdoptItem & { startTime: string } =>
      Boolean(it.scheduled && it.taskId && it.startTime),
    )
    .map((it) => ({ taskId: it.taskId, startTime: it.startTime }))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const acceptedCount = items.length;
  const inboxN = acceptedCount - scheduled.length;
  const todayEpoch = epochDayOf(now);
  let spanPart = "";
  if (scheduled.length > 0) {
    const firstDay = formatRelativeDay(scheduled[0].startTime, todayEpoch);
    const lastDay = formatRelativeDay(
      scheduled[scheduled.length - 1].startTime,
      todayEpoch,
    );
    spanPart = firstDay === lastDay ? firstDay : `${firstDay} – ${lastDay}`;
  }
  const detailParts = [
    spanPart,
    inboxN > 0 ? `含 ${inboxN} 块暂入收件箱` : "",
  ].filter(Boolean);
  const summaryLabel = `已拆解为 ${acceptedCount} 个任务块${detailParts.length ? `（${detailParts.join(" · ")}）` : ""}`;
  const jumpTarget =
    scheduled.length > 0
      ? {
          startTime: scheduled[0].startTime,
          taskId: scheduled[0].taskId,
          onlyIfDifferentDay: true as const,
        }
      : null;

  return { acceptedCount, scheduled, summaryLabel, jumpTarget };
}

export function computeSplitAdoptReceiptFromDecision(
  res: DecisionResult,
  now?: Date,
): SplitAdoptReceipt {
  const accepted = res.receipts.filter(
    (r): r is typeof r & { task_id: string } =>
      r.action !== "reject" && r.action !== "skip" && Boolean(r.task_id),
  );
  return computeSplitAdoptReceipt(
    accepted.map((r) => ({
      taskId: r.task_id,
      startTime: r.start_time ?? null,
      scheduled: Boolean(r.scheduled && r.task_id && r.start_time),
    })),
    now,
  );
}

export function computeSplitAdoptReceiptFromTasks(
  apiTasks: readonly ApiTask[],
  now?: Date,
): SplitAdoptReceipt {
  return computeSplitAdoptReceipt(
    apiTasks.map((t) => ({
      taskId: t.id,
      startTime: t.start_time ?? null,
      scheduled: Boolean(t.start_time),
    })),
    now,
  );
}

export function setActiveDraft(next: ActiveDraft | null): void {
  activeDraft = next;
  commit();
}

export function setSplitDraftFromProposal(proposal: AiProposal): void {
  activeDraft = splitProposalToDraft(proposal);
  commit();
}

export function discardActiveDraft(proposalId?: string): void {
  if (!activeDraft) return;
  if (proposalId && activeDraft.proposalId !== proposalId) return;
  activeDraft = null;
  commit();
}

export function setBulkDraft(next: BulkDraft | null): void {
  bulkDraft = next;
  commit();
}

export function recordIncomingDraft(
  items: DraftPlanItem[],
  proposalId: string,
  itemIds: string[],
): void {
  activeDraft = {
    proposalId,
    items,
    kind: "schedule",
    replacingTaskId: null,
  };
  const nextRow: AiProposal = {
    id: proposalId,
    item_ids: itemIds,
    settled_count: 0,
    kind: "schedule",
    payload: { draft_plan: items },
    outcome: null,
    created_at: "",
    resolved_at: null,
  };
  proposals = [nextRow, ...proposals.filter((r) => r.id !== proposalId)];
  commit();
}

function splitSourceTaskId(proposal: AiProposal): string | null {
  return proposal.kind === "split" &&
    typeof proposal.payload?.source_task_id === "string"
    ? proposal.payload.source_task_id
    : null;
}

function mergeSettledProposal(updated: AiProposal): void {
  ++readGeneration; // 更旧的列表请求不能覆盖已确认的结果
  let found = false;
  proposals = proposals.map((row) => {
    if (row.id !== updated.id) return row;
    found = true;
    // 部分结算防回退：已推进更多的本地行数不被更旧响应覆盖
    return row.settled_count > updated.settled_count ? row : updated;
  });
  if (!found) {
    proposals = [updated, ...proposals];
  }
  if (activeDraft?.proposalId === updated.id && updated.outcome !== null) {
    activeDraft = null;
  }
}

async function rethrowWith409Sync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if ((e as { status?: number })?.status === 409) {
      await refreshProposals();
    }
    throw e;
  }
}

export function recordIncomingProposal(proposal: AiProposal): void {
  if (proposal.kind === "split") {
    activeDraft = splitProposalToDraft(proposal);
  }
  const srcTaskId = splitSourceTaskId(proposal);
  proposals = [
    proposal,
    ...proposals
      .filter((r) => r.id !== proposal.id)
      .map((row) =>
        srcTaskId &&
        row.kind === "split" &&
        row.outcome === null &&
        row.payload?.source_task_id === srcTaskId
          ? { ...row, outcome: "ignored" as const }
          : row,
      ),
  ];
  commit();
}

function reconcileActiveDraft(rows: readonly AiProposal[]): void {
  const latestSplit = rows.find((r) => r.kind === "split" && r.outcome === null);
  if (activeDraft) {
    const matched = rows.find((r) => r.id === activeDraft!.proposalId);
    if (matched && matched.outcome !== null) {
      // 仅当同原任务的 split 草案被重算/微调置为 ignored 时自动接管新版幽灵块；
      // 已采纳或已拒绝（含远程渠道结算）一律清除幽灵，绝不误挂其他任务的未决草案
      const matchedSourceId = splitSourceTaskId(matched);
      const replacement =
        matched.outcome === "ignored" && matchedSourceId
          ? rows.find(
              (r) =>
                r.kind === "split" &&
                r.outcome === null &&
                r.payload?.source_task_id === matchedSourceId,
            )
          : undefined;
      activeDraft = replacement ? splitProposalToDraft(replacement) : null;
    }
  } else if (latestSplit) {
    // 若当前无活跃幽灵但存在待处理 split 草案，自动挂载画布幽灵与待替换对照
    activeDraft = splitProposalToDraft(latestSplit);
  }
}

/** 单一受代数防抖保护的全量草案刷新通道（同时驱动主对话、数据源页、待审徽标与幽灵块）。 */
export async function refreshProposals(): Promise<AiProposal[] | null> {
  const gen = ++readGeneration;
  try {
    const rows = await port.fetchProposals(false);
    if (gen !== readGeneration) return proposals;
    proposals = rows;
    loadError = null;
    reconcileActiveDraft(rows);
    commit();
    return rows;
  } catch (e) {
    if (gen !== readGeneration) return null;
    loadError = e instanceof Error ? e.message : "拉取失败";
    commit();
    return null;
  }
}

/** 结算草案条目：校验稳定 ID、防部分结算回退、409 冲突自动刷新对齐并计算拆解采纳回执。 */
export async function decide(
  id: string,
  items: ProposalDecision[],
): Promise<{ result: DecisionResult; splitReceipt: SplitAdoptReceipt | null }> {
  if (!items.length || items.some((it) => !it.item_id)) {
    const err = new Error("建议已变更，请刷新") as Error & {
      status?: number;
      detail?: string;
    };
    err.status = 409;
    err.detail = "建议已变更，请刷新";
    throw err;
  }
  return rethrowWith409Sync(async () => {
    const result = await port.decideProposal(id, items);
    mergeSettledProposal(result.proposal);
    let splitReceipt: SplitAdoptReceipt | null = null;
    if (result.proposal.kind === "split" && result.replaced_task_id) {
      activeDraft = null;
      splitReceipt = computeSplitAdoptReceiptFromDecision(result);
    }
    commit();
    return { result, splitReceipt };
  });
}

/** 无条目草案整卡结算（如邀请卡补记/拒绝）：同样纳入代数守卫与 409 冲突对齐。 */
export async function resolve(
  id: string,
  outcome: "accepted" | "rejected",
  reason?: string,
): Promise<AiProposal> {
  return rethrowWith409Sync(async () => {
    const updated = await port.resolveProposal(id, outcome, reason);
    mergeSettledProposal(updated);
    commit();
    return updated;
  });
}
