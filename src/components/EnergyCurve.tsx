// 精力画像卡（统计报告页，2026-11-17 批 3；同日两轮打磨）：左卡 = 逐小时完成
// 倾向柱状图 + 峰谷（折线改柱——小时级数据多数时段无样本，折线的连续性暗示
// 会误导"相邻时段连得起来"，柱各自独立、无样本留空槽更诚实）；右卡 =
// Energy Profile 白盒（AI 学到的作息规则原文/置信/证据）。两卡共用全站
// `.report-duo` 双栏行（与每日趋势/习惯分析、项目花费/优先级分布同模板，
// 左右分割缝上下对齐）。数据只读派生（GET /api/stats/energy-profile），无新
// 表；样本不足显示积累中。
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Fingerprint, Zap } from "lucide-react";
import { fetchEnergyProfile, type EnergyProfile } from "../lib/api";
import "./EnergyCurve.css";

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

// SVG 几何：宽度随容器 ResizeObserver 动态更新，保持轴字恒定 10px（避免三栏窄窗缩放成蚂蚁字）
const H = 176;
const PAD = { l: 28, r: 10, t: 20, b: 22 };

const yOf = (score: number) => PAD.t + (1 - score / 100) * (H - PAD.t - PAD.b);

/** 顶端圆角、底端贴基线的柱 path（矮于两倍圆角半径时退化为矩形） */
const barPath = (cx: number, top: number, bottom: number, w: number, r = 3) => {
  const x = cx - w / 2;
  const h = bottom - top;
  if (h < r * 2) return `M ${x} ${bottom} L ${x} ${top} L ${x + w} ${top} L ${x + w} ${bottom} Z`;
  return `M ${x} ${bottom} L ${x} ${top + r} Q ${x} ${top} ${x + r} ${top} L ${x + w - r} ${top}`
    + ` Q ${x + w} ${top} ${x + w} ${top + r} L ${x + w} ${bottom} Z`;
};

type Point = { hour: number; score: number | null; sample: number };

export default function EnergyCurve({
  days,
  onOpenMemory,
}: {
  days: 7 | 30 | 90;
  /** 「去记忆画像管理」跳转（App 打开设置 → 记忆画像分区） */
  onOpenMemory?: () => void;
}) {
  const [data, setData] = useState<EnergyProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);
  // null = 全部星期汇总；0..6 = 周一..周日（后端 weekday() 口径）
  const [weekday, setWeekday] = useState<number | null>(null);
  const chartWrapRef = useRef<HTMLDivElement>(null);
  const [chartW, setChartW] = useState(520);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setChartW(Math.max(280, w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);

  const xOf = (hour: number) => PAD.l + ((hour - 6) / (23 - 6)) * (chartW - PAD.l - PAD.r);
  const slotW = (chartW - PAD.l - PAD.r) / 18;
  const barW = Math.max(8, Math.min(20, Math.round(slotW * 0.58)));

  useEffect(() => {
    let alive = true;
    setError(null);
    fetchEnergyProfile(days)
      .then((d) => alive && setData(d))
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "精力画像加载失败");
      });
    return () => {
      alive = false;
    };
  }, [days, reloadSeq]);

  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const order: (number | null)[] = [null, 0, 1, 2, 3, 4, 5, 6];
    const curIdx = order.indexOf(weekday);
    const nextIdx =
      e.key === "ArrowRight"
        ? (curIdx + 1) % order.length
        : (curIdx - 1 + order.length) % order.length;
    setWeekday(order[nextIdx]);
  };

  const points = useMemo<Point[]>(() => {
    if (!data) return [];
    const byHour = new Map<number, { done: number; defer: number }>();
    for (const s of data.slots) {
      if (weekday !== null && s.weekday !== weekday) continue;
      const b = byHour.get(s.hour) ?? { done: 0, defer: 0 };
      b.done += s.done;
      b.defer += s.defer;
      byHour.set(s.hour, b);
    }
    return data.hours.map((hour) => {
      const b = byHour.get(hour);
      const sample = b ? b.done + b.defer : 0;
      const score =
        b && sample >= data.threshold ? Math.round((100 * b.done) / sample) : null;
      return { hour, score, sample };
    });
  }, [data, weekday]);

  const hasScore = points.some((p) => p.score !== null);
  // 峰谷 chips 随星期 tab 联动：选定星期时从该日有分点就地取峰/谷
  // （tie-break 取样本多者，与后端口径一致）；「全部」= 后端全量口径不变
  const scored = points.filter(
    (p): p is { hour: number; score: number; sample: number } => p.score !== null,
  );
  const scopedPeak =
    weekday !== null && scored.length
      ? scored.reduce((a, b) =>
          b.score > a.score || (b.score === a.score && b.sample > a.sample) ? b : a)
      : null;
  const scopedLow =
    weekday !== null && scored.length
      ? scored.reduce((a, b) =>
          b.score < a.score || (b.score === a.score && b.sample > a.sample) ? b : a)
      : null;
  const chipPeak = weekday === null ? data?.peak ?? null : scopedPeak;
  const chipLow = weekday === null ? data?.low ?? null : scopedLow;
  // 柱顶直接标注（选择性直接标注：只标峰/谷两柱，不逐柱标数）
  const labelHours = new Set(
    [chipPeak, chipLow].flatMap((p) => (p ? [p.hour] : [])),
  );

  if (error || !data) {
    return (
      <section className="report-card energy-card">
        <div className="energy-head">
          <h3 className="report-card-title">
            <Zap size={13} strokeWidth={2} className="report-title-ico" />
            时段效率
          </h3>
        </div>
        {error ? (
          <div className="energy-error-row">
            <span className="report-empty">{error}</span>
            <button
              type="button"
              className="model-btn ghost energy-retry-btn"
              onClick={() => setReloadSeq((n) => n + 1)}
            >
              重试
            </button>
          </div>
        ) : (
          <div className="report-loading">加载精力画像中…</div>
        )}
      </section>
    );
  }

  return (
    <div className="report-duo">
      <section className="report-card energy-card">
        <div className="energy-head">
          <h3 className="report-card-title">
            <Zap size={13} strokeWidth={2} className="report-title-ico" />
            时段效率
          </h3>
          <span className="energy-head-sub">柱高 = 完成率（完成 ÷ 完成+改期）</span>
        </div>

        {data.status === "collecting" ? (
          <div className="energy-collecting">
            数据积累中（已完成/改期共 {data.sample_count} 次，至少需要{" "}
            {data.total_threshold} 次）；右侧可先查看作息规则。
          </div>
        ) : (
          <div className="energy-chips">
            {chipPeak && (
              <span className="energy-chip up">
                高峰 {String(chipPeak.hour).padStart(2, "0")}:00 · 完成率{" "}
                {chipPeak.score}%
              </span>
            )}
            {chipLow && chipPeak && chipLow.hour !== chipPeak.hour && (
              <span className="energy-chip down">
                低谷 {String(chipLow.hour).padStart(2, "0")}:00 · 完成率{" "}
                {chipLow.score}%
              </span>
            )}
          </div>
        )}

        <div
          className="energy-tabs"
          role="tablist"
          aria-label="按星期筛选"
          onKeyDown={onTabKeyDown}
        >
          <button
            type="button"
            role="tab"
            aria-selected={weekday === null}
            className={`energy-tab${weekday === null ? " active" : ""}`}
            onClick={() => setWeekday(null)}
          >
            全部
          </button>
          {WEEKDAY_LABELS.map((label, i) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={weekday === i}
              className={`energy-tab${weekday === i ? " active" : ""}`}
              onClick={() => setWeekday(i)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="energy-chart" ref={chartWrapRef}>
          <svg
            width={chartW}
            height={H}
            viewBox={`0 0 ${chartW} ${H}`}
            role="img"
            aria-label="各小时完成率柱状图"
          >
            {[25, 50, 75].map((v) => (
              <g key={v}>
                <line
                  className="energy-grid"
                  x1={PAD.l}
                  x2={chartW - PAD.r}
                  y1={yOf(v)}
                  y2={yOf(v)}
                />
                <text className="energy-axis" x={PAD.l - 6} y={yOf(v) + 3} textAnchor="end">
                  {v}
                </text>
              </g>
            ))}
            {/* 基线（柱底锚） */}
            <line
              className="energy-baseline"
              x1={PAD.l}
              x2={chartW - PAD.r}
              y1={yOf(0)}
              y2={yOf(0)}
            />
            {[6, 9, 12, 15, 18, 21, 23].map((h) => (
              <text key={h} className="energy-axis" x={xOf(h)} y={H - 6} textAnchor="middle">
                {h}
              </text>
            ))}

            {points.map((p) => {
              const cx = xOf(p.hour);
              if (p.score === null) {
                // 无样本小时：基线小刻度（空槽可辨，不会误读为 0 分）
                return (
                  <line
                    key={p.hour}
                    className="energy-tick"
                    x1={cx - 3}
                    x2={cx + 3}
                    y1={yOf(0)}
                    y2={yOf(0)}
                  />
                );
              }
              const top = p.score === 0 ? yOf(0) - 2 : yOf(p.score);
              return (
                <g key={p.hour}>
                  <path className="energy-bar" d={barPath(cx, top, yOf(0), barW)}>
                    <title>
                      {String(p.hour).padStart(2, "0")}:00 · 完成率 {p.score}%（样本{" "}
                      {p.sample}）
                    </title>
                  </path>
                  {labelHours.has(p.hour) && (
                    <text
                      className="energy-bar-label"
                      x={cx}
                      y={top - 5}
                      textAnchor="middle"
                    >
                      {p.score}
                    </text>
                  )}
                </g>
              );
            })}
            {!hasScore && (
              <text className="energy-axis" x={chartW / 2} y={H / 2} textAnchor="middle">
                当前筛选下样本不足（每时段 ≥{data.threshold} 次才出柱）
              </text>
            )}
          </svg>
        </div>

        {data.insights.length > 0 && (
          <ul className="energy-insights">
            {data.insights.map((it) => (
              <li key={it.text}>
                <span>{it.text}</span>
                <span className="energy-insight-evi">{it.evidence}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="report-card energy-rules-card">
        <div className="energy-rules-head">
          <h3 className="report-card-title">
            <Fingerprint size={13} strokeWidth={2} className="report-title-ico" />
            作息规则
          </h3>
          {onOpenMemory && (
            <button type="button" className="energy-memory-link" onClick={onOpenMemory}>
              管理规则
            </button>
          )}
        </div>
        {data.profile.rules.length === 0 ? (
          <div className="energy-rule-empty">
            暂无作息规则，系统会根据使用习惯自动总结，也可手动添加。
          </div>
        ) : (
          <ul className="energy-rules">
            {data.profile.rules.map((r) => (
              <li key={r.id} className="energy-rule">
                <span className="energy-rule-content">{r.content}</span>
                <span className="energy-rule-meta">
                  {r.category} ·{" "}
                  {r.source === "user_manual" ? "手动添加" : `自动总结 · 置信度 ${r.confidence}`}
                  {r.evidence ? ` · 依据：${r.evidence}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
