// 日程详情浮层顶栏结构回归测试：标题（展示/编辑）与右上角「标记完成 / 关闭」钮组
// 共处 .schedule-detail-header flex 容器，避免绝对定位钮压住编辑框或标题 hover 底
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
  it("标题与右上角操作钮组同属 .schedule-detail-header 且按左标题右钮组排布", () => {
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

    const headerMatch = html.match(
      /<div class="schedule-detail-header">([\s\S]*?)<\/div>\s*<div class="schedule-detail-meta">/,
    );
    expect(headerMatch).not.toBeNull();
    const headerHtml = headerMatch![1];

    const titleIdx = headerHtml.indexOf('class="schedule-detail-title"');
    const topbarIdx = headerHtml.indexOf('class="schedule-detail-topbar"');
    expect(titleIdx).toBeGreaterThan(-1);
    expect(topbarIdx).toBeGreaterThan(titleIdx);

    expect(headerHtml).toContain('class="schedule-detail-done"');
    expect(headerHtml).toContain('aria-label="标记完成"');
    expect(headerHtml).toContain('class="schedule-detail-close"');
    expect(headerHtml).toContain('aria-label="关闭详情"');
  });
});
