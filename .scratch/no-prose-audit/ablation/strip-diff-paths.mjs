// 用法：node strip-diff-paths.mjs <runId> <path1> <path2> ...
import fs from "node:fs";
const [id, ...paths] = process.argv.slice(2);
const f = `.scratch/no-prose-audit/ablation/runs/${id}.diff`;
const diff = fs.readFileSync(f, "utf8");
const parts = diff.split(/^(?=diff --git )/m).filter(Boolean);
const kept = parts.filter((p) => { const m = p.match(/^diff --git a\/(\S+) b\//); return !m || !paths.includes(m[1]); });
fs.writeFileSync(f, kept.join(""));
console.log(id, "sections", parts.length, "->", kept.length, "bytes", Buffer.byteLength(kept.join("")));
