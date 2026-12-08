/**
 * 票 06 输入控件族 CSS 桥接——一次性计算样式抽查（自动侧证据，非长期资产）。
 *
 * 目的：六族桥接后逐类断言「同高度/同边框/同圆角/同焦点态」真的生效：
 *   - 表单分支（28 高 / r8 / 12.5px / 边框 --border / placeholder --text-muted）
 *   - 胶囊分支（r12 壳 + 焦点描边 --accent-border）
 *   - 快捷录入透明文字镜像内芯零破坏（color transparent + caret 可见）
 *   - 暗色套级联（html[data-theme=dark] 后边框/底色翻到暗色值）
 *
 * 形态照 perf-baseline：无 reload 后端（CLARA_DATA_DIR 临时库）+ vite dev 1420 +
 * Playwright Chromium headless。跑完自动关停。用法：
 *   PATH="<conda clara env>:$PATH" node .scratch/ui-convergence/input-family-csscheck.mjs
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
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-csscheck-"));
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

    // —— 主视图：快捷录入壳（胶囊分支）+ 透明文字镜像内芯（红线）——
    const quick = await page.evaluate(() => {
      const shell = document.querySelector(".schedule-quick-add");
      const input = document.querySelector(".quick-add-input");
      const cs = getComputedStyle(shell);
      const ic = input ? getComputedStyle(input) : null;
      return {
        radius: cs.borderRadius,
        border: cs.borderColor,
        height: cs.height,
        mirrorColor: ic ? ic.color : null,
        caret: ic ? ic.caretColor : null,
        tokenBorder: getComputedStyle(document.documentElement).getPropertyValue("--border").trim(),
      };
    });
    check("快捷录入壳 圆角 12px", quick.radius === "12px", quick.radius);
    check("快捷录入壳 边框 = --border", quick.border.includes("229, 231, 235"), quick.border);
    check("快捷录入壳 高 42px（组合件自定）", quick.height === "42px", quick.height);
    check("镜像内芯 color 透明（红线零破坏）", quick.mirrorColor === "rgba(0, 0, 0, 0)", String(quick.mirrorColor));
    check("镜像内芯 caret 可见", quick.caret && quick.caret !== "rgba(0, 0, 0, 0)", String(quick.caret));

    // 焦点态：聚焦快捷录入内芯 → 壳描边换 accent-border
    const quickFocus = await page.evaluate(() => {
      document.querySelector(".quick-add-input").focus();
      return {
        border: getComputedStyle(document.querySelector(".schedule-quick-add")).borderColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent-border").trim(),
      };
    });
    check("快捷录入焦点描边 = --accent-border", quickFocus.border.includes("199, 210, 254"), quickFocus.border);

    // —— 主视图：日程助手聊天舱（胶囊分支）——
    const capsule = await page.$eval(".copilot-input", (el) => {
      const cs = getComputedStyle(el);
      return { radius: cs.borderRadius, border: cs.borderColor, height: cs.height };
    });
    check("聊天舱 圆角 12px", capsule.radius === "12px", capsule.radius);
    check("聊天舱 边框 = --border", capsule.border.includes("229, 231, 235"), capsule.border);
    check("聊天舱 高 44px（含发送钮）", capsule.height === "44px", capsule.height);

    // —— 设置中心逐菜单：表单分支规格 ——
    await page.click("button.sidebar-footer");
    await page.waitForSelector(".settings-menu-item");
    const goto = async (label) => {
      await page.locator(".settings-menu-item").filter({ hasText: label }).click();
      await page.waitForTimeout(300);
    };

    const formSpec = async (selector, label) => {
      const el = await page.$(selector);
      if (!el) {
        check(`${label}（${selector}）`, true, "本页未渲染，跳过");
        return;
      }
      const s = await el.evaluate((node) => {
        const cs = getComputedStyle(node);
        const hasPh = node.placeholder !== undefined && node.placeholder !== "";
        const ph = hasPh ? getComputedStyle(node, "::placeholder").color : null;
        return { height: cs.height, radius: cs.borderRadius, font: cs.fontSize, border: cs.borderColor, bg: cs.backgroundColor, hasPh, ph };
      });
      check(`${label} 高 28px`, s.height === "28px", s.height);
      check(`${label} 圆角 8px`, s.radius === "8px", s.radius);
      check(`${label} 字号 12.5px`, s.font === "12.5px", s.font);
      check(`${label} 边框 = --border`, s.border.includes("229, 231, 235"), s.border);
      if (s.hasPh) {
        check(`${label} placeholder = --text-muted`, s.ph.includes("156, 163, 175"), s.ph);
      }
    };

    await goto("通用偏好");
    await formSpec(".set-port-input", "设置域·端口输入");

    await goto("模型接入");
    await formSpec(".model-input", "模型接入·表单输入");
    // 焦点态：model-input 聚焦 → 描边换 accent-border
    const modelFocus = await page.$eval(".model-input", (el) => {
      el.focus();
      return getComputedStyle(el).borderColor;
    });
    check("模型接入焦点描边 = --accent-border", modelFocus.includes("199, 210, 254"), modelFocus);

    // —— 暗色套级联抽查：html[data-theme=dark] 后边框/底/placeholder 翻暗色值 ——
    // 注：二访模型接入页在 HEAD 对照下同样空白（GET /api/models 二次挂起，既有
    // 怪癖与本票无关），故暗色抽查就地做在首访页，切回亮色后再继续其余菜单。
    const dark = await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      const el = document.querySelector(".model-input");
      // 聚焦中的输入先验焦点描边（暗色 accent），再 blur 验静息边框（暗色 --border）
      const focused = getComputedStyle(el).borderColor;
      el.blur();
      const cs = getComputedStyle(el);
      return { focused, border: cs.borderColor, bg: cs.backgroundColor, ph: getComputedStyle(el, "::placeholder").color };
    });
    check("暗色焦点描边翻 --accent-border 暗值", dark.focused.includes("129, 140, 248, 0.4"), dark.focused);
    check("暗色边框翻 --border 暗值(#3a3b42)", dark.border.includes("58, 59, 66"), dark.border);
    check("暗色底翻 --glass-input 暗值", dark.bg.includes("255, 255, 255, 0.05"), dark.bg);
    check("暗色 placeholder 翻 --text-muted 暗值", dark.ph.includes("107, 114, 128"), dark.ph);
    await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));

    await goto("数据接入");
    await formSpec(".data-search", "数据接入·筛选小舱");
    await formSpec(".data-key-input", "数据接入·密钥输入");
    // 本地文件夹卡「配置」→ FormModal → mcp-input 出场（确定性路径）
    const folderCard = page.locator(".data-card").filter({ hasText: "本地文件夹" });
    await folderCard.locator(".data-btn").filter({ hasText: "配置" }).click();
    await page.waitForSelector(".mcp-input", { timeout: 5000 });
    await formSpec(".mcp-input", "MCP·文件夹路径输入（数据接入模态）");
    const mcpEye = await page.$(".mcp-key-eye");
    if (mcpEye) {
      const top = await mcpEye.evaluate((el) => getComputedStyle(el).top);
      check("MCP 眼睛钮 top 3px（28 高重校居中）", top === "3px", top);
    }
    // 关模态回设置页
    await page.keyboard.press("Escape");

    await goto("记忆画像");
    await formSpec(".mem-input", "设置域·记忆规则输入");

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
