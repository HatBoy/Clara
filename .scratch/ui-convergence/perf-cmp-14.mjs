/**
 * 票 14 性能复测比对（一次性）：pre-14 对照件 vs 新 baseline.json
 * 口径同票 13：React 计数稳定面（提交/组件/宿主 + byName 全键）× 2 run × 10 窗，
 * 剔除 S4 hifreq 高频窗（负载双形态方差带，票 12 批报告登记）——逐值比对零差即无劣化。
 * 运行：node .scratch/ui-convergence/perf-cmp-14.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "noop-cmp-14.js"));
const pre = require(path.join(here, "perf", "baseline.pre-14.json"));
const post = require(path.join(here, "perf", "baseline.json"));

const diffs = [];
let compared = 0;
const HIFREQ = "s4-stats-stream-hifreq";

for (const run of post.runs) {
  const preRun = pre.runs.find((r) => r.run === run.run);
  if (!preRun) { diffs.push(`run${run.run}: pre 缺失`); continue; }
  for (const [name, sc] of Object.entries(run.scenarios)) {
    for (const w of sc.windows) {
      if (w.label === HIFREQ) continue; // 高频窗剔除（票 12 登记的双形态方差带）
      const preW = preRun.scenarios[name]?.windows.find((x) => x.label === w.label);
      if (!preW) { diffs.push(`${w.label}: pre 缺失`); continue; }
      for (const k of ["commits", "components", "perCommitMax", "hosts"]) {
        compared++;
        if (w.react[k] !== preW.react[k]) diffs.push(`run${run.run} ${w.label} react.${k}: ${preW.react[k]} → ${w.react[k]}`);
      }
      const names = new Set([...Object.keys(preW.react.byName), ...Object.keys(w.react.byName)]);
      for (const n of names) {
        compared++;
        const a = preW.react.byName[n] ?? 0;
        const b = w.react.byName[n] ?? 0;
        if (a !== b) diffs.push(`run${run.run} ${w.label} byName[${n}]: ${a} → ${b}`);
      }
    }
  }
}

console.log(`稳定面比对 ${compared} 项（2 run × 8 窗 × 4 指标 + byName 全键）`);
if (diffs.length) {
  console.log(`✗ 差异 ${diffs.length} 条:`);
  for (const d of diffs) console.log("  " + d);
  process.exitCode = 1;
} else {
  console.log("全键逐值零差 ✓");
}
