import { describe, expect, it } from "vitest";
import { stripMarkdown } from "./markdown";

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

  it("处理粗斜体、内含星号的加粗以及多行列表前缀", () => {
    expect(stripMarkdown("***重点*** 与 **2 * 3 = 6**\n- 第二行\n> 第三行")).toBe(
      "重点 与 2 * 3 = 6 第二行 第三行",
    );
  });

  it("普通纯文本含数字下划线与星号表达式不被误伤", () => {
    expect(stripMarkdown("推进 foo_bar_1 任务 2 * 3 次")).toBe(
      "推进 foo_bar_1 任务 2 * 3 次",
    );
  });
});
