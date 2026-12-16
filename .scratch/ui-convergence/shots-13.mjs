/**
 * 票 13 前置勘察 · 收件箱右栏现状截图（一次性脚本）
 * 起隔离 dev 环境（同 perf/smoke 口径），HTTP 种子多种形态任务（无 meta 矮卡 /
 * 带耗时 / 归属项目 / 已排期单次 / 已排期重复系列 / 已完成已排期 / 子任务 / 备注）
 * + 两项目；截图：收件箱页亮/暗、展开编辑区（属性行+时间行）、重复面板、日期
 * 月历面板、项目页（开关开含已排期）、暗色展开卡。
 * 运行：node .scratch/ui-convergence/shots-13.mjs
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
const OUT = path.join(ROOT, ".scratch", "ui-convergence", "shots-13");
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
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-shots13-"));
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: "ignore" });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });

  // —— 种子：两项目 + 多形态任务（naive 本地时间，无 Z 后缀）——
  const mk = async (body) => {
    const r = await fetch(`${BACKEND}/api/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`seed task ${body.title}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const proj = async (name, color) => {
    const r = await fetch(`${BACKEND}/api/projects`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, color }) });
    return r.json();
  };
  const p1 = await proj("网站重构", "#6366f1");
  await proj("个人成长", "#10b981");

  const day = (offset, hm) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const [h, m] = hm.split(":").map(Number);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}:00`;
  };

  const t1 = await mk({ title: "写周报", duration_mins: 60, priority: 1, notes: "汇总本周数据后成稿" });
  await mk({ title: "买打印机墨盒", priority: 3 });
  await mk({ title: "整理会议纪要", duration_mins: 30, priority: 2 });
  await mk({ title: "评审登录页设计稿", duration_mins: 45, priority: 1, project_id: p1.id });
  await mk({ title: "需求评审会", duration_mins: 60, priority: 2, project_id: p1.id, start_time: day(1, "10:00"), end_time: day(1, "11:00") });
  await mk({ title: "每周例会", duration_mins: 60, priority: 2, project_id: p1.id, recurrence_rule: "FREQ=WEEKLY;BYDAY=WE", start_time: day(-14, "09:30"), end_time: day(-14, "10:30") });
  const t8 = await mk({ title: "晨跑", duration_mins: 30, priority: 3, project_id: p1.id, start_time: day(0, "07:00"), end_time: day(0, "07:30") });
  // 子任务 + 完成态（PATCH）
  const patch = (id, body) => fetch(`${BACKEND}/api/tasks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  await patch(t1.id, { subtasks: [{ text: "拉数据", done: true }, { text: "写初稿", done: false }] });
  await patch(t8.id, { done: true });
  console.log("seed ok");

  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".copilot-input", { timeout: 30_000 });
  await page.waitForTimeout(1500);

  // —— 收件箱页（亮）——
  await page.locator(".sidebar-nav-item").filter({ hasText: "收件箱" }).click();
  await page.waitForSelector(".inbox-list .inbox-todo", { timeout: 15_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, "inbox-light.png") });

  // 展开编辑区（点「写周报」卡的展开钮——悬浮组在卡右下角）
  const card = page.locator(".inbox-todo").filter({ hasText: "写周报" });
  await card.hover();
  await card.locator('button[aria-label="编辑"]').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "inbox-expanded-light.png") });

  // 重复面板展开
  await page.locator(".inbox-todo-repeat-bar").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "inbox-repeat-panel.png") });

  // 日期月历面板（互斥：点日期药丸自动关重复面板）
  await page.locator(".inbox-todo-when").first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "inbox-when-panel.png") });

  // 提示条（智能安排结果形态）：不真发请求，改勾选完成一条触发 notice
  await page.locator(".inbox-todo").filter({ hasText: "买打印机墨盒" }).locator(".inbox-todo-check").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "inbox-notice.png") });

  // —— 项目页（开关开：未排期 + 已排期单次 + 系列 + 完成行）——
  await page.locator(".sidebar-nav-item").filter({ hasText: "收件箱" }).click(); // 先回列表页防编辑态干扰
  await page.waitForTimeout(300);
  await page.locator(".sidebar-project-item").filter({ hasText: "网站重构" }).first().click();
  await page.waitForSelector(".inbox-list .inbox-todo", { timeout: 15_000 });
  await page.locator(".inbox-toggle").click(); // 开「已排期」
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "project-scheduled-light.png") });

  // —— 暗色两形态 ——
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "project-scheduled-dark.png") });
  await page.locator(".sidebar-nav-item").filter({ hasText: "收件箱" }).click();
  await page.waitForSelector(".inbox-list .inbox-todo", { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "inbox-dark.png") });
  const card2 = page.locator(".inbox-todo").filter({ hasText: "整理会议纪要" });
  await card2.hover();
  await card2.locator('button[aria-label="编辑"]').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "inbox-expanded-dark.png") });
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
