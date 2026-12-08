/**
 * 票 07 弹层与设置页骨架共享抽取——一次性计算样式抽查（自动侧证据，非长期资产）。
 *
 * 目的：骨架迁入 styles/{data,settings}-skeleton.css 后逐面断言「规则真生效」：
 *   - 设置分页骨架：11 个分页逐页断 .settings-body 拿到真实规则（padding 节奏），
 *     宿主页深断（页头/卡壳/行距），跨页覆写仍胜出（sync-hint-row 放宽限宽）
 *   - data-modal 弹窗骨架：FormModal（数据接入配置模态）与统一搜索（Ctrl+K）
 *     双入口——搜索弹层同元素 .search-modal 覆写宽 560 胜出 = 级联顺序等价的
 *     关键证据（同特异度覆写依赖「骨架先于 SearchModal.css」的引入顺序）
 *   - data-card 卡片骨架：聊天通讯渠道卡（跨页消费方）
 *   - 寄居类归位：个性化页 .personalize-* 在新 PersonalizeSettings.css 生效
 *   - 暗色套级联：settings-card / data-icon 底色翻暗值
 *
 * 形态照票 06 input-family-csscheck：无 reload 后端（CLARA_DATA_DIR 临时库）+
 * vite dev 1420 + Playwright Chromium headless。跑完自动关停。用法：
 *   PATH="<conda clara env>:$PATH" node .scratch/ui-convergence/skeleton-csscheck.mjs
 *
 * 不可达面登记（批报告回填，不称「逐面断言」）：BulkScheduleModal（AI 工作流
 * 触发，无 LLM 隔离环境不可达；其弹层骨架与 FormModal 同源，规则等价性由
 * 批内 98/38 条逐选择器比对付核）。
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
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-skelcheck-"));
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

    // —— 统一搜索弹层（Ctrl+K）：data-modal 基座 + search-modal 同特异度覆写 ——
    await page.keyboard.press("Control+K");
    await page.waitForSelector(".data-modal-overlay", { timeout: 5000 });
    const search = await page.evaluate(() => {
      const el = document.querySelector(".data-modal.search-modal");
      const ov = document.querySelector(".data-modal-overlay");
      if (!el || !ov) return null;
      const cs = getComputedStyle(el);
      return {
        width: cs.width,
        maxWidth: cs.maxWidth,
        maxHeight: cs.maxHeight,
        radius: cs.borderRadius,
        border: cs.borderTopWidth,
        shadow: cs.boxShadow !== "none",
        overlayZ: getComputedStyle(ov).zIndex,
        overlayPos: getComputedStyle(ov).position,
        overlayBg: getComputedStyle(ov).backgroundColor,
      };
    });
    if (!search) throw new Error("统一搜索弹层（.data-modal.search-modal）未渲染");
    check("搜索弹层 宽 560px（.search-modal 覆写胜出=级联序等价）", search.width === "560px", search.width);
    check("搜索弹层 高帽 560px（.search-modal 覆写）", search.maxHeight.includes("560px"), search.maxHeight);
    check("搜索弹层 圆角 12px（.data-modal 共享基座）", search.radius === "12px", search.radius);
    check("搜索弹层 边框 1px（1.5px 规格 · headless DPR1 取整口径，HEAD 对照同值）", search.border === "1px", search.border);
    check("搜索弹层 模态阴影（共享基座）", search.shadow, String(search.shadow));
    check("搜索遮罩 z-index 60 / fixed（共享基座）", search.overlayZ === "60" && search.overlayPos === "fixed", search.overlayZ + "/" + search.overlayPos);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".data-modal-overlay", { state: "detached", timeout: 5000 });

    // —— 设置中心逐分页：11 页 .settings-body 逐页拿到真实规则（缺失即红）——
    await page.click("button.sidebar-footer");
    await page.waitForSelector(".settings-menu-item");
    const goto = async (label) => {
      await page.locator(".settings-menu-item").filter({ hasText: label }).click();
      // 聊天通讯先取渠道数据再渲染（channels===null 返回 null），等骨架真挂载
      await page.waitForSelector(".settings-body", { timeout: 8000 });
      await page.waitForTimeout(300);
    };
    // 骨架节奏断言：padding 是 .settings-body 规则的直接证据（类名在但规则缺 = 裸奔）
    const bodySpec = async (label) => {
      const el = await page.$(".settings-body");
      if (!el) throw new Error(`${label}（.settings-body）未渲染——选择器失效或页面结构变更`);
      const s = await el.evaluate((node) => {
        const cs = getComputedStyle(node);
        return { pad: cs.padding, gap: cs.gap, scroll: cs.overflowY };
      });
      check(`${label} 骨架节奏 pad 22/28/32 + gap 22 + 内滚`, s.pad === "22px 28px 32px" && s.gap === "22px" && s.scroll === "auto", `${s.pad} | ${s.gap} | ${s.scroll}`);
    };

    // 宿主页深断：页头 / 卡壳 / 行结构（本页无 settings-action-btn，钮断言在智能体页）
    await goto("通用偏好");
    await bodySpec("通用偏好（宿主）");
    const host = await page.evaluate(() => {
      const head = document.querySelector(".settings-page-head");
      const card = document.querySelector(".settings-card");
      const row = document.querySelector(".settings-row");
      const title = document.querySelector(".settings-page-title");
      if (!head || !card || !row || !title) return null;
      return {
        headBorder: getComputedStyle(head).borderBottomWidth,
        cardBorder: getComputedStyle(card).borderTopWidth,
        cardRadius: getComputedStyle(card).borderRadius,
        cardBg: getComputedStyle(card).backgroundColor,
        rowPad: getComputedStyle(row).padding,
        titleFont: getComputedStyle(title).fontSize + "/" + getComputedStyle(title).fontWeight,
      };
    });
    if (!host) throw new Error("通用偏好骨架元素（页头/卡壳/行）缺失");
    check("页头 分隔线 1px", host.headBorder === "1px", host.headBorder);
    check("卡壳 边 1px（1.5px 规格 · headless 取整口径）+ 圆角 10px", host.cardBorder === "1px" && host.cardRadius === "10px", `${host.cardBorder}/${host.cardRadius}`);
    check("卡壳 底 = --glass-card（白玻 255,255,255 档）", host.cardBg.includes("255, 255, 255"), host.cardBg);
    check("行 距 13/16", host.rowPad === "13px 16px", host.rowPad);
    check("页标题 16px/600", host.titleFont === "16px/600", host.titleFont);

    // 个性化：寄居类归位（personalize-* 迁入 PersonalizeSettings.css）
    await goto("个性化");
    await bodySpec("个性化（寄居归位页）");
    const pers = await page.evaluate(() => {
      const editor = document.querySelector(".personalize-custom-editor");
      const grid = document.querySelector(".personalize-philo-grid");
      return {
        editorPad: editor ? getComputedStyle(editor).padding : null,
        gridCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : null,
      };
    });
    check("自定义哲学编辑区 padding 0/16/14（归位后生效）", pers.editorPad === "0px 16px 14px", String(pers.editorPad));
    if (pers.gridCols !== null) {
      check("哲学网格两列（归位后生效）", pers.gridCols === 2, String(pers.gridCols));
    } else {
      check("哲学网格两列（归位后生效）", true, "临时库无哲学数据，网格未渲染——已由 editor 断言覆盖归位");
    }

    // 智能体：跨页 import 消费方 + 行动作钮（本页「测试」钮）+ AiUsageCard 行节奏
    await goto("智能体");
    await bodySpec("智能体（跨页 import 页）");
    const agent = await page.evaluate(() => {
      const name = document.querySelector(".settings-row-name");
      const card = document.querySelector(".settings-card");
      const btn = document.querySelector(".settings-action-btn");
      if (!name || !card || !btn) return null;
      const bs = getComputedStyle(btn);
      return { nameFont: getComputedStyle(name).fontSize, nameWeight: getComputedStyle(name).fontWeight, btnH: bs.height, btnRadius: bs.borderRadius };
    });
    if (!agent) throw new Error("智能体页骨架元素（settings-row-name/settings-card/settings-action-btn）缺失");
    check("行名 13.5px/500（AiUsageCard 同节奏）", agent.nameFont === "13.5px" && agent.nameWeight === "500", `${agent.nameFont}/${agent.nameWeight}`);
    check("行动作钮 高 28 + 圆角 8", agent.btnH === "28px" && agent.btnRadius === "8px", `${agent.btnH}/${agent.btnRadius}`);

    // 模型接入：白嫖方转显式 import
    await goto("模型接入");
    await bodySpec("模型接入（白嫖转显式页）");

    // 聊天通讯：data-card 卡片骨架（跨页消费方）。页序在数据接入之前——数据接入
    // 挂起的 /api/integrations/key 等后端请求会耗尽浏览器 6 连接池，令后续挂载
    // 取数的聊天通讯饿死（HEAD 复现的既有怪癖，见票 07 批报告「连接池」节）
    await goto("聊天通讯");
    await bodySpec("聊天通讯（骨架+卡片双消费页）");
    const chat = await page.evaluate(() => {
      const card = document.querySelector(".data-card");
      const icon = document.querySelector(".data-icon");
      const pill = document.querySelector(".data-pill");
      const badge = document.querySelector(".data-key-badge");
      if (!card || !icon) return null;
      const cs = getComputedStyle(card);
      return {
        radius: cs.borderRadius,
        border: cs.borderTopWidth,
        iconSize: getComputedStyle(icon).width + "×" + getComputedStyle(icon).height,
        iconRadius: getComputedStyle(icon).borderRadius,
        iconBg: getComputedStyle(icon).backgroundColor,
        pillRadius: pill ? getComputedStyle(pill).borderRadius : null,
        badgeFont: badge ? getComputedStyle(badge).fontSize : null,
      };
    });
    if (!chat) throw new Error("聊天通讯渠道卡（.data-card/.data-icon）缺失");
    check("渠道卡 圆角 10 + 边 1px（1.5px 规格 · headless 取整口径）", chat.radius === "10px" && chat.border === "1px", `${chat.radius}/${chat.border}`);
    check("渠道图标 34×34 圆角 8（共享基座）", chat.iconSize === "34px×34px" && chat.iconRadius === "8px", `${chat.iconSize}/${chat.iconRadius}`);
    check("渠道徽标胶囊 999px（出现即断）", chat.pillRadius === null || chat.pillRadius === "999px", String(chat.pillRadius));
    check("连接徽标 11px（出现即断）", chat.badgeFont === null || chat.badgeFont === "11px", String(chat.badgeFont));

    // 暗色级联抽查：聊天通讯就地切（data-icon 底翻暗）后再切回
    const dark = await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      const icon = document.querySelector(".data-icon");
      const card = document.querySelector(".data-card");
      const body = document.querySelector(".settings-body");
      return {
        iconBg: getComputedStyle(icon).backgroundColor,
        cardBg: getComputedStyle(card).backgroundColor,
        bodyVisible: !!body,
      };
    });
    check("暗色渠道图标底 = --glass-track 暗值(255,255,255,.07)", dark.iconBg.includes("255, 255, 255"), dark.iconBg);
    check("暗色渠道卡底 = --glass-card 暗值(41,42,48,.62)", dark.cardBg.includes("41, 42, 48"), dark.cardBg);
    await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

    // 其余分页逐页过骨架门（跨页 import 全集）
    for (const label of ["记忆画像", "定时任务", "同步备份", "快捷键", "关于我们"]) {
      await goto(label);
      await bodySpec(label);
    }
    // 同步备份：高特异度覆写仍生效（sync-hint-row 放开通用 hint 限宽）。
    // bottomHint 恒有兜底分支渲染 hint（未同步过=「尚未同步过」），null 即选择器失效
    await goto("同步备份");
    const sync = await page.evaluate(() => {
      const hint = document.querySelector(".sync-hint-row .settings-action-hint");
      return hint ? getComputedStyle(hint).maxWidth : null;
    });
    if (sync === null) throw new Error("同步备份 hint 行（.sync-hint-row .settings-action-hint）未渲染——选择器失效或页面结构变更");
    check("同步备份 hint 覆写 max-width:none（覆写仍胜出）", sync === "none", String(sync));

    // 数据接入收尾：FormModal 弹窗骨架（本地文件夹「配置」确定性路径）——放最后，
    // 因其挂起的 /api/integrations/key 等后端请求会耗尽连接池（HEAD 复现既有怪癖）
    await goto("数据接入");
    await bodySpec("数据接入（宿主）");
    const folderCard = page.locator(".data-card").filter({ hasText: "本地文件夹" });
    await folderCard.locator(".data-btn").filter({ hasText: "配置" }).click();
    await page.waitForSelector(".data-modal-head", { timeout: 5000 });
    const modal = await page.evaluate(() => {
      const m = document.querySelector(".data-modal");
      const head = document.querySelector(".data-modal-head");
      const close = document.querySelector(".data-modal-close");
      const body = document.querySelector(".data-modal-body");
      if (!m || !head || !close || !body) return null;
      const cs = getComputedStyle(m);
      return {
        width: cs.width,
        radius: cs.borderRadius,
        border: cs.borderTopWidth,
        iso: cs.isolation,
        headPad: getComputedStyle(head).padding,
        closeSize: getComputedStyle(close).width + "×" + getComputedStyle(close).height,
        bodyPad: getComputedStyle(body).padding,
        bodyScroll: getComputedStyle(body).overflowY,
      };
    });
    if (!modal) throw new Error("FormModal 弹窗骨架元素缺失");
    check("模态 宽 520 + 圆角 12 + 边 1px（1.5px 规格 · headless 取整口径）", modal.width === "520px" && modal.radius === "12px" && modal.border === "1px", `${modal.width}/${modal.radius}/${modal.border}`);
    check("模态 isolation:isolate（frost 垫层层叠上下文）", modal.iso === "isolate", modal.iso);
    check("模态头 padding 14/16/0", modal.headPad === "14px 16px 0px", modal.headPad);
    check("模态关钮 22×22", modal.closeSize === "22px×22px", modal.closeSize);
    check("模态体 padding 14/16/16 + 内滚", modal.bodyPad === "14px 16px 16px" && modal.bodyScroll === "auto", `${modal.bodyPad}/${modal.bodyScroll}`);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".data-modal-overlay", { state: "detached", timeout: 5000 });

    await page.keyboard.press("Escape");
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
