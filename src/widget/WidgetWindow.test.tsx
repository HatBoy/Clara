import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WidgetInboxFilterBar } from "./WidgetWindow";

const noop = () => {};

describe("WidgetInboxFilterBar 收件箱筛选与排序栏", () => {
  it("右侧在「所有待办」左侧放置优先级排序按钮，文案与主窗统一为「所有待办」", () => {
    const html = renderToStaticMarkup(
      <WidgetInboxFilterBar
        quickFilter="all"
        byPriority={true}
        includeProject={false}
        onSelectFilter={noop}
        onToggleSort={noop}
        onToggleAllTodos={noop}
      />,
    );

    expect(html).toContain(">全部<");
    expect(html).toContain(">高优<");
    expect(html).toContain(">≤30m<");
    expect(html).toContain(">所有待办<");
    expect(html).not.toContain("含项目");

    const rightMatch = html.match(/<div class="widget-filter-right">([\s\S]*?)<\/div>/);
    expect(rightMatch).not.toBeNull();
    const rightHtml = rightMatch![1];

    const sortIdx = rightHtml.indexOf('aria-label="当前按优先级排序，切换为按手动排序"');
    const allTodosIdx = rightHtml.indexOf(">所有待办<");
    expect(sortIdx).toBeGreaterThan(-1);
    expect(allTodosIdx).toBeGreaterThan(sortIdx);
    expect(rightHtml).toContain('class="inbox-sort on"');
    expect(rightHtml).toContain('title="按优先级排序（同优先级按手动排序）"');
    expect(rightHtml).toContain('aria-pressed="true"');
  });

  it("关闭优先级排序并开启「所有待办」时反映对应激活态与提示文案", () => {
    const html = renderToStaticMarkup(
      <WidgetInboxFilterBar
        quickFilter="high"
        byPriority={false}
        includeProject={true}
        onSelectFilter={noop}
        onToggleSort={noop}
        onToggleAllTodos={noop}
      />,
    );

    expect(html).toContain('class="inbox-sort"');
    expect(html).toContain('title="按手动排序"');
    expect(html).toContain('aria-label="当前按手动排序，切换为按优先级排序"');
    expect(html).toContain('class="widget-filter-pill on" title="显示已归属项目的未排期待办">所有待办<');
  });
});
