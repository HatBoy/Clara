// 多维度趋势折线图：三条线叠加（完成待办/日程发生走左轴，时间花费走右轴）
// 宽度与高度都自适应（ResizeObserver 重绘——趋势行里拉满卡片高度，与右列
// 习惯卡等高无空白）；颜色走 --chart-1/2/3 设计变量；hover 竖直参考线 +
// 浮层 tooltip 显示当日三值。
import { useEffect, useRef, useState } from "react";
import { chartFont, chartVar, useThemeVersion } from "./StatsCharts";
import "../styles/charts.css"; // 图表组件共享样式（.multi-line-* 族单源 · 票 08）

type DataPoint = {
  date: string;
  todos: number;
  events: number;
  minutes: number;
};

type MultiLineTrendProps = {
  data: DataPoint[];
  /** 图表最小高度（容器更高时拉伸填满；缺省 220） */
  minHeight?: number;
};

type HoverInfo = {
  idx: number;
  date: string;
  todos: number;
  events: number;
  hours: number;
  x: number;
  y: number;
};

const PADDING = { top: 24, right: 44, bottom: 26, left: 38 };
const LEGEND_RESERVE = 40; // 图例 + 行间距 + 余量（canvas 高 = 容器高 − 此值）

export default function MultiLineTrend({ data, minHeight = 200 }: MultiLineTrendProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 520, h: minHeight });
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const themeVersion = useThemeVersion();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (r.width <= 0) return;
      setSize({
        w: Math.round(r.width),
        h: Math.max(minHeight, Math.round(r.height - LEGEND_RESERVE)),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [minHeight]);

  const { w: width, h: height } = size;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const c1 = chartVar("--chart-1", "#3b82f6");
    const c2 = chartVar("--chart-2", "#a855f7");
    const c3 = chartVar("--chart-3", "#f97316");
    const axisColor = chartVar("--text-muted", "#9ca3af");

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (data.length === 0) return;

    const chartWidth = width - PADDING.left - PADDING.right;
    const chartHeight = height - PADDING.top - PADDING.bottom;
    const stepX = chartWidth / Math.max(data.length - 1, 1);

    const maxLeft = Math.max(...data.map((d) => Math.max(d.todos, d.events)), 1);
    const maxRight = Math.max(...data.map((d) => d.minutes), 1) / 60;
    const toYLeft = (v: number) => height - PADDING.bottom - (v / maxLeft) * chartHeight;
    const toYRight = (v: number) => height - PADDING.bottom - (v / maxRight) * chartHeight;
    const xOf = (i: number) => PADDING.left + i * stepX;

    // 横向网格线 + 双轴刻度
    ctx.strokeStyle = chartVar("--border", "#e5e7eb");
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = PADDING.top + (chartHeight / 4) * i;
      ctx.beginPath();
      ctx.moveTo(PADDING.left, y);
      ctx.lineTo(width - PADDING.right, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = axisColor;
    ctx.font = chartFont(10, 400);
    // 顶部轴单位标（明确左轴项数、右轴时长归属）
    ctx.textBaseline = "bottom";
    ctx.textAlign = "right";
    ctx.fillText("项", PADDING.left - 6, PADDING.top - 6);
    ctx.textAlign = "left";
    ctx.fillStyle = c3;
    ctx.fillText("时", width - PADDING.right + 6, PADDING.top - 6);

    ctx.fillStyle = axisColor;
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let i = 0; i <= 4; i++) {
      const y = PADDING.top + (chartHeight / 4) * i;
      ctx.fillText(String(Math.round((maxLeft / 4) * (4 - i))), PADDING.left - 6, y);
    }
    ctx.textAlign = "left";
    for (let i = 0; i <= 4; i++) {
      const y = PADDING.top + (chartHeight / 4) * i;
      ctx.fillText(`${((maxRight / 4) * (4 - i)).toFixed(1)}`, width - PADDING.right + 6, y);
    }

    // hover 竖直参考线
    if (hover) {
      ctx.strokeStyle = axisColor;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.moveTo(hover.x, PADDING.top);
      ctx.lineTo(hover.x, height - PADDING.bottom);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 三条折线：时间花费走右轴，用虚线与左轴两项区分
    const showDots = data.length <= 14;
    const series: Array<{
      key: "todos" | "events" | "minutes";
      color: string;
      dash?: number[];
      toY: (v: number) => number;
    }> = [
      { key: "todos", color: c1, toY: toYLeft },
      { key: "events", color: c2, toY: toYLeft },
      { key: "minutes", color: c3, dash: [4, 3], toY: (v: number) => toYRight(v / 60) },
    ];
    for (const s of series) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.75;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.setLineDash(s.dash ?? []);
      ctx.beginPath();
      data.forEach((d, i) => {
        const x = xOf(i);
        const y = s.toY(d[s.key]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      if (showDots) {
        ctx.fillStyle = s.color;
        data.forEach((d, i) => {
          ctx.beginPath();
          ctx.arc(xOf(i), s.toY(d[s.key]), hover?.idx === i ? 4 : 2.5, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (hover && data[hover.idx]) {
        const d = data[hover.idx];
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(xOf(hover.idx), s.toY(d[s.key]), 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 日期标签（首/中/末，去重防单点重叠）
    ctx.fillStyle = axisColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const i of new Set([0, Math.floor(data.length / 2), data.length - 1])) {
      if (i < data.length) ctx.fillText(data[i].date.slice(5), xOf(i), height - PADDING.bottom + 6);
    }
  }, [data, width, height, hover, themeVersion]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (data.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const chartWidth = width - PADDING.left - PADDING.right;
    const stepX = chartWidth / Math.max(data.length - 1, 1);
    const idx = Math.round((mouseX - PADDING.left) / stepX);
    if (idx < 0 || idx >= data.length) {
      setHover(null);
      return;
    }
    const d = data[idx];
    setHover({
      idx,
      date: d.date,
      todos: d.todos,
      events: d.events,
      hours: Math.round(d.minutes / 6) / 10,
      x: PADDING.left + idx * stepX,
      y: e.clientY - rect.top,
    });
  };

  const totalTodos = data.reduce((s, d) => s + d.todos, 0);
  const totalEvents = data.reduce((s, d) => s + d.events, 0);
  const totalHours = Math.round(data.reduce((s, d) => s + d.minutes, 0) / 6) / 10;
  const ariaSummary = `近 ${data.length} 天每日趋势图：完成待办合计 ${totalTodos} 项，日程发生 ${totalEvents} 项，排期时长 ${totalHours} 小时`;
  const flipBelow = hover !== null && hover.y < 96;

  return (
    <div ref={wrapRef} className="multi-line-trend">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaSummary}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHover(null)}
      />
      {hover && (
        <div
          className={`multi-line-tooltip${flipBelow ? " below" : ""}`}
          style={{
            left: `${Math.min(Math.max(hover.x, 76), Math.max(76, width - 76))}px`,
            top: `${hover.y}px`,
          }}
        >
          <div className="multi-line-tooltip-date">{hover.date}</div>
          <div className="multi-line-tooltip-row">
            <span className="multi-line-tooltip-dot c1" />
            待办 {hover.todos}
          </div>
          <div className="multi-line-tooltip-row">
            <span className="multi-line-tooltip-dot c2" />
            日程 {hover.events}
          </div>
          <div className="multi-line-tooltip-row">
            <span className="multi-line-tooltip-dot c3" />
            时长 {hover.hours}h
          </div>
        </div>
      )}
      <div className="multi-line-legend">
        <span className="multi-line-legend-item">
          <span className="multi-line-legend-dot c1" />
          待办
        </span>
        <span className="multi-line-legend-item">
          <span className="multi-line-legend-dot c2" />
          日程
        </span>
        <span className="multi-line-legend-item">
          <span className="multi-line-legend-line c3" />
          时长（虚线）
        </span>
      </div>
    </div>
  );
}
