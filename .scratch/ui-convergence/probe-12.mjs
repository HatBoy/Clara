/**
 * 票 12 勘察探针 · 复盘区分隔线几何 + 焦点态现状 + 图标钮过渡现状（一次性）
 * 起隔离环境（复用 shots-12 种子口径）→ 定位 .report-latest-head 与
 * .report-advice 的 border 几何（双线间距）+ 全页可聚焦元素 focus-visible 覆盖
 * + 图标钮 transition 覆盖扫描。
 * 运行：node .scratch/ui-convergence/probe-12.mjs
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
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-probe12-"));
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: "ignore" });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });
  const gen = spawnSync(PY, ["gen_test_data.py", "--count", "60", "--days", "14", "--history", "21"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (gen.status !== 0) throw new Error("gen_test_data 失败: " + gen.stderr);
  const reportSeed = `import sys; sys.path.insert(0, ".")
from datetime import datetime, timedelta
from database import SessionLocal
from models import StatsReport
db = SessionLocal()
today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
monday = today - timedelta(days=today.weekday())
md = "[总评]测试。\\n## 建议\\n- [高优] 每天上午预留深度块"
db.add(StatsReport(period_type="week", period_start=monday, content=md,
    payload={"advice_items": [
        {"text": "[高优] 每天上午预留一个 90 分钟深度块", "status": "completed"},
        {"text": "[中优] 午后安排轻量协作事务", "status": "proposed"},
        {"text": "[低优] 周五下午清理归档", "status": "inboxed", "todo_id": None},
        {"text": "[中优] 晨间先列三件要事", "status": "dropped"},
    ], "health": {"dimensions": [70, 80, 65, 75, 72], "total": 74}},
    created_at=datetime.now() - timedelta(hours=2)))
for i, total in enumerate([71, 69, 73]):
    back = monday - timedelta(weeks=i + 1)
    db.add(StatsReport(period_type="week", period_start=back, content=md,
        payload={"health": {"total": total}}, created_at=back + timedelta(days=1, hours=20)))
db.commit(); db.close(); print("ok")`;
  const seed = spawnSync(PY, ["-c", reportSeed], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (seed.status !== 0) throw new Error("报告灌入失败: " + seed.stderr);
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".copilot-input", { timeout: 30_000 });
  await page.waitForTimeout(1200);
  await page.locator(".sidebar-nav-item").filter({ hasText: "统计报告" }).click();
  await page.waitForSelector(".report-body-inner", { timeout: 15_000 });
  await page.waitForTimeout(2000);

  // —— 分隔线几何：latest-head 底线与 advice 顶线的间距 ——
  const lineGeom = await page.evaluate(() => {
    const head = document.querySelector(".report-latest-head");
    const advice = document.querySelector(".report-advice");
    if (!head || !advice) return null;
    const hb = head.getBoundingClientRect();
    const ab = advice.getBoundingClientRect();
    const hcs = getComputedStyle(head);
    const acs = getComputedStyle(advice);
    return {
      headBorderBottom: hcs.borderBottomWidth,
      adviceBorderTop: acs.borderTopWidth,
      headBottomY: hb.bottom,
      adviceTopY: ab.top,
      gapBetweenLines: +(ab.top - hb.bottom).toFixed(1),
      adviceMarginTop: acs.marginTop,
    };
  });
  console.log("分隔线几何:", JSON.stringify(lineGeom));

  // —— 焦点态现状：全页 button focus 有无 outline ——
  const focusScan = await page.evaluate(() => {
    const btns = [...document.querySelectorAll(".report-page button, .energy-card button")];
    return btns.map((b) => {
      const cs = getComputedStyle(b);
      return {
        cls: (b.className || "bare").split(" ").slice(0, 2).join("."),
        outline: `${cs.outlineStyle} ${cs.outlineWidth}`,
        transition: cs.transitionDuration !== "0s" ? cs.transitionDuration : "none",
      };
    });
  });
  console.log("按钮焦点/过渡现状:");
  for (const b of focusScan) console.log(" ", JSON.stringify(b));

  // —— Tab 链实测：页头第一个钮聚焦时 computed outline ——
  await page.focus(".report-range-btn");
  const tabOutline = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return `${el.className}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}`;
  });
  console.log("Tab 聚焦 .report-range-btn:", tabOutline);

  await browser.close();
  process.exitCode = 0;
} catch (e) {
  console.error("异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
}
