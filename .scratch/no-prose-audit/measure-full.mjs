// 全量瘦身前后度量（字节 + 行），按类别汇总。改前取自 tar 备份，改后取磁盘现状。
// 用法：node measure-full.mjs   （在 .scratch/no-prose-audit 下运行）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const ROOT = path.resolve(HERE, "../..");
const tmp = process.argv[2];
if (!tmp) throw new Error("usage: node measure-full.mjs <extracted-backup-dir>");

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const beforeFiles = walk(tmp).map((p) => ({ rel: path.relative(tmp, p).split("\\").join("/"), abs: p }));

const ARCHIVE_CANDIDATES = new Set(["docs/ai-optimization.md", "docs/clara_prd_v2_0.md", "docs/product-blueprint.md", "docs/qa-bug-checklist.md", "docs/参考提示词.md", "docs/提示词.md", "docs/improvement-backlog.md", "docs/测试提示词.md", "docs/场景用例.md", "docs/cpto-implementation.md", "docs/README.md"]);
const category = (rel) => {
  if (rel === "AGENTS.md") return "常驻 AGENTS.md";
  if (/\.pen$/.test(rel)) return "非文本资源（不计）";
  if (/^docs\/archive\//.test(rel)) return "档案（archive）";
  if (ARCHIVE_CANDIDATES.has(rel)) return "档案候选（待确认）";
  if (/^docs\//.test(rel) || rel === "backend/tests/RELEASE_ACCEPTANCE.md") return "docs/ 活跃";
  if (/^(PRODUCT|DESIGN|GLOSSARY)\.md$/.test(rel)) return "根目录三文档";
  if (/^\.scratch\//.test(rel)) return ".scratch 议题";
  if (/^\.claude\//.test(rel)) return "技能";
  return "其他";
};
const count = (buf) => ({ bytes: buf.length, lines: buf.toString("utf8").split("\n").length });

const rows = [];
const seen = new Set();
for (const b of beforeFiles) {
  seen.add(b.rel);
  let afterPath = path.join(ROOT, b.rel);
  if (b.rel === "AGENTS.md") afterPath = path.join(HERE, "ablation", "AGENTS.armA.md");
  const before = count(fs.readFileSync(b.abs));
  const after = fs.existsSync(afterPath) ? count(fs.readFileSync(afterPath)) : { bytes: 0, lines: 0 };
  rows.push({ rel: b.rel, cat: category(b.rel), before, after, deleted: !fs.existsSync(afterPath) });
}
// 改后新增（archive 移入件等）
for (const p of walk(path.join(ROOT, "docs"))) {
  const rel = path.relative(ROOT, p).split("\\").join("/");
  if (!seen.has(rel)) rows.push({ rel, cat: category(rel), before: { bytes: 0, lines: 0 }, after: count(fs.readFileSync(p)), added: true });
}

const sum = (cat, k, t) => rows.filter((r) => r.cat === cat).reduce((a, r) => a + r[t][k], 0);
console.log("| 类别 | 文件数 | 前字节 | 后字节 | Δ | 前行 | 后行 | Δ |");
console.log("|---|---:|---:|---:|---:|---:|---:|---:|");
for (const cat of ["常驻 AGENTS.md", "docs/ 活跃", "档案候选（待确认）", "档案（archive）", "根目录三文档", ".scratch 议题", "技能", "其他", "非文本资源（不计）"]) {
  const rs = rows.filter((r) => r.cat === cat);
  if (!rs.length) continue;
  const b0 = sum(cat, "bytes", "before"), b1 = sum(cat, "bytes", "after"), l0 = sum(cat, "lines", "before"), l1 = sum(cat, "lines", "after");
  console.log(`| ${cat} | ${rs.length} | ${b0.toLocaleString()} | ${b1.toLocaleString()} | ${((b1 - b0) / b0 * 100).toFixed(0)}% | ${l0.toLocaleString()} | ${l1.toLocaleString()} | ${((l1 - l0) / l0 * 100).toFixed(0)}% |`);
}
const text = rows.filter((r) => r.cat !== "非文本资源（不计）");
const tb0 = text.reduce((a, r) => a + r.before.bytes, 0), tb1 = text.reduce((a, r) => a + r.after.bytes, 0);
const tl0 = text.reduce((a, r) => a + r.before.lines, 0), tl1 = text.reduce((a, r) => a + r.after.lines, 0);
console.log(`| **合计** | ${text.length} | **${tb0.toLocaleString()}** | **${tb1.toLocaleString()}** | **${((tb1 - tb0) / tb0 * 100).toFixed(0)}%** | **${tl0.toLocaleString()}** | **${tl1.toLocaleString()}** | **${((tl1 - tl0) / tl0 * 100).toFixed(0)}%** |`);
console.log("\n常驻上下文（AGENTS.md）+ 按需活跃文档（docs 活跃 + 根三文档）：",
  (() => { const k = (t) => rows.filter((r) => ["常驻 AGENTS.md", "docs/ 活跃", "根目录三文档"].includes(r.cat)).reduce((a, r) => a + r[t].bytes, 0); return `${k("before").toLocaleString()} → ${k("after").toLocaleString()}`; })());
fs.writeFileSync(path.join(HERE, "measure-full.json"), JSON.stringify(rows, null, 1));
console.log("\n删除的文件：", rows.filter((r) => r.deleted).map((r) => r.rel).join("， ") || "（无）");
console.log("新增的文件：", rows.filter((r) => r.added).map((r) => `${r.rel} (${r.after.bytes.toLocaleString()}B)`).join("，") || "（无）");
