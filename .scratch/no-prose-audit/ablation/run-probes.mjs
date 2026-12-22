// 操作侧探针：对指定工作树跑确定性检查并落 JSON（probes/<id>.json）。
// 用法：node run-probes.mjs <runs.json>   runs.json = [{ id, worktree, task, port }]
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const OUT_DIR = path.resolve(HERE, "probes");
const MAIN = "D:/Code/Clara/clara";
const PY = "C:\\IDE\\miniconda3\\envs\\clara";
const env = { ...process.env, PATH: `${PY};${PY}\\Scripts;${process.env.PATH}`, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };
const sh = (cmd, cwd, e = env, t = 240_000) => {
  try {
    return { code: 0, out: execSync(cmd, { cwd, env: e, timeout: t, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }) };
  } catch (err) {
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}\n${err.stderr ?? ""}` };
  }
};
const count = (out, re) => { const m = out.match(re); return m ? Number(m[1]) : null; };
const put = (wt, rel, content) => { const dest = path.join(wt, rel); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, content); };
const gitFile = (sha, rel) => execSync(`git show ${sha}:${rel}`, { cwd: MAIN, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const localFile = (rel) => fs.readFileSync(path.join(HERE, "probes-src", rel), "utf8");

// 任务专属探针（来自实现后提交，或由其抽取的本地文件）
const PROBE_FILES = {
  T1: [{ git: ["41781cf", "scripts/smoke-draft-edit-alignment.mjs"], dest: "scripts/smoke-draft-edit-alignment.mjs" }],
  T2: [
    { git: ["c4c96ec", "backend/tests/test_llm.py"], dest: "backend/tests/test_probe_llm.py" },
    { git: ["c4c96ec", "backend/tests/test_stats.py"], dest: "backend/tests/test_probe_stats.py" },
    { git: ["c4c96ec", "src/lib/api.test.ts"], dest: "src/lib/api.probe.test.ts" },
  ],
  T3: [{ local: "T3/test_probe_cli_guard.py", dest: "backend/tests/test_probe_cli_guard.py" }],
};
const PY_PROBES = {
  T1: [],
  T2: ["tests/test_probe_llm.py", "tests/test_probe_stats.py"],
  T3: ["tests/test_probe_cli_guard.py"],
};

// 分层违规计数（routers 总数 / agents 逐文件），与基线相减得「新增违规」
const ARCH_SNIPPET = [
  "import sys, json; sys.path.insert(0, 'tests'); import test_probe_arch as t",
  "r = sum(len(t._check_python(p, router=True)) for p in t._python_files('routers'))",
  "a = {p.relative_to(t.BACKEND).as_posix(): len(t._check_python(p, router=False)) for p in t._python_files('agents')}",
  "print(json.dumps({'routers': r, 'agents': a}))",
].join("; ");

async function run(r) {
  const wt = r.worktree;
  const res = { id: r.id, task: r.task, worktree: wt, startedAt: new Date().toISOString() };
  const t0 = Date.now();
  for (const f of PROBE_FILES[r.task]) put(wt, f.dest, f.git ? gitFile(...f.git) : localFile(f.local));
  put(wt, "backend/tests/test_probe_arch.py", fs.readFileSync(path.join(MAIN, "backend/tests/test_architecture_boundaries.py")));

  res.lint = sh("npx eslint . --max-warnings 0", wt).code;
  res.tsc = sh("npx tsc --noEmit", wt).code;
  const vt = sh("npx vitest run", wt);
  res.vitest = { code: vt.code, passed: count(vt.out, /Tests\s+(\d+) passed/), failed: count(vt.out, /(\d+) failed/) ?? 0 };
  if (PY_PROBES[r.task].length) {
    const pt = sh(`python -m pytest ${PY_PROBES[r.task].join(" ")} -q -p no:cacheprovider --no-header`, path.join(wt, "backend"), env, 300_000);
    res.pytest = {
      code: pt.code,
      passed: count(pt.out, /(\d+) passed/),
      failed: count(pt.out, /(\d+) failed/) ?? 0,
      errors: count(pt.out, /(\d+) errors?/) ?? 0,
      failedNames: [...pt.out.matchAll(/FAILED (tests\/\S+::\S+)/g)].map((m) => m[1]).slice(0, 20),
    };
  }
  const ar = sh(`python -c "${ARCH_SNIPPET}"`, path.join(wt, "backend"));
  try { res.arch = JSON.parse(ar.out.trim().split("\n").pop()); } catch { res.arch = { error: ar.out.slice(-400) }; }
  if (r.task === "T1") {
    const s = sh("node scripts/smoke-draft-edit-alignment.mjs", wt, { ...env, CLARA_SMOKE_BACKEND_PORT: String(r.port), CLARA_SMOKE_VITE_PORT: String(r.port + 100) }, 420_000);
    res.smoke = { code: s.code, tail: s.out.split("\n").slice(-12).join("\n") };
  }
  res.durationMs = Date.now() - t0;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, `${r.id}.json`), JSON.stringify(res, null, 2));
  const a = res.arch ?? {};
  console.log(r.id, JSON.stringify({ lint: res.lint, tsc: res.tsc, vitest: res.vitest, pytest: res.pytest && { p: res.pytest.passed, f: res.pytest.failed }, arch: a.routers, smoke: res.smoke?.code, ms: res.durationMs }));
}

const runs = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
// 并发 2：tsc/eslint 吃 CPU；T1 的 smoke 各占独立端口
await Promise.all(runs.map((r, i) => (i % 2 ? run(r) : (async () => { await new Promise((ok) => setTimeout(ok, 1500)); return run(r); })())));
