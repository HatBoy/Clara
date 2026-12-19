// 双聊天面板共享输入舱（CopilotPanel / StatsChatPanel 共用）：
// - 真自增高 <textarea rows={1}>（单行 32px 对齐 44px 胶囊壳，最高 120px，Shift+Enter 换行，maxLength=2000）
// - 斜杠命令联想弹层（循环 ↑↓ 导航、完整 combobox/listbox/option ARIA、IME isComposing 守卫）
// - 流式停止统一（输入 /stop 在 sending 守卫前放行；输入框聚焦且 !cmdOpen 时 Esc 停流）
// - /clear 内联二次确认条（默认聚焦「取消」，支持 Esc 关闭）
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { ArrowUp, Square } from "lucide-react";

export type SlashCommand = {
  name: string;
  desc: string;
};

export function ChatComposer({
  prefix,
  input,
  onInputChange,
  onSend,
  onStop,
  onRunCommand,
  commands,
  placeholder,
  inputAriaLabel,
  disabled,
  streaming,
  clearConfirmDesc,
  inputRef: externalRef,
}: {
  /** 类名前缀：copilot | stats */
  prefix: "copilot" | "stats";
  input: string;
  onInputChange: (val: string) => void;
  /** 发送普通文本（调用方自行清理 input） */
  onSend: (text: string) => void;
  /** 中止当前流式生成 */
  onStop: () => void;
  /** 执行除 /clear 外的斜杠命令（/clear 由本组件先弹内联确认条，确认后调 onRunCommand("/clear")） */
  onRunCommand: (name: string) => void;
  commands: SlashCommand[];
  placeholder: string;
  inputAriaLabel: string;
  disabled?: boolean;
  streaming: boolean;
  /** /clear 内联确认文案（默认 "确认清空全部对话记录？"） */
  clearConfirmDesc?: string;
  /** 外部可选 ref（供快捷键聚焦或回填后聚焦） */
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalRef ?? internalRef;
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const listboxId = useId();

  const [cmdIdx, setCmdIdx] = useState(0);
  const [cmdDismissed, setCmdDismissed] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  // 斜杠命令匹配：仅以 / 开头且无空格时弹出
  const isCmdQuery =
    input.startsWith("/") && !input.includes(" ") && !clearConfirmOpen;
  const cmdMatches = isCmdQuery
    ? commands.filter((c) =>
        c.name.toLowerCase().startsWith(input.toLowerCase()),
      )
    : [];
  const cmdOpen = cmdMatches.length > 0 && !cmdDismissed;
  const activeIdx = cmdMatches.length > 0 ? cmdIdx % cmdMatches.length : 0;

  // 自增高 textarea（单行 32px，最高 120px）
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(120, Math.max(32, el.scrollHeight))}px`;
  }, [input, textareaRef]);

  // 打开 /clear 确认条时默认聚焦「取消」钮，防止连按 Enter 误清空
  useEffect(() => {
    if (clearConfirmOpen) {
      cancelBtnRef.current?.focus();
    }
  }, [clearConfirmOpen]);

  const triggerCommand = (name: string) => {
    onInputChange("");
    setCmdDismissed(false);
    setCmdIdx(0);
    if (name === "/clear") {
      setClearConfirmOpen(true);
      return;
    }
    onRunCommand(name);
  };

  const confirmClear = () => {
    setClearConfirmOpen(false);
    onRunCommand("/clear");
    textareaRef.current?.focus();
  };

  const cancelClear = () => {
    setClearConfirmOpen(false);
    textareaRef.current?.focus();
  };

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    // 流式期间优先放行 /stop，不被 sending/disabled 拦死
    if (trimmed === "/stop" && streaming) {
      onInputChange("");
      setCmdDismissed(false);
      onStop();
      return;
    }
    if (disabled || streaming) return;
    if (commands.some((c) => c.name === trimmed)) {
      triggerCommand(trimmed);
      return;
    }
    onSend(trimmed);
  };

  const wrapperClass =
    prefix === "copilot" ? "copilot-input" : "stats-chat-input";
  const textClass =
    prefix === "copilot" ? "copilot-input-text" : "stats-input-text";
  const sendClass = prefix === "copilot" ? "copilot-send" : "stats-send";
  const sendIconClass =
    prefix === "copilot" ? "copilot-send-icon" : "stats-send-icon";
  const popClass = prefix === "copilot" ? "copilot-cmd-pop" : "stats-cmd-pop";
  const itemClass =
    prefix === "copilot" ? "copilot-cmd-item" : "stats-cmd-item";
  const nameClass =
    prefix === "copilot" ? "copilot-cmd-name" : "stats-cmd-name";
  const descClass =
    prefix === "copilot" ? "copilot-cmd-desc" : "stats-cmd-desc";

  return (
    <>
      {clearConfirmOpen && (
        <div
          className="chat-clear-confirm"
          role="alertdialog"
          aria-label="确认清空对话"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              cancelClear();
            }
          }}
        >
          <span className="chat-clear-confirm-text">
            {clearConfirmDesc ?? "清空对话？"}
          </span>
          <div className="chat-clear-confirm-actions">
            <button
              ref={cancelBtnRef}
              type="button"
              className="copilot-prop-btn secondary"
              onClick={cancelClear}
            >
              取消
            </button>
            <button
              type="button"
              className="copilot-prop-btn danger-solid"
              onClick={confirmClear}
            >
              清空
            </button>
          </div>
        </div>
      )}

      {cmdOpen && (
        <div
          id={listboxId}
          className={popClass}
          role="listbox"
          aria-label="斜杠命令"
        >
          {cmdMatches.map((c, i) => (
            <button
              key={c.name}
              id={`${listboxId}-opt-${i}`}
              type="button"
              role="option"
              aria-selected={i === activeIdx}
              className={`${itemClass}${i === activeIdx ? " active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setCmdIdx(i)}
              onClick={() => triggerCommand(c.name)}
            >
              <span className={nameClass}>{c.name}</span>
              <span className={descClass}>{c.desc}</span>
            </button>
          ))}
        </div>
      )}

      <div className={wrapperClass}>
        <textarea
          ref={textareaRef}
          className={textClass}
          rows={1}
          maxLength={2000}
          placeholder={placeholder}
          aria-label={inputAriaLabel}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={cmdOpen}
          aria-controls={cmdOpen ? listboxId : undefined}
          aria-activedescendant={
            cmdOpen ? `${listboxId}-opt-${activeIdx}` : undefined
          }
          value={input}
          disabled={disabled}
          onChange={(e) => {
            onInputChange(e.target.value);
            setCmdIdx(0);
            setCmdDismissed(false);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (cmdOpen) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCmdIdx((i) => (i + 1) % cmdMatches.length);
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setCmdIdx(
                  (i) => (i - 1 + cmdMatches.length) % cmdMatches.length,
                );
                return;
              }
              if (e.key === "Tab") {
                e.preventDefault();
                onInputChange(cmdMatches[activeIdx].name);
                setCmdDismissed(true);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                triggerCommand(cmdMatches[activeIdx].name);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setCmdDismissed(true);
                return;
              }
            }
            if (e.key === "Escape" && streaming) {
              e.preventDefault();
              onStop();
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />
        {streaming ? (
          <button
            type="button"
            className={`${sendClass} stopping`}
            onClick={onStop}
            title="停止生成（Esc）"
            aria-label="停止生成"
          >
            <Square size={12} fill="currentColor" strokeWidth={0} />
          </button>
        ) : (
          <button
            type="button"
            className={sendClass}
            disabled={disabled || !input.trim()}
            onClick={handleSubmit}
            title="发送（Enter）"
            aria-label="发送"
          >
            <ArrowUp size={16} strokeWidth={2.2} className={sendIconClass} />
          </button>
        )}
      </div>
    </>
  );
}
