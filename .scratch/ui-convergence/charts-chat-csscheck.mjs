/**
 * 票 08 图表归位与聊天公共样式抽取——一次性计算样式抽查（自动侧证据，非长期资产）。
 *
 * 目的：图表四族类规则迁入 styles/charts.css、两聊天面板公共规则迁入
 *   styles/chat-common.css 后，断言「规则真生效 + 覆写关系不变 + 两面板计算样式
 *   镜像相等」：
 *   - 图表：每日趋势（duo 高特异度覆写 min-height 264 仍胜出=级联等价关键证据）、
 *     健康雷达、HBars（播种 2 条完成待办后按优先级卡 live）、热力图（阈值内
 *     可能空态→live 缺则注入）、tooltip frost + 捕获态 backdrop:none 覆盖
 *   - 聊天：copilot 逐面断言（面板底/header/feed/footer/胶囊/发送钮/气泡/md/
 *     流式光标）；统计问答面板播种历史消息（POST /api/stats/messages）后
 *     user/assistant 气泡与 md live 断言；两面板共享面逐对镜像相等
 *     （=「同规格由构造保证」的直接证据）；暗色套级联抽查
 *
 * 断言口径全部取计算样式值（改前改后同值即零视觉变化的构造性证据）：
 * HEAD 基线先跑绿，迁移后复跑全绿 = 前后等价。
 *
 * 形态照票 06/07 csscheck：无 reload 后端（CLARA_DATA_DIR 临时库）+ vite dev
 * 1420 + Playwright Chromium headless。跑完自动关停。用法：
 *   PATH="/c/IDE/miniconda3/envs/clara:$PATH" node .scratch/ui-convergence/charts-chat-csscheck.mjs
 */
/* global console, process, setTimeout */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const APP_URL = "http://localhost:1420";
const BACKEND_URL = "http://127.0.0.1:8000";

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? " — " + detail : ""}`);
};

function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  const poll = async () => {
    for (;;) {
      try {
        if ((await fetch(url)).ok) return;
      } catch {
        /* 未就绪，继续轮询 */
      }
      if (Date.now() > deadline) throw new Error("等待超时: " + url);
      await new Promise((r) => setTimeout(r, 400));
    }
  };
  return poll();
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-chartcheck-"));
  const backend = spawn(
    "python",
    ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"],
    { cwd: path.join(REPO, "backend"), env: { ...process.env, CLARA_DATA_DIR: dataDir }, stdio: ["ignore", "pipe", "pipe"] },
  );
  const vite = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--port", "1420", "--strictPort"], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let pageErrors = 0;
  try {
    await waitForHttp(BACKEND_URL + "/api/health", 60_000);
    await fetch(BACKEND_URL + "/api/onboarding/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true }),
    });
    // 播种：2 条完成待办（按优先级 HBars live）+ 统计问答历史 2 条（气泡/md live）
    for (const title of ["抽查任务甲", "抽查任务乙"]) {
      const t = await (await fetch(BACKEND_URL + "/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, priority: 1 }),
      })).json();
      await fetch(`${BACKEND_URL}/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: true }),
      });
    }
    await fetch(BACKEND_URL + "/api/stats/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "user", content: "上周完成情况如何？" }),
    });
    await fetch(BACKEND_URL + "/api/stats/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "assistant",
        content: "## 小结\n\n**完成不错**，高优 2 项全清。`代码` 走查：\n\n- 完成率 100%\n- 零拖延\n\n> 引言块",
      }),
    });
    await waitForHttp(APP_URL + "/", 30_000);

    const browser = await chromium.launch({ headless: true });
    const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
    page.on("pageerror", (e) => {
      pageErrors++;
      console.log("  [页面错误] " + e.message);
    });
    await page.goto(APP_URL);
    await page.waitForSelector(".schedule-quick-add", { timeout: 15_000 });
    await page.waitForTimeout(800); // 外壳拉取沉淀

    const cs = (sel, root = document) => getComputedStyle((root).querySelector(sel));

    // —— 面 1：日程助手（schedule 视图默认可见）——
    const copi = await page.evaluate(() => {
      const panel = document.querySelector(".copilot");
      const header = document.querySelector(".copilot-header");
      const title = document.querySelector(".copilot-title-text");
      const collapse = document.querySelector(".copilot-collapse");
      const feed = document.querySelector(".copilot-feed");
      const footer = document.querySelector(".copilot-footer");
      const input = document.querySelector(".copilot-input");
      const inputText = document.querySelector(".copilot-input-text");
      const send = document.querySelector(".copilot-send");
      if (!panel || !header || !feed || !footer || !input || !send) return null;
      return {
        panelBg: getComputedStyle(panel).backgroundColor,
        panelDisp: getComputedStyle(panel).display + "/" + getComputedStyle(panel).flexDirection,
        headPad: getComputedStyle(header).padding,
        headBorder: getComputedStyle(header).borderBottomWidth + " " + getComputedStyle(header).borderBottomColor,
        titleFont: getComputedStyle(title).fontSize + "/" + getComputedStyle(title).fontWeight,
        collapseSize: getComputedStyle(collapse).width + "×" + getComputedStyle(collapse).height,
        collapseRadius: getComputedStyle(collapse).borderRadius,
        feedGap: getComputedStyle(feed).gap,
        feedPad: getComputedStyle(feed).padding,
        feedScroll: getComputedStyle(feed).overflowY,
        feedSbw: getComputedStyle(feed).scrollbarWidth,
        footPos: getComputedStyle(footer).position,
        footPad: getComputedStyle(footer).padding,
        footBg: getComputedStyle(footer).backgroundColor,
        inputRadius: getComputedStyle(input).borderRadius,
        inputBorder: getComputedStyle(input).borderTopWidth,
        inputBg: getComputedStyle(input).backgroundColor,
        inputH: getComputedStyle(input).height,
        textFont: getComputedStyle(inputText).fontSize,
        textPh: getComputedStyle(inputText, "::placeholder").color,
        sendSize: getComputedStyle(send).width + "×" + getComputedStyle(send).height,
        sendRadius: getComputedStyle(send).borderRadius,
        sendBg: getComputedStyle(send).backgroundColor,
      };
    });
    if (!copi) throw new Error("日程助手面板元素（.copilot/.copilot-feed/.copilot-input 等）缺失");
    check("copilot 面板底 flex 列 + --glass-panel", copi.panelDisp === "flex/column" && copi.panelBg === "rgba(255, 255, 255, 0.62)", `${copi.panelDisp} | ${copi.panelBg}`);
    check("copilot 头 pad 18/24 + 底线 1px --footer-line", copi.headPad === "18px 24px" && copi.headBorder === "1px rgb(240, 240, 243)", `${copi.headPad} | ${copi.headBorder}`);
    check("copilot 标题 15px/600", copi.titleFont === "15px/600", copi.titleFont);
    check("copilot 折叠钮 28×28 圆角 8", copi.collapseSize === "28px×28px" && copi.collapseRadius === "8px", `${copi.collapseSize}/${copi.collapseRadius}`);
    check("copilot 消息流 gap 14 pad 18 内滚 + 细滚动条", copi.feedGap === "14px" && copi.feedPad === "18px" && copi.feedScroll === "auto" && copi.feedSbw === "thin", `${copi.feedGap}|${copi.feedPad}|${copi.feedScroll}|${copi.feedSbw}`);
    check("copilot 底舱 relative pad 14/18/18 + 玻底", copi.footPos === "relative" && copi.footPad === "14px 18px 18px" && copi.footBg === "rgba(255, 255, 255, 0.62)", `${copi.footPos}|${copi.footPad}|${copi.footBg}`);
    check("copilot 胶囊 圆角 12 边 1px 玻底 44 高", copi.inputRadius === "12px" && copi.inputBorder === "1px" && copi.inputBg === "rgba(255, 255, 255, 0.5)" && copi.inputH === "44px", `${copi.inputRadius}/${copi.inputBorder}/${copi.inputBg}/${copi.inputH}`);
    check("copilot 输入内芯 13px + placeholder 灰", copi.textFont === "13px" && copi.textPh === "rgb(156, 163, 175)", `${copi.textFont}/${copi.textPh}`);
    check("copilot 发送钮 32×32 圆角 8（空输入 disabled = badge-bg 底）", copi.sendSize === "32px×32px" && copi.sendRadius === "8px" && copi.sendBg === "rgb(226, 226, 231)", `${copi.sendSize}/${copi.sendRadius}/${copi.sendBg}`);

    // copilot 气泡 / md / 流式光标：DOM 注入（无 LLM 隔离环境不可达，注入测真实级联）
    const copiBub = await page.evaluate(() => {
      const feed = document.querySelector(".copilot-feed");
      const mk = (cls, html) => {
        const el = document.createElement("div");
        el.className = cls;
        el.innerHTML = html;
        feed.appendChild(el);
        return el;
      };
      const user = mk("copilot-msg user", '<div class="copilot-bubble">用户消息</div>');
      const asst = mk("copilot-msg assistant", '<div class="copilot-bubble"><div class="copilot-md"><h2>节</h2><p>段</p><strong>重</strong><code>c</code><pre><code>x</code></pre><blockquote>引</blockquote></div></div>');
      const stream = mk("copilot-msg assistant", '<div class="copilot-bubble streaming">流</div>');
      const send = document.createElement("div");
      send.className = "copilot-send";
      feed.appendChild(send);
      const ub = user.querySelector(".copilot-bubble");
      const ab = asst.querySelector(".copilot-bubble");
      const md = asst.querySelector(".copilot-md");
      const out = {
        msgGap: getComputedStyle(user).rowGap,
        userBg: getComputedStyle(ub).backgroundColor,
        userColor: getComputedStyle(ub).color,
        userCorner: getComputedStyle(ub).borderBottomRightRadius,
        bubbleMaxW: getComputedStyle(ub).maxWidth,
        asstBg: getComputedStyle(ab).backgroundColor,
        asstCorner: getComputedStyle(ab).borderBottomLeftRadius,
        asstShadow: getComputedStyle(ab).boxShadow !== "none",
        mdP: getComputedStyle(md.querySelector("p")).margin,
        mdStrong: getComputedStyle(md.querySelector("strong")).color,
        mdCode: getComputedStyle(md.querySelector("code")).backgroundColor,
        mdPre: getComputedStyle(md.querySelector("pre")).padding + "/" + getComputedStyle(md.querySelector("pre")).borderRadius,
        mdQuote: getComputedStyle(md.querySelector("blockquote")).borderLeftWidth,
        mdH2: getComputedStyle(md.querySelector("h2")).fontSize,
        curContent: getComputedStyle(stream.querySelector(".copilot-bubble"), "::after").content,
        curDur: getComputedStyle(stream.querySelector(".copilot-bubble"), "::after").animationDuration,
        curIter: getComputedStyle(stream.querySelector(".copilot-bubble"), "::after").animationIterationCount,
        sendBgEnabled: getComputedStyle(send).backgroundColor,
      };
      [user, asst, stream, send].forEach((el) => el.remove());
      return out;
    });
    check("copilot 消息容器 gap 8px（残则声明仍生效）", copiBub.msgGap === "8px", copiBub.msgGap);
    check("copilot user 气泡 accent 浅底深字右下 4 圆角", copiBub.userBg === "rgb(224, 231, 255)" && copiBub.userColor === "rgb(79, 70, 229)" && copiBub.userCorner === "4px", `${copiBub.userBg}/${copiBub.userColor}/${copiBub.userCorner}`);
    check("copilot 气泡 max-width 86%", copiBub.bubbleMaxW === "86%", copiBub.bubbleMaxW);
    check("copilot assistant 气泡玻璃卡左下 4 圆角 + rim", copiBub.asstBg === "rgba(255, 255, 255, 0.72)" && copiBub.asstCorner === "4px" && copiBub.asstShadow, `${copiBub.asstBg}/${copiBub.asstCorner}`);
    check("copilot md p 6px 强调色 代码灰底 pre 10/12/8 引 3px 节 14.5px", copiBub.mdP === "6px 0px" && copiBub.mdStrong === "rgb(79, 70, 229)" && copiBub.mdCode === "rgba(17, 24, 39, 0.06)" && copiBub.mdPre === "10px 12px/8px" && copiBub.mdQuote === "3px" && copiBub.mdH2 === "14.5px", `${copiBub.mdP}|${copiBub.mdStrong}|${copiBub.mdPre}|${copiBub.mdH2}`);
    check("copilot 流式光标 ▍ 1s 无限闪", copiBub.curContent === '"▍"' && copiBub.curDur === "1s" && copiBub.curIter === "infinite", `${copiBub.curContent}/${copiBub.curDur}/${copiBub.curIter}`);
    check("copilot 发送钮可用态 accent 底（注入非 disabled）", copiBub.sendBgEnabled === "rgb(99, 102, 241)", copiBub.sendBgEnabled);

    // —— 面 2：统计报告页（图表四族 + 统计问答面板）——
    await page.locator(".sidebar-nav-item").filter({ hasText: "统计报告" }).click();
    await page.waitForSelector(".report-body-inner", { timeout: 15_000 });
    await page.waitForSelector(".stats-chat-panel .stats-bubble", { timeout: 8000 });
    await page.waitForTimeout(500);

    const trend = await page.evaluate(() => {
      const el = document.querySelector(".multi-line-trend");
      if (!el) return null;
      const s = getComputedStyle(el);
      return {
        disp: s.display + "/" + s.flexDirection + "/" + s.alignItems,
        pos: s.position,
        gap: s.gap,
        minH: s.minHeight,
        grow: s.flexGrow,
        just: s.justifyContent,
        inDuo: !!el.closest(".report-duo > section:first-child"),
      };
    });
    if (!trend) throw new Error("每日趋势（.multi-line-trend）未渲染");
    check("折线容器 flex 列居中 gap 12 relative", trend.disp === "flex/column/center" && trend.pos === "relative" && trend.gap === "12px", `${trend.disp}|${trend.pos}|${trend.gap}`);
    check("折线 duo 覆写仍胜出 min-height 264 + flex 1（级联等价关键证据）", trend.inDuo && trend.minH === "264px" && trend.grow === "1" && trend.just === "space-between", `${trend.minH}/${trend.grow}/${trend.just}`);

    const radar = await page.evaluate(() => {
      const el = document.querySelector(".health-radar");
      if (!el) return null;
      const s = getComputedStyle(el);
      return { disp: s.display + "/" + s.flexDirection + "/" + s.alignItems, gap: s.gap, pad: s.padding };
    });
    if (!radar) throw new Error("健康度雷达（.health-radar）未渲染");
    check("雷达容器 flex 列居中 gap 10 pad 4/0", radar.disp === "flex/column/center" && radar.gap === "10px" && radar.pad === "4px 0px", `${radar.disp}|${radar.gap}|${radar.pad}`);

    // 热力图与 tooltip/捕获态：live 缺则注入（阈值内可能空态）；注入测真实级联
    const heat = await page.evaluate(() => {
      const clean = [];
      const inject = (html, parent) => {
        const el = document.createElement("div");
        el.innerHTML = html;
        parent.appendChild(el);
        clean.push(el);
        return el;
      };
      const body = document.body;
      let hm = document.querySelector(".habit-heatmap");
      let injected = false;
      if (!hm) {
        hm = inject('<div class="habit-heatmap"><canvas></canvas><div class="habit-heatmap-tip">20~22 点 · 3 次</div></div>', body).firstChild;
        injected = true;
      }
      const tip = inject('<div class="multi-line-tooltip"><div class="multi-line-tooltip-date">12-01</div><div class="multi-line-tooltip-row"><span class="multi-line-tooltip-dot c1"></span>完成待办：3</div></div>', body).firstChild;
      const captured = inject('<div class="report-capturing"><div class="report-body-inner"><div class="multi-line-tooltip">x</div></div></div>', body).firstChild;
      const hms = getComputedStyle(hm);
      const tipS = getComputedStyle(tip);
      const capTip = captured.querySelector(".multi-line-tooltip");
      const out = {
        hmDisp: hms.display + "/" + hms.flexDirection + "/" + hms.alignItems,
        hmGap: hms.gap,
        tipPos: tipS.position,
        tipBg: tipS.backgroundColor,
        tipBlur: tipS.backdropFilter,
        tipRadius: tipS.borderRadius,
        tipZ: tipS.zIndex,
        capBlur: getComputedStyle(capTip).backdropFilter,
        injected,
      };
      clean.forEach((el) => el.remove());
      return out;
    });
    check("热力图容器 flex 列居中 gap 10" + (heat.injected ? "（阈值空态→注入）" : "（live）"), heat.hmDisp === "flex/column/center" && heat.hmGap === "10px", `${heat.hmDisp}|${heat.hmGap}`);
    check("图表 tooltip frost 弹层底 + blur(20px) 圆角 8 z10", heat.tipPos === "absolute" && heat.tipBg === "rgba(255, 255, 255, 0.78)" && heat.tipBlur === "blur(20px) saturate(1.5)" && heat.tipRadius === "8px" && heat.tipZ === "10", `${heat.tipBg}|${heat.tipBlur}`);
    check("捕获态 backdrop:none !important 覆盖仍胜出", heat.capBlur === "none", heat.capBlur);

    const hbars = await page.evaluate(() => {
      const live = document.querySelector(".hbars");
      // live 行（按优先级卡）：行内 inline color（高 = var(--danger)）；另注入裸
      // .hbars 断 CSS 默认填充色（无 inline 时 accent 0.85）
      const bare = document.createElement("div");
      bare.className = "hbars";
      bare.innerHTML = '<div class="hbar-row"><span class="hbar-label">高</span><div class="hbar-track"><div class="hbar-fill"></div></div><span class="hbar-value">2</span></div>';
      document.body.appendChild(bare);
      const root = live || bare;
      const row = root.querySelector(".hbar-row");
      const track = root.querySelector(".hbar-track");
      const fill = root.querySelector(".hbar-fill");
      const val = root.querySelector(".hbar-value");
      const rs = getComputedStyle(row);
      const ts = getComputedStyle(track);
      const fs = getComputedStyle(fill);
      const out = {
        live: !!live,
        rowDisp: rs.display + "/" + rs.alignItems,
        rowGap: rs.gap,
        trackH: ts.height,
        trackRadius: ts.borderRadius,
        trackBg: ts.backgroundColor,
        liveFillBg: live ? getComputedStyle(live.querySelector(".hbar-fill")).backgroundColor : null,
        bareFillBg: getComputedStyle(bare.querySelector(".hbar-fill")).backgroundColor,
        fillOp: getComputedStyle(bare.querySelector(".hbar-fill")).opacity,
        valNum: getComputedStyle(val).fontVariantNumeric,
      };
      bare.remove();
      return out;
    });
    check("HBars 行 flex 居中 gap 8" + (hbars.live ? "（live）" : "（注入）"), hbars.rowDisp === "flex/center" && hbars.rowGap === "8px", `${hbars.rowDisp}|${hbars.rowGap}`);
    check("HBars 轨 8px 圆角 999 灰底 + 值 tabular", hbars.trackH === "8px" && hbars.trackRadius === "999px" && hbars.trackBg === "rgba(17, 24, 39, 0.06)" && hbars.valNum === "tabular-nums", `${hbars.trackH}/${hbars.trackBg}`);
    check("HBars 默认填充 accent 0.85（注入裸行）；live 首行 inline 优先级色", hbars.bareFillBg === "rgb(99, 102, 241)" && hbars.fillOp === "0.85" && (hbars.liveFillBg === null || hbars.liveFillBg === "rgb(239, 68, 68)"), `${hbars.bareFillBg}/${hbars.fillOp}|live=${hbars.liveFillBg}`);

    // 统计问答面板：播种消息 live 断言 + 与 copilot 镜像相等
    const stat = await page.evaluate(() => {
      const panel = document.querySelector(".stats-chat-panel");
      const header = document.querySelector(".stats-chat-header");
      const close = document.querySelector(".stats-chat-close-btn");
      const feed = document.querySelector(".stats-chat-feed");
      const footer = document.querySelector(".stats-chat-footer");
      const input = document.querySelector(".stats-chat-input");
      const inputText = document.querySelector(".stats-input-text");
      const send = document.querySelector(".stats-send");
      const userB = document.querySelector(".stats-msg.user .stats-bubble");
      const asstB = document.querySelector(".stats-msg.assistant .stats-bubble");
      const md = document.querySelector(".stats-md");
      if (!panel || !header || !feed || !footer || !input || !send || !userB || !asstB || !md) return null;
      return {
        msgGap: getComputedStyle(document.querySelector(".stats-msg")).rowGap,
        panelBg: getComputedStyle(panel).backgroundColor,
        panelDisp: getComputedStyle(panel).display + "/" + getComputedStyle(panel).flexDirection,
        panelBorderL: getComputedStyle(panel).borderLeftWidth,
        headPad: getComputedStyle(header).padding,
        headBorder: getComputedStyle(header).borderBottomWidth + " " + getComputedStyle(header).borderBottomColor,
        closeSize: getComputedStyle(close).width + "×" + getComputedStyle(close).height,
        closeRadius: getComputedStyle(close).borderRadius,
        feedGap: getComputedStyle(feed).gap,
        feedPad: getComputedStyle(feed).padding,
        feedSbw: getComputedStyle(feed).scrollbarWidth,
        footPos: getComputedStyle(footer).position,
        footPad: getComputedStyle(footer).padding,
        footBg: getComputedStyle(footer).backgroundColor,
        inputRadius: getComputedStyle(input).borderRadius,
        inputBorder: getComputedStyle(input).borderTopWidth,
        inputBg: getComputedStyle(input).backgroundColor,
        textMinH: getComputedStyle(inputText).minHeight,
        textMaxH: getComputedStyle(inputText).maxHeight,
        textResize: getComputedStyle(inputText).resize,
        sendSize: getComputedStyle(send).width + "×" + getComputedStyle(send).height,
        sendRadius: getComputedStyle(send).borderRadius,
        sendBg: getComputedStyle(send).backgroundColor,
        userBg: getComputedStyle(userB).backgroundColor,
        userColor: getComputedStyle(userB).color,
        userCorner: getComputedStyle(userB).borderBottomRightRadius,
        bubbleMaxW: getComputedStyle(userB).maxWidth,
        asstBg: getComputedStyle(asstB).backgroundColor,
        asstCorner: getComputedStyle(asstB).borderBottomLeftRadius,
        mdP: getComputedStyle(md.querySelector("p")).margin,
        mdStrong: getComputedStyle(md.querySelector("strong")).color,
        mdH2: getComputedStyle(md.querySelector("h2")).fontSize,
      };
    });
    if (!stat) throw new Error("统计问答面板元素或播种消息（.stats-bubble/.stats-md）缺失");
    check("stats 面板底 flex 列 玻底 + 左缝 1px（面板残则仍生效）", stat.panelDisp === "flex/column" && stat.panelBg === "rgba(255, 255, 255, 0.62)" && stat.panelBorderL === "1px", `${stat.panelDisp}|${stat.panelBorderL}`);
    check("stats 消息容器 gap normal（未被共享基座带入 copilot 差异）", stat.msgGap === "normal", stat.msgGap);
    check("stats 播种 user 气泡 = copilot 同款", stat.userBg === "rgb(224, 231, 255)" && stat.userColor === "rgb(79, 70, 229)" && stat.userCorner === "4px" && stat.bubbleMaxW === "86%", `${stat.userBg}/${stat.userCorner}`);
    check("stats 播种 assistant 气泡玻璃卡左下 4 圆角", stat.asstBg === "rgba(255, 255, 255, 0.72)" && stat.asstCorner === "4px", `${stat.asstBg}/${stat.asstCorner}`);
    check("stats md live p 6px 强调色 节 14.5px", stat.mdP === "6px 0px" && stat.mdStrong === "rgb(79, 70, 229)" && stat.mdH2 === "14.5px", `${stat.mdP}|${stat.mdStrong}|${stat.mdH2}`);
    check("stats 输入内芯 textarea 残则 32~120 不可拉伸", stat.textMinH === "32px" && stat.textMaxH === "120px" && stat.textResize === "none", `${stat.textMinH}~${stat.textMaxH}/${stat.textResize}`);

    // 镜像相等（票面验收 2 的直接证据）：共享规格逐对断同值
    const mirror = [
      ["面板底", copi.panelBg, stat.panelBg],
      ["头部 pad", copi.headPad, stat.headPad],
      ["头部底线", copi.headBorder, stat.headBorder],
      ["折叠钮", copi.collapseSize + "/" + copi.collapseRadius, stat.closeSize + "/" + stat.closeRadius],
      ["消息流 gap/pad/滚动条", `${copi.feedGap}/${copi.feedPad}/${copi.feedSbw}`, `${stat.feedGap}/${stat.feedPad}/${stat.feedSbw}`],
      ["底舱 pos/pad/底色", `${copi.footPos}/${copi.footPad}/${copi.footBg}`, `${stat.footPos}/${stat.footPad}/${stat.footBg}`],
      ["胶囊 圆角/边/底", `${copi.inputRadius}/${copi.inputBorder}/${copi.inputBg}`, `${stat.inputRadius}/${stat.inputBorder}/${stat.inputBg}`],
      ["发送钮 尺寸/圆角/底色", `${copi.sendSize}/${copi.sendRadius}/${copi.sendBg}`, `${stat.sendSize}/${stat.sendRadius}/${stat.sendBg}`],
      ["user 气泡 底/字/角", `${copiBub.userBg}/${copiBub.userColor}/${copiBub.userCorner}`, `${stat.userBg}/${stat.userColor}/${stat.userCorner}`],
      ["assistant 气泡 底/角", `${copiBub.asstBg}/${copiBub.asstCorner}`, `${stat.asstBg}/${stat.asstCorner}`],
      ["md p/strong", `${copiBub.mdP}/${copiBub.mdStrong}`, `${stat.mdP}/${stat.mdStrong}`],
    ];
    for (const [name, a, b] of mirror) {
      check(`镜像相等 · ${name}`, a === b, `${a} vs ${b}`);
    }

    // 暗色套级联抽查（统计页就地切）
    const dark = await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      const userB = document.querySelector(".stats-msg.user .stats-bubble");
      const asstB = document.querySelector(".stats-msg.assistant .stats-bubble");
      const panel = document.querySelector(".stats-chat-panel");
      return {
        userBg: getComputedStyle(userB).backgroundColor,
        asstBg: getComputedStyle(asstB).backgroundColor,
        panelBg: getComputedStyle(panel).backgroundColor,
      };
    });
    check("暗色 user 气泡 = 暗套 accent-softer", dark.userBg === "rgba(99, 102, 241, 0.18)", dark.userBg);
    check("暗色 assistant 气泡 = 暗套 glass-card", dark.asstBg === "rgba(41, 42, 48, 0.62)", dark.asstBg);
    check("暗色面板底 = 暗套 glass-panel", dark.panelBg === "rgba(32, 33, 38, 0.52)", dark.panelBg);
    await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

    await browser.close();
  } finally {
    backend.kill();
    vite.kill();
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n抽查结果：${results.length - failed}/${results.length} 通过；页面错误 ${pageErrors} 起`);
  if (failed || pageErrors) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
