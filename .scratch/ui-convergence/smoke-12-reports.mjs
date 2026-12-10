/**
 * 票 12 统计报告页美化 · 自动冒烟（tdd 红→绿；一次性脚本，验收辅助）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + CLARA_DATA_DIR 临时库 + gen_test_data
 * 60/21 密度 + 直插 StatsReport 四态打卡留档，同 shots-12 口径）→ Playwright 断言：
 *   1. 复盘区双发丝线去重：latest-head+advice 与 item-head+md 相邻兄弟单线化
 *   2. 焦点态（票 09 规格）：Tab 键盘模态下 computed 实证描边（范围钮/打卡钮/
 *      星期 Tab）+ 全类规则扫描（accent-border + outline-offset 两要素）
 *   3. 悬停微过渡：七类钮 transition 抽查 + 分段钮 hover 规则（:not(.active) 保护）
 *   4. reduced-motion：加载呼吸与洞察刷新旋转关动画（注入探针双态对照）
 *   5. 行为零回归守卫：范围切换重拉、打卡三钮四态结构、历史留档展开、
 *      energy tab 切换、图表 tooltip frost 保持、捕获态动画全关
 *   6. 零 console error / pageerror
 * 运行：node .scratch/ui-convergence/smoke-12-reports.mjs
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

/** 键盘模态下聚焦读 computed 焦点描边（Chromium :focus-visible 按「最后输入
 * 模态」判定：先按一次 Tab 建立键盘模态，脚本 focus 即匹配）——描边色经
 * var(--accent-border) 探针对照，防令牌值变更误报 */
async function focusOutline(page, selector) {
  await page.focus(selector);
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const cs = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.outlineColor = "var(--accent-border)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).outlineColor;
    probe.remove();
    return `${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}|${accent}`;
  }, selector);
}

try {
  // —— 起环境 ——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke12-"));
  const logFd = fs.openSync(path.join(dataDir, "backend.log"), "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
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
md = "[总评]本周完成节奏稳中有升。\\n## 概述\\n近 7 天完成待办 **18 项**。\\n## 建议\\n- [高优] 每天上午预留一个 90 分钟深度块\\n- [中优] 午后安排轻量协作事务"
db.add(StatsReport(period_type="week", period_start=monday, content=md,
    payload={"advice_items": [
        {"text": "[高优] 每天上午预留一个 90 分钟深度块", "status": "completed"},
        {"text": "[中优] 午后安排轻量协作事务", "status": "proposed"},
        {"text": "[低优] 周五下午留 30 分钟做本周清理与归档", "status": "inboxed", "todo_id": None},
        {"text": "[中优] 晨间先列三件要事再开屏", "status": "dropped"},
    ], "health": {"dimensions": [70, 80, 65, 75, 72], "total": 74}},
    created_at=datetime.now() - timedelta(hours=2)))
for i, total in enumerate([71, 69, 73]):
    back = monday - timedelta(weeks=i + 1)
    db.add(StatsReport(period_type="week", period_start=back, content=md,
        payload={"advice_items": [{"text": "[中优] 午后安排轻量协作事务", "status": "proposed"}],
                 "health": {"total": total}},
        created_at=back + timedelta(days=1, hours=20)))
db.commit(); db.close(); print("ok")`;
  const seed = spawnSync(PY, ["-c", reportSeed], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, encoding: "utf8" });
  if (seed.status !== 0) throw new Error("报告留档灌入失败: " + seed.stderr);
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
  await page.locator(".sidebar-nav-item").filter({ hasText: "统计报告" }).click();
  await page.waitForSelector(".report-body-inner", { timeout: 15_000 });
  await page.waitForTimeout(2200); // 洞察降级文案 + 图表绘制

  // —— 面 1：复盘区双发丝线去重 ——
  const lineGeom = await page.evaluate(() => {
    const advice = document.querySelector(".report-latest-head + .report-advice");
    return advice ? getComputedStyle(advice).borderTopWidth : "missing";
  });
  check("打卡清单紧跟头行时顶线去重（单线分界）", lineGeom === "0px", `advice borderTop=${lineGeom}`);

  // 历史留档展开后的 item-head + md 同款
  await page.locator(".report-history-toggle").click();
  await page.waitForTimeout(300);
  await page.locator(".report-item-toggle").first().click();
  await page.waitForTimeout(300);
  const histLine = await page.evaluate(() => {
    const md = document.querySelector(".report-item-head + .report-md");
    return md ? getComputedStyle(md).borderTopWidth : "missing";
  });
  check("历史展开正文紧跟条头时顶线去重", histLine === "0px", `md borderTop=${histLine}`);
  // 未紧跟条头的 advice（历史展开区内）顶线保持——分界职责不丢
  const histAdvice = await page.evaluate(() => {
    const adv = document.querySelector(".report-item .report-advice");
    return adv ? getComputedStyle(adv).borderTopWidth : "missing";
  });
  check("历史展开区打卡清单顶线保持（跟正文非相邻）", histAdvice === "1px", `advice borderTop=${histAdvice}`);

  // —— 面 2：焦点态（票 09 规格：outline 2px + accent-border + offset 2）——
  await page.keyboard.press("Tab"); // 建立键盘模态（:focus-visible 判定依据）
  const rangeOutline = await focusOutline(page, ".report-range-btn");
  check("范围钮键盘焦点描边", rangeOutline.split("|")[0] === "solid" && rangeOutline.split("|")[1] === "2px" && rangeOutline.split("|")[2] === rangeOutline.split("|")[3], rangeOutline);
  const opsOutline = await focusOutline(page, ".report-advice-ops button");
  check("打卡三钮键盘焦点描边", opsOutline.split("|")[0] === "solid" && opsOutline.split("|")[1] === "2px" && opsOutline.split("|")[2] === opsOutline.split("|")[3], opsOutline);
  const tabOutline2 = await focusOutline(page, ".energy-tab");
  check("星期 Tab 键盘焦点描边", tabOutline2.split("|")[0] === "solid" && tabOutline2.split("|")[1] === "2px" && tabOutline2.split("|")[2] === tabOutline2.split("|")[3], tabOutline2);

  // 全类规则扫描（Tab 链未逐一实证的规则——照票 09/10/11 先例验两要素）
  const ruleHits = await page.evaluate(() => {
    const wanted = [
      ".report-range-btn:focus-visible",
      ".report-export-image:focus-visible",
      ".report-ask-toggle:focus-visible",
      ".report-insight-refresh:focus-visible",
      ".report-gen-btn:focus-visible",
      ".report-history-toggle:focus-visible",
      ".report-item-toggle:focus-visible",
      ".report-icon-btn:focus-visible",
      ".report-advice-ops button:focus-visible",
      ".energy-tab:focus-visible",
      ".energy-memory-link:focus-visible",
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
  check("焦点态规则 11 类全在样式表生效", ruleHits.missing.length === 0, ruleHits.missing.length ? `缺:${ruleHits.missing.join(",")}` : `${ruleHits.found.length}/11`);
  const memLinkRadius = await page.evaluate(() => {
    const el = document.querySelector(".energy-memory-link");
    return el ? getComputedStyle(el).borderRadius : "missing";
  });
  check("文字链基础圆角在位（描边自然柔化，无需补角）", memLinkRadius === "5px", memLinkRadius);

  // —— 面 3：悬停微过渡 + 分段钮 hover ——
  const trans = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing";
      const cs = getComputedStyle(el);
      return cs.transitionDuration !== "0s" ? "t" : "none";
    };
    return {
      rangeBtn: pick(".report-range-btn"),
      genBtn: pick(".report-gen-btn"),
      iconBtn: pick(".report-icon-btn"),
      itemToggle: pick(".report-item-toggle"),
      historyToggle: pick(".report-history-toggle"),
      adviceOps: pick(".report-advice-ops button"),
      memLink: pick(".energy-memory-link"),
    };
  });
  const noTrans = Object.entries(trans).filter(([, v]) => v !== "t").map(([k]) => k);
  check("七类钮悬停微过渡在位", noTrans.length === 0, noTrans.length ? `缺:${noTrans.join(",")}` : "7/7");

  const rangeHover = await page.evaluate(() => {
    const hit = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
      .some((r) => r.selectorText && r.selectorText.split(",").map((x) => x.trim()).includes(".report-range-btn:hover:not(.active)"));
    return hit;
  });
  check("范围分段钮 hover 微底（:not(.active) 保护选中态）", rangeHover);

  // —— 面 4：reduced-motion（域内先例对齐：无限循环动画关）——
  await page.emulateMedia({ reducedMotion: "reduce" });
  const rm = await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "report-loading";
    document.querySelector(".report-body-inner").appendChild(el);
    const load = getComputedStyle(el).animationName;
    el.remove();
    const spin = document.createElement("span");
    spin.className = "spinning";
    const host = document.querySelector(".report-insight-refresh");
    host.appendChild(spin);
    const spinName = getComputedStyle(spin).animationName;
    spin.remove();
    return { load, spin: spinName };
  });
  check("加载呼吸 reduced-motion 关动画", rm.load === "none", rm.load);
  check("洞察刷新旋转 reduced-motion 关动画", rm.spin === "none", rm.spin);
  await page.emulateMedia({ reducedMotion: null });
  const rmNormal = await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "report-loading";
    document.querySelector(".report-body-inner").appendChild(el);
    const load = getComputedStyle(el).animationName;
    el.remove();
    return load;
  });
  check("加载呼吸常态动画在位（防恒 none 假绿）", rmNormal === "reportBreathe", rmNormal);

  // —— 面 5：行为零回归守卫 ——
  // 范围切换重拉（active 转移 + KPI 仍在）
  await page.locator(".report-range-btn").filter({ hasText: "近7天" }).click();
  await page.waitForTimeout(900);
  const rangeActive = await page.evaluate(() => ({
    active: document.querySelector(".report-range-btn.active")?.textContent.trim(),
    kpis: document.querySelectorAll(".report-kpi").length,
  }));
  check("范围切换近 7 天（active 转移 + KPI 六格在）", rangeActive.active === "近7天" && rangeActive.kpis === 6, JSON.stringify(rangeActive));
  await page.locator(".report-range-btn").filter({ hasText: "近30天" }).click();
  await page.waitForTimeout(900);

  // 打卡清单四态结构（chip + 状态胶囊 + 三钮）
  const advice = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".report-latest .report-advice-item")];
    return {
      count: rows.length,
      chips: document.querySelectorAll(".report-latest .report-advice-text code.high, .report-latest .report-advice-text code.mid, .report-latest .report-advice-text code.low").length,
      tags: [...document.querySelectorAll(".report-latest .report-advice-tag")].map((t) => t.className.replace("report-advice-tag ", "")),
      opsPerRow: rows.every((r) => r.querySelectorAll(".report-advice-ops button").length === 3),
      doneStrike: getComputedStyle(rows[0].querySelector(".report-advice-text")).textDecorationLine.includes("line-through"),
    };
  });
  check("打卡清单四态结构（4 行 + 4 chip + 3 胶囊 + 每行三钮 + 完成划线）",
    advice.count === 4 && advice.chips === 4 && advice.opsPerRow && advice.doneStrike &&
    advice.tags.sort().join(",") === "completed,dropped,inboxed", JSON.stringify(advice));

  // 历史留档折叠回缩（再点收起）
  await page.locator(".report-history-toggle").click();
  await page.waitForTimeout(300);
  check("历史留档可收起", (await page.locator(".report-history").count()) === 0);

  // energy 星期 Tab 切换（active 转移；切回全部柱状图在——单日可能无样本空态属正常）
  await page.evaluate(() => { document.querySelector(".report-body").scrollTop = 0; });
  await page.locator(".energy-tab").filter({ hasText: "一" }).click();
  await page.waitForTimeout(400);
  const energyMon = await page.evaluate(() => ({
    active: document.querySelector(".energy-tab.active")?.textContent.trim(),
    chart: !!document.querySelector(".energy-chart"),
  }));
  check("星期 Tab 切换联动（周一激活 + 图区在）", energyMon.active === "一" && energyMon.chart, JSON.stringify(energyMon));
  await page.locator(".energy-tab").filter({ hasText: "全部" }).click();
  await page.waitForTimeout(400);
  const energyAll = await page.evaluate(() => document.querySelectorAll(".energy-chart .energy-bar").length);
  check("切回全部柱状图渲染", energyAll > 0, `${energyAll} 柱`);

  // 图表 tooltip frost 保持（票 08 共享件不被本批波及）
  const frost = await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "multi-line-tooltip";
    document.querySelector(".report-body-inner").appendChild(el);
    const bf = getComputedStyle(el).backdropFilter;
    el.remove();
    return bf;
  });
  check("图表 tooltip frost 保持（blur 20px）", frost.includes("blur(20px)"), frost);

  // 捕获态动画全关（PNG 导出路径样式守卫）
  const capture = await page.evaluate(() => {
    document.querySelector(".report-page").classList.add("report-capturing");
    const el = document.querySelector(".report-kpi-value");
    const anim = getComputedStyle(el).animationName;
    document.querySelector(".report-page").classList.remove("report-capturing");
    return anim;
  });
  check("捕获态 KPI countUp 关动画（PNG 导出路径）", capture === "none", capture);

  // 常态 countUp 在位
  const countUp = await page.evaluate(() => getComputedStyle(document.querySelector(".report-kpi-value")).animationName);
  check("常态 KPI countUp 动画在位", countUp === "countUp", countUp);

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
