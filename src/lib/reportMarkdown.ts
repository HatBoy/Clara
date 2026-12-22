export type AdvicePriority = "高" | "中" | "低";

// 所有 ** 包裹均要求成对匹配，避免把 "**[高优] 立即处理**" 或 "**【总评】内容**" 拆坏留下孤立 **
const ADVICE_PRIO_TAG = /^(?:[-*•]\s*)?(?:\*\*\[(高|中|低)优\]\*\*|\[(高|中|低)优\])\s*/;
const PRIO_TAG = /\*\*\[(高|中|低)优\]\*\*|\[(高|中|低)优\]/g;
const SECTION_TAG_RE = /^(?:#{1,6}[ \t]+)?(?:\*\*【([^】]+)】\*\*|【([^】]+)】)[ \t]*/gm;
const REPORT_SUMMARY_RE = /^(?:#{1,6}[ \t]+)?(?:\*\*【总评】\*\*|【总评】)[ \t]*(.+)$/gm;
const INSIGHT_SUMMARY_RE =
  /(?:^|\n)(?:#{1,6}[ \t]+)?(?:\*\*【总评】\*\*|【总评】)[ \t]*\n?([\s\S]*?)(?=\n(?:#{1,6}[ \t]+)?(?:\*\*)?【|\n#{1,6}[ \t]+|$)/;

/** 拆分 AI 洞察：提取【总评】首段作为首屏精炼结论，其余按需展开 */
export const splitInsightSummary = (raw: string): { headline: string; rest: string } => {
  const m = raw.match(INSIGHT_SUMMARY_RE);
  if (m && m[1]?.trim()) {
    const headline = m[1].trim().replace(/\n+/g, " ");
    const rest = raw.replace(m[0], "").trim();
    return { headline, rest };
  }
  const firstPara = raw.trim().split(/\n{2,}/)[0] ?? "";
  const rest = raw.trim().slice(firstPara.length).trim();
  return { headline: firstPara.replace(/^#+\s*/, "").trim(), rest };
};

export const prepInsightMd = (raw: string) =>
  raw
    .replace(SECTION_TAG_RE, (_, boldName: string | undefined, plainName: string | undefined) => {
      return `## ${boldName ?? plainName}\n`;
    })
    .replace(PRIO_TAG, (_, boldPrio: string | undefined, plainPrio: string | undefined) => {
      return `\`[${boldPrio ?? plainPrio}优]\``;
    });

export const prepReportMd = (raw: string) =>
  prepInsightMd(raw.replace(REPORT_SUMMARY_RE, "> **总评** ｜ $1"));

export const parseAdviceItem = (
  text: string,
): { prioChip: AdvicePriority | undefined; body: string } => {
  const prio = text.match(ADVICE_PRIO_TAG);
  const chip = (prio?.[1] ?? prio?.[2]) as AdvicePriority | undefined;
  return {
    prioChip: chip,
    body: prio ? text.slice(prio[0].length) : text,
  };
};
