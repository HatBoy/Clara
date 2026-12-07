/**
 * Chrome tracing 采集与解析（perf-baseline.mjs 的浏览器渲染侧数据源）。
 *
 * 采集：CDP Tracing.start（transferMode=ReportEvents）→ 场景窗口 → Tracing.end，
 * 事件经 Tracing.dataCollected 增量回收（Chromium 159 实测：Paint/Layout/
 * UpdateLayoutTree/Layerize/RunTask 均为主线程 X 相事件；主线程以 thread_name
 * 元数据 CrRendererMain 识别）。
 *
 * 解析：窗口边界不靠时钟换算——探针在每个窗口起止打 performance.mark
 * （trace 内同名事件，cat 含 blink.user_timing），直接用 mark 的 trace 时间戳
 * 切片，React 侧与 Chrome 侧天然同一时间轴。
 *
 * 单测接缝：parseTrace/sliceMain 为纯函数，`node scripts/perf/trace.mjs` 跑合成
 * 事件表自检（无测试框架依赖——前端测试基建工程化在本工程范围外）。
 */
/* global console, process */

import { pathToFileURL } from "node:url";

const CATEGORIES = "disabled-by-default-devtools.timeline,devtools.timeline,blink.user_timing";
const LONG_TASK_US = 50_000; // 长任务阈值 50ms（与 LongTasks API 口径一致）
const BORDER_TASK_US = 40_000; // 临界带下沿：40–50ms 任务计数（阈值跨线抖动的自解释指标）

/**
 * 开一段 tracing。返回 { stop }：stop() 结束采集并返回完整事件数组。
 * 每个场景独立一段（起停轻量，且避免跨场景缓冲混淆）。
 */
export async function startTracing(page) {
  const session = await page.context().newCDPSession(page);
  const events = [];
  session.on("Tracing.dataCollected", (d) => {
    for (const e of d.value || []) events.push(e);
  });
  const complete = new Promise((resolve) => {
    session.on("Tracing.tracingComplete", () => resolve());
  });
  await session.send("Tracing.start", {
    categories: CATEGORIES,
    transferMode: "ReportEvents",
  });
  return {
    async stop() {
      await session.send("Tracing.end");
      await complete;
      await session.detach();
      return events;
    },
  };
}

const key = (e) => e.pid + ":" + e.tid;

/**
 * 解析一段 trace，返回 { histogram, windows }：
 * - histogram：主线程全部 X 相事件按名字计数（诊断原始面，进 baseline.json）
 * - windows[label]：探针窗口（入参 windows）的切片指标；mark 缺失时该窗口为 null
 */
export function parseTrace(events, windows) {
  const mainThreads = new Set();
  for (const e of events) {
    if (e.ph === "M" && e.name === "thread_name" && e.args?.name === "CrRendererMain") {
      mainThreads.add(key(e));
    }
  }
  const histogram = {};
  for (const e of events) {
    if (e.ph !== "X" || !mainThreads.has(key(e))) continue;
    histogram[e.name] = (histogram[e.name] || 0) + 1;
  }
  const marks = {};
  for (const e of events) {
    const m = /^claraPerf:(.+):(start|end)$/.exec(String(e.name || ""));
    if (m && String(e.cat || "").includes("blink.user_timing")) marks[m[1] + "@" + m[2]] = e.ts;
  }
  const out = {};
  for (const w of windows) {
    const s = marks[w.label + "@start"];
    const t = marks[w.label + "@end"];
    out[w.label] =
      s !== undefined && t !== undefined ? sliceMain(events, mainThreads, s, t) : null;
  }
  return { histogram, windows: out };
}

/** 主线程 [fromUs, toUs]（trace 微秒）切片指标。 */
export function sliceMain(events, mainThreads, fromUs, toUs) {
  const m = {
    paint: 0,
    layout: 0,
    style: 0,
    layerize: 0,
    tasks: 0,
    taskTotalMs: 0,
    borderTasks: 0,
    longTasks: 0,
    longTotalMs: 0,
    longMaxMs: 0,
  };
  for (const e of events) {
    if (e.ph !== "X" || !mainThreads.has(key(e))) continue;
    if (e.ts < fromUs || e.ts > toUs) continue;
    const durMs = (e.dur || 0) / 1000;
    switch (e.name) {
      case "Paint":
        m.paint++;
        break;
      case "Layout":
        m.layout++;
        break;
      case "UpdateLayoutTree":
        m.style++;
        break;
      case "Layerize":
        m.layerize++;
        break;
      case "RunTask":
        m.tasks++;
        m.taskTotalMs += durMs;
        if (durMs > LONG_TASK_US / 1000) {
          m.longTasks++;
          m.longTotalMs += durMs;
          m.longMaxMs = Math.max(m.longMaxMs, durMs);
        } else if (durMs > BORDER_TASK_US / 1000) {
          m.borderTasks++;
        }
        break;
    }
  }
  for (const k of ["taskTotalMs", "longTotalMs", "longMaxMs"]) m[k] = Math.round(m[k] * 10) / 10;
  return m;
}

// —— 合成事件表自检（改动解析逻辑后跑一次：node scripts/perf/trace.mjs）——

function selftest() {
  const mk = (name, ts, dur, tid = 1) => ({ ph: "X", name, ts, dur, pid: 10, tid });
  const events = [
    { ph: "M", name: "thread_name", pid: 10, tid: 1, args: { name: "CrRendererMain" } },
    { ph: "M", name: "thread_name", pid: 10, tid: 2, args: { name: "Compositor" } },
    { ph: "I", name: "claraPerf:demo:start", cat: "blink.user_timing", ts: 100_000, pid: 10, tid: 1 },
    mk("RunTask", 110_000, 30_000), // 30ms 普通任务
    mk("RunTask", 115_000, 45_000), // 45ms 临界带任务
    mk("Paint", 120_000, 500),
    mk("Layout", 130_000, 800),
    mk("UpdateLayoutTree", 131_000, 700),
    mk("RunTask", 200_000, 80_000), // 80ms 长任务
    mk("Paint", 300_000, 600), // 窗口外（end mark 之后）
    mk("Paint", 205_000, 400, 2), // 合成器线程，不计
    { ph: "I", name: "claraPerf:demo:end", cat: "blink.user_timing", ts: 290_000, pid: 10, tid: 1 },
  ];
  const parsed = parseTrace(events, [{ label: "demo" }]);
  const w = parsed.windows.demo;
  const expect = (name, got, want) => {
    if (got !== want) throw new Error(`selftest 失败 ${name}: 得到 ${got} 期望 ${want}`);
  };
  expect("paint", w.paint, 1);
  expect("layout", w.layout, 1);
  expect("style", w.style, 1);
  expect("layerize", w.layerize, 0);
  expect("tasks", w.tasks, 3);
  expect("longTasks", w.longTasks, 1);
  expect("longTotalMs", w.longTotalMs, 80);
  expect("longMaxMs", w.longMaxMs, 80);
  expect("borderTasks", w.borderTasks, 1);
  expect("taskTotalMs", w.taskTotalMs, 155);
  console.log("trace.mjs 自检通过");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  selftest();
}
