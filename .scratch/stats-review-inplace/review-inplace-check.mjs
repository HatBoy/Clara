/**
 * stats-review-inplace 批——复盘引导对话内过渡 一次性 Playwright 行为脚本（发船证据，非长期资产）。
 *
 * 目的：断外部可观察行为（DOM / 发出的请求体 / stats_messages 持久化行）：
 *   - /api/stats/ask 用 page 级路由拦截回放假流帧——帧格式逐字节对齐后端 sse_kit
 *     （`: connected` 注释帧 + `data: {单行JSON}\n\n` 的 delta/reply/facts/done，
 *     帧序 connected → delta → reply → facts? → done 同真路由），LLM 出局行为全确定；
 *     回复正文嵌 #轮次序号，重复问句的气泡各得唯一 marker（strict mode 不撞）
 *   - stats_messages 持久化与 stats facts 走真后端（CLARA_DATA_DIR 临时库）——
 *     「复盘消息落库」与「记住回执」作为端到端侧效应一并断言
 *
 * 断言清单（spec Testing Decisions 定稿）：进入短语 → 状态条出现 + 消息数保持 +
 * 请求体 mode=review；复盘中普通消息透传仍带 review；假 facts 帧 → 确认条 →
 * 「忽略」→ 自动退出（状态条消失、不清屏）；「记住」路径同样自动退出；退出短语 →
 * 静默退出（零 ask 调用）+ 不清屏；负例两枚（含「复盘」的普通提问零误触、复盘中
 * 的进入短语透传）；/review toggle；/clear 复位模式。
 *
 * 形态照 ui-convergence csscheck：真后端 + vite dev 1420 + headless Chromium，
 * 跑完自动关停。用法：
 *   PATH="/c/IDE/miniconda3/envs/clara:$PATH" node .scratch/stats-review-inplace/review-inplace-check.mjs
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

let passed = 0;
/** fail-fast：行为脚本步骤链式依赖，第一断即停防级联误报 */
const check = (name, ok, detail) => {
  if (!ok) throw new Error(`断言失败: ${name}${detail ? " — " + detail : ""}`);
  passed++;
  console.log(`  ✓ ${name}`);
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

async function pollUntil(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error("等待超时: " + label);
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-review-inplace-"));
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
    await page.waitForTimeout(600); // 外壳拉取沉淀

    // —— 假流拦截：唯一出局的是 LLM；帧契约对齐真路由（connected → delta → reply → facts? → done）——
    const askLog = [];
    await page.route("**/api/stats/ask", async (route) => {
      const body = route.request().postDataJSON();
      askLog.push(body);
      const reply = `【${body.mode === "review" ? "复盘引导" : "普通问答"}·${body.question}#${askLog.length - 1}】收到，这是假流回执。`;
      const frames = [
        ": connected\n\n", // 注释帧：分帧解析须跳过（空载荷规则）
        `data: ${JSON.stringify({ type: "delta", text: reply })}\n\n`,
        `data: ${JSON.stringify({ type: "reply", content: reply })}\n\n`,
      ];
      if (body.mode === "review" && body.question === "总结一下") {
        frames.push(
          `data: ${JSON.stringify({ type: "facts", candidates: [{ topic: "复盘", fact: "近 7 天完成 12 项待办", expires_days: 30 }] })}\n\n`,
        );
      }
      frames.push(`data: ${JSON.stringify({ type: "done" })}\n\n`);
      await route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        body: frames.join(""),
      });
    });

    // 进入统计页（右栏统计问答面板可见）
    await page.locator(".sidebar-nav-item").filter({ hasText: "统计报告" }).click();
    await page.waitForSelector(".stats-chat-panel .stats-input-text", { timeout: 10_000 });

    // 场景帮手
    const msgCount = () => page.locator(".stats-msg").count();
    const barVisible = async () => (await page.locator(".stats-review-bar").count()) > 0;
    const send = async (text) => {
      await page.fill(".stats-input-text", text);
      await page.press(".stats-input-text", "Enter");
    };
    /** 一轮对话：发送后等本轮回执气泡（marker 嵌轮次序号保证唯一） */
    const turn = async (typed, markerQuestion, expectTag) => {
      const idx = askLog.length;
      await send(typed);
      await page
        .locator(".stats-msg.assistant")
        .filter({ hasText: `【${expectTag}·${markerQuestion}#${idx}】` })
        .waitFor({ timeout: 10_000 });
      return idx;
    };
    const rowsNow = async () => (await fetch(BACKEND_URL + "/api/stats/messages")).json();
    const waitRows = (n) =>
      pollUntil(async () => (await rowsNow()).length >= n, 10_000, "stats_messages ≥ " + n);
    const waitBarGone = () => page.waitForSelector(".stats-review-bar", { state: "detached", timeout: 5_000 });

    // ── 0. 删除面与教学面：header 复盘钮已删 / WELCOME 短语教学 / 命令联想含 /review ──
    check("header 复盘按钮已删", (await page.locator(".stats-review-btn").count()) === 0);
    const welcomeText = await page.locator(".stats-chat-feed").innerText();
    check("WELCOME 短语教学（输入『开始复盘』）", welcomeText.includes("或输入") && welcomeText.includes("开始复盘"), welcomeText.slice(-80));
    await page.fill(".stats-input-text", "/");
    const reviewCmd = page.locator(".stats-cmd-item").filter({ hasText: "/review" });
    check("命令联想含 /review", (await reviewCmd.count()) === 1);
    check("/review desc 静态教学", (await reviewCmd.innerText()).includes("进入 / 退出复盘引导"));
    await page.fill(".stats-input-text", "");
    check("初始无状态条", !(await barVisible()));
    let rows = await rowsNow();
    check("初始 stats_messages 空（欢迎语不落库）", rows.length === 0, String(rows.length));

    // ── 1. 预置一轮普通问答（继承语义的证据基座）──
    await turn("我最近完成情况怎么样", "我最近完成情况怎么样", "普通问答");
    await waitRows(2);
    check("普通问答 mode=ask", askLog.length === 1 && askLog[0].mode === "ask");
    check("消息数 3（欢迎语+一问一答）", (await msgCount()) === 3, String(await msgCount()));

    // ── 2. 进入短语：对话继承 + 状态条出现 + mode=review ──
    await turn("开始复盘", "开始复盘", "复盘引导");
    await waitRows(4);
    const enter = askLog[askLog.length - 1];
    check("进入短语请求 mode=review", enter.mode === "review" && enter.question === "开始复盘");
    check("短语即消息（可见用户气泡）", (await page.locator(".stats-msg.user").filter({ hasText: "开始复盘" }).count()) === 1);
    check("消息数保持（仅 +短语+回应，旧消息原样）", (await msgCount()) === 5, String(await msgCount()));
    check("继承语义：history 携带此前对话", enter.history.length === 2 && enter.history[0].content === "我最近完成情况怎么样", JSON.stringify(enter.history));
    check("状态条出现", await barVisible());
    const barText = await page.locator(".stats-review-bar").innerText();
    check("状态条文案（复盘引导中 + 退出链）", barText.includes("复盘引导中") && barText.includes("退出"), barText);
    const pos = await page.evaluate(() => {
      const feed = document.querySelector(".stats-chat-feed").getBoundingClientRect();
      const bar = document.querySelector(".stats-review-bar").getBoundingClientRect();
      const input = document.querySelector(".stats-chat-input").getBoundingClientRect();
      return { feedBottom: feed.bottom, barTop: bar.top, barBottom: bar.bottom, inputTop: input.top };
    });
    check("状态条钉在消息流与输入框之间", pos.feedBottom <= pos.barTop && pos.barBottom <= pos.inputTop, JSON.stringify(pos));
    const phReview = await page.getAttribute(".stats-input-text", "placeholder");
    check("复盘态 placeholder 轻提示（教退出不重复宣告模式）", phReview.includes("退出复盘") && !phReview.includes("复盘进行中"), phReview);

    // ── 3. 复盘中普通消息透传仍带 review，短语进 history ──
    await turn("我最近老是拖延", "我最近老是拖延", "复盘引导");
    await waitRows(6);
    const mid = askLog[askLog.length - 1];
    check("复盘中普通消息透传 mode=review", mid.mode === "review" && mid.question === "我最近老是拖延");
    check("进入短语已入 history（供 LLM 织入话题）", mid.history.some((h) => h.content === "开始复盘"), JSON.stringify(mid.history.map((h) => h.content)));

    // ── 4. 负例：复盘中的进入短语透传（AI 自然回应非重复触发）──
    await turn("复盘模式", "复盘模式", "复盘引导");
    await waitRows(8);
    check("复盘中进入短语透传（对话延续不清屏）", (await msgCount()) === 9 && (await barVisible()), String(await msgCount()));

    // ── 5. facts 帧 → 确认条 →「忽略」→ 自动退出（不清屏、零 ask）──
    await turn("总结一下", "总结一下", "复盘引导");
    await page.waitForSelector(".stats-facts-bar", { timeout: 5_000 });
    check("facts 帧到确认条（候选可见）", (await page.locator(".stats-facts-item").innerText()).includes("近 7 天完成 12 项待办"));
    check("确认条与状态条同框（复盘收尾动作可辨）", (await barVisible()) && (await page.locator(".stats-facts-bar").count()) === 1);
    const askBefore = askLog.length;
    await page.click(".stats-facts-skip");
    await page.waitForSelector(".stats-facts-bar", { state: "detached", timeout: 5_000 });
    await waitBarGone();
    await page.waitForTimeout(300);
    check("「忽略」→ 自动退出（状态条消失）", !(await barVisible()));
    check("「忽略」零 ask 调用", askLog.length === askBefore, `${askBefore} -> ${askLog.length}`);
    check("「忽略」不清屏", (await msgCount()) === 11, String(await msgCount()));

    // ── 6. 「记住」路径：回执保留 + 自动退出 + 落库侧效应（真后端）──
    await turn("复盘模式", "复盘模式", "复盘引导");
    await waitRows(12);
    check("第二进入短语「复盘模式」同样生效", await barVisible());
    await turn("总结一下", "总结一下", "复盘引导");
    await page.waitForSelector(".stats-facts-bar", { timeout: 5_000 });
    await page.click(".stats-facts-save");
    await page.locator(".stats-msg.assistant").filter({ hasText: "已沉淀 1 条反思结论" }).waitFor({ timeout: 10_000 });
    await page.waitForSelector(".stats-facts-bar", { state: "detached", timeout: 5_000 });
    await waitBarGone();
    check("「记住」→ 沉淀回执（真后端落库成功）", true);
    check("「记住」→ 自动退出", !(await barVisible()));
    rows = await rowsNow();
    check("复盘开启短语已持久化（含复盘模式）", rows.some((r) => r.role === "user" && r.content === "复盘模式"), rows.map((r) => r.content).join("|"));

    // ── 7. 退出短语：静默退出（零 ask、零气泡、输入框清空）+ trim 匹配 ──
    await turn("  开始复盘  ", "开始复盘", "复盘引导"); // 前后空格：trim 后全等仍命中
    await waitRows(16);
    check("短语 trim 后全等匹配", askLog[askLog.length - 1].question === "开始复盘" && (await barVisible()));
    const askBeforeExit = askLog.length;
    const msgBeforeExit = await msgCount();
    await send("退出复盘");
    await waitBarGone();
    await page.waitForTimeout(300);
    check("退出短语零 ask 调用", askLog.length === askBeforeExit, `${askBeforeExit} -> ${askLog.length}`);
    check("退出短语零气泡（命令非消息）", (await msgCount()) === msgBeforeExit, `${msgBeforeExit} -> ${await msgCount()}`);
    check("退出后输入框已清空", (await page.inputValue(".stats-input-text")) === "");

    // ── 8. 负例：普通态含「复盘」提问零误触 + 退出短语对称透传 ──
    await turn("复盘是什么意思", "复盘是什么意思", "普通问答");
    await waitRows(18);
    check("含「复盘」普通提问零误触（mode=ask）", askLog[askLog.length - 1].mode === "ask" && !(await barVisible()));
    await turn("结束复盘", "结束复盘", "普通问答");
    check("普通态退出短语透传给 LLM（对称规则）", askLog[askLog.length - 1].mode === "ask");

    // ── 9. /review toggle：进入同短语语义（AI 开场）→ 退出静默 ──
    const cmdIdx = askLog.length;
    await send("/review");
    await page
      .locator(".stats-msg.assistant")
      .filter({ hasText: `【复盘引导·开始复盘#${cmdIdx}】` })
      .waitFor({ timeout: 10_000 });
    await waitRows(22);
    const cmdEnter = askLog[askLog.length - 1];
    check("/review 进入 = 短语语义（发 mode=review 消息）", cmdEnter.mode === "review" && cmdEnter.question === "开始复盘" && (await barVisible()));
    const askBeforeCmdExit = askLog.length;
    await page.fill(".stats-input-text", "/review");
    await page.locator(".stats-cmd-item").filter({ hasText: "/review" }).click();
    await waitBarGone();
    await page.waitForTimeout(300);
    check("/review 退出静默（零 ask）", askLog.length === askBeforeCmdExit && !(await barVisible()));

    // ── 10. /clear：清屏 + 退出复盘 + 物理删；随后立即回普通问答 ──
    await turn("  开始复盘  ", "开始复盘", "复盘引导");
    await waitRows(24);
    await send("/clear");
    await pollUntil(async () => (await msgCount()) === 1, 5_000, "/clear 清屏");
    await waitBarGone();
    await pollUntil(async () => (await rowsNow()).length === 0, 5_000, "stats_messages 物理删");
    check("/clear 清屏回欢迎语 + 退出复盘模式", (await msgCount()) === 1 && !(await barVisible()));
    await turn("新的一轮", "新的一轮", "普通问答");
    await waitRows(2);
    check("/clear 后模式复位（mode=ask）", askLog[askLog.length - 1].mode === "ask");

    await browser.close();
  } finally {
    backend.kill();
    vite.kill();
  }

  console.log(`\n行为抽查：${passed}/${passed} 通过；页面错误 ${pageErrors} 起`);
  if (pageErrors) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
