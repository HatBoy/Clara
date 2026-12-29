import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Project, Task } from "../data/tasks";
import InboxPanel, { CompletedTodoCard } from "./InboxPanel";

const noop = () => {};
const noopAsync = async () => {};

const sampleProject: Project = {
  id: "proj-1",
  name: "研发",
  color: "#3b82f6",
};

const sampleCompletedTodo: Task = {
  id: "done-1",
  title: "整理发版清单",
  priority: "high",
  project: "研发",
  done: true,
  doneAt: "2026-12-29T14:20:00",
  note: "确认所有回归测试通过\n核对版本号",
  checklist: [
    { id: "sub-1", title: "跑完单测", done: true },
    { id: "sub-2", title: "更新文档", done: false },
  ],
};

describe("InboxPanel 已完成入口与只读回看卡片", () => {
  it("快筛栏左侧展示未完成筛选胶囊，最右侧放置「已完成」切换胶囊", () => {
    const html = renderToStaticMarkup(
      <InboxPanel
        onCollapse={noop}
        tasks={[]}
        mode="inbox"
        projects={[sampleProject]}
        onUpdateTask={noop}
        onDeleteTask={noop}
        onAutoSchedule={noopAsync}
        onScheduleChange={noop}
      />,
    );

    expect(html).toContain(">全部<");
    expect(html).toContain(">高优<");
    expect(html).toContain(">≤30m<");
    expect(html).toContain('class="inbox-filter-pill completed"');
    expect(html).toContain(">已完成<");
    // 排序按钮在未完成视图默认启用，文案反映按优先级排序（同优先级按手动排序）
    expect(html).toContain('aria-label="当前按优先级排序，切换为按手动排序"');
    expect(html).toContain('title="按优先级排序（同优先级按手动排序）"');
    expect(html).not.toContain('aria-pressed="false" disabled=""');
  });

  it("CompletedTodoCard 禁拖、无编辑与排期按钮、支持取消完成与删除，展开只读展示备注与子任务", () => {
    const html = renderToStaticMarkup(
      <CompletedTodoCard
        todo={sampleCompletedTodo}
        mode="inbox"
        project={sampleProject}
        expanded={true}
        focusFlash={false}
        onToggleExpand={noop}
        onUncomplete={noop}
        onDelete={noop}
      />,
    );

    // 禁拖且无拖拽手柄
    expect(html).toContain('draggable="false"');
    expect(html).not.toContain("inbox-todo-grip");

    // 左侧取消完成 + 右侧删除与收起
    expect(html).toContain('aria-label="取消完成"');
    expect(html).toContain('title="删除"');
    expect(html).toContain('aria-label="收起"');

    // 不含编辑表单、排期或 AI 行动按钮
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("<input");
    expect(html).not.toContain('aria-label="智能安排"');
    expect(html).not.toContain('aria-label="拆解任务"');
    expect(html).not.toContain('aria-label="手动排期"');

    // 收件箱模式展示项目标识与子任务统计，展开展示只读备注与清单
    expect(html).toContain("研发");
    expect(html).toContain("子任务 1/2");
    expect(html).toContain("确认所有回归测试通过");
    expect(html).toContain("跑完单测");
    expect(html).toContain("更新文档");
  });

  it("CompletedTodoCard 在项目模式隐藏项目标识，无备注无子任务时展开展示轻提示", () => {
    const bareTodo: Task = {
      id: "done-2",
      title: "回复邮件",
      priority: "low",
      project: "研发",
      done: true,
      doneAt: "2026-12-28T09:15:00",
    };

    const html = renderToStaticMarkup(
      <CompletedTodoCard
        todo={bareTodo}
        mode="project"
        project={sampleProject}
        expanded={true}
        focusFlash={true}
        onToggleExpand={noop}
        onUncomplete={noop}
        onDelete={noop}
      />,
    );

    expect(html).not.toContain('class="inbox-todo-project"');
    expect(html).toContain("无备注或子任务");
    expect(html).toContain("focus-flash");
  });
});
