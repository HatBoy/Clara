/**
 * verify-clara 特性旅程（每条 = 用户路径 + 可观察结果 + 取证）。
 * 与 .claude/skills/verify-clara/features/*.md 一一对应：改旅程须同步改特性文件。
 * ctx 由 verify-clara.mjs 注入：{ page, widget, on, capture, measure, step, assert, api, sleep }。
 */
/* global document, window, localStorage, MutationObserver, performance, Element */

import {
  focusWindow,
  showWidget,
  trackWrites,
  waitFocused,
  waitReady,
  waitWidgetReady,
} from "./lib.mjs";
import { dayHeadroom } from "./budget-guard.mjs";

const INBOX_BADGE = ".sidebar-nav .sidebar-nav-item:nth-child(2) .sidebar-badge";
const badgeIs = (page, want) =>
  page.waitForFunction(
    ([sel, n]) => Number(document.querySelector(sel)?.textContent) === n,
    [INBOX_BADGE, want],
    { timeout: 10_000 },
  );
const activeNavIs = (page, label) =>
  page.waitForFunction(
    (l) => (document.querySelector('.sidebar-nav-item[aria-current="page"]')?.textContent || "").trim().startsWith(l),
    label,
    { timeout: 10_000 },
  );
const navItem = (page, label) => page.locator(".sidebar-nav-item").filter({ hasText: label }).first();

/** 主外壳导航：四页切换（每页以该页独有面板出现为证）+ 日/周/月视图切换。 */
async function nav({ page, step }) {
  const steps = [];
  const panels = [
    ["收件箱", '[aria-label="收件箱待办列表"]', "nav-inbox"],
    ["数据源", '[aria-label="数据源待确认建议列表"]', "nav-datasource"],
    ["统计报告", '[aria-label="统计报告视图"]', "nav-reports"],
    ["日程", ".quick-add-input", "nav-schedule"],
  ];
  for (const [label, panelSel, shot] of panels) {
    steps.push(
      await step(
        `导航→${label}`,
        () => navItem(page, label).click(),
        async () => {
          await activeNavIs(page, label);
          await page.locator(panelSel).first().waitFor({ state: "visible", timeout: 10_000 });
        },
        { evidence: shot },
      ),
    );
  }
  const group = page.getByRole("group", { name: "视图切换" });
  for (const [label, id] of [["周", "week"], ["月", "month"], ["日", "day"]]) {
    steps.push(
      await step(
        `视图→${label}`,
        () => group.getByRole("button", { name: label, exact: true }).click(),
        () =>
          page.waitForFunction(
            (v) => document.querySelector(".schedule-segment.active")?.textContent.trim() === v,
            label,
            { timeout: 10_000 },
          ),
        { evidence: `view-${id}` },
      ),
    );
  }
  return { steps };
}

/** 快捷录入：三符号文法落库（待办 → 徽标 +1；@时间 → 次日画布卡片）+ 后端副作用核验。 */
async function quickAdd({ page, step, assert, api }) {
  const steps = [];
  // 标题带唯一后缀：同一实例上重跑不与上一轮数据撞名
  const tag = Date.now().toString(36).slice(-5);
  const todoTitle = `验证待办-${tag}`;
  const eventTitle = `验证日程-${tag}`;
  const input = page.getByRole("combobox", { name: "快捷录入日程或待办" });
  await input.waitFor({ state: "visible", timeout: 10_000 });
  const before = Number(await page.locator(INBOX_BADGE).textContent());

  steps.push(
    await step(
      `录入待办「${todoTitle} ~30m」`,
      async () => {
        await input.fill(`${todoTitle} ~30m`);
        await input.press("Enter");
      },
      async () => {
        await badgeIs(page, before + 1);
        await page.waitForFunction(
          () => document.querySelector(".quick-add-input")?.value === "",
          null,
          { timeout: 10_000 },
        );
      },
      { evidence: "quick-add-todo" },
    ),
  );
  const todos = await api("GET", "/api/tasks?unscheduled=true");
  const created = todos.find((t) => t.title === todoTitle);
  assert(created, `后端未排期列表中找不到「${todoTitle}」`);
  assert(created.duration_mins === 30, `待办耗时应为 30，实际 ${created.duration_mins}`);

  // 带日期的快捷录入落库后画布自动跳到该日（ScheduleCanvas dispatchCanvasJump），无需手动翻页；
  // 且新卡片须完全落在滚动容器视口内——只 setViewedDate 不滚到录入时刻会让 9:00 的卡片留在视口上方
  //（2026-12-21 BUG-2）。Playwright visible 只要求有盒且未 CSS 隐藏，不要求在滚动视口内，故另立几何谓词
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowLabel = `${tomorrow.getMonth() + 1}月${tomorrow.getDate()}日`;
  // 预置：先把滚动容器推到底部（等价用户拖滚动条）。挂载时滚屏以"现在"红线居中且切日不重定位，
  // 本地 13:30 前跑旅程时旧代码的 9:00 卡也会碰巧在视口内——不推走，红绿判别力就随钟点漂移
  await page.evaluate(() => {
    const el = document.querySelector(".schedule-scroll");
    if (el) el.scrollTop = el.scrollHeight;
  });
  let cardBox = null;
  steps.push(
    await step(
      `录入日程「${eventTitle} @明天9:00 ~1h」→ 画布自动跳到明天、切日视图且新卡片在滚动容器视口内`,
      async () => {
        await input.fill(`${eventTitle} @明天9:00 ~1h`);
        await input.press("Enter");
      },
      async () => {
        await page.locator(".schedule-date").filter({ hasText: tomorrowLabel }).first().waitFor({ state: "visible", timeout: 10_000 });
        // 谓词 = 日视图在场 ∧ 卡片包围盒完全落在 .schedule-scroll 可视区内 ∧ 滚动已落定（scrollTop 连续
        // 300ms 不变——带时间下限的稳定判据，不是裸 sleep：rAF 轮询会在平滑滚动中途命中，首帧几何不是
        // 用户看到的落定态）。命中时返回几何供取证，不 scrollIntoView；卡片已挂载但恒在视口外 → 超时失败
        const handle = await page.waitForFunction(
          (title) => {
            const el = document.querySelector(".schedule-scroll");
            const card = [...document.querySelectorAll(".timeline-event.card")].find((c) => (c.textContent || "").includes(title));
            if (!el || !card) return false;
            if (document.querySelector(".schedule-segment.active")?.textContent.trim() !== "日") return false;
            const c = card.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            if (c.top < r.top || c.bottom > r.bottom) return false;
            const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
            if (el.scrollTop !== w.last) {
              w.last = el.scrollTop;
              w.at = performance.now();
              return false;
            }
            if (performance.now() - w.at < 300) return false;
            return {
              cardTop: Math.round(c.top),
              cardBottom: Math.round(c.bottom),
              containerTop: Math.round(r.top),
              containerBottom: Math.round(r.bottom),
              scrollTop: Math.round(el.scrollTop),
              splitHighlight: card.classList.contains("split-highlight"),
            };
          },
          eventTitle,
          { timeout: 10_000 },
        );
        cardBox = await handle.jsonValue();
      },
      { evidence: "quick-add-event-next-day" },
    ),
  );
  const all = await api("GET", "/api/tasks?start=2000-01-01T00:00:00");
  const event = all.find((t) => t.title === eventTitle);
  assert(event?.start_time, `「${eventTitle}」未带 start_time 落库`);

  steps.push(
    await step(
      "收件箱页看到新待办",
      () => navItem(page, "收件箱").click(),
      () => page.locator(".inbox-todo").filter({ hasText: todoTitle }).first().waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "quick-add-inbox" },
    ),
  );
  return { steps, sideEffects: { todoId: created.id, eventId: event.id, cardBox } };
}

/** 统一搜索：Ctrl+K 与侧栏两入口、结果分组、Esc 关闭。 */
async function search({ page, step, assert }) {
  const steps = [];
  const dialog = page.getByRole("dialog", { name: "搜索" });
  const open = () => dialog.waitFor({ state: "visible", timeout: 10_000 });
  const close = () => dialog.waitFor({ state: "hidden", timeout: 10_000 });
  const esc = () => step("Esc 关闭搜索", () => page.keyboard.press("Escape"), close);

  steps.push(await step("Ctrl+K 唤起搜索", () => page.keyboard.press("Control+k"), open));
  const input = dialog.locator(".search-input");
  steps.push(
    await step(
      "输入「基线待办 1」",
      () => input.fill("基线待办 1"),
      () => dialog.locator(".search-group").first().waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "search-results" },
    ),
  );
  const titles = await dialog.locator(".search-group-title").allTextContents();
  assert(titles.some((t) => t.includes("待办")), `搜索结果未分组出「待办」：${titles.join(" | ")}`);
  assert((await dialog.locator(".search-row").filter({ hasText: "基线待办 1" }).count()) > 0, "结果行不含「基线待办 1」");
  steps.push(await esc());
  steps.push(
    await step("侧栏搜索入口唤起", () => page.locator(".sidebar-search").click(), open, { evidence: "search-from-sidebar" }),
  );
  steps.push(await esc());
  return { steps };
}

/** 设置中心：打开、分区切换（aria-current 跟随）、关闭。 */
async function settings({ page, step }) {
  const steps = [];
  const dialog = page.getByRole("dialog", { name: "设置" });
  steps.push(
    await step("打开设置", () => page.locator(".sidebar-footer").click(), () => dialog.waitFor({ state: "visible", timeout: 10_000 }), {
      evidence: "settings-open",
    }),
  );
  const menu = dialog.getByRole("navigation", { name: "设置分区" });
  for (const [label, id] of [["智能体", "agent"], ["同步备份", "sync"], ["关于我们", "about"]]) {
    steps.push(
      await step(
        `分区→${label}`,
        () => menu.locator(".settings-menu-item").filter({ hasText: label }).first().click(),
        () =>
          page.waitForFunction(
            (l) =>
              [...document.querySelectorAll('.settings-menu-item[aria-current="page"]')].some((b) =>
                (b.textContent || "").includes(l),
              ),
            label,
            { timeout: 10_000 },
          ),
        { evidence: `settings-${id}` },
      ),
    );
  }
  steps.push(
    await step(
      "关闭设置",
      () => page.getByRole("button", { name: "关闭设置" }).click(),
      () => dialog.waitFor({ state: "hidden", timeout: 10_000 }),
    ),
  );
  return { steps };
}

/** 日程助手面板（无模型态）：引导卡可见 + 发送被 no_model 闸门拦下，用户气泡与警示气泡留存可重试。 */
async function copilot({ page, step, assert, api, capture }) {
  const steps = [];
  const models = await api("GET", "/api/models");
  assert(!models.some((m) => m.is_active), "copilot 旅程针对无模型态；已有激活模型时改用真实模型旅程");
  const panel = page.getByRole("region", { name: "日程助手" });
  const expand = page.locator(".schedule-expand-btn");
  if ((await expand.count()) > 0 && (await expand.first().isVisible())) {
    steps.push(await step("展开日程助手面板", () => expand.first().click(), () => panel.waitFor({ state: "visible", timeout: 10_000 })));
  }
  await panel.locator(".copilot-guide-title").filter({ hasText: "未配置模型" }).waitFor({ state: "visible", timeout: 10_000 });
  const shot = await capture("copilot-no-model");
  steps.push({ label: "无模型引导卡可见", ok: true, note: "「未配置模型 / 激活模型后可用」", evidence: shot });

  // 2026-12-21 修复后口径：闸门轮次不落库，CopilotPanel.sendText 的 finally 对错误轮跳过
  // refreshAll()（chatStreamController.shouldReloadHistory），本地 user 气泡 + 警示气泡留存。
  // 断言「重试」钮已渲染（仅 sending=false 即 finally 已跑过时出现）且两气泡同在、
  // 距发送 ≥500ms」——谓词带时间下限，不是裸 sleep；气泡消失即回归
  const question = "帮我安排明天上午写周报";
  const input = panel.getByRole("combobox", { name: "日程助手输入框" });
  await input.fill(question);
  const chatResponse = page.waitForResponse((r) => r.url().includes("/api/ai/chat") && r.request().method() === "POST", { timeout: 15_000 });
  await page.evaluate(() => {
    window.__gateSendAt = performance.now();
  });
  steps.push(
    await step(
      "发送 → 闸门气泡渲染并留存",
      () => panel.getByRole("button", { name: "发送" }).click(),
      () =>
        page.waitForFunction(
          (q) => {
            const el = document.querySelector(".copilot");
            if (!el) return false;
            const retry = el.querySelector(".chat-msg-action-btn.retry");
            const gate = el.querySelector(".copilot-msg.assistant.error");
            const user = [...el.querySelectorAll(".copilot-msg.user")].some((n) => (n.textContent || "").includes(q));
            return !!retry && !!gate && user && performance.now() - window.__gateSendAt >= 500;
          },
          question,
          { timeout: 15_000 },
        ),
      { evidence: "copilot-after-send" },
    ),
  );
  const body = await (await chatResponse).text();
  assert(body.includes('"no_model"'), `闸门 SSE 帧缺 no_model：${body.slice(0, 200)}`);
  const gateText = (await panel.locator(".copilot-msg.assistant.error .copilot-bubble").last().textContent()) ?? "";
  assert(gateText.includes("未激活任何模型"), `闸门气泡文案异常：${gateText}`);
  steps.push({ label: "闸门帧 no_model + 气泡留存「未激活任何模型」（带重试）", ok: true, note: `finally 跳过重拉，user/警示气泡留存：${gateText.trim()}` });
  return { steps };
}

/** 首启入职访谈（仅 up --empty）：向导弹出 → 跳过引导 → onboarded_at 落库。 */
async function onboarding({ page, step, assert, api, state }) {
  assert(state.seeded === false, "首启访谈旅程要求 up --empty 启动");
  const wizard = page.getByRole("dialog", { name: "入职访谈" });
  await wizard.waitFor({ state: "visible", timeout: 10_000 });
  const steps = [
    await step(
      "跳过引导",
      () => wizard.getByRole("button", { name: "跳过引导" }).click(),
      () => wizard.waitFor({ state: "hidden", timeout: 10_000 }),
      { evidence: "onboarding-skipped" },
    ),
  ];
  const s = await api("GET", "/api/settings");
  assert(s.onboarded_at, "跳过后 onboarded_at 仍为空");
  return { steps };
}

/** 收件箱单卡「智能安排」：纯规则直落（use_ai=False），无需模型。 */
async function smartSchedule({ page, step, assert, api }) {
  const steps = [];
  await step("导航→收件箱", () => navItem(page, "收件箱").click(), () =>
    page.locator('[aria-label="收件箱待办列表"]').first().waitFor({ state: "visible", timeout: 10_000 }),
  );
  const before = await api("GET", "/api/tasks?unscheduled=true");
  const target = before.find((t) => !t.project_id && !t.start_time);
  assert(target, "收件箱无未排期无项目待办可安排");
  // 标题精确匹配：hasText 是子串匹配，「基线待办 1」会同时命中「基线待办 10」
  const card = page.locator(".inbox-todo").filter({ has: page.getByText(target.title, { exact: true }) }).first();
  await card.waitFor({ state: "visible", timeout: 10_000 });
  await card.hover();
  steps.push(
    await step(
      `「${target.title}」智能安排 → 卡片离开收件箱`,
      () => card.getByRole("button", { name: "智能安排" }).click(),
      () => card.waitFor({ state: "hidden", timeout: 30_000 }),
      { evidence: "smart-schedule" },
    ),
  );
  const after = await api("GET", "/api/tasks?unscheduled=true");
  assert(!after.some((t) => t.id === target.id), `「${target.title}」仍在未排期列表`);
  const all = await api("GET", "/api/tasks?start=2000-01-01T00:00:00");
  assert(all.find((t) => t.id === target.id)?.start_time, `「${target.title}」未带 start_time 落库`);
  steps.push({ label: "后端核验：待办已带 start_time", ok: true });
  return { steps, sideEffects: { scheduledTaskId: target.id } };
}

// —— 真实模型旅程（up --with-model）——
// 流式过程的打字态 / 首个助手气泡 / 错误气泡都是瞬态 DOM，出现即记（MutationObserver），
// 完成态以「停止生成钮消失 + 打字态消失 + 末气泡有内容」判定

async function watchStream(page, containerSel, typingSel, assistantSel, errorSel) {
  await page.evaluate(
    ([c, typing, assistant, error]) => {
      window.__streamWatch = { sendAt: null, baseCount: 0, assistantSel: assistant, typingSeen: 0, firstTextAt: null, errors: [] };
      const sink = window.__streamWatch;
      const noteText = () => {
        // 首个有内容的助手气泡 = 首个 delta 落地（统计问答发送即插入空气泡，气泡出现时刻不是首 token）；
        // 只看发送后新增的气泡——历史轮次的旧气泡已有文本，不能当本轮首 token
        if (sink.firstTextAt !== null || sink.sendAt === null) return;
        const bubbles = document.querySelectorAll(sink.assistantSel);
        for (let i = sink.baseCount; i < bubbles.length; i++) {
          if ((bubbles[i].textContent || "").trim()) {
            sink.firstTextAt = performance.now();
            return;
          }
        }
      };
      new MutationObserver((muts) => {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            const hit = (sel) => n.matches?.(sel) || n.querySelector?.(sel);
            if (hit(typing)) sink.typingSeen += 1;
            const err = hit(error);
            if (err) sink.errors.push(err.textContent || "");
          }
        }
        noteText();
      }).observe(document.querySelector(c), { childList: true, subtree: true, characterData: true });
    },
    [containerSel, typingSel, assistantSel, errorSel],
  );
}

function ttfbOf(watch) {
  return watch.firstTextAt !== null && watch.sendAt !== null ? Math.round(watch.firstTextAt - watch.sendAt) : null;
}

async function markSend(page) {
  await page.evaluate(() => {
    const sink = window.__streamWatch;
    sink.baseCount = document.querySelectorAll(sink.assistantSel).length;
    sink.sendAt = performance.now();
  });
}

async function ensureCopilotOpen({ page, step }) {
  const panel = page.getByRole("region", { name: "日程助手" });
  const expand = page.locator(".schedule-expand-btn");
  if ((await expand.count()) > 0 && (await expand.first().isVisible())) {
    await step("展开日程助手面板", () => expand.first().click(), () => panel.waitFor({ state: "visible", timeout: 10_000 }));
  }
  return panel;
}

/** 日程助手流式问答（真实模型）：打字态 → delta 流 → 回复气泡 → 历史落库。 */
async function copilotChat({ page, step, assert, api, state }) {
  assert(state.model, "真实模型旅程要求 up --with-model");
  const panel = await ensureCopilotOpen({ page, step });
  const input = panel.getByRole("combobox", { name: "日程助手输入框" });
  assert(!(await input.isDisabled()), "模型已激活但输入框仍禁用");
  const before = await api("GET", "/api/ai/messages");
  await watchStream(page, ".copilot", ".copilot-typing", ".copilot-msg.assistant", ".copilot-msg.error");
  await input.fill("请用一句话介绍你自己，不超过 50 个字。");
  const chatResponse = page.waitForResponse((r) => r.url().includes("/api/ai/chat") && r.request().method() === "POST", { timeout: 30_000 });
  const rec = await step(
    "发送 → 流式回复完成",
    async () => {
      await markSend(page);
      await panel.getByRole("button", { name: "发送" }).click();
    },
    () =>
      page.waitForFunction(
        () => {
          const bubbles = [...document.querySelectorAll(".copilot-msg.assistant")];
          const last = bubbles[bubbles.length - 1];
          return (
            !!last &&
            (last.textContent || "").trim().length >= 10 &&
            !document.querySelector(".copilot-typing") &&
            !document.querySelector('.copilot button[aria-label="停止生成"]')
          );
        },
        null,
        { timeout: 180_000 },
      ),
    { evidence: "copilot-chat-reply" },
  );
  const body = await (await chatResponse).text();
  const watch = await page.evaluate(() => window.__streamWatch);
  const ttfbMs = ttfbOf(watch);
  const deltaFrames = (body.match(/"type":\s*"delta"/g) || []).length;
  rec.label += `（首 token ${ttfbMs ?? "?"} ms · delta 帧 ${deltaFrames}）`;
  assert(watch.typingSeen > 0, "未见「思考中…」打字态");
  assert(deltaFrames > 0, "SSE 流无 delta 帧（非流式）");
  assert(watch.errors.length === 0, `出现错误气泡：${watch.errors.join(" | ")}`);
  const after = await api("GET", "/api/ai/messages");
  assert(after.length > before.length && after[after.length - 1].role === "assistant", "后端消息历史未落本轮回复");
  return { steps: [rec], metrics: { ttfbMs, totalMs: rec.ms, deltaFrames } };
}

/** 统计问答（真实模型）：统计报告页快捷提问胶囊 → 流式回复 → stats 消息落库。 */
async function statsChat({ page, step, assert, api, state }) {
  assert(state.model, "真实模型旅程要求 up --with-model");
  await step("导航→统计报告", () => navItem(page, "统计报告").click(), async () => {
    await activeNavIs(page, "统计报告");
    await page.locator('[aria-label="统计报告视图"]').first().waitFor({ state: "visible", timeout: 10_000 });
  });
  const chat = page.getByRole("region", { name: "统计问答" });
  await chat.waitFor({ state: "visible", timeout: 10_000 });
  const before = await api("GET", "/api/stats/messages");
  await watchStream(page, ".stats-chat-panel", ".stats-typing", ".stats-msg.assistant", ".stats-msg.error");
  // 快捷提问胶囊只在无历史消息时显示；同一实例重跑过则改走输入框提问
  const chip = chat.getByRole("group", { name: "快捷提问" }).locator(".stats-quick-prompt").first();
  const hasChip = await chip.waitFor({ state: "visible", timeout: 5_000 }).then(() => true).catch(() => false);
  let questionLabel;
  let send;
  if (hasChip) {
    questionLabel = (await chip.textContent())?.trim();
    send = async () => chip.click();
  } else {
    questionLabel = "最近 7 天我完成了多少任务？";
    const input = chat.getByRole("combobox", { name: "统计问答输入框" });
    await input.fill(questionLabel);
    send = async () => chat.getByRole("button", { name: "发送" }).click();
  }
  const rec = await step(
    `${hasChip ? `快捷提问「${questionLabel}」` : `提问「${questionLabel}」`} → 流式回复完成`,
    async () => {
      await markSend(page);
      await send();
    },
    () =>
      page.waitForFunction(
        () => {
          const bubbles = [...document.querySelectorAll(".stats-msg.assistant .stats-bubble")];
          const last = bubbles[bubbles.length - 1];
          return (
            !!last &&
            !last.classList.contains("streaming") &&
            (last.textContent || "").trim().length >= 5 &&
            !document.querySelector(".stats-typing") &&
            !document.querySelector('.stats-chat-panel button[aria-label="停止生成"]')
          );
        },
        null,
        { timeout: 180_000 },
      ),
    { evidence: "stats-chat-reply" },
  );
  const watch = await page.evaluate(() => window.__streamWatch);
  const ttfbMs = ttfbOf(watch);
  rec.label += `（首 token ${ttfbMs ?? "?"} ms）`;
  assert(watch.typingSeen > 0, "未见统计问答「思考中…」打字态");
  assert(watch.errors.length === 0, `出现错误气泡：${watch.errors.join(" | ")}`);
  const after = await api("GET", "/api/stats/messages");
  assert(after.length > before.length && after[after.length - 1].role === "assistant", "统计问答消息未落库");
  return { steps: [rec], metrics: { ttfbMs, totalMs: rec.ms } };
}

/**
 * 对话排期（真实模型）：「把收件箱里的待办都排了」→ 批量排期确认弹窗（bulk 帧）或
 * 排期草案卡（draft 帧）→ 确认/采纳 → 待办全部落排期。两条都是产品的合法呈现路径。
 */
async function chatPlanDraft({ page, step, assert, api, state, capture }) {
  assert(state.model, "真实模型旅程要求 up --with-model");
  const unscheduled = await api("GET", "/api/tasks?unscheduled=true");
  const before = unscheduled.length;
  assert(before >= 3, `需 ≥3 条未排期待办，实际 ${before}`);
  // 预算护栏（2026-12-29 实证）：前序旅程落的 FREQ=DAILY 系列按日展开后把规划视野内每一天都撑过工时预算，
  // 规划器必然 0 槽、模型改走文字回复——再等弹窗 180s 只是白等。按后端口径算 plan_slots 搜索视野
  // （range(SLOT_MAX_DAYS + 1) = 今天起 8 日）的每日余量，连最短候选（bulk 短路对无时长取 60）都放不下
  // 即报前置不满足（now-follow 钳位护栏同款）。
  const p = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const horizonEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 8);
  const scheduled = await api(
    "GET",
    `/api/tasks?start=${today}T00:00:00&end=${horizonEnd.getFullYear()}-${p(horizonEnd.getMonth() + 1)}-${p(horizonEnd.getDate())}T00:00:00`,
  );
  const settings = await api("GET", "/api/settings");
  const headroom = dayHeadroom(scheduled, { fromDay: today, days: 8, budgetMin: settings.work_minutes_per_day });
  // 规划器只取前 PLANNER_MAX_CANDIDATES = 20 条候选（agents/common.py，与 /api/tasks?unscheduled=true 同序），最短时长按同一子集算
  const minDur = Math.min(...unscheduled.slice(0, 20).map((t) => t.duration_mins || 60));
  // 今天只余 calendar_end − now 的钟点窗口（槽须 ≥ now），放不下最短候选时「空日豁免」不算数
  const todayLeftMin = Math.max(0, settings.calendar_end_min - (now.getHours() * 60 + now.getMinutes()));
  const todayRoom = todayLeftMin < minDur ? 0 : headroom[0].headroomMin ?? Infinity;
  const maxHeadroom = Math.max(todayRoom, ...headroom.slice(1).map((d) => d.headroomMin ?? Infinity));
  // 失败路径上任一天为空日（null）都会让 maxHeadroom = Infinity 而通过，故此处 headroomMin 恒非 null
  const fmtDay = (d, i) => (i === 0 && todayLeftMin < minDur ? `${d.day.slice(5)} 钟点仅余 ${todayLeftMin}m` : `${d.day.slice(5)} 余 ${d.headroomMin}m`);
  assert(
    maxHeadroom >= minDur,
    `规划视野 8 日内每日预算余量都放不下最短候选（${minDur} 分钟）：${headroom.map(fmtDay).join("、")}——前序旅程的重复系列会撑爆日预算，须在新鲜实例上跑（features/chat-plan-draft.md Gotchas）`,
  );
  const panel = await ensureCopilotOpen({ page, step });
  const input = panel.getByRole("combobox", { name: "日程助手输入框" });
  await input.fill("把收件箱里的待办都排了");
  const outcome = { path: null, count: 0 };
  const steps = [
    await step(
      "对话 → 排期草案呈现",
      () => panel.getByRole("button", { name: "发送" }).click(),
      async () => {
        const handle = await page.waitForFunction(
          () => {
            if (document.querySelector('[role="dialog"][aria-label^="批量排期确认"]')) return "bulk";
            const card = document.querySelector(".copilot-proposal:not(.settled)");
            if (card && card.querySelector(".copilot-proposal-item")) return "draft";
            return false;
          },
          null,
          { timeout: 180_000 },
        );
        outcome.path = await handle.jsonValue();
      },
      { evidence: "chat-plan-draft" },
    ),
  ];
  if (outcome.path === "bulk") {
    const dialog = page.getByRole("dialog", { name: /批量排期确认/ });
    outcome.count = await dialog.locator(".bulk-row").count();
    assert(outcome.count >= 1, "批量排期弹窗无条目");
    steps.push(
      await step(
        `确认排期（${outcome.count} 条）→ 弹窗关闭`,
        () => dialog.getByRole("button", { name: /确认排期/ }).click(),
        () => dialog.waitFor({ state: "hidden", timeout: 30_000 }),
      ),
    );
  } else {
    const card = page.locator(".copilot-proposal:not(.settled)").first();
    outcome.count = await card.locator(".copilot-proposal-item").count();
    assert(outcome.count >= 1, "排期草案卡无条目");
    steps.push(
      await step(
        `采纳草案（${outcome.count} 条）→ 卡片结清`,
        () => card.locator(".copilot-prop-btn.primary").first().click(),
        () => page.waitForFunction(() => !document.querySelector(".copilot-proposal:not(.settled)"), null, { timeout: 30_000 }),
      ),
    );
  }
  const after = await api("GET", "/api/tasks?unscheduled=true");
  const applied = before - after.length;
  assert(applied >= outcome.count, `落库 ${applied} 条少于草案 ${outcome.count} 条`);
  steps.push({ label: `后端核验：${applied} 条待办已落排期（路径 ${outcome.path}）`, ok: true, evidence: await capture("chat-plan-applied") });
  return { steps, sideEffects: { path: outcome.path, scheduled: applied } };
}

// —— 窗口失焦收起（2026-12-28 window-blur-collapse）——
// 「点外收起」的「外」从卡片外扩到窗口外：任何焦点离开（点桌面 / 切应用 / 两窗互切）= 编辑结束。
// 制造「点桌面」= 经 Tauri set_focus 把系统焦点真实移给另一窗（WM_KILLFOCUS → WebView2 焦点链路 →
// DOM blur）；Playwright 合成事件不动 OS 焦点。PATCH 次数在接管页的网络边界计（后端无 access log）。

/** 两窗前置：显示小部件（conf 默认隐藏）→ 重载小部件回干净态 → 系统焦点移到 focus 窗口并核实到位。 */
async function prepareTwoWindows(ctx, focus) {
  const { page, widget } = ctx;
  ctx.assert(widget, "小部件 webview（widget.html）不在 CDP 目标列表——两窗旅程须 dev 真机壳");
  await showWidget(page);
  await widget.reload({ waitUntil: "load", timeout: 60_000 });
  await waitWidgetReady(widget);
  await ensureFocus(ctx, focus);
}

/** 把系统焦点移到 label 窗口并以 document.hasFocus() 核实（noDefaults 接管下 = 真实 OS 焦点）。 */
async function ensureFocus(ctx, label) {
  const target = label === "main" ? ctx.page : ctx.widget;
  await focusWindow(ctx.page, label);
  let ok = await waitFocused(target, true);
  if (!ok) {
    await target.bringToFront();
    ok = await waitFocused(target, true);
  }
  ctx.assert(ok, `${label} 窗口未取得系统焦点（set_focus 被 Windows 前台锁拦截？）——点一下验证窗口后重跑`);
}

/** 按标题精确匹配主窗 / 小部件待办卡（hasText 是子串匹配，「基线待办 1」会命中「基线待办 10」）。 */
const todoCard = (scope, title) => scope.locator(".inbox-todo").filter({ has: scope.getByText(title, { exact: true }) }).first();

/** 后端「未排期待办」里按标题精确找一条无项目待办（待办卡旅程的目标；种子标题前缀「基线待办」）。 */
async function pickFreeTodo(api) {
  const todos = await api("GET", "/api/tasks?unscheduled=true");
  return todos.find((t) => !t.project_id && !t.start_time && !t.recurrence_rule && t.title.startsWith("基线待办"));
}

/** 焦点移给另一窗并核验两侧真实焦点态（被测窗失焦、对侧窗得焦）；否则本步不可判。 */
async function focusLeaves(ctx, from, to) {
  const source = from === "main" ? ctx.page : ctx.widget;
  const sink = to === "main" ? ctx.page : ctx.widget;
  await focusWindow(ctx.page, to);
  ctx.assert(await waitFocused(source, false, 3_000), `${from} 未失焦——set_focus 未生效，本步不可判`);
  ctx.assert(await waitFocused(sink, true, 3_000), `${to} 未取得焦点——set_focus 未生效，本步不可判`);
}

/** 写请求计数核验：跨页合计恰 n 次 PATCH 后停计数，返回一条后端核验步骤记录。 */
function expectWrites(ctx, writes, n, label) {
  ctx.assert(writes.count() === n, `后端应恰收到 ${n} 次 PATCH，实际 ${writes.count()}：${writes.urls.join(" | ")}`);
  writes.stop();
  return { label, ok: true };
}

/** 明天的日期片段（种子今天恒空，旅程专用日程经 REST 落在明天）。 */
function tomorrowParts() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return { iso: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, label: `${d.getMonth() + 1}月${d.getDate()}日` };
}

/** 经 REST 在明天 18:00 落一条 1h 日程（可选每日重复），再重载主窗使其进画布；回到主窗焦点。 */
async function seedTomorrowEvent(ctx, title, { recurrence } = {}) {
  const { page } = ctx;
  const { iso } = tomorrowParts();
  const created = await ctx.api("POST", "/api/tasks", {
    title,
    priority: 2,
    start_time: `${iso}T18:00:00`,
    end_time: `${iso}T19:00:00`,
    ...(recurrence ? { recurrence_rule: "FREQ=DAILY" } : {}),
  });
  await page.reload({ waitUntil: "load", timeout: 60_000 });
  await waitReady(page, { seeded: ctx.state.seeded, strict: false });
  await ensureFocus(ctx, "main");
  return created;
}

/** 主窗日视图翻到明天，并把目标卡片滚进滚动容器视口、等滚动落定（scrollTop 连续 300ms 不变）。 */
async function gotoTomorrow(ctx, steps, title) {
  const { page, step } = ctx;
  const { label } = tomorrowParts();
  steps.push(
    await step(
      "翻到明天",
      () => page.getByRole("button", { name: "后一天" }).click(),
      () => page.locator(".schedule-date").filter({ hasText: label }).first().waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "blur-tomorrow" },
    ),
  );
  const card = page.locator(".timeline-event.card").filter({ hasText: title }).first();
  await card.waitFor({ state: "visible", timeout: 10_000 });
  // 挂载/切日不重定位，18:00 卡是否在视口内随钟点漂移——显式滚到卡片是前置动作，不是被验行为
  await card.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForFunction(
    (t) => {
      const el = document.querySelector(".schedule-scroll");
      const c = [...document.querySelectorAll(".timeline-event.card")].find((n) => (n.textContent || "").includes(t));
      if (!el || !c) return false;
      const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
      if (el.scrollTop !== w.last) {
        w.last = el.scrollTop;
        w.at = performance.now();
        return false;
      }
      return performance.now() - w.at >= 300;
    },
    title,
    { timeout: 10_000 },
  );
  return card;
}

/** 展开一张待办卡并写入备注（主窗 / 小部件同一套句柄），等卡展开且备注框值到位。 */
async function expandWithNote(step, scope, card, note, evidence) {
  await card.hover();
  return step(
    `展开「${(await card.locator(".inbox-todo-title").textContent())?.trim()}」并改备注`,
    async () => {
      await card.getByRole("button", { name: "编辑" }).click();
      await card.locator(".inbox-todo-note").fill(note);
    },
    () =>
      scope.waitForFunction(
        ([s, v]) => document.querySelector(s)?.value === v && document.querySelectorAll(".inbox-todo.expanded").length === 1,
        [".inbox-todo.expanded .inbox-todo-note", note],
        { timeout: 10_000 },
      ),
    { evidence },
  );
}

/** J1：主窗待办卡改备注 → 焦点移给小部件 → 卡收起、备注落盘、恰一次 PATCH；反向：移动主窗卡不收起。 */
async function blurTodoMain(ctx) {
  const { page, step, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "main");
  steps.push(
    await step("导航→收件箱", () => navItem(page, "收件箱").click(), () =>
      page.locator('[aria-label="收件箱待办列表"]').first().waitFor({ state: "visible", timeout: 10_000 }),
    ),
  );
  const target = await pickFreeTodo(api);
  ctx.assert(target, "收件箱无无项目未排期待办");
  const note = `失焦备注-${Date.now().toString(36).slice(-5)}`;
  const card = todoCard(page, target.title);
  steps.push(await expandWithNote(step, page, card, note, "blur-todo-main-expanded"));
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${target.id}`);
  steps.push(
    await step(
      "焦点移给小部件 → 卡收起",
      () => focusLeaves(ctx, "main", "widget"),
      () => page.waitForFunction(() => !document.querySelector(".inbox-todo.expanded"), null, { timeout: 10_000 }),
      { evidence: "blur-todo-main-collapsed" },
    ),
  );
  const saved = (await api("GET", "/api/tasks?unscheduled=true")).find((t) => t.id === target.id);
  ctx.assert(saved?.notes === note, `备注未持久化：后端 notes=${JSON.stringify(saved?.notes)}，期望「${note}」`);
  ctx.assert(writes.count() === 1, `后端应恰收到一次 PATCH，实际 ${writes.count()}：${writes.urls.join(" | ")}`);
  writes.stop();
  steps.push({ label: `后端核验：备注已落盘 · PATCH ×1`, ok: true });

  // 反向：窗口几何变化而焦点不变，卡保持展开。真实「拖标题栏」会进 OS 模态移动循环，Playwright 驱动不了，
  // 以 setPosition 近似（同一 WM 窗口消息族、不触焦点变更）；真实拖拽列 docs/manual-tests.md 人工项
  await ensureFocus(ctx, "main");
  await card.hover();
  await card.getByRole("button", { name: "编辑" }).click();
  await card.locator(".inbox-todo-note").fill(`${note}-moved`);
  steps.push(
    await step(
      "再次展开后移动主窗（+40px）→ 卡保持展开、主窗仍有焦点",
      () =>
        page.evaluate(async () => {
          const inv = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
          const p = await inv("plugin:window|outer_position", { label: "main" });
          // 位置枚举外部标签序列化（@tauri-apps/api Position[SERIALIZE_TO_IPC_FN] 同形）
          await inv("plugin:window|set_position", { label: "main", value: { Physical: { x: p.x + 40, y: p.y } } });
          window.__qaMoveAt = performance.now();
        }),
      () =>
        page.waitForFunction(
          () => performance.now() - window.__qaMoveAt >= 500 && !!document.querySelector(".inbox-todo.expanded") && document.hasFocus(),
          null,
          { timeout: 5_000 },
        ),
      { evidence: "blur-todo-main-moved" },
    ),
  );
  steps.push(await step("收起（显式按钮）", () => card.getByRole("button", { name: "收起" }).click(), () =>
    page.waitForFunction(() => !document.querySelector(".inbox-todo.expanded"), null, { timeout: 10_000 }),
  ));

  // 标题内联编辑中切出：input 自身 onBlur 先提交标题，再轮到收卡——刻意不设 editingId 守卫（Esc 路径有）。
  // 卡按标题定位，编辑后 input 的 value 不是文本内容，改用 .expanded 作用域取 input；收起后再按新标题找卡
  const newTitle = `失焦标题-${Date.now().toString(36).slice(-5)}`;
  await card.hover();
  await card.getByRole("button", { name: "编辑" }).click();
  await card.locator(".inbox-todo-title").dblclick();
  await page.locator(".inbox-todo.expanded .inbox-todo-title-input").fill(newTitle);
  const titleWrites = trackWrites(ctx.browser, "PATCH", `/api/tasks/${target.id}`);
  steps.push(
    await step(
      "标题内联编辑中焦点移给小部件 → 标题先提交、卡收起",
      () => focusLeaves(ctx, "main", "widget"),
      () =>
        page.waitForFunction(
          () => !document.querySelector(".inbox-todo.expanded") && !document.querySelector(".inbox-todo-title-input"),
          null,
          { timeout: 10_000 },
        ),
      { evidence: "blur-todo-main-title" },
    ),
  );
  const retitled = (await api("GET", "/api/tasks?unscheduled=true")).find((t) => t.id === target.id);
  ctx.assert(retitled?.title === newTitle, `标题未持久化：后端 title=${JSON.stringify(retitled?.title)}，期望「${newTitle}」`);
  steps.push(expectWrites(ctx, titleWrites, 1, "后端核验：标题已落盘 · PATCH ×1"));
  await todoCard(page, newTitle).waitFor({ state: "visible", timeout: 10_000 });
  steps.push({ label: "列表按新标题渲染", ok: true });
  return { steps, sideEffects: { todoId: target.id, patchCount: 1 } };
}

/** J2：小部件待办卡改备注 → 焦点移给主窗 → 卡收起、备注落盘、恰一次 PATCH。 */
async function blurTodoWidget(ctx) {
  const { widget, api } = ctx;
  const widgetCtx = ctx.on(widget);
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const target = await pickFreeTodo(api);
  ctx.assert(target, "收件箱无无项目未排期待办");
  const note = `小部件失焦备注-${Date.now().toString(36).slice(-5)}`;
  const card = todoCard(widget, target.title);
  steps.push(await expandWithNote(widgetCtx.step, widget, card, note, "blur-todo-widget-expanded"));
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${target.id}`);
  steps.push(
    await widgetCtx.step(
      "焦点移给主窗 → 小部件卡收起",
      () => focusLeaves(ctx, "widget", "main"),
      () => widget.waitForFunction(() => !document.querySelector(".inbox-todo.expanded"), null, { timeout: 10_000 }),
      { evidence: "blur-todo-widget-collapsed" },
    ),
  );
  const saved = (await api("GET", "/api/tasks?unscheduled=true")).find((t) => t.id === target.id);
  ctx.assert(saved?.notes === note, `备注未持久化：后端 notes=${JSON.stringify(saved?.notes)}，期望「${note}」`);
  steps.push(expectWrites(ctx, writes, 1, "后端核验：备注已落盘 · PATCH ×1"));
  return { steps, sideEffects: { todoId: target.id, patchCount: 1 } };
}

/** J3：主窗浮层（非重复）改备注 → 焦点移走 → 关闭、备注落盘、恰一次 PATCH。 */
async function blurDetailNote(ctx) {
  const { page, step, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "main");
  const title = `失焦日程-${Date.now().toString(36).slice(-5)}`;
  const created = await seedTomorrowEvent(ctx, title);
  const card = await gotoTomorrow(ctx, steps, title);
  const detail = page.getByRole("dialog", { name: "日程详情" });
  const note = `浮层失焦备注-${Date.now().toString(36).slice(-5)}`;
  steps.push(
    await step(
      `点开「${title}」浮层并改备注`,
      async () => {
        await card.click();
        await detail.locator(".schedule-detail-note").fill(note);
      },
      async () => {
        await detail.locator(".schedule-detail-note").waitFor({ state: "visible", timeout: 10_000 });
        await page.waitForFunction((v) => document.querySelector(".schedule-detail-note")?.value === v, note, { timeout: 10_000 });
      },
      { evidence: "blur-detail-note-open" },
    ),
  );
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${created.id}`);
  steps.push(
    await step(
      "焦点移给小部件 → 浮层关闭",
      () => focusLeaves(ctx, "main", "widget"),
      () => detail.waitFor({ state: "hidden", timeout: 10_000 }),
      { evidence: "blur-detail-note-closed" },
    ),
  );
  const all = await api("GET", `/api/tasks?start=${tomorrowParts().iso}T00:00:00`);
  const saved = all.find((t) => t.id === created.id);
  ctx.assert(saved?.notes === note, `备注未持久化：后端 notes=${JSON.stringify(saved?.notes)}，期望「${note}」`);
  steps.push(expectWrites(ctx, writes, 1, "后端核验：备注已落盘 · PATCH ×1"));

  // 项目下拉开着时切出：菜单不单独挂失焦监听，浮层关闭后由既有的浮层切换重置 effect 一并收掉，零写请求
  const menuWrites = trackWrites(ctx.browser, "PATCH", `/api/tasks/${created.id}`);
  steps.push(
    await step(
      "重开浮层 → 打开项目下拉 → 焦点移给小部件 → 浮层与菜单一并关闭",
      async () => {
        await ensureFocus(ctx, "main");
        await card.click();
        await detail.locator(".schedule-detail-project-btn").click();
        await page.locator(".schedule-detail-project-menu").waitFor({ state: "visible", timeout: 10_000 });
        await focusLeaves(ctx, "main", "widget");
      },
      async () => {
        await detail.waitFor({ state: "hidden", timeout: 10_000 });
        await page.locator(".schedule-detail-project-menu").waitFor({ state: "hidden", timeout: 10_000 });
      },
      { evidence: "blur-detail-note-menu-closed" },
    ),
  );
  steps.push(expectWrites(ctx, menuWrites, 0, "项目下拉随浮层关闭 · 零写请求"));
  return { steps, sideEffects: { eventId: created.id, patchCount: 1 } };
}

/** J4：主窗浮层（重复）改优先级出范围气泡 → 焦点移走 → 浮层关、零 PATCH、重开无残留气泡。 */
async function blurDetailRecurring(ctx) {
  const { page, step, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "main");
  const title = `失焦重复-${Date.now().toString(36).slice(-5)}`;
  const created = await seedTomorrowEvent(ctx, title, { recurrence: true });
  const card = await gotoTomorrow(ctx, steps, title);
  const detail = page.getByRole("dialog", { name: "日程详情" });
  const apply = page.getByRole("dialog", { name: "修改范围", exact: true });
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${created.id}`);
  steps.push(
    await step(
      `点开重复日程浮层 → 改优先级 → 弹「修改范围：」`,
      async () => {
        await card.click();
        await detail.locator(".inbox-todo-prio-item[aria-label='优先级高']").click();
      },
      () => apply.waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "blur-detail-recurring-ask" },
    ),
  );
  steps.push(
    await step(
      "焦点移给小部件 → 浮层与范围气泡一并关闭",
      () => focusLeaves(ctx, "main", "widget"),
      async () => {
        await detail.waitFor({ state: "hidden", timeout: 10_000 });
        await apply.waitFor({ state: "hidden", timeout: 10_000 });
      },
      { evidence: "blur-detail-recurring-closed" },
    ),
  );
  const all = await api("GET", `/api/tasks?start=${tomorrowParts().iso}T00:00:00`);
  const saved = all.find((t) => t.id === created.id);
  ctx.assert(saved?.priority === "medium", `未选范围的优先级改动不得落库：后端 priority=${saved?.priority}，期望 medium`);
  steps.push(expectWrites(ctx, writes, 0, "后端核验：零 PATCH、优先级未变"));
  steps.push(
    await step(
      "重开浮层 → 无残留范围气泡（≥400ms 稳定窗）",
      async () => {
        await page.evaluate(() => {
          window.__qaReopenAt = performance.now();
        });
        await card.click();
      },
      () =>
        page.waitForFunction(
          () =>
            !!document.querySelector('.schedule-detail[role="dialog"]') &&
            performance.now() - window.__qaReopenAt >= 400 &&
            !document.querySelector(".schedule-detail-apply"),
          null,
          { timeout: 10_000 },
        ),
      { evidence: "blur-detail-recurring-reopened" },
    ),
  );
  return { steps, sideEffects: { eventId: created.id, patchCount: 0 } };
}

/** J5：拖重复日程出三问气泡 → 焦点移走 → 气泡消失、卡片回原位、零 PATCH。 */
async function blurScopeAsk(ctx) {
  const { page, step, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "main");
  const title = `失焦拖拽-${Date.now().toString(36).slice(-5)}`;
  const created = await seedTomorrowEvent(ctx, title, { recurrence: true });
  const card = await gotoTomorrow(ctx, steps, title);
  const ask = page.locator(".series-scope-ask");
  const box = await card.boundingBox();
  ctx.assert(box, "卡片无盒");
  const topBefore = await card.evaluate((el) => el.style.top);
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${created.id}`);
  steps.push(
    await step(
      "拖动重复日程下移 1h → 弹三问气泡、卡片停在落点",
      async () => {
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 80, { steps: 12 });
        await page.mouse.up();
      },
      () => ask.waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "blur-scope-ask-open" },
    ),
  );
  const topDragged = await card.evaluate((el) => el.style.top);
  ctx.assert(topDragged !== topBefore, `拖拽预览未生效：top ${topBefore} → ${topDragged}`);
  steps.push(
    await step(
      "焦点移给小部件 → 气泡消失、卡片回原位",
      () => focusLeaves(ctx, "main", "widget"),
      () =>
        page.waitForFunction(
          ([t, title]) => {
            if (document.querySelector(".series-scope-ask")) return false;
            const c = [...document.querySelectorAll(".timeline-event.card")].find((n) => (n.textContent || "").includes(title));
            return !!c && !c.classList.contains("dragging") && c.style.top === t;
          },
          [topBefore, title],
          { timeout: 10_000 },
        ),
      { evidence: "blur-scope-ask-cancelled" },
    ),
  );
  const all = await api("GET", `/api/tasks?start=${tomorrowParts().iso}T00:00:00`);
  const saved = all.find((t) => t.id === created.id);
  ctx.assert(saved?.start_time?.endsWith("T18:00:00"), `未选范围的拖拽不得落库：start_time=${saved?.start_time}`);
  steps.push(expectWrites(ctx, writes, 0, "后端核验：零 PATCH、时间未变"));
  return { steps, sideEffects: { eventId: created.id, patchCount: 0 } };
}

/** J6：小部件展开卡改优先级 → 焦点进 tablist 按 → 切「今日」→ 草稿落盘（恰一次 PATCH）。 */
async function widgetTabFlush(ctx) {
  const { widget, api } = ctx;
  const widgetCtx = ctx.on(widget);
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const target = await pickFreeTodo(api);
  ctx.assert(target, "收件箱无无项目未排期待办");
  const want = target.priority === "high" ? "低" : "高"; // 后端 priority 为 high/medium/low 字符串
  const wantKey = want === "高" ? "high" : "low";
  const card = todoCard(widget, target.title);
  await card.hover();
  steps.push(
    await widgetCtx.step(
      `展开「${target.title}」→ 优先级改「${want}」（仅草稿）`,
      async () => {
        await card.getByRole("button", { name: "编辑" }).click();
        await card.locator(`.inbox-todo-prio-item[aria-label='优先级${want}']`).click();
      },
      () => widget.waitForFunction((a) => document.querySelector(`.inbox-todo.expanded .inbox-todo-prio-item[aria-label='${a}']`)?.getAttribute("aria-pressed") === "true", `优先级${want}`, { timeout: 10_000 }),
      { evidence: "widget-tab-flush-draft" },
    ),
  );
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${target.id}`);
  // 焦点经 DOM focus 进入 tablist（不产生 pointerdown——点击会先走点外收起），再按方向键切 tab
  steps.push(
    await widgetCtx.step(
      "焦点进 tablist 按 → 切到「今日」→ 展开卡随 tab 切换落盘收起",
      async () => {
        await widget.getByRole("tab", { name: /收件箱/ }).focus();
        await widget.keyboard.press("ArrowRight");
      },
      () =>
        widget.waitForFunction(
          () => {
            const on = document.querySelector('.widget-tab[aria-selected="true"]');
            return !!on && on.textContent.includes("今日") && !document.querySelector(".inbox-todo.expanded");
          },
          null,
          { timeout: 10_000 },
        ),
      { evidence: "widget-tab-flush-switched" },
    ),
  );
  const saved = (await api("GET", "/api/tasks?unscheduled=true")).find((t) => t.id === target.id);
  ctx.assert(saved?.priority === wantKey, `切 tab 后优先级草稿应落盘：后端 priority=${saved?.priority}，期望 ${wantKey}`);
  steps.push(expectWrites(ctx, writes, 1, "后端核验：优先级已落盘 · PATCH ×1"));
  return { steps, sideEffects: { todoId: target.id, patchCount: 1 } };
}

// —— 日程详情浮层五态截图（schedule-detail-popover-unify）——
// 段①「迁出零行为变化」判据：改前改后同一旅程的截图与 DOM 摘要一致；段②两窗对照同一套句柄。
// 摘要只取外部可观察结果（渲染出的按钮集合 / 可见标签 / title / aria-label / 分组几何），不读内部 state。

/** 浮层 DOM 摘要（主窗 / 小部件同句柄）：按钮集合、文案与几何，供改前改后 / 两窗逐字段对照。 */
async function detailSummary(scope) {
  return scope.evaluate(() => {
    const root = document.querySelector('.schedule-detail[role="dialog"]');
    if (!root) return null;
    const btn = (b) =>
      b
        ? {
            cls: b.className,
            text: (b.textContent || "").trim(),
            title: b.getAttribute("title"),
            aria: b.getAttribute("aria-label"),
            disabled: b.disabled === true,
            pressed: b.getAttribute("aria-pressed"),
          }
        : null;
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null;
    };
    const footer = root.querySelector(".schedule-detail-footer");
    const note = root.querySelector(".schedule-detail-note");
    return {
      topbar: [...root.querySelectorAll(".schedule-detail-topbar button")].map(btn),
      title: (root.querySelector(".schedule-detail-title")?.textContent || "").trim(),
      titleTag: root.querySelector(".schedule-detail-title, .schedule-detail-title-input")?.tagName ?? null,
      meta: (root.querySelector(".schedule-detail-meta > span")?.textContent || "").trim(),
      projectBtn: btn(root.querySelector(".schedule-detail-project-btn")),
      icebreak: root.querySelector(".schedule-detail-icebreak")?.textContent?.trim() ?? null,
      alldayLabel: root.querySelector(".schedule-detail-allday-label")?.textContent ?? null,
      note: { placeholder: note?.getAttribute("placeholder") ?? null, rows: note?.getAttribute("rows") ?? null, aria: note?.getAttribute("aria-label") ?? null },
      durationGroup: !!root.querySelector(".inbox-todo-attr-row .inbox-todo-duration"),
      prio: [...root.querySelectorAll(".inbox-todo-prio-item")].map((b) => b.getAttribute("aria-label")),
      repeatBar: {
        text: root.querySelector(".inbox-todo-repeat-bar")?.textContent?.trim() ?? null,
        title: root.querySelector(".inbox-todo-repeat-bar")?.getAttribute("title") ?? null,
      },
      hasWhen: !!root.querySelector(".inbox-todo-when"),
      footerButtons: footer ? [...footer.querySelectorAll("button")].map(btn) : [],
      footerBox: box(footer),
      footerChildren: footer ? [...footer.children].map((c) => ({ cls: c.className, box: box(c) })) : [],
      rootBox: box(root),
      maxHeight: root.style.maxHeight,
    };
  });
}

/** 五态日程经 REST 落库：昨天（已结束单次 / 重复实例）+ 明天（未开始单次 / 已完成 / 例外行）。 */
async function seedDetailStates(ctx) {
  const suffix = Date.now().toString(36).slice(-4);
  const day = (k) => {
    const d = new Date();
    d.setDate(d.getDate() + k);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const T = (name) => `五态·${name}-${suffix}`;
  const iso = (k, hm) => `${day(k)}T${hm}:00`;
  const post = (body) => ctx.api("POST", "/api/tasks", { priority: 2, ...body });
  await post({ title: T("单次已结束"), start_time: iso(-1, "10:00"), end_time: iso(-1, "11:00") });
  await post({ title: T("重复实例"), start_time: iso(-1, "14:00"), end_time: iso(-1, "15:00"), recurrence_rule: "FREQ=DAILY" });
  await post({ title: T("单次未开始"), start_time: iso(1, "09:00"), end_time: iso(1, "10:00") });
  const done = await post({ title: T("已完成"), start_time: iso(1, "11:00"), end_time: iso(1, "12:00") });
  await ctx.api("PATCH", `/api/tasks/${done.id}`, { done: true });
  // 例外行：明日发起的每日系列，对明日实例 mode=this 改标题 → 明日 16:00 的卡是实体化的单次例外行
  const series = await post({ title: T("例外行系列"), start_time: iso(1, "16:00"), end_time: iso(1, "17:00"), recurrence_rule: "FREQ=DAILY" });
  await ctx.api("PATCH", `/api/tasks/${series.id}?mode=this&date=${day(1)}`, { title: T("例外行") });
  return { day, titles: { ended: T("单次已结束"), recurring: T("重复实例"), future: T("单次未开始"), done: T("已完成"), exception: T("例外行") } };
}

/** 主窗日视图回到今天再翻 k 天（k 可负），等日期头到位。 */
async function gotoDay(ctx, steps, k, label) {
  const { page } = ctx;
  await page.getByRole("button", { name: "今天" }).first().click();
  const name = k > 0 ? "后一天" : "前一天";
  for (let i = 0; i < Math.abs(k); i++) await page.getByRole("button", { name }).click();
  await page.locator(".schedule-date").filter({ hasText: label }).first().waitFor({ state: "visible", timeout: 10_000 });
  steps.push({ label: `翻到 ${label}`, ok: true });
}

/** 把目标卡片滚进滚动容器视口并等滚动落定（scrollTop 连续 300ms 不变），返回卡片 locator。 */
async function revealCard(page, title) {
  const card = page.locator(".timeline-event.card").filter({ hasText: title }).first();
  await card.waitFor({ state: "visible", timeout: 10_000 });
  await card.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForFunction(
    (t) => {
      const el = document.querySelector(".schedule-scroll");
      const c = [...document.querySelectorAll(".timeline-event.card")].find((n) => (n.textContent || "").includes(t));
      if (!el || !c) return false;
      const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
      if (el.scrollTop !== w.last) {
        w.last = el.scrollTop;
        w.at = performance.now();
        return false;
      }
      return performance.now() - w.at >= 300;
    },
    title,
    { timeout: 10_000 },
  );
  return card;
}

/** 开一张卡的浮层 → 截图 + DOM 摘要 → Esc 关闭；摘要随步骤记录落 results JSON。 */
async function shotDetail(ctx, scope, scopeCtx, card, title, state, evidence) {
  const detail = scope.getByRole("dialog", { name: "日程详情" });
  const rec = await scopeCtx.step(
    `点开「${title}」（${state}）`,
    () => card.click(),
    () => detail.waitFor({ state: "visible", timeout: 10_000 }),
    { evidence },
  );
  rec.summary = await detailSummary(scope);
  ctx.assert(rec.summary, `浮层 DOM 摘要为空（${state}）`);
  await scope.keyboard.press("Escape");
  await detail.waitFor({ state: "hidden", timeout: 10_000 });
  return rec;
}

/** 五态截图：主窗日视图昨天两态 + 明天三态，每态截图 + DOM 摘要。 */
async function detailFiveState(ctx) {
  const { page } = ctx;
  const steps = [];
  const seeded = await seedDetailStates(ctx);
  await page.reload({ waitUntil: "load", timeout: 60_000 });
  await waitReady(page, { seeded: ctx.state.seeded, strict: false });
  const d = (k) => {
    const x = new Date();
    x.setDate(x.getDate() + k);
    return `${x.getMonth() + 1}月${x.getDate()}日`;
  };
  await gotoDay(ctx, steps, -1, d(-1));
  steps.push(await shotDetail(ctx, page, ctx, await revealCard(page, seeded.titles.ended), seeded.titles.ended, "单次已结束", "detail-main-single-ended"));
  steps.push(await shotDetail(ctx, page, ctx, await revealCard(page, seeded.titles.recurring), seeded.titles.recurring, "重复实例", "detail-main-recurring"));
  await gotoDay(ctx, steps, 1, d(1));
  steps.push(await shotDetail(ctx, page, ctx, await revealCard(page, seeded.titles.future), seeded.titles.future, "单次未开始", "detail-main-single-future"));
  steps.push(await shotDetail(ctx, page, ctx, await revealCard(page, seeded.titles.done), seeded.titles.done, "已完成", "detail-main-done"));
  steps.push(await shotDetail(ctx, page, ctx, await revealCard(page, seeded.titles.exception), seeded.titles.exception, "例外行", "detail-main-exception"));
  return { steps, sideEffects: { titles: seeded.titles } };
}

/** 小部件五态截图：今日页同五态（小部件只呈现今天，五种状态全落今天已过去的小时；无「纪要」能力），
    额外截一张浮层内滚态下打开的项目菜单（主为准的 fixed 定位不被内滚裁剪）。 */
async function widgetDetailFiveState(ctx) {
  const { widget, api } = ctx;
  const widgetCtx = ctx.on(widget);
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  ctx.assert(new Date().getHours() >= 14, "小部件五态日程落在今天 08:00–13:00（防提醒触发），须在 14:00 后运行");
  const suffix = Date.now().toString(36).slice(-4);
  const p = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const T = (name) => `小部件五态·${name}-${suffix}`;
  const iso = (hm) => `${today}T${hm}:00`;
  const post = (body) => api("POST", "/api/tasks", { priority: 2, ...body });
  await post({ title: T("单次已结束"), start_time: iso("08:00"), end_time: iso("09:00") });
  await post({ title: T("重复实例"), start_time: iso("09:00"), end_time: iso("10:00"), recurrence_rule: "FREQ=DAILY" });
  await post({ title: T("单次未开始"), start_time: iso("10:00"), end_time: iso("11:00") });
  const done = await post({ title: T("已完成"), start_time: iso("11:00"), end_time: iso("12:00") });
  await api("PATCH", `/api/tasks/${done.id}`, { done: true });
  const series = await post({ title: T("例外行系列"), start_time: iso("12:00"), end_time: iso("13:00"), recurrence_rule: "FREQ=DAILY" });
  await api("PATCH", `/api/tasks/${series.id}?mode=this&date=${today}`, { title: T("例外行") });
  // 长清单：6 条子任务把浮层内容顶过动态 maxHeight（内滚态）
  const long = await post({ title: T("长清单"), start_time: iso("13:00"), end_time: iso("14:00") });
  await api("PATCH", `/api/tasks/${long.id}`, { subtasks: Array.from({ length: 6 }, (_, i) => ({ title: `清单项 ${i + 1}`, done: false })) });
  await widget.reload({ waitUntil: "load", timeout: 60_000 });
  await waitWidgetReady(widget);
  await ensureFocus(ctx, "widget");
  steps.push(
    await widgetCtx.step(
      "切到「今日」tab",
      () => widget.getByRole("tab", { name: /今日/ }).click(),
      () => widget.locator('.widget-tab[aria-selected="true"]').filter({ hasText: "今日" }).waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "detail-widget-today" },
    ),
  );
  const titles = { ended: T("单次已结束"), recurring: T("重复实例"), future: T("单次未开始"), done: T("已完成"), exception: T("例外行") };
  for (const [state, key] of [["单次已结束", "ended"], ["重复实例", "recurring"], ["单次未开始", "future"], ["已完成", "done"], ["例外行", "exception"]]) {
    steps.push(await shotDetail(ctx, widget, widgetCtx, await revealCard(widget, titles[key]), titles[key], state, `detail-widget-${key}`));
  }
  // 内滚态：长清单浮层内容超高自身内滚 → 开项目菜单 → 浮层内滚 60px → 菜单仍完整落在浮层可视区内
  //（主为准的 fixed 定位不随内容滚走；小部件旧实现的浮层内 absolute 菜单会被 overflow 裁掉半截）
  const detail = widget.getByRole("dialog", { name: "日程详情" });
  const card = await revealCard(widget, T("长清单"));
  steps.push(
    await widgetCtx.step(
      "浮层内滚态下打开项目菜单 → 内滚后菜单不被裁剪",
      async () => {
        await card.click();
        await detail.locator(".schedule-detail-project-btn").click();
        await widget.evaluate(() => {
          document.querySelector('.schedule-detail[role="dialog"]').scrollTop = 60;
        });
      },
      () =>
        widget.waitForFunction(
          () => {
            const root = document.querySelector('.schedule-detail[role="dialog"]');
            const menu = document.querySelector(".schedule-detail-project-menu");
            if (!root || !menu) return false;
            const inner = root.scrollHeight > root.clientHeight + 1 && root.scrollTop >= 60;
            const m = menu.getBoundingClientRect();
            const r = root.getBoundingClientRect();
            return inner && m.height > 0 && m.top >= r.top && m.bottom <= Math.min(r.bottom, window.innerHeight);
          },
          null,
          { timeout: 10_000 },
        ),
      { evidence: "detail-widget-project-menu-scrolled" },
    ),
  );
  return { steps, sideEffects: { titles } };
}

/** 经 REST 在今天 08:00–09:00 落一条日程（可选每日重复；reschedules = 之后再挪几次开始时刻把
    reschedule_count 顶上去——后端「已排期任务被挪到新时刻」每次 +1）。须在 10:00 后运行（防提醒触发）。 */
async function seedTodayEvent(ctx, title, { recurrence = false, reschedules = 0 } = {}) {
  ctx.assert(new Date().getHours() >= 10, "今日日程旅程落 08:00 起的过去钟点（防提醒触发），须在 10:00 后运行");
  const p = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const created = await ctx.api("POST", "/api/tasks", {
    title,
    priority: 2,
    start_time: `${today}T08:00:00`,
    end_time: `${today}T09:00:00`,
    ...(recurrence ? { recurrence_rule: "FREQ=DAILY" } : {}),
  });
  for (let i = 1; i <= reschedules; i++) {
    await ctx.api("PATCH", `/api/tasks/${created.id}`, {
      start_time: `${today}T08:${p(i * 15)}:00`,
      end_time: `${today}T09:${p(i * 15)}:00`,
    });
  }
  return { created, today };
}

/** 小部件重载 → 焦点 → 切「今日」tab，返回小部件侧 ctx。 */
async function widgetToday(ctx, steps) {
  const { widget } = ctx;
  const widgetCtx = ctx.on(widget);
  await widget.reload({ waitUntil: "load", timeout: 60_000 });
  await waitWidgetReady(widget);
  await ensureFocus(ctx, "widget");
  await widget.getByRole("tab", { name: /今日/ }).click();
  await widget.locator('.widget-tab[aria-selected="true"]').filter({ hasText: "今日" }).waitFor({ state: "visible", timeout: 10_000 });
  steps.push({ label: "小部件切到「今日」tab", ok: true });
  return widgetCtx;
}

/** 后端 [dayIso, dayIso+days) 窗口内的任务行（含系列主行与例外行；窗口不含右端点）。 */
async function dayRows(api, dayIso, days = 3) {
  const d = new Date(`${dayIso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const p = (n) => String(n).padStart(2, "0");
  const next = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return api("GET", `/api/tasks?start=${dayIso}T00:00:00&end=${next}T00:00:00`);
}

/** B1：小部件浮层（重复）改优先级出范围气泡 → 滚轮 → 浮层与气泡仍在、零 PATCH（F21 滚动未决编辑拦截补齐）。 */
async function widgetDetailScrollGuard(ctx) {
  const { widget, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const title = `小部件滚动守卫-${Date.now().toString(36).slice(-4)}`;
  const { created } = await seedTodayEvent(ctx, title, { recurrence: true });
  const widgetCtx = await widgetToday(ctx, steps);
  const detail = widget.getByRole("dialog", { name: "日程详情" });
  const apply = widget.getByRole("dialog", { name: "修改范围", exact: true });
  const card = await revealCard(widget, title);
  steps.push(
    await widgetCtx.step(
      `点开「${title}」→ 改优先级 → 弹「修改范围：」`,
      async () => {
        await card.click();
        await detail.locator(".inbox-todo-prio-item[aria-label='优先级高']").click();
      },
      () => apply.waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "widget-detail-scroll-guard-ask" },
    ),
  );
  const writes = trackWrites(ctx.browser, "PATCH", `/api/tasks/${created.id}`);
  steps.push(
    await widgetCtx.step(
      "今日列表滚轮 → 浮层与范围气泡仍在",
      () => widget.evaluate(() => void (document.querySelector(".widget-scroll").scrollTop += 60)),
      () =>
        widget.waitForFunction(
          () =>
            !!document.querySelector('.schedule-detail[role="dialog"]') &&
            !!document.querySelector(".schedule-detail-apply") &&
            document.querySelector(".widget-scroll").scrollTop > 0,
          null,
          { timeout: 3_000 },
        ),
      { evidence: "widget-detail-scroll-guard-kept" },
    ),
  );
  const saved = (await dayRows(api, new Date().toISOString().slice(0, 10))).find((t) => t.id === created.id);
  ctx.assert(saved?.priority === "medium", `未经范围选择的优先级改动不得落库：后端 priority=${saved?.priority}，期望 medium`);
  steps.push(expectWrites(ctx, writes, 0, "后端核验：零 PATCH、优先级未变"));
  steps.push(
    await widgetCtx.step(
      "「取消」放弃改动 → Esc 收浮层",
      async () => {
        await apply.getByRole("button", { name: "取消", exact: true }).click();
        await apply.waitFor({ state: "hidden", timeout: 10_000 });
        await widget.keyboard.press("Escape");
      },
      () => detail.waitFor({ state: "hidden", timeout: 10_000 }),
      { evidence: "widget-detail-scroll-guard-closed" },
    ),
  );
  return { steps, sideEffects: { eventId: created.id, patchCount: 0 } };
}

/** B2：小部件浮层改期（重复系列）→ 三问气泡 boundingBox 贴在确认钮正下方（主为准的贴钮定位）。 */
async function widgetDetailScopeAskPos(ctx) {
  const { widget } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const title = `小部件贴钮-${Date.now().toString(36).slice(-4)}`;
  const { created } = await seedTodayEvent(ctx, title, { recurrence: true });
  const widgetCtx = await widgetToday(ctx, steps);
  const detail = widget.getByRole("dialog", { name: "日程详情" });
  const card = await revealCard(widget, title);
  const confirmBtn = detail.locator(".inbox-todo-when-footer button.primary");
  const ask = widget.locator(".series-scope-ask");
  let btnBox = null; // 确认后面板收起、钮消失，几何须在点击前取
  steps.push(
    await widgetCtx.step(
      `点开「${title}」→ 日期药丸改时刻 → 确认 → 三问气泡`,
      async () => {
        await card.click();
        await detail.locator(".inbox-todo-when").click();
        await detail.getByRole("button", { name: "11 时" }).click();
        btnBox = await confirmBtn.boundingBox();
        await confirmBtn.click();
      },
      () => ask.waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "widget-detail-scope-ask-pos" },
    ),
  );
  const b = btnBox;
  const a = await ask.boundingBox();
  ctx.assert(b && a, "确认钮或三问气泡无几何");
  // 期望落点 = 钮左缘 / 钮底 + 6，再过 SeriesScopeAsk 自身的视口钳位（12px 边距、预留 252×220）——
  // 小部件窗高 540，改期面板底部的确认钮下方永远放不下气泡，钳位是预期行为而非「飞走」
  const [vw, vh] = await widget.evaluate(() => [window.innerWidth, window.innerHeight]);
  const want = { x: b.x, y: b.y + b.height + 6 };
  const expect = { x: Math.min(Math.max(want.x, 12), Math.max(vw - 252, 12)), y: Math.min(Math.max(want.y, 12), Math.max(vh - 220, 12)) };
  ctx.assert(Math.abs(a.x - expect.x) <= 2 && Math.abs(a.y - expect.y) <= 2, `三问气泡应贴确认钮（钮底+6）再过视口钳位：气泡 (${Math.round(a.x)},${Math.round(a.y)})，期望 (${Math.round(expect.x)},${Math.round(expect.y)})，钮 (${Math.round(b.x)},${Math.round(b.y + b.height)})，视口 ${vw}×${vh}`);
  ctx.assert((await ask.getAttribute("aria-label")) === "修改范围：", `三问气泡标题应为「修改范围：」，实际 ${await ask.getAttribute("aria-label")}`);
  steps.push({ label: `气泡 (${Math.round(a.x)},${Math.round(a.y)}) 贴确认钮 (${Math.round(b.x)},${Math.round(b.y + b.height)})，${expect.y < want.y ? "视口不足已钳位（预期）" : "正下方"}`, ok: true });
  steps.push(
    await widgetCtx.step("取消三问 → 浮层保持打开", () => ask.getByRole("button", { name: "取消" }).click(), () => ask.waitFor({ state: "hidden", timeout: 10_000 }), { evidence: "widget-detail-scope-ask-cancel" }),
  );
  return { steps, sideEffects: { eventId: created.id, patchCount: 0 } };
}

/** B3：两窗重复实例标完成——小部件今天实例、主窗明天实例各标一次（mode=this）；后端仅这两个实例实体化为已完成例外行，
    系列主行与后天实例不变。 */
async function detailRecurringDone(ctx) {
  const { page, widget, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const title = `两窗重复完成-${Date.now().toString(36).slice(-4)}`;
  const { created, today } = await seedTodayEvent(ctx, title, { recurrence: true });
  const widgetCtx = await widgetToday(ctx, steps);
  const widgetDetail = widget.getByRole("dialog", { name: "日程详情" });
  steps.push(
    await widgetCtx.step(
      `小部件：点开今天的「${title}」实例 → 顶栏「标记完成」→ 浮层收起`,
      async () => {
        await (await revealCard(widget, title)).click();
        await widgetDetail.getByRole("button", { name: "标记完成" }).click();
      },
      async () => {
        await widgetDetail.waitFor({ state: "hidden", timeout: 10_000 });
        await widget.locator(".timeline-event.card.done").filter({ hasText: title }).first().waitFor({ state: "visible", timeout: 10_000 });
      },
      { evidence: "detail-recurring-done-widget" },
    ),
  );
  // 主窗：翻到明天点开同一系列的明天实例
  const dayAfter = (k) => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() + k);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  await page.reload({ waitUntil: "load", timeout: 60_000 });
  await waitReady(page, { seeded: ctx.state.seeded, strict: false });
  await ensureFocus(ctx, "main");
  const d1 = new Date(`${dayAfter(1)}T00:00:00`);
  await gotoDay(ctx, steps, 1, `${d1.getMonth() + 1}月${d1.getDate()}日`);
  const mainDetail = page.getByRole("dialog", { name: "日程详情" });
  steps.push(
    await ctx.step(
      `主窗：翻到明天点开「${title}」实例 → 顶栏「标记完成」→ 浮层收起`,
      async () => {
        await (await revealCard(page, title)).click();
        await mainDetail.getByRole("button", { name: "标记完成" }).click();
      },
      async () => {
        await mainDetail.waitFor({ state: "hidden", timeout: 10_000 });
        await page.locator(".timeline-event.card.done").filter({ hasText: title }).first().waitFor({ state: "visible", timeout: 10_000 });
      },
      { evidence: "detail-recurring-done-main" },
    ),
  );
  const rows = await dayRows(api, today);
  const series = rows.find((t) => t.id === created.id);
  const doneExceptions = rows.filter((t) => t.parent_id === created.id && t.done_at);
  ctx.assert(series && !series.done_at && series.recurrence_rule, `系列主行不得被标完成：${JSON.stringify(series && { done: series.done_at, rule: series.recurrence_rule })}`);
  ctx.assert(doneExceptions.length === 2, `应恰有今天 / 明天两个已完成例外行，实际 ${doneExceptions.length}`);
  ctx.assert(doneExceptions.some((t) => t.start_time.startsWith(today)) && doneExceptions.some((t) => t.start_time.startsWith(dayAfter(1))), "例外行须分别落在今天与明天");
  const cancelled = series.cancelled_dates ?? [];
  ctx.assert(cancelled.includes(today) && cancelled.includes(dayAfter(1)) && !cancelled.includes(dayAfter(2)), `系列墓碑应只含今天与明天：${JSON.stringify(cancelled)}`);
  steps.push({ label: "后端核验：系列主行未完成、今天 / 明天实例实体化为已完成例外行、后天实例不变", ok: true });
  return { steps, sideEffects: { eventId: created.id, patchCount: 2 } };
}

/** B4：小部件滞留 ≥3 次的日程 → 浮层破冰条「已顺延 3 次」+「排 15 分钟」→ 点击 → 后端多一个 15 分钟破冰块 → 通知「已排 15 分钟」。 */
async function widgetDetailIcebreak(ctx) {
  const { widget, api, state } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const title = `小部件破冰-${Date.now().toString(36).slice(-4)}`;
  const { created, today } = await seedTodayEvent(ctx, title, { reschedules: 3 });
  const countIce = async () => [...(await dayRows(api, today)), ...(await api("GET", "/api/tasks?unscheduled=true"))].filter((t) => t.title.startsWith("破冰·")).length;
  const before = await countIce();
  const widgetCtx = await widgetToday(ctx, steps);
  const detail = widget.getByRole("dialog", { name: "日程详情" });
  const card = await revealCard(widget, title);
  steps.push(
    await widgetCtx.step(
      `点开「${title}」（已顺延 3 次）→ 破冰条`,
      () => card.click(),
      () =>
        widget.waitForFunction(
          () => {
            const bar = document.querySelector(".schedule-detail-icebreak");
            const btn = bar?.querySelector("button");
            return !!bar && bar.textContent.includes("已顺延 3 次") && btn?.textContent.trim() === "排 15 分钟" && btn.getAttribute("title") === null;
          },
          null,
          { timeout: 10_000 },
        ),
      { evidence: "widget-detail-icebreak-bar" },
    ),
  );
  const writes = trackWrites(ctx.browser, "POST", `/api/strategy/tasks/${created.id}/icebreak`);
  steps.push(
    await widgetCtx.step(
      "点「排 15 分钟」→ 浮层收起 → 通知「已排 15 分钟」（零 LLM 落位）或「已加入收件箱」（今日预算已满）",
      () => detail.locator(".schedule-detail-icebreak button").click(),
      async () => {
        // 有激活模型时破冰接口同步调 LLM 拆步（build_hardtask_brief 单次 ≤120s，实测 ~5s），浮层与通知要等它返回
        await detail.waitFor({ state: "hidden", timeout: 60_000 });
        await widget.locator(".widget-notice").filter({ hasText: /已排 15 分钟|已加入收件箱/ }).waitFor({ state: "visible", timeout: 60_000 });
      },
      { evidence: "widget-detail-icebreak-done" },
    ),
  );
  const rows = await dayRows(api, today);
  const all = await api("GET", "/api/tasks?unscheduled=true");
  const ice = [...rows, ...all].filter((t) => t.title.startsWith("破冰·"));
  ctx.assert(ice.length === before + 1, `后端应恰多一个破冰块：之前 ${before}，现在 ${ice.length}`);
  const block = ice.find((t) => t.duration_mins === 15);
  ctx.assert(block, `破冰块应存在且为 15 分钟：${JSON.stringify(ice.map((t) => [t.title, t.duration_mins, t.start_time]))}`);
  const notice = await widget.locator(".widget-notice").textContent();
  ctx.assert(notice.includes(block.start_time ? "已排" : "收件箱"), `通知须与落位一致：破冰块 start_time=${block.start_time}，通知「${notice?.trim()}」`);
  const src = await api("GET", `/api/tasks/${created.id}`);
  const subs = src.subtasks ?? [];
  ctx.assert(subs.length >= 1, `原任务应同步获得启动子任务，实际 ${JSON.stringify(subs)}`);
  // 零模型回退固定「15 分钟启动：…」；有激活模型时子任务由 LLM 拆步命名（services.time_strategy.icebreak_stalled_task），只断言条数
  if (!state.model) ctx.assert(subs.some((s) => s.title.includes("15 分钟启动")), `零模型实例上启动子任务应为「15 分钟启动」，实际 ${JSON.stringify(subs)}`);
  writes.stop();
  steps.push({ label: `后端核验：恰多一个 15 分钟破冰块（${block.start_time ? "已落位 " + block.start_time : "入收件箱"}），原任务挂 ${state.model ? "LLM 拆步" : "15 分钟启动"}子任务`, ok: true });
  return { steps, sideEffects: { eventId: created.id, patchCount: 1 } };
}

// —— 今日页时间轴引导层两面一致（精力轨道 / 透镜 / 午休 / 会议缓冲 / 过载条 / 专注预览条）——

/** 时间轴引导层的 DOM 摘要：精力轨道分段 / 午休建议块 / 会议缓冲虚拟块 / 过载条——两窗同一选择器与
    几何公式（y = (hour − START) × 80、左 64 / 右 20），摘要可直接 diff。 */
async function guideSummary(scope) {
  return scope.evaluate(() => {
    const box = (el) => ({ top: el.style.top, height: el.style.height, left: el.style.left, right: el.style.right });
    const suggestion = document.querySelector(".timeline-event.suggestion");
    return {
      rail: [...document.querySelectorAll(".schedule-energy-rail")].map((el) => ({ cls: el.className, title: el.getAttribute("title"), ...box(el) })),
      suggestion: suggestion ? { text: suggestion.textContent.trim(), ...box(suggestion) } : null,
      buffers: [...document.querySelectorAll(".timeline-event.virtual-block")].map((el) => ({
        cls: el.className,
        text: el.querySelector(".virtual-block-title")?.textContent ?? "",
        close: !!el.querySelector(".virtual-block-close"),
        ...box(el),
      })),
      overload: document.querySelector(".schedule-overload-bar")?.textContent.trim() ?? null,
    };
  });
}

/** 拖拽期透镜（黄金专注区高亮 / 记忆红线）与专注预览条的 DOM 摘要。 */
async function lensSummary(scope) {
  return scope.evaluate(() => {
    const box = (el) => ({ cls: el.className, top: el.style.top, height: el.style.height, text: el.textContent.trim() });
    return {
      peak: [...document.querySelectorAll(".schedule-peak-lens")].map(box),
      boundary: [...document.querySelectorAll(".schedule-boundary-lens")].map(box),
      note: document.querySelector(".focus-preview-note")?.textContent.trim() ?? null,
      breaker: document.querySelector(".focus-breaker-bar")?.textContent.trim() ?? null,
    };
  });
}

/** 把标题对应的卡滚进视口并返回卡中心坐标（供 mouse 按下 / 拖动 / 松手）。 */
async function pressPoint(scope, title) {
  const card = await revealCard(scope, title);
  const box = await card.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 原地松手 = 点击 → 浮层弹出 → Esc 收起（零写入）。 */
async function releaseAsClick(scope) {
  await scope.mouse.up();
  const detail = scope.getByRole("dialog", { name: "日程详情" });
  await detail.waitFor({ state: "visible", timeout: 5_000 });
  await scope.keyboard.press("Escape");
  await detail.waitFor({ state: "hidden", timeout: 5_000 });
}

/** 等某张卡拖拽态结束且落在给定时刻（top = (start − 8) × 80 + 4）。 */
function cardSettledAt(scope, title, startHour) {
  return scope.waitForFunction(
    ([t, top]) => {
      const c = [...document.querySelectorAll(".timeline-event.card")].find((n) => (n.textContent || "").includes(t));
      return !!c && !c.classList.contains("dragging") && c.style.top === top;
    },
    [title, `${(startHour - 8) * 80 + 4}px`],
    { timeout: 10_000 },
  );
}

/** 今日页引导层两面一致：精力轨道（自定义模式）/ 午休建议 / 会议缓冲 / 过载条两窗 DOM 摘要逐字段相等；
    按下高优卡 → 黄金专注区高亮 + 记忆红线透镜；拖动 → 专注预览条文案与后端 focus 预览同式，两窗相等；
    按下中优卡 → 只有红线透镜；小部件隐藏缓冲块 → 共享 localStorage，主窗重载后同消失。
    日程落今天 08:00–15:15：先经正式设置 API 关提醒（reminder_lead_min=null 且 sound=off 时后端 scan_due
    直接短路，不发任何提醒），任何时刻都能跑——此前须 16:00 后是防临近日程的提醒弹窗打破两窗对照
    （2026-12-29 改；隔离库一次性，同 up --with-model 关定时流的手法）。 */
async function widgetTodayParity(ctx) {
  const { page, widget, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  await api("PATCH", "/api/settings", { reminder_lead_min: null, sound: "off" });
  const suffix = Date.now().toString(36).slice(-4);
  const p = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const todayLabel = `${now.getMonth() + 1}月${now.getDate()}日`;
  const T = (name) => `引导层·${name}-${suffix}`;
  const iso = (hm) => `${today}T${hm}:00`;
  const post = (body) => api("POST", "/api/tasks", { priority: 2, ...body });
  // 隔离库无历史样本（auto 模式无峰谷）→ 自定义精力段：黄金 09:00–11:00 / 低谷 14:00–16:00（设置默认区间）
  await api("PATCH", "/api/settings", { energy_mode: "custom" });
  // 记忆红线：手写规则置信 1.0 即落锚，「每天下午不排会」→ 12:00–18:00 透镜
  await api("POST", "/api/ai/memory-rules", { category: "会议偏好", content: "每天下午不排会" });
  // 过载链：3 场会议间隔 15 分钟（<30 判背靠背）；缓冲：会议3 后 10 分钟（→ 前置日程）、周会评审前 5 / 后 10 分钟间隙
  await post({ title: T("需求评审会议1"), start_time: iso("08:00"), end_time: iso("08:50") });
  await post({ title: T("需求评审会议2"), start_time: iso("09:05"), end_time: iso("09:55") });
  const meeting3 = await post({ title: T("需求评审会议3"), start_time: iso("10:10"), end_time: iso("11:00") });
  await post({ title: T("前置日程"), start_time: iso("11:10"), end_time: iso("11:25") });
  await post({ title: T("周会评审"), start_time: iso("11:30"), end_time: iso("12:30") });
  await post({ title: T("后续日程"), start_time: iso("12:40"), end_time: iso("13:00") });
  const high = await post({ title: T("高优深度工作"), priority: 1, start_time: iso("13:45"), end_time: iso("14:30") });
  await post({ title: T("中优例行"), start_time: iso("14:45"), end_time: iso("15:15") });

  // 主窗重载吃到新设置 → 今天日视图 → 过载条（180ms 防抖 + 后端）出现后取摘要
  await page.reload({ waitUntil: "load", timeout: 60_000 });
  await waitReady(page, { seeded: ctx.state.seeded, strict: false });
  await gotoDay(ctx, steps, 0, todayLabel);
  steps.push(
    await ctx.step(
      "主窗滚到周会评审 → 会议过载条出现",
      () => revealCard(page, T("周会评审")),
      () => page.locator(".schedule-overload-bar").waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "parity-main-guides" },
    ),
  );
  const mainGuides = await guideSummary(page);

  const widgetCtx = await widgetToday(ctx, steps);
  steps.push(
    await widgetCtx.step(
      "小部件滚到周会评审 → 会议过载条出现",
      () => revealCard(widget, T("周会评审")),
      () => widget.locator(".schedule-overload-bar").waitFor({ state: "visible", timeout: 10_000 }),
      { evidence: "parity-widget-guides" },
    ),
  );
  const widgetGuides = await guideSummary(widget);
  ctx.assert(widgetGuides.rail.length === 2, `小部件应有黄金 / 低谷两段精力轨道：${JSON.stringify(widgetGuides.rail)}`);
  ctx.assert(
    widgetGuides.rail.some((r) => r.cls === "schedule-energy-rail peak" && r.title === "黄金精力段 09:00–11:00（自定义）" && r.top === "80px" && r.height === "160px"),
    `黄金精力段缺失或几何不对：${JSON.stringify(widgetGuides.rail)}`,
  );
  ctx.assert(
    widgetGuides.rail.some((r) => r.cls === "schedule-energy-rail low" && r.title === "精力低谷段 14:00–16:00（自定义），建议安排低能耗杂务" && r.top === "480px" && r.height === "160px"),
    `精力低谷段缺失或几何不对：${JSON.stringify(widgetGuides.rail)}`,
  );
  ctx.assert(widgetGuides.suggestion?.text === "建议午休时间", `小部件缺午休建议块：${JSON.stringify(widgetGuides.suggestion)}`);
  ctx.assert(
    widgetGuides.buffers.length === 3 &&
      widgetGuides.buffers.some((b) => b.text === "会前缓冲") &&
      widgetGuides.buffers.filter((b) => b.text === "会后缓冲").length === 2 &&
      widgetGuides.buffers.every((b) => b.close),
    `小部件会议缓冲块应为 会后（会议3）/ 会前 / 会后（周会评审）三块且带隐藏钮：${JSON.stringify(widgetGuides.buffers)}`,
  );
  ctx.assert(widgetGuides.overload?.includes("3 场"), `小部件过载条应报 3 场：${widgetGuides.overload}`);
  ctx.assert(
    JSON.stringify(mainGuides) === JSON.stringify(widgetGuides),
    `两窗引导层摘要不一致：\n主窗 ${JSON.stringify(mainGuides)}\n小部件 ${JSON.stringify(widgetGuides)}`,
  );
  steps.push({ label: "两窗引导层 DOM 摘要逐字段一致（精力轨道 2 段 / 午休建议 / 缓冲块 3 / 过载条）", ok: true, main: mainGuides, widget: widgetGuides });

  // —— 拖拽高优：按下即出黄金专注区高亮 + 记忆红线透镜；拖 2h → 专注预览条文案 = 后端 focus 预览同式 ——
  const writes = trackWrites(ctx.browser, "PATCH", "/api/tasks/");
  const pressW = await pressPoint(widget, T("高优深度工作"));
  steps.push(
    await widgetCtx.step(
      "小部件按下高优卡 → 黄金专注区高亮 + 记忆红线透镜浮现（零占位 → 显形）",
      async () => {
        await widget.mouse.move(pressW.x, pressW.y);
        await widget.mouse.down();
      },
      () => widget.locator(".schedule-peak-lens").waitFor({ state: "visible", timeout: 5_000 }),
      { evidence: "parity-widget-drag-lens" },
    ),
  );
  const widgetLens = await lensSummary(widget);
  ctx.assert(
    widgetLens.peak.length === 1 && widgetLens.peak[0].text === "黄金专注区 · 09:00–11:00" && widgetLens.peak[0].top === "80px" && widgetLens.peak[0].height === "160px",
    `黄金专注区高亮缺失或几何不对：${JSON.stringify(widgetLens.peak)}`,
  );
  ctx.assert(
    widgetLens.boundary.length === 1 && widgetLens.boundary[0].text === "记忆红线 · 每天下午不排会" && widgetLens.boundary[0].top === "320px" && widgetLens.boundary[0].height === "480px",
    `记忆红线透镜缺失或几何不对：${JSON.stringify(widgetLens.boundary)}`,
  );
  ctx.assert(widgetLens.note === null && widgetLens.breaker === null, `未移动时不应出专注提示：${JSON.stringify(widgetLens)}`);
  // 拖拽中滚到顶：黄金专注区高亮（09:00–11:00 黄色虚线框 + 轨道）进入视口截图，再滚回卡片处
  steps.push(
    await widgetCtx.step(
      "小部件拖拽中滚到顶 → 黄金专注区高亮进入视口",
      () => widget.evaluate(() => void (document.querySelector(".widget-scroll").scrollTop = 0)),
      () =>
        widget.waitForFunction(() => {
          const el = document.querySelector(".widget-scroll");
          const lens = document.querySelector(".schedule-peak-lens")?.getBoundingClientRect();
          return !!el && el.scrollTop === 0 && !!lens && lens.top >= el.getBoundingClientRect().top && lens.bottom <= el.getBoundingClientRect().bottom;
        }, null, { timeout: 5_000 }),
      { evidence: "parity-widget-drag-peak" },
    ),
  );
  await revealCard(widget, T("高优深度工作"));
  // 下移 160px = 2h → 15:45–16:30；后端 focus 预览（今天 last_focus 恒 false、无推荐槽）给出最长空档前后值
  const preview = await api("GET", `/api/strategy/focus?task_id=${high.id}&original=${today}&day=${today}&start=${15 * 60 + 45}&end=${16 * 60 + 30}`);
  ctx.assert(preview.before !== preview.after && preview.last_focus === false && preview.alternative === null, `旅程数据应使最长空档变化且不触发熔断：${JSON.stringify(preview)}`);
  const expectNote = `今日最长连续空档 ${preview.before} → ${preview.after} 分钟`;
  steps.push(
    await widgetCtx.step(
      "小部件拖动高优卡下移 2h → 专注预览条（最长空档变化）",
      () => widget.mouse.move(pressW.x, pressW.y + 160, { steps: 12 }),
      () => widget.locator(".focus-preview-note").waitFor({ state: "visible", timeout: 5_000 }),
      { evidence: "parity-widget-drag-note" },
    ),
  );
  const widgetLensMoved = await lensSummary(widget);
  ctx.assert(widgetLensMoved.note === expectNote, `预览条文案应为「${expectNote}」，实际「${widgetLensMoved.note}」`);
  ctx.assert(
    JSON.stringify({ peak: widgetLensMoved.peak, boundary: widgetLensMoved.boundary }) === JSON.stringify({ peak: widgetLens.peak, boundary: widgetLens.boundary }),
    `拖动中透镜应持续显示：${JSON.stringify(widgetLensMoved)}`,
  );
  steps.push(
    await widgetCtx.step(
      "小部件松手 → 预览条消失、卡片落 15:45（今天无熔断胶囊）",
      () => widget.mouse.up(),
      async () => {
        await cardSettledAt(widget, T("高优深度工作"), 15.75);
        await widget.locator(".focus-preview-note").waitFor({ state: "hidden", timeout: 5_000 });
      },
      { evidence: "parity-widget-drag-dropped" },
    ),
  );
  ctx.assert((await lensSummary(widget)).breaker === null, "后端 last_focus 只对明日判定，今天松手不应出熔断胶囊");

  // 主窗同一条卡：按下 → 透镜摘要与小部件按下态相等；拖 2h → 预览条同式；松手落 17:45
  await page.reload({ waitUntil: "load", timeout: 60_000 });
  await waitReady(page, { seeded: ctx.state.seeded, strict: false });
  await gotoDay(ctx, steps, 0, todayLabel);
  ctx.assert((await api("GET", `/api/tasks/${high.id}`)).start_time.endsWith("T15:45:00"), "小部件拖拽应已落库 15:45");
  const pressM = await pressPoint(page, T("高优深度工作"));
  steps.push(
    await ctx.step(
      "主窗按下同一高优卡 → 透镜浮现",
      async () => {
        await page.mouse.move(pressM.x, pressM.y);
        await page.mouse.down();
      },
      () => page.locator(".schedule-peak-lens").waitFor({ state: "visible", timeout: 5_000 }),
      { evidence: "parity-main-drag-lens" },
    ),
  );
  const mainLens = await lensSummary(page);
  ctx.assert(JSON.stringify(mainLens) === JSON.stringify(widgetLens), `两窗按下态透镜摘要不一致：\n主窗 ${JSON.stringify(mainLens)}\n小部件 ${JSON.stringify(widgetLens)}`);
  steps.push(
    await ctx.step(
      "主窗拖拽中滚到顶 → 黄金专注区高亮进入视口（同款）",
      () => page.evaluate(() => void (document.querySelector(".schedule-scroll").scrollTop = 0)),
      () =>
        page.waitForFunction(() => {
          const el = document.querySelector(".schedule-scroll");
          const lens = document.querySelector(".schedule-peak-lens")?.getBoundingClientRect();
          return !!el && el.scrollTop === 0 && !!lens && lens.top >= el.getBoundingClientRect().top && lens.bottom <= el.getBoundingClientRect().bottom;
        }, null, { timeout: 5_000 }),
      { evidence: "parity-main-drag-peak" },
    ),
  );
  await revealCard(page, T("高优深度工作"));
  const previewM = await api("GET", `/api/strategy/focus?task_id=${high.id}&original=${today}&day=${today}&start=${17 * 60 + 45}&end=${18 * 60 + 30}`);
  ctx.assert(previewM.before !== previewM.after, `旅程数据应使最长空档变化：${JSON.stringify(previewM)}`);
  steps.push(
    await ctx.step(
      "主窗拖动高优卡下移 2h → 专注预览条",
      () => page.mouse.move(pressM.x, pressM.y + 160, { steps: 12 }),
      () => page.locator(".focus-preview-note").waitFor({ state: "visible", timeout: 5_000 }),
      { evidence: "parity-main-drag-note" },
    ),
  );
  const mainLensMoved = await lensSummary(page);
  ctx.assert(mainLensMoved.note === `今日最长连续空档 ${previewM.before} → ${previewM.after} 分钟`, `主窗预览条文案不对：${mainLensMoved.note}`);
  ctx.assert(
    JSON.stringify({ peak: mainLensMoved.peak, boundary: mainLensMoved.boundary }) === JSON.stringify({ peak: widgetLensMoved.peak, boundary: widgetLensMoved.boundary }),
    `两窗拖动中透镜摘要不一致：${JSON.stringify(mainLensMoved)}`,
  );
  steps.push(
    await ctx.step(
      "主窗松手 → 卡片落 17:45",
      () => page.mouse.up(),
      () => cardSettledAt(page, T("高优深度工作"), 17.75),
      { evidence: "parity-main-drag-dropped" },
    ),
  );
  ctx.assert((await api("GET", `/api/tasks/${high.id}`)).start_time.endsWith("T17:45:00"), "主窗拖拽应已落库 17:45");
  steps.push(expectWrites(ctx, writes, 2, "后端核验：两窗各恰一次 PATCH（拖拽落库），按下 / 原地松手零写入"));

  // —— 拖拽中优：只有记忆红线透镜，无黄金专注区高亮（两窗相等）；原地松手 = 点击开浮层 → Esc ——
  const zeroWrites = trackWrites(ctx.browser, "PATCH", "/api/tasks/");
  const pressLowW = await pressPoint(widget, T("中优例行"));
  steps.push(
    await widgetCtx.step(
      "小部件按下中优卡 → 只有记忆红线透镜，无黄金专注区高亮",
      async () => {
        await widget.mouse.move(pressLowW.x, pressLowW.y);
        await widget.mouse.down();
      },
      () => widget.locator(".schedule-boundary-lens").waitFor({ state: "visible", timeout: 5_000 }),
      { evidence: "parity-widget-drag-low" },
    ),
  );
  const lowW = await lensSummary(widget);
  ctx.assert(lowW.peak.length === 0 && lowW.boundary.length === 1 && lowW.note === null, `中优拖拽应只有红线透镜：${JSON.stringify(lowW)}`);
  await releaseAsClick(widget);
  const pressLowM = await pressPoint(page, T("中优例行"));
  steps.push(
    await ctx.step(
      "主窗按下中优卡 → 同款（无黄金区高亮）",
      async () => {
        await page.mouse.move(pressLowM.x, pressLowM.y);
        await page.mouse.down();
      },
      () => page.locator(".schedule-boundary-lens").waitFor({ state: "visible", timeout: 5_000 }),
      { evidence: "parity-main-drag-low" },
    ),
  );
  const lowM = await lensSummary(page);
  ctx.assert(JSON.stringify(lowM) === JSON.stringify(lowW), `两窗中优按下态透镜摘要不一致：\n主窗 ${JSON.stringify(lowM)}\n小部件 ${JSON.stringify(lowW)}`);
  await releaseAsClick(page);
  steps.push(expectWrites(ctx, zeroWrites, 0, "后端核验：原地松手（点击）两窗零 PATCH"));

  // —— 缓冲块隐藏：小部件点第一块（会议3 的会后缓冲）的隐藏钮 → localStorage 绝对日期键 → 主窗重载后同消失 ——
  const buffersBefore = (await guideSummary(widget)).buffers.length;
  steps.push(
    await widgetCtx.step(
      "小部件点「隐藏缓冲块」→ 会议3 的会后缓冲消失",
      () => widget.locator(".virtual-block-close").first().click(),
      () =>
        widget.waitForFunction(
          (n) => document.querySelectorAll(".timeline-event.virtual-block").length === n,
          buffersBefore - 1,
          { timeout: 5_000 },
        ),
      { evidence: "parity-widget-buffer-hidden" },
    ),
  );
  const hidden = await widget.evaluate(() => JSON.parse(localStorage.getItem("clara.bufferHidden") ?? "[]"));
  ctx.assert(hidden.includes(`${meeting3.id}:${today}:post`), `隐藏键应为绝对日期键 ${meeting3.id}:${today}:post，实际 ${JSON.stringify(hidden)}`);
  await page.reload({ waitUntil: "load", timeout: 60_000 });
  await waitReady(page, { seeded: ctx.state.seeded, strict: false });
  await gotoDay(ctx, steps, 0, todayLabel);
  await page.locator(".timeline-event.virtual-block").first().waitFor({ state: "visible", timeout: 10_000 });
  const mainAfter = await guideSummary(page);
  const widgetAfter = await guideSummary(widget);
  ctx.assert(
    JSON.stringify(mainAfter.buffers) === JSON.stringify(widgetAfter.buffers) &&
      widgetAfter.buffers.map((b) => b.text).join() === "会前缓冲,会后缓冲",
    `隐藏后两窗缓冲块应同为 会前 / 会后（周会评审）：主窗 ${JSON.stringify(mainAfter.buffers)} 小部件 ${JSON.stringify(widgetAfter.buffers)}`,
  );
  steps.push({ label: "隐藏缓冲块经共享 localStorage 同步：主窗重载后两窗缓冲块摘要一致（会前 / 会后）", ok: true, buffers: widgetAfter.buffers });
  return { steps, sideEffects: { eventId: high.id, patchCount: 2 } };
}

// —— 小部件今日页快捷录入（widget-today-quick-add）——
// 定位链与主窗同一 hook：落点 = max(0, (hour − START) × 80 − 视口高 × 0.35)。判据只取外部可观察结果——
// 时间轴上的卡、滚动容器落定后的 scrollTop、卡容器的 split-highlight 类、role=status 提示文本、当前 tab、
// 输入框取值与聚焦；持久值经 REST 读回。钟点固定 16:00（在默认时间轴区间 8–22 内、落点不触底）。

/** 滚动容器落定（scrollTop 连续 300ms 不变，带下限的稳定判据）后取几何：期望落点按主窗同式公式在页内算出，
    splitHighlight = 目标卡此刻是否带脉冲类。 */
function jumpSettled(widget, title, startHour, dayStart) {
  return widget.waitForFunction(
    ([t, hour, start]) => {
      const el = document.querySelector(".widget-scroll");
      const card = [...document.querySelectorAll(".timeline-event.card")].find((n) => (n.textContent || "").includes(t));
      if (!el || !card) return false;
      const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
      if (el.scrollTop !== w.last) {
        w.last = el.scrollTop;
        w.at = performance.now();
        return false;
      }
      if (performance.now() - w.at < 300) return false;
      return {
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        expected: Math.max(0, (hour - start) * 80 - el.clientHeight * 0.35),
        splitHighlight: card.classList.contains("split-highlight"),
      };
    },
    [title, startHour, dayStart],
    { timeout: 10_000 },
  );
}

/** 落点核验：公式值须在可滚动范围内（否则被钳到底部、断言失去判别力），实际 scrollTop 与之误差 ≤ 2px，且新卡在脉冲。 */
function expectLanding(ctx, geo, label) {
  ctx.assert(geo.expected <= geo.scrollHeight - geo.clientHeight, `${label}：预置不成立——公式落点 ${geo.expected} 超出可滚动范围 ${geo.scrollHeight - geo.clientHeight}`);
  ctx.assert(Math.abs(geo.scrollTop - geo.expected) <= 2, `${label}：落点应为主窗同式公式值，scrollTop=${geo.scrollTop} expected=${geo.expected}（视口高 ${geo.clientHeight}）`);
  ctx.assert(geo.splitHighlight, `${label}：新卡应带 split-highlight 脉冲类`);
}

/** 「不该滚」判据：scrollTop 连续 500ms 恒等于 want（期间任何偏离即重新计时——平滑滚动起步的头几帧偏离很小，
    只比对一次会漏判）。 */
function scrollHolds(widget, want) {
  return widget.waitForFunction(
    (t) => {
      const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
      if (document.querySelector(".widget-scroll").scrollTop !== t) {
        w.last = -1;
        return false;
      }
      if (w.last !== t) {
        w.last = t;
        w.at = performance.now();
        return false;
      }
      return performance.now() - w.at >= 500;
    },
    want,
    { timeout: 5_000 },
  );
}

/** 五幕：① 今日页 `@16:00 …` → 滚到公式落点 + 新卡脉冲（2.5s 后消失）；② 裸输入 → 「已加入收件箱」、不切页、
    输入框清空且聚焦；③ `@明天9:00 …` → 「已排入 明天 09:00」、今日页无卡；④ 收件箱页 `@16:00 …` → 自动切回今日，
    同样定位 + 脉冲；⑤ `@全天 …` → 只滚到顶、无脉冲。 */
async function widgetTodayQuickAdd(ctx) {
  const { widget, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const settings = await api("GET", "/api/settings");
  const dayStart = settings.calendar_start_min / 60;
  const suffix = Date.now().toString(36).slice(-4);
  const T = (name) => `快捷录入·${name}-${suffix}`;
  const p = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const iso = (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const today = iso(now);
  const tomorrowD = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrow = iso(tomorrowD);
  const dayAfter = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2));
  const rows = (from, to) => api("GET", `/api/tasks?start=${from}T00:00:00&end=${to}T00:00:00`);
  const widgetCtx = ctx.on(widget);
  const input = widget.getByRole("combobox", { name: "快捷录入日程或待办" });
  const tabIs = (name) => widget.locator('.widget-tab[aria-selected="true"]').filter({ hasText: name }).waitFor({ state: "visible", timeout: 10_000 });
  // 稳定判据的 watch 是页级全局：每幕前清零，防上一幕的落点值碰巧等于本幕首帧而误判「已落定」
  const resetWatch = () => widget.evaluate(() => void (window.__qaScrollWatch = { last: -1, at: 0 }));
  const HOUR = 16;

  await widget.getByRole("tab", { name: /今日/ }).click();
  await tabIs("今日");
  steps.push(
    await widgetCtx.step("小部件切到「今日」tab：输入框在日期栏与时间轴之间（空态）", () => {}, () => input.waitFor({ state: "visible", timeout: 5_000 }), {
      evidence: "widget-quick-add-today-empty",
    }),
  );

  // ① 今日页带钟点录入 → 定位链
  const title1 = T("周报");
  await resetWatch();
  let geo1;
  steps.push(
    await widgetCtx.step(
      `今日页键入「@16:00 ${title1}」回车 → 时间轴滚到 16 点附近、新卡脉冲`,
      async () => {
        await input.fill(`@16:00 ${title1}`);
        await input.press("Enter");
      },
      async () => {
        geo1 = await (await jumpSettled(widget, title1, HOUR, dayStart)).jsonValue();
      },
      { evidence: "widget-quick-add-jump-pulse" },
    ),
  );
  expectLanding(ctx, geo1, "幕①");
  const row1 = (await rows(today, tomorrow)).find((t) => t.title === title1);
  ctx.assert(row1?.start_time === `${today}T16:00:00`, `幕①：后端 start_time 应为今天 16:00，实际 ${row1?.start_time}`);
  steps.push(
    await widgetCtx.step(
      "新卡脉冲约 2.5s 后消失",
      () => {},
      () =>
        widget.waitForFunction(
          (t) => {
            const c = [...document.querySelectorAll(".timeline-event.card")].find((n) => (n.textContent || "").includes(t));
            return !!c && !c.classList.contains("split-highlight");
          },
          title1,
          { timeout: 5_000 },
        ),
      { evidence: "widget-quick-add-pulse-ended" },
    ),
  );

  // ② 裸输入 → 收件箱待办 + 提示，不切页、输入框清空聚焦
  const title2 = T("裸输入");
  steps.push(
    await widgetCtx.step(
      `今日页键入「${title2}」（无 @）回车 → 提示「已加入收件箱」、仍在今日、输入框清空且聚焦`,
      async () => {
        await input.fill(title2);
        await input.press("Enter");
      },
      async () => {
        await widget.waitForFunction(() => document.querySelector('.widget-notice[role="status"]')?.textContent.trim() === "已加入收件箱", null, { timeout: 5_000 });
        await widget.waitForFunction(
          () => {
            const i = document.querySelector(".quick-add-input");
            return !!i && i.value === "" && document.activeElement === i;
          },
          null,
          { timeout: 5_000 },
        );
        await tabIs("今日");
      },
      { evidence: "widget-quick-add-inbox-notice" },
    ),
  );
  const row2 = (await api("GET", "/api/tasks?unscheduled=true")).find((t) => t.title === title2);
  ctx.assert(row2 && !row2.start_time, `幕②：后端应为未排期待办（无 start_time），实际 ${JSON.stringify(row2 && { start_time: row2.start_time })}`);

  // ③ 非今日日期 → 提示落点，今日页无卡、时间轴不动（无处可跳）
  const title3 = T("牙医");
  await resetWatch();
  steps.push(
    await widgetCtx.step(
      `今日页键入「@明天9:00 ${title3}」回车 → 提示「已排入 明天 09:00」、今日页无新卡、时间轴不动`,
      async () => {
        await input.fill(`@明天9:00 ${title3}`);
        await input.press("Enter");
      },
      async () => {
        await widget.waitForFunction(() => document.querySelector('.widget-notice[role="status"]')?.textContent.trim() === "已排入 明天 09:00", null, { timeout: 5_000 });
        await tabIs("今日");
        ctx.assert((await widget.locator(".timeline-event.card").filter({ hasText: title3 }).count()) === 0, "幕③：@明天 的任务不应出现在今日页时间轴");
        // 曾对任何带日期的录入都走定位链，把今日时间轴滚向 09:00——非今日无处可跳，落点必须原地保持
        await scrollHolds(widget, geo1.scrollTop);
      },
      { evidence: "widget-quick-add-tomorrow-notice" },
    ),
  );
  const row3 = (await rows(tomorrow, dayAfter)).find((t) => t.title === title3);
  ctx.assert(row3?.start_time === `${tomorrow}T09:00:00`, `幕③：后端 start_time 应为明天 09:00，实际 ${row3?.start_time}`);

  // ④ 收件箱页录入带今天日期 → 自动切回今日后消费待定位项
  const title4 = T("收件箱路径");
  await widget.getByRole("tab", { name: /收件箱/ }).click();
  await tabIs("收件箱");
  await resetWatch();
  let geo4;
  steps.push(
    await widgetCtx.step(
      `收件箱页键入「@16:00 ${title4}」回车 → 自动切回今日、同样滚到 16 点并脉冲`,
      async () => {
        await input.fill(`@16:00 ${title4}`);
        await input.press("Enter");
      },
      async () => {
        await tabIs("今日");
        geo4 = await (await jumpSettled(widget, title4, HOUR, dayStart)).jsonValue();
      },
      { evidence: "widget-quick-add-inbox-jump" },
    ),
  );
  expectLanding(ctx, geo4, "幕④");
  ctx.assert(geo4.scrollTop === geo1.scrollTop, `幕④：收件箱页路径的落点应与今日页路径相同（${geo1.scrollTop}），实际 ${geo4.scrollTop}`);
  const row4 = (await rows(today, tomorrow)).find((t) => t.title === title4);
  ctx.assert(row4?.start_time === `${today}T16:00:00`, `幕④：后端 start_time 应为今天 16:00，实际 ${row4?.start_time}`);

  // ⑤ 全天录入 → 只滚到顶、不脉冲
  const title5 = T("全天");
  await resetWatch();
  steps.push(
    await widgetCtx.step(
      `今日页键入「@全天 ${title5}」回车 → 只滚到时间轴顶部、全天条出现、无脉冲`,
      async () => {
        await input.fill(`@全天 ${title5}`);
        await input.press("Enter");
      },
      () =>
        widget.waitForFunction(
          (t) => {
            const el = document.querySelector(".widget-scroll");
            if (!el || !(document.querySelector(".widget-allday")?.textContent || "").includes(t)) return false;
            const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
            if (el.scrollTop !== w.last) {
              w.last = el.scrollTop;
              w.at = performance.now();
              return false;
            }
            return performance.now() - w.at >= 300 && el.scrollTop === 0 && !document.querySelector(".timeline-event.card.split-highlight");
          },
          title5,
          { timeout: 10_000 },
        ),
      { evidence: "widget-quick-add-allday" },
    ),
  );
  // 读回窗口与小部件 reloadToday 同为 [今天 0 点, 明天 0 点)：后端 list_tasks 的 start 边界对无 end 的行含起点
  //（2026-12-29 修：此前 coalesce(end_time, start_time) > start 把单日全天行 end=null、start=当日 0 点 当作
  // 点落在开区间外丢掉），单日全天行须在窄窗口内命中
  const row5 = (await rows(today, tomorrow)).find((t) => t.title === title5);
  ctx.assert(row5?.all_day === true && row5.start_time === `${today}T00:00:00`, `幕⑤：后端应为今天 00:00 起的全天行（all_day=true），实际 start_time=${row5?.start_time} all_day=${row5?.all_day}`);
  // ⑥ 冷启动 / 重载：今日页以同一窄窗口重拉后全天行仍在（上面修前的症状就是重载后不见）
  await widget.reload({ waitUntil: "load", timeout: 60_000 });
  await waitWidgetReady(widget);
  steps.push(
    await widgetCtx.step(
      "小部件重载后切「今日」→ 全天行仍在（窄窗口冷启动不再丢行）",
      () => widget.getByRole("tab", { name: /今日/ }).click(),
      () => widget.locator(".widget-allday").filter({ hasText: title5 }).first().waitFor({ timeout: 10_000 }),
      { evidence: "widget-quick-add-allday-reload" },
    ),
  );
  return { steps, sideEffects: { taskIds: [row1, row2, row3, row4, row5].map((r) => r?.id), landing: { today: geo1.scrollTop, inboxPath: geo4.scrollTop, expected: geo1.expected } } };
}

// —— 「现在」线跟随（now-follow）——
// 两窗「今日」视图：红线恒落在滚动容器视口 30% 高度处（用户定，2026-12-29；定位链 jumpTo 的 35% 是另一口径），
// 每分钟 tick 对齐、窗口尺寸变化按当前视口重新对齐；用户滚轮滚离即暂停（下一分钟不拽回、改尺寸也不拽回）；
// 主窗点「今天」/ 小部件切回收件箱再切回 → 重新对齐并恢复跟随。须等分钟边界（≤70s × 2）。
const NOW_LINE_RATIO = 0.3;

/** 「现在」线相对落点的像素偏差 + 当前 scrollTop / 视口高 + HH:MM 标签（主窗 / 小部件同句柄，容器选择器不同）。 */
function nowLineState(scope, sel) {
  return scope.evaluate(
    ([s, ratio]) => {
      const el = document.querySelector(s);
      const line = el?.querySelector(".timeline-now-line");
      if (!el || !line) throw new Error(`nowLineState：${s} 或其 .timeline-now-line 不存在（不在今日视图 / 红线未渲染？）`);
      // 落点公式以时间轴原点为基准：.timeline 的 top 随滚动变，加回 scrollTop 才是容器内的时间轴原点（= 容器顶 + padding-top 7px，公式不含、与定位链同一偏差）
      const origin = el.querySelector(".timeline").getBoundingClientRect().top + el.scrollTop;
      return {
        offset: Math.round((line.getBoundingClientRect().top - origin - el.clientHeight * ratio) * 10) / 10,
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        label: el.querySelector(".timeline-now-label")?.textContent.trim() ?? null,
      };
    },
    [sel, NOW_LINE_RATIO],
  );
}

/** 等红线贴回落点：|偏差| ≤ 2px（follow 容差 8px 之内）。落点钳在轴顶 / 轴底（scrollTop 恒 0 / 最大值）时
    「在边上就算对齐」会让核验退化成恒真——钳位时段由旅程开头的护栏直接拒绝，谓词只认严格几何。 */
function nowLineAnchored(scope, sel) {
  return scope.waitForFunction(
    ([s, ratio]) => {
      const el = document.querySelector(s);
      const line = el?.querySelector(".timeline-now-line");
      if (!el || !line) return false;
      return Math.abs(line.getBoundingClientRect().top - (el.querySelector(".timeline").getBoundingClientRect().top + el.scrollTop) - el.clientHeight * ratio) <= 2;
    },
    [sel, NOW_LINE_RATIO],
    { timeout: 10_000 },
  );
}

/** 等红线离开落点 8px 以外且不在轴顶（用户已滚离）。 */
function nowLineDetached(scope, sel) {
  return scope.waitForFunction(
    ([s, ratio]) => {
      const el = document.querySelector(s);
      const line = el?.querySelector(".timeline-now-line");
      if (!el || !line || el.scrollTop <= 0) return false;
      return Math.abs(line.getBoundingClientRect().top - (el.querySelector(".timeline").getBoundingClientRect().top + el.scrollTop) - el.clientHeight * ratio) > 8;
    },
    [sel, NOW_LINE_RATIO],
    { timeout: 5_000 },
  );
}

/** 经 Tauri 改窗口逻辑尺寸（label "main" / "widget"），等 innerWidth/innerHeight 到位。 */
async function resizeWindow(page, label, width, height, scope) {
  await page.evaluate(([l, w, h]) => window.__TAURI_INTERNALS__.invoke("plugin:window|set_size", { label: l, value: { Logical: { width: w, height: h } } }), [label, width, height]);
  await scope.waitForFunction(([w, h]) => window.innerWidth === w && window.innerHeight === h, [width, height], { timeout: 10_000 });
}

/** 等下一个分钟 tick（HH:MM 标签变化）。 */
function nextMinute(scope, prevLabel) {
  return scope.waitForFunction((prev) => {
    const l = document.querySelector(".timeline-now-label")?.textContent.trim();
    return !!l && l !== prev;
  }, prevLabel, { timeout: 75_000 });
}

/** 真实滚轮：把指针放到容器中央向下滚 delta 像素。 */
async function wheelAway(scope, sel, delta) {
  const box = await scope.locator(sel).boundingBox();
  await scope.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await scope.mouse.wheel(0, delta);
}

/** 严格落点核验：scrollTop 与公式 max(0, (now − START) × 80 − ratio × 视口) 误差 ≤ 2px（钳顶时同样成立——
    用来证明尺寸变化后按当前视口重算，而不是靠「在轴顶就算对齐」蒙混）。 */
function nowLineScrollMatches(scope, sel, startHour) {
  return scope.waitForFunction(
    ([s, ratio, start]) => {
      const el = document.querySelector(s);
      if (!el) return false;
      const d = new Date();
      const expected = Math.max(0, (d.getHours() + d.getMinutes() / 60 - start) * 80 - el.clientHeight * ratio);
      return Math.abs(el.scrollTop - expected) <= 2;
    },
    [sel, NOW_LINE_RATIO, startHour],
    { timeout: 10_000 },
  );
}

async function nowFollow(ctx) {
  const { page, widget, api } = ctx;
  const steps = [];
  await prepareTwoWindows(ctx, "widget");
  const dayStart = (await api("GET", "/api/settings")).calendar_start_min / 60;
  const p = (n) => String(n).padStart(2, "0");
  const MAIN = ".schedule-scroll";
  const WIDGET = ".widget-scroll";
  const widgetCtx = ctx.on(widget);
  const mainSize = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
  const widgetSize = await widget.evaluate(() => [window.innerWidth, window.innerHeight]);

  // 激活即对齐：主窗回到今天日视图、小部件切今日 tab
  steps.push(await ctx.step("主窗点「今天」→ 红线落在 30% 落点", () => page.getByRole("button", { name: "今天" }).first().click(), () => nowLineAnchored(page, MAIN), { evidence: "now-follow-main-anchored" }));
  const mainA = await nowLineState(page, MAIN);
  steps.push(await widgetCtx.step("小部件切「今日」tab → 红线落在视口 30% 高度处", () => widget.getByRole("tab", { name: /今日/ }).click(), () => nowLineAnchored(widget, WIDGET), { evidence: "now-follow-widget-anchored" }));
  const widgetA = await nowLineState(widget, WIDGET);
  ctx.assert(mainA.label && widgetA.label, `两窗都应有 HH:MM 红线标签：主窗 ${mainA.label} 小部件 ${widgetA.label}`);
  // 护栏：两窗 30% 落点都须脱离钳位——上午早段钳在轴顶（scrollTop 恒 0）、下午后段钳在轴底（恒为可滚上限），
  // 此时「贴落点」退化成 0 === 0 / 恒在边上，F1 / F1b 什么都没验；可跑时段按当前视口 / 可滚上限算出写进报错
  const hhmm = (h) => {
    const m = Math.round(h * 60);
    return `${p(Math.floor(m / 60))}:${p(m % 60)}`;
  };
  for (const [name, s] of [["主窗", mainA], ["小部件", widgetA]]) {
    const max = s.scrollHeight - s.clientHeight;
    ctx.assert(
      s.scrollTop > 0 && s.scrollTop < max - 1,
      `${name} 30% 落点钳在轴顶 / 轴底（scrollTop ${s.scrollTop}，可滚 0–${max}）：视口 ${s.clientHeight}px 下须在约 ${hhmm(dayStart + (NOW_LINE_RATIO * s.clientHeight) / 80)}–${hhmm(dayStart + (max + NOW_LINE_RATIO * s.clientHeight) / 80)} 之间运行`,
    );
  }
  // 取证：拦截小部件容器的 scrollTop setter（程序性写入带调用栈）与 scroll 事件，断言失败时随消息带出
  const widgetLog = () => widget.evaluate(() => (window.__nowFollowLog || []).slice(-10));
  await widget.evaluate(() => {
    const el = document.querySelector(".widget-scroll");
    const log = (window.__nowFollowLog = []);
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
    Object.defineProperty(el, "scrollTop", {
      configurable: true,
      get() {
        return desc.get.call(this);
      },
      set(v) {
        log.push({ t: Math.round(performance.now()), v, via: "setter", stack: (new Error().stack || "").split("\n").slice(2, 5).join(" | ") });
        desc.set.call(this, v);
      },
    });
    el.addEventListener("scroll", () => log.push({ t: Math.round(performance.now()), top: desc.get.call(el), via: "scroll" }), { passive: true });
  });

  // 窗口尺寸用户可调：跟随态下按当前视口重新对齐（严格核验 scrollTop = 公式值）
  steps.push(await widgetCtx.step("小部件缩到 300×420 → 红线按变矮后的视口重新落在 30%", () => resizeWindow(page, "widget", 300, 420, widget), () => nowLineScrollMatches(widget, WIDGET, dayStart), { evidence: "now-follow-widget-resized" }));
  const widgetR = await nowLineState(widget, WIDGET);
  ctx.assert(widgetR.clientHeight < widgetA.clientHeight - 20, `小部件缩窗后视口应变矮：${widgetA.clientHeight} → ${widgetR.clientHeight}`);
  steps.push({ label: "小部件缩窗后按新视口重算落点", ok: true, before: widgetA, after: widgetR });
  await resizeWindow(page, "widget", widgetSize[0], widgetSize[1], widget);
  await nowLineScrollMatches(widget, WIDGET, dayStart);
  steps.push(await ctx.step("主窗缩矮 200px → 红线按变矮后的视口重新落在 30%", () => resizeWindow(page, "main", mainSize[0], mainSize[1] - 200, page), () => nowLineScrollMatches(page, MAIN, dayStart), { evidence: "now-follow-main-resized" }));
  await resizeWindow(page, "main", mainSize[0], mainSize[1], page);
  await nowLineScrollMatches(page, MAIN, dayStart);

  // 用户滚轮滚离 → 暂停：下一分钟 tick 不得拽回
  await wheelAway(page, MAIN, 240);
  await wheelAway(widget, WIDGET, 240);
  await nowLineDetached(page, MAIN);
  await nowLineDetached(widget, WIDGET);
  const mainB = await nowLineState(page, MAIN);
  const widgetB = await nowLineState(widget, WIDGET);
  ctx.assert(mainB.scrollTop > mainA.scrollTop + 100 && widgetB.scrollTop > widgetA.scrollTop + 100, `滚轮应把两窗时间轴都滚离红线附近：主窗 ${mainA.scrollTop}→${mainB.scrollTop} 小部件 ${widgetA.scrollTop}→${widgetB.scrollTop}`);
  steps.push({ label: "两窗滚轮滚离红线附近（用户手动滚动 → 跟随暂停）", ok: true, main: mainB, widget: widgetB });
  // 暂停态改窗口尺寸：同样不得拽回（ResizeObserver 只在跟随时对齐）
  await resizeWindow(page, "widget", 300, 420, widget);
  await widget.waitForFunction((h) => document.querySelector(".widget-scroll").clientHeight < h - 20, widgetB.clientHeight, { timeout: 5_000 });
  const widgetPausedResized = await nowLineState(widget, WIDGET);
  ctx.assert(widgetPausedResized.scrollTop === widgetB.scrollTop, `暂停态缩窗不得拽回：${widgetB.scrollTop} → ${widgetPausedResized.scrollTop}`);
  await resizeWindow(page, "widget", widgetSize[0], widgetSize[1], widget);
  await widget.waitForFunction((h) => document.querySelector(".widget-scroll").clientHeight >= h - 1, widgetB.clientHeight, { timeout: 5_000 });
  steps.push({ label: "暂停态缩窗 → 小部件时间轴不动", ok: true, before: widgetB, after: widgetPausedResized });
  steps.push(await ctx.step("主窗等下一分钟 tick → 时间轴不被拽回（红线随时间下移、scrollTop 不变）", () => {}, () => nextMinute(page, mainB.label), { evidence: "now-follow-main-paused" }));
  steps.push(await widgetCtx.step("小部件等下一分钟 tick → 同样不被拽回", () => {}, () => nextMinute(widget, widgetB.label), { evidence: "now-follow-widget-paused" }));
  const mainC = await nowLineState(page, MAIN);
  const widgetC = await nowLineState(widget, WIDGET);
  ctx.assert(mainC.scrollTop === mainB.scrollTop, `主窗暂停期间 scrollTop 应不变：${mainB.scrollTop} → ${mainC.scrollTop}`);
  ctx.assert(widgetC.scrollTop === widgetB.scrollTop, `小部件暂停期间 scrollTop 应不变：${widgetB.scrollTop} → ${widgetC.scrollTop} · log ${JSON.stringify(await widgetLog())}`);
  ctx.assert(mainC.label !== mainB.label && widgetC.label !== widgetB.label, `红线标签应已跨分钟：主窗 ${mainB.label}→${mainC.label} 小部件 ${widgetB.label}→${widgetC.label}`);

  // 重新跟随：主窗点「今天」（已在今天再点也生效）；小部件切回收件箱再切回
  steps.push(await ctx.step("主窗再点「今天」→ 红线回到 30%", () => page.getByRole("button", { name: "今天" }).first().click(), () => nowLineAnchored(page, MAIN), { evidence: "now-follow-main-recenter" }));
  steps.push(await widgetCtx.step("小部件切「收件箱」再切回「今日」→ 红线回到 30%", async () => {
    await widget.getByRole("tab", { name: /收件箱/ }).click();
    await widget.getByRole("tab", { name: /今日/ }).click();
  }, () => nowLineAnchored(widget, WIDGET), { evidence: "now-follow-widget-recenter" }));
  // 恢复跟随后跨一个分钟：两窗都仍贴在 30%
  const mainD = await nowLineState(page, MAIN);
  const widgetD = await nowLineState(widget, WIDGET);
  steps.push(await ctx.step("主窗跟随态跨分钟 → 红线仍贴 30%", () => {}, () => nextMinute(page, mainD.label), { evidence: "now-follow-main-following" }));
  steps.push(await widgetCtx.step("小部件跟随态跨分钟 → 红线仍贴 30%", () => {}, () => nextMinute(widget, widgetD.label), { evidence: "now-follow-widget-following" }));
  await nowLineScrollMatches(page, MAIN, dayStart);
  await nowLineScrollMatches(widget, WIDGET, dayStart);
  steps.push({ label: "两窗跟随态各跨一个分钟 tick，红线仍贴 30% 落点", ok: true, main: await nowLineState(page, MAIN), widget: await nowLineState(widget, WIDGET), widgetScrollLog: await widgetLog() });

  // —— 滚离后 30 分钟自动归位（用户定）：真机等不了 30 分钟，用 Playwright 时钟快进——install 后时间照常流动，
  //    fastForward 一次性触发到期定时器，rAF 由模拟时钟驱动（waitForFunction 不受影响）。假时钟会留在该页上，
  //    故放在旅程最后、两窗各自验证：29 分钟仍暂停、31 分钟平滑归位；暂停期间再滚则从最后一次滚离重新计时 ——
  const scrollTopOf = (scope, sel) => scope.evaluate((s) => document.querySelector(s).scrollTop, sel);
  for (const [name, scope, sel, sctx] of [["小部件", widget, WIDGET, widgetCtx], ["主窗", page, MAIN, ctx]]) {
    await scope.clock.install();
    await wheelAway(scope, sel, 240);
    await nowLineDetached(scope, sel);
    const pausedAt = await scrollTopOf(scope, sel);
    await scope.clock.fastForward("29:00");
    await nowLineDetached(scope, sel); // 29 分钟：仍在滚离位置（提前归位即超时失败）
    ctx.assert((await scrollTopOf(scope, sel)) === pausedAt, `${name}：滚离 29 分钟 scrollTop 应不变：${pausedAt} → ${await scrollTopOf(scope, sel)}`);
    await scope.clock.fastForward("02:00");
    await nowLineScrollMatches(scope, sel, dayStart);
    steps.push({ label: `${name}：滚离后 29 分钟仍暂停，31 分钟平滑归位到「现在」`, ok: true, pausedAt, evidence: await sctx.capture(`now-follow-${name === "小部件" ? "widget" : "main"}-auto-return`) });
    // 暂停期间再滚重新计时：归位后再滚离 → 20 分钟后再滚一次 → 从第二次滚离起 15 分钟仍暂停、31 分钟归位
    await wheelAway(scope, sel, 240);
    await nowLineDetached(scope, sel);
    await scope.clock.fastForward("20:00");
    await nowLineDetached(scope, sel);
    await wheelAway(scope, sel, 120);
    const pausedAt2 = await scrollTopOf(scope, sel);
    await scope.clock.fastForward("15:00");
    ctx.assert((await scrollTopOf(scope, sel)) === pausedAt2, `${name}：第二次滚离起 15 分钟不得归位：${pausedAt2} → ${await scrollTopOf(scope, sel)}`);
    await scope.clock.fastForward("16:00");
    await nowLineScrollMatches(scope, sel, dayStart);
    steps.push({ label: `${name}：暂停期间再滚重新计时（第二次滚离起 31 分钟归位）`, ok: true, pausedAt: pausedAt2 });
  }
  return { steps, sideEffects: {} };
}

// —— 主窗跨午夜自动切日（midnight-flip）——
// 「今天」锚点的 60s tick 跨午夜换新引用时，正看着旧锚点日就自动切到新一天并重新跟随（ScheduleCanvas 渲染期
// prev 守卫，2026-12-29 用户裁决）；看着别的日期则不切。Playwright 时钟设到今天 23:59:30 再快进：页内 Date 立刻
// 跨日，但锚点 interval 是时钟安装前创建的、快进不触发它（2026-12-29 实证），须等真实 tick（≤ 75s）带着假 Date
// 翻转——两个场景各等一次，约 2.5 分钟。假时钟会留在页上，本旅程只能最后跑；measure 的耗时取页内
// performance.now，A 步动作内的 2 分钟快进会计入其耗时（实测 178s = 120s 假时钟 + 约 58s 真实等待），属假象。
async function midnightFlip(ctx) {
  const { page } = ctx;
  const steps = [];
  const MAIN = ".schedule-scroll";
  const today = new Date();
  const next = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const afterNext = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2);
  const label = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const dateIs = (text) => page.waitForFunction((t) => document.querySelector(".schedule-date")?.textContent.trim() === t, text, { timeout: 75_000 });
  // 月视图今天格随锚点走：等它落到某一天 = 锚点 tick 已触发的可观察信号
  const todayCellIs = (d) => page.waitForFunction((x) => document.querySelector(".month-cell.today .month-date-num")?.textContent.trim() === String(x), d.getDate(), { timeout: 75_000 });
  const scrollTopOf = () => page.evaluate((s) => document.querySelector(s).scrollTop, MAIN);
  const segment = (name) => page.locator(".schedule-segment").filter({ hasText: new RegExp(`^${name}$`) });
  const realLabel = await page.locator(".timeline-now-label").textContent().catch(() => null);
  ctx.assert(realLabel && !realLabel.startsWith("00:0"), `前置：主窗日视图今天应有「现在」线标签，且真实时刻不在 00:0x（否则 A 的标签断言无判别力），实际 ${realLabel}`);

  // A：正看着今天、滚轮滚离（跟随暂停）→ 跨午夜 → 自动切到新一天并归位（00:0x 落点钳顶 → scrollTop 0）
  await wheelAway(page, MAIN, 240);
  await nowLineDetached(page, MAIN);
  const pausedAt = await scrollTopOf();
  await page.clock.install({ time: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 30) });
  steps.push(
    await ctx.step("A：时钟 23:59:30 快进 2 分钟跨午夜 → 等锚点 tick → 日期自动切到新一天、红线重现、时间轴归位", () => page.clock.fastForward("02:00"), async () => {
      await page.waitForFunction(() => new Date().getHours() === 0 && new Date().getMinutes() === 1, null, { timeout: 5_000 });
      await dateIs(label(next));
      await page.waitForFunction((s) => !!document.querySelector(s)?.querySelector(".timeline-now-line") && document.querySelector(s).scrollTop === 0, MAIN, { timeout: 5_000 });
    }, { evidence: "midnight-flip-after" }),
  );
  const nowLabel = await page.locator(".timeline-now-label").textContent().catch(() => null);
  ctx.assert((await scrollTopOf()) === 0, `A：跨日后应从滚离位置 ${pausedAt} 归位到新一天落点（00:0x 钳顶 0），实际 scrollTop=${await scrollTopOf()}`);
  ctx.assert(nowLabel !== null && nowLabel !== realLabel && nowLabel.startsWith("00:0"), `A：红线标签应反映新一天 00:0x，实际 ${nowLabel}（跨日前 ${realLabel}）`);
  steps.push({ label: "A：几何", ok: true, pausedAt, afterScrollTop: 0, nowLabel, realLabel });

  // B：翻回「前一天」（= 旧锚点日）→ 月视图看着今天格 → 再跨一次午夜：今天格随锚点走到新一天（tick 已触发）→
  //    回日视图日期仍是前一天（不切日）、无红线；对照点「今天」落到新一天
  await page.getByRole("button", { name: "前一天" }).click();
  await dateIs(label(today));
  await segment("月").click();
  await todayCellIs(next);
  await page.clock.fastForward(24 * 3600_000 + 120_000);
  steps.push(await ctx.step("B：看着前一天，再跨一次午夜 → 等今天格随锚点走到新一天（锚点 tick 已触发）", () => {}, () => todayCellIs(afterNext)));
  await segment("日").click();
  await dateIs(label(today));
  ctx.assert((await page.locator(".timeline-now-line").count()) === 0, "B：看着别的日期跨午夜不应有「现在」线");
  steps.push({ label: "B：回日视图 → 日期仍停在前一天、无红线（不切日）", ok: true, evidence: await ctx.capture("midnight-flip-other-day") });
  await page.getByRole("button", { name: "今天" }).click();
  await dateIs(label(afterNext));
  steps.push({ label: "对照：点「今天」落到第二个新一天", ok: true });
  return { steps, sideEffects: {} };
}

export const recipes = {
  nav,
  "quick-add": quickAdd,
  search,
  settings,
  copilot,
  onboarding,
  "smart-schedule": smartSchedule,
  "copilot-chat": copilotChat,
  "stats-chat": statsChat,
  "chat-plan-draft": chatPlanDraft,
  "blur-todo-main": blurTodoMain,
  "blur-todo-widget": blurTodoWidget,
  "blur-detail-note": blurDetailNote,
  "blur-detail-recurring": blurDetailRecurring,
  "blur-scope-ask": blurScopeAsk,
  "widget-tab-flush": widgetTabFlush,
  "detail-five-state": detailFiveState,
  "widget-detail-five-state": widgetDetailFiveState,
  "widget-detail-scroll-guard": widgetDetailScrollGuard,
  "widget-detail-scope-ask-pos": widgetDetailScopeAskPos,
  "detail-recurring-done": detailRecurringDone,
  "widget-detail-icebreak": widgetDetailIcebreak,
  "widget-today-parity": widgetTodayParity,
  "widget-today-quick-add": widgetTodayQuickAdd,
  "now-follow": nowFollow,
  "midnight-flip": midnightFlip,
};
