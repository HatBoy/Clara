/**
 * 票 13 前置勘察 · 收件箱右栏缺口探针实证（一次性脚本）
 * 起隔离 dev 环境（同 shots-13 种子），逐项坐实疑似缺口后才动 CSS：
 *   P1 键盘焦点态：面板全部可聚焦控件 computed outline（键盘模态下 :focus-visible）
 *   P2 悬停过渡：无 transition 的类 computed transition-duration
 *   P3 reduced-motion：.inbox-spin 无限旋转动画在 reduce 下是否仍在跑
 *   P4 几何：meta 行内间距对称性（Clock→时长 vs 徽标→项目标识）等
 *   P5 滚动条：.inbox-todo-when-time-col Firefox 兜底对（scrollbar-color）
 *   P6 确认气泡按钮（ConfirmPopover，卡内删除流）焦点态/过渡
 * 运行：node .scratch/ui-convergence/probe-13.mjs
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

const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);

try {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-probe13-"));
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: "ignore" });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });

  const mk = async (body) => {
    const r = await fetch(`${BACKEND}/api/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return r.json();
  };
  const proj = async (name, color) => (await fetch(`${BACKEND}/api/projects`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, color }) })).json();
  const p1 = await proj("网站重构", "#6366f1");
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
  await fetch(`${BACKEND}/api/tasks/${t1.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subtasks: [{ text: "拉数据", done: true }, { text: "写初稿", done: false }] }) });

  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  log("页面就绪，开始探针");
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".copilot-input", { timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.locator(".sidebar-nav-item").filter({ hasText: "收件箱" }).click();
  await page.waitForSelector(".inbox-list .inbox-todo", { timeout: 15_000 });
  await page.waitForTimeout(600);

  log("P1 收起态焦点");
  // 键盘模态建立：真实按一次 Tab（此后脚本 focus() 也匹配 :focus-visible——smoke-12 同法）
  await page.keyboard.press("Tab");
  const out = {};

  // —— P1 焦点态（收起态控件：头部三钮 + 卡上勾选/图标钮）——
  out.focusCollapsed = await page.evaluate(() => {
    const probe = () => {
      const el = document.activeElement;
      const cs = getComputedStyle(el);
      return { cls: el.className.split(" ")[0], style: cs.outlineStyle, w: cs.outlineWidth, off: cs.outlineOffset };
    };
    const seq = [];
    const focusSeq = (sels) => {
      for (const s of sels) {
        const el = document.querySelector(s);
        if (!el) { seq.push({ cls: s, missing: true }); continue; }
        el.focus();
        seq.push(probe());
      }
    };
    focusSeq([
      ".inbox-sort",
      ".inbox-toggle",
      ".inbox-collapse",
      ".inbox-todo .inbox-todo-check",
      ".inbox-todo-actions .inbox-todo-icon",
      ".inbox-todo-actions .inbox-todo-icon.del",
    ]);
    document.activeElement?.blur();
    return seq;
  });

  // 展开编辑区 → 编辑区控件焦点
  log("展开编辑区");
  const card = page.locator(".inbox-todo").filter({ hasText: "写周报" });
  await card.hover();
  await card.locator('button[aria-label="编辑"]').click();
  await page.waitForTimeout(500);
  out.focusEdit = await page.evaluate(() => {
    const seq = [];
    for (const s of [
      ".inbox-todo-note",
      ".subtask-check",
      ".subtask-del",
      ".subtask-add",
      ".inbox-todo-duration",
      ".inbox-todo-prio-item",
      ".inbox-todo-repeat-bar",
      ".inbox-todo-when",
    ]) {
      const el = document.querySelector(s);
      if (!el) { seq.push({ cls: s, missing: true }); continue; }
      el.focus();
      const cs = getComputedStyle(el);
      seq.push({ cls: el.className.split(" ")[0], style: cs.outlineStyle, w: cs.outlineWidth, off: cs.outlineOffset, borderColor: cs.borderColor });
    }
    document.activeElement?.blur();
    return seq;
  });

  // 开日期面板 → 面板内控件焦点
  log("开日期面板");
  await page.locator(".inbox-todo-when").first().click();
  await page.waitForTimeout(400);
  out.focusWhen = await page.evaluate(() => {
    const seq = [];
    for (const s of [".inbox-todo-when-nav button", ".inbox-todo-when-day:not(:disabled)", ".inbox-todo-when-time button", ".inbox-todo-when-time-item:not(:disabled)"]) {
      const el = document.querySelector(s);
      if (!el) { seq.push({ cls: s, missing: true }); continue; }
      el.focus();
      const cs = getComputedStyle(el);
      seq.push({ cls: el.className.split(" ")[0], txt: el.textContent.trim().slice(0, 6), style: cs.outlineStyle, w: cs.outlineWidth, off: cs.outlineOffset });
    }
    document.activeElement?.blur();
    return seq;
  });
  await page.keyboard.press("Escape");

  log("P2 过渡");
  // —— P2 过渡缺失（computed transition）——
  out.transitions = await page.evaluate(() => {
    const sels = [
      ".inbox-collapse", ".inbox-sort", ".inbox-todo-icon", ".inbox-todo-repeat-option",
      ".inbox-todo-repeat-weekday", ".inbox-todo-when-nav button", ".inbox-todo-when-day",
      ".inbox-todo-when-time-item", ".inbox-todo-when-time button", ".inbox-est-hint button",
      ".inbox-notice-undo", ".inbox-todo-check", ".subtask-check", ".subtask-del",
    ];
    const r = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) { r[s] = "MISSING"; continue; }
      const cs = getComputedStyle(el);
      r[s] = `${cs.transitionProperty} ${cs.transitionDuration}`;
    }
    // 未渲染的类注入探针元素（notice-undo / est-hint 当前态不可见）
    const inject = (cls) => {
      const el = document.createElement(cls === "inbox-notice-undo" ? "button" : "button");
      el.className = cls;
      document.querySelector(".inbox").appendChild(el);
      const cs = getComputedStyle(el);
      const t = `${cs.transitionProperty} ${cs.transitionDuration}`;
      el.remove();
      return t;
    };
    r[".inbox-notice-undo"] = inject("inbox-notice-undo");
    return r;
  });

  // —— P3 reduced-motion：.inbox-spin 双态对照 ——
  out.spin = {};
  out.spin.normal = await page.evaluate(() => {
    const el = document.createElement("span");
    el.className = "inbox-spin";
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const v = { name: cs.animationName, dur: cs.animationDuration, iter: cs.animationIterationCount };
    el.remove();
    return v;
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  out.spin.reduced = await page.evaluate(() => {
    const el = document.createElement("span");
    el.className = "inbox-spin";
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const v = { name: cs.animationName, dur: cs.animationDuration, iter: cs.animationIterationCount };
    el.remove();
    return v;
  });
  await page.emulateMedia({ reducedMotion: null });

  // —— P4 几何：meta 行间距对称性 ——
  out.geometry = await page.evaluate(() => {
    const meta = document.querySelector(".inbox-todo-meta");
    const kids = meta ? [...meta.children] : [];
    const gaps = kids.map((k, i) => (i === 0 ? null : Math.round(k.getBoundingClientRect().left - kids[i - 1].getBoundingClientRect().right)));
    return {
      metaChildren: kids.map((k) => (k.getAttribute("class") || k.tagName).split(" ")[0]),
      gapsBetweenChildren: gaps,
      metaComputedGap: meta ? getComputedStyle(meta).gap : null,
      projectMarginLeft: meta?.querySelector(".inbox-todo-project") ? getComputedStyle(meta.querySelector(".inbox-todo-project")).marginLeft : null,
    };
  });

  // —— P5 滚动条 Firefox 兜底对 ——
  out.scrollbar = await page.evaluate(() => {
    const el = document.querySelector(".inbox-todo-when-time-col");
    const list = document.querySelector(".inbox-list");
    return {
      timeCol: el ? { w: getComputedStyle(el).scrollbarWidth, c: getComputedStyle(el).scrollbarColor } : "未开面板",
      inboxList: list ? { w: getComputedStyle(list).scrollbarWidth, c: getComputedStyle(list).scrollbarColor } : null,
    };
  });

  log("P6 确认气泡");
  // —— P6 确认气泡（卡内删除流）：悬停删除钮开气泡（真点击若不稳降级 JS click）——
  await page.locator(".inbox-todo-when").first().click(); // 先关面板（互斥路径外点收）
  await page.waitForTimeout(200);
  const card2 = page.locator(".inbox-todo").filter({ hasText: "整理会议纪要" });
  await card2.hover();
  const delBtn = card2.locator('button[title="删除"]');
  await delBtn.click();
  await page.waitForTimeout(300);
  let popVisible = (await page.locator(".confirm-pop").count()) > 0;
  if (!popVisible) {
    // 降级：JS 直点触发器（绕过命中测试——探针只取 computed，不涉行为断言）
    await delBtn.evaluate((el) => el.click());
    await page.waitForTimeout(300);
    popVisible = (await page.locator(".confirm-pop").count()) > 0;
  }
  log(`P6 气泡可见=${popVisible}`);
  if (popVisible) {
    out.confirmPop = await page.evaluate(() => {
      const seq = [];
      for (const s of [".confirm-pop-cancel", ".confirm-pop-ok"]) {
        const el = document.querySelector(s);
        if (!el) { seq.push({ cls: s, missing: true }); continue; }
        el.focus();
        const cs = getComputedStyle(el);
        seq.push({ cls: el.className.split(" ")[0], style: cs.outlineStyle, w: cs.outlineWidth, t: `${cs.transitionProperty} ${cs.transitionDuration}` });
      }
      document.activeElement?.blur();
      return seq;
    });
  } else {
    out.confirmPop = "OPEN_FAILED（真点击与 JS click 均未开——登记探针限制）";
  }

  await browser.close();
  console.log(JSON.stringify(out, null, 2));
  process.exitCode = 0;
} catch (e) {
  console.error("异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
}
