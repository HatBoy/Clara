/**
 * verify-clara 真机验证共享库（技能 .claude/skills/verify-clara/SKILL.md 的 helper 底座）。
 *
 * 形态 = dev 真机壳：隔离后端（无 reload uvicorn + CLARA_DATA_DIR 临时库）+ `tauri dev`
 * 以 `--config` 覆盖 identifier/productName（OS 级身份换壳：配置目录 / WebView2 数据目录 /
 * 单实例锁 / autostart 注册表键全部与日常实例零碰撞）+ `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`
 * 开 WebView2 远程调试端口，Playwright `connectOverCDP` 接管真实 webview（语义句柄驱动，
 * 零屏幕坐标）。
 *
 * 隔离红线（与 scripts/perf-baseline.mjs / smoke-long-task-split.mjs 同源教训）：
 * - 后端必须传 CLARA_DATA_DIR，否则连 dev 库 backend/data/clara.db 做真实 WebDAV 同步
 * - 宿主必须覆盖 identifier，否则窗口几何 / layout.json 写进 %APPDATA%\com.hat.clara\
 * - 清理只按本会话记录的 PID 树杀进程，绝不按进程名全杀；证据目录恒保留
 */
/* global process, fetch, setTimeout, Buffer, document, window, location, PerformanceObserver, performance */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { BACKEND_PORT, VITE_PORT, BACKEND_URL } from "../perf/env.mjs";
import { SEED_SPEC } from "../perf/seed.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(__dirname, "..", "..");

// 验证专用 OS 级身份（tauri dev --config 覆盖；正常构建不含）
export const VERIFY_IDENTIFIER = "com.hat.clara.verify";
export const VERIFY_PRODUCT_NAME = "Clara Verify";
// 真实实例的 productName（tauri.conf.json）= autostart 插件写 HKCU Run 键用的键名
export const REAL_PRODUCT_NAME = "Clara";
export const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

export { BACKEND_PORT, VITE_PORT, BACKEND_URL };
export const EVIDENCE_ROOT = path.join(REPO, ".scratch", "verification-evidence");
export const POINTER = path.join(EVIDENCE_ROOT, "current.json");
// 收件箱徽标 = 侧栏导航第 2 项的徽标（scripts/perf/scenarios.mjs 同款；徽标文本计入按钮
// 可访问名，故不能用 getByRole name 精确匹配导航项）
export const INBOX_BADGE = ".sidebar-nav .sidebar-nav-item:nth-child(2) .sidebar-badge";
// 主窗口 webview 的 URL（dev 固定 devUrl；reminder.html / widget.html 为隐藏辅助窗）
export const MAIN_URL_RE = /^http:\/\/(localhost|127\.0\.0\.1):1420\/?$/;
// 小部件窗口 webview 的 URL：窗口默认隐藏（conf visible:false）但 webview 常驻、在 CDP 目标列表里，
// 失焦类旅程经 ctx.widget 接管（先 show 再驱动，见 waitWidgetReady）
export const WIDGET_URL_RE = /^http:\/\/(localhost|127\.0\.0\.1):1420\/widget\.html\/?$/;

/**
 * 已知良性 console.error（精确子串匹配，计入 benign 不计入失败）。
 * 目前为空：2026-12-21 `src/lib/tauri.ts syncAutostart` 改为先读 isEnabled() 再按差异落笔，
 * 启动期 autostart 的「os error 2」已根治——再出现即回归，不得重新加回。
 * 每条须注明代码出处与成因——新增条目前先确认它不是被掩盖的真实故障。
 */
export const BENIGN_CONSOLE_ERRORS = [];

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 定位能 import 后端依赖的 Python（CLARA_PYTHON 环境变量 > conda clara 环境 > PATH）。 */
export function resolvePython() {
  const candidates = [
    process.env.CLARA_PYTHON,
    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
    "python",
  ].filter(Boolean);
  for (const exe of candidates) {
    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy"], { encoding: "utf8" });
    if (res.status === 0) return exe;
  }
  throw new Error("未找到可用的 clara Python 环境（设 CLARA_PYTHON 或在 conda clara 环境内运行）");
}

export function portInUse(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(true));
    srv.once("listening", () => srv.close(() => resolve(false)));
    srv.listen(port, "127.0.0.1");
  });
}

/** 让 OS 分配一个空闲回环端口（调试端口等临时用途）。 */
export function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** 日志文件尾部（子进程以 fd 直写日志文件，父进程退出后仍持续落盘；等待期按需回读）。 */
export function fileTail(file, size = 40) {
  let text = "";
  try {
    const fd = fs.openSync(file, "r");
    const stat = fs.fstatSync(fd);
    const buf = Buffer.alloc(Math.min(stat.size, 16_384));
    fs.readSync(fd, buf, 0, buf.length, stat.size - buf.length);
    fs.closeSync(fd);
    text = buf.toString("utf8");
  } catch {
    /* 日志尚未创建 */
  }
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(-size)
    .join("\n");
}

/** 以追加写文件为 stdio 生成 spawn 选项（日志落文件而非管道：父进程退出不掐断子进程输出）。 */
export function fileStdio(file) {
  const fd = fs.openSync(file, "a");
  const stdio = ["ignore", fd, fd];
  return { stdio, release: () => fs.closeSync(fd) };
}

export async function waitForHttp(url, timeoutMs, tail, onTick) {
  const t0 = Date.now();
  let lastTick = 0;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return Date.now() - t0;
    } catch {
      /* 未就绪 */
    }
    const elapsed = Date.now() - t0;
    if (elapsed > timeoutMs) {
      throw new Error(`等待超时: ${url}\n--- 进程尾部输出 ---\n${tail ? tail.text() : "(无)"}`);
    }
    if (onTick && elapsed - lastTick >= 15_000) {
      lastTick = elapsed;
      onTick(elapsed, tail?.text());
    }
    await sleep(400);
  }
}

export function fileMtime(p) {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return null;
  }
}

/** 目录快照：maxDepth 层内文件的 相对路径 → "size:mtimeMs"（隔离绊线对比用）。 */
export function snapshotTree(dir, maxDepth) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  const walk = (d, depth) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (depth < maxDepth) walk(p, depth + 1);
      } else {
        const st = fs.statSync(p);
        out[path.relative(dir, p)] = `${st.size}:${st.mtimeMs}`;
      }
    }
  };
  walk(dir, 0);
  return out;
}

/** 注册表字符串值（不存在 → null）。 */
export function regQuery(key, name) {
  const r = spawnSync("reg", ["query", key, "/v", name], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const m = r.stdout.match(/REG_SZ\s+(.*)$/m);
  return m ? m[1].trim() : r.stdout.trim();
}

/** 全进程表 pid → { ppid, name }（PowerShell CIM，一次拉全表后在 JS 侧建树）。 */
export function processTable() {
  const r = spawnSync(
    "powershell",
    ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`读取进程表失败: ${r.stderr}`);
  const rows = JSON.parse(r.stdout.trim() || "[]");
  const table = new Map();
  for (const row of [].concat(rows)) table.set(row.ProcessId, { ppid: row.ParentProcessId, name: row.Name });
  return table;
}

/** pid 的全部子孙（含自身）集合。 */
export function descendants(table, pid) {
  const out = new Set([pid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, info] of table) {
      if (!out.has(id) && out.has(info.ppid)) {
        out.add(id);
        grew = true;
      }
    }
  }
  return out;
}

/** 监听 port 的进程 PID 列表（netstat -ano）。 */
export function listenersOn(port) {
  const r = spawnSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8" });
  const pids = [];
  for (const line of r.stdout.split(/\r?\n/)) {
    if (!/LISTENING/.test(line)) continue;
    const local = line.trim().split(/\s+/)[1];
    if (local && local.endsWith(`:${port}`)) pids.push(Number(line.trim().split(/\s+/).pop()));
  }
  return pids;
}

export function pidAlive(pid) {
  const r = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/NH"], { encoding: "utf8" });
  return r.stdout.includes(String(pid));
}

// —— 运行状态（证据目录内的 state.json + 根指针 current.json）——

export function readPointer() {
  try {
    return JSON.parse(fs.readFileSync(POINTER, "utf8"));
  } catch {
    return null;
  }
}

export function writePointer(runDir) {
  fs.writeFileSync(POINTER, JSON.stringify({ runDir }, null, 2));
}

export function loadState() {
  const pointer = readPointer();
  if (!pointer) throw new Error("没有进行中的验证运行（先执行 up）");
  const state = JSON.parse(fs.readFileSync(path.join(pointer.runDir, "state.json"), "utf8"));
  state.runDir = pointer.runDir;
  return state;
}

export function saveState(state) {
  const { runDir, ...rest } = state;
  fs.writeFileSync(path.join(runDir, "state.json"), JSON.stringify(rest, null, 2));
}

/** 受保护位置快照（up 前与 down 后各拍一次，必须逐字节一致）。 */
export function snapshotProtected() {
  const appdata = process.env.APPDATA;
  const local = process.env.LOCALAPPDATA;
  const devData = path.join(REPO, "backend", "data");
  return {
    devDb: {
      db: fileMtime(path.join(devData, "clara.db")),
      wal: fileMtime(path.join(devData, "clara.db-wal")),
      configSnapshot: fileMtime(path.join(devData, "config_snapshot.json")),
      syncSnapshot: snapshotTree(path.join(devData, "sync_snapshot"), 1),
    },
    hostConfig: snapshotTree(path.join(appdata, "com.hat.clara"), 2),
    webViewData: snapshotTree(path.join(local, "com.hat.clara"), 1),
    packagedData: snapshotTree(path.join(appdata, "clara"), 1),
    autostart: regQuery(RUN_KEY, REAL_PRODUCT_NAME),
  };
}

export function appendJsonl(file, record) {
  fs.appendFileSync(file, `${JSON.stringify(record)}\n`);
}

// —— 浏览器侧：CDP 接管真实 webview ——

/** 接管主窗口 webview：console/pageerror 落 console.log + 长任务观察器 + CDP 会话；小部件页一并挑出（可缺省）。 */
export async function attach(state) {
  // noDefaults：不套 Playwright 对默认 context 的覆盖——其中 Emulation.setFocusEmulationEnabled 会让页面
  // 恒视为已聚焦（document.hasFocus 恒 true、OS 焦点离开不派发 DOM blur）。「窗口失焦收起」类旅程必须
  // 拿真实焦点链路（set_focus → WM_KILLFOCUS → DOM blur）；其余覆盖（acceptDownloads 等）对验证无意义
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${state.cdpPort}`, { noDefaults: true });
  const consoleLog = path.join(state.runDir, "console.log");
  const errors = [];
  const record = (type, text, extra = {}) => {
    const entry = { t: new Date().toISOString(), type, text, ...extra };
    errors.push(entry);
    appendJsonl(consoleLog, entry);
  };
  const wire = (page) => {
    // 来源页随记录落盘：三个 webview（主窗 / reminder / widget）共享 origin，"Failed to load resource"
    // 只带资源 URL，没有 page 字段就无法归属是哪一页发的（2026-12-21 favicon.ico 404 排障实证）
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") {
        record(`console.${m.type()}`, m.text(), { page: page.url(), ...(m.location()?.url ? { url: m.location().url } : {}) });
      }
    });
    page.on("pageerror", (e) => record("pageerror", e.message, { page: page.url(), ...(e.stack ? { stack: e.stack } : {}) }));
  };
  browser.contexts().forEach((c) => {
    c.pages().forEach(wire);
    c.on("page", wire);
  });
  browser.on("context", (c) => {
    c.pages().forEach(wire);
    c.on("page", wire);
  });

  // 主窗口页面可能晚于调试端口出现（环境先建、页面后导航）
  let main = null;
  const deadline = Date.now() + 60_000;
  while (!main) {
    main = browser.contexts().flatMap((c) => c.pages()).find((p) => MAIN_URL_RE.test(p.url()));
    if (main) break;
    if (Date.now() > deadline) throw new Error("60s 内未出现主窗口 webview（devUrl :1420）");
    await sleep(300);
  }
  wire(main);
  const cdp = await main.context().newCDPSession(main);
  await cdp.send("Performance.enable").catch(() => {});
  await installLongtaskObserver(main);
  // 小部件页：conf 建窗即建 webview（隐藏），attach 时应已在目标列表；不等待——仅两窗旅程需要，
  // 缺席由旅程首条断言报出（ctx.widget 为 null）
  const widget = browser.contexts().flatMap((c) => c.pages()).find((p) => WIDGET_URL_RE.test(p.url())) ?? null;
  let widgetCdp = null;
  if (widget) {
    widgetCdp = await widget.context().newCDPSession(widget);
    await widgetCdp.send("Performance.enable").catch(() => {});
    await installLongtaskObserver(widget);
  }
  return {
    browser,
    main,
    widget,
    cdp,
    widgetCdp,
    errors,
    /** 兜底：接管期间新建页面（如刷新后目标重建）也挂监听 */
    detach: async () => {
      await browser.close().catch(() => {});
    },
  };
}

/** 注入长任务观察器（页面刷新后需重新注入；幂等）。 */
export async function installLongtaskObserver(page) {
  await page
    .evaluate(() => {
      if (window.__claraVerify) return;
      const sink = { longtasks: [] };
      window.__claraVerify = sink;
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) sink.longtasks.push({ start: e.startTime, dur: e.duration });
        }).observe({ type: "longtask", buffered: true });
      } catch {
        /* 运行时不支持 longtask 则仅无长任务数据 */
      }
    })
    .catch(() => {});
}

async function perfMetrics(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

/**
 * 接管后重载主窗口（仅 up 用）：监听器须先于页面启动脚本就位，启动期 console 才有
 * 完整覆盖——CDP 端口先于页面导航出现，但 Playwright 发现目标的时机不确定，重载一次
 * 把“先接线、后启动”变成确定性顺序。
 */
export async function reloadForBootCapture(page) {
  await page.reload({ waitUntil: "load", timeout: 60_000 });
}

/**
 * 页面就绪信号（launch 成功判据，不是“进程起了/端口通了”）：真实 Tauri 宿主内、
 * 外壳挂载、快捷录入可交互、无启动错误条、无错误边界兜底，且启动三请求（设置 /
 * 项目 / 未排期待办）已完成。strict（仅 up）再要求数据链到位：seeded 模式 = 收件箱
 * 徽标 ≥ 种子无项目待办数；empty 模式 = 首启访谈向导已弹出。运行中重载用非 strict——
 * 徽标会随旅程改动，不能当通用信号。
 */
export async function waitReady(page, { seeded, strict = true }) {
  await page.waitForFunction(
    ({ mode, min }) => {
      if (!("__TAURI_INTERNALS__" in window)) return false;
      if (!document.querySelector(".app")) return false;
      const input = document.querySelector(".quick-add-input");
      if (!input || input.getBoundingClientRect().width === 0) return false;
      if (document.querySelector(".sync-boot-hint.error")) return false;
      if ([...document.querySelectorAll('[role="alert"]')].some((el) => el.textContent?.includes("渲染异常"))) return false;
      if (document.querySelectorAll(".sidebar-nav-item").length !== 4) return false;
      const res = performance.getEntriesByType("resource").map((e) => e.name);
      if (!["/api/settings", "/api/projects", "/api/tasks?unscheduled=true"].every((p) => res.some((n) => n.includes(p)))) return false;
      if (mode === "seeded") {
        const badge = document.querySelector(".sidebar-nav .sidebar-nav-item:nth-child(2) .sidebar-badge");
        return !!badge && Number(badge.textContent) >= min;
      }
      if (mode === "empty") return !!document.querySelector('[role="dialog"][aria-label="入职访谈"]');
      return true;
    },
    { mode: strict ? (seeded ? "seeded" : "empty") : "any", min: SEED_SPEC.inboxFree },
    { timeout: 90_000, polling: 250 },
  );
  // 启动尾部效应（默认视图对齐、洞察类拉取）沉淀，同 perf bootPage 口径
  await sleep(1500);
}

/**
 * 小部件页就绪信号（两窗旅程用）：真实 Tauri 宿主内、外壳挂载、双 tab 在场、快捷录入可交互、
 * 启动两请求（设置 / 未排期待办）已完成。须先 show 再等——隐藏窗口的 WebView2 计时器节流，且
 * 几何恢复 effect 在挂载后异步 setPosition/setSize，窗口可见后几何才有意义。
 */
export async function waitWidgetReady(page) {
  await page.waitForFunction(
    () => {
      if (!("__TAURI_INTERNALS__" in window)) return false;
      if (!document.querySelector(".widget-shell")) return false;
      const input = document.querySelector(".quick-add-input");
      if (!input || input.getBoundingClientRect().width === 0) return false;
      if (document.querySelectorAll('.widget-tab[role="tab"]').length !== 2) return false;
      const res = performance.getEntriesByType("resource").map((e) => e.name);
      return ["/api/settings", "/api/tasks?unscheduled=true"].every((p) => res.some((n) => n.includes(p)));
    },
    null,
    { timeout: 60_000, polling: 250 },
  );
  await sleep(800); // 尾部沉淀同 waitReady 口径（几何恢复 + 首轮渲染），非步骤 until
}

/** 经 Tauri 窗口 API 显示小部件（真源 widget.json 不写——仅验证实例内存态，down 整体清理）。 */
export async function showWidget(page) {
  await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|show", { label: "widget" }));
}

/**
 * 真实焦点转移：经 Tauri `set_focus`（OS 级 SetForegroundWindow → 对侧窗收到 WM_KILLFOCUS → WebView2
 * 焦点链路 → DOM 元素 blur + window blur）。Playwright 合成点击 / 键盘只到渲染层、不动 OS 焦点，
 * 不能替代；`dispatchEvent(new Event("blur"))` 也绕过 WebView2 链路，仅作诊断兜底。
 * 从 page（任意已接管页）发起，移到 label 窗口。
 */
export async function focusWindow(page, label) {
  await page.evaluate((l) => window.__TAURI_INTERNALS__.invoke("plugin:window|set_focus", { label: l }), label);
}

/** 等到 page 的 document.hasFocus() 等于 want（noDefaults 接管下反映真实 OS 焦点）；超时返回 false。 */
export async function waitFocused(page, want, timeout = 5_000) {
  return page
    .waitForFunction((w) => document.hasFocus() === w, want, { timeout, polling: 100 })
    .then(() => true)
    .catch(() => false);
}

/**
 * 统计隔离实例各 webview 向后端发出的写请求（method + URL 片段匹配）。后端以 --log-level warning
 * 运行、无 access log，「恰一次 PATCH」只能在网络边界计数：main / widget / reminder 三页共享后端，
 * 跨页合计才是后端收到的次数。返回 { count, urls, stop }。
 */
export function trackWrites(browser, method, urlIncludes) {
  const hits = [];
  const onRequest = (r) => {
    if (r.method() === method && r.url().includes(urlIncludes)) hits.push(r.url());
  };
  const pages = browser.contexts().flatMap((c) => c.pages());
  for (const p of pages) p.on("request", onRequest);
  return {
    count: () => hits.length,
    urls: hits,
    stop: () => {
      for (const p of pages) p.off("request", onRequest);
    },
  };
}

/** 渲染进程健康画像（doctor 用，只读）。 */
export async function rendererProfile(page) {
  return page.evaluate(() => ({
    url: location.href,
    title: document.title,
    isTauri: "__TAURI_INTERNALS__" in window,
    appMounted: !!document.querySelector(".app"),
    domNodes: document.querySelectorAll(".app *").length,
    quickAddVisible: (() => {
      const el = document.querySelector(".quick-add-input");
      return !!el && el.getBoundingClientRect().width > 0;
    })(),
    bootError: document.querySelector(".sync-boot-hint.error")?.textContent ?? null,
    boundaryAlerts: [...document.querySelectorAll('[role="alert"]')]
      .map((el) => el.textContent?.trim() ?? "")
      .filter((t) => t.includes("渲染异常")),
    navItems: [...document.querySelectorAll(".sidebar-nav-item")].map((b) => b.textContent.trim()),
    activeNav: document.querySelector('.sidebar-nav-item[aria-current="page"]')?.textContent.trim() ?? null,
    inboxBadge: document.querySelector(".sidebar-nav .sidebar-nav-item:nth-child(2) .sidebar-badge")?.textContent ?? null,
    wizardVisible: !!document.querySelector('[role="dialog"][aria-label="入职访谈"]'),
    viewport: [window.innerWidth, window.innerHeight],
  }));
}

/** 白屏嫌疑：外壳未挂载 / DOM 近空 / 启动错误条 / 错误边界兜底。 */
export function whiteScreenSuspect(profile) {
  return (
    !profile.isTauri ||
    !profile.appMounted ||
    profile.domNodes < 50 ||
    !profile.quickAddVisible ||
    !!profile.bootError ||
    profile.boundaryAlerts.length > 0
  );
}

/** 截图取证 → shots/<name>.png，返回相对 run 目录路径。 */
export async function capture(page, runDir, name) {
  const dir = path.join(runDir, "shots");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file });
  return path.relative(runDir, file).replace(/\\/g, "/");
}

/**
 * 交互响应耗时：页内 performance.now 计时（点击 → 可观察结果），附 CDP 性能计数增量
 * 与窗口内长任务（>50ms）列表。until 为“可观察结果已出现”的等待（locator.waitFor /
 * waitForFunction），不得用固定 sleep 代替。
 */
export async function measure(page, cdp, runDir, label, action, until) {
  await installLongtaskObserver(page);
  const m0 = await perfMetrics(cdp);
  const t0 = await page.evaluate(() => performance.now());
  await action();
  if (until) await until();
  const ms = await page.evaluate((t) => performance.now() - t, t0);
  const longtasks = await page.evaluate(
    (t) => (window.__claraVerify?.longtasks || []).filter((e) => e.start >= t).map((e) => Math.round(e.dur)),
    t0,
  );
  const m1 = await perfMetrics(cdp);
  const rec = {
    label,
    ms: Math.round(ms),
    longtasks,
    layout: m1.LayoutCount - m0.LayoutCount,
    recalcStyle: m1.RecalcStyleCount - m0.RecalcStyleCount,
    mainThreadMs: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000),
  };
  appendJsonl(path.join(runDir, "timings.jsonl"), rec);
  return rec;
}

/** 控制台红线汇总：未捕获异常（pageerror）必须为 0；console.error 扣除良性豁免后必须为 0。 */
export function consoleVerdict(errors) {
  const uncaught = errors.filter((e) => e.type === "pageerror");
  const consoleErrors = errors.filter((e) => e.type === "console.error");
  const benign = consoleErrors.filter((e) => BENIGN_CONSOLE_ERRORS.some((b) => e.text.includes(b)));
  const real = consoleErrors.filter((e) => !BENIGN_CONSOLE_ERRORS.some((b) => e.text.includes(b)));
  return { uncaught, benign, real, ok: uncaught.length === 0 && real.length === 0 };
}

/** 后端 REST（Node 侧 fetch，用于前置落库与副作用核验）。 */
export async function api(method, urlPath, body) {
  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

/** 按 PID 精确杀进程树（只杀本会话启动并记录的 PID；taskkill /T 覆盖 cargo → clara.exe → webview2 整棵）。 */
export async function killTreeByPid(pid, label) {
  if (!pid || !pidAlive(pid)) return false;
  spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  for (let i = 0; i < 10 && pidAlive(pid); i++) await sleep(500);
  if (pidAlive(pid)) throw new Error(`进程树 ${label}(${pid}) 未能终止——请手动核查，勿按进程名全杀`);
  return true;
}
