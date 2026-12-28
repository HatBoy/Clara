// 时间轴引导层与策略提示条的共享契约（主窗画布 / 桌面小部件同一组件）：断言静态标记里
// 外部可观察的类名、title / aria-label 与文案——两面一致的锚点，任一侧改类名或漏层即失败
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayOverloadBar } from "./DayOverloadBar";
import { FocusGuardNote } from "./FocusGuard";
import {
  LunchSuggestion,
  MeetingBuffers,
  TimelineGuides,
} from "./TimelineGuides";

// y = (hour − 8) × 80：与画布 / 小部件同式的线性时间轴坐标
const y = (hour: number) => (hour - 8) * 80;
const noop = () => {};
// rate = 后端 score（0–100 百分比）
const rail = [
  { kind: "peak" as const, startHour: 9, endHour: 10, rate: 90 },
  { kind: "low" as const, startHour: 14, endHour: 15, rate: 30 },
];
const lenses = [{ key: "r-1-0", startHour: 9, endHour: 11, label: "上午专注不排会" }];

describe("TimelineGuides（精力轨道 + 拖拽期透镜）", () => {
  it("平时只有精力轨道：peak / low 各一段，无透镜；title 给出黄金精力段 / 精力低谷段与历史倾向", () => {
    const html = renderToStaticMarkup(
      <TimelineGuides energyRail={rail} peakRail={rail[0]} lenses={lenses} showPeak={false} showLenses={false} y={y} />,
    );
    expect(html.match(/class="schedule-energy-rail (peak|low)"/g)).toEqual([
      'class="schedule-energy-rail peak"',
      'class="schedule-energy-rail low"',
    ]);
    expect(html).toContain('title="黄金精力段 09:00–10:00 · 历史完成倾向 90%"');
    expect(html).toContain('title="精力低谷段 14:00–15:00 · 历史完成倾向 30%，建议安排低能耗杂务"');
    expect(html).not.toContain("schedule-peak-lens");
    expect(html).not.toContain("schedule-boundary-lens");
    // 几何走 y：09:00 → 80px，高 80px
    expect(html).toMatch(/class="schedule-energy-rail peak" style="top:80px;height:80px"/);
  });

  it("拖拽高优：黄金专注区高亮 + 记忆红线透镜（日视图带行内标签）", () => {
    const html = renderToStaticMarkup(
      <TimelineGuides energyRail={rail} peakRail={rail[0]} lenses={lenses} showPeak showLenses y={y} />,
    );
    expect(html).toContain('class="schedule-peak-lens"');
    expect(html).toContain("黄金专注区 · 09:00–10:00");
    expect(html).toContain('class="schedule-boundary-lens"');
    expect(html).toContain("记忆红线 · 上午专注不排会");
  });

  it("拖拽非高优：只有记忆红线透镜，无黄金专注区高亮", () => {
    const html = renderToStaticMarkup(
      <TimelineGuides energyRail={rail} peakRail={rail[0]} lenses={lenses} showPeak={false} showLenses y={y} />,
    );
    expect(html).not.toContain("schedule-peak-lens");
    expect(html).toContain("schedule-boundary-lens");
  });

  it("周列变体：类名加 week，标签改走 title（列窄省行内文字）", () => {
    const html = renderToStaticMarkup(
      <TimelineGuides variant="week" energyRail={rail} peakRail={rail[0]} lenses={lenses} showPeak showLenses y={y} />,
    );
    expect(html).toContain('class="schedule-energy-rail peak week"');
    expect(html).toContain('title="黄金精力段 09:00–10:00"');
    expect(html).toMatch(/<div class="schedule-peak-lens week" style="[^"]*" title="黄金专注区 · 09:00–10:00"><\/div>/);
    expect(html).toMatch(/<div class="schedule-boundary-lens week" style="[^"]*" title="记忆红线 · 上午专注不排会"><\/div>/);
  });
});

describe("LunchSuggestion / MeetingBuffers（建议块与虚拟块）", () => {
  it("午休建议块：共用卡片盒子的 suggestion 类 + 咖啡图标 + 文案，几何走 y", () => {
    const html = renderToStaticMarkup(
      <LunchSuggestion start={11.5} end={13.5} y={y} left="calc(64px)" right="20px" />,
    );
    expect(html).toMatch(/^<div class="timeline-event suggestion" style="top:280px;height:160px;left:calc\(64px\);right:20px">/);
    expect(html).toContain("timeline-suggestion-icon");
    expect(html).toContain("建议午休时间");
  });

  // start 取二进制可精确表示的值（9.9375 = 09:56:15），避免 (hour − 8) × 80 的浮点尾数进断言
  const blocks = [
    { key: "m:2026-12-28:pre", kind: "pre" as const, start: 9.9375, end: 10, title: "会前缓冲" },
    { key: "m:2026-12-28:post", kind: "post" as const, start: 11.5, end: 12, title: "会后缓冲" },
  ];

  it("日视图虚拟块：左 64 / 右 20 对齐事件区，最矮 10px，带「隐藏缓冲块」钮", () => {
    const html = renderToStaticMarkup(<MeetingBuffers blocks={blocks} y={y} onHide={noop} />);
    expect(html).toContain('class="timeline-event virtual-block pre" style="top:155px;height:10px;left:64px;right:20px"');
    expect(html).toContain('class="timeline-event virtual-block post" style="top:280px;height:40px;left:64px;right:20px"');
    expect((html.match(/aria-label="隐藏缓冲块"/g) ?? []).length).toBe(2);
    expect(html).toContain("会前缓冲");
  });

  it("周列虚拟块：2px 内边距、最矮 8px、无隐藏钮、title 兜底", () => {
    const html = renderToStaticMarkup(<MeetingBuffers blocks={blocks} y={y} variant="week" />);
    expect(html).toContain('class="timeline-event virtual-block pre week" style="top:155px;height:8px;left:2px;right:2px" title="会前缓冲"');
    expect(html).not.toContain("virtual-block-close");
  });
});

describe("FocusGuardNote（专注预览条 / 熔断胶囊）", () => {
  const alert = {
    taskId: "t1",
    dayOffset: 0,
    durationHours: 1,
    text: "今日最后一段完整专注时间被切碎（最长空档 120 → 45 分钟）",
    alternative: "15:30",
  };
  // 静态标记 → 纯文本（去标签；flex 容器里项间的空白文本节点不渲染，但 textContent 保留成句）
  const text = (html: string) => html.replace(/<[^>]+>/g, "");

  it("拖拽中：有预览数据才出预览条（分段：图标 + 日标签 + 前后分钟数），否则不渲染；不出熔断胶囊", () => {
    const html = renderToStaticMarkup(
      <FocusGuardNote
        dragging
        preview={{ targetLabel: "今日", before: 405, after: 330, lastFocus: false, alternative: null }}
        alert={null}
        endHour={22}
        onScheduleChange={noop}
        onDismiss={noop}
      />,
    );
    expect(html).toContain('class="focus-preview-note"');
    expect(html).toMatch(/lucide-hourglass focus-preview-icon"/);
    expect(text(html)).toBe("今日最长连续空档 405 → 330 分钟");
    // 空档缩小 → 后值加 shrink（琥珀加重）
    expect(html).toMatch(/class="focus-preview-after shrink">330</);
    expect(html).not.toContain("focus-breaker-bar");
    expect(
      renderToStaticMarkup(<FocusGuardNote dragging preview={null} alert={alert} endHour={22} onScheduleChange={noop} onDismiss={noop} />),
    ).toBe("");
  });

  it("预览条可选段：最后一段完整专注将消失 + 推荐槽；空档变大时后值不加 shrink", () => {
    const html = renderToStaticMarkup(
      <FocusGuardNote
        dragging
        preview={{ targetLabel: "明日", before: 45, after: 120, lastFocus: true, alternative: "15:30" }}
        alert={null}
        endHour={22}
        onScheduleChange={noop}
        onDismiss={noop}
      />,
    );
    expect(text(html)).toBe("明日最长连续空档 45 → 120 分钟 · 最后一段完整专注时间将消失，可改到 15:30");
    expect(html).toContain('class="focus-preview-warn"');
    expect(html).toContain("可改到 15:30");
    expect(html).not.toContain("shrink");
  });

  it("松手后：熔断胶囊带文案、一键移至推荐槽、关闭钮；无胶囊不渲染", () => {
    const html = renderToStaticMarkup(<FocusGuardNote dragging={false} preview={null} alert={alert} endHour={22} onScheduleChange={noop} onDismiss={noop} />);
    expect(html).toContain('class="focus-breaker-bar"');
    expect(html).toContain(alert.text);
    expect(html).toContain("移至 15:30 保住专注");
    expect(html).toContain('aria-label="关闭专注提示"');
    expect(renderToStaticMarkup(<FocusGuardNote dragging={false} preview={null} alert={null} endHour={22} onScheduleChange={noop} onDismiss={noop} />)).toBe("");
  });
});

describe("DayOverloadBar（会议过载提示条）", () => {
  it("无过载不渲染；有过载出 reason + 「插入 30m 缓冲」+ 忽略钮", () => {
    expect(renderToStaticMarkup(<DayOverloadBar chain={null} onInsertBuffer={noop} onDismiss={noop} />)).toBe("");
    const html = renderToStaticMarkup(
      <DayOverloadBar
        chain={{ dayKey: "2026-12-28", reason: "今日会议已达 4 小时", bufStart: 15, bufEnd: 15.5 }}
        onInsertBuffer={noop}
        onDismiss={noop}
      />,
    );
    expect(html).toContain('class="schedule-overload-bar"');
    expect(html).toContain("今日会议已达 4 小时");
    expect(html).toContain("插入 30m 缓冲");
    expect(html).toContain('aria-label="忽略提示"');
  });
});
