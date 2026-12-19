// 统计数据对话面板（右栏）：走 POST /api/stats/ask 独立轻通道（stats_summary
// + 复盘上下文注入 system，不进 ChatTurn、不走意图路由——与日程助手上下文
// 完全隔离）。days 由页面传入跟随 7/30/90 范围；组件常驻渲染（App 层
// display:none 切换），折叠不丢对话。历史持久化于 stats_messages 表
// （2026-11-16 真机批七：此前纯内存态切页即清；现挂载拉取、每轮落库、
// /clear 物理删——随 WebDAV 同步多端一致，对端 /clear 经删除传播生效）。
// 复盘引导会话（mode=review）是「对话上的透镜」而非清屏仪式（2026-12
// stats-review-inplace 批）：输入「开始复盘」等短语进入——对话原样继承、短语
// 本身即消息；AI 引导「最满意 → 最大卡点 → 下期改进」逐项反思，总结轮沉淀
// 候选经 facts 帧到达，确认条一键落 Tier 2 记忆、确认后自动退出。
// UI 与日程助手（CopilotPanel）同规格统一：面板底/header/feed/气泡/一体胶囊
// 输入/发送钮/打字机光标均对齐；斜杠命令 /clear /stop /compact /review（联想弹层）。
import { memo, useEffect, useRef, useState } from "react";
import { ArrowUp, MessageCircle, PanelRightClose, Square } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  appendStatsMessage,
  askStats,
  clearStatsMessages,
  fetchStatsMessages,
  saveStatsFact,
  type StatsAskTurn,
  type StatsFactCandidate,
} from "../lib/api";
import { useStickToBottom } from "../lib/useStickToBottom";
import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
import "./StatsChatPanel.css";

type Message = {
  role: "user" | "assistant";
  content: string;
};

const WELCOME =
  "已加载当前范围的数据与历史报告。可以直接提问、点下方问题，或输入 `/` 查看命令。";

const QUICK_PROMPTS = [
  { label: "完成情况怎么样", text: "近期完成情况怎么样？", review: false },
  { label: "时间都花在哪了", text: "近期时间主要花在哪些项目上了？", review: false },
  { label: "哪些习惯值得调整", text: "哪些习惯最值得调整？", review: false },
  { label: "开始复盘", text: "开始复盘", review: true },
];

/** 复盘短语白名单（trim 后全等精确匹配，非子串/正则——含「复盘」的普通提问零误触）：
 *  进入集仅普通问答态生效（复盘中再发由 LLM 自然回应）、退出集仅复盘态生效（对称）；
 *  REVIEW_OPENING = /review 命令进入时等效发出的短语 */
const REVIEW_OPENING = "开始复盘";
const REVIEW_ENTER = new Set([REVIEW_OPENING, "复盘模式"]);
const REVIEW_EXIT = new Set(["退出复盘", "结束复盘"]);

/** 斜杠命令（与日程助手同款交互形态；历史仅携带尾部 6 条入上下文，/compact 诚实提示） */
const COMMANDS: { name: string; desc: string }[] = [
  { name: "/clear", desc: "清空当前对话（多端同步）" },
  { name: "/stop", desc: "停止生成" },
  { name: "/compact", desc: "压缩上下文（统计问答仅携带最近几条，无需压缩）" },
  { name: "/review", desc: "进入 / 退出复盘引导" },
];

function StatsChatPanel({
  onCollapse,
  days,
  style,
}: {
  onCollapse: () => void;
  /** 跟随统计页范围（问答上下文随之切换） */
  days: 7 | 30 | 90;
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
  // 复盘引导模式（mode=review）；pendingFacts = 总结轮 facts 帧的沉淀候选
  const [reviewMode, setReviewMode] = useState(false);
  const [pendingFacts, setPendingFacts] = useState<StatsFactCandidate[] | null>(
    null,
  );
  const [factSaving, setFactSaving] = useState(false);
  const [cmdIdx, setCmdIdx] = useState(0);
  const [cmdDismissed, setCmdDismissed] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 智能吸底滚动（与 CopilotPanel 复用共享 Hook，消除重复监听）
  const scrollDep = `${messages.length}:${messages[messages.length - 1]?.content.length ?? 0}:${pendingFacts?.length ?? 0}`;
  const { stickRef: stickBottomRef } = useStickToBottom(feedRef, scrollDep, true);

  // 挂载拉取持久化历史（2026-11-16 真机批七：此前纯内存态切页即清、无跨设备
  // 同步；现落 stats_messages 表随 WebDAV 同步——对端 /clear 经删除传播多端清空）。
  // 空表/失败回落欢迎语；失败静默（下次挂载再试）
  useEffect(() => {
    let cancelled = false;
    fetchStatsMessages()
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        setMessages(rows.map((r) => ({ role: r.role, content: r.content })));
      })
      .catch(() => {
        /* 后端未就绪由底座重试兜底；其他失败静默 */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateLast = (content: string) => {
    setMessages((prev) => {
      const next = [...prev];
      next[next.length - 1] = { ...next[next.length - 1], content };
      return next;
    });
  };

  const runCommand = (name: string) => {
    setInput("");
    if (name === "/clear") {
      abortRef.current?.abort();
      setReviewMode(false);
      setPendingFacts(null);
      setMessages([{ role: "assistant", content: WELCOME }]);
      // 持久化清空（物理删 → 同步删除传播多端清空）；失败本地仍清（下次再试删）
      clearStatsMessages().catch(() => {
        /* 底座重试兜底 */
      });
    } else if (name === "/stop") {
      abortRef.current?.abort(); // 流中止后部分回答保留
    } else if (name === "/compact") {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "统计对话已持久化并支持多端同步，每轮问答仅携带最近 6 条上下文，无需手动压缩。",
        },
      ]);
    } else if (name === "/review") {
      // 复盘引导 toggle：未复盘进入（同短语语义——AI 首轮引导回应即开场）、
      // 复盘中退出（静默切模式）
      if (reviewMode) {
        exitReview();
      } else {
        enterReview(REVIEW_OPENING);
      }
    }
  };

  /** 发送核心：question 已定形（handleSend 统一分派——普通消息与复盘短语同路）；
   *  复盘继承语义：进/出均不清空消息流，历史照常携带尾部若干轮。 */
  const send = async (question: string, mode: "ask" | "review") => {
    setIsStreaming(true);
    // 请求历史 = 已有消息尾部若干轮（排除欢迎语与本次占位）
    const history: StatsAskTurn[] = messages
      .filter((m) => m.content && m.content !== WELCOME)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [
      ...prev,
      { role: "user", content: question },
      { role: "assistant", content: "" },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    let acc = "";
    // 流式 rAF 节流（2026-12-08 票 05，照抄 CopilotPanel 成熟机制）：delta 只累积
    // 入 acc，setState 合并对齐动画帧——同一帧内到达的多路增量只落一笔提交，长回答
    // 输出期间页面其余部分不掉帧；reply/error 权威帧取消 pending 立即落定。
    let rafId: number | null = null;
    const cancelFlush = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
    try {
      await askStats(
        days,
        question,
        history,
        (ev) => {
          if (ev.type === "delta" && ev.text) {
            acc += ev.text;
            if (rafId === null) {
              rafId = requestAnimationFrame(() => {
                rafId = null;
                updateLast(acc);
              });
            }
          } else if (ev.type === "reply" && ev.content) {
            cancelFlush();
            acc = ev.content; // 权威整段覆盖 delta 累积（复盘尾部块已剥离）
            updateLast(acc);
          } else if (ev.type === "facts" && ev.candidates?.length) {
            setPendingFacts(ev.candidates); // 沉淀候选 → 确认条
          } else if (ev.type === "error") {
            cancelFlush();
            acc = ev.message;
            updateLast(acc);
          }
        },
        controller.signal,
        mode,
      );
      if (!acc) updateLast("未收到有效回复，请稍后重试。");
      // 持久化本轮一问一答（成功收尾才落库——中止/失败的半截回答不记）；
      // 顺序落 user→assistant 保持 created 升序稳定
      if (acc) {
        try {
          await appendStatsMessage("user", question);
          await appendStatsMessage("assistant", acc);
        } catch {
          /* 持久化失败不拦对话（下次同步前本机可见） */
        }
      }
    } catch (e) {
      // /stop 中止（AbortError）：保留已生成的部分回答，静默收尾
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        if (!acc) updateLast("回答生成失败，请稍后重试。");
      }
    } finally {
      if (rafId !== null) {
        // 中止/异常退出时 pending 增量直落：部分回答保留到最后累积（rAF 若还在
        // 等待中，此刻补落立即生效）；正常收尾 reply 已转正，此处零动作
        cancelFlush();
        updateLast(acc);
      }
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSend = async () => {
    const question = input.trim();
    if (!question || isStreaming) return;

    // 分派顺序：斜杠命令（既有）→ 复盘短语白名单 → 普通发送
    if (question.startsWith("/")) {
      const hit = COMMANDS.find((c) => c.name === question);
      if (hit) {
        runCommand(hit.name);
        return;
      }
    }
    if (!reviewMode && REVIEW_ENTER.has(question)) {
      // 短语即消息：可见气泡、落库、进尾部 history——AI 首轮引导回应即开场
      setInput("");
      enterReview(question);
      return;
    }
    if (reviewMode && REVIEW_EXIT.has(question)) {
      // 命令非消息：静默切模式，零 LLM 调用、零清屏
      setInput("");
      exitReview();
      return;
    }

    setInput("");
    send(question, reviewMode ? "review" : "ask");
  };

  /** 进入复盘引导（进入短语与 /review 共用）：切模式并发首条消息——继承历史，
   *  AI 首轮引导回应即开场 */
  const enterReview = (question: string) => {
    setReviewMode(true);
    send(question, "review");
  };

  /** 退出复盘引导（状态条退出链 / 退出短语 / /review toggle / 确认条自动收尾共用）：
   *  静默切模式——零 LLM 调用、零清屏 */
  const exitReview = () => setReviewMode(false);

  /** 沉淀确认：逐条落 Tier 2（后端同主题同结论印证不堆行），失败静默计成功数 */
  const saveFacts = async () => {
    if (!pendingFacts || factSaving) return;
    setFactSaving(true);
    let ok = 0;
    for (const f of pendingFacts) {
      try {
        await saveStatsFact(f.topic, f.fact);
        ok++;
      } catch {
        /* 单条失败静默（多数失败=网络层，结论可再试） */
      }
    }
    setFactSaving(false);
    setPendingFacts(null);
    exitReview(); // 自动收尾：确认即复盘终点（沉淀回执保留）
    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        content:
          ok > 0
            ? `已保存 ${ok} 条记录到记忆设置，后续排期会参考。`
            : "保存失败，请稍后重试。",
      },
    ]);
  };

  // 斜杠命令联想（输入以 / 开头时过滤）
  const cmdMatches =
    input.startsWith("/") && !cmdDismissed
      ? COMMANDS.filter((c) => c.name.startsWith(input.trim()) || !input.trim())
      : [];
  const activeCmdIdx = Math.min(cmdIdx, Math.max(0, cmdMatches.length - 1));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (cmdMatches.length > 0) {
      if (e.key === "Escape") {
        e.preventDefault();
        setCmdDismissed(true);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCmdIdx((i) => (i + 1) % cmdMatches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setCmdIdx((i) => (i - 1 + cmdMatches.length) % cmdMatches.length);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        runCommand(cmdMatches[activeCmdIdx].name);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      stickBottomRef.current = true;
      handleSend();
    }
  };

  const streaming =
    isStreaming && messages[messages.length - 1]?.role === "assistant";
  const showQuickPrompts =
    messages.length === 1 && messages[0]?.role === "assistant" && !isStreaming;

  return (
    <div className="stats-chat-panel" style={style}>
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

      <div className="stats-chat-feed" ref={feedRef}>
        {messages.map((msg, i) => {
          const isLastStreaming = i === messages.length - 1 && streaming;
          return (
            <div key={i} className={`stats-msg ${msg.role}`}>
              <div
                className={`stats-bubble${msg.role === "assistant" && isLastStreaming ? " streaming" : ""}`}
              >
                {msg.role === "assistant" && msg.content && !isLastStreaming ? (
                  <div className="stats-md">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  msg.content
                )}
              </div>
            </div>
          );
        })}
        {isStreaming && messages[messages.length - 1]?.content === "" && (
          <div className="stats-typing">思考中…</div>
        )}
        {showQuickPrompts && (
          <div className="stats-quick-prompts" role="group" aria-label="快捷提问">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.label}
                type="button"
                className="stats-quick-btn"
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
        <div ref={messagesEndRef} />
      </div>

      {/* 复盘模式常驻状态条（mode=review）：钉在消息流与输入框之间——模式可见性
          与一键退出；非消息（不进组件消息状态、不落库、不进 history 过滤），
          facts 确认条处理完前两者短暂同框属正确状态（确认即复盘收尾） */}
      {reviewMode && (
        <div className="stats-review-bar">
          <span className="stats-review-bar-label">复盘引导中</span>
          <button
            type="button"
            className="stats-review-bar-exit"
            onClick={exitReview}
          >
            退出
          </button>
        </div>
      )}

      {/* 复盘总结轮的沉淀候选确认条（facts 帧；确认制——不自动落库） */}
      {pendingFacts && pendingFacts.length > 0 && (
        <div className="stats-facts-bar">
          <span className="stats-facts-title">反思结论沉淀</span>
          {pendingFacts.map((f, i) => (
            <div key={i} className="stats-facts-item">
              <span className="stats-facts-topic">[{f.topic}]</span> {f.fact}
            </div>
          ))}
          <div className="stats-facts-actions">
            <button
              type="button"
              className="stats-facts-save"
              onClick={saveFacts}
              disabled={factSaving}
            >
              {factSaving ? "保存中…" : "记住这些反思"}
            </button>
            <button
              type="button"
              className="stats-facts-skip"
              onClick={() => {
                setPendingFacts(null);
                exitReview(); // 自动收尾：忽略同样是复盘终点
              }}
            >
              忽略
            </button>
          </div>
        </div>
      )}

      <footer className="stats-chat-footer">
        {cmdMatches.length > 0 && (
          <div className="stats-cmd-pop" role="listbox" aria-label="可用斜杠命令">
            {cmdMatches.map((c, idx) => (
              <button
                key={c.name}
                type="button"
                role="option"
                aria-selected={idx === activeCmdIdx}
                className={`stats-cmd-item${idx === activeCmdIdx ? " active" : ""}`}
                onMouseEnter={() => setCmdIdx(idx)}
                onClick={() => runCommand(c.name)}
              >
                <span className="stats-cmd-name">{c.name}</span>
                <span className="stats-cmd-desc">{c.desc}</span>
              </button>
            ))}
          </div>
        )}
        <div className="stats-chat-input">
          <textarea
            className="stats-input-text"
            placeholder={
              reviewMode
                ? "回答当前问题…（输入「退出复盘」结束）"
                : `问关于近 ${days} 天的数据…（/ 查看命令）`
            }
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setCmdIdx(0);
              setCmdDismissed(false);
            }}
            onKeyDown={handleKeyDown}
            rows={1}
          />
          {isStreaming ? (
            <button
              type="button"
              className="stats-send stopping"
              aria-label="停止生成"
              title="停止生成"
              onClick={() => abortRef.current?.abort()}
            >
              <Square size={12} strokeWidth={2} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              className="stats-send"
              aria-label="发送"
              disabled={!input.trim()}
              onClick={() => {
                stickBottomRef.current = true;
                void handleSend();
              }}
            >
              <ArrowUp size={15} strokeWidth={2} className="stats-send-icon" />
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

// （ui-convergence 票 03）memo：面板不接任务数据，外壳任务提交不再陪跑；
// days/栏宽变化照常重渲染（内部流式/对话 state 不受影响）
export default memo(StatsChatPanel);
