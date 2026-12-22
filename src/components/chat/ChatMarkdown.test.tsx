import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InlineMarkdown } from "./ChatMarkdown";

describe("InlineMarkdown", () => {
  it("渲染加粗、斜体、行内代码与删除线且不产生嵌套 <p>", () => {
    const html = renderToStaticMarkup(
      <p>
        <InlineMarkdown content="排期量暴增到 **89 场（负载49%，远超你的常态P75≈0）**，但完成勾选为 `0`，~~旧计划~~ *需调整*。" />
      </p>,
    );
    expect(html).toContain("<strong>89 场（负载49%，远超你的常态P75≈0）</strong>");
    expect(html).toContain("<code>0</code>");
    expect(html).toContain("<del>旧计划</del>");
    expect(html).toContain("<em>需调整</em>");
    expect(html).not.toContain("**");
    // 只有外层一个 <p>，内部不产生嵌套 <p>
    expect(html.match(/<p>/g)?.length).toBe(1);
  });

  it("解包列表、引用、标题等块级语法，避免在行内容器内产生非法 DOM 嵌套", () => {
    const html = renderToStaticMarkup(
      <span>
        <InlineMarkdown content="- 保持 **专注**" />
      </span>,
    );
    expect(html).toContain("保持 ");
    expect(html).toContain("<strong>专注</strong>");
    expect(html).not.toMatch(/<(?:ul|ol|li|p|blockquote|h[1-6])\b/);
  });

  it("支持传入自定义 code 组件以保留优先级徽章样式", () => {
    const html = renderToStaticMarkup(
      <InlineMarkdown
        content="优先处理 `[高优]` 与 **核心阻塞项**"
        components={{
          code: ({ children }) => <code className="high">{children}</code>,
        }}
      />,
    );
    expect(html).toContain('<code class="high">[高优]</code>');
    expect(html).toContain("<strong>核心阻塞项</strong>");
  });
});
