/**
 * 长任务智能拆解全链端到端冒烟验收（long-task-split 票 05）：
 *   本地确定性 Fake LLM + 隔离 CLARA_DATA_DIR 后端 + Vite 前端 + Playwright Chromium
 *
 * 覆盖闭环：
 *   1. 反例不弹轻提醒（=120m / 会议 / 全天 / 重复）
 *   2. >120m 长任务弹出轻提醒 → 点击「不用了」后改属性不重弹（忽略去重）
 *      → 跨 3 个不同长任务拒绝后展示「暂停自动提醒」→ 点击一键静音生效
 *   3. 触发拆解展开右栏 split 草案卡（完整日期时段、30 字编辑上限）+ 画布 Before/After 幽灵对照
 *   4. 快捷重算胶囊（「分散多日」）更新草案与跨日预览
 *   5. 采纳验证：原大任务消失、全部拆解任务块按排期现身日历、跨日自动跳转首块日期、清幽灵块、弹撤销条
 *   6. Ctrl+Z 原子撤销恢复原大任务并清除全部拆解任务块
 *
 * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 15678/1420 端口空闲）：
 *   npm run smoke:split
 */
/* global console, document, process, fetch, setTimeout */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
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
const pad = (n) => String(n).padStart(2, "0");

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败：${msg}`);
}

function isoDateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function resolvePython() {
  const candidates = [
    process.env.CLARA_PYTHON,
    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
    "python",
  ].filter(Boolean);
  for (const exe of candidates) {
    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
      encoding: "utf8",
    });
    if (res.status === 0) return exe;
  }
  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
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

async function apiJson(method, urlPath, body) {
  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

/** 本地确定性 OpenAI-compatible Fake LLM 服务，供真实后端 LiteLLM 走全链调用。 */
function startFakeLlmServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== "POST") {
        res.writeHead(404);
        res.end();
        return;
      }
      let raw = "";
      req.on("data", (chunk) => {
        raw += chunk;
      });
      req.on("end", () => {
        let mode = "auto";
        let title = "长任务";
        try {
          const parsed = JSON.parse(raw);
          const userMsg = [...(parsed.messages || [])].reverse().find((m) => m.role === "user");
          const payload = userMsg ? JSON.parse(userMsg.content) : {};
          mode = payload.mode || "auto";
          title = payload.task?.title || title;
        } catch {
          /* 兜底默认 */
        }

        const dayPlus2 = isoDateOffset(2);
        const dayPlus3 = isoDateOffset(3);
        let contentObj;
        if (mode === "spread_days") {
          contentObj = {
            headline: `分散多日推进「${title.slice(0, 12)}」`,
            rationale: "按跨日低负荷节奏将 3 步分散至后天与大后天。",
            items: [
              {
                title: "分散·调研与资料整理",
                duration: 60,
                energy: "high",
                notes: "整理背景与核心数据",
                preferred_date: dayPlus2,
                preferred_period: "morning",
              },
              {
                title: "分散·撰写核心方案",
                duration: 60,
                energy: "high",
                notes: "产出结构化主稿",
                preferred_date: dayPlus2,
                preferred_period: "afternoon",
              },
              {
                title: "分散·终稿复核定版",
                duration: 60,
                energy: "medium",
                notes: "检查逻辑并定稿",
                preferred_date: dayPlus3,
                preferred_period: "morning",
              },
            ],
          };
        } else {
          contentObj = {
            headline: `将「${title.slice(0, 12)}」拆为 3 步`,
            rationale: "首块承接原定时段启动，后续按 15 分钟缓冲有序推进。",
            items: [
              { title: "规划·梳理目标与范围", duration: 60, energy: "high", notes: "明确输出边界" },
              { title: "规划·撰写方案主稿", duration: 60, energy: "high", notes: "完成核心章节" },
              { title: "规划·校准指标与收尾", duration: 60, energy: "medium", notes: "核对交付清单" },
            ],
          };
        }

        const reply = {
          id: "chatcmpl-smoke-split",
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: "smoke-split",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: JSON.stringify(contentObj) },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 80, total_tokens: 180 },
        };
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(reply));
      });
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function fileMtime(p) {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return null;
  }
}

async function submitQuickAdd(page, text) {
  const input = page.locator(".quick-add-input");
  await input.waitFor({ state: "visible", timeout: 10000 });
  await input.click();
  await input.fill(text);
  await input.press("Enter");
  // 等输入清空确认已提交落库
  await page.waitForFunction(
    () => {
      const el = document.querySelector(".quick-add-input");
      return el && el.value === "";
    },
    null,
    { timeout: 10000 },
  );
}

async function main() {
  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
  const pythonExe = resolvePython();
  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
  const devWalBefore = fileMtime(devWalPath);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-split-"));
  const backendLogPath = path.join(tmpDir, "backend.log");
  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
  const backendTail = tailBuffer();
  const viteTail = tailBuffer();

  let fakeLlm = null;
  let backendProc = null;
  let viteProc = null;
  let browser = null;
  let passed = false;

  try {
    fakeLlm = await startFakeLlmServer();
    console.log(`[1/7] Fake LLM 已启动：127.0.0.1:${fakeLlm.port}，隔离数据目录：${tmpDir}`);

    backendProc = spawn(
      pythonExe,
      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
      {
        cwd: path.join(REPO, "backend"),
        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    backendProc.stdout.on("data", (d) => {
      backendLogStream.write(d);
      backendTail.push(d);
    });
    backendProc.stderr.on("data", (d) => {
      backendLogStream.write(d);
      backendTail.push(d);
    });
    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);

    // 跳过首启向导 + 激活本地 Fake 模型 + 开启长任务提醒
    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
    const model = await apiJson("POST", "/api/models", {
      name: "SmokeFakeLLM",
      model_name: "openai/smoke-split",
      base_url: `http://127.0.0.1:${fakeLlm.port}/v1`,
      api_key: "sk-smoke-local",
    });
    await apiJson("POST", `/api/models/${model.id}/activate`);
    await apiJson("PATCH", "/api/settings", {
      ai_enabled: true,
      long_task_split_prompt: true,
      default_view: "day",
    });
    console.log("[2/7] 隔离后端与 Fake 模型初始化完成");

    viteProc = spawn(
      process.execPath,
      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
      {
        cwd: REPO,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    viteProc.stdout.on("data", (d) => viteTail.push(d));
    viteProc.stderr.on("data", (d) => viteTail.push(d));
    await waitForHttp(APP_URL, 25000, viteTail);
    console.log("[3/7] Vite 前端已就绪，启动 Playwright Chromium");

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.goto(APP_URL, { waitUntil: "networkidle" });
    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
    // 确保前端已拉完模型列表使 aiAvailable = true
    await sleep(600);

    // —— Step A: 四类反例不弹轻提醒 ——
    for (const [label, cmd] of [
      ["=120m", "深度工作整块 ~120m"],
      ["会议", "季度产品评审会 ~180m"],
      ["全天", "团队外出团建 @今天全天"],
      ["重复", "晨间复盘练习 @每天9:00 ~180m"],
    ]) {
      await submitQuickAdd(page, cmd);
      await sleep(400);
      const count = await page.locator(".long-task-prompt").count();
      assert(count === 0, `反例「${label}」不应弹出轻提醒，实际数量=${count}`);
    }
    console.log("[4/7] 四类反例（=120m / 会议 / 全天 / 重复）均未弹轻提醒 ✓");

    // —— Step B: >120m 弹出 + 忽略去重 + 连续 3 次拒绝显示静音开关 ——
    await submitQuickAdd(page, "忽略测试甲 ~180m");
    const promptBar = page.locator(".long-task-prompt");
    await promptBar.waitFor({ state: "visible", timeout: 8000 });
    assert((await promptBar.textContent()).includes("忽略测试甲"), "轻提醒未包含目标标题");
    await promptBar.getByRole("button", { name: "不用了" }).click();
    await promptBar.waitFor({ state: "hidden", timeout: 5000 });

    // 修改同任务优先级（非拉长 >=60m）不应重弹轻提醒
    const navInbox = page.locator("aside button").filter({ hasText: "收件箱" }).first();
    await navInbox.click();
    const todoCard = page.locator(".inbox-todo").filter({ hasText: "忽略测试甲" }).first();
    await todoCard.waitFor({ state: "visible", timeout: 8000 });
    await todoCard.hover();
    const editToggle = todoCard.locator("button[aria-label='编辑']").first();
    await editToggle.click();
    const highPrioBtn = todoCard.locator(".inbox-todo-prio-item[aria-label='优先级高']").first();
    await highPrioBtn.waitFor({ state: "visible", timeout: 5000 });
    await highPrioBtn.click();
    // 耗时和优先级在收起时自动保存落库
    await todoCard.locator("button[aria-label='收起']").first().click();
    await sleep(500);
    assert((await promptBar.count()) === 0, "忽略后修改优先级不应重弹轻提醒");

    // 切回日程视图继续连续拒绝第 2、3 个不同长任务
    const navSched = page.locator("aside button").filter({ hasText: "日程" }).first();
    await navSched.click();
    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 8000 });

    for (const title of ["忽略测试乙 ~150m", "忽略测试丙 ~150m"]) {
      await submitQuickAdd(page, title);
      await promptBar.waitFor({ state: "visible", timeout: 8000 });
      await promptBar.getByRole("button", { name: "不用了" }).click();
      await promptBar.waitFor({ state: "hidden", timeout: 5000 });
    }

    // 第 4 个长任务弹出时应附带「暂停自动提醒」静音按钮
    await submitQuickAdd(page, "忽略测试丁 ~150m");
    await promptBar.waitFor({ state: "visible", timeout: 8000 });
    const muteBtn = promptBar.locator(".long-task-prompt-mute");
    await muteBtn.waitFor({ state: "visible", timeout: 5000 });
    await muteBtn.click();
    await promptBar.waitFor({ state: "hidden", timeout: 5000 });

    const sAfterMute = await apiJson("GET", "/api/settings");
    assert(sAfterMute.long_task_split_prompt === false, "点击静音后设置未更新为 false");
    await submitQuickAdd(page, "静音校验任务 ~180m");
    await sleep(400);
    assert((await promptBar.count()) === 0, "静音后创建长任务仍弹出了轻提醒");

    // 恢复开启自动提醒并重载使前端设置同步
    await apiJson("PATCH", "/api/settings", { long_task_split_prompt: true });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 10000 });
    await sleep(500);
    console.log("[5/7] 轻提醒弹出、忽略去重、连续 3 次静音开关全部通过 ✓");

    // —— Step C: 触发拆解 → 右栏草案卡 + 30 字上限编辑 + 画布 Before/After 幽灵对照 ——
    await submitQuickAdd(page, "年度产品规划方案 @明天9:00 ~180m");
    await promptBar.waitFor({ state: "visible", timeout: 8000 });
    await promptBar.getByRole("button", { name: "帮我拆解" }).click();

    const splitCard = page.locator(".copilot-proposal").filter({ hasText: "年度产品规划方案" }).last();
    await splitCard.waitFor({ state: "visible", timeout: 15000 });
    const splitItems = splitCard.locator(".copilot-split-item");
    assert((await splitItems.count()) === 3, `拆解草案条目数期望 3，实际=${await splitItems.count()}`);

    // 验证每条都显示完整日期与起止时段
    const metaTexts = await splitCard.locator(".copilot-proposal-item-meta").allTextContents();
    assert(metaTexts.length === 3, "拆解条目缺少日期时段元数据");
    const dateTimeRe = /(今天|明天|后天|\d{2}-\d{2})\s+\d{2}:\d{2}–\d{2}:\d{2}/;
    for (const m of metaTexts) {
      assert(dateTimeRe.test(m), `条目日期时段格式不符合完整规范：${m}`);
    }

    // 验证编辑态 30 字上限
    await splitCard.getByRole("button", { name: "编辑" }).click();
    const editTitle = page.locator(".copilot-proposal .copilot-edit-title").first();
    await editTitle.waitFor({ state: "visible", timeout: 5000 });
    const maxLenAttr = await editTitle.getAttribute("maxlength");
    assert(maxLenAttr === "30", `标题编辑框 maxlength 期望 30，实际=${maxLenAttr}`);
    const overLong = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十超过上限";
    await editTitle.fill(overLong);
    const actualVal = await editTitle.inputValue();
    assert(actualVal.length === 30, `标题超长未截断到 30 字，实际长度=${actualVal.length}`);
    await page.locator(".copilot-proposal .copilot-edit").last().getByRole("button", { name: "取消" }).click();

    // 验证画布 Before/After 对照：原大任务降淡虚线「待替换」+ 幽灵预览块
    const replacingCard = page.locator(".timeline-event.card.ghost-replacing").filter({ hasText: "年度产品规划方案" });
    await replacingCard.waitFor({ state: "visible", timeout: 8000 });
    assert(
      (await replacingCard.locator(".timeline-replacing-badge").textContent())?.includes("待替换"),
      "原大任务未显示「待替换」徽标",
    );
    const ghostCountBefore = await page.locator(".timeline-event.ghost").count();
    assert(ghostCountBefore >= 1, `画布未渲染幽灵预览块，count=${ghostCountBefore}`);

    // —— Step D: 快捷重算胶囊更新预览 ——
    const dateBeforeAccept = (await page.locator(".schedule-date").first().textContent())?.trim() || "";
    const spreadPill = splitCard.locator(".copilot-split-pill", { hasText: "分散多日" });
    await spreadPill.click();
    const newSplitCard = page.locator(".copilot-proposal").filter({ hasText: "分散·调研与资料整理" }).last();
    await newSplitCard.waitFor({ state: "visible", timeout: 15000 });
    assert(
      (await newSplitCard.locator(".copilot-split-pill.active").textContent())?.includes("分散多日"),
      "快捷重算后「分散多日」未激活",
    );
    // 验证快捷重算后的跨日日期时段与画布新版幽灵预览块已实时刷新
    const recomputedMetas = await newSplitCard.locator(".copilot-proposal-item-meta").allTextContents();
    assert(recomputedMetas.length === 3 && recomputedMetas.some((m) => m.includes("后天")), `快捷重算后未出现后天排期：${recomputedMetas.join(", ")}`);
    await newSplitCard.locator(".copilot-split-item-btn").first().click();
    await page.locator(".timeline-event.ghost").filter({ hasText: "分散·调研与资料整理" }).waitFor({
      state: "visible",
      timeout: 8000,
    });
    // 切回原大任务所在日（明天），随后验证采纳会自动跨日跳转到首块所在日（后天）
    const prevDayBtn = page.locator(".schedule-date-nav button").first();
    await prevDayBtn.click();
    await page.waitForFunction(
      (want) => (document.querySelector(".schedule-date")?.textContent || "").trim() === want,
      dateBeforeAccept,
      { timeout: 8000 },
    );
    console.log("[6/7] 草案卡（完整日期时段/30字上限）、Before/After 幽灵对照与快捷重算画布预览更新通过 ✓");

    // —— Step E: 采纳替换、自动跳转首块日期、清幽灵块、撤销条 ——
    await newSplitCard.getByRole("button", { name: "采纳" }).click();
    const undoBar = page.locator(".undo-bar");
    await undoBar.waitFor({ state: "visible", timeout: 10000 });
    const undoText = (await undoBar.locator(".undo-bar-label").textContent()) || "";
    assert(undoText.includes("3"), `撤销条文案未体现拆出块数：${undoText}`);

    // 幽灵块与待替换态全部清除
    assert((await page.locator(".timeline-event.ghost").count()) === 0, "采纳后画布仍残留幽灵块");
    assert((await page.locator(".timeline-event.card.ghost-replacing").count()) === 0, "采纳后仍残留待替换态");

    // 自动跨日跳转到首块日期（明天 -> 后天），且该日两块拆解任务块均显现在画布上
    const dateAfterAccept = (await page.locator(".schedule-date").first().textContent())?.trim() || "";
    assert(
      dateAfterAccept !== dateBeforeAccept,
      `采纳后未自动跨日跳转到首块日期（操作前=${dateBeforeAccept}，操作后=${dateAfterAccept}）`,
    );
    await page.locator(".timeline-event.card").filter({ hasText: "分散·调研与资料整理" }).waitFor({
      state: "visible",
      timeout: 8000,
    });
    await page.locator(".timeline-event.card").filter({ hasText: "分散·撰写核心方案" }).waitFor({
      state: "visible",
      timeout: 8000,
    });

    // 核验后端真实状态：原大任务彻底退场，3 个拆解任务块全部按期落库
    const tasksAfterAccept = await apiJson("GET", "/api/tasks");
    assert(
      !tasksAfterAccept.some((t) => t.title === "年度产品规划方案"),
      "采纳后原大任务仍留在活跃任务列表",
    );
    const splitBlocks = tasksAfterAccept.filter((t) => t.title.startsWith("分散·"));
    assert(splitBlocks.length === 3 && splitBlocks.every((t) => !!t.start_time), "拆解任务块未全部按排期落库");

    // —— Step F: Ctrl+Z 原子撤销恢复原大任务 ——
    await page.locator(".schedule-date").first().click();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/tasks`);
        const list = await res.json();
        return list.some((t) => t.title === "年度产品规划方案") && !list.some((t) => t.title.startsWith("分散·"));
      },
      BACKEND_URL,
      { timeout: 10000 },
    );

    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
    passed = true;
    console.log("[7/7] 采纳原子替换、跨日跳转首块、清幽灵块与 Ctrl+Z 原子恢复原大任务全绿 ✓");
  } finally {
    if (browser) await browser.close().catch(() => {});
    await killTree(viteProc);
    await killTree(backendProc);
    if (fakeLlm) await new Promise((r) => fakeLlm.server.close(r));
    await new Promise((r) => backendLogStream.end(r));
    const devWalAfter = fileMtime(devWalPath);
    if (devWalBefore !== devWalAfter) {
      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
      process.exitCode = 1;
    }
    if (passed) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } else {
      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}`);
    }
  }

  if (process.exitCode && process.exitCode !== 0) {
    throw new Error("开发库隔离校验失败");
  }
  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
}

main().catch((err) => {
  console.error("E2E 冒烟失败：", err);
  process.exit(1);
});
