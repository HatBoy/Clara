/**
 * 四个基线场景的 Playwright 驱动（perf-baseline.mjs 调用）。每个场景：
 * 全新页面加载（tick 相位重置、状态零污染）→ 就绪沉淀 → 探针窗口 + Chrome
 * tracing 同步起止 → 交互 → 沉淀 → 返回 { traceEvents, windows }。
 *
 * 就绪信号 = 收件箱徽标 ≥ 10（种子 10 条无项目待办）——数据链已到位且首帧稳定。
 * 场景顺序内每个窗口都远离 60s「现在」tick（页面重载后 tick 恒在挂载后 ~60s，
 * 各交互窗口在 ~20s 内完成，唯 S3 专门对准它）。
 */
/* global document, performance, window */

import { APP_URL } from "./env.mjs";
import { startTracing } from "./trace.mjs";

const APP = APP_URL;
// 侧栏导航次序固定：日程/收件箱/数据源/统计报告——收件箱徽标 = 第 2 项的徽标
// （纯 CSS：浏览器端 querySelector 用不了 Playwright 的 :has-text 引擎语法）
const INBOX_BADGE = ".sidebar-nav .sidebar-nav-item:nth-child(2) .sidebar-badge";

async function bootPage(page) {
  await page.goto(APP, { waitUntil: "load", timeout: 60_000 });
  await page.waitForSelector(".quick-add-input", { state: "visible", timeout: 30_000 });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Number(el.textContent) >= 10;
    },
    INBOX_BADGE,
    { timeout: 30_000 },
  );
  // 启动尾部效应（默认视图对齐、设置/洞察类拉取）沉淀
  await page.waitForTimeout(2000);
}

async function badgeCount(page) {
  const txt = await page.locator(INBOX_BADGE).textContent();
  return Number(txt);
}

/** 钉住目标视图并等 active 类就位（设置到达的默认视图对齐不再覆盖显式点击）。 */
async function pinView(page, label) {
  await page.click(`button.schedule-segment:text-is("${label}")`);
  await page.waitForFunction(
    (l) => {
      const el = document.querySelector(".schedule-segment.active");
      return !!el && el.textContent.trim() === l;
    },
    label,
  );
}

/** 场景 S1：快捷录入提交一条任务（taskStore.commit → 外壳整树重渲染的实测范围）。 */
export async function scenarioTaskCommit(page) {
  await bootPage(page);
  const before = await badgeCount(page);
  const trace = await startTracing(page);
  await page.evaluate(() => window.__claraPerf.startWindow("s1-task-commit"));
  await page.fill(".quick-add-input", "基线提交任务");
  await page.press(".quick-add-input", "Enter");
  await page.waitForFunction(
    ([sel, want]) => {
      const el = document.querySelector(sel);
      return !!el && Number(el.textContent) === want;
    },
    [INBOX_BADGE, before + 1],
    { timeout: 15_000 },
  );
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__claraPerf.endWindow());
  const traceEvents = await trace.stop();
  return { traceEvents, windows: await page.evaluate(() => window.__claraPerf.windows()), meta: { badgeBefore: before } };
}

/** 场景 S2：日/周/月视图切换（各自成窗口：周=7 列泳道、月=42 格全量派生）。 */
export async function scenarioViewSwitch(page) {
  await bootPage(page);
  await pinView(page, "日");
  // 预导航到 +7 天（不计时）：三种视图落在全部有种子数据的日期上，内容恒定
  const next = page.locator(".schedule-pager-btn").nth(1);
  for (let i = 0; i < 7; i++) {
    await next.click();
    await page.waitForTimeout(120);
  }
  await page.waitForSelector(".timeline-event.card", { timeout: 10_000 });
  await page.waitForTimeout(1000);

  const trace = await startTracing(page);
  // 两轮切换（同视图两份独立测量）；窗口标签带轮次后缀——trace 侧 mark 与 React
  // 侧窗口都按 label 寻址，两轮复用同名会让前轮 Chrome 切片被后轮覆盖
  const seq = [
    ["周", "week", 1200],
    ["月", "month", 1500],
    ["日", "day", 900],
    ["周", "week", 1200],
    ["月", "month", 1500],
    ["日", "day", 900],
  ];
  for (let i = 0; i < seq.length; i++) {
    const [label, id, settle] = seq[i];
    const round = i < 3 ? 1 : 2;
    await page.evaluate((wid) => window.__claraPerf.startWindow(wid), `s2-${id}-r${round}`);
    await page.click(`button.schedule-segment:text-is("${label}")`);
    await page.waitForTimeout(settle);
    await page.evaluate(() => window.__claraPerf.endWindow());
  }
  const traceEvents = await trace.stop();
  return { traceEvents, windows: await page.evaluate(() => window.__claraPerf.windows()) };
}

/**
 * 场景 S3：「现在」红线 60s tick——页面时钟 [50s, 76s] 窗口必然恰好包住挂载后
 * ~60s 的 setNow tick（画布整树重渲染 + 红线重绘的实测范围）。
 */
export async function scenarioNowLineTick(page) {
  await bootPage(page);
  await pinView(page, "周"); // 本周含今天 → 红线渲染；7 列种子卡片全在窗
  await page.waitForTimeout(800);
  await page.waitForFunction(() => performance.now() >= 50_000, null, { timeout: 60_000 });
  const trace = await startTracing(page);
  await page.evaluate(() => window.__claraPerf.startWindow("s3-nowline"));
  await page.waitForFunction(() => performance.now() >= 76_000, null, { timeout: 60_000 });
  await page.evaluate(() => window.__claraPerf.endWindow());
  const traceEvents = await trace.stop();
  return { traceEvents, windows: await page.evaluate(() => window.__claraPerf.windows()) };
}

/** 场景 S4：统计问答流式输出（固定 32 帧假流驱动，逐帧 setState 的实测成本）。 */
export async function scenarioStatsChat(page) {
  await bootPage(page);
  await page.locator('.sidebar-nav-item').filter({ hasText: "统计报告" }).click();
  await page.waitForSelector(".stats-chat-input textarea", { state: "visible", timeout: 30_000 });
  // 洞察卡落定（无模型即秒级回落，等加载态消失即可）
  await page
    .waitForFunction(() => !document.querySelector(".report-insight-loading"), null, { timeout: 30_000 })
    .catch(() => {});
  await page.waitForTimeout(1500);

  const trace = await startTracing(page);
  await page.evaluate(() => window.__claraPerf.setStatsSseMock(true));
  await page.evaluate(() => window.__claraPerf.startWindow("s4-stats-stream"));
  await page.fill(".stats-chat-input textarea", "本周时间使用情况如何");
  await page.click("button.stats-send");
  await page.waitForFunction(
    () => {
      const feed = document.querySelector(".stats-chat-feed");
      return !!feed && !!feed.textContent && feed.textContent.includes("下午留给协作");
    },
    null,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__claraPerf.endWindow());
  const traceEvents = await trace.stop();
  return { traceEvents, windows: await page.evaluate(() => window.__claraPerf.windows()) };
}

export async function runAllScenarios(page) {
  return {
    s1: await scenarioTaskCommit(page),
    s2: await scenarioViewSwitch(page),
    s3: await scenarioNowLineTick(page),
    s4: await scenarioStatsChat(page),
  };
}
