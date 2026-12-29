/**
 * 日程助手草案与全站日程参数编辑区布局统一 — 端到端冒烟验证脚本
 *
 * 覆盖 spec.md 全量验收点（隔离临时 CLARA_DATA_DIR，不触碰真实 dev 库）：
 *   1. schedule 草案编辑态：2×2 等宽网格列对齐、无「入收件箱」按钮、时间面板无「清除」按钮、
 *      修改重复规则为「每天」并确认后写入任务 recurrence_rule = "FREQ=DAILY"
 *   2. split 草案编辑态：无外露「入收件箱」按钮、时间药丸通栏与上行左右外边缘齐平、
 *      点面板内「清除」后显示「暂入收件箱 · 选择时间」、确认后落入收件箱 (start_time = null)
 *   3. inbox / minutes 草案编辑态：单行等宽两列「耗时 | 优先级」，无重复/时间行
 *   4. 多条目面板互斥与 Escape 键盘守卫（面板打开时先关面板，再按才退出编辑态）
 *   5. 日历详情浮层：常规日程重复药丸与时间药丸等高同填充对齐；全天日程单列铺满
 *
 * 用法（需 1420 与 18000 端口空闲，不占用 15678）：
 *   node scripts/smoke-draft-edit-alignment.mjs
 */
/* global console, document, getComputedStyle, localStorage, process, fetch, setTimeout */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..");
const BACKEND_PORT = Number(process.env.CLARA_SMOKE_BACKEND_PORT || 18000);
const VITE_PORT = Number(process.env.CLARA_SMOKE_VITE_PORT || 1420);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const APP_URL = `http://127.0.0.1:${VITE_PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, "0");

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败：${msg}`);
}

function approxEq(a, b, tol = 2, label = "") {
  assert(Math.abs(a - b) <= tol, `${label} 期望接近 ${b.toFixed(1)}，实际 ${a.toFixed(1)}（容差 ${tol}px）`);
}

function isoDateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function resolvePython() {
  const candidates = [
    process.env.CLARA_PYTHON,
    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
    "python",
  ].filter(Boolean);
  for (const exe of candidates) {
    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy"], {
      encoding: "utf8",
    });
    if (res.status === 0) return exe;
  }
  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy）");
}

function portInUse(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(true));
    srv.once("listening", () => srv.close(() => resolve(false)));
    srv.listen(port, "127.0.0.1");
  });
}

function tailBuffer(size = 50) {
  const lines = [];
  return {
    push(chunk) {
      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
      while (lines.length > size) lines.shift();
    },
    text: () => lines.join("\n"),
  };
}

async function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  if (process.platform === "win32" && proc.pid) {
    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  const exited = new Promise((res) => proc.once("exit", res));
  proc.kill();
  await Promise.race([exited, sleep(3000)]);
}

async function waitForHttp(url, timeoutMs, tail) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* 尚未就绪 */
    }
    if (Date.now() > deadline) {
      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
    }
    await sleep(400);
  }
}

async function apiJson(method, urlPath, body) {
  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

function seedProposals(pythonExe, tmpDir, sourceTaskId, tomorrow) {
  const py = `
import json, os, sys
sys.path.insert(0, ${JSON.stringify(path.join(REPO, "backend"))})
os.environ["CLARA_DATA_DIR"] = ${JSON.stringify(tmpDir)}
from datetime import datetime, timedelta
from database import SessionLocal
from models import Proposal, Message

db = SessionLocal()
base = datetime.now() - timedelta(minutes=20)
def add(offset, kind, content, payload):
    p = Proposal(kind=kind, payload=payload, created_at=base + timedelta(minutes=offset))
    db.add(p)
    db.flush()
    m = Message(role="assistant", content=content, proposal_id=p.id, created_at=base + timedelta(minutes=offset))
    db.add(m)
    return p.id

tomorrow = ${JSON.stringify(tomorrow)}
src_id = ${JSON.stringify(sourceTaskId)}

add(1, "schedule", "已为你生成排期草案", {
    "draft_plan": [
        {"title": "周会准备", "duration": 30, "priority": 1, "start": f"{tomorrow}T10:00:00"},
        {"title": "整理接口文档", "duration": 60, "priority": 2, "start": f"{tomorrow}T14:00:00"},
    ]
})
add(2, "split", "已将长任务拆解为 2 块", {
    "source_task_id": src_id,
    "source_title": "长任务原题",
    "items": [
        {"title": "拆解块一", "duration": 60, "priority": 2, "start": f"{tomorrow}T16:00:00"},
    ]
})
add(3, "inbox", "待办清单建议", {
    "items": [{"title": "补充测试用例", "duration": 30, "priority": 2}]
})
add(4, "minutes", "会后行动项", {
    "meeting_title": "需求评审",
    "items": [{"title": "同步排期结论", "duration": 15, "priority": 1}]
})
db.commit()
db.close()
print("SEEDED_OK")
`;
  const res = spawnSync(pythonExe, ["-c", py], { encoding: "utf8" });
  if (res.status !== 0 || !res.stdout.includes("SEEDED_OK")) {
    throw new Error(`种子写入失败:\n${res.stdout}\n${res.stderr}`);
  }
}

async function run() {
  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);

  const pythonExe = resolvePython();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-draft-edit-"));
  const devWal = path.join(REPO, "backend", "data", "clara.db-wal");
  const devWalMtimeBefore = fs.existsSync(devWal) ? fs.statSync(devWal).mtimeMs : null;

  const backendLogPath = path.join(tmpDir, "backend.log");
  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
  const backendTail = tailBuffer();
  const viteTail = tailBuffer();
  let backendProc = null;
  let viteProc = null;
  let browser = null;

  try {
    console.log(`[1/6] 启动隔离后端（CLARA_DATA_DIR=${tmpDir}）...`);
    backendProc = spawn(
      pythonExe,
      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
      {
        cwd: path.join(REPO, "backend"),
        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONIOENCODING: "utf-8" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    backendProc.stdout.on("data", (c) => {
      backendLogStream.write(c);
      backendTail.push(c);
    });
    backendProc.stderr.on("data", (c) => {
      backendLogStream.write(c);
      backendTail.push(c);
    });
    await waitForHttp(`${BACKEND_URL}/api/health`, 30000, backendTail);

    const today = isoDateOffset(0);
    const tomorrow = isoDateOffset(1);
    const regularTask = await apiJson("POST", "/api/tasks", {
      title: "常规详情验收日程",
      start_time: `${today}T10:00:00`,
      end_time: `${today}T11:00:00`,
      priority: 2,
    });
    const allDayTask = await apiJson("POST", "/api/tasks", {
      title: "全天详情验收日程",
      start_time: `${today}T00:00:00`,
      end_time: `${today}T23:59:00`,
      all_day: true,
      priority: 1,
    });
    const sourceLongTask = await apiJson("POST", "/api/tasks", {
      title: "长任务原题",
      start_time: `${tomorrow}T09:00:00`,
      end_time: `${tomorrow}T12:00:00`,
      priority: 2,
    });
    await apiJson("PATCH", "/api/settings", { ai_enabled: true });
    await apiJson("POST", "/api/onboarding/complete", { skipped: true });

    seedProposals(pythonExe, tmpDir, sourceLongTask.id, tomorrow);

    console.log("[2/6] 启动 Vite 前端...");
    const viteCmd = process.platform === "win32" ? "npx.cmd" : "npx";
    viteProc = spawn(viteCmd, ["vite", "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"], {
      cwd: REPO,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
    viteProc.stdout.on("data", (c) => viteTail.push(c));
    viteProc.stderr.on("data", (c) => viteTail.push(c));
    await waitForHttp(APP_URL, 30000, viteTail);

    console.log("[3/6] 启动 Playwright Chromium 并校验草案编辑区布局...");
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      try {
        localStorage.setItem("clara.onboarded", "1");
      } catch {
        /* ignore */
      }
    });
    if (BACKEND_PORT !== 15678) {
      await page.route("http://127.0.0.1:15678/**", async (route) => {
        const req = route.request();
        const url = req.url();
        if (req.headers().accept?.includes("text/event-stream") || /\/events$|\/stream$/.test(url)) {
          await route.abort();
          return;
        }
        const targetUrl = url.replace("http://127.0.0.1:15678", BACKEND_URL);
        try {
          const resp = await route.fetch({ url: targetUrl });
          await route.fulfill({ response: resp });
        } catch {
          await route.abort();
        }
      });
    }
    await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".copilot-proposal", { timeout: 20000 });
    // 等所有 4 张卡片渲染完毕
    await page.waitForFunction(() => document.querySelectorAll(".copilot-proposal").length >= 4, { timeout: 10000 });

    const cardByText = (txt) => page.locator(".copilot-proposal", { hasText: txt });

    // --- A. inbox & minutes 草案：单行等宽两列「耗时 | 优先级」---
    for (const [label, kindText] of [
      ["inbox", "收件箱清单"],
      ["minutes", "会后纪要"],
    ]) {
      const card = cardByText(kindText);
      await card.getByRole("button", { name: "编辑" }).click();
      const attrRow = card.locator(".inbox-todo-attr-row");
      await attrRow.waitFor({ state: "visible" });
      assert((await card.locator(".inbox-todo-time-row").count()) === 0, `${label} 不应渲染时间/重复行`);
      const gBoxes = await attrRow.locator("> .inbox-pill-group").evaluateAll((els) =>
        els.map((e) => e.getBoundingClientRect().width),
      );
      assert(gBoxes.length === 2, `${label} 属性行应有 2 列`);
      approxEq(gBoxes[0], gBoxes[1], 2, `${label} 属性行两列等宽`);
      await card.getByRole("button", { name: "取消" }).click();
    }
    console.log("  ✓ inbox / minutes 单行等宽两列校验通过");

    // --- B. split 草案：无外露「入收件箱」、时间通栏齐平、清除 → 占位文案 → 确认落收件箱 ---
    {
      const card = cardByText("任务拆解");
      await card.getByRole("button", { name: "编辑" }).click();
      assert((await card.getByRole("button", { name: "入收件箱" }).count()) === 0, "split 不应有外露「入收件箱」按钮");

      const attrRect = await card.locator(".inbox-todo-attr-row").boundingBox();
      const whenRect = await card.locator(".inbox-todo-when").boundingBox();
      approxEq(whenRect.x, attrRect.x, 2, "split 时间药丸左缘对齐上行");
      approxEq(whenRect.x + whenRect.width, attrRect.x + attrRect.width, 2, "split 时间药丸右缘对齐上行");

      await card.locator(".inbox-todo-when").click();
      await card.getByRole("button", { name: "清除" }).click();
      const whenText = await card.locator(".inbox-todo-when-text").innerText();
      assert(whenText.includes("暂入收件箱 · 选择时间"), `split 空时间占位错误：${whenText}`);
      await page.keyboard.press("Escape"); // 先关时间面板，不应退出编辑态
      assert((await card.locator(".copilot-edit").count()) === 1, "Escape 应先关闭时间面板而非退出编辑态");

      await card.getByRole("button", { name: /确认采纳/ }).click();
      await page.waitForFunction(
        () => !document.body.innerText.includes("确认采纳"),
        { timeout: 10000 },
      ).catch(() => {});
      await sleep(500);
      const allTasks = await apiJson("GET", "/api/tasks");
      const splitTask = allTasks.find((t) => t.title === "拆解块一");
      assert(splitTask && splitTask.start_time === null, `split 清空时间后应落入收件箱 (start_time=null)，实际：${JSON.stringify(splitTask)}`);
    }
    console.log("  ✓ split 通栏齐平、清除语义与落收件箱校验通过");

    // --- C. schedule 草案：2×2 对齐、无「清除」、面板互斥、Escape 两段式、修改重复规则持久化 ---
    console.log("[4/6] 校验 schedule 2×2 网格、互斥面板与重复规则写入...");
    {
      const card = cardByText("排期草案");
      await card.getByRole("button", { name: "编辑" }).click();
      assert((await card.getByRole("button", { name: "入收件箱" }).count()) === 0, "schedule 不应有「入收件箱」按钮");

      const rows = card.locator(".copilot-edit-row");
      assert((await rows.count()) === 2, "schedule 应有 2 条编辑行");
      const r0AttrCols = await rows.nth(0).locator(".inbox-todo-attr-row > .inbox-pill-group").evaluateAll((els) =>
        els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width }; }),
      );
      const r0TimeCols = await rows.nth(0).locator(".inbox-todo-time-row > .inbox-todo-repeat-setting, .inbox-todo-time-row > .inbox-todo-when").evaluateAll((els) =>
        els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width }; }),
      );
      const r1TimeCols = await rows.nth(1).locator(".inbox-todo-time-row > .inbox-todo-repeat-setting, .inbox-todo-time-row > .inbox-todo-when").evaluateAll((els) =>
        els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width }; }),
      );
      approxEq(r0AttrCols[0].x, r0TimeCols[0].x, 2, "上/下行左列左缘对齐");
      approxEq(r0AttrCols[1].x, r0TimeCols[1].x, 2, "上/下行右列左缘对齐");
      approxEq(r0TimeCols[0].w, r0TimeCols[1].w, 2, "下行两列等宽");
      approxEq(r0TimeCols[0].x, r1TimeCols[0].x, 2, "多条目列边界对齐(左)");
      approxEq(r0TimeCols[1].x, r1TimeCols[1].x, 2, "多条目列边界对齐(右)");

      // 时间面板无「清除」按钮
      await rows.nth(0).locator(".inbox-todo-when").click();
      await rows.nth(0).locator(".inbox-todo-when-panel").waitFor({ state: "visible" });
      assert((await rows.nth(0).getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应有「清除」按钮");

      // 互斥：打开第 1 条的重复面板应关闭第 0 条的时间面板
      await rows.nth(1).locator(".inbox-todo-repeat-bar").click();
      assert((await card.locator(".inbox-todo-when-panel").count()) === 0, "打开重复面板应关闭其他行时间面板");
      assert((await card.locator(".inbox-todo-repeat-panel").count()) === 1, "应只打开一个重复面板");

      // Escape 两段式：先关重复面板，再关编辑态
      await page.keyboard.press("Escape");
      assert((await card.locator(".inbox-todo-repeat-panel").count()) === 0, "第一次 Escape 应关闭重复面板");
      assert((await card.locator(".copilot-edit").count()) === 1, "第一次 Escape 不应退出编辑态");
      await page.keyboard.press("Escape");
      assert((await card.locator(".copilot-edit").count()) === 0, "第二次 Escape 应退出编辑态");

      // 重新进入编辑，将第 0 条设为「每天」并确认采纳
      await card.getByRole("button", { name: "编辑" }).click();
      await rows.nth(0).locator(".inbox-todo-repeat-bar").click();
      await rows.nth(0).locator(".inbox-todo-repeat-panel").getByRole("button", { name: "每天" }).click();
      await page.keyboard.press("Escape");
      await card.getByRole("button", { name: /确认采纳/ }).click();
      await sleep(600);
      const allTasks = await apiJson("GET", "/api/tasks");
      const prepTask = allTasks.find((t) => t.title === "周会准备");
      const docTask = allTasks.find((t) => t.title === "整理接口文档");
      assert(prepTask && prepTask.recurrence_rule === "FREQ=DAILY", `周会准备 recurrence_rule 应为 FREQ=DAILY，实际：${JSON.stringify(prepTask)}`);
      assert(docTask && docTask.recurrence_rule === null, `未改动的整理接口文档 recurrence_rule 应保持 null，实际：${JSON.stringify(docTask)}`);
    }
    console.log("  ✓ schedule 2×2 对齐、互斥、Escape、无清除按钮与重复规则持久化校验通过");

    // --- D. 日历详情浮层：常规日程等高对齐 + 全天日程单列铺满 ---
    console.log("[5/6] 校验日历详情浮层（常规日程与全天日程）...");
    {
      // 确保回到今天视图
      const todayBtn = page.getByRole("button", { name: "今天" }).first();
      if (await todayBtn.isVisible().catch(() => false)) {
        await todayBtn.click();
        await sleep(300);
      }
      // 常规日程（双击避免被拖拽/轻点延迟影响，先滚动可见再点击）
      const regCard = page.getByText(regularTask.title).first();
      await regCard.scrollIntoViewIfNeeded();
      await regCard.click();
      const popover = page.locator(".schedule-detail-attrs");
      await popover.waitFor({ state: "visible", timeout: 5000 }).catch(async () => {
        console.log("  ! 单击未弹出详情，打印 DOM 诊断:", {
          regCount: await page.getByText(regularTask.title).count(),
          allDayCount: await page.getByText(allDayTask.title).count(),
          detailBtns: await page.locator(".schedule-detail-close").count(),
          bodyUrl: page.url(),
        });
        await regCard.dblclick();
        await popover.waitFor({ state: "visible", timeout: 5000 });
      });
      const repeatBtn = popover.locator(".inbox-todo-repeat-bar");
      const whenBtn = popover.locator(".inbox-todo-when");
      const rBox = await repeatBtn.boundingBox();
      const wBox = await whenBtn.boundingBox();
      approxEq(rBox.height, wBox.height, 1, "常规日程重复药丸与时间药丸等高");
      const rStyle = await repeatBtn.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, bw: getComputedStyle(el).borderTopWidth }));
      const wStyle = await whenBtn.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, bw: getComputedStyle(el).borderTopWidth }));
      assert(rStyle.bg === wStyle.bg, `重复与时间药丸背景应一致: ${rStyle.bg} vs ${wStyle.bg}`);
      assert(rStyle.bw === wStyle.bw, `重复与时间药丸边框应一致: ${rStyle.bw} vs ${wStyle.bw}`);
      await page.keyboard.press("Escape");
      await sleep(200);

      // 全天日程
      await page.getByText(allDayTask.title).first().click();
      await popover.waitFor({ state: "visible" });
      const containerBox = await popover.locator(".inbox-todo-time-row").boundingBox();
      const allDayRepeatBox = await popover.locator(".inbox-todo-repeat-bar").boundingBox();
      const allDayPrioBox = await popover.locator(".inbox-todo-attr-row > .inbox-pill-group").boundingBox();
      approxEq(allDayRepeatBox.width, containerBox.width, 2, "全天日程重复药丸单列铺满");
      approxEq(allDayPrioBox.width, containerBox.width, 2, "全天日程优先级药丸单列铺满");
      await page.keyboard.press("Escape");
    }
    console.log("  ✓ 日历详情浮层常规等高与全天单列铺满校验通过");

    // 核对真实 dev 库未被触碰
    const devWalMtimeAfter = fs.existsSync(devWal) ? fs.statSync(devWal).mtimeMs : null;
    assert(devWalMtimeBefore === devWalMtimeAfter, "真实 dev 库 clara.db-wal mtime 发生变化！");

    console.log("[6/6] 全部断言通过！");
  } finally {
    await browser?.close();
    await killTree(viteProc);
    await killTree(backendProc);
    backendLogStream.end();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
