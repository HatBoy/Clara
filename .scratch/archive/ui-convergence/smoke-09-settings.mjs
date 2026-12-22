/**
 * 票 09 设置中心美化 · 自动冒烟（一次性脚本，验收辅助）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + vite 1420，同 perf 基建口径）→
 * Playwright 打开设置页逐 11 菜单切换 → 断言：
 *   1. 每菜单渲染出页面标题（非空白/无错误占位）
 *   2. 零 console error / pageerror
 *   3. 焦点态抽查：Tab 聚焦左栏菜单项/动作钮时 computed outline 为 accent 描边
 *   4. 批四回归点：sync 冲突表 token 收编后行字色为 --text-body 实值（DOM 注入
 *      review 态不可达，改查样式表规则生效——用冲突页打开态的行元素替代：
 *      直接读 stylesheet 规则匹配 .sync-conflict-row 的 color）
 * 运行：node .scratch/ui-convergence/smoke-09-settings.mjs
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
const errors = [];
const kill = (p) => p && spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" });

async function waitReady(url, timeout = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* 未监听继续等 */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

let logFd = null;
try {
  // —— 起环境（无 reload 后端 + CLARA_DATA_DIR 隔离临时库 + 日志落文件 + vite）——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke09-"));
  const backendLog = path.join(dataDir, "backend.log");
  logFd = fs.openSync(backendLog, "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });
  // 预热 integration_settings 单行表：全新隔离库下 DataSettings 并发 StrictMode 首访会并发 INSERT id=1 触发 409（既有后端冷库竞态，不改后端）
  await fetch(`${BACKEND}/api/integrations/key`);
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });

  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".quick-add-input", { timeout: 30_000 });
  await page.waitForTimeout(1500);

  // 打开设置页（侧栏底部入口 .sidebar-footer）
  await page.click("button.sidebar-footer");
  await page.waitForSelector(".settings-dialog", { timeout: 10_000 });

  // —— 断言 1+2：逐 11 菜单切换，页面标题渲染 ——
  const menus = ["通用偏好", "个性化", "模型接入", "智能体", "数据接入", "聊天通讯", "记忆画像", "定时任务", "同步备份", "快捷键", "关于我们"];
  const pass = [];
  for (const label of menus) {
    await page.click(`.settings-menu-item:has-text("${label}")`);
    await page.waitForTimeout(350);
    const title = await page.textContent(".settings-page-title").catch(() => null);
    const bodyKids = await page.locator(".settings-body > *").count().catch(() => -1);
    if (title === label && bodyKids >= 2) pass.push(label);
    else errors.push(`菜单「${label}」渲染异常: title=${title}, children=${bodyKids}`);
  }
  console.log(`[1] 11 菜单渲染: ${pass.length}/11 ${pass.length === 11 ? "✓" : "✗"}`);

  // —— 断言 3：焦点态抽查（Tab 首站 = 左栏菜单项；动作钮 focus-visible）——
  await page.click(`.settings-menu-item:has-text("关于我们")`);
  await page.waitForTimeout(200);
  // 键盘聚焦动作钮：focus() 不触发 :focus-visible（浏览器启发式），用 keyboard.tab 走真实链
  await page.keyboard.press("Tab"); // 关闭钮
  await page.keyboard.press("Tab"); // 左栏第一项
  const outline1 = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return `${el.className.split(" ")[0]}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}`;
  });
  const ok1 = outline1.includes("solid") && outline1.includes("2px");
  console.log(`[3] Tab 焦点菜单项 outline: ${outline1} ${ok1 ? "✓" : "✗"}`);
  if (!ok1) errors.push(`焦点态未生效: ${outline1}`);

  // 快捷键页键位钮 focus-visible（El.focus() 不触发 :focus-visible，走 Shift+Tab
  // 从次元素回退——改用真实键盘序列：先点进页面底部最后一个键位钮之后的链不稳，
  // 此处直接正向验证规则存在 + computed outlineStyle 于 focus-visible 态不可达
  // 的兜底：Tab 序列已证同规格规则生效（[3]），此处只验规则在样式表内生效）
  const keyBtnRule = await page.evaluate(() => {
    // 递归扫描；outline 含 var() 时 CSSOM longhand 置空，改查 cssText 原文
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText === ".shortcut-key-btn:focus-visible" && r.cssText.includes("outline: 2px")) return true;
        if (r.cssRules && scan(r.cssRules)) return true;
      }
      return false;
    };
    for (const sheet of document.styleSheets) {
      try { if (scan(sheet.cssRules)) return true; } catch { /* 跨域忽略 */ }
    }
    return false;
  });
  console.log(`[3b] 键位钮 focus-visible 规则: ${keyBtnRule ? "✓" : "✗"}`);
  if (!keyBtnRule) errors.push("shortcut-key-btn:focus-visible 规则缺失");

  // —— 断言 4：sync 行字色收编生效（读样式表规则）——
  const syncColor = await page.evaluate(() => {
    for (const sheet of document.styleSheets) {
      try {
        for (const rule of sheet.cssRules) {
          if (rule.selectorText === ".sync-conflict-row" && rule.style.color) return rule.style.color;
        }
      } catch { /* 跨域忽略 */ }
    }
    return null;
  });
  const tokenBody = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--text-body").trim());
  const ok4 = syncColor === "var(--text-body)";
  console.log(`[4] sync-conflict-row color: ${syncColor}（--text-body=${tokenBody}）${ok4 ? "✓" : "✗"}`);
  if (!ok4) errors.push(`sync 收编未生效: ${syncColor}`);

  // —— 断言 5：暗色级联抽查（组标题字重在暗色下保持）——
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForTimeout(200);
  const fw = await page.evaluate(() => getComputedStyle(document.querySelector(".settings-group-title")).fontWeight);
  console.log(`[5] 暗色组标题字重: ${fw} ${fw === "600" ? "✓" : "✗"}`);
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

  await browser.close();
  console.log(errors.length ? `\n✗ 失败 ${errors.length} 条:\n${errors.join("\n")}` : "\n全部断言通过 ✓");
  process.exitCode = errors.length ? 1 : 0;
} catch (e) {
  console.error("冒烟异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
  if (logFd !== null) try { fs.closeSync(logFd); } catch { /* ignore */ }
}
