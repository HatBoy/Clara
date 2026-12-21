import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiProposal, DecisionResult, ProposalDecision } from "./ai";
import type { ApiTask } from "./api";
import {
  computeSplitAdoptReceipt,
  computeSplitAdoptReceiptFromDecision,
  computeSplitAdoptReceiptFromTasks,
  decide,
  discardActiveDraft,
  getSnapshot,
  recordIncomingDraft,
  recordIncomingProposal,
  refreshProposals,
  resetProposalStorePort,
  resetProposalStoreState,
  resolve,
  setActiveDraft,
  setBulkDraft,
  setProposalStorePort,
  setSplitDraftFromProposal,
  subscribe,
  type ProposalStorePort,
} from "./proposalStore";

function makeProposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    id: "prop-1",
    kind: "schedule",
    item_ids: ["item-1"],
    settled_count: 0,
    payload: { draft_plan: [] },
    outcome: null,
    created_at: "2026-12-21T09:00:00",
    resolved_at: null,
    ...overrides,
  };
}

function makeIngestInboxProposal(
  id: string,
  items: Array<{ title: string; withSource?: boolean }>,
  outcome: AiProposal["outcome"] = null,
): AiProposal {
  return makeProposal({
    id,
    kind: "inbox",
    item_ids: items.map((_, i) => `${id}-item-${i}`),
    outcome,
    payload: {
      from_ingest: true,
      items: items.map((it, i) => ({
        title: it.title,
        duration: 30,
        source_ref:
          it.withSource === false
            ? null
            : {
                source: "飞书",
                source_key: "feishu",
                item_id: `src-${i}`,
                title: `来源-${it.title}`,
                time: "2026-12-21T09:00:00",
                fingerprint: `fp-${id}-${i}`,
              },
      })),
    },
  });
}

function makeSplitProposal(
  id: string,
  sourceTaskId: string,
  outcome: AiProposal["outcome"] = null,
  starts: Array<string | null> = ["2026-12-21T10:00:00", "2026-12-21T14:00:00"],
): AiProposal {
  return makeProposal({
    id,
    kind: "split",
    item_ids: starts.map((_, i) => `${id}-s-${i}`),
    outcome,
    payload: {
      source_task_id: sourceTaskId,
      source_title: "大任务",
      items: starts.map((start, i) => ({
        title: `步骤 ${i + 1}`,
        duration: 60,
        start,
      })),
    },
  });
}

function makeDeferred<T>() {
  let resolveFn!: (v: T) => void;
  let rejectFn!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

function createMemoryPort(overrides: Partial<ProposalStorePort> = {}): ProposalStorePort {
  return {
    fetchProposals: vi.fn(async () => []),
    decideProposal: vi.fn(async (id, items: ProposalDecision[]) => ({
      proposal: makeProposal({
        id,
        settled_count: items.length,
        outcome: "accepted",
      }),
      receipts: items.map((it) => ({
        item_id: it.item_id,
        task_id: `task-${it.item_id}`,
        scheduled: false,
        action: it.action,
      })),
    })),
    resolveProposal: vi.fn(async (id, outcome) =>
      makeProposal({ id, outcome }),
    ),
    ...overrides,
  };
}

describe("proposalStore", () => {
  beforeEach(() => {
    resetProposalStoreState();
    resetProposalStorePort();
  });

  afterEach(() => {
    resetProposalStorePort();
    resetProposalStoreState();
  });

  it("drops stale concurrent refresh responses via generation guard", async () => {
    const first = makeDeferred<AiProposal[]>();
    const second = makeDeferred<AiProposal[]>();
    const fetchProposals = vi
      .fn<ProposalStorePort["fetchProposals"]>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    setProposalStorePort(createMemoryPort({ fetchProposals }));

    const p1 = refreshProposals();
    const p2 = refreshProposals();

    const newerRows = [makeIngestInboxProposal("new", [{ title: "新任务" }])];
    const olderRows = [
      makeIngestInboxProposal("old", [{ title: "旧任务1" }, { title: "旧任务2" }]),
    ];

    second.resolve(newerRows);
    await p2;
    expect(getSnapshot().proposals.map((r) => r.id)).toEqual(["new"]);
    expect(getSnapshot().dsPendingCount).toBe(1);

    first.resolve(olderRows);
    await p1;
    expect(getSnapshot().proposals.map((r) => r.id)).toEqual(["new"]);
    expect(getSnapshot().dsPendingCount).toBe(1);
    expect(fetchProposals).toHaveBeenCalledTimes(2);
    expect(fetchProposals).toHaveBeenCalledWith(false);
  });

  it("keeps dsPendingCount strictly synced with sourced unresolved ingest items", async () => {
    const rows = [
      makeIngestInboxProposal("ing-1", [
        { title: "有来源1", withSource: true },
        { title: "无来源", withSource: false },
        { title: "有来源2", withSource: true },
      ]),
      makeIngestInboxProposal("ing-done", [{ title: "已结算" }], "accepted"),
      makeSplitProposal("sp-1", "src-task"),
    ];
    setProposalStorePort(
      createMemoryPort({ fetchProposals: vi.fn(async () => rows) }),
    );

    await refreshProposals();
    expect(getSnapshot().dsPendingCount).toBe(2);
  });

  it("does not let older partial settlement overwrite a newer settled_count", async () => {
    const rows = [makeProposal({ id: "p-1", item_ids: ["a", "b"], settled_count: 1 })];
    setProposalStorePort(
      createMemoryPort({
        fetchProposals: vi.fn(async () => rows),
        decideProposal: vi.fn(async () => ({
          proposal: makeProposal({ id: "p-1", item_ids: ["a", "b"], settled_count: 2, outcome: "accepted" }),
          receipts: [{ item_id: "b", task_id: "t-b", scheduled: false, action: "accept" as const }],
        })),
      }),
    );

    await refreshProposals();
    await decide("p-1", [{ item_id: "b", action: "accept" }]);
    expect(getSnapshot().proposals[0].settled_count).toBe(2);
    expect(getSnapshot().proposals[0].outcome).toBe("accepted");

    // A stale resolve returning lower settled_count should not regress state
    setProposalStorePort(
      createMemoryPort({
        resolveProposal: vi.fn(async () =>
          makeProposal({ id: "p-1", item_ids: ["a", "b"], settled_count: 1, outcome: null }),
        ),
      }),
    );
    await resolve("p-1", "accepted");
    expect(getSnapshot().proposals[0].settled_count).toBe(2);
    expect(getSnapshot().proposals[0].outcome).toBe("accepted");
  });

  it("refreshes and clears stale ghost on 409 conflict during decide", async () => {
    const conflictErr = Object.assign(new Error("conflict"), {
      status: 409,
      detail: "建议已变更，请刷新",
    });
    const fetchProposals = vi.fn<ProposalStorePort["fetchProposals"]>(async () => [
      makeSplitProposal("sp-1", "orig-1", "accepted"),
    ]);
    const decideProposal = vi.fn<ProposalStorePort["decideProposal"]>(async () => {
      throw conflictErr;
    });
    setProposalStorePort(createMemoryPort({ fetchProposals, decideProposal }));

    setSplitDraftFromProposal(makeSplitProposal("sp-1", "orig-1", null));
    expect(getSnapshot().activeDraft?.proposalId).toBe("sp-1");

    await expect(decide("sp-1", [{ item_id: "sp-1-s-0", action: "accept" }])).rejects.toMatchObject({
      status: 409,
    });
    expect(fetchProposals).toHaveBeenCalledTimes(1);
    expect(getSnapshot().activeDraft).toBeNull();
    expect(getSnapshot().proposals[0].outcome).toBe("accepted");
  });

  it("throws 409 without calling network when decision items lack item_id", async () => {
    const decideProposal = vi.fn<ProposalStorePort["decideProposal"]>();
    setProposalStorePort(createMemoryPort({ decideProposal }));

    await expect(decide("p-1", [{ item_id: "", action: "accept" }])).rejects.toMatchObject({
      status: 409,
    });
    expect(decideProposal).not.toHaveBeenCalled();
  });

  it("hands off split ghost smoothly when old split is ignored and replacement exists", async () => {
    const oldSplit = makeSplitProposal("sp-old", "orig-1", null, ["2026-12-21T09:00:00"]);
    setSplitDraftFromProposal(oldSplit);

    const rows = [
      makeSplitProposal("sp-old", "orig-1", "ignored", ["2026-12-21T09:00:00"]),
      makeSplitProposal("sp-new", "orig-1", null, ["2026-12-22T10:00:00"]),
      makeSplitProposal("sp-other", "orig-2", null, ["2026-12-22T15:00:00"]),
    ];
    setProposalStorePort(createMemoryPort({ fetchProposals: vi.fn(async () => rows) }));

    await refreshProposals();
    expect(getSnapshot().activeDraft?.proposalId).toBe("sp-new");
    expect(getSnapshot().activeDraft?.replacingTaskId).toBe("orig-1");
    expect(getSnapshot().activeDraft?.items[0].start).toBe("2026-12-22T10:00:00");
  });

  it("clears split ghost when old split is rejected even if another task has a pending split", async () => {
    const oldSplit = makeSplitProposal("sp-old", "orig-1", null);
    setSplitDraftFromProposal(oldSplit);

    const rows = [
      makeSplitProposal("sp-old", "orig-1", "rejected"),
      makeSplitProposal("sp-other", "orig-2", null),
    ];
    setProposalStorePort(createMemoryPort({ fetchProposals: vi.fn(async () => rows) }));

    await refreshProposals();
    expect(getSnapshot().activeDraft).toBeNull();
  });

  it("auto-mounts pending split ghost when activeDraft is null", async () => {
    const pendingSplit = makeSplitProposal("sp-auto", "orig-9", null, ["2026-12-21T16:00:00"]);
    setProposalStorePort(createMemoryPort({ fetchProposals: vi.fn(async () => [pendingSplit]) }));

    await refreshProposals();
    expect(getSnapshot().activeDraft?.proposalId).toBe("sp-auto");
    expect(getSnapshot().activeDraft?.replacingTaskId).toBe("orig-9");
  });

  it("marks older split proposals of the same source task ignored when a new split proposal arrives", () => {
    recordIncomingProposal(makeSplitProposal("sp-1", "orig-1", null));
    recordIncomingProposal(makeSplitProposal("sp-2", "orig-1", null, ["2026-12-23T11:00:00"]));

    const snap = getSnapshot();
    expect(snap.activeDraft?.proposalId).toBe("sp-2");
    expect(snap.proposals.find((p) => p.id === "sp-1")?.outcome).toBe("ignored");
    expect(snap.proposals.find((p) => p.id === "sp-2")?.outcome).toBeNull();
  });

  it("computes identical split adoption receipts across decision result and SSE applied tasks", () => {
    const now = new Date(2026, 11, 21, 9, 0, 0);
    const decisionRes: DecisionResult = {
      proposal: makeSplitProposal("sp-1", "orig-1", "accepted"),
      replaced_task_id: "orig-1",
      receipts: [
        { item_id: "1", task_id: "t-2", scheduled: true, action: "accept", start_time: "2026-12-22T15:00:00" },
        { item_id: "2", task_id: null, scheduled: false, action: "reject" },
        { item_id: "3", task_id: "t-1", scheduled: true, action: "accept", start_time: "2026-12-21T10:00:00" },
        { item_id: "4", task_id: "t-3", scheduled: false, action: "accept", start_time: null },
      ],
    };

    const apiTasks: ApiTask[] = [
      {
        id: "t-2",
        title: "B",
        priority: "medium",
        duration_mins: 60,
        notes: null,
        start_time: "2026-12-22T15:00:00",
        end_time: "2026-12-22T16:00:00",
        recurrence_rule: null,
        all_day: false,
        subtasks: [],
        parent_id: null,
        cancelled_dates: [],
        done_at: null,
        project_id: null,
        source_key: null,
        reschedule_count: 0,
      },
      {
        id: "t-1",
        title: "A",
        priority: "medium",
        duration_mins: 60,
        notes: null,
        start_time: "2026-12-21T10:00:00",
        end_time: "2026-12-21T11:00:00",
        recurrence_rule: null,
        all_day: false,
        subtasks: [],
        parent_id: null,
        cancelled_dates: [],
        done_at: null,
        project_id: null,
        source_key: null,
        reschedule_count: 0,
      },
      {
        id: "t-3",
        title: "C",
        priority: "medium",
        duration_mins: 60,
        notes: null,
        start_time: null,
        end_time: null,
        recurrence_rule: null,
        all_day: false,
        subtasks: [],
        parent_id: null,
        cancelled_dates: [],
        done_at: null,
        project_id: null,
        source_key: null,
        reschedule_count: 0,
      },
    ];

    const fromDecision = computeSplitAdoptReceiptFromDecision(decisionRes, now);
    const fromTasks = computeSplitAdoptReceiptFromTasks(apiTasks, now);
    const direct = computeSplitAdoptReceipt(
      [
        { taskId: "t-2", startTime: "2026-12-22T15:00:00", scheduled: true },
        { taskId: "t-1", startTime: "2026-12-21T10:00:00", scheduled: true },
        { taskId: "t-3", startTime: null, scheduled: false },
      ],
      now,
    );

    expect(fromDecision).toEqual(fromTasks);
    expect(fromDecision).toEqual(direct);
    expect(fromDecision.acceptedCount).toBe(3);
    expect(fromDecision.summaryLabel).toBe("已拆解为 3 个任务块（今天 – 明天 · 含 1 块暂入收件箱）");
    expect(fromDecision.jumpTarget).toEqual({
      startTime: "2026-12-21T10:00:00",
      taskId: "t-1",
      onlyIfDifferentDay: true,
    });
  });

  it("notifies subscribers on draft and bulkDraft updates", () => {
    const listener = vi.fn();
    const unsub = subscribe(listener);

    recordIncomingDraft(
      [{ task_id: null, title: "开会", start: "2026-12-21T10:00:00", duration: 60 }],
      "draft-1",
      ["item-1"],
    );
    expect(getSnapshot().activeDraft?.proposalId).toBe("draft-1");
    expect(getSnapshot().proposals[0].id).toBe("draft-1");

    setBulkDraft({ proposalId: "bulk-1", items: [], ids: ["a"] });
    expect(getSnapshot().bulkDraft?.proposalId).toBe("bulk-1");

    setActiveDraft(null);
    discardActiveDraft();
    unsub();
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(3);
  });
});
