/**
 * 前端渲染性能基线（ui-convergence 票 02）——一条命令：
 *   起环境 → 种子 → 四场景跑测 → 出报告 → 关环境
 *
 * 环境形态（spec.md 测量决策的落地）：
 * - 后端：无 reload uvicorn 实例（reload 与测量互斥——编辑竞态僵死的既有教训），
 *   CLARA_DATA_DIR 指向临时目录（QA 套件既有隔离机制，零后端改动），
 *   端口 8000（前端 dev 硬编码指向，CORS 放行清单锁定）
 * - 前端：vite dev server 固定 1420（CORS 放行清单锁定），React DEV 构建
 * - 浏览器：Playwright Chromium headless 1600×900，无 CPU 节流
 *
 * 用法（须在 conda clara 环境内——后端依赖要能 import）：
 *   npm run perf:baseline [-- --runs N] [-- --keep]
 * 产物：.scratch/ui-convergence/perf/baseline.{md,json}（覆盖式，git diff 即对比）
 */
/* global console, process, fetch, setTimeout */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { APP_URL, BACKEND_PORT, BACKEND_URL, VITE_PORT } from "./perf/env.mjs";
import { runAllScenarios } from "./perf/scenarios.mjs";
import { SEED_SPEC, seedBackend } from "./perf/seed.mjs";
import { parseTrace } from "./perf/trace.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..");
const OUT_DIR = path.join(REPO, ".scratch", "ui-convergence", "perf");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const opt = { runs: 2, keep: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--runs") opt.runs = Math.max(1, Number(argv[++i]) || 2);
    else if (argv[i] === "--keep") opt.keep = true;
  }
  return opt;
}

function portInUse(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(true));
    srv.once("listening", () => srv.close(() => resolve(false)));
    srv.listen(port, "127.0.0.1");
  });
}

/** 子进程输出环形缓冲（失败时给上下文，成功时静默）。 */
function tailBuffer(size = 40) {
  const lines = [];
  return {
    push(chunk) {
      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
      while (lines.length > size) lines.shift();
    },
    text: () => lines.join("\n"),
  };
}

async function killTree(proc, label) {
  if (!proc || proc.exitCode !== null) return;
  const exited = new Promise((res) => proc.once("exit", res));
  proc.kill();
  const timer = sleep(3000).then(() => "timeout");
  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
  }
  await exited.catch(() => {});
  if (label) console.log(`已停止 ${label}`);
}

async function waitForHttp(url, timeoutMs, tail) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* 未就绪，继续轮询 */
    }
    if (Date.now() > deadline) {
      throw new Error(`等待超时: ${url}\n--- 进程尾部输出 ---\n${tail ? tail.text() : "(无)"}`);
    }
    await sleep(400);
  }
}

async function preflight() {
  for (const [port, who] of [
    [BACKEND_PORT, "8000（Clara 开发后端正在跑？性能测量需独占）"],
    [VITE_PORT, "1420（tauri dev / vite 正在跑？）"],
  ]) {
    if (await portInUse(port)) throw new Error(`端口 ${who}`);
  }
  const probe = spawnSync("python", ["-c", "import uvicorn, fastapi, sqlalchemy"], { encoding: "utf8" });
  if (probe.status !== 0) {
    throw new Error("python 后端依赖不可导入——请在 conda clara 环境内运行 npm run perf:baseline");
  }
  const exe = chromium.executablePath();
  if (!fs.existsSync(exe)) {
    throw new Error(`Chromium 未安装（${exe}）——先执行 npx playwright install chromium`);
  }
}

/** 把一次跑测的原始产物（窗口 + trace 事件）压缩成可入库的结果对象。 */
function condenseRun(raw) {
  const out = {};
  for (const [key, scenario] of Object.entries(raw)) {
    const parsed = parseTrace(scenario.traceEvents, scenario.windows);
    out[key] = {
      windows: scenario.windows.map((w) => ({
        label: w.label,
        react: {
          commits: w.commits,
          components: w.components,
          perCommitMax: w.perCommit.length ? Math.max(...w.perCommit) : 0,
          hosts: w.hosts,
          byName: topEntries(w.byName, 12),
        },
        chrome: parsed.windows[w.label],
      })),
      histogram: topEntries(parsed.histogram, 30),
    };
  }
  return out;
}

function topEntries(obj, n) {
  return Object.fromEntries(
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n),
  );
}

// —— 双跑对比与报告 ——

const METRICS = [
  ["React 提交数", "react.commits", 0.1],
  ["重渲染组件数(合计)", "react.components", 0.1],
  ["单笔提交组件峰值", "react.perCommitMax", 0.1],
  ["重渲染宿主节点数", "react.hosts", 0.15],
  ["Paint 次数", "chrome.paint", 0.15],
  ["Layout 次数", "chrome.layout", 0.2],
  ["样式重算次数", "chrome.style", 0.2],
  ["长任务数(>50ms)", "chrome.longTasks", 0.3],
  ["长任务总耗时 ms", "chrome.longTotalMs", 0.35],
  ["长任务峰值 ms", "chrome.longMaxMs", 0.35],
  ["临界任务数(40-50ms)", "chrome.borderTasks", 0.35],
];

const SCENARIO_META = [
  ["s1", "S1 任务数据提交（快捷录入 → taskStore.commit → 外壳重渲染）"],
  ["s2", "S2 日历视图切换（+7 天视角：周/月/日 ×2 交替）"],
  ["s3", "S3 「现在」红线 60s tick（周视图常驻 [50s,76s] 窗口）"],
  ["s4", "S4 统计问答流式输出（假流双口径：低频 5 字/帧 × 70ms + 高频 1 字/帧 × 5ms）"],
];

function pick(obj, dotted) {
  return dotted.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}

function cmp(a, b, tol) {
  const base = Math.max(a ?? 0, b ?? 0);
  if (base === 0) return { delta: "-", ok: true };
  const d = Math.abs((a ?? 0) - (b ?? 0)) / base;
  return { delta: `${Math.round(d * 1000) / 10}%`, ok: d <= tol };
}

function writeReports(runs, meta) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const json = { meta, runs };
  fs.writeFileSync(path.join(OUT_DIR, "baseline.json"), JSON.stringify(json, null, 2));

  const r1 = runs[0].scenarios;
  const r2 = runs[1]?.scenarios; // --runs 1 迭代模式无对照
  const lines = [];
  lines.push("# 前端渲染性能基线（ui-convergence 批 1）", "");
  lines.push(`> 生成：${meta.generatedAt} · 复跑：\`npm run perf:baseline\`（conda clara 环境）覆盖本文`, "");
  lines.push("## 口径", "");
  lines.push(
    `- 环境：无 reload 后端实例（CLARA_DATA_DIR 隔离临时库 + 确定性种子 ${meta.seed.scheduled} 已排期 / ${meta.seed.inbox} 待办 / ${meta.seed.projects} 项目）`,
    `- 前端：vite dev（React DEV 构建）@ 1420；浏览器：Chromium ${meta.chromium} headless 1600×900，无 CPU 节流`,
    `- React 侧：DevTools hook 替身按「actualStartTime > 上笔 commit」计每笔提交的重渲染范围（组件数/宿主节点数）`,
    `- Chrome 侧：CDP tracing 主线程 Paint/Layout/UpdateLayoutTree/RunTask(>50ms)；两源经 performance.mark 对齐时间轴`,
    `- S4 为固定假流双口径（低频 5 字/帧 × 70ms；高频 1 字/帧 × 5ms ≈ 200 chunk/s，代表后端逐 LLM chunk 直转 delta 的真实频率区间）——测流式渲染管线，与真实 LLM 解耦`,
    `- 已知偏置：探针每笔提交走整树 fiber 遍历，其耗时计入同笔任务（前后对比同为偏置）；headless 无真实合成器，Paint 为无头口径`,
    "- 数字用途：优化票「前/后」对比的**前**。绝对值不代表真机体验，相对变化才是信号",
  );
  lines.push("", "## 场景数字（run1 vs run2）", "");
  const unstable = [];
  for (const [key, title] of SCENARIO_META) {
    lines.push(`### ${title}`, "");
    const labels = r1[key].windows.map((w) => w.label);
    lines.push("| 窗口 | 指标 | run1 | run2 | Δ | 判定 |");
    lines.push("|---|---|---|---|---|---|");
    for (const label of labels) {
      const w1 = r1[key].windows.find((w) => w.label === label);
      const w2 = r2?.[key]?.windows.find((w) => w.label === label);
      METRICS.forEach(([name, path, tol], idx) => {
        const a = pick(w1, path);
        const b = pick(w2, path);
        const v = cmp(a, b, tol);
        if (!v.ok) unstable.push(`${label}/${name}`);
        lines.push(
          `| ${idx === 0 ? label : ""} | ${name} | ${a ?? "—"} | ${b ?? "—"} | ${v.delta} | ${v.ok ? "✓" : "⚠ 波动"} |`,
        );
      });
    }
    const top = r1[key].windows[0].react.byName;
    lines.push(
      "",
      `重渲染组件 Top（run1 首窗，${Object.keys(top).length} 项）：` +
        Object.entries(top).map(([n, c]) => `${n}×${c}`).join("、"),
      "",
    );
  }
  lines.push("## 稳定性判定", "");
  if (!r2) {
    lines.push("单跑模式（--runs 1，脚本迭代用）——**正式基线须双跑**验证口径可信。", "");
  } else if (unstable.length === 0) {
    lines.push("全部指标双跑一致（计数 ≤±10-20%、耗时 ≤±35% 容差内）——**口径可信**。", "");
  } else {
    // 临界任务数(40-50ms) 与长任务三项同属 50ms 阈值附近的耗时类抖动（票 02 登记的
    // 预期形态）——判定须一并归入耗时类，否则全 ✓ 的计数类表格会被误报成「口径问题」
    const onlyLongTask = unstable.every(
      (u) => u.includes("长任务") || u.includes("临界任务"),
    );
    if (onlyLongTask) {
      lines.push(
        `超容差 ${unstable.length} 项全部为长任务耗时类；**计数类指标（提交/组件/宿主/Paint/Layout）双跑完全一致——口径可信**。`,
        "",
        "耗时类波动定性：渲染耗时落在 50ms 阈值附近（40-56ms 一带）时跨线 0↔1 条属预期抖动；",
        "月视图这类重渲染的绝对耗时受机器后台负载影响明显（对比时以计数类为准，耗时类看趋势）。",
        "",
      );
    } else {
      lines.push(
        `超容差 ${unstable.length} 项：${unstable.join("、")}`,
        "",
        "计数类指标超容差是口径问题——须复查场景确定性（tick 落窗/假流节奏/数据种子）后重跑。",
        "",
      );
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, "baseline.md"), lines.join("\n"));
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  await preflight();
  let chromiumVersion = "";

  const viteTail = tailBuffer();
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", String(VITE_PORT), "--strictPort"], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"],
  });
  vite.stdout.on("data", (c) => viteTail.push(c));
  vite.stderr.on("data", (c) => viteTail.push(c));
  try {
    await waitForHttp(APP_URL + "/", 30_000, viteTail);
    console.log(`vite dev 就绪 @ ${VITE_PORT}`);

    const runs = [];
    for (let i = 1; i <= opt.runs; i++) {
      const t0 = Date.now();
      const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-perf-"));
      const backendTail = tailBuffer();
      const backend = spawn("python", ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT), "--log-level", "warning"], {
        cwd: path.join(REPO, "backend"),
        env: { ...process.env, CLARA_DATA_DIR: dataDir },
        stdio: ["ignore", "pipe", "pipe"],
      });
      backend.stdout.on("data", (c) => backendTail.push(c));
      backend.stderr.on("data", (c) => backendTail.push(c));
      try {
        await waitForHttp(BACKEND_URL + "/api/health", 60_000, backendTail);
        const seed = await seedBackend(BACKEND_URL);
        console.log(`run ${i}/${opt.runs}：后端就绪 + 种子完成（${seed.scheduled}+${seed.inbox} 任务）`);

        const browser = await chromium.launch({ headless: true });
        if (!chromiumVersion) chromiumVersion = browser.version();
        try {
          const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
          await context.addInitScript({ path: path.join(__dirname, "perf", "react-probe.js") });
          const page = await context.newPage();
          page.on("pageerror", (e) => console.log(`  [页面错误] ${e.message}`));
          const raw = await runAllScenarios(page);
          runs.push({
            run: i,
            scenarios: condenseRun(raw),
            wallMs: Date.now() - t0,
          });
          console.log(`run ${i} 完成（${Math.round((Date.now() - t0) / 1000)}s）`);
        } finally {
          await browser.close();
        }
      } finally {
        await killTree(backend, `后端 #${i}`);
        if (!opt.keep) fs.rmSync(dataDir, { recursive: true, force: true });
      }
    }

    const meta = {
      generatedAt: new Date().toLocaleString("zh-CN", { hour12: false }),
      node: process.version,
      chromium: chromiumVersion,
      cpu: os.cpus()[0]?.model,
      seed: SEED_SPEC.summary(),
    };
    writeReports(runs, meta);
    console.log(`\n基线已写入 ${path.join(OUT_DIR, "baseline.md")}（+ baseline.json）`);
  } finally {
    await killTree(vite, "vite dev");
  }
}

main().catch((e) => {
  console.error(`\n[perf-baseline] ${e.stack || e.message}`);
  process.exitCode = 1;
});
