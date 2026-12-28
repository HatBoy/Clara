// 日程详情浮层底栏（ScheduleDetailFooter）显隐矩阵：主窗与小部件同一规则，
// 断言外部可观察结果——渲染出的按钮集合、所在组、可见标签与 title/aria-label
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ScheduledTask } from "../data/tasks";
import { ScheduleDetailFooter, detailFooterVisibility } from "./ScheduleDetailFooter";

const task = (over: Partial<ScheduledTask> = {}): ScheduledTask => ({
  id: "t1",
  title: "测试日程",
  priority: "medium",
  dateOffset: 0,
  start: 9,
  ...over,
});
const noop = () => {};

describe("detailFooterVisibility（spec 显隐矩阵）", () => {
  it("单次 · 未来：拆解 + 退回，无纪要", () => {
    expect(detailFooterVisibility(task(), 1, true)).toEqual({ minutes: false, back: true, split: true });
  });
  it("单次 · 今天或过去 · 非全天：四钮全显", () => {
    expect(detailFooterVisibility(task(), 0, true)).toEqual({ minutes: true, back: true, split: true });
    expect(detailFooterVisibility(task(), -3, true)).toEqual({ minutes: true, back: true, split: true });
  });
  it("单次 · 已完成：不显示拆解", () => {
    expect(detailFooterVisibility(task({ done: true }), 0, true)).toEqual({ minutes: true, back: true, split: false });
  });
  it("例外行：显示退回，不显示拆解", () => {
    expect(detailFooterVisibility(task({ isException: true }), 0, true)).toEqual({ minutes: true, back: true, split: false });
  });
  it("重复系列实例：不显示退回与拆解", () => {
    expect(detailFooterVisibility(task({ recurrence: { freq: "daily" } }), 0, true)).toEqual({ minutes: true, back: false, split: false });
  });
  it("全天：不显示纪要", () => {
    expect(detailFooterVisibility(task({ allDay: true }), 0, true)).toEqual({ minutes: false, back: true, split: true });
  });
  it("小部件（canMinutes=false）：任何状态都无纪要", () => {
    expect(detailFooterVisibility(task(), 0, false)).toEqual({ minutes: false, back: true, split: true });
    expect(detailFooterVisibility(task({ done: true }), 0, false)).toEqual({ minutes: false, back: true, split: false });
  });
});

// 静态标记 → { left: [钮...], right: [钮...] }：钮 = { label: 可见文字, title }
function groups(html: string) {
  const side = (cls: string) => {
    const m = html.match(new RegExp(`<div class="${cls}">(.*?)</div>(?:<div class="schedule-detail-footer-|</div>)`, "s"));
    if (!m) throw new Error(`未找到 ${cls}`);
    const inner = m[1];
    return [...inner.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(([, attrs, body]) => ({
      label: body.replace(/<[^>]+>/g, "").trim(),
      title: attrs.match(/title="([^"]*)"/)?.[1] ?? null,
      aria: attrs.match(/aria-label="([^"]*)"/)?.[1] ?? null,
      disabled: /\bdisabled=""|\bdisabled\b/.test(attrs),
      cls: attrs.match(/class="([^"]*)"/)?.[1] ?? "",
    }));
  };
  return { left: side("schedule-detail-footer-left"), right: side("schedule-detail-footer-right") };
}

const render = (t: ScheduledTask, offset = 0, canMinutes = true, extra: Partial<Parameters<typeof ScheduleDetailFooter>[0]> = {}) =>
  renderToStaticMarkup(
    <ScheduleDetailFooter
      task={t}
      offset={offset}
      canMinutes={canMinutes}
      splitting={false}
      splitError={null}
      onMinutes={noop}
      onBack={noop}
      onSplit={noop}
      onDelete={noop}
      {...extra}
    />,
  );

const labels = (side: { label: string }[]) => side.map((b) => b.label);

describe("ScheduleDetailFooter（renderToStaticMarkup）", () => {
  it("每格渲染的钮与所在组跟显隐矩阵一致（左组低频、右组高频）", () => {
    const cases: [string, ScheduledTask, number, boolean, string[], string[]][] = [
      ["单次 · 未来", task(), 1, true, ["拆解", "退回"], ["删除"]],
      ["单次 · 今天或过去 · 非全天", task(), 0, true, ["拆解", "退回"], ["纪要", "删除"]],
      ["单次 · 已完成", task({ done: true }), 0, true, ["退回"], ["纪要", "删除"]],
      ["例外行", task({ isException: true }), 0, true, ["退回"], ["纪要", "删除"]],
      ["重复系列实例", task({ recurrence: { freq: "daily" } }), 0, true, [], ["纪要", "删除"]],
      ["全天", task({ allDay: true }), 0, true, ["拆解", "退回"], ["删除"]],
      ["小部件 · 单次过去（无纪要能力）", task(), 0, false, ["拆解", "退回"], ["删除"]],
    ];
    for (const [name, t, offset, canMinutes, left, right] of cases) {
      const g = groups(render(t, offset, canMinutes));
      expect(labels(g.left), name).toEqual(left);
      expect(labels(g.right), name).toEqual(right);
    }
  });

  it("可见文字统一两个字，title 与 aria-label 用全称", () => {
    const g = groups(render(task(), 0, true));
    const all = [...g.left, ...g.right];
    expect(all.map((b) => b.label.length)).toEqual([2, 2, 2, 2]);
    expect(all.map((b) => b.title)).toEqual(["拆解任务", "退回收件箱", "会后纪要", "删除"]);
    expect(all.map((b) => b.aria)).toEqual(all.map((b) => b.title));
  });

  it("删除钮恒存在、恒为右组末位、带 danger 修饰；其余钮不带", () => {
    for (const [t, offset, canMinutes] of [
      [task(), 1, true],
      [task({ recurrence: { freq: "daily" } }), 0, false],
      [task({ allDay: true, done: true }), 0, false],
    ] as const) {
      const g = groups(render(t, offset, canMinutes));
      const right = g.right[g.right.length - 1];
      expect(right.label).toBe("删除");
      expect(right.cls).toContain("danger");
      for (const b of [...g.left, ...g.right.slice(0, -1)]) expect(b.cls).not.toContain("danger");
    }
  });

  it("所有钮同一规格类 schedule-detail-action", () => {
    const g = groups(render(task(), 0, true));
    for (const b of [...g.left, ...g.right]) expect(b.cls).toContain("schedule-detail-action");
  });

  it("表面无拆解能力（不传 onSplit）时不渲染拆解钮", () => {
    const html = renderToStaticMarkup(
      <ScheduleDetailFooter task={task()} offset={1} canMinutes splitting={false} splitError={null} onMinutes={noop} onBack={noop} onDelete={noop} />,
    );
    expect(groups(html).left.map((b) => b.label)).toEqual(["退回"]);
  });

  it("拆解进行态：钮禁用、图标转圈、文字仍为「拆解」；失败提示独占一行在按钮行上方（role=alert）", () => {
    const busy = groups(render(task(), 1, true, { splitting: true }));
    const split = busy.left[0];
    expect(split.disabled).toBe(true);
    expect(split.label).toBe("拆解");
    const html = render(task(), 1, true, { splitting: true });
    expect(html.match(/<svg[^>]*class="[^"]*inbox-spin/)).not.toBeNull();
    const failed = render(task(), 1, true, { splitError: "拆解失败，请重试" });
    const errAt = failed.indexOf('role="alert"');
    const rowAt = failed.indexOf('class="schedule-detail-footer"');
    expect(errAt).toBeGreaterThan(-1);
    expect(errAt).toBeLessThan(rowAt);
    expect(failed).toContain("拆解失败，请重试");
  });
});
