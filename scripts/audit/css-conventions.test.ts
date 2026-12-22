// 全站 CSS 惯例的机器强制（原 main-layout.md / AGENTS.md 文字惯例的替代）：
// 1. 可滚动容器必须配 4px 细滚动条 + Firefox `scrollbar-width: thin` 兜底
// 2. 含 fixed 后代的表面本体禁挂 backdrop-filter（filter 会成为 fixed 的包含块，坐标漂移）
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve("src");

interface Rule {
  file: string;
  selector: string;
  body: string;
}

function parse(file: string): Rule[] {
  const text = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  // 仅取顶层规则；@supports / @media / @container 块内规则一并展开（本仓库只嵌套一层）
  const visit = (block: string) => {
    for (const m of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      rules.push({ file, selector: m[1].trim().replace(/\s+/g, " "), body: m[2] });
    }
    for (const m of block.matchAll(/@(?:supports|media|container)[^{]*\{([\s\S]*?)\n\}/g)) visit(m[1]);
  };
  visit(text);
  return rules;
}

function cssRules(): Rule[] {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : p.endsWith(".css") ? [p] : [];
    });
  return walk(SRC).flatMap(parse);
}

// 选择器各分支的「主体类」：最后一个简单选择器上的类名（滚动条配对规则挂在这里）
const subjectClasses = (selector: string) =>
  selector.split(",").map((part) => (part.match(/\.([a-zA-Z0-9_-]+)/g) ?? []).pop()?.slice(1)).filter(Boolean);

export function scrollbarOffenders(rules: Rule[]): string[] {
  const offenders: string[] = [];
  for (const r of rules) {
    if (!/(^|[^-])overflow(-y)?:\s*(auto|scroll)/.test(r.body)) continue;
    for (const base of subjectClasses(r.selector)) {
      const sameFile = rules.filter((x) => x.file === r.file);
      const webkit = sameFile.some(
        (x) => x.selector.includes(`.${base}::-webkit-scrollbar`) && /width:\s*4px/.test(x.body),
      );
      const firefox = sameFile.some(
        (x) => x.selector.includes(`.${base}`) && /scrollbar-width:\s*thin/.test(x.body),
      );
      if (!webkit || !firefox) {
        offenders.push(`${path.relative(SRC, r.file)} :: ${r.selector} (webkit:${webkit} firefox:${firefox})`);
      }
    }
  }
  return offenders;
}

// 内含 fixed 弹层/浮层的表面：frost 只能走 ::before 垫层
const FIXED_HOSTS = [".schedule", ".schedule-detail", ".inbox", ".inbox-todo", ".sidebar", ".settings-dialog", ".settings-card", ".model-card"];

export function backdropOffenders(rules: Rule[]): string[] {
  const offenders: string[] = [];
  for (const r of rules) {
    if (r.selector.includes("::") || r.selector.includes(":") || !/backdrop-filter/.test(r.body)) continue;
    for (const sel of r.selector.split(",")) {
      if (FIXED_HOSTS.includes(sel.trim())) offenders.push(`${path.relative(SRC, r.file)} :: ${sel.trim()}`);
    }
  }
  return offenders;
}

describe("细滚动条惯例", () => {
  it("every overflow:auto/scroll container pairs with a 4px ::-webkit-scrollbar rule and a Firefox fallback", () => {
    expect(scrollbarOffenders(cssRules()), "新滚动容器须照 .schedule-scroll 复刻细滚动条（width:4px + scrollbar-width:thin）").toEqual([]);
  });

  it("catches a scroll container without the thin scrollbar (self-check)", () => {
    const bad = [{ file: SRC + "/a.css", selector: ".menu", body: "overflow-y: auto;" }];
    expect(scrollbarOffenders(bad)).toHaveLength(1);
    const good = [
      bad[0],
      { file: SRC + "/a.css", selector: ".menu", body: "scrollbar-width: thin;" },
      { file: SRC + "/a.css", selector: ".menu::-webkit-scrollbar", body: "width: 4px;" },
    ];
    expect(scrollbarOffenders(good)).toEqual([]);
  });
});

describe("backdrop-filter 包含块红线", () => {
  it("surfaces that host fixed descendants never put backdrop-filter on their own rule", () => {
    expect(backdropOffenders(cssRules()), "这些表面内含 fixed 后代，backdrop-filter 会改写其包含块——改走 ::before 垫层").toEqual([]);
  });

  it("catches blur on a fixed-host surface but allows its ::before mat (self-check)", () => {
    const file = SRC + "/a.css";
    expect(backdropOffenders([{ file, selector: ".sidebar", body: "backdrop-filter: blur(12px);" }])).toHaveLength(1);
    expect(backdropOffenders([{ file, selector: ".sidebar::before", body: "backdrop-filter: blur(12px);" }])).toEqual([]);
  });
});
