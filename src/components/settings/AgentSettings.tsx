// "智能体"设置页（阶段二）：AI 主开关 + 天气城市（带探测回执测试钮）。设置项为
// 受控组件（变更经 onUpdate(patch) 上抛 App 统一乐观更新 + 持久化）。晨间简报 /
// 数据采集（含自动收录与调用预算）/ 立即采集 / 夜间报点等定时相关项已全部迁
// 「定时任务」页（2026-10-21 复查批 D1 撤本页「数据采集」组）；行样式复用通用
// 偏好的 .settings-* 类（CSS 全局生效，import 同文件去重）
import { useRef, useState } from "react";
import { testWeatherCity } from "../../lib/api";
import type { Settings } from "../../lib/settings";
import AiUsageCard from "./AiUsageCard";
import { SetInput, SetToggle } from "./SettingsControls";
import "../../styles/settings-skeleton.css";

function AgentSettings({
  settings: s,
  onUpdate,
}: {
  settings: Settings;
  onUpdate: (patch: Partial<Settings>) => void;
}) {
  // 天气探测回执（2026-10-21 复查批 D2）：错拼静默失效曾无从发现——测试钮命中
  // 回"已识别：城市, 地区"，未命中直显后端 422 detail
  const [weatherHint, setWeatherHint] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [testingCity, setTestingCity] = useState(false);
  const cityDraftRef = useRef<string | null>(null);

  const testCity = () => {
    const city = (cityDraftRef.current ?? s.weatherCity ?? "").trim();
    if (!city) {
      setWeatherHint({ ok: false, text: "先填写城市名再测试" });
      return;
    }
    setTestingCity(true);
    testWeatherCity(city)
      .then((r) => setWeatherHint({ ok: true, text: `已识别：${r.resolved}` }))
      .catch((e) => {
        const detail = (e as { detail?: string }).detail;
        setWeatherHint({
          ok: false,
          text: detail ?? "探测失败：后端服务不可用",
        });
      })
      .finally(() => setTestingCity(false));
  };

  return (
    <div className="settings-body">
      <div className="settings-page-head">
        <span className="settings-page-title">智能体</span>
        <span className="settings-page-sub">AI 助手开关与相关设置</span>
      </div>

      <div className="settings-group">
        <span className="settings-group-title">AI 助手</span>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">启用 AI 助手</span>
              <span className="settings-row-desc">
                关闭后对话、简报与夜间整理全部停用
              </span>
            </div>
            <div className="settings-row-control">
              <SetToggle
                checked={s.aiEnabled}
                onChange={(v) => onUpdate({ aiEnabled: v })}
                ariaLabel="启用 AI 助手"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">
                长任务自动拆解提醒
                {!s.aiEnabled && (
                  <span className="settings-inline-badge bad">已随 AI 关闭</span>
                )}
              </span>
              <span className="settings-row-desc">
                新建或调长超过 2 小时的非会议任务时提醒拆解
              </span>
            </div>
            <div className="settings-row-control">
              <SetToggle
                checked={s.longTaskSplitPrompt}
                disabled={!s.aiEnabled}
                onChange={(v) => onUpdate({ longTaskSplitPrompt: v })}
                ariaLabel="长任务自动拆解提醒"
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-name">
                天气城市
                {!s.aiEnabled && (
                  <span className="settings-inline-badge bad">已随 AI 关闭</span>
                )}
              </span>
              <span className="settings-row-desc">
                供排期与问答参考天气预报，留空停用
              </span>
              {weatherHint && (
                <span
                  role="status"
                  className={`settings-feedback-line${weatherHint.ok ? " ok" : " bad"}`}
                >
                  {weatherHint.text}
                </span>
              )}
            </div>
            <div className="settings-row-control">
              <SetInput
                value={s.weatherCity ?? ""}
                placeholder="如：杭州"
                disabled={!s.aiEnabled}
                ariaLabel="天气城市"
                onDraft={(v) => {
                  cityDraftRef.current = v;
                  setWeatherHint(null);
                }}
                onChange={(v) => {
                  cityDraftRef.current = null;
                  onUpdate({ weatherCity: v });
                }}
              />
              <button
                type="button"
                className="settings-action-btn"
                disabled={!s.aiEnabled || testingCity}
                onClick={testCity}
              >
                {testingCity ? "测试中…" : "测试"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* AI 用量（2026-11-17 批 3；同日打磨去成本列）：本设备遥测聚合 */}
      <AiUsageCard />
    </div>
  );
}

export default AgentSettings;
