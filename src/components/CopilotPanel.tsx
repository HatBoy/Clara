import { dispatchCanvasJump } from "../lib/shortcuts";
import { memo, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
import { ChatMarkdown } from "./chat/ChatMarkdown";
import {
  clearAiSession,
  compactAiSession,
  fetchAiMessages,
  fetchAiProposals,
  resolveProposal,
  splitProposalToDraft,
  type ProposalDecision,
  type DecisionResult,
  streamChat,
  submitMinutes,
  type AiProposal,
  type DeletePlanItem,
  type DraftPlanItem,
  type EvidenceEntry,
  type InboxItem,
  type SplitMode,
  type SplitPlanItem,
} from "../lib/ai";
import { epochDayOf, fetchModels, formatRelativeDay, type ApiTask } from "../lib/api";
import { onShortcutCmd } from "../lib/shortcuts";
import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
import WhenPicker from "./WhenPicker";
import { DURATION_PRESETS } from "./InboxPanel";
import { ErrorBoundary } from "./ErrorBoundary";
import { useStickToBottom } from "../lib/useStickToBottom";
import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
import "./CopilotPanel.css";

// 面板内消息（后端 AiMessage 的消费子集；发送中的气泡无后端 id 用递增临时键）
type PanelMessage = {
  key: string;
  role: "user" | "assistant";
  content: string;
  proposalId: string | null;
  source?: string | null; // 来源渠道徽标（null = 桌面端；feishu/dingtalk = 通讯工具轮）
  createdAt?: string; // 后端 ISO 创建时刻（用于自然日分隔线与非当日简报折叠）
  error?: boolean; // 后端 error 帧 / 网络失败 → 警示样式气泡
  streaming?: boolean; // 打字机流式中（纯文本 + 光标；reply 终帧撤除切 md 渲染）
  stopped?: boolean; // 用户主动停止生成：保留已输出部分并尾部标注（已停止）
};

function msgDayKey(iso?: string): string {
  if (!iso) return "";
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

function formatDayDivider(dayKey: string, todayKey: string, yesterdayKey: string): string {
  if (dayKey === todayKey) return "今天";
  if (dayKey === yesterdayKey) return "昨天";
  const [, mm, dd] = dayKey.split("-");
  return `${Number(mm)}月${Number(dd)}日`;
}

// 渠道徽标文案（provider → 展示名；未知 provider 兜底原值——目录变更不炸渲染）
const SOURCE_LABELS: Record<string, string> = {
  feishu: "飞书",
  dingtalk: "钉钉",
  wecom: "企业微信",
  wechat: "微信",
};

// 问号按钮精简分组语句（2 组 × 3 条，不含高危指令/删除例句；点击回填输入框并聚焦，避免误触盲发）
const HINT_GROUPS: { title: string; items: string[] }[] = [
  {
    title: "安排与查询",
    items: [
      "今天有什么安排？",
      "明天下午 3 点开会 1 小时",
      "帮我把收件箱待办排进今天",
    ],
  },
  {
    title: "整理与拆解",
    items: [
      "我现在该做什么？",
      "把一个大任务拆成几步来排",
      "我最近的排期习惯怎么样？",
    ],
  },
];

// 空态安全起步胶囊（点击直发）
const COPILOT_QUICK_PROMPTS = [
  "今天有什么安排？",
  "我现在该做什么？",
  "帮我把收件箱待办排进今天",
];

// 本地指令表：/clear 置于末尾防 `/` + Enter 误触（且经 ChatComposer 内联二次确认）
const COMMANDS: SlashCommand[] = [
  { name: "/stop", desc: "停止" },
  { name: "/compact", desc: "压缩上下文" },
  { name: "/clear", desc: "清空对话" },
];

// 报告类卡（2026-10-25 问题 1 修复）：preflight 日程简报 / brief 自定义简报 /
// prep 会前准备是纯信息输出，采纳/拒绝无任何落库副作用——按钮无意义，直接
// 展示内容即可（行保持 pending 由过期清理收，不污染采纳率统计的分子）
const REPORT_KINDS = new Set(["preflight", "brief", "prep"]);

// 条目确认卡（2026-11-11 三件套统一批；2026-12-12 增 split 替换式拆解草案卡）
const EDITABLE_KINDS = new Set(["schedule", "split", "inbox", "hardtask", "minutes"]);

// 拆解草案卡快捷重算胶囊（long-task-split 票 04）
const SPLIT_QUICK_PILLS: { mode: SplitMode; label: string }[] = [
  { mode: "compact_today", label: "集中今天" },
  { mode: "spread_days", label: "分散多日" },
  { mode: "finer", label: "再拆细一点" },
];

function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem, onRecomputeSplit, onConfigureModel, onInviteSubmit }: {
  proposal: AiProposal;
  onDecision: (items: ProposalDecision[], emptyOutcome?: "accepted" | "rejected", reason?: string) => Promise<boolean>;
  onPreviewDay: (items: DraftPlanItem[], day: string) => void;
  onPreviewSplitItem?: (item: SplitPlanItem) => void;
  // 快捷重算胶囊回调（按对应 mode 重新生成 split 草案并作废旧卡）
  onRecomputeSplit?: (taskId: string, mode: SplitMode) => Promise<void>;
  // 规则兜底分块轻提示的「去配置」直达入口（配置模型后解锁按内容语义智能拆解）
  onConfigureModel?: () => void;
  // 邀请卡补记提交（minutes_invite 专属，批 3）：纪要原文直提 → 新 minutes 卡；
  // 返回错误文案或 null（成功），卡内显示
  onInviteSubmit?: (text: string) => Promise<string | null>;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  // 溯源展开（M2-④：evidence/source_ref 白盒可审计；旧卡无键不显示展开钮）
  const [traceOpen, setTraceOpen] = useState(false);
  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
  // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
  // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
  // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
  const [whenIdx, setWhenIdx] = useState<number | null>(null);
  // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteText, setInviteText] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const pending = proposal.outcome === null;
  const [busy, setBusy] = useState(false);
  const [recomputingMode, setRecomputingMode] = useState<SplitMode | null>(null);
  const busyRef = useRef(false);
  const submit = async (items: ProposalDecision[], emptyOutcome?: "accepted" | "rejected", reason?: string) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try { return await onDecision(items, emptyOutcome, reason); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const triggerRecompute = async (taskId: string, mode: SplitMode) => {
    if (busyRef.current || !onRecomputeSplit) return;
    busyRef.current = true;
    setBusy(true);
    setRecomputingMode(mode);
    try { await onRecomputeSplit(taskId, mode); }
    finally {
      busyRef.current = false;
      setBusy(false);
      setRecomputingMode(null);
    }
  };
  const all = (action: "accept" | "reject" | "inbox", reason?: string) =>
    submit(proposal.item_ids.map(item_id => ({item_id, action, reason})), action === "reject" ? "rejected" : "accepted", reason);

  // 问询行不渲染卡（2026-10-17）：排期问询只留 assistant 文字气泡，回复即确认
  // （"可以"/新时间）——出卡会把确认引导成按钮点击，破坏对话流；重拉历史时
  // question 行经消息 proposalId 关联到这里被跳过
  if (proposal.kind === "question") return null;

  const payload = proposal.payload ?? {};
  const sourceTaskId =
    typeof payload.source_task_id === "string" ? payload.source_task_id : null;
  const draftItems =
    proposal.kind === "schedule" && Array.isArray(payload.draft_plan)
      ? (payload.draft_plan as DraftPlanItem[])
      : [];
  const splitItems =
    proposal.kind === "split" && Array.isArray(payload.items)
      ? (payload.items as SplitPlanItem[])
      : [];
  const inboxItems =
    proposal.kind === "inbox" && Array.isArray(payload.items)
      ? (payload.items as InboxItem[])
      : [];
  const minutesItems =
    proposal.kind === "minutes" && Array.isArray(payload.items)
      ? (payload.items as InboxItem[])
      : [];
  const hardtaskSteps =
    proposal.kind === "hardtask" && Array.isArray(payload.steps)
      ? (payload.steps as string[])
      : [];
  const deleteItems =
    proposal.kind === "delete" && Array.isArray(payload.tasks)
      ? (payload.tasks as DeletePlanItem[])
      : [];
  const evidence =
    proposal.kind === "schedule" && Array.isArray(payload.evidence)
      ? (payload.evidence as EvidenceEntry[])
      : [];
  // 溯源行：schedule 按 evidence.idx 对齐 draft_plan 序，inbox 逐条 source_ref；缺失 →「无溯源」
  const traceRows =
    proposal.kind === "schedule"
      ? draftItems.map((item, i) => {
          const ev = evidence.find((e) => e.idx === i);
          return ev
            ? `「${item.title}」 来自 ${ev.source} ·「${ev.title}」${fmtTraceDate(ev.time)}`
            : `「${item.title}」 · 无溯源`;
        })
      : inboxItems.map((item) => {
          const ref = item.source_ref ?? null;
          return ref
            ? `「${item.title}」 来自 ${ref.source} ·「${ref.title}」${fmtTraceDate(ref.time)}`
            : `「${item.title}」 · 无溯源`;
        });
  const hasTrace =
    proposal.kind === "schedule" ? evidence.length > 0 : inboxItems.some((it) => it.source_ref);

  // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
    proposal.kind === "schedule" ? draftItems
      : proposal.kind === "split" ? splitItems
      : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
      : proposal.kind === "minutes" ? minutesItems
      : inboxItems;

  // 进入编辑（openWhenIdx 可直接展开指定行的 WhenPicker，供无空档条目行内「选时间」一键直达）
  const openEdit = (openWhenIdx: number | null = null) => {
    setEdits(editSource.map((it) => ({
      title: it.title,
      minutes: it.duration ?? 0,
      priority: it.priority ?? 2,
      start: (it.start ?? "").slice(0, 16),
    })));
    setRemoved(new Set());
    setWhenIdx(openWhenIdx);
    setEditing(true);
  };

  const confirmEdit = async () => {
    const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
      if (removed.has(i)) return { item_id, action: "reject" };
      const it = editSource[i], d = edits[i];
      return { item_id, action: "modify", entry: {
        title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
        ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
        ...(proposal.kind === "schedule"
          ? { start: d.start ? `${d.start}:00` : it.start }
          : proposal.kind === "split"
            ? { start: d.start ? `${d.start}:00` : null }
            : {}),
      } };
    });
    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
  };

  // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
  // （夜间重要整理预排 / 批量排期），剥时间转回无意义，隐藏；含新建条目的卡保留
  const inboxNative = draftItems.length > 0 && draftItems.every((it) => it.task_id);

  // 邀请卡补记提交（批 3）：纪要原文 → onInviteSubmit（面板调 submitMinutes +
  // accepted 结算 + 重拉）；错误文案留在卡内，成功由面板收卡
  const submitInvite = async () => {
    if (inviteBusy || !onInviteSubmit) return;
    const text = inviteText.trim();
    if (text.length < 10) {
      setInviteError("纪要原文至少 10 字");
      return;
    }
    setInviteBusy(true);
    setInviteError(null);
    const err = await onInviteSubmit(text);
    if (err) setInviteError(err);
    setInviteBusy(false);
  };

  return (
    <div className={`copilot-proposal${pending ? "" : " settled"}`}>
      <div className="copilot-proposal-head">
        <span className={`copilot-proposal-kind${proposal.kind === "delete" ? " danger" : ""}`}>
          {proposal.kind === "schedule"
            ? "排期草案"
            : proposal.kind === "split"
              ? "任务拆解"
              : proposal.kind === "preflight"
              ? "日程简报"
              : proposal.kind === "inbox"
                ? "收件箱清单"
                : proposal.kind === "delete"
                  ? "删除确认"
                  : proposal.kind === "prep"
                    ? "会前准备"
                    : proposal.kind === "hardtask"
                      ? "任务协助"
                      : proposal.kind === "brief"
                        ? "定时简报"
                        : proposal.kind === "minutes"
                          ? "会后纪要"
                          : proposal.kind === "minutes_invite"
                            ? "纪要邀请"
                            : "建议"}
        </span>
        {typeof proposal.payload.workflow_label === "string" && <small>{proposal.payload.workflow_label}</small>}
        {pending && proposal.item_ids.length > 0 && <small>{proposal.settled_count > 0 ? `已处理 ${proposal.settled_count} 条 · ` : ""}待处理 {proposal.item_ids.length} 条</small>}
        {hasTrace && (
          <button
            type="button"
            className={`copilot-proposal-trace-toggle${traceOpen ? " open" : ""}`}
            aria-label={traceOpen ? "收起源链" : "展开溯源"}
            aria-expanded={traceOpen}
            onClick={() => setTraceOpen((v) => !v)}
          >
            <ChevronDown size={13} strokeWidth={2} />
          </button>
        )}
        {!pending && (
          <span className={`copilot-badge ${proposal.outcome}`}>{badgeText(proposal.outcome)}</span>
        )}
      </div>

      {pending && proposal.kind === "schedule" && !editing && (() => {
        const previewDays = [...new Set(draftItems.map(item => typeof item?.start === "string" ? item.start.slice(0, 10) : "").filter(Boolean))];
        return previewDays.length > 0 ? (
          <div className="copilot-preview-pills">
            {previewDays.map(day => (
              <button key={day} type="button" className="copilot-preview-pill" onClick={() => onPreviewDay(draftItems, day)}>
                <Calendar size={12} strokeWidth={2} />
                查看 {day} 预览
              </button>
            ))}
          </div>
        ) : null;
      })()}
      {proposal.kind === "schedule" && !editing && (
        <ul className="copilot-proposal-items">
          {draftItems.map((item, i) => (
            <li key={i} className="copilot-proposal-item">
              <span className="copilot-proposal-item-title">{item.title}</span>
              <span className="copilot-proposal-item-meta">{fmtDraftItem(item)}</span>
            </li>
          ))}
        </ul>
      )}

      {/* 专属任务拆解草案卡（ADR-0002）：原任务信息 + 拆解理由 + 每条完整日期时段/无空档选时 + 点击定位幽灵块 */}
      {proposal.kind === "split" && !editing && (
        <div className="copilot-split-body">
          <div className="copilot-split-source">
            <span className="copilot-split-source-title">
              原任务：{typeof payload.source_title === "string" ? payload.source_title : "未命名任务"}
            </span>
            <span className="copilot-split-source-meta">
              {typeof payload.source_duration === "number" && payload.source_duration > 0
                ? fmtSplitDuration(payload.source_duration)
                : ""}
              {typeof payload.source_start === "string" && payload.source_start
                ? ` · 原定 ${fmtDraftItem({
                    start: payload.source_start,
                    duration: typeof payload.source_duration === "number" ? payload.source_duration : 0,
                  })}`
                : " · 收件箱待办"}
            </span>
          </div>
          {payload.fallback_rule === true && (
            <div className="copilot-split-fallback-hint" role="note">
              <span>当前按规则均分，配好模型后可按内容拆分</span>
              {onConfigureModel && (
                <button
                  type="button"
                  className="copilot-split-fallback-link"
                  onClick={onConfigureModel}
                >
                  去配置
                </button>
              )}
            </div>
          )}
          {typeof payload.rationale === "string" && payload.rationale && (
            <p className="copilot-proposal-note">{payload.rationale}</p>
          )}
          {pending && sourceTaskId && onRecomputeSplit && (
            <div className="copilot-split-pills" role="group" aria-label="快捷重算拆解节奏">
              {SPLIT_QUICK_PILLS.map((pill) => {
                const isActive = payload.mode === pill.mode;
                const isLoading = recomputingMode === pill.mode;
                return (
                  <button
                    key={pill.mode}
                    type="button"
                    className={`copilot-split-pill${isActive ? " active" : ""}`}
                    aria-pressed={isActive}
                    disabled={busy}
                    onClick={() => void triggerRecompute(sourceTaskId, pill.mode)}
                  >
                    {isLoading ? "重算中…" : pill.label}
                  </button>
                );
              })}
            </div>
          )}
          <ul className="copilot-proposal-items">
            {splitItems.map((item, i) => {
              const hasSlot = typeof item.start === "string" && item.start.length > 0;
              return (
                <li key={i} className="copilot-proposal-item copilot-split-item">
                  {hasSlot && pending && onPreviewSplitItem ? (
                    <button
                      type="button"
                      className="copilot-split-item-btn"
                      title="点击在日历定位此拆解预览块"
                      onClick={() => onPreviewSplitItem(item)}
                    >
                      <span className="copilot-proposal-item-title">{item.title}</span>
                      <span className="copilot-proposal-item-meta">
                        {fmtDraftItem({ start: item.start!, duration: item.duration })}
                      </span>
                    </button>
                  ) : (
                    <div className="copilot-split-item-row">
                      <span className="copilot-proposal-item-title">{item.title}</span>
                      {hasSlot ? (
                        <span className="copilot-proposal-item-meta">
                          {fmtDraftItem({ start: item.start!, duration: item.duration })}
                        </span>
                      ) : (
                        <span className="copilot-split-unscheduled">
                          <span>无空档 · 入收件箱（{item.duration}m）</span>
                          {pending && (
                            <button
                              type="button"
                              className="copilot-prop-btn ghost copilot-split-micro-btn"
                              onClick={() => openEdit(i)}
                            >
                              选时间
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                  {typeof item.notes === "string" && item.notes && (
                    <span className="copilot-split-item-note">{item.notes}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="copilot-proposal-note">
            采纳后替换原任务，可撤销
          </p>
        </div>
      )}

      {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
          确认时整组在后端同时提交 */}
      {pending && editing && (
        <div
          className="copilot-edit"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
              e.preventDefault();
              setEditing(false);
            }
          }}
        >
          {edits.map((d, i) => {
            const off = removed.has(i);
            return (
            <div key={i} className={`copilot-edit-row${off ? " removed" : ""}`}>
              <div className="copilot-edit-titleline">
                <input
                  className="copilot-edit-title"
                  value={d.title}
                  maxLength={TITLE_MAX_LEN}
                  placeholder="标题"
                  onChange={(e) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))}
                />
                <button
                  type="button"
                  className="copilot-edit-del"
                  aria-label={off ? "恢复此条" : "删除此条"}
                  title={off ? "恢复此条" : "删除此条（确认后从清单移除，不建任务）"}
                  onClick={() =>
                    setRemoved((prev) => {
                      const next = new Set(prev);
                      if (next.has(i)) next.delete(i);
                      else next.add(i);
                      return next;
                    })
                  }
                >
                  {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                </button>
              </div>
              {(proposal.kind === "schedule" || proposal.kind === "split") && (
                <div className="copilot-edit-when-row">
                  <WhenPicker
                    value={d.start}
                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
                    open={whenIdx === i}
                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
                  />
                  {proposal.kind === "split" && d.start && (
                    <button
                      type="button"
                      className="copilot-prop-btn ghost copilot-split-micro-btn"
                      title="清空排期时间，采纳后暂入收件箱"
                      onClick={() =>
                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
                      }
                    >
                      入收件箱
                    </button>
                  )}
                </div>
              )}
              {proposal.kind !== "hardtask" && (
              <div className="copilot-edit-attr">
                <div className="inbox-pill-group">
                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
                  {DURATION_PRESETS.map((p) => (
                    <button
                      key={p.minutes}
                      type="button"
                      aria-pressed={d.minutes === p.minutes}
                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
                      onClick={() =>
                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
                      }
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="inbox-pill-group">
                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
                  {(["high", "medium", "low"] as const).map((pl, pi) => (
                    <button
                      key={pl}
                      type="button"
                      style={{ color: PRIORITY_COLORS[pl] }}
                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
                      aria-pressed={d.priority === pi + 1}
                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
                      onClick={() =>
                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
                      }
                    >
                      <i />
                    </button>
                  ))}
                </div>
              </div>
              )}
            </div>
            );
          })}
          <div className="copilot-edit-actions">
            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
              取消
            </button>
            <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
              {removed.size === 0
                ? "确认采纳"
                : editSource.length - removed.size > 0
                  ? `确认采纳 ${editSource.length - removed.size} 条`
                  : "删除全部"}
            </button>
          </div>
        </div>
      )}

      {proposal.kind === "inbox" && !editing && (
        <ul className="copilot-proposal-items">
          {inboxItems.map((item, i) => (
            <li key={i} className="copilot-proposal-item">
              <span className="copilot-proposal-item-title">{item.title}</span>
              <span className="copilot-proposal-item-meta">
                {item.duration ? `${item.duration} 分钟` : "未估时"}
              </span>
            </li>
          ))}
        </ul>
      )}

      {proposal.kind === "delete" && (
        <ul className="copilot-proposal-items">
          {deleteItems.map((item, i) => (
            <li key={i} className="copilot-proposal-item">
              <span className="copilot-proposal-item-title">{item.title}</span>
              <span className="copilot-proposal-item-meta">确认后删除</span>
            </li>
          ))}
        </ul>
      )}

      {traceOpen && hasTrace && (
        <ul className="copilot-proposal-trace">
          {traceRows.map((row, i) => (
            <li key={i} className="copilot-proposal-trace-row">
              {row}
            </li>
          ))}
        </ul>
      )}

      {proposal.kind === "preflight" && (
        <div className="copilot-proposal-preflight">
          {typeof proposal.payload.headline === "string" && (
            <p className="copilot-proposal-headline">{proposal.payload.headline}</p>
          )}
          {Array.isArray(proposal.payload.checklist) && (
            <ul className="copilot-proposal-items">
              {(proposal.payload.checklist as string[]).map((line, i) => (
                <li key={i} className="copilot-proposal-item">
                  <span className="copilot-proposal-item-title">{line}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 会前准备卡（2026-10-20）：逐会议分组 = 时刻·会议名（主句）+ 准备重点（灰句）
          + 清单条目；多会议一次 LLM 合并产出，组间留白分隔 */}
      {proposal.kind === "prep" && (
        <div className="copilot-proposal-preflight">
          {(Array.isArray(payload.meetings) ? (payload.meetings as PrepMeeting[]) : []).map((m, i) => (
            <div key={m.task_id || i} className="copilot-proposal-prep-group">
              <p className="copilot-proposal-headline">
                {fmtPrepWhen(m.start)} · {m.title}
              </p>
              <p className="copilot-proposal-note">{m.headline}</p>
              <ul className="copilot-proposal-items">
                {(Array.isArray(m.checklist) ? m.checklist : []).map((line, j) => (
                  <li key={j} className="copilot-proposal-item">
                    <span className="copilot-proposal-item-title">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* 高难协助卡（2026-10-20）：headline + 步骤清单 + 建议；采纳 = 各步骤
          逐条入收件箱（App 层落库），卡片本身不改原任务 */}
      {proposal.kind === "hardtask" && !editing && (
        <div className="copilot-proposal-preflight">
          {typeof proposal.payload.headline === "string" && (
            <p className="copilot-proposal-headline">{proposal.payload.headline}</p>
          )}
          {Array.isArray(proposal.payload.steps) && (
            <ul className="copilot-proposal-items">
              {(proposal.payload.steps as string[]).map((line, i) => (
                <li key={i} className="copilot-proposal-item">
                  <span className="copilot-proposal-item-title">{line}</span>
                </li>
              ))}
            </ul>
          )}
          {typeof proposal.payload.advice === "string" && proposal.payload.advice && (
            <p className="copilot-proposal-note">{proposal.payload.advice}</p>
          )}
          <p className="copilot-proposal-note">采纳后各步骤将加入收件箱</p>
        </div>
      )}

      {/* 定时简报卡（2026-10-20）：headline + Markdown 正文（指令驱动的汇总内容） */}
      {proposal.kind === "brief" && (
        <div className="copilot-proposal-preflight">
          {typeof proposal.payload.headline === "string" && (
            <p className="copilot-proposal-headline">{proposal.payload.headline}</p>
          )}
          {typeof proposal.payload.body === "string" && (
            <ChatMarkdown content={proposal.payload.body} className="copilot-md" />
          )}
        </div>
      )}

      {/* 会后纪要卡（2026-11-10；2026-11-11 三件套对齐）：会议名·时刻头（时刻
          缺失省「 · 」分隔，未关联会议退占位）+ headline + 条目清单——与 inbox
          卡同构（标题左/时长右），取舍统一走编辑态逐条删除，勾选交互退役；
          零行动项卡仅总结回执 */}
      {proposal.kind === "minutes" && !editing && (
        <div className="copilot-proposal-preflight">
          <p className="copilot-proposal-headline">
            {typeof proposal.payload.meeting_title === "string" && proposal.payload.meeting_title
              ? [fmtPrepWhen(String(proposal.payload.meeting_start ?? "")), proposal.payload.meeting_title]
                  .filter(Boolean)
                  .join(" · ")
              : "未关联会议"}
          </p>
          {typeof proposal.payload.headline === "string" && proposal.payload.headline && (
            <p className="copilot-proposal-note">{proposal.payload.headline}</p>
          )}
          {minutesItems.length > 0 ? (
            <ul className="copilot-proposal-items">
              {minutesItems.map((item, i) => (
                <li key={i} className="copilot-proposal-item">
                  <span className="copilot-proposal-item-title">{item.title}</span>
                  <span className="copilot-proposal-item-meta">
                    {item.duration ? `${item.duration} 分钟` : "未估时"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="copilot-proposal-note">未识别出行动项</p>
          )}
        </div>
      )}

      {/* 会后纪要邀请卡（2026-11-10 批 3，tick 流每日至多一次）：纯规则零 LLM
          的轻询问——「补记纪要」卡内展开 textarea 直提（成功即出新 minutes 卡，
          本卡 accepted 收场）；「本次不用」= 拒绝（后端查重口径：该会议不再邀） */}
      {proposal.kind === "minutes_invite" && (
        <div className="copilot-proposal-preflight">
          <p className="copilot-proposal-headline">
            {typeof proposal.payload.meeting_title === "string" && proposal.payload.meeting_title
              ? `《${proposal.payload.meeting_title}》刚结束`
              : "会议刚结束"}
          </p>
          <p className="copilot-proposal-note">要补记纪要吗？粘贴原文即提炼行动项</p>
          {pending && onInviteSubmit && (
            inviteOpen ? (
              <>
                <div className="copilot-invite-wrap">
                  <textarea
                    className="copilot-invite-input"
                    placeholder="粘贴纪要原文…（Ctrl+Enter 提炼）"
                    maxLength={8000}
                    value={inviteText}
                    autoFocus
                    onChange={(e) => {
                      setInviteText(e.target.value);
                      if (inviteError) setInviteError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === "Escape" && !inviteBusy) {
                        e.preventDefault();
                        setInviteOpen(false);
                        setInviteError(null);
                        return;
                      }
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
                        void submitInvite();
                    }}
                  />
                  <span className="copilot-invite-count">
                    {inviteText.length}/8000
                  </span>
                </div>
                <div className="copilot-edit-actions">
                  <button
                    type="button"
                    className="copilot-prop-btn ghost"
                    disabled={inviteBusy}
                    onClick={() => {
                      setInviteOpen(false);
                      setInviteError(null);
                    }}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="copilot-prop-btn primary"
                    disabled={inviteBusy}
                    onClick={() => void submitInvite()}
                  >
                    {inviteBusy ? "提炼中…" : "提炼行动项"}
                  </button>
                </div>
                {inviteError && <p role="alert" className="copilot-invite-error">{inviteError}</p>}
              </>
            ) : (
              <div className="copilot-prop-actions">
                <button type="button" className="copilot-prop-btn primary" onClick={() => setInviteOpen(true)}>
                  <Check size={13} strokeWidth={2} />
                  补记纪要
                </button>
                <button type="button" className="copilot-prop-btn ghost" onClick={() => void all("reject")}>
                  本次不用
                </button>
              </div>
            )
          )}
        </div>
      )}

      {pending &&
        !editing &&
        !REPORT_KINDS.has(proposal.kind) &&
        proposal.kind !== "minutes_invite" &&
        (proposal.kind === "delete" ? (
          <div className="copilot-prop-actions">
            <button type="button" disabled={busy} className="copilot-prop-btn danger-solid" onClick={() => void all("accept")}>
              <Trash2 size={13} strokeWidth={2} />
              {busy ? "删除中…" : "确认删除"}
            </button>
            <button type="button" disabled={busy} className="copilot-prop-btn secondary" onClick={() => void all("reject")}>
              保留
            </button>
          </div>
        ) : rejecting ? (
          <div className="copilot-reject-row">
            <input
              className="copilot-reject-input"
              placeholder="拒绝理由（选填，供 AI 学习你的习惯）"
              maxLength={200}
              value={reason}
              disabled={busy}
              autoFocus
              onChange={(e) => setReason(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") {
                  e.preventDefault();
                  setRejecting(false);
                  return;
                }
                if (e.key === "Enter")
                  void all("reject", reason.trim() || undefined);
              }}
            />
            <button
              type="button"
              disabled={busy}
              className="copilot-prop-btn danger"
              onClick={() => void all("reject", reason.trim() || undefined)}
            >
              {busy ? "提交中…" : "确认拒绝"}
            </button>
            <button
              type="button"
              disabled={busy}
              className="copilot-prop-btn ghost"
              aria-label="取消拒绝"
              onClick={() => setRejecting(false)}
            >
              <X size={13} strokeWidth={2} />
            </button>
          </div>
        ) : (
          <div className="copilot-prop-actions">
            <button type="button" disabled={busy} className="copilot-prop-btn primary" onClick={() => void all("accept")}>
              <Check size={13} strokeWidth={2} />
              {busy ? "提交中…" : proposal.kind === "minutes" && !minutesItems.length ? "知道了" : "采纳"}
            </button>
            {!busy && EDITABLE_KINDS.has(proposal.kind) && editSource.length > 0 && (
              <button type="button" className="copilot-prop-btn secondary" onClick={() => openEdit(null)}>
                <Pencil size={13} strokeWidth={2} />
                编辑
              </button>
            )}
            {!busy && proposal.kind === "schedule" && !inboxNative && (
              <button type="button" className="copilot-prop-btn ghost" onClick={() => void all("inbox")}>
                转收件箱
              </button>
            )}
            <button type="button" className="copilot-prop-btn danger" disabled={busy} onClick={() => setRejecting(true)}>
              拒绝
            </button>
          </div>
        ))}
    </div>
  );
}

const badgeText = (outcome: string | null) =>
  outcome === "accepted"
    ? "已采纳"
    : outcome === "modified"
      ? "已修改采纳"
      : outcome === "rejected"
        ? "已拒绝"
        : outcome === "ignored"
          ? "已忽略"
          : "已过期";

// 会前准备卡条目（payload.meetings，2026-10-20 增）：后端 LLM 只回 task_id/
// headline/checklist，title/start 由 graph 入口回填展示字段
type PrepMeeting = {
  task_id: string;
  title: string;
  start: string;
  headline: string;
  checklist: string[];
};

// 会议实例时刻 → "MM-DD HH:MM"（明日会议带日期防跨月歧义；naive ISO 按本地解析）
function fmtPrepWhen(start: string) {
  const d = new Date(start);
  if (Number.isNaN(d.getTime())) return "";
  const md = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${md} ${hhmm}`;
}

// draft / split 条目 → "今天/明天/后天/MM-DD HH:MM–[次日]HH:MM"（start 为 naive 本地 ISO）
function fmtDraftItem(item: { start: string; duration?: number | null }) {
  const s = new Date(item.start);
  if (Number.isNaN(s.getTime())) {
    return item.duration ? `${item.duration} 分钟` : "";
  }
  const todayEpoch = epochDayOf(new Date());
  const pad = (n: number) => String(n).padStart(2, "0");
  const startDay = formatRelativeDay(s, todayEpoch);
  const startStr = `${pad(s.getHours())}:${pad(s.getMinutes())}`;
  const mins = typeof item.duration === "number" && item.duration > 0 ? item.duration : 0;
  if (!mins) return `${startDay} ${startStr}`;
  const e = new Date(s.getTime() + mins * 60_000);
  const endStr = `${pad(e.getHours())}:${pad(e.getMinutes())}`;
  return epochDayOf(e) !== epochDayOf(s)
    ? `${startDay} ${startStr}–${formatRelativeDay(e, todayEpoch)} ${endStr}`
    : `${startDay} ${startStr}–${endStr}`;
}

// 原任务总耗时文案（如 180 → "3 小时"，90 → "1.5 小时"，45 → "45 分钟"）
function fmtSplitDuration(mins: number) {
  if (mins >= 60) {
    const h = mins / 60;
    return Number.isInteger(h) ? `${h} 小时` : `${Number(h.toFixed(1))} 小时`;
  }
  return `${mins} 分钟`;
}

// 溯源时间 → " MM-dd" 后缀（缺省/坏值 → 空串，行内其余部分照常显示）
function fmtTraceDate(time: string | null) {
  if (!time) return "";
  const d = new Date(time);
  if (Number.isNaN(d.getTime())) return "";
  return ` ${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// 右栏 · 日程助手（阶段二激活）：消息流 + 建议卡 + SSE 对话。header 视觉沿用阶段一；
// 发送流 = 乐观 user 气泡 + streamChat 逐帧入列（message 回显帧跳过防重复），finally
// 重拉真值纠偏。手写区未就绪时 error 帧（not_ready）显示为警示气泡（过渡期常态）；
// 零激活显示置顶引导卡（no_model 错误码的前端口径）。
function CopilotPanel({
  style,
  onCollapse,
  onOpenSettings,
  // AI 总闸（2026-10-21 五点修缮）：关闭时引导态——「AI 助手已关闭」引导卡 +
  // 输入禁用；总闸比零激活更高层，两者同关时本卡优先（开了总闸才轮到配模型）
  aiEnabled,
  draft,
  onDiscardDraft,
  onDraft,
  onDecide,
  onApplied,
  onRecomputeSplit,
  onIngestDone,
  onBulk,
  refreshKey = 0,
}: {
  style?: CSSProperties;
  onCollapse: () => void;
  // 引导卡直达设置页（menu 可指定初始分区，如 "model"）
  onOpenSettings: (menu?: string) => void;
  aiEnabled: boolean;
  // 当前幽灵方块草案（App 持有；null = 无）
  draft: {
    proposalId: string;
    items: DraftPlanItem[];
    kind?: "schedule" | "split";
    replacingTaskId?: string | null;
  } | null;
  onDiscardDraft: () => void;
  // draft/split 事件上抛（App 置幽灵方块与原任务待替换态）
  onDraft: (
    items: DraftPlanItem[],
    proposalId: string,
    kind?: "schedule" | "split",
    replacingTaskId?: string | null,
  ) => void;
  onDecide: (id: string, items: ProposalDecision[]) => Promise<DecisionResult>;
  // 快录直落 / 对话快捷确认（applied 帧，含 split 原子替换的 replacedTaskId）：
  // 后端已写库，直通 App 刷画布、清旧幽灵并同步小部件
  onApplied: (tasks: ApiTask[], proposalId?: string, replacedTaskId?: string | null) => void;
  // 拆解草案卡快捷重算胶囊回调
  onRecomputeSplit?: (taskId: string, mode: SplitMode) => Promise<void>;
  // 采集轮完成（ingest_done 帧，2026-10-25 功能边界）：建议卡只落数据源页，
  // 对话框零卡片——App 递增 aiRefreshKey 刷数据源徽标/面板（不弹通知）
  onIngestDone?: () => void;
  // 批量排期草案（bulk 帧，2026-10-25 功能边界）：App 开弹窗清单确认——
  // 对话框只沟通，批量确认收口弹窗（引擎时间建议经 applyDraftItems 落库）
  onBulk?: (items: DraftPlanItem[], proposalId: string, ids: string[]) => void;
  // 工作流广播递增键（晨/夜/采集 SSE 完成后 App 递增 → 重拉纠偏；overload 除外）
  refreshKey?: number;
}) {
  const [messages, setMessages] = useState<PanelMessage[]>([]);
  const [proposals, setProposals] = useState<AiProposal[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  // 阶段反馈（2026-10-26 提速批 2）：status 帧文案替换静态「思考中…」；
  // 帧频极低（每重节点一帧）直接 setState 无渲染压力，轮始/轮末清空
  const [statusText, setStatusText] = useState("");
  const [streamNotice, setStreamNotice] = useState("");
  // 零激活引导（挂载拉一次模型表判定；拉取失败不误报——保持 true 不显引导卡）
  const [modelReady, setModelReady] = useState(true);
  const [guideDismissed, setGuideDismissed] = useState(false);
  // 问号常用语句弹层（hover 开合；120ms 延迟关兜底按钮→弹层间隙的 mouseleave）
  const [hintsOpen, setHintsOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | undefined>(undefined);
  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // 用户 /stop 主动中止标志：中止轮 finally 跳过消息重拉（保留已流式输出的文本）
  const stopFlagRef = useRef(false);
  const activeStreamRef = useRef<{ key: string; flush: () => string } | null>(null);
  const keySeqRef = useRef(0);
  const hintsTimerRef = useRef<number | undefined>(undefined);
  const streamNoticeTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(hintsTimerRef.current);
    window.clearTimeout(copiedTimerRef.current);
    window.clearTimeout(streamNoticeTimerRef.current);
  }, []);

  const showStreamNotice = (text: string, autoClearMs?: number) => {
    window.clearTimeout(streamNoticeTimerRef.current);
    setStreamNotice(text);
    if (text && autoClearMs) {
      streamNoticeTimerRef.current = window.setTimeout(() => {
        setStreamNotice("");
      }, autoClearMs);
    }
  };

  const copyMessage = (key: string, content: string) => {
    void navigator.clipboard?.writeText(content).then(() => {
      setCopiedKey(key);
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedKey(null), 1500);
    }).catch(() => {});
  };

  // 全局快捷键「进入日程助手」（经 App 转派）：唤窗与展开右栏已由 App 完成，此处只
  // 把光标落到对话框。面板常驻渲染（display:none 切换），隐藏态下 focus 是 no-op——
  // 故再等一帧（rAF）确保右栏由隐藏转显示的布局已生效。AI 关闭时输入框 disabled，
  // focus 自然落空（此时面板显引导卡，无对话可聚焦）。
  useEffect(
    () =>
      onShortcutCmd("open-assistant", () =>
        requestAnimationFrame(() => inputRef.current?.focus()),
      ),
    [],
  );

  const openHints = () => {
    window.clearTimeout(hintsTimerRef.current);
    setHintsOpen(true);
  };

  const scheduleCloseHints = () => {
    hintsTimerRef.current = window.setTimeout(() => setHintsOpen(false), 120);
  };

  const toPanelMessages = (rows: Awaited<ReturnType<typeof fetchAiMessages>>): PanelMessage[] =>
    rows.map((m) => ({
      key: m.id,
      role: m.role,
      content: m.content,
      proposalId: m.proposal_id,
      source: m.source,
      createdAt: m.created_at,
    }));

  const refreshModelReady = () =>
    void fetchModels()
      .then((rows) => setModelReady(rows.some((m) => m.is_active)))
      .catch(() => {});

  const mountSplitGhost = (prop: AiProposal) => {
    const sd = splitProposalToDraft(prop);
    onDraft(sd.items, sd.proposalId, "split", sd.replacingTaskId);
  };

  // 重拉会话历史 / 建议列表（挂载、发送收尾、工作流广播递增 refreshKey 三处复用）
  const draftIdRef = useRef<string | null>(draft?.proposalId ?? null);
  useEffect(() => {
    draftIdRef.current = draft?.proposalId ?? null;
  }, [draft?.proposalId]);
  const proposalRead = useRef(0);
  const refreshProposals = (): Promise<AiProposal[] | null> => {
    const gen = ++proposalRead.current;
    return fetchAiProposals().then((rows) => {
      if (gen !== proposalRead.current) return rows;
      setProposals(rows);
      const activeDraftId = draftIdRef.current;
      const latestSplit = rows.find((r) => r.kind === "split" && r.outcome === null);
      if (activeDraftId) {
        const matched = rows.find((r) => r.id === activeDraftId);
        if (matched && matched.outcome !== null) {
          // 仅当同原任务的 split 草案被重算/微调置为 ignored 时自动接管新版幽灵块；
          // 已采纳或已拒绝（含远程渠道结算）一律清除幽灵，绝不误挂其他任务的未决草案
          const matchedSourceId =
            matched.kind === "split" && typeof matched.payload?.source_task_id === "string"
              ? matched.payload.source_task_id
              : null;
          const replacement =
            matched.outcome === "ignored" && matchedSourceId
              ? rows.find(
                  (r) =>
                    r.kind === "split" &&
                    r.outcome === null &&
                    r.payload?.source_task_id === matchedSourceId,
                )
              : undefined;
          if (replacement) mountSplitGhost(replacement);
          else onDiscardDraft();
        }
      } else if (latestSplit) {
        // 若当前无活跃幽灵但存在待处理 split 草案（例如切换视图后回看或工作流推送），自动挂载画布幽灵与待替换对照
        mountSplitGhost(latestSplit);
      }
      return rows;
    }).catch(() => null);
  };
  const refreshAll = async (): Promise<AiProposal[] | null> => {
    const [, latestProposals] = await Promise.all([
      fetchAiMessages().then((rows) => setMessages(toPanelMessages(rows))).catch(() => {}),
      refreshProposals(),
    ]);
    return latestProposals;
  };

  // 挂载拉取会话历史 / 建议列表 / 模型激活态；卸载中断在途流
  useEffect(() => {
    refreshAll();
    refreshModelReady();
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 工作流广播（晨/夜/采集）完成 → App 递增 refreshKey → 重拉真值（新建议卡/自动收录纠偏）；
  // 模型配置变更（设置页保存/激活/删除）也走同一把钥匙 → 顺带重查激活态，零激活
  // 引导卡随配置即时消失/出现（2026-10-22：曾只在挂载时查一次，配完模型提示
  // 仍滞留到下一轮问答才消失）
  useEffect(() => {
    if (refreshKey) {
      void refreshAll();
      refreshModelReady();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  // 智能吸底滚动（复用共享 Hook，上翻阅览历史时浮现 ↓ 新消息 胶囊）
  const scrollDep = `${messages.length}:${messages[messages.length - 1]?.content.length ?? 0}:${sending ? 1 : 0}`;
  const { hasNewBelow, scrollToBottom } = useStickToBottom(feedRef, scrollDep);
  // 非当日简报与已结算卡默认折叠态展开表（点击单行摘要胶囊切换展开）
  const [expandedCards, setExpandedCards] = useState<Set<string>>(() => new Set());
  const toggleCardExpand = (id: string) =>
    setExpandedCards((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // —— 本地指令（2026-10-21）：联想面板保证输入正确，sendText 只认全等执行 ——
  // 指令按正常用户输入回显（user 气泡右侧）——操作在消息流有迹可查；
  // /clear：后端清消息与滚动摘要游标，面板重建为指令气泡 + 确认气泡两条
  // （建议卡是待办建议保留）；
  // /compact：后端强制把未摘要消息并入滚动摘要（消息与近期原文不动，仅追加
  // 一条确认气泡——与 /clear 不同不重建消息流）；
  // /stop：中止在途流（abort → catch AbortError 静默；置 stopFlag 让 finally
  // 跳过消息重拉——重拉整组替换会抹掉本地停止反馈。user 消息已在后端、
  // assistant 未落即丢弃，这轮作废）
  const stopStream = () => {
    if (!sending || !abortRef.current) {
      setMessages((prev) => [
        ...prev,
        {
          key: `local-${++keySeqRef.current}`,
          role: "assistant",
          content: "当前未在生成",
          proposalId: null,
        },
      ]);
      return;
    }
    const active = activeStreamRef.current;
    const partial = active ? active.flush() : "";
    stopFlagRef.current = true;
    abortRef.current.abort();
    if (active) {
      if (partial) {
        setMessages((prev) =>
          prev.map((m) =>
            m.key === active.key
              ? { ...m, content: partial, streaming: undefined, stopped: true }
              : m,
          ),
        );
      } else {
        setMessages((prev) => prev.filter((m) => m.key !== active.key));
      }
      activeStreamRef.current = null;
    }
  };

  const runCommand = (name: string) => {
    setInput("");
    if (name === "/stop") {
      stopStream();
      return;
    }
    setMessages((prev) => [
      ...prev,
      { key: `local-${++keySeqRef.current}`, role: "user", content: name, proposalId: null },
    ]);
    if (name === "/clear") {
      void clearAiSession()
        .then(() => {
          setMessages([
            { key: `local-${++keySeqRef.current}`, role: "assistant", content: "已清空会话历史", proposalId: null },
          ]);
          refreshProposals();
        })
        .catch(() => {
          setMessages((prev) => [
            ...prev,
            {
              key: `local-${++keySeqRef.current}`,
              role: "assistant",
              content: "清空失败",
              proposalId: null,
              error: true,
            },
          ]);
        });
    } else if (name === "/compact") {
      void compactAiSession()
        .then((r) => {
          const content =
            r.compacted > 0
              ? `已把 ${r.compacted} 条较早对话并入滚动摘要`
              : r.reason === "no_model"
                ? "未激活模型，请到 设置 → 模型接入 配置"
                : r.reason === "disabled"
                  ? "AI 已关闭"
                  : r.reason === "partial" || r.reason === "error"
                    ? "压缩未完成，请重试"
                    : "暂无可压缩对话";
          setMessages((prev) => [
            ...prev,
            { key: `local-${++keySeqRef.current}`, role: "assistant", content, proposalId: null },
          ]);
        })
        .catch(() => {
          setMessages((prev) => [
            ...prev,
            {
              key: `local-${++keySeqRef.current}`,
              role: "assistant",
              content: "压缩失败",
              proposalId: null,
              error: true,
            },
          ]);
        });
    }
  };

  // 发送任意文本：起步胶囊点击与输入框发送共用管线
  const sendText = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    if (text === "/stop") {
      stopStream();
      return;
    }
    if (sending) return;
    const cmd = COMMANDS.find((c) => c.name === text);
    if (cmd) {
      runCommand(cmd.name);
      return;
    }
    setInput("");
    stopFlagRef.current = false;
    setSending(true);
    showStreamNotice("");
    setStatusText("");
    setMessages((prev) => [
      ...prev,
      { key: `local-${++keySeqRef.current}`, role: "user", content: text, proposalId: null },
    ]);
    const controller = new AbortController();
    abortRef.current = controller;
    const push = (m: Omit<PanelMessage, "key">) =>
      setMessages((prev) => [...prev, { ...m, key: `local-${++keySeqRef.current}` }]);
    const streamKey = `local-${++keySeqRef.current}`;
    let streamText = "";
    let streaming = false;
    let rafId: number | null = null;
    const cancelFlush = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
    const dropStreamBubble = () => {
      cancelFlush();
      if (streaming && !stopFlagRef.current) {
        streaming = false;
        setMessages((prev) => prev.filter((m) => m.key !== streamKey));
      }
    };
    activeStreamRef.current = {
      key: streamKey,
      flush: () => {
        cancelFlush();
        streaming = false;
        return streamText;
      },
    };
    streamChat(
      text,
      (ev) => {
        if (ev.type === "status") {
          setStatusText(ev.text);
        } else if (ev.type === "delta") {
          streamText += ev.text;
          if (!streaming) {
            streaming = true;
            setMessages((prev) => [
              ...prev,
              { key: streamKey, role: "assistant", content: "", proposalId: null, streaming: true },
            ]);
          }
          if (rafId === null) {
            rafId = requestAnimationFrame(() => {
              rafId = null;
              setMessages((prev) =>
                prev.map((m) => (m.key === streamKey ? { ...m, content: streamText } : m)),
              );
            });
          }
        } else if (ev.type === "reply") {
          cancelFlush();
          if (streaming) {
            // 权威整段原地转正：content 以 reply 为准（strip 等权威口径），撤流式标记
            streaming = false;
            setMessages((prev) =>
              prev.map((m) =>
                m.key === streamKey ? { ...m, content: ev.content, streaming: undefined } : m,
              ),
            );
          } else {
            push({ role: "assistant", content: ev.content, proposalId: null });
          }
        } else if (ev.type === "draft") {
          onDraft(ev.draft_plan, ev.proposal_id);
          setProposals((prev) => [
            {
              id: ev.proposal_id,
              item_ids: ev.item_ids,
              settled_count: 0,
              kind: "schedule",
              payload: { draft_plan: ev.draft_plan },
              outcome: null,
              created_at: "",
              resolved_at: null,
            },
            ...prev,
          ]);
        } else if (ev.type === "proposal") {
          const nextProp: AiProposal = {
            id: ev.proposal_id,
            item_ids: ev.item_ids,
            settled_count: 0,
            kind: ev.kind as AiProposal["kind"],
            payload: ev.payload,
            outcome: null,
            created_at: "",
            resolved_at: null,
          };
          if (nextProp.kind === "split") {
            mountSplitGhost(nextProp);
          }
          const srcTaskId =
            nextProp.kind === "split" && typeof ev.payload?.source_task_id === "string"
              ? ev.payload.source_task_id
              : null;
          setProposals((prev) => [
            nextProp,
            ...prev.map((row) =>
              srcTaskId &&
              row.kind === "split" &&
              row.outcome === null &&
              row.payload?.source_task_id === srcTaskId
                ? { ...row, outcome: "ignored" as const }
                : row,
            ),
          ]);
        } else if (ev.type === "applied") {
          // 快录直落 / 对话快捷确认（含 split 原子替换）：任务已由后端写库，直通 App 刷画布、清旧幽灵并同步小部件
          onApplied(ev.tasks, ev.proposal_id, ev.replaced_task_id);
        } else if (ev.type === "ingest_done") {
          // 采集轮收尾：卡在数据源页（面板零卡片），上抛 App 刷数据源徽标/面板
          onIngestDone?.();
        } else if (ev.type === "bulk") {
          // 批量排期草案：上抛 App 开弹窗（面板零卡片零幽灵方块）
          onBulk?.(ev.draft_plan, ev.proposal_id, ev.item_ids);
        } else if (ev.type === "error") {
          dropStreamBubble();
          push({ role: "assistant", content: ev.message, proposalId: null, error: true });
          if (ev.code === "no_model") setModelReady(false);
        }
      },
      controller.signal,
    )
      .catch((e) => {
        // fetch 网络层失败（后端未起等）——显示为警示气泡；卸载中断不算错
        if (e instanceof DOMException && e.name === "AbortError") return;
        dropStreamBubble();
        showStreamNotice("连接中断，请核对后重试");
      })
      .finally(() => {
        activeStreamRef.current = null;
        dropStreamBubble();
        setSending(false);
        setStatusText("");
        abortRef.current = null;
        if (stopFlagRef.current) {
          refreshProposals();
        } else {
          refreshAll();
        }
        refreshModelReady();
      });
  };

  const retryLastUser = (idx: number) => {
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        sendText(messages[i].content);
        return;
      }
    }
  };

  const commitDecision = async (p: AiProposal, items: ProposalDecision[], emptyOutcome?: "accepted" | "rejected", reason?: string) => {
    try {
      const updated = items.length ? (await onDecide(p.id, items)).proposal
        : await resolveProposal(p.id, emptyOutcome ?? "accepted", reason);
      ++proposalRead.current; // 更旧的列表请求不能覆盖已确认的结果。
      setProposals(prev => prev.map(row => row.id === p.id ? updated : row));
      if (draft?.proposalId === p.id && updated.outcome) onDiscardDraft();
      showStreamNotice("");
      return true;
    } catch (e) {
      const err = e as { status?: number; detail?: string };
      if (err.status === 409) {
        showStreamNotice("正在同步最新状态…");
        const latest = await refreshAll();
        if (latest === null) {
          showStreamNotice("刷新失败，请稍后重试");
        } else {
          const fresh = latest.find((row) => row.id === p.id);
          if (!fresh || fresh.outcome !== null) {
            showStreamNotice("建议已更新为最新状态", 3500);
          } else {
            const cleanDetail = err.detail?.replace(/，请刷新$/, "").trim();
            showStreamNotice(cleanDetail || "操作未生效，请核对建议内容");
          }
        }
      } else {
        showStreamNotice(err.detail?.trim() || "操作超时或连接中断，请核对结果");
        void refreshAll();
      }
      return false;
    }
  };

  const recomputeSplit = async (taskId: string, mode: SplitMode) => {
    if (!onRecomputeSplit) return;
    showStreamNotice("");
    try {
      await onRecomputeSplit(taskId, mode);
    } catch (e) {
      const detail = (e as { detail?: string }).detail;
      showStreamNotice(detail ? `重新拆解失败：${detail}` : "重新拆解失败，请刷新后重试。");
      refreshAll();
    }
  };

  // 纪要邀请传入邀约 ID，服务端原子完成子卡创建与邀请结算。
  const submitInviteMinutes = async (p: AiProposal, text: string): Promise<string | null> => {
    try {
      const tid = typeof p.payload.meeting_task_id === "string"
        ? p.payload.meeting_task_id : null;
      await submitMinutes(tid, text, p.id);
      refreshAll();
      return null;
    } catch (e) {
      return (e as { detail?: string }).detail || "提炼失败，请重试";
    }
  };

  return (
    <section className="copilot" aria-label="日程助手" style={style}>
      <header className="copilot-header">
        <div className="copilot-title">
          <Sparkles size={16} strokeWidth={2} className="copilot-title-icon" />
          <span className="copilot-title-text">日程助手</span>
        </div>
        <div className="copilot-header-actions">
          <div
            className="copilot-hints"
            onMouseEnter={openHints}
            onMouseLeave={scheduleCloseHints}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing && hintsOpen) {
                e.preventDefault();
                setHintsOpen(false);
              }
            }}
          >
            <button
              type="button"
              className="copilot-collapse"
              aria-label="常用语句"
              aria-expanded={hintsOpen}
              title="常用语句"
              onClick={() => setHintsOpen((v) => !v)}
            >
              <HelpCircle size={18} strokeWidth={2} />
            </button>
            {hintsOpen && (
              <div className="copilot-hints-pop">
                {HINT_GROUPS.map((group) => (
                  <div key={group.title} className="copilot-hints-group">
                    <span className="copilot-hints-title">{group.title}</span>
                    {group.items.map((phrase) => (
                      <button
                        key={phrase}
                        type="button"
                        className="copilot-hints-item"
                        onClick={() => {
                          setHintsOpen(false);
                          window.clearTimeout(hintsTimerRef.current);
                          setInput(phrase);
                          requestAnimationFrame(() => inputRef.current?.focus());
                        }}
                      >
                        {phrase}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="copilot-collapse"
            onClick={onCollapse}
            aria-label="折叠日程助手面板"
            title="折叠面板"
          >
            <PanelRightClose size={18} strokeWidth={2} />
          </button>
        </div>
      </header>

      <div className="copilot-feed" ref={feedRef} role="log" aria-live="polite">
        {/* AI 总闸关闭引导卡：对话与定时增强全停，一键直达设置-智能体（复刻零激活
            引导卡；点击灰化入口按钮展开面板即见此卡——"点击提示开启"的落地） */}
        {!aiEnabled && !guideDismissed && (
          <div className="copilot-guide">
            <div className="copilot-guide-text">
              <span className="copilot-guide-title">AI 已关闭</span>
              <span className="copilot-guide-sub">对话与定时任务已停用</span>
            </div>
            <div className="copilot-guide-actions">
              <button type="button" className="copilot-prop-btn primary" onClick={() => onOpenSettings("agent")}>
                去开启
              </button>
              <button type="button" className="copilot-prop-btn ghost" onClick={() => setGuideDismissed(true)}>
                暂不
              </button>
            </div>
          </div>
        )}

        {/* 零激活引导卡：配置模型后解锁对话（总闸关闭时不重复显示，先开总闸） */}
        {modelReady === false && aiEnabled && !guideDismissed && (
          <div className="copilot-guide">
            <div className="copilot-guide-text">
              <span className="copilot-guide-title">未配置模型</span>
              <span className="copilot-guide-sub">激活模型后可用</span>
            </div>
            <div className="copilot-guide-actions">
              <button type="button" className="copilot-prop-btn primary" onClick={() => onOpenSettings("model")}>
                去配置
              </button>
              <button type="button" className="copilot-prop-btn ghost" onClick={() => setGuideDismissed(true)}>
                暂不
              </button>
            </div>
          </div>
        )}

        {(() => {
          const nowDate = new Date();
          const pad2 = (n: number) => String(n).padStart(2, "0");
          const todayKey = `${nowDate.getFullYear()}-${pad2(nowDate.getMonth() + 1)}-${pad2(nowDate.getDate())}`;
          const yest = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
          const yesterdayKey = `${yest.getFullYear()}-${pad2(yest.getMonth() + 1)}-${pad2(yest.getDate())}`;
          const dayKeys = messages.map((msg) => msgDayKey(msg.createdAt));
          return messages.map((m, idx) => {
            const linked = m.proposalId ? proposals.find((p) => p.id === m.proposalId) : undefined;
            const dKey = dayKeys[idx];
            let prevDay = "";
            for (let j = idx - 1; j >= 0; j--) {
              if (dayKeys[j]) {
                prevDay = dayKeys[j];
                break;
              }
            }
            const showDivider = Boolean(dKey && dKey !== prevDay);
            const isPastDay = Boolean(dKey && dKey !== todayKey);
            const isFoldable =
              m.role === "assistant" &&
              !m.streaming &&
              !m.error &&
              linked !== undefined &&
              ((isPastDay && REPORT_KINDS.has(linked.kind)) ||
                (isPastDay && linked.outcome !== null));
            const isFolded = isFoldable && !expandedCards.has(m.key);
            const summaryHead =
              (linked && typeof linked.payload?.headline === "string" && linked.payload.headline) ||
              m.content.split("\n")[0].replace(/^#+\s*/, "").slice(0, 36) ||
              "历史消息";
            return (
              <div key={m.key} className="copilot-msg-group">
                {showDivider && (
                  <div className="copilot-day-divider" role="separator">
                    <span>{formatDayDivider(dKey, todayKey, yesterdayKey)}</span>
                  </div>
                )}
                {isFolded ? (
                  <button
                    type="button"
                    className="copilot-fold-pill"
                    aria-expanded={false}
                    onClick={() => toggleCardExpand(m.key)}
                  >
                    <span className="copilot-fold-date">{dKey.slice(5)}</span>
                    <span className="copilot-fold-title">{summaryHead}</span>
                    <span className="copilot-fold-tag">
                      {linked?.outcome ? "已处理 · 展开" : "已读 · 展开"}
                    </span>
                  </button>
                ) : (
                  <div className={`copilot-msg ${m.role}${m.error ? " error" : ""}`}>
                    {m.source && (
                      <span className="copilot-source">{SOURCE_LABELS[m.source] ?? m.source}</span>
                    )}
                    <div className={`copilot-bubble${m.streaming ? " streaming" : ""}`}>
                      {m.role === "assistant" && !m.error && !m.streaming ? (
                        <ChatMarkdown content={m.content} className="copilot-md" />
                      ) : (
                        m.content
                      )}
                      {m.stopped && <span className="chat-stopped-tag">（已停止）</span>}
                      {m.role === "assistant" && !m.error && !m.streaming && m.content && (
                        <button
                          type="button"
                          className={`chat-copy-fab${copiedKey === m.key ? " copied" : ""}`}
                          onClick={() => copyMessage(m.key, m.content)}
                          aria-label={copiedKey === m.key ? "已复制" : "复制回复"}
                          title={copiedKey === m.key ? "已复制" : "复制"}
                        >
                          {copiedKey === m.key ? (
                            <Check size={12} strokeWidth={2.2} />
                          ) : (
                            <Copy size={12} strokeWidth={2} />
                          )}
                        </button>
                      )}
                    </div>
                    {m.role === "assistant" && m.error && !m.streaming && !sending && (
                      <div className="chat-msg-actions">
                        <button
                          type="button"
                          className="chat-msg-action-btn retry"
                          onClick={() => retryLastUser(idx)}
                        >
                          <RotateCcw size={12} strokeWidth={2} />
                          重试
                        </button>
                      </div>
                    )}
                    {isFoldable && (
                      <button
                        type="button"
                        className="copilot-fold-toggle"
                        aria-expanded={true}
                        onClick={() => toggleCardExpand(m.key)}
                      >
                        收起历史卡片
                      </button>
                    )}
                    {m.role === "assistant" && linked && (
                      <ErrorBoundary compact label="建议卡片" key={`eb:${linked.id}`}>
                        <ProposalCard
                          proposal={linked}
                          key={`${linked.id}:${linked.item_ids.join(",")}`}
                          onDecision={(items, outcome, reason) => commitDecision(linked, items, outcome, reason)}
                          onPreviewDay={(items, day) => { onDraft(items, linked.id); dispatchCanvasJump(`${day}T12:00:00`); }}
                          onPreviewSplitItem={(item) => {
                            mountSplitGhost(linked);
                            if (item.start) {
                              dispatchCanvasJump(item.start, { ghostTitle: item.title });
                            }
                          }}
                          onRecomputeSplit={onRecomputeSplit ? recomputeSplit : undefined}
                          onConfigureModel={() => onOpenSettings(aiEnabled ? "model" : "agent")}
                          onInviteSubmit={(text) => submitInviteMinutes(linked, text)}
                        />
                      </ErrorBoundary>
                    )}
                  </div>
                )}
              </div>
            );
          });
        })()}

        {/* 流式气泡已在打字时不再叠加「思考中」（流式气泡恒为末位消息）；
            status 帧到达后替换为当前阶段文案（非流式分支过程反馈，提速批 2） */}
        {streamNotice && (
          <div role="alert" className="copilot-stream-notice">
            <span>{streamNotice}</span>
            <button
              type="button"
              className="copilot-stream-notice-close"
              aria-label="关闭提示"
              onClick={() => showStreamNotice("")}
            >
              <X size={13} strokeWidth={2} />
            </button>
          </div>
        )}
        {sending && !messages[messages.length - 1]?.streaming && (
          <div role="status" className="copilot-typing">{statusText || "思考中…"}</div>
        )}
        {messages.length === 0 && modelReady !== false && aiEnabled && (
          <div className="copilot-empty">
            <div>说个安排，或点下面试试</div>
            <div className="copilot-quick-prompts">
              {COPILOT_QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="copilot-quick-prompt"
                  onClick={() => sendText(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {hasNewBelow && (
        <button
          type="button"
          className="copilot-new-msg-btn"
          onClick={scrollToBottom}
        >
          <ArrowDown size={12} strokeWidth={2} aria-hidden="true" />
          新消息
        </button>
      )}

      <footer className="copilot-footer">
        <ChatComposer
          prefix="copilot"
          input={input}
          onInputChange={setInput}
          onSend={sendText}
          onStop={stopStream}
          onRunCommand={runCommand}
          commands={COMMANDS}
          placeholder={
            aiEnabled ? "说个安排…" : "AI 已关闭"
          }
          inputAriaLabel="日程助手输入框"
          disabled={!aiEnabled}
          streaming={sending}
          clearConfirmDesc="清空对话？"
          inputRef={inputRef}
        />
      </footer>
    </section>
  );
}

// （ui-convergence 票 03）memo：外壳 props 已引用稳定化——面板不接任务数据，
// 任务提交/双窗同步等不再陪跑；draft/refreshKey/aiEnabled 变化照常重渲染
export default memo(CopilotPanel);
