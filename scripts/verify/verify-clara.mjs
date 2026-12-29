/**
 * verify-clara 真机验证驾驭器——技能 .claude/skills/verify-clara/SKILL.md 的 helper。
 *
 *   node scripts/verify/verify-clara.mjs up [--empty] [--with-model]
 *                                  预检 + 隔离启动 + 就绪信号（--with-model 只读导入日常激活模型并关定时流）
 *   node scripts/verify/verify-clara.mjs doctor          只读自检 → doctor.json（进程/端口归属/渲染/控制台/模型态）
 *   node scripts/verify/verify-clara.mjs drive <recipe>  跑一条特性旅程（recipes.mjs，十条）→ results/<recipe>.json
 *   node scripts/verify/verify-clara.mjs run <file.mjs>  跑自定义旅程（文件导出 default async (ctx) => {}）
 *   node scripts/verify/verify-clara.mjs shot <name>     单张截图取证 → shots/<name>.png
 *   node scripts/verify/verify-clara.mjs status          打印当前运行状态（只读）
 *   node scripts/verify/verify-clara.mjs down            按 PID 精确清理 + 隔离绊线核验 + summary.md（证据保留）
 *
 * 退出码：0 通过 / 1 断言或控制台红线失败 / 2 隔离绊线被触碰（down）。
 * 证据根目录 .scratch/verification-evidence/<runId>/；current.json 指向进行中的运行。
 */
/* global console, process, fetch */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import {
  BACKEND_PORT,
  VITE_PORT,
  BACKEND_URL,
  REPO,
  EVIDENCE_ROOT,
  POINTER,
  RUN_KEY,
  VERIFY_IDENTIFIER,
  VERIFY_PRODUCT_NAME,
  REAL_PRODUCT_NAME,
  resolvePython,
  portInUse,
  freePort,
  fileTail,
  fileStdio,
  waitForHttp,
  snapshotProtected,
  readPointer,
  writePointer,
  loadState,
  saveState,
  attach,
  reloadForBootCapture,
  waitReady,
  rendererProfile,
  whiteScreenSuspect,
  capture,
  measure,
  consoleVerdict,
  api,
  killTreeByPid,
  pidAlive,
  processTable,
  descendants,
  listenersOn,
  regQuery,
  sleep,
} from "./lib.mjs";
import { seedBackend } from "../perf/seed.mjs";
import { recipes } from "./recipes.mjs";

const iso = () => new Date().toISOString();
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));
// 验证运行自己会拉起的进程名（up 的子孙树快照 + down 的孤儿清扫白名单）：tauri dev 的 node/cmd/conhost/cargo、
// 宿主 clara、WebView2、后端 python；名单外的进程即使在树里也不得按 PID 终止
const VERIFY_OWN_PROCESS_NAMES = new Set([
  "node.exe",
  "cmd.exe",
  "conhost.exe",
  "cargo.exe",
  "rustc.exe",
  "clara.exe",
  "msedgewebview2.exe",
  "python.exe",
]);

async function preflight() {
  for (const [port, who] of [
    [BACKEND_PORT, "日常 dev 终端 1 的 uvicorn？"],
    [VITE_PORT, "日常 dev 终端 2 的 tauri dev / vite？"],
  ]) {
    if (await portInUse(port)) {
      throw new Error(
        `端口 ${port} 被占用（${who}）——dev 形态前后端硬编码 ${BACKEND_PORT}/${VITE_PORT}，验证运行必须独占；请先停掉日常 dev 实例再 up`,
      );
    }
  }
  if (!fs.existsSync(chromium.executablePath())) {
    throw new Error(`Playwright Chromium 未安装（${chromium.executablePath()}）——先执行 npx playwright install chromium`);
  }
}

// —— up ——

// 真实模型注入后必须关掉的定时流：agent_loop 60s tick 会“补账”当日晨间对齐等槽位，
// 每个都是真实 LLM 调用；交互式旅程不该为后台任务付 token，也不该被其 SSE 事件干扰
const SCHEDULED_JOB_FLAGS = [
  "morning_enabled",
  "nightly_enabled",
  "prep_enabled",
  "hardtask_enabled",
  "weekly_report_enabled",
  "minutes_enabled",
];

/**
 * --with-model：从日常数据目录只读导出当前激活模型（scripts/verify/export_active_model.py，
 * 库文件复制后读、密钥经后端自身 DPAPI 解出）→ 经正式 REST 注入隔离实例并激活 → 关闭
 * 会花 token 的定时流。明文密钥只存在于本进程内存：不进日志、不进 state.json、不进证据。
 */
async function importModel(state) {
  const r = spawnSync(state.python, [path.join(REPO, "scripts", "verify", "export_active_model.py")], {
    cwd: path.join(REPO, "backend"),
    encoding: "utf8",
    env: { ...process.env, PYTHONUTF8: "1" },
  });
  if (r.status !== 0) {
    throw new Error(
      r.status === 3
        ? "日常数据目录（backend/data）无激活模型——先在日常实例配置并激活模型，或去掉 --with-model"
        : `导出激活模型失败（exit ${r.status}）：${(r.stderr || "").trim().slice(0, 400)}`,
    );
  }
  let created;
  try {
    created = await api("POST", "/api/models", JSON.parse(r.stdout));
  } catch {
    // 422 响应体会回显入参（含密钥），错误信息一律不透传
    throw new Error("注入模型失败（响应体含密钥已隐藏；查 backend.log 排查）");
  }
  await api("POST", `/api/models/${created.id}/activate`);
  const settings = await api("PATCH", "/api/settings", Object.fromEntries(SCHEDULED_JOB_FLAGS.map((k) => [k, false])));
  state.model = { name: created.name, model_name: created.model_name, base_url: created.base_url, thinking_mode: created.thinking_mode };
  state.jobsDisabled = SCHEDULED_JOB_FLAGS.every((k) => settings[k] === false);
}

async function cmdUp({ empty, withModel }) {
  if (readPointer()) throw new Error(`已有进行中的验证运行：${readPointer().runDir}\n先执行 down（或核对其 state.json 后手动清理）`);
  await preflight();
  const python = resolvePython();
  const runId = `${stamp()}-${Math.random().toString(36).slice(2, 6)}`;
  const runDir = path.join(EVIDENCE_ROOT, runId);
  fs.mkdirSync(runDir, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-verify-"));
  const cdpPort = await freePort();
  const state = {
    runDir,
    runId,
    createdAt: iso(),
    python,
    dataDir,
    cdpPort,
    seeded: !empty,
    model: null,
    jobsDisabled: null,
    pids: {},
    versions: null,
    seed: null,
    boot: null,
    protectedBefore: snapshotProtected(),
  };
  console.log(`[up] 证据目录 ${runDir}\n[up] 隔离数据目录 ${dataDir} · WebView2 调试端口 ${cdpPort}`);

  // 子进程须 detached（脱离父进程控制台，否则本命令退出时随 conpty 一起被杀）+
  // 日志以 fd 直写文件（父进程退出后仍落盘）+ unref（父进程不被子进程句柄拖住不退出）
  const backendLogPath = path.join(runDir, "backend.log");
  const backendTail = { text: () => fileTail(backendLogPath) };
  const backendIo = fileStdio(backendLogPath);
  const backend = spawn(
    python,
    ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT), "--log-level", "warning"],
    {
      cwd: path.join(REPO, "backend"),
      env: { ...process.env, CLARA_DATA_DIR: dataDir, PYTHONUTF8: "1" },
      stdio: backendIo.stdio,
      detached: true,
      windowsHide: true,
    },
  );
  backendIo.release();
  backend.unref();
  state.pids.backend = backend.pid;

  let dev = null;
  try {
    await waitForHttp(`${BACKEND_URL}/api/health`, 60_000, backendTail);
    if (withModel) {
      await importModel(state);
      console.log(`[up] 已注入激活模型 ${state.model.model_name}（${state.model.name}）· 定时流已关闭=${state.jobsDisabled}`);
    }
    if (!empty) {
      // 确定性种子（含经 API 显式跳过首启访谈，否则空库恒弹向导）
      state.seed = await seedBackend(BACKEND_URL);
    }

    const hostLogPath = path.join(runDir, "host.log");
    const hostTail = { text: () => fileTail(hostLogPath) };
    // identifier/productName 覆盖 = OS 级身份换壳：配置目录、WebView2 数据目录、单实例锁、
    // autostart Run 键名全部切到验证专用值，与日常实例零碰撞（productName 决定 autostart 键名）
    const config = JSON.stringify({ identifier: VERIFY_IDENTIFIER, productName: VERIFY_PRODUCT_NAME });
    const hostIo = fileStdio(hostLogPath);
    dev = spawn(
      process.execPath,
      [path.join("node_modules", "@tauri-apps", "cli", "tauri.js"), "dev", "--config", config],
      {
        cwd: REPO,
        env: {
          ...process.env,
          WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${cdpPort}`,
          CLARA_DATA_DIR: dataDir,
        },
        stdio: hostIo.stdio,
        detached: true,
        windowsHide: true,
      },
    );
    hostIo.release();
    dev.unref();
    state.pids.tauriDev = dev.pid;
    const exited = new Promise((_, reject) =>
      dev.once("exit", (code) => reject(new Error(`tauri dev 提前退出 code=${code}\n--- 宿主输出尾部 ---\n${hostTail.text()}`))),
    );
    exited.catch(() => {});
    console.log("[up] 宿主启动中（首次覆盖 config 需增量编译约 15s；日志 host.log）");
    await Promise.race([
      waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 600_000, hostTail, (ms) =>
        console.log(`[up] …${Math.round(ms / 1000)}s，等待 WebView2 调试端口`),
      ),
      exited,
    ]);
    const table = processTable();
    const tree = [...descendants(table, dev.pid)];
    state.pids.host = tree.find((pid) => (table.get(pid)?.name || "").toLowerCase() === "clara.exe") ?? null;
    // 记录启动时整棵子孙树（含 vite / cargo 等孙进程）：根进程先死时它们会成孤儿，down 逐 PID 清扫
    state.pids.tree = tree.map((pid) => ({ pid, name: table.get(pid)?.name ?? null }));
    state.versions = {
      browser: (await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json()).Browser,
      node: process.version,
    };
    saveState(state);
    writePointer(runDir);

    const att = await attach(state);
    try {
      await reloadForBootCapture(att.main);
      await waitReady(att.main, { seeded: state.seeded });
      const profile = await rendererProfile(att.main);
      const shot = await capture(att.main, runDir, "boot");
      const verdict = consoleVerdict(att.errors);
      state.boot = {
        readyAt: iso(),
        profile,
        screenshot: shot,
        console: { uncaught: verdict.uncaught.length, benign: verdict.benign.length, real: verdict.real.length },
      };
      saveState(state);
      console.log(
        `[up] 就绪：nav=${profile.navItems.join("/")} · 徽标=${profile.inboxBadge ?? "-"} · 访谈向导=${profile.wizardVisible} · 截图 ${shot}`,
      );
      reportConsole(verdict, "[up]");
      if (whiteScreenSuspect(profile)) throw new Error("就绪后渲染画像仍有白屏嫌疑");
      if (!verdict.ok) process.exitCode = 1;
    } finally {
      await att.detach();
    }
    console.log(
      `[up] 完成 · 运行目录 ${runDir}\n     PID 后端=${state.pids.backend} tauri-dev=${state.pids.tauriDev} 宿主=${state.pids.host ?? "?"} · CDP=${cdpPort}`,
    );
  } catch (e) {
    // 启动失败不得留残：按本次记录的 PID 清理，证据目录（含日志）保留
    await killTreeByPid(state.pids.tauriDev, "tauri-dev").catch(() => {});
    await killTreeByPid(state.pids.backend, "backend").catch(() => {});
    fs.rmSync(dataDir, { recursive: true, force: true });
    throw e;
  }
}

function reportConsole(verdict, tag) {
  if (verdict.uncaught.length) console.error(`${tag} 未捕获异常 ${verdict.uncaught.length} 条：`, verdict.uncaught.map((e) => e.text));
  if (verdict.real.length) console.error(`${tag} console.error ${verdict.real.length} 条：`, verdict.real.map((e) => e.text));
  if (verdict.benign.length) console.log(`${tag} 已知良性 console.error ${verdict.benign.length} 条（见 lib.mjs BENIGN_CONSOLE_ERRORS）`);
}

// —— doctor ——

async function cmdDoctor() {
  const state = loadState();
  const report = { runId: state.runId, at: iso(), processes: {}, backend: {}, control: {}, renderer: null, console: null, isolation: {} };
  for (const [key, pid] of Object.entries(state.pids)) {
    if (key !== "cdp" && key !== "tree") report.processes[key] = { pid, alive: pidAlive(pid) };
  }
  const table = processTable();
  const healthOk = await fetch(`${BACKEND_URL}/api/health`).then((r) => r.ok).catch(() => false);
  const backendListeners = listenersOn(BACKEND_PORT);
  const backendTree = descendants(table, state.pids.backend);
  report.backend = {
    healthOk,
    listenerPids: backendListeners,
    ownedByUs: backendListeners.length > 0 && backendListeners.every((p) => backendTree.has(p)),
  };
  const cdpListeners = listenersOn(state.cdpPort);
  const hostTree = descendants(table, state.pids.tauriDev);
  const version = await fetch(`http://127.0.0.1:${state.cdpPort}/json/version`).then((r) => r.json()).catch(() => null);
  const targets = version
    ? await fetch(`http://127.0.0.1:${state.cdpPort}/json/list`).then((r) => r.json()).catch(() => [])
    : [];
  report.control = {
    cdpPort: state.cdpPort,
    reachable: !!version,
    browser: version?.Browser ?? null,
    targets: targets.map((t) => ({ type: t.type, title: t.title, url: t.url })),
    ownedByUs: cdpListeners.length > 0 && cdpListeners.every((p) => hostTree.has(p)),
  };
  if (version) {
    const att = await attach(state);
    try {
      const profile = await rendererProfile(att.main);
      const shot = await capture(att.main, state.runDir, "doctor");
      report.renderer = { ...profile, whiteScreenSuspect: whiteScreenSuspect(profile), screenshot: shot };
      const verdict = consoleVerdict(att.errors);
      report.console = {
        uncaught: verdict.uncaught,
        benign: verdict.benign.map((e) => e.text),
        real: verdict.real,
      };
    } finally {
      await att.detach();
    }
  }
  const now = snapshotProtected();
  const touched = diffProtected(state.protectedBefore, now);
  report.isolation = {
    identifier: VERIFY_IDENTIFIER,
    dataDir: state.dataDir,
    dataDirExists: fs.existsSync(state.dataDir),
    protectedTouched: touched,
  };
  // 模型态（信息项，不进 ok 判定）：激活模型名 + 定时流是否已关（--with-model 运行应全关）
  const models = await api("GET", "/api/models").catch(() => []);
  const settings = healthOk ? await api("GET", "/api/settings").catch(() => null) : null;
  report.ai = {
    activeModel: models.find((m) => m.is_active)?.model_name ?? null,
    scheduledJobsDisabled: settings ? SCHEDULED_JOB_FLAGS.every((k) => settings[k] === false) : null,
  };
  const allAlive = Object.values(report.processes).every((p) => p.alive);
  report.ok =
    allAlive &&
    healthOk &&
    report.backend.ownedByUs &&
    report.control.reachable &&
    report.control.ownedByUs &&
    !!report.renderer &&
    !report.renderer.whiteScreenSuspect &&
    (report.console?.uncaught.length ?? 1) === 0 &&
    (report.console?.real.length ?? 1) === 0 &&
    touched.length === 0;
  writeJson(path.join(state.runDir, "doctor.json"), report);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

// —— drive / run ——

function makeCtx(state, att) {
  const { main: page, cdp } = att;
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`断言失败：${msg}`);
  };
  // 旅程抛错时其返回值丢失——所有 step 记录同时按发生顺序存这里，失败结果也能逐条看已过了哪步
  const recorded = [];
  // 按页绑定的取证三件套：主窗（ctx.step / measure / capture）与小部件（ctx.on(ctx.widget)）同一口径——
  // 耗时按页自己的 CDP 会话计，截图落各自页
  const bind = (target, targetCdp) => {
    const step = async (label, action, until, opts = {}) => {
      const rec = await measure(target, targetCdp, state.runDir, label, action, until);
      if (opts.evidence) rec.evidence = await capture(target, state.runDir, opts.evidence);
      recorded.push({ label, ok: true, ...rec });
      return { label, ok: true, ...rec };
    };
    return {
      page: target,
      step,
      measure: (label, action, until) => measure(target, targetCdp, state.runDir, label, action, until),
      capture: (name) => capture(target, state.runDir, name),
    };
  };
  return {
    ...bind(page, cdp),
    browser: att.browser,
    // 小部件 webview Page（widget.html；attach 时不在目标列表则 null，两窗旅程首条断言报出）
    widget: att.widget,
    on: (target) => bind(target, target === page ? cdp : att.widgetCdp),
    recorded,
    state,
    runDir: state.runDir,
    assert,
    api,
    sleep,
    consoleErrors: att.errors,
  };
}

async function cmdDrive(name) {
  const recipe = recipes[name];
  if (!recipe) throw new Error(`未知旅程「${name}」；可用：${Object.keys(recipes).join(" / ")}`);
  const state = loadState();
  await runJourney(state, name, recipe);
}

async function cmdRun(file) {
  const state = loadState();
  const abs = path.resolve(file);
  const mod = await import(pathToFileURL(abs).href);
  if (typeof mod.default !== "function") throw new Error(`${file} 须导出 default async (ctx) => {}`);
  await runJourney(state, path.basename(abs).replace(/\.\w+$/, ""), mod.default, abs);
}

async function runJourney(state, name, recipe, source) {
  fs.mkdirSync(path.join(state.runDir, "results"), { recursive: true });
  const att = await attach(state);
  let ctx = null;
  let result = null;
  let error = null;
  try {
    // 每条旅程从干净启动态出发：重载重置视图/日期等组件态，且监听器先于启动脚本就位
    await reloadForBootCapture(att.main);
    await waitReady(att.main, { seeded: state.seeded, strict: false });
    ctx = makeCtx(state, att);
    result = await recipe(ctx);
  } catch (e) {
    error = e;
    await capture(att.main, state.runDir, `failure-${name}`).catch(() => {});
  }
  const verdict = consoleVerdict(att.errors);
  await att.detach();
  const out = {
    recipe: name,
    source: source ?? "scripts/verify/recipes.mjs",
    at: iso(),
    ok: !error && verdict.ok,
    error: error ? String(error.stack || error.message || error) : null,
    // 失败时旅程返回值丢失，回落 ctx 侧按序记录的 step（看得到失败前过了哪步）
    steps: result?.steps ?? ctx?.recorded ?? [],
    sideEffects: result?.sideEffects,
    console: {
      uncaught: verdict.uncaught,
      benign: verdict.benign.map((e) => e.text),
      real: verdict.real,
    },
  };
  writeJson(path.join(state.runDir, "results", `${name}.json`), out);
  for (const s of out.steps) {
    console.log(`  ${s.ok ? "✓" : "✗"} ${s.label} · ${s.ms ?? "-"} ms${s.longtasks?.length ? ` · 长任务 ${s.longtasks.join("/")}` : ""}${s.evidence ? ` · ${s.evidence}` : ""}`);
  }
  reportConsole(verdict, `[drive ${name}]`);
  if (error) console.error(`[drive ${name}] 失败：${out.error}\n     失败现场截图 results/../failure-${name}.png`);
  console.log(`[drive ${name}] ${out.ok ? "通过" : "未通过"} · ${path.join(state.runDir, "results", `${name}.json`)}`);
  if (!out.ok) process.exitCode = 1;
}

// —— shot / status ——

async function cmdShot(name) {
  const state = loadState();
  const att = await attach(state);
  try {
    const file = await capture(att.main, state.runDir, name || `shot-${Date.now()}`);
    console.log(path.join(state.runDir, file));
  } finally {
    await att.detach();
  }
}

async function cmdStatus() {
  const pointer = readPointer();
  if (!pointer) return console.log("没有进行中的验证运行");
  const state = loadState();
  const table = processTable();
  const alive = Object.fromEntries(
    Object.entries(state.pids)
      .filter(([k]) => k !== "tree")
      .map(([k, pid]) => [k, k === "cdp" ? pid : { pid, alive: pidAlive(pid), name: table.get(pid)?.name ?? null }]),
  );
  console.log(
    JSON.stringify(
      { runDir: state.runDir, createdAt: state.createdAt, seeded: state.seeded, model: state.model?.model_name ?? null, cdpPort: state.cdpPort, dataDir: state.dataDir, processes: alive, boot: state.boot?.profile ?? null },
      null,
      2,
    ),
  );
}

// —— down ——

function diffProtected(before, after) {
  const changes = [];
  for (const key of ["devDb", "hostConfig", "webViewData", "packagedData"]) {
    const b = before[key];
    const a = after[key];
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      const bv = typeof b[k] === "object" ? JSON.stringify(b[k]) : b[k];
      const av = typeof a[k] === "object" ? JSON.stringify(a[k]) : a[k];
      if (bv !== av) changes.push(`${key}.${k}: ${bv} → ${av}`);
    }
  }
  if (before.autostart !== after.autostart) changes.push(`autostart: ${before.autostart} → ${after.autostart}`);
  return changes;
}

async function rmRetry(dir) {
  for (let i = 0; i < 8; i++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* 句柄未释放，稍后重试 */
    }
    if (!fs.existsSync(dir)) return true;
    await sleep(500);
  }
  return !fs.existsSync(dir);
}

async function cmdDown() {
  const state = loadState();
  const runDir = state.runDir;
  const cleanup = { at: iso(), killed: {}, errors: [], portsReleased: false, removed: {}, registry: {}, tripwire: { changes: [], restored: [] }, ok: true };
  // 只杀本会话记录的 PID（/T 覆盖 cargo → clara.exe → msedgewebview2 整棵）；宿主先于后端
  for (const [label, pid] of [
    ["tauriDev", state.pids.tauriDev],
    ["host", state.pids.host],
    ["backend", state.pids.backend],
  ]) {
    try {
      cleanup.killed[label] = pid ? await killTreeByPid(pid, label) : false;
    } catch (e) {
      cleanup.errors.push(String(e.message || e));
      cleanup.ok = false;
    }
  }
  // 孤儿清扫：根进程树杀完后，启动时记录的子孙 PID 若仍存活（父先死脱树）逐个按 PID 终止。
  // 只认验证运行自己会拉起的进程名——进程表按父 PID 链建树，死祖先的 PID 被系统进程 / 用户浏览器
  // 复用会把无关进程算成子孙（2026-12-28 实证 csrss / winlogon / dwm / msedge 入树），/T 强杀会误杀
  // 用户进程；名单外的只记录不终止
  cleanup.swept = [];
  cleanup.skippedForeign = [];
  for (const { pid, name } of state.pids.tree ?? []) {
    if (!pidAlive(pid)) continue;
    if (!VERIFY_OWN_PROCESS_NAMES.has(String(name ?? "").toLowerCase())) {
      cleanup.skippedForeign.push(`${name ?? "?"}(${pid})`);
      continue;
    }
    cleanup.swept.push(`${name ?? "?"}(${pid})`);
    await killTreeByPid(pid, name ?? String(pid)).catch((e) => {
      cleanup.errors.push(String(e.message || e));
      cleanup.ok = false;
    });
  }
  cleanup.portsReleased = !(await portInUse(BACKEND_PORT)) && !(await portInUse(VITE_PORT)) && !(await portInUse(state.cdpPort));
  if (!cleanup.portsReleased) {
    cleanup.errors.push(`端口 ${BACKEND_PORT}/${VITE_PORT}/调试端口仍有监听——核对 state.json 的 PID，勿按进程名全杀`);
    cleanup.ok = false;
  }
  // 临时数据目录 + 验证专用身份目录（配置 / WebView2 数据）
  const appdata = process.env.APPDATA;
  const local = process.env.LOCALAPPDATA;
  cleanup.removed.dataDir = await rmRetry(state.dataDir);
  cleanup.removed.verifyConfig = await rmRetry(path.join(appdata, VERIFY_IDENTIFIER));
  cleanup.removed.verifyWebView = await rmRetry(path.join(local, VERIFY_IDENTIFIER));
  for (const [k, ok] of Object.entries(cleanup.removed)) if (!ok) cleanup.errors.push(`目录未能删除：${k}`);
  // 注册表：仅动验证专用键；真实 Clara 键若被触碰则按启动前快照恢复
  if (regQuery(RUN_KEY, VERIFY_PRODUCT_NAME)) {
    spawnSync("reg", ["delete", RUN_KEY, "/v", VERIFY_PRODUCT_NAME, "/f"], { stdio: "ignore" });
    cleanup.registry.verifyRunKeyDeleted = !regQuery(RUN_KEY, VERIFY_PRODUCT_NAME);
  }
  const after = snapshotProtected();
  cleanup.tripwire.changes = diffProtected(state.protectedBefore, after);
  const nowAuto = regQuery(RUN_KEY, REAL_PRODUCT_NAME);
  if (state.protectedBefore.autostart !== nowAuto) {
    if (state.protectedBefore.autostart) {
      spawnSync("reg", ["add", RUN_KEY, "/v", REAL_PRODUCT_NAME, "/t", "REG_SZ", "/d", state.protectedBefore.autostart, "/f"], { stdio: "ignore" });
    } else {
      spawnSync("reg", ["delete", RUN_KEY, "/v", REAL_PRODUCT_NAME, "/f"], { stdio: "ignore" });
    }
    cleanup.tripwire.restored.push(`Run\\${REAL_PRODUCT_NAME}`);
  }
  if (cleanup.tripwire.changes.length) cleanup.ok = false;
  writeJson(path.join(runDir, "cleanup.json"), cleanup);
  writeSummary(state, cleanup);
  fs.rmSync(POINTER, { force: true });
  console.log(`[down] 已终止 ${Object.entries(cleanup.killed).filter(([, v]) => v).map(([k]) => k).join("/") || "(无存活进程)"}${cleanup.swept.length ? ` · 孤儿清扫 ${cleanup.swept.join(", ")}` : ""} · 端口释放=${cleanup.portsReleased}`);
  console.log(`[down] 目录删除 ${JSON.stringify(cleanup.removed)} · 绊线触碰 ${cleanup.tripwire.changes.length} 项${cleanup.tripwire.restored.length ? ` · 已恢复 ${cleanup.tripwire.restored.join(",")}` : ""}`);
  console.log(`[down] 证据保留于 ${runDir}（summary.md 汇总）`);
  if (!cleanup.ok) {
    console.error(`[down] 清理未完全干净：${cleanup.errors.join("； ") || cleanup.tripwire.changes.join("； ")}`);
    process.exitCode = cleanup.tripwire.changes.length ? 2 : 1;
  }
}

function writeSummary(state, cleanup) {
  const runDir = state.runDir;
  const lines = [`# verify-clara 运行 ${state.runId}`, ""];
  lines.push(`- 开始：${state.createdAt} · 结束：${cleanup.at} · 形态：dev 真机壳（identifier=${VERIFY_IDENTIFIER}）· 种子：${state.seeded ? "确定性基线" : "空库（首启访谈）"}`);
  lines.push(`- 进程：后端 ${state.pids.backend} · tauri-dev ${state.pids.tauriDev} · 宿主 ${state.pids.host ?? "?"} · WebView2 ${state.versions?.browser ?? "?"}`);
  if (state.boot) {
    const p = state.boot.profile;
    lines.push(`- 就绪画像：${p.title} ${p.viewport.join("×")} · 导航 ${p.navItems.join("/")} · 徽标 ${p.inboxBadge ?? "-"} · 启动错误条 ${p.bootError ?? "无"} · 截图 ${state.boot.screenshot}`);
  }
  const doctorFile = path.join(runDir, "doctor.json");
  if (fs.existsSync(doctorFile)) {
    const d = JSON.parse(fs.readFileSync(doctorFile, "utf8"));
    lines.push(`- 自检：${d.ok ? "通过" : "未通过"} · 后端归属 ${d.backend.ownedByUs} · 控制通道归属 ${d.control.ownedByUs} · 白屏嫌疑 ${d.renderer?.whiteScreenSuspect} · 截图 ${d.renderer?.screenshot}`);
  }
  lines.push("", "## 旅程", "");
  const resultsDir = path.join(runDir, "results");
  if (fs.existsSync(resultsDir)) {
    for (const f of fs.readdirSync(resultsDir).filter((n) => n.endsWith(".json")).sort()) {
      const r = JSON.parse(fs.readFileSync(path.join(resultsDir, f), "utf8"));
      lines.push(`### ${r.recipe} — ${r.ok ? "通过" : "未通过"}${r.error ? `（${r.error}）` : ""}`, "", "| 步骤 | 响应 ms | 长任务 | Layout | 样式重算 | 主线程 ms | 证据 |", "|---|---|---|---|---|---|---|");
      for (const s of r.steps) {
        lines.push(`| ${s.label} | ${s.ms ?? "—"} | ${s.longtasks?.join(" ") || "—"} | ${s.layout ?? "—"} | ${s.recalcStyle ?? "—"} | ${s.mainThreadMs ?? "—"} | ${s.evidence ?? "—"} |`);
      }
      lines.push("");
    }
  } else lines.push("（未执行旅程）", "");
  const consoleFile = path.join(runDir, "console.log");
  if (fs.existsSync(consoleFile)) {
    const seen = new Set();
    const entries = fs
      .readFileSync(consoleFile, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .filter((e) => {
        const key = `${e.type}|${e.text}|${e.url ?? ""}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const verdict = consoleVerdict(entries);
    lines.push("## 控制台（去重）", "", `- 未捕获异常 ${verdict.uncaught.length} · 已知良性 console.error ${verdict.benign.length} · 其他 console.error ${verdict.real.length} · 判定 ${verdict.ok ? "通过" : "未通过"}`);
    for (const e of [...verdict.uncaught, ...verdict.real]) lines.push(`  - [${e.type}] ${e.text}`);
    lines.push("");
  }
  lines.push("## 清理", "", `- 终止 ${JSON.stringify(cleanup.killed)}${cleanup.swept?.length ? ` · 孤儿清扫 ${cleanup.swept.join(", ")}` : ""} · 端口释放 ${cleanup.portsReleased} · 目录删除 ${JSON.stringify(cleanup.removed)} · 绊线触碰 ${cleanup.tripwire.changes.length}${cleanup.tripwire.restored.length ? `（已恢复 ${cleanup.tripwire.restored.join(", ")}）` : ""} · ${cleanup.ok ? "干净" : "未完全干净"}`, "");
  const listDir = (dir, prefix) =>
    fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listDir(path.join(dir, e.name), `${prefix}${e.name}/`) : [`- ${prefix}${e.name}`])) : [];
  lines.push("## 证据文件", "", ...[...fs.readdirSync(runDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => `- ${e.name}`), ...listDir(path.join(runDir, "shots"), "shots/"), ...listDir(resultsDir, "results/")]);
  fs.writeFileSync(path.join(runDir, "summary.md"), lines.join("\n"));
}

// —— 入口 ——

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case "up":
      await cmdUp({ empty: rest.includes("--empty"), withModel: rest.includes("--with-model") });
      break;
    case "doctor":
      await cmdDoctor();
      break;
    case "drive":
      if (!rest[0]) throw new Error("用法：drive <recipe>");
      await cmdDrive(rest[0]);
      break;
    case "run":
      if (!rest[0]) throw new Error("用法：run <file.mjs>");
      await cmdRun(rest[0]);
      break;
    case "shot":
      await cmdShot(rest[0]);
      break;
    case "status":
      await cmdStatus();
      break;
    case "down":
      await cmdDown();
      break;
    default:
      console.log("用法：verify-clara.mjs <up [--empty] | doctor | drive <recipe> | run <file.mjs> | shot <name> | status | down>");
      process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`[verify-clara] ${e.stack || e.message || e}`);
  process.exit(1);
});
