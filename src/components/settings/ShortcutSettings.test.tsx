import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ShortcutSettings from "./ShortcutSettings";

describe("ShortcutSettings 交互修饰键只读说明", () => {
  it("渲染只读的 Alt 5 分钟精细吸附说明且不可点击改键", () => {
    const html = renderToStaticMarkup(<ShortcutSettings />);

    expect(html).toContain(">交互修饰键<");
    expect(html).toContain(">时间轴 5 分钟精细吸附<");
    expect(html).toContain("默认 15 分钟临时切换为 5 分钟");
    expect(html).toContain('<kbd class="shortcut-kbd">Alt</kbd>');
    expect(html).toContain("+ 拖拽 / 拉伸");

    // 确认该分组内没有可改键的 shortcut-key-btn 按钮
    const modSection = html.slice(html.indexOf(">交互修饰键<"));
    const footIdx = modSection.indexOf('class="shortcut-foot"');
    expect(footIdx).toBeGreaterThan(-1);
    expect(modSection.slice(0, footIdx)).not.toContain("shortcut-key-btn");
  });
});
