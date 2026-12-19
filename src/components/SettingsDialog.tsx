import { useEffect, useState } from "react";
import {
  AlarmClock,
  Bot,
  CloudUpload,
  Database,
  Fingerprint,
  Info,
  Keyboard,
  MessageSquare,
  Palette,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type { Settings } from "../lib/settings";
import AboutSettings from "./settings/AboutSettings";
import AgentSettings from "./settings/AgentSettings";
import DataSettings from "./settings/DataSettings";
import ChatCommSettings from "./settings/ChatCommSettings";
import GeneralSettings from "./settings/GeneralSettings";
import JobsSettings from "./settings/JobsSettings";
import MemorySettings from "./settings/MemorySettings";
import ModelSettings from "./settings/ModelSettings";
import PersonalizeSettings from "./settings/PersonalizeSettings";
import ShortcutSettings from "./settings/ShortcutSettings";
import SyncSettings from "./settings/SyncSettings";
import "./SettingsDialog.css";

// 设置页左栏菜单分组：按心智模型收敛为 4 组，底部「关于我们」独立分隔
const SETTINGS_MENU_GROUPS = [
  {
    id: "general-group",
    label: "常规",
    items: [
      { id: "general", label: "通用偏好", icon: SlidersHorizontal },
      { id: "personalize", label: "个性化", icon: Palette },
      { id: "shortcut", label: "快捷键", icon: Keyboard },
    ],
  },
  {
    id: "ai-group",
    label: "AI 智能",
    items: [
      { id: "model", label: "模型接入", icon: Bot },
      { id: "agent", label: "智能体", icon: Sparkles },
      { id: "memory", label: "记忆画像", icon: Fingerprint },
      { id: "jobs", label: "定时任务", icon: AlarmClock },
    ],
  },
  {
    id: "data-group",
    label: "连接与数据",
    items: [
      { id: "data", label: "数据接入", icon: Database },
      { id: "chat", label: "聊天通讯", icon: MessageSquare },
      { id: "sync", label: "同步备份", icon: CloudUpload },
    ],
  },
  {
    id: "other-group",
    label: "",
    items: [{ id: "about", label: "关于我们", icon: Info }],
  },
] as const;

const SETTINGS_MENUS: { id: string; label: string }[] = SETTINGS_MENU_GROUPS.flatMap(
  (g) => g.items.map((item) => ({ id: item.id, label: item.label })),
);

// "设置"悬浮页（侧栏底部入口）：左菜单灰底（复刻主侧栏布局语言）+ 右内容区
// （"通用偏好"已填充，其余分区空占位）；Esc / 点遮罩 / 右上角 X 三路关闭。
// 设置数据受控于 App（settings state + onUpdateSettings 回调），本组件不自持数据。
function SettingsDialog({
  onClose,
  settings,
  onUpdateSettings,
  initialMenu,
  onModelChange,
  memoryRefreshKey = 0,
}: {
  onClose: () => void;
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  // 初始分区（引导卡直达用，如 "model"；关闭即卸载回落默认第一项）
  initialMenu?: string;
  // 模型配置变更信号（保存/激活/删除成功）→ App 递增 aiRefreshKey，助手面板
  // 重查激活态：零激活引导卡随配置即时消失/出现，不再等到下一轮问答
  onModelChange?: () => void;
  // 记忆页刷新信号（2026-11-03 记忆重构）：夜间工作流广播后 App 递增
  // aiRefreshKey——设置页若开着，记忆规则与情节事实即时重拉（新归纳可见）。
  // 同步备份页共用同一信号（2026-11-14：SSE sync 事件驱动状态行刷新）
  memoryRefreshKey?: number;
}) {
  // 当前选中菜单项（打开默认第一项；id 用 string 而非字面量联合——setActiveMenu 接收同宽类型）
  const [activeMenu, setActiveMenu] = useState<string>(
    initialMenu && SETTINGS_MENUS.some((m) => m.id === initialMenu) ? initialMenu : SETTINGS_MENUS[0].id,
  );
  const activeLabel = SETTINGS_MENUS.find((m) => m.id === activeMenu)?.label;

  // Esc 关闭：capture 阶段 stopPropagation，只关设置页不连锁关底下的浮层/气泡（口径同 ConfirmPopover）；
  // 若焦点在 INPUT/TEXTAREA 内，放行给控件先取消草稿并 blur，二次按 Esc 再关窗
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return; // IME 组合态 Esc 是清拼音
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        onClick={(e) => e.stopPropagation()} // 点浮层本体不透传到遮罩关闭
      >
        <aside className="settings-menu">
          <span className="settings-menu-title">设置</span>
          <nav className="settings-menu-list" aria-label="设置分区">
            {SETTINGS_MENU_GROUPS.map((group) => (
              <div
                key={group.id}
                className={`settings-menu-group${group.id === "other-group" ? " footer" : ""}`}
              >
                {group.label && <span className="settings-menu-group-label">{group.label}</span>}
                {group.items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-current={activeMenu === id ? "page" : undefined}
                    className={`settings-menu-item${activeMenu === id ? " active" : ""}`}
                    onClick={() => setActiveMenu(id)}
                  >
                    <Icon size={15} strokeWidth={2} className="settings-menu-icon" />
                    <span className="settings-menu-label">{label}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>
        <section className="settings-content">
          <button
            type="button"
            className="settings-close"
            aria-label="关闭设置"
            onClick={onClose}
          >
            <X size={14} strokeWidth={2} />
          </button>
          {/* 右侧具体设置内容按菜单逐步填充，未实现分区为空占位 */}
          {activeMenu === "general" ? (
            <GeneralSettings settings={settings} onUpdate={onUpdateSettings} />
          ) : activeMenu === "personalize" ? (
            <PersonalizeSettings settings={settings} onUpdate={onUpdateSettings} />
          ) : activeMenu === "model" ? (
            <ModelSettings onModelChange={onModelChange} />
          ) : activeMenu === "agent" ? (
            <AgentSettings settings={settings} onUpdate={onUpdateSettings} />
          ) : activeMenu === "data" ? (
            <DataSettings />
          ) : activeMenu === "chat" ? (
            <ChatCommSettings />
          ) : activeMenu === "memory" ? (
            <MemorySettings refreshKey={memoryRefreshKey} />
          ) : activeMenu === "jobs" ? (
            <JobsSettings
              settings={settings}
              onUpdate={onUpdateSettings}
              onOpenMenu={setActiveMenu}
            />
          ) : activeMenu === "sync" ? (
            <SyncSettings refreshKey={memoryRefreshKey} />
          ) : activeMenu === "shortcut" ? (
            <ShortcutSettings />
          ) : activeMenu === "about" ? (
            <AboutSettings />
          ) : (
            <div className="settings-empty">
              <span className="settings-empty-title">{activeLabel}</span>
              <span className="settings-empty-hint">该模块设置项开发中</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default SettingsDialog;
