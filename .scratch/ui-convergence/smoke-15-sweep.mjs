/**
 * 票 15 小部件/提醒窗/入职与全站扫尾 · 自动冒烟（tdd 红→绿；随批入库可复跑）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + CLARA_DATA_DIR 临时库 + HTTP 种子 +
 * vite 1420，同 smoke-13/14 口径）→ 三页面（主窗 / reminder.html / widget.html）
 * Playwright 断言：
 *   T1 入职向导收编：onb-* 孤儿变量清零；遮罩 --scrim / 卡壳 --glass-panel +
 *      ::before 垫层 frost；主次按钮与数字/下拉输入**桥接直证**——computed 逐值
 *      等于族内既有成员（.empty-state-btn.primary / .model-btn.ghost / .set-input）；
 *      链接钮 hover 下划线；焦点态规则；错误文案 --danger；暗色随主题
 *   T2 提醒窗：操作钮/关闭钮焦点态规则 + 0.15s 悬停过渡；整卡实底红线保留
 *   T3 撤销条（真实触发：删除待办走确认气泡）：底 --glass-card + frost、阴影走
 *      令牌、双钮过渡与焦点态
 *   T4 widget 头部交互件（tab / icon 钮）焦点态规则 + 悬停过渡
 *   T5 全站巡查：Sidebar 六类交互件焦点态与过渡（重命名框常显 accent 描边
 *      不叠 ring）；QuickAdd 弹层选项焦点态；EmptyState 孤儿变量清零 + 令牌 +
 *      暗色；chatcomm-qr-status.bad 设置域橙；共享骨架 .data-modal-close 焦点态
 *      （三处弹窗消费）；sync-boot-hint.error 失败态 --danger + 重试钮焦点态；
 *      EnergyCurve 冗余回退摘除
 *   T6 令牌单源护栏（动态）：全部样式表「被引用的 var(--x)」⊇「已定义的 --x:」
 *      （JS 运行时注入白名单除外）；带回退值的 var() 仅剩设计内缺省两例
 *   T7 三窗一体：widget 页 QuickAdd 壳 / 日历卡 = 全局族同一令牌；.widget-shell
 *      backdrop-filter 零违反（红线）
 *   行为零回归守卫：撤销真实生效 / widget 双 tab 与今日卡 / widget QuickAdd
 *      # 弹层弹出与 Esc 关闭 / 主窗与 widget 零页面错误
 *   已登记豁免（非失败）：纯浏览器直开 reminder.html 的 2 条既有未捕获异常
 * 运行：node .scratch/ui-convergence/smoke-15-sweep.mjs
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

/** 样式表规则扫描：wanted 选择器需有命中规则且 cssText 含票 09 焦点态三要素 */
async function ruleScan(page, wanted) {
  return page.evaluate((wanted) => {
    const found = new Set();
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText) {
          for (const s of r.selectorText.split(",")) {
            const t = s.trim();
            if (
              wanted.includes(t) &&
              (r.cssText.includes("outline: 2px") || r.cssText.includes("outline:2px")) &&
              r.cssText.includes("var(--accent-border)") &&
              r.cssText.includes("outline-offset")
            )
              found.add(t);
          }
        }
        if (r.cssRules) scan(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
    }
    return { found: [...found], missing: wanted.filter((w) => !found.has(w)) };
  }, wanted);
}

/** 注入探针：类自身的 computed 值；parentCls 提供祖先上下文（后代选择器场景） */
async function injectStyle(page, tag, cls, prop, parentCls = null) {
  return page.evaluate(({ tag: t, cls: c, prop: p, parentCls: pc }) => {
    const parent = pc ? document.createElement("div") : null;
    if (parent) { parent.className = pc; document.body.appendChild(parent); }
    const el = document.createElement(t);
    el.className = c;
    (parent || document.body).appendChild(el);
    const v = getComputedStyle(el)[p];
    el.remove();
    if (parent) parent.remove();
    return v;
  }, { tag, cls, prop, parentCls });
}

/** 探针对照：令牌变量解析后的 computed 值 */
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

/** 盒视觉指纹：桥接直证用——族内成员与 onb 成员逐值相等 */
const BOX_PROPS = ["height", "paddingTop", "borderRadius", "borderTopWidth", "borderTopColor", "backgroundColor", "color", "fontSize", "fontFamily"];
async function fingerprint(page, tag, cls, parentCls = null, props = BOX_PROPS, attrs = {}) {
  return page.evaluate(({ tag: t, cls: c, parentCls: pc, props, attrs }) => {
    const parent = pc ? document.createElement("div") : null;
    if (parent) { parent.className = pc; document.body.appendChild(parent); }
    const el = document.createElement(t);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.className = c;
    (parent || document.body).appendChild(el);
    const cs = getComputedStyle(el);
    const fp = Object.fromEntries(props.map((p) => [p, cs[p]]));
    el.remove();
    if (parent) parent.remove();
    return fp;
  }, { tag, cls, parentCls, props, attrs });
}
const diffFp = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => `${k}:${a[k]}≠${b[k]}`);

/** 悬停过渡严格 0.15s（每段恰为 0.15s；无过渡的 0s 不算过） */
const is150 = (d) => d.split(",").every((x) => x.trim() === "0.15s");
async function injectDurations(page, tag, specs) {
  return page.evaluate(({ tag: t, specs: s }) => {
    const out = {};
    for (const [key, cls] of s) {
      const el = document.createElement(t);
      el.className = cls;
      document.body.appendChild(el);
      out[key] = getComputedStyle(el).transitionDuration;
      el.remove();
    }
    return out;
  }, { tag, specs });
}

try {
  // —— 起环境 ——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke15-"));
  // 后端必须指向临时库（CLARA_DATA_DIR）：漏传即连 dev 库，会触发真实 WebDAV 同步
  // 与当日工作流槽位认领。日志落临时目录而非 ignore——出问题时是唯一能判断
  // 「后端执行到哪」的证据
  const backendLog = path.join(dataDir, "backend.log");
  const logFd = fs.openSync(backendLog, "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
  console.log(`隔离库: ${dataDir}`);
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });

  // —— 种子（widget 双 tab 有内容：未排期待办 + 今日卡）——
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
  await mk({ title: "冒烟-今日卡", duration_mins: 60, priority: 2, start_time: day(0, "10:00"), end_time: day(0, "11:00") });
  await mk({ title: "冒烟-收件箱待办", duration_mins: 30 });
  // 种子项目：QuickAdd 的 # 弹层需要至少一个已有项目才有可展示项——裸 # 在零项目
  // 库不弹（syntax.ts 仅在 # 后带内容时才记 newProject），属应用正常行为非缺陷
  const pj = await fetch(`${BACKEND}/api/projects`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "冒烟项目", color: "#6366f1" }) });
  if (!pj.ok) throw new Error(`seed project: ${pj.status} ${await pj.text()}`);

  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  procs.push(vite);
  if (!(await waitReady(APP))) throw new Error("vite 未就绪");

  const browser = await chromium.launch();

  // ======================= 主窗页面 =======================
  {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.on("pageerror", (e) => errors.push(`main pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`main console: ${m.text()}`); });
    await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
    await page.waitForSelector(".schedule", { timeout: 30_000 });
    await page.waitForTimeout(1200);
    const danger = await tokenValue(page, "color: var(--danger)", "color");

    // —— T5a Sidebar 六类交互件焦点态规则 + 悬停过渡 ——
    const sidebarRules = await ruleScan(page, [
      ".sidebar-search:focus-visible", ".sidebar-nav-item:focus-visible",
      ".sidebar-projects-add:focus-visible", ".sidebar-project-main:focus-visible",
      ".sidebar-project-icon:focus-visible", ".sidebar-footer:focus-visible",
    ]);
    check("Sidebar 焦点态规则 6 类全在样式表生效", sidebarRules.missing.length === 0, sidebarRules.missing.length ? `缺:${sidebarRules.missing.join(",")}` : `${sidebarRules.found.length}/6`);
    const sideDur = await injectDurations(page, "button", [
      ["search", "sidebar-search"], ["nav", "sidebar-nav-item"], ["add", "sidebar-projects-add"],
      ["main", "sidebar-project-main"], ["icon", "sidebar-project-icon"], ["footer", "sidebar-footer"],
    ]);
    check("Sidebar 六类交互件悬停过渡 0.15s", Object.values(sideDur).every(is150), JSON.stringify(sideDur));
    // 重命名框：常显 accent 描边即编辑态——不叠 focus ring（登记的不做项）
    const rename = await page.evaluate(() => {
      const el = document.createElement("input");
      el.className = "sidebar-project-rename";
      document.body.appendChild(el);
      el.focus();
      const cs = getComputedStyle(el);
      const v = { border: cs.borderTopColor, outline: cs.outlineStyle };
      el.remove();
      return v;
    });
    const accentBorder = await tokenValue(page, "border-color: var(--accent-border)", "borderTopColor");
    check("Sidebar 重命名框聚焦：accent 描边 + 无双重 ring", rename.border === accentBorder && rename.outline === "none", JSON.stringify(rename));

    // —— T5b EmptyState 孤儿变量清零 + 令牌 + 暗色 ——
    const emptyOrphans = await page.evaluate(() => {
      const hits = [];
      const scan = (rules) => {
        for (const r of rules) {
          if (r.selectorText && r.selectorText.split(",").some((s) => s.trim().startsWith(".empty-state"))) {
            if (/var\(--text-[123]\b/.test(r.cssText)) hits.push(r.selectorText.trim());
          }
          if (r.cssRules) scan(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
      }
      return hits;
    });
    check("EmptyState 孤儿变量清零（无 --text-2/--text-3 回退）", emptyOrphans.length === 0, emptyOrphans.join(";"));
    const estTitle = await injectStyle(page, "span", "empty-state-title", "color");
    const textBody = await tokenValue(page, "color: var(--text-body)", "color");
    check("EmptyState 标题 --text-body", estTitle === textBody, `${estTitle} vs ${textBody}`);
    const estError = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.className = "empty-state error";
      probe.innerHTML = '<span class="empty-state-title"></span>';
      document.body.appendChild(probe);
      const v = getComputedStyle(probe.querySelector(".empty-state-title")).color;
      probe.remove();
      return v;
    });
    check("EmptyState 错误标题 var(--danger)", estError === danger, `${estError} vs ${danger}`);

    // —— T5c QuickAdd 弹层选项焦点态 ——
    const quickRules = await ruleScan(page, [".quick-add-option:focus-visible"]);
    check("QuickAdd 弹层选项焦点态规则在样式表生效", quickRules.missing.length === 0, quickRules.missing.join(","));

    // —— T5d chatcomm-qr-status.bad：设置域行内失败态 = 橙 ——
    const qrColor = await injectStyle(page, "div", "chatcomm-qr-status bad", "color");
    const orange = await tokenValue(page, "color: var(--orange)", "color");
    check("chatcomm-qr-status.bad 设置域口径 var(--orange)", qrColor === orange, `${qrColor} vs ${orange}`);

    // —— T5e 共享骨架 .data-modal-close 焦点态（三处弹窗消费）——
    const modalCloseRules = await ruleScan(page, [".data-modal-close:focus-visible"]);
    check("data-modal-close 焦点态规则生效（共享骨架）", modalCloseRules.missing.length === 0, modalCloseRules.missing.join(","));

    // —— T5f sync-boot-hint.error 失败态文字 + 重试钮焦点态 ——
    const bootErr = await injectStyle(page, "div", "sync-boot-hint error", "color");
    check("sync-boot-hint.error 失败态文字 var(--danger)", bootErr === danger, `${bootErr} vs ${danger}`);
    const retryRules = await ruleScan(page, [".sync-boot-retry:focus-visible"]);
    check("sync-boot-retry 焦点态规则生效", retryRules.missing.length === 0, retryRules.missing.join(","));

    // —— T5g EnergyCurve 冗余回退摘除（规则扫描声明面）——
    const energyFill = await page.evaluate(() => {
      const vals = [];
      const scan = (rules) => {
        for (const r of rules) {
          if (r.style && r.style.fill) vals.push(r.style.fill);
          if (r.cssRules) scan(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
      }
      return vals.filter((v) => v.includes("--chart-1"));
    });
    check("EnergyCurve fill 走 var(--chart-1) 无冗余回退", energyFill.length > 0 && energyFill.every((v) => v === "var(--chart-1)"), JSON.stringify(energyFill));

    // —— T3 撤销条（真实触发：删除待办走确认气泡。完成勾选不进全局撤销栈——
    //      App.tsx doneOnly 分支不刷新，删除才有全局撤销条目）——
    await page.locator(".sidebar-nav-item").filter({ hasText: "收件箱" }).click();
    await page.waitForSelector(".inbox-todo", { timeout: 10_000 });
    const card = page.locator(".inbox-todo").filter({ hasText: "冒烟-收件箱待办" }).first();
    await card.hover();
    await card.locator(".inbox-todo-icon.del").click();
    await page.waitForSelector(".confirm-pop", { timeout: 5000 });
    await page.locator(".confirm-pop-ok").click();
    await page.waitForSelector(".undo-bar", { timeout: 10_000 });
    const undoInfo = await page.evaluate(() => {
      const bar = document.querySelector(".undo-bar");
      const act = bar?.querySelector(".undo-bar-action");
      const close = bar?.querySelector(".undo-bar-close");
      if (!bar || !act || !close) return null;
      const bs = getComputedStyle(bar);
      return {
        barBg: bs.backgroundColor, barBlur: bs.backdropFilter, barShadow: bs.boxShadow,
        actTrans: getComputedStyle(act).transitionDuration, closeTrans: getComputedStyle(close).transitionDuration,
      };
    });
    if (!undoInfo) throw new Error("撤销条（.undo-bar）未渲染");
    const glassCard = await tokenValue(page, "background: var(--glass-card)", "backgroundColor");
    const shadowPop = await tokenValue(page, "box-shadow: var(--shadow-pop)", "boxShadow");
    const blurCard = await tokenValue(page, "backdrop-filter: var(--glass-blur-card)", "backdropFilter");
    check("撤销条底 = --glass-card（玻璃分档）", undoInfo.barBg === glassCard, `${undoInfo.barBg} vs ${glassCard}`);
    check("撤销条 frost = --glass-blur-card（同 .sync-boot-hint 浮动提示条语言）", undoInfo.barBlur === blurCard, `${undoInfo.barBlur} vs ${blurCard}`);
    check("撤销条阴影 = --shadow-pop（浮层族档）", undoInfo.barShadow === shadowPop, undoInfo.barShadow.slice(0, 60));
    check("撤销条双钮悬停过渡 0.15s", is150(undoInfo.actTrans) && is150(undoInfo.closeTrans), `${undoInfo.actTrans}/${undoInfo.closeTrans}`);
    const undoRules = await ruleScan(page, [".undo-bar-action:focus-visible", ".undo-bar-close:focus-visible"]);
    check("撤销条双钮焦点态规则生效", undoRules.missing.length === 0, undoRules.missing.join(","));
    // —— 行为守卫：撤销真实生效（点撤销 → 被删待办回来）——
    await page.locator(".undo-bar-action").click();
    await page.waitForTimeout(800);
    const todoBack = await page.locator(".inbox-todo").filter({ hasText: "冒烟-收件箱待办" }).count();
    check("撤销行为守卫：点撤销 → 待办回到收件箱", todoBack >= 1, `${todoBack}`);

    // —— T1 入职向导（临时库 onboardedAt 已置位 → 主窗不弹；样式表已加载，
    //      规则扫描 + 注入探针 + 桥接指纹直证）——
    const onbOrphans = await page.evaluate(() => {
      // 词边界匹配：带回退（var(--x, …)）与无回退（var(--x)）两种形态都命中
      const orphans = ["--surface-1", "--surface-2", "--text-1", "--text-2", "--text-3", "--border-1", "--hover"];
      const pattern = orphans.map((o) => [o, new RegExp(`var\\(\\s*${o}(?![\\w-])`)]);
      const hits = [];
      const scan = (rules) => {
        for (const r of rules) {
          if (r.selectorText && r.selectorText.split(",").some((s) => s.trim().startsWith(".onb-"))) {
            for (const [o, re] of pattern) if (re.test(r.cssText)) hits.push(`${r.selectorText.trim()}→${o}`);
          }
          if (r.cssRules) scan(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
      }
      return hits;
    });
    check("OnboardingWizard 孤儿变量清零（7 种旧名零残留）", onbOrphans.length === 0, onbOrphans.join(";"));
    const onbOverlayBg = await injectStyle(page, "div", "onb-overlay", "backgroundColor");
    const scrimToken = await tokenValue(page, "background: var(--scrim)", "backgroundColor");
    check("Onboarding 遮罩 = var(--scrim)", onbOverlayBg === scrimToken, `${onbOverlayBg} vs ${scrimToken}`);
    const onbDialogBg = await injectStyle(page, "div", "onb-dialog", "backgroundColor");
    const glassPanel = await tokenValue(page, "background: var(--glass-panel)", "backgroundColor");
    check("Onboarding 卡底 = --glass-panel（浮层族分档）", onbDialogBg === glassPanel, `${onbDialogBg} vs ${glassPanel}`);
    const onbPad = await page.evaluate(() => {
      let hit = false;
      const scan = (rules) => {
        for (const r of rules) {
          if (r.selectorText && r.selectorText.split(",").map((s) => s.trim()).includes(".onb-dialog::before")) {
            hit = (r.cssText.match(/backdrop-filter/g) || []).length > 0;
          }
          if (r.cssRules) scan(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
      }
      return hit;
    });
    check("Onboarding 卡壳 ::before 垫层挂 frost（同 .data-modal / .settings-dialog）", onbPad, String(onbPad));
    // 桥接直证：onb 成员与族内既有成员盒视觉逐值相等
    const fpBtn = await fingerprint(page, "button", "onb-btn");
    const fpGhost = await fingerprint(page, "button", "model-btn ghost");
    check("onb-btn ≡ model-btn.ghost（桥接进全局按钮族·描边次操作）", diffFp(fpBtn, fpGhost).length === 0, diffFp(fpBtn, fpGhost).join(" "));
    const fpPrimary = await fingerprint(page, "button", "onb-btn primary");
    const fpPrimaryRef = await fingerprint(page, "button", "empty-state-btn primary");
    check("onb-btn.primary ≡ empty-state-btn.primary（桥接·主操作）", diffFp(fpPrimary, fpPrimaryRef).length === 0, diffFp(fpPrimary, fpPrimaryRef).join(" "));
    const fpNum = await fingerprint(page, "input", "", "onb-row", BOX_PROPS, { type: "number" });
    const fpSel = await fingerprint(page, "select", "", "onb-row");
    const fpInputRef = await fingerprint(page, "input", "set-input");
    const numDiff = diffFp(fpNum, fpInputRef);
    check("onb 数字输入 ≡ set-input（桥接进全局输入族）", numDiff.length === 0, numDiff.join(" "));
    const selDiff = diffFp(fpSel, fpInputRef);
    check("onb 原生下拉 ≡ set-input（桥接进全局输入族）", selDiff.length === 0, selDiff.join(" "));
    const onbFocusBorder = await page.evaluate(() => {
      const el = document.createElement("input");
      el.type = "number";
      document.body.appendChild(el);
      el.className = "";
      el.focus();
      const v = getComputedStyle(el).borderTopColor;
      el.remove();
      return v;
    });
    const numInRow = await page.evaluate(() => {
      const row = document.createElement("label");
      row.className = "onb-row";
      const el = document.createElement("input");
      el.type = "number";
      row.appendChild(el);
      document.body.appendChild(row);
      el.focus();
      const v = getComputedStyle(el).borderTopColor;
      row.remove();
      return v;
    });
    check("onb 数字输入聚焦换 accent 描边（输入族口径）", numInRow === accentBorder && onbFocusBorder !== accentBorder, `${numInRow} vs ${accentBorder}`);
    const onbLink = await page.evaluate(() => {
      let hit = null;
      const scan = (rules) => {
        for (const r of rules) {
          if (r.selectorText && r.selectorText.split(",").map((s) => s.trim()).includes(".onb-link:hover")) {
            hit = r.cssText.includes("underline") ? "underline" : r.cssText;
          }
          if (r.cssRules) scan(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
      }
      return hit;
    });
    check("Onboarding 链接钮 hover 下划线（about-link 同款）", onbLink === "underline", String(onbLink));
    const onbRules = await ruleScan(page, [
      ".onb-close:focus-visible", ".onb-link:focus-visible", ".onb-skip:focus-visible", ".onb-btn:focus-visible",
    ]);
    check("Onboarding 交互件焦点态规则 4 类生效（含族内 .onb-btn）", onbRules.missing.length === 0, onbRules.missing.join(","));
    const onbError = await injectStyle(page, "div", "onb-error", "color");
    check("Onboarding 错误文案 var(--danger)", onbError === danger, `${onbError} vs ${danger}`);

    // —— 暗色抽查（spec 用户故事 5：暗色同步对齐无破绽）——
    const dark = await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      const read = (tag, cls, parentCls, prop) => {
        const parent = parentCls ? document.createElement("div") : null;
        if (parent) { parent.className = parentCls; document.body.appendChild(parent); }
        const el = document.createElement(tag);
        el.className = cls;
        (parent || document.body).appendChild(el);
        const v = getComputedStyle(el)[prop];
        el.remove();
        if (parent) parent.remove();
        return v;
      };
      const probe = (decl, prop) => {
        const p = document.createElement("div");
        p.setAttribute("style", decl);
        document.body.appendChild(p);
        const v = getComputedStyle(p)[prop];
        p.remove();
        return v;
      };
      const out = {
        dialog: read("div", "onb-dialog", null, "backgroundColor"), dialogRef: probe("background: var(--glass-panel)", "backgroundColor"),
        step: read("span", "onb-step active", null, "color"), stepRef: probe("color: var(--accent-deep)", "color"),
        est: read("span", "empty-state-title", null, "color"), estRef: probe("color: var(--text-body)", "color"),
        estErr: read("span", "empty-state-title", "empty-state error", "color"), errRef: probe("color: var(--danger)", "color"),
        btn: read("button", "onb-btn primary", null, "backgroundColor"), btnRef: probe("background: var(--accent-softer)", "backgroundColor"),
      };
      document.documentElement.removeAttribute("data-theme");
      return out;
    });
    const darkOk = dark.dialog === dark.dialogRef && dark.step === dark.stepRef && dark.est === dark.estRef && dark.estErr === dark.errRef && dark.btn === dark.btnRef;
    check("暗色：Onboarding 卡底/当前步/主钮、EmptyState 标题/失败态 全随主题", darkOk, JSON.stringify(dark));

    // —— T6 令牌单源护栏（动态）：引用 ⊆ 定义 ——
    const tokenAudit = await page.evaluate((runtimeWhitelist) => {
      const defined = new Set(), referenced = new Set(), withFallback = new Set();
      const scan = (rules) => {
        for (const r of rules) {
          const text = r.cssText || "";
          for (const m of text.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)) defined.add(m[1]);
          for (const m of text.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) referenced.add(m[1]);
          for (const m of text.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)\s*,/g)) withFallback.add(m[1]);
          if (r.cssRules) scan(r.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
      }
      return {
        undefinedRefs: [...referenced].filter((n) => !defined.has(n) && !runtimeWhitelist.includes(n)).sort(),
        withFallback: [...withFallback].sort(),
      };
    }, ["--fill", "--widget-transparency"]);
    check("令牌护栏：样式表引用的变量全部已定义（JS 运行时注入白名单除外）", tokenAudit.undefinedRefs.length === 0, tokenAudit.undefinedRefs.join(","));
    check("令牌护栏：带回退值的 var() 仅剩设计内缺省（--fill / --widget-transparency）",
      tokenAudit.withFallback.every((n) => ["--fill", "--widget-transparency"].includes(n)), tokenAudit.withFallback.join(","));

    await page.close();
  }

  // ======================= 提醒窗页面（reminder.html） =======================
  {
    const page = await browser.newPage({ viewport: { width: 420, height: 300 } });
    // 纯浏览器直开 reminder.html 非受支持入口（该页唯一入口是 Tauri 窗口）：
    // ReminderWindow 的 getCurrentWebviewWindow().hide() 在非 Tauri 环境同步抛
    // 「reading 'metadata'」（既有行为，StrictMode 双跑 = 2 条），与样式无关——
    // 按消息精确豁免并登记灰区，其余异常照常计入
    const KNOWN_NON_TAURI = /reading 'metadata'/;
    page.on("pageerror", (e) => { if (!KNOWN_NON_TAURI.test(e.message)) errors.push(`reminder pageerror: ${e.message}`); });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`reminder console: ${m.text()}`); });
    await page.goto(`${APP}/reminder.html`, { waitUntil: "load", timeout: 30_000 });
    await page.waitForTimeout(800);

    // —— T2 提醒窗（事件驱动不可达 → 规则扫描 + 注入探针）——
    const toastRules = await ruleScan(page, [
      ".reminder-toast-act:focus-visible", ".reminder-toast-close:focus-visible",
    ]);
    check("提醒卡操作钮/关闭钮焦点态规则生效", toastRules.missing.length === 0, toastRules.missing.join(","));
    const toastHover = await injectDurations(page, "button", [["act", "reminder-toast-act"], ["close", "reminder-toast-close"]]);
    check("提醒卡操作/关闭钮悬停过渡 0.15s", is150(toastHover.act) && is150(toastHover.close), `${toastHover.act}/${toastHover.close}`);
    // 整卡实底红线保留（独立透明提醒窗整卡 --surface 定稿不动）
    const toastBg = await injectStyle(page, "div", "reminder-toast", "backgroundColor");
    const surfaceToken = await tokenValue(page, "background: var(--surface)", "backgroundColor");
    check("提醒卡整卡实底 --surface 红线保留", toastBg === surfaceToken, `${toastBg} vs ${surfaceToken}`);

    await page.close();
  }

  // ======================= 小部件页面（widget.html） =======================
  {
    const page = await browser.newPage({ viewport: { width: 360, height: 540 } });
    page.on("pageerror", (e) => errors.push(`widget pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`widget console: ${m.text()}`); });
    await page.goto(`${APP}/widget.html`, { waitUntil: "load", timeout: 30_000 });
    await page.waitForSelector(".widget-shell", { timeout: 15_000 });
    await page.waitForTimeout(1000);

    // —— T4 widget 头部交互件焦点态（规则扫描 + 注入探针过渡）——
    const widgetRules = await ruleScan(page, [
      ".widget-tab:focus-visible", ".widget-icon-btn:focus-visible",
    ]);
    check("widget tab/icon 钮焦点态规则生效", widgetRules.missing.length === 0, widgetRules.missing.join(","));
    const widgetTrans = await injectDurations(page, "button", [["tab", "widget-tab"], ["icon", "widget-icon-btn"]]);
    check("widget tab/icon 钮悬停过渡 0.15s", is150(widgetTrans.tab) && is150(widgetTrans.icon), `${widgetTrans.tab}/${widgetTrans.icon}`);

    // —— T7 三窗观感一体（复用类直证）：QuickAdd 壳与日历卡 = 全局同一令牌 ——
    const wQuickBg = await injectStyle(page, "div", "schedule-quick-add", "backgroundColor");
    const glassInput2 = await tokenValue(page, "background: var(--glass-input)", "backgroundColor");
    check("widget QuickAdd 壳 = 全局输入族玻璃底（复用直证）", wQuickBg === glassInput2, `${wQuickBg} vs ${glassInput2}`);
    const glassCardW = await tokenValue(page, "background: var(--glass-card)", "backgroundColor");

    // widget 红线：.widget-shell 无 backdrop-filter（浏览器内直查 computed）
    const shellFilter = await page.evaluate(() => getComputedStyle(document.querySelector(".widget-shell")).backdropFilter);
    check("widget-shell backdrop-filter 零违反（红线）", shellFilter === "none", shellFilter);

    // —— 行为守卫：双 tab 切换 + 今日卡渲染 ——
    await page.locator(".widget-tab").filter({ hasText: "今日" }).click();
    await page.waitForTimeout(600);
    const todayCard = await page.locator(".timeline-event.card", { hasText: "冒烟-今日卡" }).count();
    check("widget 今日 tab 渲染今日卡", todayCard >= 1, `${todayCard}`);
    const wTodayBg = await page.evaluate(() => {
      const el = [...document.querySelectorAll(".timeline-event.card")].find((c) => c.textContent.includes("冒烟-今日卡"));
      return el ? getComputedStyle(el).backgroundColor : "NO-CARD";
    });
    check("widget 今日卡底 = --glass-card（真实渲染卡同盒）", wTodayBg === glassCardW, `${wTodayBg} vs ${glassCardW}`);

    // —— 行为守卫：QuickAdd 输入 # 弹层 → Esc 关闭 ——
    await page.locator(".widget-tab").filter({ hasText: "收件箱" }).click();
    await page.waitForSelector(".schedule-quick-add input", { timeout: 8000 });
    await page.locator(".schedule-quick-add input").click();
    await page.keyboard.type("#", { delay: 60 });
    await page.waitForSelector(".quick-add-pop", { timeout: 5000 });
    check("widget QuickAdd # 弹层弹出（复用文法）", (await page.locator(".quick-add-pop").count()) === 1);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    check("widget QuickAdd Esc 关闭弹层", (await page.locator(".quick-add-pop").count()) === 0);

    await page.close();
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
