/**
 * 模块 06 前端组件端到端冒烟测试：ReportsPanel + StatsChatPanel
 *   隔离 CLARA_DATA_DIR 后端 + Vite 前端 + Playwright Chromium
 *
 * 覆盖公开交互面：
 *   1. ReportsPanel 三视图分段切换（概览 / 时段与习惯 / 周报月报）
 *   2. ReportsPanel 近 7 / 30 / 90 天时间范围筛选（核对后端请求参数与 200 响应）
 *   3. StatsChatPanel 快捷提问胶囊触发 /api/stats/ask 并展示流式回答
 *
 * 用法（需 conda clara 环境，且 15678 / 1420 端口空闲）：
 *   node scripts/smoke-module-06-stats.mjs
 */
/* global console, process, fetch, setTimeout, URL */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..");
const BACKEND_PORT = 15678;
const VITE_PORT = 1420;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const APP_URL = `http://127.0.0.1:${VITE_PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败：${msg}`);
}

function resolvePython() {
  const candidates = [
    process.env.CLARA_PYTHON,
    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
    "python",
  ].filter(Boolean);
  for (const exe of candidates) {
    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy"], {
      encoding: "utf8",
    });
    if (res.status === 0) return exe;
  }
  throw new Error("未找到可用的 clara Python 环境");
}

function portInUse(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(true));
    srv.once("listening", () => srv.close(() => resolve(false)));
    srv.listen(port, "127.0.0.1");
  });
}

function tailBuffer(size = 50) {
  const lines = [];
  return {
    push(chunk) {
      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
      while (lines.length > size) lines.shift();
    },
    text: () => lines.join("\n"),
  };
}

async function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  const exited = new Promise((res) => proc.once("exit", res));
  proc.kill();
  const timer = sleep(3000).then(() => "timeout");
  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
  }
  await exited.catch(() => {});
}

async function waitForHttp(url, timeoutMs, tail) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* 尚未就绪 */
    }
    if (Date.now() > deadline) {
      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
    }
    await sleep(400);
  }
}

async function main() {
  if (await portInUse(BACKEND_PORT)) {
    throw new Error(`端口 ${BACKEND_PORT} 已被占用，请先停用再运行冒烟测试`);
  }
  if (await portInUse(VITE_PORT)) {
    throw new Error(`端口 ${VITE_PORT} 已被占用，请先停用再运行冒烟测试`);
  }

  const pyExe = resolvePython();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-m06-stats-"));
  const backendTail = tailBuffer();
  const viteTail = tailBuffer();
  let backendProc = null;
  let viteProc = null;
  let browser = null;

  try {
    backendProc = spawn(
      pyExe,
      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
      {
        cwd: path.join(REPO, "backend"),
        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    backendProc.stdout.on("data", (d) => backendTail.push(d));
    backendProc.stderr.on("data", (d) => backendTail.push(d));
    await waitForHttp(`${BACKEND_URL}/api/settings`, 25000, backendTail);
    // 跳过隔离空库的首启入职访谈遮罩
    const skipRes = await fetch(`${BACKEND_URL}/api/onboarding/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped: true }),
    });
    assert(skipRes.ok, `跳过入职访谈失败: ${skipRes.status}`);

    viteProc = spawn(
      process.platform === "win32" ? "cmd.exe" : "npx",
      process.platform === "win32"
        ? ["/c", "npx", "vite", "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"]
        : ["vite", "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
      {
        cwd: REPO,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    viteProc.stdout.on("data", (d) => viteTail.push(d));
    viteProc.stderr.on("data", (d) => viteTail.push(d));
    await waitForHttp(APP_URL, 25000, viteTail);

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    // 拦截模型列表确保右栏 StatsChatPanel 处于可提问态
    await page.route("**/api/models", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ id: "m06-mock", name: "Mock", model_name: "mock/model", is_active: true }]),
        });
        return;
      }
      await route.continue();
    });

    // 拦截统计问答 SSE 流，返回确定性增量帧与最终 reply
    let askBody = null;
    await page.route("**/api/stats/ask", async (route) => {
      askBody = route.request().postDataJSON();
      const sse = [
        ": connected",
        "",
        `data: ${JSON.stringify({ type: "delta", text: "本周已完成 " })}`,
        "",
        `data: ${JSON.stringify({ type: "delta", text: "0 项待办，节奏平稳。" })}`,
        "",
        `data: ${JSON.stringify({ type: "reply", content: "本周已完成 0 项待办，节奏平稳。" })}`,
        "",
        `data: ${JSON.stringify({ type: "done" })}`,
        "",
      ].join("\n");
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream; charset=utf-8",
        body: sse,
      });
    });

    // 追踪 /api/stats/summary 的 days 参数
    const requestedDays = [];
    page.on("response", (res) => {
      if (res.url().includes("/api/stats/summary")) {
        const u = new URL(res.url());
        requestedDays.push({ days: u.searchParams.get("days"), status: res.status() });
      }
    });

    await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "统计报告" }).click();
    await page.getByRole("heading", { name: "统计报告" }).waitFor({ timeout: 10000 });
    console.log("PASS: 进入统计报告页并渲染标题");

    // 1. 三视图分段切换
    const tabList = page.getByRole("tablist", { name: "统计报告视图" });
    for (const label of ["时段与习惯", "周报月报", "概览"]) {
      const tab = tabList.getByRole("tab", { name: label });
      await tab.click();
      const selected = await tab.getAttribute("aria-selected");
      assert(selected === "true", `切换视图「${label}」后 aria-selected 应为 true`);
      await sleep(200);
    }
    console.log("PASS: ReportsPanel 三视图分段切换正常");

    // 2. 近 7 / 30 / 90 天时间范围筛选
    const rangeGroup = page.getByRole("group", { name: "统计时间范围" });
    for (const r of [7, 30, 90]) {
      const btn = rangeGroup.getByRole("button", { name: `近${r}天` });
      await btn.click();
      const pressed = await btn.getAttribute("aria-pressed");
      assert(pressed === "true", `切换「近${r}天」后 aria-pressed 应为 true`);
      await sleep(350);
    }
    for (const expected of ["7", "30", "90"]) {
      const hit = requestedDays.find((x) => x.days === expected && x.status === 200);
      assert(Boolean(hit), `未观察到 /api/stats/summary?days=${expected} 的 200 响应：${JSON.stringify(requestedDays)}`);
    }
    console.log("PASS: ReportsPanel 近 7/30/90 天筛选请求与状态切换正常");

    // 3. StatsChatPanel 快捷提问胶囊 + 流式回答展示
    const quickBtn = page.getByRole("button", { name: "完成情况怎么样" });
    await quickBtn.waitFor({ timeout: 5000 });
    await quickBtn.click();
    await page.getByText("本周已完成 0 项待办，节奏平稳。").waitFor({ timeout: 8000 });
    assert(askBody && askBody.days === 90, `期望 ask 请求跟随当前 days=90，实际：${JSON.stringify(askBody)}`);
    assert(askBody.question.includes("完成情况"), `期望 ask question 命中快捷提问文案，实际：${askBody.question}`);
    console.log("PASS: StatsChatPanel 快捷提问胶囊与 SSE 流式回答渲染正常");

    assert(pageErrors.length === 0, `页面存在未捕获异常：\n${pageErrors.join("\n")}`);
    console.log("ALL PASS: 模块 06 前端组件冒烟测试全部通过");
  } finally {
    if (browser) await browser.close().catch(() => {});
    await killTree(viteProc);
    await killTree(backendProc);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* Windows 句柄延迟释放，忽略临时目录清理异常 */
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
