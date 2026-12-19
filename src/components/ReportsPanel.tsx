// 统计报告页（中栏）：「幕僚案头」三视图重组——
//   ① 案头简报（默认首屏，≤4 组）：精炼结论条（总评 + 可展开完整分析）→
//      幕僚指标带（时间容量 / 推进节奏 / 待清积压双下钻）→
//      待你拍板（最新建议打卡 + 本周估时校准合一）→ 核心分布双栏（趋势 + 项目花费）
//   ② 时间与精力：精力画像与作息规则 → 习惯热力图与优先级分布 → 五维均衡与执行细项
//   ③ 周期复盘：周/月报全文留档与历史归档（统一打卡顺序，支持取消与明文报错）
// 容器查询（@container report）响应真实可用宽度，确保打开右栏统计问答时布局不挤崩。
import { memo, useEffect, useRef, useState } from "react";
import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  FileDown,
  Flame,
  HeartPulse,
  ImageDown,
  Inbox,
  LineChart,
  ListChecks,
  ListFilter,
  MessageCircle,
  PieChart,
  RefreshCw,
  Square,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import EmptyState from "./EmptyState";
import remarkGfm from "remark-gfm";
import {
  createTask,
  exportStatsImage,
  exportStatsReport,
  fetchStatsInsight,
  fetchStatsReports,
  fetchStatsSummary,
  generateStatsReport,
  setStatsAdvice,
  toFrontendTask,
  type StatsAdviceItem,
  type StatsReportRow,
  type StatsSummary,
} from "../lib/api";
import { notifyPeer } from "../lib/sync";
import { upsertTasks } from "../lib/taskStore";
import { saveStatsImagePath, saveStatsReportPath } from "../lib/tauri";
import WeeklyCalibration from "./WeeklyCalibration";
import EnergyCurve from "./EnergyCurve";
import { HBars } from "./StatsCharts";
import HealthRadar from "./HealthRadar";
import HabitHeatmap from "./HabitHeatmap";
import MultiLineTrend from "./MultiLineTrend";
import "./ReportsPanel.css";

const RANGES = [7, 30, 90] as const;
type RangeDays = (typeof RANGES)[number];

type ReportTab = "brief" | "time" | "review";
const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: "brief", label: "概览" },
  { id: "time", label: "时段与习惯" },
  { id: "review", label: "周报月报" },
];

const fmtHours = (mins: number) =>
  mins >= 5760 ? `${(mins / 60).toFixed(0)}h` : `${(mins / 60).toFixed(1)}h`;

const fmtClock = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** 较上期变化徽章：0 不渲染；下跌采用温和橙色而非朱批红（非需立即决断错误） */
const DeltaBadge = ({
  value,
  fmt,
  label,
}: {
  value: number;
  fmt?: (n: number) => string;
  label?: string;
}) => {
  if (value === 0) return null;
  const txt = `${value > 0 ? "+" : "-"}${fmt ? fmt(Math.abs(value)) : Math.abs(value)}`;
  return (
    <span
      className={`report-delta ${value > 0 ? "up" : "down"}`}
      aria-label={`${label ? `${label}，` : ""}较上期${value > 0 ? "增加" : "减少"} ${fmt ? fmt(Math.abs(value)) : Math.abs(value)}`}
      title={`较上一周期 ${txt}`}
    >
      {txt}
    </span>
  );
};

/** 个人常态文字对比（替代裸红绿箭头，语义自明且色盲友好） */
const BaselineTag = ({
  current,
  baseline,
  positive = true,
}: {
  current: number;
  baseline: number;
  positive?: boolean;
}) => {
  if (Math.abs(current - baseline) < 0.01) return null;
  const isUp = current > baseline;
  const isGood = positive ? isUp : !isUp;
  return (
    <span
      className={`report-baseline-tag ${isGood ? "good" : "warn"}`}
      title={`历史均值：${typeof baseline === "number" ? baseline.toFixed(2) : baseline}`}
    >
      {isUp ? "高于均值" : "低于均值"}
    </span>
  );
};

const fmtReportDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

const fmtPeriodRange = (type: "week" | "month", startIso: string) => {
  const s = new Date(startIso);
  if (Number.isNaN(s.getTime())) return "—";
  const e = new Date(s);
  if (type === "week") e.setDate(e.getDate() + 6);
  else e.setMonth(e.getMonth() + 1, 0);
  return `${fmtReportDate(startIso)}~${fmtReportDate(e.toISOString())}`;
};

type AdviceEntry = {
  text: string;
  status: "proposed" | "completed" | "dropped" | "inboxed";
  todo_id?: string | null;
};

const ADVICE_PRIO_TAG = /^(?:[-*•]\s*)?(?:\*\*)?\[(高|中|低)优\](?:\*\*)?\s*/;
const PRIO_TAG = /\[(高|中|低)优\]/g;

/** 拆分 AI 洞察：提取【总评】首段作为首屏精炼结论，其余按需展开 */
const splitInsightSummary = (raw: string): { headline: string; rest: string } => {
  const m = raw.match(/【总评】[ \t]*\n?([\s\S]*?)(?=\n【|$)/);
  if (m && m[1]?.trim()) {
    const headline = m[1].trim().replace(/\n+/g, " ");
    const rest = raw.replace(m[0], "").trim();
    return { headline, rest };
  }
  const firstPara = raw.trim().split(/\n{2,}/)[0] ?? "";
  const rest = raw.trim().slice(firstPara.length).trim();
  return { headline: firstPara.replace(/^#+\s*/, "").trim(), rest };
};

const prepInsightMd = (raw: string) =>
  raw.replace(/^【([^】]+)】[ \t]*/gm, "## $1\n").replace(PRIO_TAG, "`$&`");

const prepReportMd = (raw: string) =>
  raw
    .replace(/^【总评】[ \t]*(.+)$/gm, "> **总评** ｜ $1")
    .replace(/^【([^】]+)】[ \t]*/gm, "## $1\n")
    .replace(PRIO_TAG, "`$&`");

function MdCode({ children, className }: React.ComponentPropsWithoutRef<"code">) {
  const text = String(children ?? "");
  if (text === "[高优]") return <code className="high">{text}</code>;
  if (text === "[中优]") return <code className="mid">{text}</code>;
  if (text === "[低优]") return <code className="low">{text}</code>;
  return <code className={className}>{children}</code>;
}

const mdComponents = { code: MdCode };

const normalizeAdvice = (
  items: (StatsAdviceItem | string)[] | undefined | null,
): AdviceEntry[] =>
  (items ?? [])
    .map((it) => (typeof it === "string" ? { text: it, status: "proposed" as const } : it))
    .filter((it) => it.text);

/** 建议打卡清单：支持完成/放弃/转待办；离开 inboxed 仅更新状态并保留收件箱任务，
 *  严禁静默物理删除用户可能已编辑过的待办。所有失败均就地明文提示。 */
function AdviceChecklist({
  report,
  onUpdate,
  title = "建议清单",
  embedded = false,
}: {
  report: StatsReportRow;
  onUpdate: (row: StatsReportRow) => void;
  title?: string;
  embedded?: boolean;
}) {
  const items = normalizeAdvice(report.payload?.advice_items);
  const [busy, setBusy] = useState<number | null>(null);
  const [todoBusy, setTodoBusy] = useState<number | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  if (items.length === 0) return null;

  const toggle = async (index: number, next: AdviceEntry["status"]) => {
    setBusy(index);
    setErrorText(null);
    try {
      const cur = items[index];
      const leavingInbox = cur?.status === "inboxed" && next !== "inboxed";
      onUpdate(
        await setStatsAdvice(report.id, index, next, leavingInbox ? null : undefined),
      );
    } catch (e) {
      setErrorText(e instanceof Error ? `打卡失败：${e.message}` : "打卡失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  const toTodo = async (index: number, text: string) => {
    setTodoBusy(index);
    setErrorText(null);
    try {
      const created = await createTask({ title: text.slice(0, 30) });
      const feTask = toFrontendTask(created, new Map());
      upsertTasks([feTask]);
      notifyPeer("main", { kind: "upsert", tasks: [feTask] });
      onUpdate(await setStatsAdvice(report.id, index, "inboxed", created.id));
    } catch (e) {
      setErrorText(e instanceof Error ? `转待办失败：${e.message}` : "转待办失败，请重试");
    } finally {
      setTodoBusy(null);
    }
  };

  return (
    <div className={`report-advice${embedded ? " embedded" : ""}`}>
      <div className="report-advice-head">
        <span className="report-advice-title">
          <ListChecks size={12} strokeWidth={2} />
          {title}
        </span>
        {errorText ? (
          <span className="report-advice-hint bad" role="alert" title={errorText}>
            {errorText}
          </span>
        ) : (
          <span className="report-advice-hint">完成 · 放弃 · 转待办</span>
        )}
      </div>
      {items.map((it, i) => {
        const prio = it.text.match(ADVICE_PRIO_TAG);
        const prioChip = prio?.[1];
        const textBody = prio ? it.text.slice(prio[0].length) : it.text;
        const inboxed = it.status === "inboxed";
        return (
          <div key={i} className={`report-advice-item ${it.status}`}>
            <span className={`report-advice-text${it.status === "completed" ? " done" : ""}`}>
              {prioChip && (
                <code className={prioChip === "高" ? "high" : prioChip === "中" ? "mid" : "low"}>
                  {`[${prioChip}优]`}
                </code>
              )}
              {textBody}
            </span>
            <span className="report-advice-tail">
              {it.status !== "proposed" && (
                <span className={`report-advice-tag ${it.status}`}>
                  {it.status === "completed" ? "已完成" : it.status === "dropped" ? "已放弃" : "已入待办"}
                </span>
              )}
              <span className="report-advice-ops">
                <button
                  type="button"
                  className={it.status === "completed" ? "on" : ""}
                  aria-pressed={it.status === "completed"}
                  disabled={busy === i}
                  aria-label="标记完成"
                  title="标记完成"
                  onClick={() => toggle(i, it.status === "completed" ? "proposed" : "completed")}
                >
                  <Check size={12} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className={it.status === "dropped" ? "on warn" : ""}
                  aria-pressed={it.status === "dropped"}
                  disabled={busy === i}
                  aria-label="标记放弃"
                  title="标记放弃（下期不再追问）"
                  onClick={() => toggle(i, it.status === "dropped" ? "proposed" : "dropped")}
                >
                  <X size={12} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className={inboxed ? "on" : ""}
                  aria-pressed={inboxed}
                  disabled={todoBusy === i || inboxed}
                  aria-label="转入待办"
                  title={inboxed ? "已入待办（收件箱可见）" : "加入收件箱变成行动"}
                  onClick={() => toTodo(i, textBody)}
                >
                  {inboxed ? <Check size={12} strokeWidth={2} /> : <Inbox size={12} strokeWidth={2} />}
                </button>
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 五维均衡历史趋势：mini 折线（旧→新） */
function HealthTrend({ history, current }: { history: number[]; current: number }) {
  const points = [...history, current].slice(-8);
  if (points.length < 2) return null;
  const w = 148;
  const h = 26;
  const min = Math.min(...points, 40);
  const max = Math.max(...points, 100);
  const span = max - min || 1;
  const step = w / (points.length - 1);
  const ys = points.map((v) => h - 3 - ((v - min) / span) * (h - 6));
  const coords = points.map((_, i) => `${(i * step).toFixed(1)},${ys[i].toFixed(1)}`);
  return (
    <div
      className="report-health-trend"
      title={`近 ${points.length} 期五维均值：${points.join(" → ")}`}
    >
      <span className="report-health-trend-label">近 {points.length} 期走势</span>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        <polyline
          points={coords.join(" ")}
          fill="none"
          stroke="var(--chart-1)"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={w} cy={ys[ys.length - 1]} r={2.4} fill="var(--chart-1)" />
      </svg>
      <span className="report-health-trend-value">{points[points.length - 1]}</span>
    </div>
  );
}

const KVRow = ({ label, value, title }: { label: string; value: string; title?: string }) => (
  <div className="report-kv-row" title={title}>
    <span className="report-kv-label">{label}</span>
    <span className="report-kv-val">{value}</span>
  </div>
);

function ReportsPanel({
  days,
  onDaysChange,
  onOpenProject,
  onOpenInbox,
  onOpenDataSource,
  dsPending,
  refreshKey,
  onOpenMemory,
  chatOpen,
  onToggleChat,
  style,
}: {
  days: RangeDays;
  onDaysChange: (d: RangeDays) => void;
  onOpenMemory?: () => void;
  onOpenProject?: (name: string) => void;
  onOpenInbox?: () => void;
  onOpenDataSource?: () => void;
  dsPending?: number;
  refreshKey?: number;
  chatOpen?: boolean;
  onToggleChat?: () => void;
  style?: React.CSSProperties;
}) {
  const [activeTab, setActiveTab] = useState<ReportTab>("brief");
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [heatmapMode, setHeatmapMode] = useState<"done" | "defer">("done");
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summarySeq, setSummarySeq] = useState(0);

  const [insight, setInsight] = useState<string | null>(null);
  const [insightUpdatedAt, setInsightUpdatedAt] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [insightExpanded, setInsightExpanded] = useState(false);
  const insightAbortRef = useRef<AbortController | null>(null);

  const [reports, setReports] = useState<StatsReportRow[]>([]);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [reportsSeq, setReportsSeq] = useState(0);
  const [generating, setGenerating] = useState<"week" | "month" | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);

  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hint, setHint] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  const hintTimer = useRef<number | undefined>(undefined);

  const bodyInnerRef = useRef<HTMLDivElement>(null);
  const [capturing, setCapturing] = useState(false);
  const [imgHint, setImgHint] = useState<{ ok: boolean; text: string } | null>(null);
  const imgHintTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    setSummaryError(null);
    fetchStatsSummary(days)
      .then((s) => alive && setSummary(s))
      .catch((e) => {
        if (!alive) return;
        setSummaryError(e instanceof Error ? e.message : "统计加载失败");
      });
    return () => {
      alive = false;
    };
  }, [days, summarySeq]);

  const loadInsight = (refresh: boolean) => {
    insightAbortRef.current?.abort();
    const controller = new AbortController();
    insightAbortRef.current = controller;
    setInsightLoading(true);
    setInsightError(null);
    fetchStatsInsight(days, refresh, controller.signal)
      .then((text) => {
        if (controller.signal.aborted) return;
        setInsight(text);
        setInsightUpdatedAt(fmtClock(new Date()));
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setInsightError(e instanceof Error ? e.message : "小结生成失败");
      })
      .finally(() => {
        if (insightAbortRef.current === controller) {
          insightAbortRef.current = null;
          setInsightLoading(false);
        }
      });
  };

  useEffect(() => {
    loadInsight(false);
    return () => insightAbortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- days 变化重拉，AbortController 保证并发取消
  }, [days]);

  useEffect(() => {
    let alive = true;
    setReportsError(null);
    fetchStatsReports()
      .then((rows) => alive && setReports(rows))
      .catch((e) => {
        if (!alive) return;
        setReportsError(e instanceof Error ? e.message : "历史报告读取失败");
      });
    return () => {
      alive = false;
    };
  }, [refreshKey, reportsSeq]);

  useEffect(
    () => () => {
      window.clearTimeout(copyTimer.current);
      window.clearTimeout(hintTimer.current);
      window.clearTimeout(imgHintTimer.current);
      insightAbortRef.current?.abort();
      genAbortRef.current?.abort();
    },
    [],
  );

  const doGenerate = async (period: "week" | "month") => {
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setGenerating(period);
    setGenError(null);
    try {
      const row = await generateStatsReport(period, controller.signal);
      if (controller.signal.aborted) return;
      setReports((list) => [row, ...list]);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setGenError(e instanceof Error ? `生成失败：${e.message}` : "报告生成失败，请稍后重试。");
    } finally {
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
        setGenerating(null);
      }
    }
  };

  const patchReport = (row: StatsReportRow) =>
    setReports((list) => list.map((r) => (r.id === row.id ? row : r)));

  const doCopy = (r: StatsReportRow) => {
    navigator.clipboard
      .writeText(r.content)
      .then(() => {
        setCopiedId(r.id);
        window.clearTimeout(copyTimer.current);
        copyTimer.current = window.setTimeout(() => setCopiedId(null), 2000);
      })
      .catch(() => {
        setHint({ id: r.id, ok: false, text: "复制失败，请手动选中复制" });
        window.clearTimeout(hintTimer.current);
        hintTimer.current = window.setTimeout(() => setHint(null), 3000);
      });
  };

  const doExport = async (r: StatsReportRow) => {
    const label = r.period_type === "week" ? "周报" : "月报";
    const path = await saveStatsReportPath(`clara-${label}-${r.period_start.slice(0, 10)}.md`);
    if (!path) return;
    try {
      await exportStatsReport(r.id, path);
      setHint({ id: r.id, ok: true, text: "已导出" });
    } catch (e) {
      const detail = (e as Error & { detail?: string }).detail;
      setHint({ id: r.id, ok: false, text: detail || "导出失败" });
    } finally {
      window.clearTimeout(hintTimer.current);
      hintTimer.current = window.setTimeout(() => setHint(null), 3000);
    }
  };

  /** PNG 导出：按当前所在视图捕获 .report-body-inner，文件名包含视图名 */
  const doExportImage = async () => {
    const el = bodyInnerRef.current;
    if (!el || capturing) return;
    const now = new Date();
    const tag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const tabLabel = REPORT_TABS.find((t) => t.id === activeTab)?.label ?? "概览";
    const path = await saveStatsImagePath(`clara-${tabLabel}-近${days}天-${tag}.png`);
    if (!path) return;
    setCapturing(true);
    try {
      await document.fonts.ready;
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
      const { default: html2canvas } = await import("html2canvas");
      const side = Math.max(el.scrollWidth, el.scrollHeight, 1);
      const canvas = await html2canvas(el, {
        scale: Math.min(2, 16000 / side),
        backgroundColor: getComputedStyle(document.documentElement)
          .getPropertyValue("--bg-app")
          .trim(),
        logging: false,
        windowWidth: el.scrollWidth,
        windowHeight: el.scrollHeight,
      });
      const dataUrl = canvas.toDataURL("image/png");
      await exportStatsImage(path, dataUrl.slice(dataUrl.indexOf(",") + 1));
      setImgHint({ ok: true, text: "已导出图片" });
    } catch (e) {
      const detail = (e as Error & { detail?: string }).detail;
      setImgHint({ ok: false, text: detail || "导出图片失败" });
    } finally {
      setCapturing(false);
      window.clearTimeout(imgHintTimer.current);
      imgHintTimer.current = window.setTimeout(() => setImgHint(null), 3000);
    }
  };

  const ov = summary?.overview;
  const rhythm = summary?.rhythm;
  const habits = summary?.habits;
  const latest = reports[0];
  const history = reports.slice(1);
  const insightParts = insight ? splitInsightSummary(insight) : null;
  const latestHasAdvice = Boolean(latest && normalizeAdvice(latest.payload?.advice_items).length > 0);

  return (
    <section className={`report-page${capturing ? " report-capturing" : ""}`} style={style}>
      <header className="report-page-head">
        <div className="report-head-left">
          <h1 className="report-page-title">统计报告</h1>
          <div className="report-segmented" role="tablist" aria-label="统计报告视图">
            {REPORT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`report-seg-btn${activeTab === tab.id ? " active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="report-head-controls">
          <div className="report-segmented" role="group" aria-label="统计时间范围">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={days === r}
                className={`report-seg-btn tabular${days === r ? " active" : ""}`}
                onClick={() => onDaysChange(r)}
              >
                近{r}天
              </button>
            ))}
          </div>
          <button
            type="button"
            className="model-btn ghost report-export-btn"
            onClick={doExportImage}
            disabled={capturing || !summary}
            title="导出当前视图为 PNG 图片"
          >
            {imgHint ? (
              <span className={`report-export-hint${imgHint.ok ? " ok" : " bad"}`}>
                {imgHint.text}
              </span>
            ) : (
              <>
                <ImageDown size={14} strokeWidth={2} />
                {capturing ? "截图中…" : "导出图片"}
              </>
            )}
          </button>
          <button
            type="button"
            className={`report-icon-btn-md${chatOpen ? " active" : ""}`}
            aria-pressed={Boolean(chatOpen)}
            onClick={() => onToggleChat?.()}
            title={chatOpen ? "收起统计问答面板" : "基于当前统计数据提问"}
            aria-label={chatOpen ? "收起统计问答面板" : "打开统计问答面板"}
          >
            <MessageCircle size={15} strokeWidth={2} />
          </button>
        </div>
      </header>

      <div className="report-body">
        {!summary || !ov ? (
          summaryError ? (
            <EmptyState
              tone="error"
              title="统计数据加载失败"
              description={summaryError}
              action={{ label: "重试", onClick: () => setSummarySeq((n) => n + 1) }}
            />
          ) : (
            <div className="report-loading">加载统计数据中…</div>
          )
        ) : (
          <div className="report-body-inner" ref={bodyInnerRef}>
            {/* ===== 视图 1：案头简报（默认首屏 · ≤4 组） ===== */}
            {activeTab === "brief" && (
              <>
                {/* ① 本期小结（首屏只显示总评，其余按需展开） */}
                <section className="report-card report-brief-strip">
                  <div className="report-brief-head">
                    <h2 className="report-card-title">本期小结</h2>
                    <span className="report-scope-pill">近 {days} 天</span>
                    {insightUpdatedAt && !insightLoading && (
                      <span className="report-meta-time">{insightUpdatedAt} 更新</span>
                    )}
                    <div className="report-brief-ops">
                      {insightParts?.rest && (
                        <button
                          type="button"
                          className="report-text-link"
                          aria-expanded={insightExpanded}
                          onClick={() => setInsightExpanded((v) => !v)}
                        >
                          {insightExpanded ? "收起详情" : "展开详情"}
                        </button>
                      )}
                      {insightLoading ? (
                        <button
                          type="button"
                          className="report-icon-btn-sm"
                          onClick={() => insightAbortRef.current?.abort()}
                          title="取消"
                          aria-label="取消生成"
                        >
                          <Square size={11} strokeWidth={2} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="report-icon-btn-sm"
                          onClick={() => loadInsight(true)}
                          title="刷新（跳过缓存）"
                          aria-label="刷新小结"
                        >
                          <RefreshCw size={12} strokeWidth={2} />
                        </button>
                      )}
                    </div>
                  </div>
                  {insightLoading ? (
                    <div className="report-brief-loading">加载中…</div>
                  ) : insightError ? (
                    <div className="report-inline-error">
                      <span>{insightError}</span>
                      <button
                        type="button"
                        className="model-btn ghost report-mini-btn"
                        onClick={() => loadInsight(true)}
                      >
                        重试
                      </button>
                    </div>
                  ) : insightParts ? (
                    <>
                      <p className="report-brief-headline">{insightParts.headline}</p>
                      {insightExpanded && insightParts.rest && (
                        <div className="report-insight-content">
                          <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
                            {prepInsightMd(insightParts.rest)}
                          </ReactMarkdown>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="report-inline-error">
                      <span>暂无小结</span>
                      <button
                        type="button"
                        className="model-btn ghost report-mini-btn"
                        onClick={() => loadInsight(true)}
                      >
                        生成小结
                      </button>
                    </div>
                  )}
                </section>

                {/* ② 核心指标带（3 组紧凑卡：时间投入 / 完成情况 / 待处理） */}
                <div className="report-metric-band">
                  <section className="report-card report-metric-group">
                    <h3 className="report-metric-title">时间投入</h3>
                    <div className="report-metric-rows">
                      <div className="report-metric-row">
                        <span className="report-metric-label">排期总时长</span>
                        <span className="report-metric-val-wrap">
                          <span className="report-metric-val">{fmtHours(ov.scheduled_minutes)}</span>
                          <DeltaBadge value={ov.delta.scheduled_minutes} fmt={fmtHours} label="排期总时长" />
                        </span>
                      </div>
                      <div className="report-metric-row">
                        <span className="report-metric-label">时间负载率</span>
                        <span className="report-metric-val-wrap">
                          <span className="report-metric-val">{Math.round(ov.load_rate * 100)}%</span>
                          {summary.prev_avg?.load_rate != null && summary.prev_avg.load_rate > 0 && (
                            <BaselineTag
                              current={ov.load_rate}
                              baseline={summary.prev_avg.load_rate}
                              positive={ov.load_rate <= 1.0}
                            />
                          )}
                        </span>
                      </div>
                    </div>
                  </section>

                  <section className="report-card report-metric-group">
                    <h3 className="report-metric-title">完成情况</h3>
                    <div className="report-metric-rows">
                      <div className="report-metric-row">
                        <span className="report-metric-label">完成待办</span>
                        <span className="report-metric-val-wrap">
                          <span className="report-metric-val">{ov.todos_done}</span>
                          <DeltaBadge value={ov.delta.todos_done} label="完成待办" />
                        </span>
                      </div>
                      <div className="report-metric-row">
                        <span className="report-metric-label">日程发生</span>
                        <span className="report-metric-val-wrap">
                          <span className="report-metric-val">{ov.events_held}</span>
                          <DeltaBadge value={ov.delta.events_held} label="日程发生" />
                        </span>
                      </div>
                      <div className="report-metric-row">
                        <span className="report-metric-label">待办消化率</span>
                        <span className="report-metric-val-wrap">
                          <span className="report-metric-val">
                            {ov.todo_digest_rate !== null
                              ? `${Math.round(ov.todo_digest_rate * 100)}%`
                              : "—"}
                          </span>
                          {summary.prev_avg?.todo_digest_rate != null &&
                            ov.todo_digest_rate !== null && (
                              <BaselineTag
                                current={ov.todo_digest_rate}
                                baseline={summary.prev_avg.todo_digest_rate}
                              />
                            )}
                        </span>
                      </div>
                    </div>
                  </section>

                  <section className="report-card report-metric-group">
                    <h3 className="report-metric-title">待处理</h3>
                    <div className="report-metric-rows">
                      <button
                        type="button"
                        className="report-metric-link-row"
                        disabled={!onOpenInbox}
                        onClick={onOpenInbox}
                        title="前往收件箱处理未排期待办"
                      >
                        <span className="report-metric-label">收件箱待办</span>
                        <span className="report-metric-val accent">{ov.inbox_backlog}</span>
                      </button>
                      <button
                        type="button"
                        className="report-metric-link-row"
                        disabled={!onOpenDataSource}
                        onClick={onOpenDataSource}
                        title="前往数据源确认采集条目"
                      >
                        <span className="report-metric-label">数据源待确认</span>
                        <span className="report-metric-val">{dsPending ?? 0}</span>
                      </button>
                    </div>
                  </section>
                </div>

                {/* ③ 待处理建议：最新报告建议 + 估时校准合一 */}
                <section className="report-card report-decisions">
                  <div className="report-card-head">
                    <h2 className="report-card-title">
                      <ListChecks size={13} strokeWidth={2} className="report-title-ico" />
                      待处理建议
                    </h2>
                    {latest && (
                      <button
                        type="button"
                        className="report-text-link"
                        onClick={() => setActiveTab("review")}
                      >
                        查看最新{latest.period_type === "week" ? "周报" : "月报"}
                      </button>
                    )}
                  </div>
                  {latestHasAdvice && latest && (
                    <AdviceChecklist
                      report={latest}
                      onUpdate={patchReport}
                      title={`最近${latest.period_type === "week" ? "周报" : "月报"}的建议`}
                      embedded
                    />
                  )}
                  <WeeklyCalibration refreshKey={refreshKey} embedded />
                  {!latestHasAdvice && (
                    <div className="report-decisions-empty">
                      <span>暂无待处理的建议，可在「周报月报」中生成最新报告。</span>
                      <button
                        type="button"
                        className="model-btn ghost report-mini-btn"
                        onClick={() => setActiveTab("review")}
                      >
                        去生成
                      </button>
                    </div>
                  )}
                </section>

                {/* ④ 核心分布双栏：趋势折线 + 项目花费下钻 */}
                <div className="report-duo">
                  <section className="report-card">
                    <h3 className="report-card-title">
                      <LineChart size={13} strokeWidth={2} className="report-title-ico" />
                      每日趋势（完成与花费）
                    </h3>
                    <MultiLineTrend
                      data={summary.daily_done.map((d) => ({
                        date: d.date,
                        todos: d.todos,
                        events: d.events,
                        minutes: d.minutes,
                      }))}
                    />
                  </section>
                  <section className="report-card">
                    <h3
                      className="report-card-title"
                      title="按已发生日程实例的排期计划时长近似（全天不计）"
                    >
                      <PieChart size={13} strokeWidth={2} className="report-title-ico" />
                      时间花费 · 按项目（计划时长）
                    </h3>
                    {summary.by_project.length > 0 ? (
                      <>
                        <HBars
                          rows={summary.by_project.slice(0, 8).map((r) => ({
                            label: r.name,
                            value: r.minutes,
                            noDrill: r.name === "未归类",
                          }))}
                          fmtValue={fmtHours}
                          onRowClick={onOpenProject}
                        />
                        {summary.behavior.avg_delta_min !== null && (
                          <span className="report-card-footnote">
                            按排期计划时长近似；实际平均比预估
                            {summary.behavior.avg_delta_min > 0 ? "多" : "少"}
                            {Math.abs(summary.behavior.avg_delta_min)} 分钟/项
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="report-empty">窗口内暂无已完成日程</span>
                    )}
                  </section>
                </div>
              </>
            )}

            {/* ===== 视图 2：时间与精力（深度分析） ===== */}
            {activeTab === "time" && (
              <>
                <EnergyCurve days={days} onOpenMemory={onOpenMemory} />

                <div className="report-duo">
                  {habits && (
                    <section className="report-card report-habits">
                      <div className="report-card-head">
                        <h3 className="report-card-title">
                          <Flame size={13} strokeWidth={2} className="report-title-ico" />
                          时段热力图
                        </h3>
                        {habits.heatmap_done && habits.heatmap_defer && (
                          <div className="report-segmented compact" role="group" aria-label="热力图维度">
                            <button
                              type="button"
                              aria-pressed={heatmapMode === "done"}
                              className={`report-seg-btn${heatmapMode === "done" ? " active" : ""}`}
                              onClick={() => setHeatmapMode("done")}
                            >
                              完成分布
                            </button>
                            <button
                              type="button"
                              aria-pressed={heatmapMode === "defer"}
                              className={`report-seg-btn${heatmapMode === "defer" ? " active" : ""}`}
                              onClick={() => setHeatmapMode("defer")}
                            >
                              推迟热点
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="report-habits-body">
                        {habits.top_project && habits.top_project_pct && (
                          <div className="report-habit-chips">
                            <span className="report-habit-chip">
                              最常投入项目 · {habits.top_project} {habits.top_project_pct}%
                            </span>
                          </div>
                        )}
                        {(heatmapMode === "defer" ? habits.heatmap_defer : habits.heatmap_done) ? (
                          <HabitHeatmap
                            data={
                              heatmapMode === "defer"
                                ? habits.heatmap_defer!
                                : habits.heatmap_done!
                            }
                            mode={heatmapMode}
                          />
                        ) : (
                          <span className="report-empty">暂无时段数据</span>
                        )}
                      </div>
                    </section>
                  )}

                  <section className="report-card">
                    <h3 className="report-card-title">
                      <ListFilter size={13} strokeWidth={2} className="report-title-ico" />
                      完成分布 · 按优先级
                    </h3>
                    {ov.todos_done > 0 ? (
                      <HBars
                        rows={[
                          { label: "高", value: summary.by_priority.high, color: "var(--danger)" },
                          { label: "中", value: summary.by_priority.medium, color: "var(--orange)" },
                          { label: "低", value: summary.by_priority.low, color: "var(--green)" },
                        ]}
                      />
                    ) : (
                      <span className="report-empty">窗口内暂无完成待办</span>
                    )}
                    {habits && (
                      <div className="report-prio-rates">
                        {(["high", "medium", "low"] as const).map((k) => {
                          const p = habits.priority_completion[k];
                          if (!p || p.rate === null) return null;
                          const label = k === "high" ? "高优" : k === "medium" ? "中优" : "低优";
                          return (
                            <span key={k} className="report-habit-chip">
                              {label}完成率 {Math.round(p.rate * 100)}%
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                <div className="report-duo">
                  {summary.health && (
                    <section className="report-card report-radar-card">
                      <h3 className="report-card-title">
                        <HeartPulse size={13} strokeWidth={2} className="report-title-ico" />
                        五维分布
                      </h3>
                      <HealthRadar
                        dimensions={summary.health.dimensions}
                        labels={summary.health.labels}
                        total={summary.health.total}
                        size={212}
                      />
                      <HealthTrend
                        history={[...reports]
                          .reverse()
                          .flatMap((r) => (r.payload?.health?.total != null ? [r.payload.health.total] : []))
                          .slice(-7)}
                        current={summary.health.total}
                      />
                    </section>
                  )}

                  <section className="report-card">
                    <div className="report-card-head">
                      <h3 className="report-card-title">
                        <Activity size={13} strokeWidth={2} className="report-title-ico" />
                        执行明细
                      </h3>
                      <span className="report-scope-pill">含近14天统计</span>
                    </div>
                    <div className="report-kv">
                      {rhythm && (
                        <>
                          <KVRow label="计划排期（近14天）" value={`${rhythm.planned_count} 项`} />
                          <KVRow label="勾选完成（近14天）" value={`${rhythm.done_count} 项`} />
                          <KVRow
                            label="完成任务均时长"
                            value={rhythm.avg_done_mins !== null ? fmtHours(rhythm.avg_done_mins) : "—"}
                          />
                          {rhythm.top_deferred.length > 0 && (
                            <KVRow
                              label="最常改期任务"
                              value={`${rhythm.top_deferred[0].title}（${rhythm.top_deferred[0].count} 次）`}
                              title={rhythm.top_deferred[0].title}
                            />
                          )}
                        </>
                      )}
                      <KVRow label="改期次数" value={`${summary.behavior.reschedules} 次`} />
                      <KVRow
                        label="实际与预估偏差"
                        value={
                          summary.behavior.avg_delta_min !== null
                            ? `${summary.behavior.avg_delta_min > 0 ? "+" : ""}${summary.behavior.avg_delta_min} 分钟/项`
                            : "—"
                        }
                      />
                      <KVRow
                        label="待办平均拖延天数"
                        value={summary.lag.todos_days !== null ? `${summary.lag.todos_days} 天` : "—"}
                      />
                      <KVRow
                        label="日程提前规划天数"
                        value={summary.lag.lead_days !== null ? `${summary.lag.lead_days} 天` : "—"}
                      />
                      <KVRow
                        label="AI 建议采纳率（近14天）"
                        value={`${Math.round(summary.ai.adoption.rate * 100)}%（${summary.ai.adoption.accepted_modified}/${summary.ai.adoption.total}）`}
                      />
                    </div>
                  </section>
                </div>
              </>
            )}

            {/* ===== 视图 3：周期复盘（长文留档） ===== */}
            {activeTab === "review" && (
              <section className="report-card report-ai">
                <div className="report-ai-head">
                  <h2 className="report-card-title">周报与月报</h2>
                  <div className="report-ai-actions">
                    {generating !== null ? (
                      <button
                        type="button"
                        className="model-btn ghost report-mini-btn"
                        onClick={() => genAbortRef.current?.abort()}
                      >
                        <Square size={11} strokeWidth={2} />
                        取消生成{generating === "week" ? "周报" : "月报"}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="model-btn primary report-mini-btn"
                          onClick={() => doGenerate("week")}
                        >
                          生成周报
                        </button>
                        <button
                          type="button"
                          className="model-btn ghost report-mini-btn"
                          onClick={() => doGenerate("month")}
                        >
                          生成月报
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {genError && (
                  <div className="report-inline-error" role="alert">
                    <span>{genError}</span>
                    <button
                      type="button"
                      className="model-btn ghost report-mini-btn"
                      onClick={() => setGenError(null)}
                    >
                      知道了
                    </button>
                  </div>
                )}
                {reportsError && (
                  <div className="report-inline-error" role="alert">
                    <span>{reportsError}</span>
                    <button
                      type="button"
                      className="model-btn ghost report-mini-btn"
                      onClick={() => setReportsSeq((n) => n + 1)}
                    >
                      重试
                    </button>
                  </div>
                )}
                {reports.length === 0 ? (
                  <span className="report-empty">
                    还没有报告。每周日晚自动生成周报，也可点右上角手动生成。
                  </span>
                ) : (
                  <>
                    <article className="report-latest">
                      <div className="report-latest-head">
                        <span className={`report-item-type ${latest.period_type}`}>
                          {latest.period_type === "week" ? "周报" : "月报"}
                        </span>
                        <span className="report-item-title">
                          {fmtPeriodRange(latest.period_type, latest.period_start)}
                        </span>
                        <span className="report-item-meta">
                          {fmtReportDate(latest.created_at)} 生成
                        </span>
                        {hint?.id === latest.id && (
                          <span className={`report-item-hint${hint.ok ? "" : " bad"}`}>
                            {hint.text}
                          </span>
                        )}
                        <button
                          type="button"
                          className="report-icon-btn-sm"
                          aria-label="复制 Markdown"
                          title="复制 Markdown"
                          onClick={() => doCopy(latest)}
                        >
                          {copiedId === latest.id ? (
                            <Check size={13} strokeWidth={2} />
                          ) : (
                            <Copy size={13} strokeWidth={2} />
                          )}
                        </button>
                        <button
                          type="button"
                          className="report-icon-btn-sm"
                          aria-label="导出 .md 文件"
                          title="导出 .md 文件"
                          onClick={() => doExport(latest)}
                        >
                          <FileDown size={13} strokeWidth={2} />
                        </button>
                      </div>
                      <AdviceChecklist report={latest} onUpdate={patchReport} />
                      <div className="report-md">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
                          {prepReportMd(latest.content)}
                        </ReactMarkdown>
                      </div>
                    </article>

                    {history.length > 0 && (
                      <div className="report-history-block">
                        <button
                          type="button"
                          className="report-history-toggle"
                          aria-expanded={historyOpen}
                          onClick={() => setHistoryOpen((v) => !v)}
                        >
                          <span>历史留档（{history.length} 期）</span>
                          <ChevronDown
                            size={14}
                            strokeWidth={2}
                            className={`report-item-chev${historyOpen ? " open" : ""}`}
                          />
                        </button>
                        {historyOpen && (
                          <div className="report-history">
                            {history.map((r) => (
                              <div key={r.id} className="report-item">
                                <div className="report-item-head">
                                  <button
                                    type="button"
                                    className="report-item-toggle"
                                    aria-expanded={openReportId === r.id}
                                    onClick={() =>
                                      setOpenReportId((cur) => (cur === r.id ? null : r.id))
                                    }
                                  >
                                    <span className={`report-item-type ${r.period_type}`}>
                                      {r.period_type === "week" ? "周报" : "月报"}
                                    </span>
                                    <span className="report-item-title">
                                      {fmtPeriodRange(r.period_type, r.period_start)}
                                    </span>
                                    <span className="report-item-meta">
                                      {fmtReportDate(r.created_at)} 生成
                                    </span>
                                    <ChevronDown
                                      size={14}
                                      strokeWidth={2}
                                      className={`report-item-chev${openReportId === r.id ? " open" : ""}`}
                                    />
                                  </button>
                                  {hint?.id === r.id && (
                                    <span className={`report-item-hint${hint.ok ? "" : " bad"}`}>
                                      {hint.text}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    className="report-icon-btn-sm"
                                    aria-label="复制 Markdown"
                                    title="复制 Markdown"
                                    onClick={() => doCopy(r)}
                                  >
                                    {copiedId === r.id ? (
                                      <Check size={13} strokeWidth={2} />
                                    ) : (
                                      <Copy size={13} strokeWidth={2} />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    className="report-icon-btn-sm"
                                    aria-label="导出 .md 文件"
                                    title="导出 .md 文件"
                                    onClick={() => doExport(r)}
                                  >
                                    <FileDown size={13} strokeWidth={2} />
                                  </button>
                                </div>
                                {openReportId === r.id && (
                                  <>
                                    {/* 与最新一期统一顺序：打卡清单前置，正文后置 */}
                                    <AdviceChecklist report={r} onUpdate={patchReport} />
                                    <div className="report-md">
                                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
                                        {prepReportMd(r.content)}
                                      </ReactMarkdown>
                                    </div>
                                  </>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default memo(ReportsPanel);
