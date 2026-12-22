/**
 * 票 10 聊天双面板美化 · 自动冒烟（一次性脚本，验收辅助）
 * ------------------------------------------------------------
 * 起隔离 dev 环境（无 reload 后端 8000 + CLARA_DATA_DIR 临时库 + vite 1420，
 * 同 perf 基建口径）→ Playwright 驱动两聊天面板断言：
 *   1. cmd-pop 收编单源：两面板弹层计算样式镜像相等；左右边缘精确对齐
 *      胶囊壳外缘（footer 18px）；0.55 透底 + blur-pop frost；item 6px 10px
 *      / name 13px·600 / desc 12px；键盘 .active 高亮底色
 *   2. md 差集升公共：stats 播种消息 live 断言 GFM 任务列表去符号 +
 *      pre 代码块 5px 细滚动条规格
 *   3. 焦点态（票 09 规格）：两面板发送钮 Tab 聚焦 computed outline 为
 *      accent 描边；折叠钮/弹层选项规则存在性（样式表扫描）
 *   4. header-actions gap 统一 6px（两面板同值）
 *   5. 建议卡头 <small> 元信息样式（DOM 注入）；问号弹层 frost 回归守卫
 *   6. 暗色 cmd-pop 底色级联
 *   7. 零 console error / pageerror
 * 运行：node .scratch/ui-convergence/smoke-10-chat.mjs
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
  // —— 起环境（无 reload 后端 + 临时库 + vite）——
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke10-"));
  const logFd = fs.openSync(path.join(dataDir, "backend.log"), "w");
  const backend = spawn(PY, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", logFd, logFd] });
  procs.push(backend);
  if (!(await waitReady(`${BACKEND}/api/health`))) throw new Error("后端未就绪");
  await fetch(`${BACKEND}/api/onboarding/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skipped: true }) });
  // 播种统计问答历史：user 一条 + assistant md（含 GFM 任务列表与代码块——md 差集 live 断言素材）
  await fetch(`${BACKEND}/api/stats/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "user", content: "最近完成情况如何？" }) });
  await fetch(`${BACKEND}/api/stats/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "assistant",
      content: "## 小结\n\n**完成不错**。清单：\n\n- [x] 已完成项\n- [ ] 待办项\n\n```\nconst x = 1;\n```\n",
    }),
  });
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

  // —— 面 1：日程助手 cmd-pop（输入 / 触发）——
  await page.fill(".copilot-input-text", "/");
  await page.waitForSelector(".copilot-cmd-pop", { timeout: 5000 });
  const copiCmd = await page.evaluate(() => {
    const pop = document.querySelector(".copilot-cmd-pop");
    const capsule = document.querySelector(".copilot-input");
    const footer = document.querySelector(".copilot-footer");
    const item = pop.querySelector(".copilot-cmd-item");
    const name = pop.querySelector(".copilot-cmd-name");
    const desc = pop.querySelector(".copilot-cmd-desc");
    const ps = getComputedStyle(pop);
    return {
      alignDelta: pop.getBoundingClientRect().left - capsule.getBoundingClientRect().left,
      footer18: pop.getBoundingClientRect().left - footer.getBoundingClientRect().left,
      bg: ps.backgroundColor,
      blur: ps.backdropFilter,
      radius: ps.borderRadius,
      border: ps.borderTopWidth + " " + ps.borderTopColor,
      itemPad: getComputedStyle(item).padding,
      itemRadius: getComputedStyle(item).borderRadius,
      itemFont: getComputedStyle(item).fontSize,
      itemAlign: getComputedStyle(item).alignItems,
      nameFont: getComputedStyle(name).fontSize + "/" + getComputedStyle(name).fontWeight,
      nameColor: getComputedStyle(name).color,
      descFont: getComputedStyle(desc).fontSize,
      descColor: getComputedStyle(desc).color,
    };
  });
  check("copilot cmd-pop 左缘对齐胶囊壳（Δ=0）", Math.abs(copiCmd.alignDelta) < 0.5, `Δ=${copiCmd.alignDelta}px`);
  check("copilot cmd-pop 左缘 = footer 侧内距 18px", Math.abs(copiCmd.footer18 - 18) < 0.5, `${copiCmd.footer18}px`);
  check("copilot cmd-pop 0.55 透底 + blur-pop frost", copiCmd.bg === "rgba(255, 255, 255, 0.55)" && copiCmd.blur === "blur(20px) saturate(1.5)", `${copiCmd.bg}|${copiCmd.blur}`);
  check("copilot cmd-pop 圆角 12 边 1px", copiCmd.radius === "12px" && copiCmd.border.startsWith("1px"), `${copiCmd.radius}/${copiCmd.border}`);
  check("copilot cmd-item 6px 10px 圆角 8 字 12.5 baseline", copiCmd.itemPad === "6px 10px" && copiCmd.itemRadius === "8px" && copiCmd.itemFont === "12.5px" && copiCmd.itemAlign === "baseline", `${copiCmd.itemPad}/${copiCmd.itemFont}/${copiCmd.itemAlign}`);
  check("copilot cmd-name 13px/600 accent-deep", copiCmd.nameFont === "13px/600" && copiCmd.nameColor === "rgb(79, 70, 229)", `${copiCmd.nameFont}/${copiCmd.nameColor}`);
  check("copilot cmd-desc 12px 灰", copiCmd.descFont === "12px" && copiCmd.descColor === "rgb(156, 163, 175)", `${copiCmd.descFont}/${copiCmd.descColor}`);

  // 键盘高亮：↓ 移动 .active → grid-line 底（探针元素同 var 取 computed 对照，
  // 防 hex/rgb 序列化格式差）
  await page.focus(".copilot-input-text");
  await page.keyboard.press("ArrowDown");
  const activeBg = await page.evaluate(() => {
    const el = document.querySelector(".copilot-cmd-item.active");
    const probe = document.createElement("div");
    probe.style.background = "var(--grid-line)";
    document.body.appendChild(probe);
    const gridLine = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { bg: el ? getComputedStyle(el).backgroundColor : null, gridLine };
  });
  check("copilot cmd-item.active 底 = --grid-line", activeBg.bg === activeBg.gridLine, `${activeBg.bg} vs ${activeBg.gridLine}`);

  // 发送钮焦点态：输入有值时 send 可聚焦；Tab 从 input 落到 send
  await page.keyboard.press("Escape"); // 关联想弹层（防 Tab 被弹层语义拦截）
  await page.waitForTimeout(200);
  await page.keyboard.press("Tab");
  const sendFocus = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return `${el.className.split(" ")[0]}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}`;
  });
  check("copilot 发送钮 Tab 焦点描边", sendFocus.startsWith("copilot-send|") && sendFocus.includes("solid") && sendFocus.includes("2px"), sendFocus);

  // header-actions gap + 建议卡头 <small>（DOM 注入）
  const copiMisc = await page.evaluate(() => {
    const actions = document.querySelector(".copilot-header-actions");
    const feed = document.querySelector(".copilot-feed");
    const card = document.createElement("div");
    card.className = "copilot-proposal";
    card.innerHTML = '<div class="copilot-proposal-head"><span class="copilot-proposal-kind">排期草案</span><small>待处理 2 条</small></div>';
    feed.appendChild(card);
    const small = card.querySelector("small");
    const out = {
      actionsGap: getComputedStyle(actions).gap,
      smallFont: getComputedStyle(small).fontSize,
      smallColor: getComputedStyle(small).color,
      smallWeight: getComputedStyle(small).fontWeight,
    };
    card.remove();
    return out;
  });
  check("copilot header-actions gap 6px", copiMisc.actionsGap === "6px", copiMisc.actionsGap);
  check("copilot 建议卡头 <small> 11px 灰 400", copiMisc.smallFont === "11px" && copiMisc.smallColor === "rgb(156, 163, 175)" && copiMisc.smallWeight === "400", `${copiMisc.smallFont}/${copiMisc.smallColor}/${copiMisc.smallWeight}`);

  // 问号弹层 frost 回归守卫（hover 触发）
  await page.hover(".copilot-hints");
  await page.waitForSelector(".copilot-hints-pop", { timeout: 5000 });
  const hintsBg = await page.evaluate(() => {
    const el = document.querySelector(".copilot-hints-pop");
    return getComputedStyle(el).backgroundColor + "|" + getComputedStyle(el).backdropFilter;
  });
  check("copilot 问号弹层 frost 未回归", hintsBg === "rgba(255, 255, 255, 0.55)|blur(20px) saturate(1.5)", hintsBg);

  // —— 面 2：统计问答面板（导航统计报告页）——
  await page.locator(".sidebar-nav-item").filter({ hasText: "统计报告" }).click();
  await page.waitForSelector(".stats-chat-panel .stats-bubble", { timeout: 15_000 });
  await page.waitForTimeout(600);

  // md 差集 live：播种 assistant 消息含 GFM 任务列表与代码块
  const statsMd = await page.evaluate(() => {
    const task = document.querySelector(".stats-md li.task-list-item");
    const pre = document.querySelector(".stats-md pre");
    if (!task || !pre) return null;
    return {
      taskListStyle: getComputedStyle(task).listStyleType,
      preSbw: getComputedStyle(pre).scrollbarWidth,
      preSbc: getComputedStyle(pre).scrollbarColor,
    };
  });
  if (!statsMd) {
    check("stats 播种 md（任务列表 + 代码块）渲染", false, "元素缺失");
  } else {
    check("stats GFM 任务列表去符号（md 差集升公共）", statsMd.taskListStyle === "none", statsMd.taskListStyle);
    check("stats pre 代码块 5px 细滚动条规格", statsMd.preSbw === "thin" && statsMd.preSbc === "rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)", `${statsMd.preSbw}|${statsMd.preSbc}`);
  }

  // webkit 5px 伪元素滚动条规则扫描（Firefox 兜底属性之外，防删规则假绿——
  // 扫选择器分段并验 cssText 含 height: 5px 与 thumb:hover 加深步）
  const webkitRule = await page.evaluate(() => {
    const flags = { bar: false, deepen: false };
    const scan = (rules) => {
      for (const r of rules) {
        if (r.selectorText) {
          const segs = r.selectorText.split(",").map((s) => s.trim());
          if (segs.includes(".copilot-md pre::-webkit-scrollbar") && segs.includes(".stats-md pre::-webkit-scrollbar") && r.cssText.includes("height: 5px")) flags.bar = true;
          if (segs.includes(".copilot-md pre::-webkit-scrollbar-thumb:hover") && segs.includes(".stats-md pre::-webkit-scrollbar-thumb:hover") && r.cssText.includes("var(--scrim)")) flags.deepen = true;
        }
        if (r.cssRules) scan(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { scan(sheet.cssRules); } catch { /* 跨域忽略 */ }
    }
    return flags;
  });
  check("pre webkit 滚动条 5px + thumb:hover 加深步规则（两面板分组）", webkitRule.bar && webkitRule.deepen, JSON.stringify(webkitRule));

  // stats cmd-pop + 镜像相等
  await page.fill(".stats-input-text", "/");
  await page.waitForSelector(".stats-cmd-pop", { timeout: 5000 });
  const statsCmd = await page.evaluate(() => {
    const pop = document.querySelector(".stats-cmd-pop");
    const capsule = document.querySelector(".stats-chat-input");
    const footer = document.querySelector(".stats-chat-footer");
    const item = pop.querySelector(".stats-cmd-item");
    const name = pop.querySelector(".stats-cmd-name");
    const desc = pop.querySelector(".stats-cmd-desc");
    const ps = getComputedStyle(pop);
    return {
      alignDelta: pop.getBoundingClientRect().left - capsule.getBoundingClientRect().left,
      footer18: pop.getBoundingClientRect().left - footer.getBoundingClientRect().left,
      bg: ps.backgroundColor,
      blur: ps.backdropFilter,
      radius: ps.borderRadius,
      border: ps.borderTopWidth + " " + ps.borderTopColor,
      itemPad: getComputedStyle(item).padding,
      itemRadius: getComputedStyle(item).borderRadius,
      itemFont: getComputedStyle(item).fontSize,
      itemAlign: getComputedStyle(item).alignItems,
      nameFont: getComputedStyle(name).fontSize + "/" + getComputedStyle(name).fontWeight,
      nameColor: getComputedStyle(name).color,
      descFont: getComputedStyle(desc).fontSize,
      descColor: getComputedStyle(desc).color,
    };
  });
  check("stats cmd-pop 左缘对齐胶囊壳（Δ=0）", Math.abs(statsCmd.alignDelta) < 0.5, `Δ=${statsCmd.alignDelta}px`);
  check("stats cmd-pop 左缘 = footer 侧内距 18px", Math.abs(statsCmd.footer18 - 18) < 0.5, `${statsCmd.footer18}px`);

  // 镜像相等（收编单源的构造性证据）
  const mirror = [
    ["底色/blur", `${copiCmd.bg}|${copiCmd.blur}`, `${statsCmd.bg}|${statsCmd.blur}`],
    ["圆角/边框", `${copiCmd.radius}/${copiCmd.border}`, `${statsCmd.radius}/${statsCmd.border}`],
    ["item pad/radius/字/对齐", `${copiCmd.itemPad}/${copiCmd.itemRadius}/${copiCmd.itemFont}/${copiCmd.itemAlign}`, `${statsCmd.itemPad}/${statsCmd.itemRadius}/${statsCmd.itemFont}/${statsCmd.itemAlign}`],
    ["name 字/色", `${copiCmd.nameFont}/${copiCmd.nameColor}`, `${statsCmd.nameFont}/${statsCmd.nameColor}`],
    ["desc 字/色", `${copiCmd.descFont}/${copiCmd.descColor}`, `${statsCmd.descFont}/${statsCmd.descColor}`],
  ];
  for (const [name, a, b] of mirror) check(`镜像相等 · cmd-pop ${name}`, a === b, `${a} vs ${b}`);

  // 暗色 cmd-pop 底色级联（弹层保持打开切主题）
  const darkBg = await page.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "dark");
    const pop = document.querySelector(".stats-cmd-pop");
    return getComputedStyle(pop).backgroundColor;
  });
  check("暗色 cmd-pop 底 0.55 深色版", darkBg === "rgba(32, 33, 38, 0.55)", darkBg);

  // 暗色下镜像 + stats header-actions gap（暗态一并取）
  const statsDark = await page.evaluate(() => {
    const actions = document.querySelector(".stats-chat-header-actions");
    return { actionsGap: getComputedStyle(actions).gap };
  });
  check("stats header-actions gap 6px（两面板统一）", statsDark.actionsGap === "6px" && statsDark.actionsGap === copiMisc.actionsGap, statsDark.actionsGap);
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  await page.waitForTimeout(200);

  // stats 发送钮焦点态（填非斜杠文本：联想弹层关闭 + send enabled，Tab 链干净）
  await page.fill(".stats-input-text", "测试");
  await page.focus(".stats-input-text");
  await page.keyboard.press("Tab");
  const statsSendFocus = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return `${el.className.split(" ")[0]}|${cs.outlineStyle}|${cs.outlineWidth}`;
  });
  check("stats 发送钮 Tab 焦点描边", statsSendFocus.startsWith("stats-send|") && statsSendFocus.includes("solid") && statsSendFocus.includes("2px"), statsSendFocus);

  // 焦点态规则存在性（Tab 链不可达的折叠钮/弹层选项/编辑区删除钮——样式表扫描，
  // 照票 09 先例：规则在样式表内生效 + 同规格规则已由 Tab 链实证）
  const ruleHits = await page.evaluate(() => {
    const wanted = [
      ".copilot-collapse:focus-visible",
      ".stats-chat-close-btn:focus-visible",
      ".copilot-hints-item:focus-visible",
      ".copilot-cmd-item:focus-visible",
      ".stats-cmd-item:focus-visible",
      ".copilot-proposal-trace-toggle:focus-visible",
      ".copilot-edit-del:focus-visible",
      ".stats-review-bar-exit:focus-visible",
      ".stats-facts-save:focus-visible",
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
  check("焦点态规则 9 类全在样式表生效", ruleHits.missing.length === 0, ruleHits.missing.length ? `缺:${ruleHits.missing.join(",")}` : `${ruleHits.found.length}/9`);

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
