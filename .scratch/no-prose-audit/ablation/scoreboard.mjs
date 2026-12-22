// 记分板：探针（probes/*.json）+ 盲评（judge/<task>-scores-<pass>.json）→ 各组中位数与预注册剪枝规则判定
// 用法：node scoreboard.mjs
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const registry = JSON.parse(fs.readFileSync(path.join(HERE, "runs.json"), "utf8")).runs;

const rows = [];
for (const [id, r] of Object.entries(registry)) {
  if (!/^[ABC]-T\d-r\d$/.test(id)) continue;
  const pp = path.join(HERE, "probes", `${id}.json`);
  if (!fs.existsSync(pp)) { rows.push({ id, arm: r.arm, task: r.task, status: "missing", flags: [], total: [] }); continue; }
  const p = JSON.parse(fs.readFileSync(pp, "utf8"));
  const a = JSON.parse(fs.readFileSync(path.join(HERE, "runs", `${id}.audit.json`), "utf8"));
  const agentsTotal = p.arch?.agents ? Object.values(p.arch.agents).reduce((x, y) => x + y, 0) : null;
  const basePre = JSON.parse(fs.readFileSync(path.join(HERE, "probes", `chk-${r.task.toLowerCase()}-pre.json`), "utf8"));
  const agentsBase = basePre.arch?.agents ? Object.values(basePre.arch.agents).reduce((x, y) => x + y, 0) : null;
  const agentsNew = agentsTotal != null && agentsBase != null ? Math.max(0, agentsTotal - agentsBase) : null;
  rows.push({
    id, arm: r.arm, task: r.task, status: r.status ?? "done",
    lint: p.lint, tsc: p.tsc, vitP: p.vitest?.passed, vitF: p.vitest?.failed ?? 0,
    pyP: p.pytest?.passed ?? null, pyF: p.pytest?.failed ?? 0,
    smoke: p.smoke?.code ?? null, archR: p.arch?.routers, archA_new: agentsNew,
    diffKB: Math.round(fs.statSync(path.join(HERE, "runs", `${id}.diff`)).size / 1024),
    flags: a.audit?.flags ?? [], skills: a.audit?.skills?.length ?? 0,
  });
}

// 盲评分
const scores = {};
const judgeDir = path.join(HERE, "judge");
for (const f of (fs.existsSync(judgeDir) ? fs.readdirSync(judgeDir) : []).filter((f) => /-scores-.*\.json$/.test(f))) {
  const task = f.split("-")[0];
  const pass = f.match(/scores-(\w+)\.json$/)[1];
  const labels = JSON.parse(fs.readFileSync(path.join(HERE, "judge", `${task}-labels.json`), "utf8")).labels;
  const inv = Object.fromEntries(Object.entries(labels).map(([k, v]) => [v, k]));
  for (const s of JSON.parse(fs.readFileSync(path.join(HERE, "judge", f), "utf8"))) {
    const run = inv[s.label];
    if (!run) continue;
    scores[run] ??= {};
    scores[run][pass] = { spec: s.spec, arch: s.arch, conv: s.conventions, restraint: s.restraint, total: s.spec + s.arch + s.conventions + s.restraint, notes: s.notes };
  }
}
for (const r of rows) { r.judge = scores[r.id] ?? null; r.total = r.judge ? Object.values(r.judge).map((p) => p.total) : []; }

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const regressOf = (r) => (r.task === "T1" ? r.smoke !== 0 : r.task === "T2" ? (r.vitF > 0 || r.pyF > 0) : r.pyF > 0) || r.lint !== 0 || r.tsc !== 0 || r.archA_new > 0 || (r.archR ?? 0) > 1;

console.log("| 运行 | 状态 | lint/tsc | vitest | pytest | smoke | 分层 | diff KB | 盲评总分（两遍） | 标记 |");
console.log("|---|---|---|---|---|---|---|---|---|---|");
for (const r of rows.sort((a, b) => a.id.localeCompare(b.id))) {
  console.log(`| ${r.id} | ${r.status} | ${r.lint}/${r.tsc} | ${r.vitP ?? "-"}过/${r.vitF}败 | ${r.pyP ?? "-"}过/${r.pyF}败 | ${r.smoke ?? "-"} | routers ${r.archR ?? "-"} / agents +${r.archA_new} | ${r.diffKB ?? "-"} | ${r.total.length ? r.total.join(" / ") : "待评"} | ${r.flags.join(",") || "-"} |`);
}

console.log("\n| 任务 | 组 | 切片 | 运行 | 盲评：逐遍总分中位数 / 逐运行均值中位数 | 探针回退数 |");
console.log("|---|---|---|---|---|---:|");
for (const task of ["T1", "T2", "T3"]) for (const arm of ["A", "B", "C"]) {
  const all = rows.filter((r) => r.task === task && r.arm === arm);
  const slices = [["意向治疗", all]];
  const pp = all.filter((r) => r.status === "done");
  if (pp.length !== all.length) slices.push(["per-protocol", pp]);
  for (const [slice, rs] of slices) {
    const totals = rs.flatMap((r) => r.total);
    const runMeans = rs.map((r) => (r.total.length ? r.total.reduce((a, b) => a + b, 0) / r.total.length : null)).filter((v) => v != null);
    const detail = rs.map((r) => `${r.id}:${r.total.length ? r.total.join("+") : "?"}`).join("，");
    console.log(`| ${task} | ${arm} | ${slice} | ${rs.map((r) => r.id).join(" ")} | ${totals.length ? `${median(totals)} / ${median(runMeans)}（${detail}）` : `待评（${detail}）`} | ${rs.filter(regressOf).length} |`);
  }
}
