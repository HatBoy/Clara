/**
 * 票 12 · S4 单场景 A/B 探针（一次性）：定位 hifreq 提交数偏移归因
 * 复用 perf-baseline 的环境形态与 react-probe 注入，只跑 scenarioStatsChat，
 * 打印 S4 两窗口 react 计数。用法：node .scratch/ui-convergence/ab-s4.mjs [N=1]
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { APP_URL, BACKEND_PORT, BACKEND_URL, VITE_PORT } from "../../scripts/perf/env.mjs";
import { runAllScenarios, scenarioStatsChat } from "../../scripts/perf/scenarios.mjs";
import { seedBackend } from "../../scripts/perf/seed.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..", "..");
const N = Number(process.argv[2]) || 1;

const procs = [];
const kill = (p) => p && spawn("taskkill", ["/PID", String(p.pid), "/T", "/F"], { shell: true, stdio: "ignore" });

async function waitReady(url, timeout = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* */ }
  }
  return false;
}

try {
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", String(VITE_PORT), "--strictPort"], { cwd: REPO, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP_URL + "/"))) throw new Error("vite 未就绪");
  for (let i = 1; i <= N; i++) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-abs4-"));
    const backend = spawn("python", ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT), "--log-level", "warning"], { cwd: path.join(REPO, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: "ignore" });
    procs.push(backend);
    if (!(await waitReady(BACKEND_URL + "/api/health"))) throw new Error("后端未就绪");
    await seedBackend(BACKEND_URL);
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    await context.addInitScript({ path: path.join(REPO, "scripts", "perf", "react-probe.js") });
    const page = await context.newPage();
    const raw = process.env.AB_FULL ? await runAllScenarios(page) : { s4: await scenarioStatsChat(page) };
    const genBtns = await page.evaluate(() => document.querySelectorAll(".report-gen-btn").length);
    const calibCard = await page.evaluate(() => !!document.querySelector(".report-card strong") && [...document.querySelectorAll(".report-card > strong")].some((s) => s.textContent.includes("估时校准")));
    console.log(`  [DOM] .report-gen-btn=${genBtns} 校准卡渲染=${calibCard}`);
    const s4windows = raw.windows ?? raw.s4.windows;
    for (const [wi, w] of s4windows.entries()) {
      console.log(`run${i} w${wi} (${w.label}): commits=${w.commits} components=${w.components} hosts=${w.hosts} duration=${Math.round(w.endT - w.startT)}ms`);
    }
    // 提交节奏：hifreq 窗口内相邻 commit 间隔直方 + perCommit 组件数采样
    const rhythm = await page.evaluate(() => {
      const wins = window.__claraPerf.windows();
      const w1 = wins.find((w) => w.label.includes("hifreq"));
      const log = window.__claraPerf.commitLog().filter((c) => c.t >= w1.startT && c.t <= w1.endT);
      const gaps = log.slice(1).map((c, i) => Math.round(c.t - log[i].t));
      const bucket = {};
      for (const g of gaps) bucket[g < 5 ? "<5" : g < 9 ? "5-8" : g < 13 ? "9-12" : g < 18 ? "13-17" : g < 26 ? "18-25" : ">=26"] = (bucket[g < 5 ? "<5" : g < 9 ? "5-8" : g < 13 ? "9-12" : g < 18 ? "13-17" : g < 26 ? "18-25" : ">=26"] || 0) + 1;
      const comps = log.map((c) => c.components);
      return { n: log.length, bucket, first20gaps: gaps.slice(0, 20), avgComp: (comps.reduce((a, b) => a + b, 0) / comps.length).toFixed(1) };
    });
    console.log("  [节奏]", JSON.stringify(rhythm));
    await browser.close();
    kill(backend); procs.pop();
    try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 }); } catch { /* Windows 句柄延迟释放，留临时目录 */ }
  }
  process.exitCode = 0;
} catch (e) {
  console.error("异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
}
