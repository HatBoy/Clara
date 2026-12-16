/**
 * 票 11 前置勘察 · 数据源页与统一搜索现状截图（一次性脚本）
 * 起隔离 dev 环境（同 perf/smoke 口径），数据源页自动 seed 建议卡；
 * 截图：数据源页亮/暗、搜索弹层（建议命中 + 空态）亮/暗、滚动中组头粘性形态。
 * 运行：node .scratch/ui-convergence/shots-11.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(path.resolve("package.json"));
const { chromium } = require("playwright");

const ROOT = path.resolve(process.cwd());
const PY = "C:/IDE/miniconda3/envs/clara/python.exe";
const BACKEND = "http://127.0.0.1:8000";
const APP = "http://localhost:1420";
const OUT = path.join(ROOT, ".scratch", "ui-convergence", "shots-11");
fs.mkdirSync(OUT, { recursive: true });

const procs = [];
const kill = (p) => p && spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" });

async function waitReady(url, timeout = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* 未监听继续等 */ }
  }
  return false;
}

try {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-shots11-"));
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: "ignore" });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });
  // 灌种子建议卡（seed_if_empty 仅供 pytest fixture，dev 启动零灌入——直接借
  // _ingest_seed_proposals 往临时库插 SEED_PROPOSALS，与 fixture 同构）
  const seedPy = `import sys; sys.path.insert(0, ".")
from database import SessionLocal
from services.seed import _ingest_seed_proposals
db = SessionLocal()
_ingest_seed_proposals(db)
print("seeded", db.execute(__import__("sqlalchemy").text("select count(*) from proposals")).scalar())
db.close()`;
  const seed = spawnSync(PY, ["-c", seedPy], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (seed.status !== 0) throw new Error("种子建议卡灌入失败: " + seed.stderr);
  console.log("seed:", seed.stdout.trim());
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".copilot-input", { timeout: 30_000 });
  await page.waitForTimeout(1500);

  // —— 数据源页（亮）——
  await page.locator(".sidebar-nav-item").filter({ hasText: "数据源" }).click();
  await page.waitForSelector(".ds-list", { timeout: 15_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "ds-light.png") });

  // 滚动中段：组头粘性形态（第二个组头吸顶、卡片从其下方穿过）
  await page.evaluate(() => { const el = document.querySelector(".ds-list"); el.scrollTop = 260; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "ds-light-scrolled.png") });

  // 组头底色透字检测：sticky 头与其下卡片背景色数值对照
  const stickyProbe = await page.evaluate(() => {
    const head = document.querySelector(".ds-group-head");
    if (!head) return { headBg: null, scrollTop: 0 };
    const ps = getComputedStyle(head);
    return { headBg: ps.backgroundColor, scrollTop: document.querySelector(".ds-list").scrollTop };
  });
  console.log("sticky head bg:", JSON.stringify(stickyProbe));

  // —— 数据源页（暗）——
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.evaluate(() => { const el = document.querySelector(".ds-list"); el.scrollTop = 0; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "ds-dark.png") });
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

  // —— 搜索弹层：建议命中（种子卡标题）——
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-modal", { timeout: 5000 });
  await page.fill(".search-input", "体检");
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "search-light.png") });
  const searchProbe = await page.evaluate(() => {
    const res = document.querySelector(".search-results");
    const cs = getComputedStyle(res);
    return { scrollbarWidth: cs.scrollbarWidth, overflowY: cs.overflowY };
  });
  console.log("search-results scrollbar:", JSON.stringify(searchProbe));

  // 搜索（暗）
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "search-dark.png") });
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

  // 搜索空态 + 时间词标签
  await page.fill(".search-input", "上周 体检");
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "search-range.png") });

  await browser.close();
  console.log("截图完成 →", OUT);
  process.exitCode = 0;
} catch (e) {
  console.error("异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
}
