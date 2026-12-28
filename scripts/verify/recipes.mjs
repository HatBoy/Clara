/**
 * verify-clara 特性旅程（每条 = 用户路径 + 可观察结果 + 取证）。
 * 与 .claude/skills/verify-clara/features/*.md 一一对应：改旅程须同步改特性文件。
 * ctx 由 verify-clara.mjs 注入：{ page, widget, on, capture, measure, step, assert, api, sleep }。
 */
/* global document, window, MutationObserver, performance */

import {
  focusWindow,
  showWidget,
  trackWrites,
  waitFocused,
  waitReady,
  waitWidgetReady,
} from "./lib.mjs";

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
  const before = (await api("GET", "/api/tasks?unscheduled=true")).length;
  assert(before >= 3, `需 ≥3 条未排期待办，实际 ${before}`);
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
      seriesHint: root.querySelector(".schedule-detail-series-hint")?.textContent ?? null,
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
  const { widget, api } = ctx;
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
        await detail.waitFor({ state: "hidden", timeout: 10_000 });
        await widget.locator(".widget-notice").filter({ hasText: /已排 15 分钟|已加入收件箱/ }).waitFor({ state: "visible", timeout: 10_000 });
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
  ctx.assert((src.subtasks ?? []).some((s) => s.title.includes("15 分钟启动")), "原任务应同步获得一条 15 分钟启动子任务");
  writes.stop();
  steps.push({ label: `后端核验：恰多一个 15 分钟破冰块（${block.start_time ? "已落位 " + block.start_time : "入收件箱"}），原任务挂 15 分钟启动子任务`, ok: true });
  return { steps, sideEffects: { eventId: created.id, patchCount: 1 } };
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
};
