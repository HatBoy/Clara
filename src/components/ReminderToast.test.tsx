// 日程提醒悬浮卡片（ReminderToast）渲染矩阵与转换测试：
// 覆盖单次普通、重复系列、AI 伪提醒、会前准备态、准点/稍后琥珀态、
// 操作进行态、报错态与并发 >2 折叠汇总条（外部可观察按钮/文案/无障碍属性）。
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReminderEvent } from "../lib/api";
import ReminderToast, {
  TOAST_DISPLAY_MS,
  toToastItem,
  type ReminderToastItem,
} from "./ReminderToast";

const noop = () => {};

function makeEvent(over: Partial<ReminderEvent> = {}): ReminderEvent {
  return {
    task_id: "task-1",
    title: "产品需求评审",
    start_at: "2026-12-29T18:15:00",
    end_at: "2026-12-29T19:00:00",
    lead_min: 10,
    recurrence: false,
    project_name: "核心研发",
    ...over,
  };
}

function makeItem(over: Partial<ReminderToastItem> = {}): ReminderToastItem {
  return {
    key: 1,
    title: "产品需求评审",
    timeText: "18:15",
    leadText: "10 分钟后",
    urgent: false,
    projectName: "核心研发",
    prep: false,
    taskId: "task-1",
    refStartIso: "2026-12-29T18:15:00",
    series: false,
    manual: false,
    ...over,
  };
}

function extractButtons(html: string) {
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(
    ([, attrs, body]) => ({
      label: body.replace(/<[^>]+>/g, "").trim(),
      title: attrs.match(/title="([^"]*)"/)?.[1] ?? null,
      aria: attrs.match(/aria-label="([^"]*)"/)?.[1] ?? null,
      disabled: /\bdisabled=""|\bdisabled\b/.test(attrs),
      cls: attrs.match(/class="([^"]*)"/)?.[1] ?? "",
    }),
  );
}

describe("ReminderToast constants and toToastItem", () => {
  it("uses 15000ms visible display duration", () => {
    expect(TOAST_DISPLAY_MS).toBe(15000);
  });

  it("maps upcoming, on-time, snoozed, recurring, prep and AI pseudo events", () => {
    const upcoming = toToastItem(makeEvent({ lead_min: 10 }), 1);
    expect(upcoming.leadText).toBe("10 分钟后");
    expect(upcoming.urgent).toBe(false);
    expect(upcoming.taskId).toBe("task-1");

    const onTime = toToastItem(makeEvent({ lead_min: 0 }), 2);
    expect(onTime.leadText).toBe("现在开始");
    expect(onTime.urgent).toBe(true);

    const snoozed = toToastItem(
      makeEvent({
        lead_min: 0,
        manual: true,
        ref_start: "2026-12-29T18:15:00",
      }),
      3,
    );
    expect(snoozed.leadText).toBe("稍后 · 原定 18:15");
    expect(snoozed.urgent).toBe(true);

    const recurring = toToastItem(makeEvent({ recurrence: true }), 4);
    expect(recurring.series).toBe(true);

    const prep = toToastItem(makeEvent({ prep_proposal_id: "prop-1" }), 5);
    expect(prep.prep).toBe(true);

    const aiPseudo = toToastItem(makeEvent({ task_id: "ai-brief-1" }), 6);
    expect(aiPseudo.taskId).toBeUndefined();
    expect(aiPseudo.series).toBeUndefined();
  });
});

describe("ReminderToast rendering matrix", () => {
  it("单次普通日程：渲染完成、稍后（15m/30m/1h）与打开，无 10m", () => {
    const html = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem()]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    const buttons = extractButtons(html);
    const labels = buttons.map((b) => b.label);
    expect(labels).toContain("完成");
    expect(labels).toContain("15m");
    expect(labels).toContain("30m");
    expect(labels).toContain("1h");
    expect(labels).toContain("打开");
    expect(labels).not.toContain("10m");
    expect(html).toContain("稍后");
    expect(html).toContain('role="group" aria-label="稍后提醒"');
    expect(html).toContain('aria-label="关闭提醒"');
    expect(html).toContain("核心研发");
    expect(html).not.toContain('class="reminder-toast urgent');
  });

  it("重复系列日程：隐藏完成，完整保留稍后（15m/30m/1h）与打开", () => {
    const html = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem({ series: true })]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    const labels = extractButtons(html).map((b) => b.label);
    expect(labels).not.toContain("完成");
    expect(labels).toContain("15m");
    expect(labels).toContain("30m");
    expect(labels).toContain("1h");
    expect(labels).toContain("打开");
  });

  it("AI 伪提醒：隐藏完成与稍后分段轨，仅保留打开", () => {
    const html = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem({ taskId: undefined, series: undefined })]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    const labels = extractButtons(html).map((b) => b.label);
    expect(labels).not.toContain("完成");
    expect(labels).not.toContain("15m");
    expect(labels).not.toContain("30m");
    expect(labels).not.toContain("1h");
    expect(labels).toContain("打开");
    expect(html).not.toContain('aria-label="稍后提醒"');
  });

  it("会前准备态：右侧按钮显示「看准备」并带浅靛语义类", () => {
    const html = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem({ prep: true })]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    const openBtn = extractButtons(html).find((b) => b.label === "看准备");
    expect(openBtn).toBeDefined();
    expect(openBtn?.cls).toContain("prep");
  });

  it("准点与稍后态：渲染琥珀 urgent 语义类", () => {
    const html = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem({ urgent: true, leadText: "稍后 · 原定 18:15" })]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    expect(html).toContain("reminder-toast urgent");
    expect(html).toContain("reminder-toast-lead urgent");
    expect(html).toContain("稍后 · 原定 18:15");
  });

  it("报错态与忙碌态：暂停倒计时并展示错误提示", () => {
    const errHtml = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem({ error: "操作失败，点重试" })]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    expect(errHtml).toContain("paused");
    expect(errHtml).toContain('role="status"');
    expect(errHtml).toContain("操作失败，点重试");

    const busyHtml = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem({ busyAction: "snooze15" })]}
        onClose={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    expect(busyHtml).toContain("paused");
    const doneBtn = extractButtons(busyHtml).find((b) => b.label === "完成");
    expect(doneBtn?.disabled).toBe(true);
  });

  it("并发 >2 条时最多渲染 2 张卡片，并在底部展示汇总条与全部关闭按钮", () => {
    const html = renderToStaticMarkup(
      <ReminderToast
        items={[
          makeItem({ key: 1, title: "日程一" }),
          makeItem({ key: 2, title: "日程二" }),
          makeItem({ key: 3, title: "日程三" }),
        ]}
        onClose={noop}
        onCloseAll={noop}
        onAction={noop}
        onOpenMain={noop}
      />,
    );
    expect(html).toContain("日程一");
    expect(html).toContain("日程二");
    expect(html).not.toContain("日程三");
    expect(html).toContain("还有 1 条");
    expect(html).toContain("全部关闭");
  });

  it("传入 onDragStart 时为卡片挂 draggable 类以支持独立窗自由拖动", () => {
    const draggableHtml = renderToStaticMarkup(
      <ReminderToast
        items={[makeItem()]}
        onClose={noop}
        onDragStart={noop}
      />,
    );
    expect(draggableHtml).toContain("reminder-toast draggable");

    const inlineHtml = renderToStaticMarkup(
      <ReminderToast inline items={[makeItem()]} onClose={noop} />,
    );
    expect(inlineHtml).not.toContain("draggable");
  });
});
