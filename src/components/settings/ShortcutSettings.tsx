// "快捷键"设置页：15 个全局动作的键位表与改键入口。键位真源在 Rust 侧
// shortcuts.json（启动即读表注册热键，后端缺席时窗口级动作照常可用），本页只做
// 读表 / 改键 / 恢复默认，不参与触发——按下由 Rust handler 反查动作后 emit 给 App。
// 组卡内两列格子（.shortcut-grid 复刻个性化页哲学网格先例）：头行名称 + 状态徽标
// （「自定义」= 与默认键不同（纯前端判定）；「被占用」= Rust failed 集合，该键注册
// 失败被外部应用抢占）、键位钮整宽。骨架类走 styles/settings-skeleton.css（.settings-* 族）；
// 自管理数据照 JobsSettings 先例（mount 自 fetch、提示 3s 自清）。
// 键位捕获控件内联本文件（单次使用不进 SettingsControls 共享池）。
import { useCallback, useEffect, useRef, useState } from "react";
import ConfirmPopover from "../ConfirmPopover";
import {
  fetchShortcuts,
  resetShortcuts,
  updateShortcut,
  type ShortcutTable,
} from "../../lib/tauri";
import { SHORTCUT_ACTIONS, SHORTCUT_GROUPS } from "../../lib/shortcuts";
import "../../styles/settings-skeleton.css";
import "./ShortcutSettings.css";

// 行内反馈（id = 动作 id，"reset" = 页脚恢复默认钮）
type Hint = { id: string; ok: boolean; text: string };

// 符号键 → 字面字符（Rust parse_key 双写法同源："[" 与 "BRACKETLEFT" 同码，
// 故展示串与提交串同一个值，与默认表 "Alt+[" 的写法一致）
const SYMBOL_KEYS: Record<string, string> = {
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

// 功能键用 Web 码名提交（parse_key 同名接受：ARROWLEFT / SPACE / ENTER …）
const NAMED_KEYS = [
  "Space",
  "Enter",
  "Tab",
  "Backspace",
  "Delete",
  "Insert",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PrintScreen",
];

function isFunctionKey(code: string): boolean {
  return /^F([1-9]|1[0-9]|2[0-4])$/.test(code);
}

// 按下的一次 keydown → "Ctrl+Alt+N" 式键串；无法作为主键（只按修饰键 / 无修饰键的非
// F 键 / parse_key 不认的键如 IntlBackslash）返回 null 由调用方提示重按。
function comboFromKeyEvent(e: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super"); // Win 键（parse 侧 SUPER）
  if (mods.length === 0 && !isFunctionKey(e.code)) return null;
  const code = e.code;
  let key: string | null;
  if (/^Key[A-Z]$/.test(code))
    key = code.slice(3); // KeyA → A
  else if (/^Digit[0-9]$/.test(code))
    key = code.slice(5); // Digit1 → 1
  else if (isFunctionKey(code)) key = code;
  else if (/^Numpad/.test(code))
    key = code; // parse_key 接受 NUMPAD* 全族
  else if (code in SYMBOL_KEYS) key = SYMBOL_KEYS[code];
  else if (NAMED_KEYS.includes(code)) key = code;
  else key = null;
  if (!key) return null;
  return [...mods, key].join("+");
}

export default function ShortcutSettings() {
  // 键位表 + 注册失败集合（Rust ShortcutState）；null = 非桌面环境（读不到表，改键钮禁用）
  const [table, setTable] = useState<ShortcutTable | null>(null);
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const hintTimerRef = useRef<number | null>(null);

  const flash = useCallback((id: string, ok: boolean, text: string) => {
    setHint({ id, ok, text });
    if (hintTimerRef.current !== null)
      window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(null), 3000);
  }, []);

  useEffect(() => {
    void fetchShortcuts().then(setTable);
    return () => {
      if (hintTimerRef.current !== null)
        window.clearTimeout(hintTimerRef.current);
    };
  }, []);

  // 提交改键：Rust 侧 unregister 旧键 → register 新键，失败回滚旧键且不落盘，
  // 成功才写 shortcuts.json——故成功后重拉权威表（占用冲突返回的文案直接展示）
  const commit = useCallback(
    (id: string, combo: string) => {
      void updateShortcut(id, combo).then((err) => {
        if (err) {
          flash(id, false, err);
          return;
        }
        flash(id, true, "已生效");
        void fetchShortcuts().then(setTable);
      });
    },
    [flash],
  );

  // 捕获态按键：window 捕获先于 SettingsDialog 的 document 捕获（Esc），二者都 stopPropagation
  // 才不连带关设置页；IME 组合态放行避免抢拼音；Esc 语义 = 取消捕获。
  useEffect(() => {
    if (!capturingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.key === "Escape") {
        setCapturingId(null);
        return;
      }
      const combo = comboFromKeyEvent(e);
      if (!combo) {
        flash(
          capturingId,
          false,
          "请用「修饰键 + 字母 / 数字 / 符号」组合（F1-F24 可单键）",
        );
        return;
      }
      setCapturingId(null);
      commit(capturingId, combo);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [capturingId, commit, flash]);

  const handleReset = () => {
    void resetShortcuts().then((t) => {
      if (!t) {
        flash("reset", false, "恢复默认失败");
        return;
      }
      setTable(t);
      flash("reset", true, "已恢复默认键位");
    });
  };

  return (
    <div className="settings-body">
      <div className="settings-page-head">
        <span className="settings-page-title">快捷键</span>
        <span className="settings-page-sub">
          全局热键，窗口最小化或隐藏时同样生效
        </span>
      </div>

      {table === null && (
        <div className="shortcut-note">仅在桌面应用中可配置快捷键</div>
      )}

      {SHORTCUT_GROUPS.map((group) => {
        const groupActions = SHORTCUT_ACTIONS.filter(
          (a) => a.group === group.id,
        );
        const singleRow = groupActions.length === 1;
        return (
          <div className="settings-group" key={group.id}>
            <span className="settings-group-title">{group.label}</span>
            <div
              className={`settings-card shortcut-list${singleRow ? " single" : ""}`}
            >
              {groupActions.map((action) => {
                const combo =
                  table?.bindings[action.id] ?? action.defaultCombo;
                const occupied = (table?.failed ?? []).includes(action.id);
                const capturing = capturingId === action.id;
                const parts = combo.split("+").filter(Boolean);
                return (
                  <div className="shortcut-item" key={action.id}>
                    <div className="shortcut-item-info">
                      <span className="settings-row-name">
                        {action.label}
                        {occupied ? (
                          <span className="shortcut-flag conflict">被占用</span>
                        ) : combo !== action.defaultCombo ? (
                          <span className="shortcut-flag custom">自定义</span>
                        ) : null}
                      </span>
                      <span className="settings-row-desc">
                        {occupied
                          ? "该组合已被其他应用注册，点右侧键帽改键"
                          : action.desc}
                      </span>
                      {hint && hint.id === action.id && (
                        <span
                          role="status"
                          aria-live="polite"
                          className={`settings-feedback-line${hint.ok ? " ok" : " bad"}`}
                        >
                          {hint.text}
                        </span>
                      )}
                    </div>
                    <div className="settings-row-control">
                      <button
                        type="button"
                        aria-label={`${action.label}快捷键：${capturing ? "等待按下新组合键" : combo}`}
                        className={`shortcut-key-btn${capturing ? " capturing" : ""}${
                          occupied ? " conflict" : ""
                        }`}
                        disabled={table === null}
                        onClick={() =>
                          setCapturingId((prev) =>
                            prev === action.id ? null : action.id,
                          )
                        }
                      >
                        {capturing ? (
                          <span className="shortcut-capturing-text">
                            按下新组合 · Esc 取消
                          </span>
                        ) : (
                          <span className="shortcut-caps">
                            {parts.map((part, idx) => (
                              <kbd
                                className="shortcut-kbd"
                                key={`${part}-${idx}`}
                              >
                                {part}
                              </kbd>
                            ))}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      <div className="settings-group">
        <span className="settings-group-title">交互修饰键</span>
        <div className="settings-card shortcut-list single">
          <div className="shortcut-item">
            <div className="shortcut-item-info">
              <span className="settings-row-name">时间轴 5 分钟精细吸附</span>
              <span className="settings-row-desc">
                在时间轴拖拽日程、拉伸底边或拖入待办排期时按住 Alt，吸附粒度由默认 15 分钟临时切换为 5 分钟（固定，不可改键）
              </span>
            </div>
            <div className="settings-row-control">
              <span className="shortcut-caps" aria-label="按住 Alt 键并拖拽或拉伸">
                <kbd className="shortcut-kbd">Alt</kbd>
                <span className="shortcut-note">+ 拖拽 / 拉伸</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="shortcut-foot">
        <ConfirmPopover
          message="确认将全部全局快捷键恢复为默认键位？"
          confirmLabel="恢复"
          buttonClass="settings-action-btn danger"
          buttonTitle="恢复默认快捷键"
          label="恢复默认"
          disabled={table === null}
          onConfirm={handleReset}
        />
        {hint && hint.id === "reset" && (
          <span
            role="status"
            aria-live="polite"
            className={`settings-action-hint${hint.ok ? " ok" : " bad"}`}
          >
            {hint.text}
          </span>
        )}
        <span className="shortcut-note">
          点击键帽录制（Esc 取消），立即生效并自动保存
        </span>
      </div>
    </div>
  );
}
