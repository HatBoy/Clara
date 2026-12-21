// 统计数据对话面板（右栏）：走 POST /api/stats/ask 独立轻通道（stats_summary
// + 复盘上下文注入 system，不进 ChatTurn、不走意图路由——与日程助手上下文
// 完全隔离）。days 由页面传入跟随 7/30/90 范围；组件常驻渲染（App 层
// display:none 切换），折叠不丢对话。历史持久化于 stats_messages 表
// （挂载拉取、每轮成功落库、/clear 经内联二次确认后物理删并随 WebDAV 同步）。
// 复盘引导会话（mode=review）保持「对话上的原位透镜」：通过文字短语「开始复盘」
// 或 /review 命令触发，不新增 header 按钮或额外页面。
// 与日程助手共享 ChatComposer（自增高多行/斜杠命令/停流/清空确认）与
// ChatMarkdown（memo/外链拦截/表格横向滚动）及 chat-common.css 公共规格。
import { memo, useEffect, useRef, useState } from "react";
import { Check, Copy, MessageCircle, PanelRightClose, RotateCcw, X } from "lucide-react";
import {
  appendStatsMessage,
  askStats,
  clearStatsMessages,
  fetchStatsMessages,
  saveStatsFact,
  type StatsAskTurn,
  type StatsFactCandidate,
} from "../lib/api";
import {
  annotateDayDividers,
  createChatStreamBuffer,
  findRetryUserContent,
  type ChatStreamBuffer,
} from "../lib/chatStreamController";
import { useStickToBottom } from "../lib/useStickToBottom";
import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
import { ChatMarkdown } from "./chat/ChatMarkdown";
import "../styles/chat-common.css";
import "./StatsChatPanel.css";

type Message = {
  role: "user" | "assistant";
  content: string;
  error?: boolean;
  stopped?: boolean;
  createdAt?: string;
};

const WELCOME = "直接问，或输入 / 查看命令。";

const QUICK_PROMPTS = [
  { label: "完成情况怎么样", text: "近期完成情况怎么样？", review: false },
  { label: "时间都花在哪了", text: "近期时间主要花在哪些项目上了？", review: false },
  { label: "哪些习惯值得调整", text: "哪些习惯最值得调整？", review: false },
  { label: "开始复盘", text: "开始复盘", review: true },
];

/** 复盘短语白名单（trim 后全等精确匹配，非子串/正则——含「复盘」的普通提问零误触） */
const REVIEW_OPENING = "开始复盘";
const REVIEW_ENTER = new Set([REVIEW_OPENING, "复盘模式"]);
const REVIEW_EXIT = new Set(["退出复盘", "结束复盘"]);

/** 斜杠命令：/clear 置于末尾防 `/` + Enter 误触清库 */
const COMMANDS: SlashCommand[] = [
  { name: "/review", desc: "切换复盘" },
  { name: "/stop", desc: "停止" },
  { name: "/compact", desc: "无需压缩（只带近 6 条）" },
  { name: "/clear", desc: "清空对话" },
];

function StatsChatPanel({
  onCollapse,
  days,
  aiEnabled = true,
  modelReady = true,
  onModelNotReady,
  onOpenSettings,
  style,
}: {
  onCollapse: () => void;
  /** 跟随统计页范围（问答上下文随之切换） */
  days: 7 | 30 | 90;
  /** AI 总闸状态（关闭时展示引导卡并禁用输入） */
  aiEnabled?: boolean;
  /** 模型就绪态（由 App 顶层单源拉取并下传） */
  modelReady?: boolean;
  /** 问答返回 no_model 错误帧时回告顶层 */
  onModelNotReady?: () => void;
  /** 跳转设置页（模型接入 / 智能体） */
  onOpenSettings?: (menu: "model" | "agent") => void;
  style?: React.CSSProperties;
}) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: WELCOME,
    },
  ]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [pendingFacts, setPendingFacts] = useState<StatsFactCandidate[] | null>(null);
  const [factSaving, setFactSaving] = useState(false);
  const [factError, setFactError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const copiedTimerRef = useRef<number | undefined>(undefined);
  const feedRef = useRef<HTMLDivElement>(null);
  const streamBufRef = useRef<ChatStreamBuffer | null>(null);

  // 智能吸底滚动（smooth=false 避免高频流式反复平滑动画误判离底）
  const scrollDep = `${messages.length}:${messages[messages.length - 1]?.content.length ?? 0}:${pendingFacts?.length ?? 0}`;
  const { stickRef: stickBottomRef, hasNewBelow, scrollToBottom } = useStickToBottom(
    feedRef,
    scrollDep,
    false,
  );

  // 挂载拉取持久化历史；卸载中止在途流与计时器
  useEffect(() => {
    let cancelled = false;
    fetchStatsMessages()
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        setMessages(
          rows.map((r) => ({
            role: r.role,
            content: r.content,
            createdAt: r.created_at,
          })),
        );
      })
      .catch(() => {
        /* 后端未就绪由底座重试兜底；其他失败静默 */
      });
    return () => {
      cancelled = true;
      streamBufRef.current?.stop();
      window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const copyMessage = (idx: number, content: string) => {
    void navigator.clipboard
      ?.writeText(content)
      .then(() => {
        setCopiedIdx(idx);
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = window.setTimeout(() => setCopiedIdx(null), 1500);
      })
      .catch(() => {});
  };

  const patchLast = (patch: Partial<Message>) => {
    setMessages((prev) => {
      if (prev.length === 0) return prev;
      const next = [...prev];
      next[next.length - 1] = { ...next[next.length - 1], ...patch };
      return next;
    });
  };

  const enterReview = (question: string) => {
    setReviewMode(true);
    void send(question, "review");
  };

  const exitReview = () => setReviewMode(false);

  const stopStream = () => {
    const buf = streamBufRef.current;
    if (!isStreaming || !buf || buf.isStopped()) return;
    streamBufRef.current = null;
    const partial = buf.stop();
    if (partial) {
      patchLast({ content: partial, stopped: true });
    } else {
      setMessages((prev) => prev.slice(0, -1));
    }
  };

  const runCommand = (name: string) => {
    setInput("");
    if (name === "/clear") {
      streamBufRef.current?.stop();
      setReviewMode(false);
      setPendingFacts(null);
      setFactError(null);
      setMessages([{ role: "assistant", content: WELCOME }]);
      clearStatsMessages().catch(() => {
        /* 底座重试兜底 */
      });
    } else if (name === "/stop") {
      stopStream();
    } else if (name === "/compact") {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "每轮只带近 6 条，不用压缩。",
          createdAt: new Date().toISOString(),
        },
      ]);
    } else if (name === "/review") {
      if (reviewMode) {
        exitReview();
      } else {
        enterReview(REVIEW_OPENING);
      }
    }
  };

  /** 发送核心：错误消息置 error: true 且绝不落库、不进 history */
  const send = async (question: string, mode: "ask" | "review") => {
    setIsStreaming(true);
    stickBottomRef.current = true;
    const nowIso = new Date().toISOString();
    const history: StatsAskTurn[] = messages
      .filter((m) => m.content && m.content !== WELCOME && !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [
      ...prev,
      { role: "user", content: question, createdAt: nowIso },
      { role: "assistant", content: "", createdAt: nowIso },
    ]);

    const buf = createChatStreamBuffer((text) => patchLast({ content: text }));
    streamBufRef.current = buf;
    let hadError = false;
    try {
      await askStats(
        days,
        question,
        history,
        (ev) => {
          if (buf.isStopped()) return;
          if (ev.type === "delta" && ev.text) {
            buf.append(ev.text);
          } else if (ev.type === "reply" && ev.content) {
            buf.replace(ev.content);
            patchLast({ content: ev.content, error: false });
          } else if (ev.type === "facts" && ev.candidates?.length) {
            setFactError(null);
            setPendingFacts(ev.candidates);
          } else if (ev.type === "error") {
            buf.replace(ev.message);
            hadError = true;
            patchLast({ content: ev.message, error: true });
            if (ev.code === "no_model") onModelNotReady?.();
          }
        },
        buf.signal,
        mode,
      );
      const finalAcc = buf.getText();
      if (!finalAcc) {
        hadError = true;
        patchLast({ content: "未收到回复，请重试", error: true });
      }
      // 仅正常完成的回复才刷出末尾 pending 增量并落库（错误帧与中止半截均不写入持久表）
      if (finalAcc && !hadError && !buf.isStopped()) {
        patchLast({ content: finalAcc });
        try {
          await appendStatsMessage("user", question);
          await appendStatsMessage("assistant", finalAcc);
        } catch {
          /* 持久化失败不拦对话 */
        }
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        buf.cancel();
      } else {
        buf.cancel();
        const acc = buf.getText();
        if (!acc) {
          patchLast({ content: "生成失败，请重试", error: true });
        } else {
          patchLast({ content: acc, error: true });
        }
      }
    } finally {
      buf.cancel();
      setIsStreaming(false);
      streamBufRef.current = null;
    }
  };

  const handleSend = (raw: string) => {
    const question = raw.trim();
    if (!question) return;
    if (question === "/stop") {
      stopStream();
      return;
    }
    if (isStreaming) return;
    if (question.startsWith("/")) {
      const hit = COMMANDS.find((c) => c.name === question);
      if (hit) {
        runCommand(hit.name);
        return;
      }
    }
    if (!reviewMode && REVIEW_ENTER.has(question)) {
      setInput("");
      enterReview(question);
      return;
    }
    if (reviewMode && REVIEW_EXIT.has(question)) {
      setInput("");
      exitReview();
      return;
    }
    setInput("");
    void send(question, reviewMode ? "review" : "ask");
  };

  const retryFromError = (idx: number) => {
    const prevUser = findRetryUserContent(messages, idx);
    if (prevUser !== null) void send(prevUser, reviewMode ? "review" : "ask");
  };

  const removePendingFact = (idx: number) => {
    setPendingFacts((prev) => {
      if (!prev) return null;
      const next = prev.filter((_, i) => i !== idx);
      return next.length > 0 ? next : null;
    });
  };

  /** 沉淀确认：全失败保留确认条可重试；部分失败仅留失败项供重试 */
  const saveFacts = async () => {
    if (!pendingFacts || factSaving) return;
    setFactSaving(true);
    setFactError(null);
    const failed: StatsFactCandidate[] = [];
    let ok = 0;
    for (const f of pendingFacts) {
      try {
        await saveStatsFact(f.topic, f.fact);
        ok++;
      } catch {
        failed.push(f);
      }
    }
    setFactSaving(false);
    if (failed.length === 0) {
      setPendingFacts(null);
      exitReview();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `已存 ${ok} 条`,
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }
    setPendingFacts(failed);
    setFactError(
      ok > 0
        ? `已存 ${ok} 条，${failed.length} 条失败，可重试`
        : "保存失败，请重试",
    );
  };

  const streaming =
    isStreaming && messages[messages.length - 1]?.role === "assistant";
  const showQuickPrompts =
    messages.length === 1 && messages[0]?.role === "assistant" && !isStreaming;

  const dayDividers = annotateDayDividers(messages);

  return (
    <section className="stats-chat-panel" aria-label="统计问答" style={style}>
      <header className="stats-chat-header">
        <div className="stats-chat-title">
          <MessageCircle
            size={16}
            strokeWidth={2}
            className="stats-chat-title-icon"
          />
          <span className="stats-chat-title-text">统计问答</span>
          <span className="stats-chat-range">近 {days} 天</span>
        </div>
        <div className="stats-chat-header-actions">
          <button
            type="button"
            className="stats-chat-close-btn"
            onClick={onCollapse}
            aria-label="折叠统计问答面板"
            title="折叠"
          >
            <PanelRightClose size={18} strokeWidth={2} />
          </button>
        </div>
      </header>

      <div className="stats-chat-feed" ref={feedRef} role="log" aria-live="polite">
        {/* AI 总闸关闭 / 零激活模型引导卡（复用 copilot-guide 视觉语言） */}
        {!aiEnabled && !guideDismissed && (
          <div className="copilot-guide">
            <div className="copilot-guide-text">
              <span className="copilot-guide-title">AI 已关闭</span>
              <span className="copilot-guide-sub">开启后可提问</span>
            </div>
            <div className="copilot-guide-actions">
              {onOpenSettings && (
                <button
                  type="button"
                  className="copilot-prop-btn primary"
                  onClick={() => onOpenSettings("agent")}
                >
                  去开启
                </button>
              )}
              <button
                type="button"
                className="copilot-prop-btn ghost"
                onClick={() => setGuideDismissed(true)}
              >
                暂不
              </button>
            </div>
          </div>
        )}
        {modelReady === false && aiEnabled && !guideDismissed && (
          <div className="copilot-guide">
            <div className="copilot-guide-text">
              <span className="copilot-guide-title">未配置模型</span>
              <span className="copilot-guide-sub">激活模型后可用</span>
            </div>
            <div className="copilot-guide-actions">
              {onOpenSettings && (
                <button
                  type="button"
                  className="copilot-prop-btn primary"
                  onClick={() => onOpenSettings("model")}
                >
                  去配置
                </button>
              )}
              <button
                type="button"
                className="copilot-prop-btn ghost"
                onClick={() => setGuideDismissed(true)}
              >
                暂不
              </button>
            </div>
          </div>
        )}

        {messages.map((msg, i) => {
          const isLastStreaming = i === messages.length - 1 && streaming;
          const divider = dayDividers[i];
          return (
            <div key={i} className="stats-msg-group">
              {divider.showDivider && (
                <div className="stats-day-divider" role="separator">
                  <span>{divider.label}</span>
                </div>
              )}
              <div className={`stats-msg ${msg.role}${msg.error ? " error" : ""}`}>
                <div
                  className={`stats-bubble${msg.role === "assistant" && isLastStreaming ? " streaming" : ""}`}
                >
                  {msg.role === "assistant" && !msg.error && msg.content && !isLastStreaming ? (
                    <ChatMarkdown content={msg.content} className="stats-md" />
                  ) : (
                    msg.content
                  )}
                  {msg.stopped && <span className="chat-stopped-tag">（已停止）</span>}
                  {msg.role === "assistant" && !msg.error && !isLastStreaming && msg.content && msg.content !== WELCOME && (
                    <button
                      type="button"
                      className={`chat-copy-fab${copiedIdx === i ? " copied" : ""}`}
                      onClick={() => copyMessage(i, msg.content)}
                      aria-label={copiedIdx === i ? "已复制" : "复制回复"}
                      title={copiedIdx === i ? "已复制" : "复制"}
                    >
                      {copiedIdx === i ? (
                        <Check size={12} strokeWidth={2.2} />
                      ) : (
                        <Copy size={12} strokeWidth={2} />
                      )}
                    </button>
                  )}
                </div>
                {msg.role === "assistant" && msg.error && !isLastStreaming && !isStreaming && (
                  <div className="chat-msg-actions">
                    <button
                      type="button"
                      className="chat-msg-action-btn retry"
                      onClick={() => retryFromError(i)}
                    >
                      <RotateCcw size={12} strokeWidth={2} />
                      重试
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isStreaming && messages[messages.length - 1]?.content === "" && (
          <div role="status" className="stats-typing">思考中…</div>
        )}

        {showQuickPrompts && (
          <div className="stats-quick-prompts" role="group" aria-label="快捷提问">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.label}
                type="button"
                className="stats-quick-prompt"
                disabled={!aiEnabled}
                onClick={() => {
                  stickBottomRef.current = true;
                  if (q.review && !reviewMode) {
                    enterReview(q.text);
                  } else {
                    void send(q.text, reviewMode ? "review" : "ask");
                  }
                }}
              >
                {q.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {hasNewBelow && (
        <button
          type="button"
          className="stats-new-msg-btn"
          onClick={scrollToBottom}
        >
          ↓ 新消息
        </button>
      )}

      {/* 复盘模式常驻状态条（轻量化避免与下方沉淀条双叠同底） */}
      {reviewMode && (
        <div className="stats-review-bar" role="status">
          <span className="stats-review-bar-label">
            <span className="stats-review-dot" aria-hidden="true" />
            复盘中
          </span>
          <button
            type="button"
            className="stats-review-bar-exit"
            onClick={exitReview}
          >
            退出
          </button>
        </div>
      )}

      {/* 复盘总结轮沉淀候选确认条（支持逐条剔除 + 失败保活重试 + 全局按钮族） */}
      {pendingFacts && pendingFacts.length > 0 && (
        <div className="stats-facts-bar">
          <span className="stats-facts-title">存为记忆</span>
          {pendingFacts.map((f, i) => (
            <div key={`${f.topic}-${i}`} className="stats-facts-item">
              <span className="stats-facts-item-text">
                <span className="stats-facts-topic">[{f.topic}]</span> {f.fact}
              </span>
              <button
                type="button"
                className="stats-facts-remove"
                aria-label="移除此条结论"
                title="移除此条"
                disabled={factSaving}
                onClick={() => removePendingFact(i)}
              >
                <X size={12} strokeWidth={2} />
              </button>
            </div>
          ))}
          {factError && (
            <p role="alert" className="stats-facts-error">{factError}</p>
          )}
          <div className="stats-facts-actions">
            <button
              type="button"
              className="copilot-prop-btn primary"
              onClick={saveFacts}
              disabled={factSaving}
            >
              {factSaving ? "保存中…" : "保存"}
            </button>
            <button
              type="button"
              className="copilot-prop-btn secondary"
              disabled={factSaving}
              onClick={() => {
                setPendingFacts(null);
                setFactError(null);
                exitReview();
              }}
            >
              忽略
            </button>
          </div>
        </div>
      )}

      <footer className="stats-chat-footer">
        <ChatComposer
          prefix="stats"
          input={input}
          onInputChange={setInput}
          onSend={handleSend}
          onStop={stopStream}
          onRunCommand={runCommand}
          commands={COMMANDS}
          placeholder={
            !aiEnabled
              ? "AI 已关闭"
              : reviewMode
                ? "继续复盘…"
                : `问近 ${days} 天数据…`
          }
          inputAriaLabel="统计问答输入框"
          disabled={!aiEnabled}
          streaming={isStreaming}
          clearConfirmDesc="清空对话？（同步清除其他设备）"
        />
      </footer>
    </section>
  );
}

export default memo(StatsChatPanel);
