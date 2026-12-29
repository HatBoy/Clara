// 首启入职访谈第 1 步「你的一天」午休行：复用设置页的 SetTimeRangeSelect（HH:MM 下拉对），
// 与「午休 11:30 - 13:30」标签同口径——此前是十进制小时数字输入（回显 11.5 / 13.5），用户得知道 11:30 要输 11.5。
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/settings";
import OnboardingWizard from "./OnboardingWizard";

const noop = () => {};

describe("OnboardingWizard 第 1 步午休行", () => {
  it("午休时段以 HH:MM 下拉对呈现（11.5 → 11:30、13.5 → 13:30），不再是十进制小时数字输入", () => {
    const html = renderToStaticMarkup(
      <OnboardingWizard
        settings={{ ...DEFAULT_SETTINGS, lunchEnabled: true, lunchStart: 11.5, lunchEnd: 13.5 }}
        onClose={noop}
        onDone={noop}
        onOpenModel={noop}
      />,
    );
    expect(html).toMatch(/aria-label="开始时间"[^>]*><span class="set-select-value">11:30<\/span>/);
    expect(html).toMatch(/aria-label="结束时间"[^>]*><span class="set-select-value">13:30<\/span>/);
    expect(html).not.toContain('value="11.5"');
    expect(html).not.toContain('value="13.5"');
  });
});
