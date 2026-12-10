/**
 * 票 11 数据源页与统一搜索美化 · 自动冒烟（tdd 红→绿；一次性脚本，验收辅助）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + CLARA_DATA_DIR 临时库 + 种子建议卡 +
 * vite 1420，同 perf/smoke 口径）→ Playwright 断言：
 *   1. 数据源页：5 组种子卡渲染；粘性组头不透明底（亮 #fff / 暗 #25262b——
 *      半透明 glass-panel 会透出下滚卡片）；hover 操作组四钮渲染
 *   2. 搜索弹层：Ctrl+K 唤起 + 建议组/创建行渲染；清除钮与结果行 Tab 焦点描边
 *      computed 实证；结果区 5px 细滚动条规格（Firefox 兜底 + webkit 规则扫描
 *      + thumb:hover 加深步）；spinner reduced-motion 关动画（探针注入双态对照）
 *   3. 焦点态规则扫描（票 09 规格：outline 2px + accent-border + offset）：
 *      ds-group-accept / ds-trace-toggle / ds-refresh / search-range-tag 钮
 *   4. 行为零回归守卫：弹层骨架 frost 保持；Esc 关闭；建议行点击跳数据源页
 *   5. 零 console error / pageerror
 * 运行：node .scratch/ui-convergence/smoke-11-ds-search.mjs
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
const results = [];
const check = (name, ok, detail) => {
  results.push(ok);
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? " — " + detail : ""}`);
  if (!ok) errors.push(`${name}${detail ? " — " + detail : ""}`);
};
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
  // —— 起环境（无 reload 后端 + 临时库 + 种子建议卡 + vite）——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke11-"));
  const logFd = fs.openSync(path.join(dataDir, "backend.log"), "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });
  const seedPy = `import sys; sys.path.insert(0, ".")
from database import SessionLocal
from services.seed import _ingest_seed_proposals
db = SessionLocal()
_ingest_seed_proposals(db)
db.close()
print("ok")`;
  const seed = spawnSync(PY, ["-c", seedPy], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (seed.status !== 0) throw new Error("种子建议卡灌入失败: " + seed.stderr);
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });

  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".copilot-input", { timeout: 30_000 });
  await page.waitForTimeout(1200);

  // —— 面 1：数据源页 ——
  await page.locator(".sidebar-nav-item").filter({ hasText: "数据源" }).click();
  await page.waitForSelector(".ds-list .ds-group", { timeout: 15_000 });
  await page.waitForTimeout(800);

  const groupCount = await page.locator(".ds-group").count();
  check("种子建议卡 5 组渲染", groupCount === 5, `${groupCount} 组`);

  const headLight = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector(".ds-group-head"));
    return { bg: cs.backgroundColor, bb: cs.borderBottomWidth + " " + cs.borderBottomColor };
  });
  check("粘性组头不透明底（亮 #fff）", headLight.bg === "rgb(255, 255, 255)", headLight.bg);
  check("粘性组头底部 hairline（同票 09 sync 表头）", headLight.bb.startsWith("1px"), headLight.bb);

  // hover 操作组四钮（确认/智能排期/删除/编辑）渲染守卫
  const actions = await page.evaluate(() => document.querySelector(".ds-card .inbox-todo-actions").querySelectorAll("button").length);
  check("卡内悬停操作组四钮结构", actions === 4, `${actions} 钮`);

  // 暗色粘性底
  const headDark = await page.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "dark");
    return getComputedStyle(document.querySelector(".ds-group-head")).backgroundColor;
  });
  check("粘性组头不透明底（暗 #25262b）", headDark === "rgb(37, 38, 43)", headDark);
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

  // —— 面 2：搜索弹层 ——
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-modal", { timeout: 5000 });
  await page.fill(".search-input", "体检");
  await page.waitForTimeout(900);
  const hasResults = await page.locator(".search-group").count();
  check("建议组渲染（「体检」命中种子卡）", hasResults >= 1, `${hasResults} 组`);
  check("快速创建行渲染", (await page.locator(".search-row").count()) >= 2, `${await page.locator(".search-row").count()} 行`);

  // 弹层骨架 frost 回归守卫（票 07 共享单源不被本批波及）
  const frost = await page.evaluate(() => getComputedStyle(document.querySelector(".data-modal"), "::before").backdropFilter);
  check("弹层骨架 frost 保持（blur 28px）", frost.includes("blur(28px)"), frost);

  // Tab 链焦点描边 computed 实证：input → 清除钮 → 首个结果行（描边色经
  // var(--accent-border) 探针对照，防令牌值变更误报——票 10 cmd-item.active 同法）
  await page.focus(".search-input");
  await page.keyboard.press("Tab");
  const clearFocus = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.outlineColor = "var(--accent-border)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).outlineColor;
    probe.remove();
    return `${el.className.split(" ")[0]}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}|${accent}`;
  });
  check("清除钮 Tab 焦点描边", clearFocus.startsWith("search-clear|") && clearFocus.includes("solid") && clearFocus.includes("2px") && clearFocus.split("|")[3] === clearFocus.split("|")[4], clearFocus);

  await page.keyboard.press("Tab");
  const rowFocus = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.outlineColor = "var(--accent-border)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).outlineColor;
    probe.remove();
    return `${el.className.split(" ")[0]}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}|${accent}`;
  });
  check("结果行 Tab 焦点描边", rowFocus.startsWith("search-row") && rowFocus.includes("solid") && rowFocus.includes("2px") && rowFocus.split("|")[3] === rowFocus.split("|")[4], rowFocus);

  // 结果区滚动条规格：Firefox 兜底 computed + webkit 规则扫描（含加深步）
  const resultsScroll = await page.evaluate(() => getComputedStyle(document.querySelector(".search-results")).scrollbarWidth);
  check("结果区细滚动条（scrollbar-width thin）", resultsScroll === "thin", resultsScroll);
  const webkitRules = await page.evaluate(() => {
    const flags = { bar: false, thumb: false, deepen: false };
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText) {
          const segs = r.selectorText.split(",").map((s) => s.trim());
          if (segs.includes(".search-results::-webkit-scrollbar") && r.cssText.includes("width: 5px")) flags.bar = true;
          if (segs.includes(".search-results:hover::-webkit-scrollbar-thumb") && r.cssText.includes("var(--scrim-soft)")) flags.thumb = true;
          if (segs.includes(".search-results::-webkit-scrollbar-thumb:hover") && r.cssText.includes("var(--scrim)")) flags.deepen = true;
        }
        if (r.cssRules) scan(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
    }
    return flags;
  });
  check("结果区 webkit 滚动条 5px + thumb 悬停浮现 + 加深步", webkitRules.bar && webkitRules.thumb && webkitRules.deepen, JSON.stringify(webkitRules));

  // spinner reduced-motion：注入探针双态对照（正常态转 / reduce 态停——防恒 none 假绿）
  const spinNormal = await page.evaluate(() => {
    const el = document.createElement("span");
    el.className = "search-spinning";
    document.querySelector(".search-modal").appendChild(el);
    const name = getComputedStyle(el).animationName;
    el.remove();
    return name;
  });
  check("spinner 常态旋转动画在位", spinNormal === "search-spin", spinNormal);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const spinReduced = await page.evaluate(() => {
    const el = document.createElement("span");
    el.className = "search-spinning";
    document.querySelector(".search-modal").appendChild(el);
    const name = getComputedStyle(el).animationName;
    el.remove();
    return name;
  });
  check("spinner reduced-motion 关动画", spinReduced === "none", spinReduced);
  await page.emulateMedia({ reducedMotion: null });

  // 焦点态规则扫描（Tab 链不可达或本面未触发的规则——样式表扫描，照票 09/10 先例：
  // 验 accent-border + outline-offset 两要素非仅 outline 2px）
  const ruleHits = await page.evaluate(() => {
    const wanted = [
      ".ds-group-accept:focus-visible",
      ".ds-trace-toggle:focus-visible",
      ".ds-refresh:focus-visible",
      ".search-range-tag button:focus-visible",
    ];
    const found = new Set();
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText) {
          for (const s of r.selectorText.split(",")) {
            const t = s.trim();
            if (wanted.includes(t) && r.cssText.includes("outline: 2px") && r.cssText.includes("var(--accent-border)") && r.cssText.includes("outline-offset")) found.add(t);
          }
        }
        if (r.cssRules) scan(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
    }
    return { found: [...found], missing: wanted.filter((w) => !found.has(w)) };
  });
  check("焦点态规则 4 类全在样式表生效", ruleHits.missing.length === 0, ruleHits.missing.length ? `缺:${ruleHits.missing.join(",")}` : `${ruleHits.found.length}/4`);

  // 时间过滤标签渲染守卫（120 分档能力零回归）+ Esc 关闭
  await page.fill(".search-input", "上周 体检");
  await page.waitForTimeout(900);
  const rangeTag = await page.locator(".search-range-tag").count();
  check("时间过滤标签渲染", rangeTag === 1, `${rangeTag} 个`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("Esc 关闭搜索弹层", (await page.locator(".search-modal").count()) === 0);

  // 建议行点击跳数据源页（跳转链 proposal 腿零回归）：重开弹层 → 点建议行
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".search-modal", { timeout: 5000 });
  await page.fill(".search-input", "体检");
  await page.waitForTimeout(900);
  await page.locator(".search-row").first().click();
  await page.waitForTimeout(500);
  check("建议行点击跳数据源页", (await page.locator(".ds-list .ds-group").count()) >= 1);

  await browser.close();
  const passCount = results.filter(Boolean).length;
  console.log(`\n冒烟结果：${passCount}/${results.length} 通过`);
  console.log(errors.length ? `✗ 失败 ${errors.length} 条:\n${errors.join("\n")}` : "全部断言通过 ✓");
  process.exitCode = errors.length ? 1 : 0;
} catch (e) {
  console.error("冒烟异常:", e.message);
  process.exitCode = 1;
} finally {
  procs.forEach(kill);
}
