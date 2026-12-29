// 日程详情浮层顶栏结构回归测试：右上角「标记完成 / 关闭」独立顶栏行置于标题上方，
// 标题展示与编辑框占满整行宽度，避免按钮压住编辑框边框或与标题平齐拥挤
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ScheduledTask } from "../data/tasks";
import ScheduleDetailPopover from "./ScheduleDetailPopover";

const sampleTask: ScheduledTask = {
  id: "t-header",
  title: "产品周会同步评审",
  priority: "medium",
  dateOffset: 0,
  start: 10,
  end: 11,
};

const noop = () => {};

describe("ScheduleDetailPopover 顶栏布局结构", () => {
  it("独立顶栏行位于标题上方，包含「标记完成」与「关闭」两钮", () => {
    const html = renderToStaticMarkup(
      <ScheduleDetailPopover
        task={sampleTask}
        offset={0}
        left={120}
        top={80}
        projects={[]}
        canMinutes={true}
        scrollRef={createRef<HTMLElement>()}
        onClose={noop}
        onUpdateTask={noop}
        onDeleteTask={noop}
        onScheduleChange={noop}
        onAskScope={noop}
      />,
    );

    const topbarMatch = html.match(
      /<div class="schedule-detail-topbar">([\s\S]*?)<\/div>/,
    );
    expect(topbarMatch).not.toBeNull();
    const topbarHtml = topbarMatch![1];
    expect(topbarHtml).toContain('class="schedule-detail-done"');
    expect(topbarHtml).toContain('aria-label="标记完成"');
    expect(topbarHtml).toContain('class="schedule-detail-close"');
    expect(topbarHtml).toContain('aria-label="关闭详情"');

    const topbarEndIdx = html.indexOf("</div>", html.indexOf('class="schedule-detail-topbar"'));
    const titleIdx = html.indexOf('class="schedule-detail-title"');
    const metaIdx = html.indexOf('class="schedule-detail-meta"');
    expect(titleIdx).toBeGreaterThan(topbarEndIdx);
    expect(metaIdx).toBeGreaterThan(titleIdx);
  });
});
