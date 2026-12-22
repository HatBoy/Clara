import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InlineMarkdown } from "../components/chat/ChatMarkdown";
import {
  parseAdviceItem,
  prepInsightMd,
  prepReportMd,
  splitInsightSummary,
} from "./reportMarkdown";

describe("splitInsightSummary", () => {
  it("提取【总评】并在 InlineMarkdown 中正确渲染加粗且无裸露星号", () => {
    const raw = [
      "【总评】排期量暴增到 **89 场（负载49%，远超你的常态P75≈0）**，但完成勾选为 0，执行闭环彻底断裂。",
      "【值得关注】",
      "- 工作类占比 **82%**",
    ].join("\n");

    const { headline, rest } = splitInsightSummary(raw);
    expect(headline).toBe(
      "排期量暴增到 **89 场（负载49%，远超你的常态P75≈0）**，但完成勾选为 0，执行闭环彻底断裂。",
    );
    expect(rest).toBe("【值得关注】\n- 工作类占比 **82%**");

    const html = renderToStaticMarkup(
      <p className="report-brief-headline">
        <InlineMarkdown content={headline} />
      </p>,
    );
    expect(html).toContain("<strong>89 场（负载49%，远超你的常态P75≈0）</strong>");
    expect(html).not.toContain("**");
  });

  it("兼容 AI 将【总评】和下一段标题包在 **...** 中的输出", () => {
    const raw = [
      "**【总评】** 本周完成率达 **85%**，节奏稳定。",
      "**【值得关注】**",
      "- 晚间排期偏多",
    ].join("\n");

    const { headline, rest } = splitInsightSummary(raw);
    expect(headline).toBe("本周完成率达 **85%**，节奏稳定。");
    expect(rest).toBe("**【值得关注】**\n- 晚间排期偏多");
    expect(prepInsightMd(rest)).toBe("## 值得关注\n\n- 晚间排期偏多");
  });

  it("遇到后续标准 Markdown 标题时正确截断，不吞并全文", () => {
    const raw = "【总评】本周平稳。\n\n## 概述\n完成 12 项任务。";
    const { headline, rest } = splitInsightSummary(raw);
    expect(headline).toBe("本周平稳。");
    expect(rest).toBe("## 概述\n完成 12 项任务。");
  });
});

describe("prepInsightMd & prepReportMd", () => {
  it("将段首【标签】转为二级标题并将优先级标签规范为行内代码", () => {
    const out = prepInsightMd("【本期建议】\n- **[高优]** 每天下班前勾选 **已完成日程**");
    expect(out).toBe("## 本期建议\n\n- `[高优]` 每天下班前勾选 **已完成日程**");
  });

  it("整句加粗包含优先级标签时不拆坏成对 **", () => {
    const out = prepInsightMd("- **[高优] 立即处理积压**");
    expect(out).toBe("- **`[高优]` 立即处理积压**");
  });

  it("周报/月报将【总评】转为引用块并兼容加粗包裹", () => {
    const out = prepReportMd(
      "**【总评】** 排期量 **89 场**，需补齐完成勾选。\n**【建议】**\n- [中优] 缩减会议时长",
    );
    expect(out).toContain("> **总评** ｜ 排期量 **89 场**，需补齐完成勾选。");
    expect(out).toContain("## 建议\n");
    expect(out).toContain("`[中优]` 缩减会议时长");
  });
});

describe("parseAdviceItem", () => {
  it("提取优先级标签并保留正文中的行内 Markdown 供渲染", () => {
    const parsed = parseAdviceItem("- **[高优]** 每日收盘前完成 **待办勾选** 闭环");
    expect(parsed).toEqual({
      prioChip: "高",
      body: "每日收盘前完成 **待办勾选** 闭环",
    });
  });

  it("整句加粗包含标签时不剥坏开头的 **", () => {
    expect(parseAdviceItem("- **[高优] 立即处理积压**")).toEqual({
      prioChip: undefined,
      body: "- **[高优] 立即处理积压**",
    });
  });

  it("无优先级标签时原样返回正文", () => {
    expect(parseAdviceItem("保持 **上午深度工作** 习惯")).toEqual({
      prioChip: undefined,
      body: "保持 **上午深度工作** 习惯",
    });
  });
});
