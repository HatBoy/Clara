/**
 * 票 12 前置勘察 · 统计报告页现状截图（一次性脚本）
 * 起隔离 dev 环境（同 perf/smoke 口径）：gen_test_data 灌任务/历史/遥测（60/21
 * 密度）+ 直插 StatsReport 留档（最新期含四态建议打卡 + 历史三期出趋势线）；
 * 截图：统计页亮/暗、滚动中段（组标与 KPI 带）、历史留档展开态。
 * 运行：node .scratch/ui-convergence/shots-12.mjs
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
const OUT = path.join(ROOT, ".scratch", "ui-convergence", "shots-12");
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
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-shots12-"));
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: "ignore" });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });

  // 灌任务/历史/遥测（60/21 密度——真机编排纪律防预算闸）
  const gen = spawnSync(PY, ["gen_test_data.py", "--count", "60", "--days", "14", "--history", "21"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (gen.status !== 0) throw new Error("gen_test_data 失败: " + gen.stderr);

  // 直插 StatsReport：最新期（本周，四态建议打卡）+ 历史三期（出趋势折线）
  const reportSeed = `import sys; sys.path.insert(0, ".")
from datetime import datetime, timedelta
from database import SessionLocal
from models import StatsReport

db = SessionLocal()
today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
monday = today - timedelta(days=today.weekday())

LATEST_MD = """【总评】本周完成节奏稳中有升，深度块集中在上午，午后拖延略有抬头。
## 概述
近 7 天完成待办 **18 项**，日程发生 **23 场**，负载率 **78%** 处于健康区间。
## 值得关注
午后 13-14 点改期 4 次，为全周拖延高发时段；高优完成率 **62%** 低于低优 15 个百分点。
## 建议
- [高优] 每天上午预留一个 90 分钟深度块，处理最重要的一件事
- [中优] 午后安排轻量协作事务，回避深度工作
- [低优] 周五下午留 30 分钟做本周清理与归档
## 习惯洞察
上午 9-11 点完成倾向最高（0.78），与画像「上午是高效时段」一致。"""

prev_md_tpl = """【总评】{}量稳，深度块集中在上午。
## 概述
完成待办与日程发生保持平稳，负载率处于健康区间。
## 建议
- [中优] 午后安排轻量事务
## 习惯洞察
上午完成倾向最高。"""

rows = [StatsReport(
    period_type="week", period_start=monday,
    content=LATEST_MD,
    payload={"advice_items": [
        {"text": "[高优] 每天上午预留一个 90 分钟深度块，处理最重要的一件事", "status": "completed"},
        {"text": "[中优] 午后安排轻量协作事务，回避深度工作", "status": "proposed"},
        {"text": "[低优] 周五下午留 30 分钟做本周清理与归档", "status": "inboxed", "todo_id": None},
        {"text": "[中优] 晨间先列三件要事再开屏", "status": "dropped"},
    ], "health": {"dimensions": [70, 80, 65, 75, 72], "total": 74},
    "keep_habits": ["上午深度块"]},
    created_at=datetime.now() - timedelta(hours=2))]
for i, (total, label) in enumerate([(71, "上周"), (69, "两周前"), (73, "三周前")]):
    back = monday - timedelta(weeks=i + 1)
    rows.append(StatsReport(period_type="week", period_start=back,
        content=prev_md_tpl.format(label),
        payload={"health": {"dimensions": [68, 78, 64, 73, 70], "total": total}},
        created_at=back + timedelta(days=1, hours=20)))
db.add_all(rows)
db.commit()
print("reports", db.query(StatsReport).count())
db.close()`;
  const seed = spawnSync(PY, ["-c", reportSeed], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (seed.status !== 0) throw new Error("报告留档灌入失败: " + seed.stderr);
  console.log("seed:", seed.stdout.trim());

  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".copilot-input", { timeout: 30_000 });
  await page.waitForTimeout(1500);

  // —— 统计页（亮，顶部）——
  await page.locator(".sidebar-nav-item").filter({ hasText: "统计报告" }).click();
  await page.waitForSelector(".report-body-inner", { timeout: 15_000 });
  await page.waitForTimeout(2500); // 洞察降级文案 + 图表绘制
  await page.screenshot({ path: path.join(OUT, "rep-light.png") });

  // 滚动到 KPI / 精力曲线
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 480; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "rep-light-kpi.png") });

  // 滚动到时间去向（图表 + 热力图）
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 1500; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "rep-light-charts.png") });

  // 滚动到周期复盘（打卡清单 + 正文 + 历史留档）
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 2600; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "rep-light-review.png") });
  // 历史留档展开
  const histBtn = page.locator(".report-history-toggle");
  if (await histBtn.count()) {
    await histBtn.click();
    await page.waitForTimeout(300);
    // 展开第一条历史
    const firstToggle = page.locator(".report-item-toggle").first();
    if (await firstToggle.count()) await firstToggle.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, "rep-light-history.png") });
  }

  // —— 暗色（顶部 + 复盘区）——
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 0; });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "rep-dark.png") });
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 480; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "rep-dark-kpi.png") });
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 2600; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "rep-dark-review.png") });
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

  await browser.close();
  console.log("截图完成 →", OUT);
  process.exitCode = 0;
} catch (e) {
  console.error("异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
}
