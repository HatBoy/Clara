/**
 * 票 14 日历视图微调 · 自动冒烟（tdd 红→绿；一次性脚本，验收辅助）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + CLARA_DATA_DIR 临时库 + HTTP 种子
 * 多形态任务 + vite 1420，同 perf/smoke 口径）→ Playwright 断言：
 *   红→绿目标断言（本批缺口，改 CSS 前应红）：
 *   1. Tab 焦点描边 computed 实证（键盘模态下 :focus-visible；描边色经
 *      var(--accent-border) 探针对照）：翻页钮/今天钮/分段器段/助手展开钮/
 *      周列头/议程日头与行/浮层顶栏钮/重复条/频率档/星期圆钮/浮层删除钮
 *   2. 焦点态规则扫描（票 09 规格：outline 2px + accent-border + offset）
 *      19 类选择器全在样式表生效（含未渲染类：三问气泡族/应用范围气泡族/
 *      筛选 chip ✕/虚拟块关闭钮/纪要勾选钮）
 *   3. 悬停过渡 computed 0.15s（头部钮族/分段器/周列头/议程族/浮层族——
 *      真实渲染 + 注入探针覆盖未渲染类）
 *   4. 卡片 hover 中性边框加深（--border → --scrim-soft 探针对照；
 *      accent 留给 detailing 选中态不抢占）
 *   5. 分段器防跳动（全段 border 1px 占位，active 切换零位移）
 *   6. 令牌收编四项：agenda「班」角标橙（四视图口径统一）/冲突徽标
 *      var(--danger)/虚拟块 var(--text-muted)/改期提示 var(--text-primary)
 *   行为零回归守卫：
 *   a. 四视图切换关键元素；b. 翻页 < > 今天 标题变化与复位；c. 点卡开
 *   详情浮层结构 + Esc 关闭；d. 浮层标记完成 → 绿勾 + 取消回来；e. 周列头
 *   点击跳日视图；f. 月格点击跳日视图；g. 议程行点击开浮层；h. 卡片拖拽
 *   静态属性（cursor grab / touch-action none）；i. 零页面错误
 * 运行：node .scratch/ui-convergence/smoke-14-calendar.mjs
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

/** 键盘模态下聚焦目标元素并取 computed 描边（含 accent-border 探针对照） */
async function focusOutline(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return `${s}|MISSING`;
    el.focus();
    const cs = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.outlineColor = "var(--accent-border)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).outlineColor;
    probe.remove();
    return `${(el.getAttribute("class") || el.tagName).split(" ")[0]}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineOffset}|${cs.outlineColor}|${accent}`;
  }, sel);
}
const okOutline = (v) => {
  const p = v.split("|");
  return p.length === 6 && p[1] === "solid" && p[2] === "2px" && p[3] === "2px" && p[4] === p[5];
};

/** 注入探针：取类自身的 computed 声明值（无祖先依赖的选择器挂 body） */
async function injectStyle(page, tag, cls, prop) {
  return page.evaluate(({ tag: t, cls: c, prop: p }) => {
    const el = document.createElement(t);
    el.className = c;
    document.body.appendChild(el);
    const v = getComputedStyle(el)[p];
    el.remove();
    return v;
  }, { tag, cls, prop });
}
/** 探针对照：令牌变量解析后的 computed 值（prop 与 decl 声明属性对应） */
async function tokenValue(page, decl, prop) {
  return page.evaluate(({ d, p }) => {
    const probe = document.createElement("div");
    probe.setAttribute("style", `${d}`);
    document.body.appendChild(probe);
    const v = getComputedStyle(probe)[p];
    probe.remove();
    return v;
  }, { d: decl, p: prop });
}

try {
  // —— 起环境 ——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke14-"));
  const logFd = fs.openSync(path.join(dataDir, "backend.log"), "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });

  // —— 种子（多形态：三优先级今天卡 / 明天卡 / daily 系列（今日必有实例）/ 全天跨天条）——
  const mk = async (body) => {
    const r = await fetch(`${BACKEND}/api/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`seed ${body.title}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const day = (offset, hm) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const [h, m] = hm.split(":").map(Number);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}:00`;
  };
  const dayKey = (offset) => day(offset, "00:00").slice(0, 10);
  await mk({ title: "版本发布检查", duration_mins: 90, priority: 1, start_time: day(0, "09:00"), end_time: day(0, "10:30"), notes: "回归冒烟清单过一遍" });
  await mk({ title: "设计评审会", duration_mins: 60, priority: 2, start_time: day(0, "11:00"), end_time: day(0, "12:00") });
  await mk({ title: "写周报", duration_mins: 60, priority: 3, start_time: day(0, "14:00"), end_time: day(0, "15:00") });
  await mk({ title: "需求对齐会", duration_mins: 60, priority: 2, start_time: day(1, "10:00"), end_time: day(1, "11:00") });
  await mk({ title: "晨间同步", duration_mins: 30, priority: 2, recurrence_rule: "FREQ=DAILY", start_time: day(-14, "16:00"), end_time: day(-14, "16:30") });
  const allDay = await mk({ title: "客户驻场支持", priority: 2, all_day: true, start_time: `${dayKey(0)}T00:00:00`, end_time: `${dayKey(1)}T00:00:00` });
  if (!allDay?.id) throw new Error("全天种子失败");

  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });

  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".schedule", { timeout: 30_000 });
  await page.waitForTimeout(1500);

  const dateTitle = () => page.locator(".schedule-date").textContent();
  const zhDate = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  // 分段器四钮文本互为子串（日/日程），正则整串精确匹配防 strict 冲突
  const seg = (txt) => page.locator(".schedule-segment").filter({ hasText: new RegExp(`^${txt}$`) });

  // —— B1 四视图切换关键元素 ——
  const todayStr = zhDate(new Date());
  check("日视图默认 + 日期标题今天", (await dateTitle()).includes(todayStr), await dateTitle());
  const cards = await page.locator(".timeline-event.card").count();
  check("今天 4 卡（3 普通 + daily 实例）+ 全天条", cards === 5, `${cards} 卡`);
  check("全天条在场", (await page.locator(".timeline-event.card.allday").count()) === 1);

  await seg("周").click();
  await page.waitForTimeout(400);
  check("周视图列头 7 列", (await page.locator(".week-head-col").count()) === 7);

  await seg("月").click();
  await page.waitForTimeout(400);
  check("月视图 42 格", (await page.locator(".month-cell").count()) === 42);

  await seg("日程").click();
  await page.waitForTimeout(400);
  check("议程今天卡横跨整行", (await page.locator(".agenda-day.today").count()) === 1);
  check("议程行可点（今天 ≥4 行）", (await page.locator(".agenda-day.today .agenda-row").count()) >= 4);

  // —— B2 议程行点击开浮层（2026-11-12 改版行为）——
  await page.locator(".agenda-day.today .agenda-row").first().click();
  await page.waitForSelector(".schedule-detail", { timeout: 10_000 });
  check("议程行点击 → 详情浮层", (await page.locator(".schedule-detail").count()) === 1);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("Esc 关闭浮层", (await page.locator(".schedule-detail").count()) === 0);

  // —— T1a 议程域焦点描边（键盘模态）——
  await page.keyboard.press("Tab");
  await page.mouse.move(1200, 700);
  for (const [name, sel] of [
    ["议程日头", ".agenda-day-head"],
    ["议程行", ".agenda-day.today .agenda-row"],
  ]) {
    const v = await focusOutline(page, sel);
    check(`Tab 焦点描边 · ${name}`, okOutline(v), v);
  }

  // —— B3 周列头点击跳日视图 ——
  await seg("周").click();
  await page.waitForTimeout(400);
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  await page.locator(".week-head-col").first().click();
  await page.waitForTimeout(500);
  check("周列头点击 → 日视图跳周一", (await page.locator(".schedule-segment.active").textContent()) === "日" && (await dateTitle()).includes(zhDate(monday)), await dateTitle());

  // —— T1b 周视图域焦点 + B2b 翻页 ——
  await seg("周").click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Tab");
  const weekColOutline = await focusOutline(page, ".week-head-col");
  check("Tab 焦点描边 · 周列头", okOutline(weekColOutline), weekColOutline);

  const titleBefore = await dateTitle();
  await page.locator(".schedule-pager-btn").first().click(); // <
  await page.waitForTimeout(300);
  const titleAfter = await dateTitle();
  check("翻页 < 标题变化", titleBefore !== titleAfter, `${titleBefore} → ${titleAfter}`);
  await page.locator(".schedule-today").click();
  await page.waitForTimeout(300);
  check("「今天」复位", (await dateTitle()) === titleBefore, await dateTitle());

  // —— T1c 头部控件焦点（日视图）——
  await seg("日").click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Tab");
  for (const [name, sel] of [
    ["翻页钮", ".schedule-pager-btn"],
    ["今天钮", ".schedule-today"],
    ["分段器段", ".schedule-segment:not(.active)"],
  ]) {
    const v = await focusOutline(page, sel);
    check(`Tab 焦点描边 · ${name}`, okOutline(v), v);
  }

  // —— T3a 悬停过渡 computed（真实渲染族）——
  const allDurations = (v) => typeof v === "string" && v.split(",").every((d) => d.trim() === "0.15s");
  const dur = await page.evaluate(() => {
    const one = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).transitionDuration : "MISSING"; };
    return {
      pager: one(".schedule-pager-btn"), today: one(".schedule-today"),
      segment: one(".schedule-segment:not(.active)"),
      card: one(".timeline-event.card"),
    };
  });
  check("悬停过渡 0.15s ×4（头部钮族/分段器/卡片边框）", ["pager", "today", "segment", "card"].every((k) => allDurations(dur[k])), JSON.stringify(dur));

  // —— T5a 分段器防跳动（全段 border 1px 占位）——
  const segBorders = await page.evaluate(() => [...document.querySelectorAll(".schedule-segment")].map((s) => getComputedStyle(s).borderWidth));
  check("分段器四段 border 全 1px（active 切换零位移）", segBorders.length === 4 && segBorders.every((b) => b === "1px"), segBorders.join(","));

  // —— T5b 分段器非 active 段 hover 微底 ——
  const segEl = page.locator(".schedule-segment:not(.active)").first();
  await segEl.hover();
  await page.waitForTimeout(250); // 等 0.15s 补间完成再读 computed
  const segHoverBg = await page.evaluate(() => getComputedStyle(document.querySelector(".schedule-segment:not(.active)")).backgroundColor);
  const gridLine = await tokenValue(page, "background-color: var(--grid-line)", "backgroundColor");
  check("分段器非 active 段 hover 微底（--grid-line）", segHoverBg === gridLine, `${segHoverBg} vs ${gridLine}`);
  await page.mouse.move(1200, 700);

  // —— T4 卡片 hover 中性边框加深 ——
  const cardSel = page.locator(".timeline-event.card:not(.allday)").first();
  const borderBefore = await cardSel.evaluate((el) => getComputedStyle(el).borderColor);
  await cardSel.hover();
  await page.waitForTimeout(250); // 等 0.15s 补间完成再读 computed
  const borderHover = await cardSel.evaluate((el) => getComputedStyle(el).borderColor);
  const scrimSoft = await tokenValue(page, "border-color: var(--scrim-soft)", "borderColor");
  const plainBorder = await tokenValue(page, "border-color: var(--border)", "borderColor");
  check("卡片常态边框 --border", borderBefore === plainBorder, `${borderBefore} vs ${plainBorder}`);
  check("卡片 hover 边框中性加深 --scrim-soft", borderHover === scrimSoft, `${borderHover} vs ${scrimSoft}`);
  await page.mouse.move(1200, 700);

  // —— B4 拖拽静态属性（cursor grab / touch-action none）——
  const dragProps = await page.evaluate(() => {
    const el = document.querySelector(".timeline-event.card:not(.allday)");
    const cs = getComputedStyle(el);
    return { cursor: cs.cursor, touch: cs.touchAction, pos: cs.position };
  });
  check("卡片可拖静态属性（grab / touch-action none / absolute）", dragProps.cursor === "grab" && dragProps.touch === "none" && dragProps.pos === "absolute", JSON.stringify(dragProps));

  // —— B5 点卡开浮层 + 结构 + 浮层域焦点/过渡 ——
  await page.locator(".timeline-event.card").filter({ hasText: "写周报" }).click();
  await page.waitForSelector(".schedule-detail", { timeout: 10_000 });
  const detailStruct = await page.evaluate(() => ({
    title: document.querySelector(".schedule-detail-title")?.textContent,
    meta: !!document.querySelector(".schedule-detail-meta"),
    note: !!document.querySelector(".schedule-detail-note"),
    repeatBar: !!document.querySelector(".schedule-detail-repeat-bar"),
    doneBtn: !!document.querySelector(".schedule-detail-done"),
    closeBtn: !!document.querySelector(".schedule-detail-close"),
    delBtn: !!document.querySelector(".schedule-detail-delete"),
  }));
  check("浮层结构（标题/时间行/备注/重复条/完成/关闭/删除）", detailStruct.title === "写周报" && detailStruct.meta && detailStruct.note && detailStruct.repeatBar && detailStruct.doneBtn && detailStruct.closeBtn && detailStruct.delBtn, JSON.stringify(detailStruct));

  await page.keyboard.press("Tab");
  for (const [name, sel] of [
    ["浮层顶栏完成钮", ".schedule-detail-topbar .schedule-detail-done"],
    ["浮层顶栏关闭钮", ".schedule-detail-topbar .schedule-detail-close"],
    ["浮层重复条", ".schedule-detail-repeat-bar"],
    ["浮层删除钮", ".schedule-detail-delete"],
  ]) {
    const v = await focusOutline(page, sel);
    check(`Tab 焦点描边 · ${name}`, okOutline(v), v);
  }

  const detailDur = await page.evaluate(() => {
    const one = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).transitionDuration : "MISSING"; };
    return {
      topbar: one(".schedule-detail-topbar button"), repeatBar: one(".schedule-detail-repeat-bar"),
      del: one(".schedule-detail-delete"),
    };
  });
  check("浮层悬停过渡 0.15s ×3（顶栏钮/重复条/删除钮）", ["topbar", "repeatBar", "del"].every((k) => allDurations(detailDur[k])), JSON.stringify(detailDur));

  // —— T1d 重复面板展开（写周报无 recurrence——用 daily 系列卡断言；先关浮层）——
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.locator(".timeline-event.card").filter({ hasText: "晨间同步" }).click();
  await page.waitForSelector(".schedule-detail", { timeout: 10_000 });
  await page.locator(".schedule-detail-repeat-bar").click();
  await page.waitForTimeout(300);
  check("重复面板展开（频率档 4 档——daily 卡无星期圆钮组，weekly 档才渲染）", (await page.locator(".schedule-detail-repeat-option").count()) >= 4);
  await page.keyboard.press("Tab");
  const optionOutline = await focusOutline(page, ".schedule-detail-repeat-option");
  check("Tab 焦点描边 · 重复频率档", okOutline(optionOutline), optionOutline);
  // 星期圆钮仅 weekly 档渲染（daily 卡面板无此组）——注入探针取键盘模态描边与过渡
  const weekdayProbe = await page.evaluate(() => {
    const el = document.createElement("button");
    el.className = "schedule-detail-repeat-weekday";
    document.body.appendChild(el);
    el.focus();
    const cs = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.outlineColor = "var(--accent-border)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).outlineColor;
    probe.remove();
    const v = { outline: `injected|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineOffset}|${cs.outlineColor}|${accent}`, dur: cs.transitionDuration };
    el.remove();
    return v;
  });
  check("Tab 焦点描边 · 重复星期圆钮（注入）", okOutline(weekdayProbe.outline), weekdayProbe.outline);
  const repeatDur = { option: await page.evaluate(() => getComputedStyle(document.querySelector(".schedule-detail-repeat-option")).transitionDuration), weekday: weekdayProbe.dur };
  check("重复面板过渡 0.15s ×2", allDurations(repeatDur.option) && allDurations(repeatDur.weekday), JSON.stringify(repeatDur));

  // —— T3b 未渲染类注入探针（气泡族/chip ✕/虚拟块/纪要勾选）——
  const injectDur = await page.evaluate(() => {
    const inject = (tag, cls, parent) => {
      const el = document.createElement(tag);
      el.className = cls;
      (parent ? document.querySelector(parent) : document.body).appendChild(el);
      const d = getComputedStyle(el).transitionDuration;
      el.remove();
      return d;
    };
    return {
      chipX: inject("button", "schedule-filter-chip-x"),
      expand: inject("button", "schedule-expand-btn"),
      applyAction: inject("button", "schedule-detail-apply-action"),
      applyCancel: inject("button", "schedule-detail-apply-cancel"),
      scopeBtn: inject("button", "series-scope-btn"),
      scopeCancel: inject("button", "series-scope-cancel"),
      vblockClose: inject("button", "virtual-block-close"),
      minutesDone: inject("button", "schedule-detail-minutes-done"),
    };
  });
  check("注入过渡 0.15s ×8（chip ✕/助手展开钮/两气泡族/虚拟块/纪要勾选）", Object.values(injectDur).every(allDurations), JSON.stringify(injectDur));

  // —— T2 焦点态规则扫描（票 09 规格三要素 ×19 类）——
  const ruleHits = await page.evaluate(() => {
    const wanted = [
      ".schedule-pager-btn:focus-visible", ".schedule-today:focus-visible", ".schedule-segment:focus-visible",
      ".schedule-filter-chip-x:focus-visible", ".schedule-expand-btn:focus-visible",
      ".week-head-col:focus-visible", ".agenda-day-head:focus-visible", ".agenda-row:focus-visible",
      ".schedule-detail-topbar button:focus-visible", ".schedule-detail-repeat-bar:focus-visible",
      ".schedule-detail-repeat-option:focus-visible", ".schedule-detail-repeat-weekday:focus-visible",
      ".schedule-detail-minutes-done:focus-visible", ".schedule-detail-delete:focus-visible",
      ".schedule-detail-apply-action:focus-visible", ".schedule-detail-apply-cancel:focus-visible",
      ".series-scope-btn:focus-visible", ".series-scope-cancel:focus-visible", ".virtual-block-close:focus-visible",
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
  check("焦点态规则 19 类全在样式表生效", ruleHits.missing.length === 0, ruleHits.missing.length ? `缺:${ruleHits.missing.join(",")}` : `${ruleHits.found.length}/19`);

  // —— T6 令牌收编四项（注入探针 + 令牌对照）——
  const agendaWork = await injectStyle(page, "span", "agenda-day-mark work", "color");
  const orange = await tokenValue(page, "color: var(--orange)", "color");
  check("议程「班」角标统一橙（四视图口径）", agendaWork === orange, `${agendaWork} vs ${orange}`);
  const badgeBg = await injectStyle(page, "span", "schedule-conflict-badge", "backgroundColor");
  const danger = await tokenValue(page, "color: var(--danger)", "color");
  check("冲突徽标底色 var(--danger)", badgeBg === danger, `${badgeBg} vs ${danger}`);
  const vbColor = await injectStyle(page, "div", "timeline-event virtual-block", "color");
  const textMuted = await tokenValue(page, "color: var(--text-muted)", "color");
  check("虚拟块文字 var(--text-muted)（暗色随主题）", vbColor === textMuted, `${vbColor} vs ${textMuted}`);
  // 改期提示：computed 无法区分显式 token 与同值继承——规则扫描断言声明面
  const noteRule = await page.evaluate(() => {
    let hit = null;
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText && r.selectorText.trim() === ".focus-preview-note") {
          if (r.cssText.includes("var(--text-primary)")) hit = "text-primary";
          if (r.cssText.includes("var(--text)") || r.cssText.includes("var(--text,")) hit = "legacy-text";
          if (r.cssText.includes("var(--surface,")) hit = (hit === "text-primary" ? "text-primary+legacy-surface" : "legacy-surface");
        }
        if (r.cssRules) scan(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
    }
    return hit;
  });
  check("改期提示令牌收编（--text-primary 显式 + 无 --text/--surface 回退）", noteRule === "text-primary", noteRule);

  // —— B6 浮层标记完成 → 绿勾 + 取消回来 ——
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.locator(".timeline-event.card").filter({ hasText: "写周报" }).click();
  await page.waitForSelector(".schedule-detail", { timeout: 10_000 });
  await page.locator(".schedule-detail-done").click();
  await page.waitForTimeout(500);
  const doneState = await page.evaluate(() => {
    const card = [...document.querySelectorAll(".timeline-event.card")].find((c) => c.textContent.includes("写周报"));
    return { cls: card?.className, mark: !!card?.querySelector(".timeline-event-done-mark") };
  });
  check("标记完成 → 卡片 .done + 右上角绿勾", doneState.cls?.includes("done") && doneState.mark, JSON.stringify(doneState));
  await page.locator(".schedule-detail-done").click();
  await page.waitForTimeout(500);
  const undoneState = await page.evaluate(() => {
    const card = [...document.querySelectorAll(".timeline-event.card")].find((c) => c.textContent.includes("写周报"));
    return { cls: card?.className, mark: !!card?.querySelector(".timeline-event-done-mark") };
  });
  check("取消完成 → 绿勾消失", !undoneState.cls?.includes("done") && !undoneState.mark, JSON.stringify(undoneState));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // —— B7 月格点击跳日视图（点非 today 格日期数字；daily 系列占满 42 格无空格）——
  await seg("月").click();
  await page.waitForTimeout(400);
  const dateEls = page.locator('.month-cell:not(.today) .month-date');
  const cnt = await dateEls.count();
  if (cnt === 0) {
    check('月格日期数字点击跳日视图（非 today 格存在）', false, '无非 today 格');
  } else {
    await dateEls.nth(Math.floor(cnt / 2)).click();
    await page.waitForTimeout(500);
    check('月格点击 → 日视图', (await page.locator('.schedule-segment.active').textContent()) === '日');
  }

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
