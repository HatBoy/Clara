// "通用偏好"页面：四组十二行（系统与启动 / 外观（含小部件透明度滑条）/ 日历与排期 / 提醒与通知）。
// 纯受控组件——所有变更经 onUpdate(patch) 上抛 App 统一乐观更新 + 后端持久化
// （弹层开合等局部态在各控件内部）。唯一例外"服务端口"行：真源在 Tauri 侧配置
// 文件（不进 SQLite），组件内自治读写（同 ModelSettings 自管理先例）。
import { useEffect, useState } from "react";
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  Monitor,
  Moon,
  Sun,
} from "lucide-react";
import type {
  CloseAction,
  DefaultView,
  EnergyMode,
  NotifyStyle,
  Settings,
  Sound,
  ThemeMode,
} from "../../lib/settings";
import { playSound } from "../../lib/sound";
import {
  fetchServerPort,
  fetchServerPortConflict,
  isTauri,
  setServerPort,
} from "../../lib/tauri";
import {
  SetSegmented,
  SetSelect,
  SetSlider,
  SetTimeRangeSelect,
  SetToggle,
  type SegmentOption,
  type SelectOption,
} from "./SettingsControls";
import "../../styles/settings-skeleton.css";
import "./GeneralSettings.css";

const CLOSE_OPTIONS: SegmentOption<CloseAction>[] = [
  { value: "hide", label: "隐藏到托盘" },
  { value: "quit", label: "完全退出" },
];

const ENERGY_MODE_OPTIONS: SegmentOption<EnergyMode>[] = [
  { value: "auto", label: "自动" },
  { value: "custom", label: "自定义" },
];

const THEME_OPTIONS: SegmentOption<ThemeMode>[] = [
  {
    value: "system",
    label: "跟随系统",
    icon: <Monitor size={14} strokeWidth={2} />,
  },
  { value: "light", label: "浅色", icon: <Sun size={14} strokeWidth={2} /> },
  { value: "dark", label: "深色", icon: <Moon size={14} strokeWidth={2} /> },
];

// 启动默认视图（格式同外观模式：三段带图标；与中栏"日/周/月"分段控件同值域）
const VIEW_OPTIONS: SegmentOption<DefaultView>[] = [
  { value: "day", label: "日", icon: <Calendar size={14} strokeWidth={2} /> },
  {
    value: "week",
    label: "周",
    icon: <CalendarDays size={14} strokeWidth={2} />,
  },
  {
    value: "month",
    label: "月",
    icon: <CalendarRange size={14} strokeWidth={2} />,
  },
];

const NOTIFY_OPTIONS: SegmentOption<NotifyStyle>[] = [
  { value: "system", label: "系统通知" },
  { value: "floating", label: "居中悬浮框" },
  { value: "corner", label: "右下角悬浮框" },
];

// 每日工作时长档（小时）
const WORK_HOUR_OPTIONS: SelectOption<number>[] = [4, 6, 7, 8, 9, 10, 12].map(
  (h) => ({
    value: h,
    label: `${h} 小时`,
  }),
);

// 提醒档（null = 不提醒；0 = 准时）
const REMINDER_OPTIONS: SelectOption<number | null>[] = [
  { value: null, label: "不提醒" },
  { value: 0, label: "准时" },
  { value: 5, label: "提前 5 分钟" },
  { value: 10, label: "提前 10 分钟" },
  { value: 15, label: "提前 15 分钟" },
  { value: 30, label: "提前 30 分钟" },
];

const SOUND_OPTIONS: SelectOption<Sound>[] = [
  { value: "chime", label: "铃声" },
  { value: "bowl", label: "颂钵" },
  { value: "water", label: "水滴" },
  { value: "off", label: "关闭" },
];

// 服务端口行仅在打包版（Tauri + PROD）可编辑；dev 手动 uvicorn 固定 15678 置灰
const PORT_EDITABLE = isTauri() && import.meta.env.PROD;
const DEFAULT_PORT_LABEL = PORT_EDITABLE ? 8086 : 15678;

export function getPortStatusHint(opts: {
  serverPort: number;
  conflictPort: number | null;
  portError: string | null;
  portSaved: boolean;
}): { tone: "bad" | "ok"; text: string } | null {
  if (opts.portError) {
    return { tone: "bad", text: opts.portError };
  }
  if (opts.conflictPort !== null && opts.serverPort === opts.conflictPort) {
    return {
      tone: "bad",
      text: `端口 ${opts.conflictPort} 已被其他程序占用，无法启动后台服务，请修改为其他端口后重启应用`,
    };
  }
  if (opts.portSaved) {
    return {
      tone: "ok",
      text: `已保存新端口 ${opts.serverPort}，请重启应用以生效`,
    };
  }
  return null;
}

function GeneralSettings({
  settings: s,
  onUpdate,
}: {
  settings: Settings;
  onUpdate: (patch: Partial<Settings>) => void;
}) {
  // 服务端口（组件内自治行）：serverPort = 已存配置（dev 显示固定 15678），
  // portDraft = 输入框草稿；挂载拉一次 Tauri 配置（StrictMode 双跑幂等无害）
  const [serverPort, setServerPortState] = useState(DEFAULT_PORT_LABEL);
  const [portDraft, setPortDraft] = useState(String(DEFAULT_PORT_LABEL));
  const [conflictPort, setConflictPort] = useState<number | null>(null);
  const [portSaved, setPortSaved] = useState(false);
  const [portError, setPortError] = useState<string | null>(null);
  const [energyError, setEnergyError] = useState<string | null>(null);
  const updateEnergyRange = (
    ps: number,
    pe: number,
    ls: number,
    le: number,
    patch: Partial<Settings>,
  ) => {
    if (ps < le && ls < pe) {
      setEnergyError("黄金精力段与精力低谷段不能重叠");
      return;
    }
    setEnergyError(null);
    onUpdate(patch);
  };
  useEffect(() => {
    if (!PORT_EDITABLE) return;
    void Promise.all([fetchServerPort(), fetchServerPortConflict()]).then(
      ([p, conflict]) => {
        if (p !== null) {
          setServerPortState(p);
          setPortDraft(String(p));
        }
        setConflictPort(conflict);
      },
    );
  }, []);

  // 失焦提交：整数且 1024–65535 且有变化才写 Tauri 配置；非法时显式提示范围并回退
  const commitPort = () => {
    const p = parseInt(portDraft, 10);
    if (!Number.isInteger(p) || p < 1024 || p > 65535) {
      setPortError("请输入 1024–65535 之间的整数端口，已恢复原值");
      setPortDraft(String(serverPort));
      return;
    }
    setPortError(null);
    if (p !== serverPort) {
      void setServerPort(p).then((ok) => {
        if (ok) {
          setServerPortState(p);
          setPortSaved(true);
        } else {
          setPortError("端口保存失败，已恢复原值");
          setPortDraft(String(serverPort));
        }
      });
    } else {
      setPortDraft(String(serverPort));
    }
  };

  const portHint = getPortStatusHint({
    serverPort,
    conflictPort,
    portError,
    portSaved,
  });

  return (
    <div className="settings-body">
      <div className="settings-page-head">
        <span className="settings-page-title">通用偏好</span>
        <span className="settings-page-sub">系统、外观与日历基础设置</span>
      </div>

      <div className="settings-group">
        <span className="settings-group-title">系统与启动</span>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">开机自启动</span>
              <span className="settings-row-desc">
                登录系统后自动在后台运行 Clara
              </span>
            </div>
            <div className="settings-row-control">
              <SetToggle
                checked={s.autoStart}
                onChange={(v) => onUpdate({ autoStart: v })}
                ariaLabel="开机自启动"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">关闭主窗口时</span>
            </div>
            <div className="settings-row-control">
              <SetSegmented
                value={s.closeAction}
                options={CLOSE_OPTIONS}
                onChange={(v) => onUpdate({ closeAction: v })}
                ariaLabel="关闭主窗口时"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">服务端口</span>
              <span className="settings-row-desc">
                {PORT_EDITABLE
                  ? "修改后重启生效"
                  : "开发模式固定 15678，仅正式版可改"}
              </span>
              {portHint && (
                <span
                  role="status"
                  className={`settings-feedback-line ${portHint.tone}`}
                >
                  {portHint.text}
                </span>
              )}
            </div>
            <div className="settings-row-control">
              <input
                className={`set-port-input${portHint?.tone === "bad" ? " invalid" : ""}`}
                aria-label="服务端口"
                disabled={!PORT_EDITABLE}
                inputMode="numeric"
                maxLength={5}
                value={portDraft}
                onChange={(e) => {
                  if (portError) setPortError(null);
                  setPortDraft(e.target.value.replace(/\D/g, "").slice(0, 5));
                }}
                onBlur={commitPort}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return; // IME 组合中不抢输入法的 Enter/Esc
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setPortError(null);
                    setPortDraft(String(serverPort));
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <span className="settings-group-title">外观</span>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">外观模式</span>
            </div>
            <div className="settings-row-control">
              <SetSegmented
                value={s.themeMode}
                options={THEME_OPTIONS}
                onChange={(v) => onUpdate({ themeMode: v })}
                ariaLabel="外观模式"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">启动默认视图</span>
              <span className="settings-row-desc">
                应用启动时日历默认打开的视图
              </span>
            </div>
            <div className="settings-row-control">
              <SetSegmented
                value={s.defaultView}
                options={VIEW_OPTIONS}
                onChange={(v) => onUpdate({ defaultView: v })}
                ariaLabel="启动默认视图"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">小部件透明度</span>
              <span className="settings-row-desc">
                越大越透明
              </span>
            </div>
            <div className="settings-row-control">
              <SetSlider
                value={s.widgetTransparency}
                min={10}
                max={80}
                format={(v) => `${v}%`}
                onCommit={(v) => onUpdate({ widgetTransparency: v })}
                ariaLabel="小部件透明度"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <span className="settings-group-title">日历与排期</span>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">日历可视时间范围</span>
              <span className="settings-row-desc">日历时间轴的显示区间</span>
            </div>
            <div className="settings-row-control">
              <SetTimeRangeSelect
                start={s.dayStart}
                end={s.dayEnd}
                minSpan={240}
                onStartChange={(h) => onUpdate({ dayStart: h })}
                onEndChange={(h) => onUpdate({ dayEnd: h })}
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">午休时间</span>
              <span className="settings-row-desc">日历上标注建议午休时段</span>
            </div>
            <div className="settings-row-control">
              <div className={`set-lunch-group${s.lunchEnabled ? "" : " off"}`}>
                <SetTimeRangeSelect
                  start={s.lunchStart}
                  end={s.lunchEnd}
                  minSpan={30}
                  disabled={!s.lunchEnabled}
                  onStartChange={(h) => onUpdate({ lunchStart: h })}
                  onEndChange={(h) => onUpdate({ lunchEnd: h })}
                />
              </div>
              <SetToggle
                checked={s.lunchEnabled}
                onChange={(v) => onUpdate({ lunchEnabled: v })}
                ariaLabel="启用午休时间"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">每日工作时长</span>
              <span className="settings-row-desc">
                负载指示与工作量统计的基准
              </span>
            </div>
            <div className="settings-row-control">
              <SetSelect
                value={s.workHours}
                options={WORK_HOUR_OPTIONS}
                onChange={(h) => onUpdate({ workHours: h })}
                ariaLabel="每日工作时长"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">精力时段</span>
              <span className="settings-row-desc">
                日历标注黄金/低谷时段并参与 AI 排期与拆解，关闭后均不生效
              </span>
            </div>
            <div className="settings-row-control">
              <div className={`set-lunch-group${s.energyRailEnabled ? "" : " off"}`}>
                <SetSegmented
                  value={s.energyMode}
                  options={ENERGY_MODE_OPTIONS}
                  onChange={(v) => {
                    setEnergyError(null);
                    onUpdate({ energyMode: v });
                  }}
                  ariaLabel="精力时段模式"
                />
              </div>
              <SetToggle
                checked={s.energyRailEnabled}
                onChange={(v) => {
                  setEnergyError(null);
                  onUpdate({ energyRailEnabled: v });
                }}
                ariaLabel="启用精力时段"
              />
            </div>
          </div>
          {s.energyRailEnabled && s.energyMode === "custom" && (
            <>
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-name">黄金精力段</span>
                  <span className="settings-row-desc">
                    高优与深度任务优先排入此时段
                  </span>
                  {energyError && (
                    <span role="status" className="settings-feedback-line bad">
                      {energyError}
                    </span>
                  )}
                </div>
                <div className="settings-row-control">
                  <SetTimeRangeSelect
                    start={s.energyPeakStart}
                    end={s.energyPeakEnd}
                    minSpan={30}
                    onStartChange={(h) => updateEnergyRange(h, s.energyPeakEnd, s.energyLowStart, s.energyLowEnd, { energyPeakStart: h })}
                    onEndChange={(h) => updateEnergyRange(s.energyPeakStart, h, s.energyLowStart, s.energyLowEnd, { energyPeakEnd: h })}
                  />
                </div>
              </div>
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-name">精力低谷段</span>
                  <span className="settings-row-desc">
                    事务性轻活尽量安排在此时段
                  </span>
                </div>
                <div className="settings-row-control">
                  <SetTimeRangeSelect
                    start={s.energyLowStart}
                    end={s.energyLowEnd}
                    minSpan={30}
                    onStartChange={(h) => updateEnergyRange(s.energyPeakStart, s.energyPeakEnd, h, s.energyLowEnd, { energyLowStart: h })}
                    onEndChange={(h) => updateEnergyRange(s.energyPeakStart, s.energyPeakEnd, s.energyLowStart, h, { energyLowEnd: h })}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="settings-group">
        <span className="settings-group-title">提醒与通知</span>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">日程提醒时间</span>
              <span className="settings-row-desc">日程开始前多久弹出提醒</span>
            </div>
            <div className="settings-row-control">
              <SetSelect
                value={s.reminderLeadMin}
                options={REMINDER_OPTIONS}
                onChange={(v) => onUpdate({ reminderLeadMin: v })}
                ariaLabel="日程提醒时间"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">通知形式</span>
              <span className="settings-row-desc">
                仅作用于日程提醒
              </span>
            </div>
            <div className="settings-row-control">
              <SetSegmented
                value={s.notifyStyle}
                options={NOTIFY_OPTIONS}
                onChange={(v) => onUpdate({ notifyStyle: v })}
                ariaLabel="通知形式"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">提示音</span>
              <span className="settings-row-desc">
                “不提醒”档仍准时播放
              </span>
            </div>
            <div className="settings-row-control">
              <SetSelect
                value={s.sound}
                options={SOUND_OPTIONS}
                onChange={(v) => {
                  playSound(v);
                  onUpdate({ sound: v });
                }}
                ariaLabel="提示音"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">会议前后缓冲块</span>
              <span className="settings-row-desc">
                会议前后自动标注会前 10 分钟 / 会后 15 分钟缓冲（纯展示，排期会避开会前）
              </span>
            </div>
            <div className="settings-row-control">
              <SetToggle
                checked={s.meetingBufferEnabled}
                onChange={(v) => onUpdate({ meetingBufferEnabled: v })}
                ariaLabel="会议前后缓冲块"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">助手消息轻提示音</span>
              <span className="settings-row-desc">
                简报与预警到达时轻响一次，关闭后仅显示角标
              </span>
            </div>
            <div className="settings-row-control">
              <SetToggle
                checked={s.assistantChime}
                onChange={(v) => onUpdate({ assistantChime: v })}
                ariaLabel="助手消息轻提示音"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default GeneralSettings;
