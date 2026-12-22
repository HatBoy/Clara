/**
 * 票 13 收件箱右栏美化 · 自动冒烟（tdd 红→绿；一次性脚本，验收辅助）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + CLARA_DATA_DIR 临时库 + HTTP 种子
 * 多形态任务 + vite 1420，同 perf/smoke 口径）→ Playwright 断言：
 *   红→绿目标断言（本批缺口，改 CSS 前应红）：
 *   1. Tab 焦点描边 computed 实证（键盘模态下 :focus-visible；描边色经
 *      var(--accent-border) 探针对照）：折叠钮/卡内图标钮/勾选钮/耗时档/优先级
 *      圆点/月历导航钮/子任务勾选/气泡取消钮
 *   2. 焦点态规则扫描（票 09 规格：outline 2px + accent-border + offset）
 *      21 类选择器全在样式表生效
 *   3. 悬停过渡 computed 0.15s（头部两钮/图标钮/月历族/时间列族/气泡钮/
 *      撤销链/重复面板族/子任务族——含注入探针覆盖未渲染类）
 *   4. .inbox-spin reduced-motion 双态对照（常态转 / reduce 停）
 *   5. .inbox-todo-when-time-col Firefox 滚动条兜底对（注入探针无继承污染
 *      + :hover 规则扫描）
 *   6. meta 行间距对称（gap 6/6/6——项目标识 margin-left 4px 收编后）
 *   行为零回归守卫：
 *   a. 默认 3 卡 + 「所有待办」开 4 卡；b. 排序钮切换列表序变化；
 *   c. 展开编辑区结构；d. 外点收起；e. 重复↔日期面板互斥；f. 月历今天描边/
 *      过去日禁用/选日写草稿；g. 勾选完成消失+撤销回来；h. draggable 拖拽属性
 *   （未排期 true/系列已排期 false/单次已排期 true）；i. 双击标题内联编辑；
 *   j. 气泡取消不误删；k. 子任务勾选计数与回车添加；l. 零页面错误
 * 运行：node .scratch/ui-convergence/smoke-13-inbox.mjs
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

try {
  // —— 起环境 ——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke13-"));
  const logFd = fs.openSync(path.join(dataDir, "backend.log"), "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });

  // —— 种子（SubtaskIn 字段名 title/done，与 TaskUpdate.subtasks 契约一致）——
  const mk = async (body) => {
    const r = await fetch(`${BACKEND}/api/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`seed ${body.title}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const p1 = await (await fetch(`${BACKEND}/api/projects`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "网站重构", color: "#6366f1" }) })).json();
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
  const sub = (id, rows) => fetch(`${BACKEND}/api/tasks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subtasks: rows }) });
  await sub(t1.id, [{ title: "拉数据", done: true }, { title: "写初稿", done: false }]);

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
  await page.locator(".sidebar-nav-item").filter({ hasText: "收件箱" }).click();
  await page.waitForSelector(".inbox-list .inbox-todo", { timeout: 15_000 });
  await page.waitForTimeout(600);

  const titles = () => page.evaluate(() => [...document.querySelectorAll(".inbox-todo-title")].map((e) => e.textContent));

  // —— B1 列表口径：默认 3 卡（未归属项目），开关开 4 卡 ——
  let list = await titles();
  check("默认列表 3 卡（收件箱口径）", list.length === 3, list.join("/"));
  await page.locator(".inbox-toggle").click();
  await page.waitForTimeout(400);
  list = await titles();
  check("「所有待办」开 → 4 卡（含归属项目）", list.length === 4, list.join("/"));

  // —— T6 meta 行间距对称（评审登录页设计稿：Clock+45分钟+项目标识——4 卡口径下可见）——
  const gaps = await page.evaluate(() => {
    const meta = [...document.querySelectorAll(".inbox-todo")].find((c) => c.textContent.includes("评审登录页设计稿"))?.querySelector(".inbox-todo-meta");
    if (!meta) return null;
    const kids = [...meta.children];
    return { kids: kids.map((k) => (k.getAttribute("class") || k.tagName).split(" ")[0]), gaps: kids.map((k, i) => (i === 0 ? null : Math.round(k.getBoundingClientRect().left - kids[i - 1].getBoundingClientRect().right))) };
  });
  check("meta 行三段全渲染（钟点/项目标识）", gaps && gaps.kids.length === 3, JSON.stringify(gaps?.kids));
  check("meta 行间距对称 6/6（项目标识 margin 收编）", gaps && gaps.gaps.slice(1).every((g) => g === 6), JSON.stringify(gaps?.gaps));
  await page.locator(".inbox-toggle").click(); // 复位开关（回默认收件箱口径 3 卡）
  await page.waitForTimeout(400);

  // —— B2 排序钮：默认优先级序（3 卡），关闭后原序 ——
  list = await titles();
  check("优先级排序默认开（高→低）", list[0] === "写周报" && list[2] === "买打印机墨盒", list.join("/"));
  await page.locator(".inbox-sort").click();
  await page.waitForTimeout(300);
  list = await titles();
  check("排序关 → 原序（创建序）", list[1] === "买打印机墨盒" && list[2] === "整理会议纪要", list.join("/"));
  await page.locator(".inbox-sort").click(); // 复位优先级排序
  await page.waitForTimeout(300);

  // —— T1a 收起态焦点描边（键盘模态：真实 Tab 一次后脚本聚焦，鼠标零交互在前）——
  await page.keyboard.press("Tab");
  await page.mouse.move(800, 450); // 鼠标移到中栏防 hover 污染后续断言
  for (const [name, sel] of [
    ["折叠钮", ".inbox-collapse"],
    ["卡内图标钮", ".inbox-todo-actions .inbox-todo-icon"],
    ["勾选完成钮", ".inbox-todo .inbox-todo-check"],
  ]) {
    const v = await focusOutline(page, sel);
    check(`Tab 焦点描边 · ${name}`, okOutline(v), v);
  }

  // —— B9 双击标题内联编辑（先于展开——编辑态与展开互斥面）——
  const card0 = page.locator(".inbox-todo").filter({ hasText: "买打印机墨盒" });
  await card0.locator(".inbox-todo-title").dblclick();
  const editing = await page.locator(".inbox-todo-title-input").count();
  check("双击标题 → 内联编辑 input", editing === 1, `${editing} 个`);
  await page.locator(".inbox-todo-title-input").fill("买打印纸");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check("Enter 保存标题", (await page.locator(".inbox-todo").filter({ hasText: "买打印纸" }).count()) === 1);

  // —— B3 展开编辑区结构 ——
  const card = page.locator(".inbox-todo").filter({ hasText: "写周报" });
  await card.hover();
  await card.locator('button[aria-label="编辑"]').click();
  await page.waitForTimeout(400);
  const struct = await page.evaluate(() => ({
    note: !!document.querySelector(".inbox-todo.expanded .inbox-todo-note"),
    durations: document.querySelectorAll(".inbox-todo.expanded .inbox-todo-duration").length,
    prios: document.querySelectorAll(".inbox-todo.expanded .inbox-todo-prio-item").length,
    repeat: !!document.querySelector(".inbox-todo.expanded .inbox-todo-repeat-bar"),
    when: !!document.querySelector(".inbox-todo.expanded .inbox-todo-when"),
    actions: document.querySelectorAll(".inbox-todo-edit-actions .inbox-todo-icon, .inbox-todo-edit-actions .confirm-wrap button").length,
  }));
  check("编辑区结构（备注/三档/三点/重复条/日期药丸）", struct.note && struct.durations === 3 && struct.prios === 3 && struct.repeat && struct.when, JSON.stringify(struct));
  check("展开卡操作行四钮（排期/智能/删除/展开）", struct.actions === 4, `${struct.actions} 钮`);

  // —— B11 子任务：勾选计数 + 回车添加 ——
  const subCount = await page.locator(".inbox-todo.expanded .subtask-row").count();
  check("子任务两行渲染", subCount === 2, `${subCount} 行`);
  const badgeBefore = await page.evaluate(() => document.querySelector(".inbox-todo-checklist-badge")?.textContent);
  check("meta 子任务徽标 1/2", badgeBefore === "子任务 1/2", badgeBefore);
  await page.locator(".inbox-todo.expanded .subtask-row").nth(1).locator(".subtask-check").click();
  await page.waitForTimeout(400);
  const badgeAfter = await page.evaluate(() => document.querySelector(".inbox-todo-checklist-badge")?.textContent);
  check("勾选子任务 → 徽标 2/2", badgeAfter === "子任务 2/2", badgeAfter);
  await page.locator(".subtask-add").fill("校对数字");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check("回车添加子任务", (await page.locator(".inbox-todo.expanded .subtask-row").count()) === 3);

  // —— T1b 编辑区/面板控件焦点（重新建立键盘模态）——
  await page.keyboard.press("Tab");
  for (const [name, sel] of [
    ["耗时档", ".inbox-todo.expanded .inbox-todo-duration"],
    ["优先级圆点", ".inbox-todo.expanded .inbox-todo-prio-item"],
    ["子任务勾选", ".inbox-todo.expanded .subtask-check"],
  ]) {
    const v = await focusOutline(page, sel);
    check(`Tab 焦点描边 · ${name}`, okOutline(v), v);
  }

  // —— B5 面板互斥：开重复 → 点日期药丸 → 重复关 ——
  await page.locator(".inbox-todo-repeat-bar").click();
  await page.waitForTimeout(300);
  check("重复面板展开", (await page.locator(".inbox-todo-repeat-panel").count()) === 1);
  await page.locator(".inbox-todo-when").first().click();
  await page.waitForTimeout(300);
  check("点日期药丸 → 重复面板互斥关闭", (await page.locator(".inbox-todo-repeat-panel").count()) === 0 && (await page.locator(".inbox-todo-when-panel").count()) === 1);

  // —— B6 月历：今天描边 / 过去日禁用 / 选日写草稿（药丸文本变）——
  const cal = await page.evaluate(() => {
    const today = document.querySelector(".inbox-todo-when-day.today");
    const past = document.querySelector(".inbox-todo-when-day:disabled");
    const probe = document.createElement("div");
    probe.style.boxShadow = "inset 0 0 0 1px var(--accent)";
    document.body.appendChild(probe);
    const accentRing = getComputedStyle(probe).boxShadow;
    probe.remove();
    return { todayShadow: today ? getComputedStyle(today).boxShadow : null, hasPast: !!past, accentRing };
  });
  check("月历今天 accent 描边", cal.todayShadow && cal.todayShadow === cal.accentRing, `${cal.todayShadow} vs ${cal.accentRing}`);
  check("月历过去日禁用", cal.hasPast);
  const pillBefore = await page.locator(".inbox-todo-when-text").first().textContent();
  await page.locator(".inbox-todo-when-day:not(:disabled):not(.today)").first().click();
  await page.waitForTimeout(300);
  const pillAfter = await page.locator(".inbox-todo-when-text").first().textContent();
  check("选日实时写草稿（药丸文本更新）", pillBefore === "选择时间" && /\d+月\d+日/.test(pillAfter), `${pillBefore} → ${pillAfter}`);

  // —— T1c 面板控件焦点（Tab 重建模态）——
  await page.keyboard.press("Tab");
  for (const [name, sel] of [
    ["月历导航钮", ".inbox-todo-when-nav button"],
    ["月历日格", ".inbox-todo-when-day.today"],
    ["时间列项", ".inbox-todo-when-time-item:not(:disabled)"],
  ]) {
    const v = await focusOutline(page, sel);
    check(`Tab 焦点描边 · ${name}`, okOutline(v), v);
  }

  // —— T3 过渡 computed（0.15s 族）——
  const dur = await page.evaluate(() => {
    const one = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).transitionDuration : "MISSING";
    };
    const inject = (cls) => {
      const el = document.createElement("button");
      el.className = cls;
      document.querySelector(".inbox").appendChild(el);
      const d = getComputedStyle(el).transitionDuration;
      el.remove();
      return d;
    };
    // est-hint 无种子数据不渲染：注入 容器>钮 结构取后代选择器 computed
    const injectEst = () => {
      const wrap = document.createElement("div");
      wrap.className = "inbox-est-hint";
      const btn = document.createElement("button");
      wrap.appendChild(btn);
      document.querySelector(".inbox").appendChild(wrap);
      const d = getComputedStyle(btn).transitionDuration;
      wrap.remove();
      return d;
    };
    return {
      collapse: one(".inbox-collapse"), sort: one(".inbox-sort"), icon: one(".inbox-todo-icon"),
      navBtn: one(".inbox-todo-when-nav button"), day: one(".inbox-todo-when-day"),
      timeItem: one(".inbox-todo-when-time-item"), clearBtn: one(".inbox-todo-when-time button"),
      undo: inject("inbox-notice-undo"), estHint: injectEst(),
      subCheck: one(".subtask-check"), subDel: one(".subtask-del"),
    };
  });
  // 多属性 transition 的 computed duration 为逗号列表（每属性一档），逐档须全 0.15s
  const allDurations = (v) => typeof v === "string" && v.split(",").every((d) => d.trim() === "0.15s");
  const durKeys = ["collapse", "sort", "icon", "navBtn", "day", "timeItem", "clearBtn", "undo", "estHint", "subCheck", "subDel"];
  const durBad = durKeys.filter((k) => !allDurations(dur[k]));
  check("悬停过渡 0.15s ×11 类（头部/图标/月历/时间列/撤销/估时钮/子任务）", durBad.length === 0, durBad.map((k) => `${k}=${dur[k]}`).join(",") || "全过");

  // 重复面板族（频率档实取；星期圆钮仅 weekly 选中时渲染——注入探针取 computed）
  await page.locator(".inbox-todo-repeat-bar").click();
  await page.waitForTimeout(300);
  const repeatDur = await page.evaluate(() => {
    const one = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).transitionDuration : "MISSING"; };
    const inject = () => {
      const el = document.createElement("button");
      el.className = "inbox-todo-repeat-weekday";
      document.querySelector(".inbox").appendChild(el);
      const d = getComputedStyle(el).transitionDuration;
      el.remove();
      return d;
    };
    return { option: one(".inbox-todo-repeat-option"), weekday: inject() };
  });
  check("重复面板过渡 0.15s ×2（频率档/星期圆钮）", allDurations(repeatDur.option) && allDurations(repeatDur.weekday), JSON.stringify(repeatDur));

  // —— T2 焦点态规则扫描（票 09 规格三要素）——
  const ruleHits = await page.evaluate(() => {
    const wanted = [
      ".inbox-sort:focus-visible", ".inbox-toggle:focus-visible", ".inbox-collapse:focus-visible",
      ".inbox-todo-icon:focus-visible", ".inbox-todo-check:focus-visible", ".inbox-todo-duration:focus-visible",
      ".inbox-todo-prio-item:focus-visible", ".inbox-todo-repeat-bar:focus-visible", ".inbox-todo-repeat-option:focus-visible",
      ".inbox-todo-repeat-weekday:focus-visible", ".inbox-todo-when:focus-visible", ".inbox-todo-when-nav button:focus-visible",
      ".inbox-todo-when-day:focus-visible", ".inbox-todo-when-time-item:focus-visible", ".inbox-todo-when-time button:focus-visible",
      ".inbox-est-hint button:focus-visible", ".inbox-notice-undo:focus-visible",
      ".subtask-check:focus-visible", ".subtask-del:focus-visible",
      ".confirm-pop-cancel:focus-visible", ".confirm-pop-ok:focus-visible",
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
  check("焦点态规则 21 类全在样式表生效", ruleHits.missing.length === 0, ruleHits.missing.length ? `缺:${ruleHits.missing.join(",")}` : `${ruleHits.found.length}/21`);
  const undoRadius = await page.evaluate(() => {
    const el = document.createElement("button");
    el.className = "inbox-notice-undo";
    document.querySelector(".inbox").appendChild(el);
    const r = getComputedStyle(el).borderRadius;
    el.remove();
    return r;
  });
  check("撤销文字链 4px 圆角（描边柔化）", undoRadius === "4px", undoRadius);

  // —— T4 spin reduced-motion 双态 ——
  const spinNormal = await page.evaluate(() => {
    const el = document.createElement("span");
    el.className = "inbox-spin";
    document.body.appendChild(el);
    const n = getComputedStyle(el).animationName;
    el.remove();
    return n;
  });
  check("智能安排 spinner 常态旋转在位", spinNormal === "inbox-spin", spinNormal);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const spinReduced = await page.evaluate(() => {
    const el = document.createElement("span");
    el.className = "inbox-spin";
    document.body.appendChild(el);
    const n = getComputedStyle(el).animationName;
    el.remove();
    return n;
  });
  check("spinner reduced-motion 关动画", spinReduced === "none", spinReduced);
  await page.emulateMedia({ reducedMotion: null });

  // —— T5 时间列 Firefox 滚动条兜底对（注入 body 无继承污染 + hover 规则扫描）——
  const timeColScroll = await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "inbox-todo-when-time-col";
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const v = { w: cs.scrollbarWidth, c: cs.scrollbarColor };
    el.remove();
    return v;
  });
  check("时间列细滚动条（scrollbar-width thin）", timeColScroll.w === "thin", timeColScroll.w);
  check("时间列 Firefox 兜底对（transparent transparent）", timeColScroll.c === "rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)", timeColScroll.c);
  const colHoverRule = await page.evaluate(() => {
    let hit = false;
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText) {
          for (const s of r.selectorText.split(",")) {
            if (s.trim() === ".inbox-todo-when-time-col:hover" && r.cssText.includes("scrollbar-color")) hit = true;
          }
        }
        if (r.cssRules) scan(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
    }
    return hit;
  });
  check("时间列 :hover 滚动条浮现规则在位", colHoverRule);

  // —— B7 勾选完成 → 消失 + 撤销 → 回来 ——
  // 先收起展开卡：收起引发的列表高度变化会移位后续点击落点（pointerdown/up
  // 分离吞 click——首跑 3→3 的根因），故收起与点勾选之间隔一拍等布局稳定
  await page.locator(".inbox-footer").click();
  await page.waitForTimeout(400);
  const before = (await titles()).length;
  await page.locator(".inbox-todo").filter({ hasText: "买打印纸" }).locator(".inbox-todo-check").click();
  await page.waitForTimeout(400);
  const after = (await titles()).length;
  const undoBtn = await page.locator(".inbox-notice-undo").count();
  check("勾选完成 → 卡片从未排期组消失", after === before - 1, `${before}→${after}`);
  check("完成提示条带撤销钮", undoBtn === 1);
  await page.locator(".inbox-notice-undo").click();
  await page.waitForTimeout(400);
  check("撤销 → 卡片回来", (await titles()).length === before);

  // —— B10 删除气泡：取消不误删 ——
  const card2 = page.locator(".inbox-todo").filter({ hasText: "整理会议纪要" });
  await card2.hover();
  await card2.locator('button[title="删除"]').click();
  await page.waitForTimeout(400);
  const popCount = await page.locator(".confirm-pop").count();
  check("删除二次确认气泡弹出", popCount === 1);
  // 气泡钮焦点（键盘模态重建）
  await page.keyboard.press("Tab");
  const cancelOutline = await focusOutline(page, ".confirm-pop-cancel");
  check("Tab 焦点描边 · 气泡取消钮", okOutline(cancelOutline), cancelOutline);
  const okDur = await page.evaluate(() => {
    const one = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).transitionDuration : "MISSING"; };
    return { cancel: one(".confirm-pop-cancel"), ok: one(".confirm-pop-ok") };
  });
  check("气泡两钮悬停过渡 0.15s", okDur.cancel === "0.15s" && okDur.ok === "0.15s", JSON.stringify(okDur));
  await page.locator(".confirm-pop-cancel").click();
  await page.waitForTimeout(300);
  check("气泡取消 → 卡不误删", (await page.locator(".inbox-todo").filter({ hasText: "整理会议纪要" }).count()) === 1);

  // —— B4 外点收起（先重新展开一张卡，再点 footer 空白带——卡外且无交互控件）——
  const cardRe = page.locator(".inbox-todo").filter({ hasText: "写周报" });
  await cardRe.hover();
  await cardRe.locator('button[aria-label="编辑"]').click();
  await page.waitForTimeout(300);
  check("重新展开编辑区", (await page.locator(".inbox-todo.expanded").count()) === 1);
  await page.locator(".inbox-footer").click();
  await page.waitForTimeout(300);
  check("点卡外 → 编辑区收起", (await page.locator(".inbox-todo.expanded").count()) === 0);

  // —— B8 拖拽属性（项目页开关开：系列已排期 false / 单次已排期 true）——
  await page.locator(".sidebar-project-item").filter({ hasText: "网站重构" }).first().click();
  await page.waitForSelector(".inbox-list .inbox-todo", { timeout: 15_000 });
  await page.locator(".inbox-toggle").click(); // 开「已排期」
  await page.waitForTimeout(600);
  const dragProps = await page.evaluate(() => {
    const find = (txt) => [...document.querySelectorAll(".inbox-todo")].find((c) => c.textContent.includes(txt));
    const unsched = find("评审登录页设计稿");
    const series = find("每周例会");
    const single = find("需求评审会");
    const grip = (el) => (el ? !!el.querySelector(".inbox-todo-grip") : null);
    return {
      unsched: unsched ? { drag: unsched.draggable, grip: grip(unsched) } : null,
      series: series ? { drag: series.draggable, grip: grip(series) } : null,
      single: single ? { drag: single.draggable, grip: grip(single) } : null,
    };
  });
  check("未排期卡可拖 + 有手柄", dragProps.unsched?.drag === true && dragProps.unsched?.grip === true, JSON.stringify(dragProps.unsched));
  check("已排期重复系列卡禁拖 + 无手柄", dragProps.series?.drag === false && dragProps.series?.grip === false, JSON.stringify(dragProps.series));
  check("已排期单次卡可拖 + 有手柄（保时长平移）", dragProps.single?.drag === true && dragProps.single?.grip === true, JSON.stringify(dragProps.single));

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
