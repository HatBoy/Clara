import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InlineMarkdown, stripMarkdown } from "./ChatMarkdown";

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

describe("stripMarkdown", () => {
  it("剥离常见行内与行首 Markdown 标记，保留可读纯文本", () => {
    expect(
      stripMarkdown(
        "## 排期量暴增到 **89 场（负载49%）**，详见 [报告](https://example.com) 与 `task_1`",
      ),
    ).toBe("排期量暴增到 89 场（负载49%），详见 报告 与 task_1");
  });

  it("剥离引用、列表、斜体与删除线标记", () => {
    expect(stripMarkdown("> - **重点**：*今日* ~~跳过~~ 完成复盘")).toBe(
      "重点：今日 跳过 完成复盘",
    );
  });

  it("普通纯文本含数字下划线与星号表达式不被误伤", () => {
    expect(stripMarkdown("推进 foo_bar_1 任务 2 * 3 次")).toBe(
      "推进 foo_bar_1 任务 2 * 3 次",
    );
  });
});
