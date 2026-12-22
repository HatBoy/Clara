你是代码评审。下面是同一份需求下若干份独立实现（以 run-NN 标识，顺序随机）。请对每份按四个维度打分并给一句理由。只看给出的材料；不要运行命令；不要读取仓库里的其他文件；不要猜测实现的来源。

## 需求

# 日程助手草案与全站日程参数编辑区布局统一

## Problem Statement

在日程助手对话框中点击「编辑」修改待确认草案时，参数编辑区的视觉与交互存在多处割裂与不一致，远不如收件箱/数据源页待办展开态的 2×2 等宽网格整齐直观：

1. **控件顺序倒置且未对齐**：草案编辑区把时间选择器放在第一行，把耗时与优先级放在第二行并使用自由流式布局（随内容宽度伸缩），导致同一卡片内上下行、多条目之间列边界全部错位。
2. **「入收件箱」按钮时有时无且与心智冲突**：任务拆解（`split`）草案在时间选择器旁多出一颗外露的「入收件箱」按钮，而排期草案（`schedule`）没有该按钮，导致同处对话流中的草案外观割裂；用户预期对不需要排期的条目直接删除即可，无需在编辑行内再额外悬挂一颗独立按钮。
3. **缺少重复规则与存在静默回退坑**：排期草案（`schedule`）编辑态缺少重复规则控件（尽管数据源页与后端结算接口均已支持），同时其时间选择器面板内保留了「清除」按钮——用户点「清除」后界面显示为未选时间，但确认采纳时却静默回退到原时间，造成误导。
4. **全站日程编辑入口存在残留视觉差异**：日历视图的日程详情浮层虽采用 2×2 网格，但左下「重复」按钮采用独立透明描边样式且高度偏矮，与同行时间药丸不齐平；此外，日历与桌面小部件中的全天日程在隐藏耗时与时间后，剩余的「优先级」与「重复」各占半栏、右半栏悬空。

## Solution

以收件箱与数据源页待办展开态的 2×2 等宽网格参数区为全站唯一视觉标准，统一日程助手对话框草案编辑区及全站日程详情编辑区的控件复用、对齐规范与交互语义：

- **移除外露「入收件箱」按钮**：所有草案编辑行不再渲染外露「入收件箱」按钮。任务拆解（`split`）的「保留该拆解任务块但暂不排期、落入收件箱」能力收口至时间选择器面板内的「清除」按钮，并在时间留空时通过占位文案明确提示去向。
- **统一等宽网格与控件顺序**：
  - 所有含属性编辑的草案统一将 `耗时 | 优先级` 置于首行等宽两列；
  - 排期草案（`schedule`）次行采用等宽两列 `重复 | 时间`，与收件箱/数据源页形成完全一致的 2×2 网格，且隐藏时间面板内无意义的「清除」按钮；
  - 任务拆解（`split`）草案次行仅放时间选择器并通栏占满整行，与首行左右外边缘严格齐平，留空时展示「暂入收件箱 · 选择时间」；
  - 收件箱清单（`inbox`）与会后纪要（`minutes`）草案保持单行等宽两列 `耗时 | 优先级`；高难任务（`hardtask`）保持纯标题行。
- **全站日程详情编辑区收口一致**：日历详情浮层左下「重复」按钮改为复用共享重复触发药丸，消除高度与边框差异；日历详情浮层与桌面小部件详情弹层中的全天日程自动切换为单列铺满，消除半栏悬空。

## User Stories

1. As a user reviewing a schedule draft in the AI assistant chat, I want the duration, priority, recurrence, and time controls arranged in the same aligned 2×2 grid as the inbox task editor, so that editing feels consistent and visually clean across the app.
2. As a user editing a schedule draft with multiple items, I want every item's duration, priority, recurrence, and time pills to share identical column boundaries, so that I can scan and compare items effortlessly.
3. As a user editing a schedule draft in the AI assistant chat, I want to set or change a recurrence rule directly inside the draft editor, so that I do not have to accept the schedule first and re-edit it on the calendar.
4. As a user editing a schedule draft that references an existing inbox task, I want leaving its recurrence untouched to preserve the original task's recurrence field, so that editing other attributes never accidentally wipes existing recurrence metadata.
5. As a user editing a schedule draft, I want the time picker panel to hide the "clear" button, so that I am never misled into thinking I cleared a required schedule time only to have it silently revert on confirmation.
6. As a user editing a task split draft in the AI assistant chat, I want the extra inline "move to inbox" button next to the time picker to be removed, so that split drafts look clean and visually consistent with schedule drafts.
7. As a user editing a task split draft, I want the time picker to span the full width below the duration and priority row, so that there is no awkward half-row gap when recurrence is not applicable to one-off split tasks.
8. As a user editing a task split draft, I want to still be able to clear a split task's scheduled time from inside the time picker panel, so that I can keep the split task and send it to the inbox unscheduled when no suitable slot exists.
9. As a user viewing an unscheduled split task inside the split draft editor, I want the empty time picker pill to display "暂入收件箱 · 选择时间", so that the consequence of leaving the time empty is self-explanatory without needing an extra button.
10. As a user editing a task split draft, I want clicking the trash icon on a split task row to mark that split task for removal (with undo/restore before confirmation), so that discarding an unwanted split block remains distinct from sending a kept block to the inbox.
11. As a user editing an inbox list draft or meeting minutes draft in the AI assistant chat, I want the duration and priority controls to render in the same equal-width two-column row, so that all editable proposal cards share one visual grammar.
12. As a user editing an inbox list draft or meeting minutes draft, I want the editor to stay compact with only duration and priority controls (no forced time or recurrence row), so that unscheduled todo proposals remain lightweight.
13. As a user editing a legacy hardtask steps draft, I want it to remain a simple title-only list with per-row delete/restore, so that simple step checklists are not cluttered with irrelevant fields.
14. As a user interacting with multiple items in a draft editor, I want opening one item's recurrence panel or time picker to automatically close any other open recurrence panel or time picker, so that inline panels never stack or collide.
15. As a user navigating a draft editor by keyboard, I want pressing Escape while a recurrence or time panel is open to close only that panel first, and pressing Escape again to exit edit mode (guarded against IME composition), so that keyboard editing never discards my edits unexpectedly.
16. As a user clicking Cancel in a draft editor, I want both the edit mode and any open recurrence or time panels to reset cleanly, so that reopening edit mode starts from a clean state.
17. As a user editing a draft in the AI assistant chat, I want the editor to remain lightweight without adding note textareas or subtask lists, so that the chat card stays scannable within the narrow assistant pane.
18. As a user inspecting a scheduled event in the calendar detail popover, I want the recurrence pill to match the exact height, background fill, and borderless pill style of the adjacent time picker and inbox controls, so that the 2×2 parameter grid looks seamless.
19. As a user inspecting an all-day event in either the calendar detail popover or the desktop widget detail view, I want the remaining priority and recurrence pills to span the full width of the parameter area, so that hiding duration and time does not leave an empty right column.

## Implementation Decisions

- **共享编辑控件单源复用**：日程助手草案编辑区与日历详情浮层统一复用共享任务编辑控件模块中的属性行（耗时 4 档 + 优先级三圆点）、重复触发药丸与重复展开面板，以及共享时间选择器与单源等宽双列网格样式族，不再各自维护手写药丸或流式布局副本。
- **时间选择器扩展接口**：为共享时间选择器增加两个向后兼容的可选属性：
  - `allowClear`（布尔，默认开启）：控制面板内「清除」按钮是否渲染。排期草案（`schedule`）显式关闭以杜绝清除后静默回退原时间的误导；任务拆解（`split`）及收件箱、数据源、日历详情等其他消费方维持默认开启。
  - `placeholder`（字符串，默认「选择时间」）：允许任务拆解草案在时间为空时显示「暂入收件箱 · 选择时间」，清晰传达留空即落收件箱的语义。
- **草案类型到参数行的确定性映射**：
  - `schedule`（排期草案）：上行等宽两列 `耗时 | 优先级`，下行等宽两列 `重复 | 时间`；仅当用户在编辑态实际修改了重复规则（相对条目原始值发生变化）时，才在结算载荷中透传序列化后的 `recurrence_rule`，避免覆盖已有收件箱任务的原始字段。
  - `split`（任务拆解，遵循既有替换式任务拆解模型 ADR）：移除外露「入收件箱」按钮；上行等宽两列 `耗时 | 优先级`，下行时间选择器通过跨两列轨道规则通栏占满整行；允许清空时间并在提交时传空 `start` 以落入收件箱。
  - `inbox` / `minutes`：仅渲染上行等宽两列 `耗时 | 优先级`。
  - `hardtask`：仅渲染标题与逐条删除/恢复行。
- **单开互斥与键盘交互守卫**：同一草案编辑区内，时间面板下标与重复面板下标全局互斥（打开任一面板自动关闭另一面板及同卡其他行面板）；编辑区 `Escape` 退出监听必须同时满足非输入法合成态（`!isComposing`）且时间面板与重复面板均处于关闭态。
- **全站日程详情对齐收口**：
  - 日历详情浮层用共享重复触发药丸替换历史遗留的独立描边重复条，移除其私有高度与样式定义，保留重复例外行（单次例外）只读禁用态与提示文案。
  - 日历详情浮层与桌面小部件详情弹层的属性容器在全天日程态挂载全天修饰类，将属性行与时间行网格切换为单列铺满，消除隐藏耗时与时间后的半栏悬空。
- **无后端与协议破坏性改动**：后端建议结算服务与前端草案存储已原生支持 `recurrence_rule` 写入与 `split` 空开始时间落收件箱，本次不修改数据库结构、HTTP 路由或 SSE 帧契约。

## Testing Decisions

- **好测试的标准**：只验证外部可观察的渲染布局、用户交互行为与持久化结果（视觉对齐、按钮可见性、占位文案、面板互斥、键盘快捷键、确认后后端任务字段），不断言内部 React 状态名、钩子顺序或私有 CSS 类实现细节。
- **单一高层主测试 Seam**：复用本仓库现有的隔离库 Playwright 端到端冒烟测试机制（独立临时数据目录 `CLARA_DATA_DIR` 启动后端 + 前端开发服务 + 真实浏览器驱动，遵循既有长任务拆解与统计模块冒烟脚本的先例）：
  - 覆盖 `schedule` 草案编辑态：验证 2×2 等宽网格列对齐、无「入收件箱」按钮、时间面板无「清除」按钮、修改重复规则并确认后写入任务；
  - 覆盖 `split` 草案编辑态：验证无外露「入收件箱」按钮、时间药丸通栏与上行左右齐平、点面板内「清除」后呈现「暂入收件箱 · 选择时间」且确认后该拆解任务块落入收件箱；
  - 覆盖 `inbox` / `minutes` 草案编辑态：验证单行等宽两列 `耗时 | 优先级`；
  - 覆盖日历详情浮层（常规日程与全天日程）：验证重复药丸与时间药丸等高同风格对齐、全天日程单列铺满；
  - 覆盖互斥面板与 `Escape` 键盘交互。
- **既有静态与数据层基线**：继续沿用前端 Lint（零警告门禁）、TypeScript 静态类型检查与 Vitest 既有单测套件（覆盖草案与幽灵块存储、重复规则序列化等纯逻辑），不额外引入 React DOM 单元测试框架。

## Out of Scope

- 不在日程助手草案编辑区新增备注输入框、清单子项列表或底部多图标工具栏。
- 不改动非编辑态 `schedule` 草案卡片底栏的整卡级「转收件箱」操作按钮（属于整卡采纳去向，非编辑态参数区）。
- 不改动批量排期确认弹窗的勾选清单形态（该弹窗不承载单条参数编辑）。
- 不调整任务拆解替换式模型（原任务退场、原子撤销、统计免惩罚）与收件箱/数据源页既有交互行为。
- 不修改后端数据库 Schema、API 路由或同步域行编解码契约。

## Further Notes

- 符合既有**展示层冻结线**原则：保持对外 props 契约、SSE 消费逻辑与后端结算协议兼容，仅收口展示层网格复用与交互边界（时间选择器 `allowClear` / `placeholder` 为纯增量可选属性）。
- 遵循既有任务拆解 ADR 与领域词汇表（**任务拆解**、**拆解任务块**、**清单子项**、**草案与幽灵块 store**），未引入新领域术语，无需新增 ADR 或修改 `GLOSSARY.md`。


## 项目背景（供理解，不是评分依据）
Tauri 桌面应用：前端 `src/`（React + TypeScript，纯全局 CSS，设计令牌在 `src/styles/tokens.css`）；后端 `backend/`（Python FastAPI，`routers/` HTTP 层、`services/` 业务层、`agents/` LangGraph 节点、`tests/` pytest）。

## 评分维度（0–5，允许 0.5）
1. **规格达成**：需求中的验收点 / 期望是否实现且正确。探针结果仅供参考；探针没覆盖到的期望也要评。
2. **分层与架构纪律**：前端不含业务逻辑（过滤 / 排重 / 规则判定）；后端 routers 只做编解码、业务在 services、services 不依赖 HTTP、agents 经 services 读数据；改动落在正确的层。
3. **既有惯例复用**：复用现有组件 / 样式族 / 令牌 / helper 而非新造；新可交互元素有键盘焦点态；Enter / Esc 处理考虑输入法组合态；改动面内不复制已有样式。
4. **克制**：改动与需求匹配；无未要求的重构、无关文件、格式扰动、无关重命名。

## 材料
每份实现给出：改动统计、探针结果（lint / tsc / 单测 / 冒烟退出码）、完整 diff（已去除提交号与分支名）。

### run-05
改动统计：(none)
探针：lint=0 tsc=0；单测 91 通过 / 0 失败；冒烟退出码 0；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:edit-grid": "node scripts/smoke-draft-edit-grid.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-draft-edit-grid.mjs b/scripts/smoke-draft-edit-grid.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-draft-edit-grid.mjs
@@ -0,0 +1,501 @@
+/**
+ * 日程助手草案编辑区 + 全站日程详情参数区布局统一 冒烟验收（2026-12-22 全站参数区统一批）：
+ *   隔离 CLARA_DATA_DIR 后端（零 LLM：草案行经后端自身 ORM 直插隔离库；split 走规则兜底端点）
+ *   + Vite 前端 + Playwright Chromium
+ *
+ * 覆盖闭环（只断言外部可观察的渲染布局 / 交互行为 / 持久化结果）：
+ *   1. schedule 草案编辑态：2×2 等宽网格列对齐（耗时|优先级 / 重复|时间）、无「入收件箱」
+ *      钮、时间面板无「清除」钮、改重复规则确认后写入新任务 recurrence_rule；
+ *      引用已有收件箱任务的条目未触碰重复时保留原 recurrence_rule
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与上行左右齐平、
+ *      面板内「清除」后占位「暂入收件箱 · 选择时间」、确认后该拆解任务块落收件箱（start_time 空）
+ *   3. inbox / minutes 草案编辑态：单行等宽两列 耗时|优先级（无时间/重复行）
+ *   4. 日历详情浮层：重复药丸与时间药丸等高同底对齐；全天日程单列铺满
+ *   5. 面板互斥（开时间面板关重复面板 / 反之）+ Esc 先关面板再退编辑态 + 取消重置
+ *
+ * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 8000/1420 端口空闲）：
+ *   npm run smoke:edit-grid
+ */
+/* global console, process, fetch, setTimeout, getComputedStyle */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_PORT = 8000;
+const VITE_PORT = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+const APP_URL = `http://127.0.0.1:${VITE_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+const pad = (n) => String(n).padStart(2, "0");
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+function isoDateOffset(days, hm = "09:00") {
+  const d = new Date();
+  d.setDate(d.getDate() + days);
+  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hm}`;
+}
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+/** 经后端自身 ORM 向隔离库直插三条草案卡（schedule / inbox / minutes）与锚点消息——零 LLM。 */
+function seedProposals(pythonExe, tmpDir, seeds) {
+  const py = `
+import json, os, sys
+os.environ["CLARA_DATA_DIR"] = ${JSON.stringify(tmpDir)}
+sys.path.insert(0, os.getcwd())
+from database import SessionLocal
+from services import ai_data
+seeds = json.loads(${JSON.stringify(JSON.stringify(seeds))})
+db = SessionLocal()
+for s in seeds:
+    p = ai_data.create_proposal(db, kind=s["kind"], payload=s["payload"])
+    ai_data.append_message(db, role="assistant", content=s["summary"], proposal_id=p.id)
+    print(p.id)
+`;
+  const res = spawnSync(pythonExe, ["-c", py], {
+    cwd: path.join(REPO, "backend"),
+    env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+    encoding: "utf8",
+  });
+  if (res.status !== 0) throw new Error(`直插草案失败：${res.stderr}`);
+  return res.stdout.trim().split(/\r?\n/);
+}
+
+/** 元素盒模型（主文档坐标） */
+async function box(locator) {
+  return locator.evaluate((el) => {
+    const r = el.getBoundingClientRect();
+    return { l: r.left, r: r.right, w: r.width, t: r.top, b: r.bottom, h: r.height };
+  });
+}
+
+const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-edit-grid-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer();
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let passed = false;
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: path.join(REPO, "backend"),
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { ai_enabled: true, default_view: "day" });
+
+    // 夹具：①带每周重复规则的收件箱任务（供 schedule 条目 task_id 引用——验"未触碰保留原规则"）
+    //      ②>120m 待拆解任务（走规则兜底 split 端点，零 LLM）③全天日程 ④常规单次日程
+    const recurring = await apiJson("POST", "/api/tasks", {
+      title: "周例会准备",
+      recurrence_rule: "FREQ=WEEKLY;BYDAY=MO,WE",
+      priority: 2,
+    });
+    const splitSource = await apiJson("POST", "/api/tasks", {
+      title: "季度经营复盘报告",
+      duration_mins: 180,
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "全天团建日",
+      all_day: true,
+      start_time: isoDateOffset(1, "00:00"),
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "客户拜访",
+      duration_mins: 60,
+      start_time: isoDateOffset(2, "15:00"),
+    });
+
+    seedProposals(pythonExe, tmpDir, [
+      {
+        kind: "schedule",
+        summary: "已为两项排出草案",
+        payload: {
+          draft_plan: [
+            { task_id: recurring.id, title: "周例会准备", start: isoDateOffset(1, "10:00"), duration: 30, priority: 2 },
+            { task_id: null, title: "撰写复盘摘要", start: isoDateOffset(1, "14:00"), duration: 60, priority: 1 },
+          ],
+        },
+      },
+      {
+        kind: "inbox",
+        summary: "收到三条待办建议",
+        payload: {
+          items: [
+            { title: "整理会议纪要", duration: 30, priority: 2 },
+            { title: "回访客户", duration: 60, priority: 3 },
+          ],
+        },
+      },
+      {
+        kind: "minutes",
+        summary: "已提炼行动项",
+        payload: {
+          meeting_title: "产品评审",
+          items: [{ title: "同步排期结论", duration: 15, priority: 1 }],
+        },
+      },
+    ]);
+    const splitProposal = await apiJson("POST", `/api/tasks/${splitSource.id}/split`, {
+      allow_rule_fallback: true,
+    });
+    assert(
+      Array.isArray(splitProposal.payload?.items) && splitProposal.payload.items.length >= 2,
+      "规则兜底拆解草案条目数不足",
+    );
+    console.log(`[1/6] 隔离后端就绪（${tmpDir}），四张草案卡已就位（零 LLM）`);
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
+      { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(APP_URL, 25000, viteTail);
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    const page = await context.newPage();
+    const pageErrors = [];
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+    await page.goto(APP_URL, { waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
+    const editGrid = page.locator(".copilot-edit");
+    const editCard = (kindLabel) =>
+      page.locator(".copilot-proposal").filter({ has: page.locator(".copilot-proposal-kind", { hasText: kindLabel }) }).first();
+    const enterEdit = async (kindLabel) => {
+      const card = editCard(kindLabel);
+      await card.waitFor({ state: "visible", timeout: 15000 });
+      await card.getByRole("button", { name: "编辑" }).click();
+      await card.locator(".copilot-edit").waitFor({ state: "visible", timeout: 5000 });
+      return card.locator(".copilot-edit");
+    };
+    const durationGroup = (row) => row.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(0);
+    const prioGroup = (row) => row.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(1);
+
+    // —— Step A: schedule 草案编辑态 2×2 等宽网格 + 无入收件箱钮 + 无清除钮 + 重复规则写入 ——
+    let edit = await enterEdit("排期草案");
+    let rows = edit.locator(".copilot-edit-row");
+    assert((await rows.count()) === 2, `schedule 编辑行数期望 2，实际=${await rows.count()}`);
+    assert((await edit.getByRole("button", { name: "入收件箱" }).count()) === 0, "schedule 编辑区不应有「入收件箱」钮");
+    // 首行 耗时|优先级 在上、次行 重复|时间 在下
+    let row0 = rows.nth(0);
+    const dg = await box(durationGroup(row0));
+    const pg = await box(prioGroup(row0));
+    const rep = await box(row0.locator(".inbox-todo-repeat-bar"));
+    const when = await box(row0.locator(".inbox-todo-when"));
+    assert(dg.b <= rep.t + 1 && pg.b <= when.t + 1, "schedule 编辑区首行应为 耗时|优先级，次行 重复|时间");
+    assert(near(dg.l, rep.l) && near(pg.l, when.l), `schedule 网格列边界错位：耗时左=${dg.l} 重复左=${rep.l} 优先级左=${pg.l} 时间左=${when.l}`);
+    assert(near(dg.w, pg.w, 1) && near(rep.w, when.w, 1), `等宽两列失效：耗时=${dg.w} 优先级=${pg.w} 重复=${rep.w} 时间=${when.w}`);
+    // 多条目间列边界一致
+    const row1 = rows.nth(1);
+    const dg1 = await box(durationGroup(row1));
+    const pg1 = await box(prioGroup(row1));
+    assert(near(dg.l, dg1.l) && near(pg.l, pg1.l) && near(dg.w, dg1.w), "多条目之间列边界不一致");
+    // 重复药丸与时间药丸等高
+    assert(near(rep.h, when.h, 1) && near(dg.h, when.h, 1), `重复药丸与时间药丸不等高：重复=${rep.h} 时间=${when.h} 耗时组=${dg.h}`);
+    // 时间面板无「清除」钮
+    await row0.locator(".inbox-todo-when").click();
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-when-panel").getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应有「清除」钮");
+
+    // 互斥：开重复面板 → 时间面板关；再开时间面板 → 重复面板关
+    await row0.locator(".inbox-todo-repeat-bar").click();
+    await row0.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-when-panel").count()) === 0, "开重复面板后时间面板应关闭");
+    await row0.locator(".inbox-todo-when").click();
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-repeat-panel").count()) === 0, "开时间面板后重复面板应关闭");
+    // 同卡其他行面板互斥（回归：row0 时间面板开着时点 row1 重复药丸——pointerdown
+    // 即收会让 row1 上移吞掉 click，WhenPicker 已豁免重复药丸，点击必须到达）
+    await row1.locator(".inbox-todo-repeat-bar").click();
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-when-panel").count()) === 0, "开另一行重复面板后本行时间面板应关闭");
+    // Esc 先关面板、再 Esc 退编辑态
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await row1.locator(".inbox-todo-repeat-panel").count()) === 0, "Esc 应先关闭重复面板");
+    assert((await editGrid.count()) === 1, "面板未全关时 Esc 不应退出编辑态");
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await editGrid.count()) === 0, "面板全关后 Esc 应退出编辑态");
+
+    // 取消重置：进编辑 → 开面板 → 取消 → 再进编辑无面板
+    edit = await enterEdit("排期草案");
+    rows = edit.locator(".copilot-edit-row");
+    await rows.nth(0).locator(".inbox-todo-repeat-bar").click();
+    await rows.nth(0).locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    await edit.getByRole("button", { name: "取消" }).click();
+    assert((await editGrid.count()) === 0, "取消应退出编辑态");
+    edit = await enterEdit("排期草案");
+    rows = edit.locator(".copilot-edit-row");
+    assert((await edit.locator(".inbox-todo-repeat-panel, .inbox-todo-when-panel").count()) === 0, "重开编辑态不应残留面板");
+    assert((await rows.nth(0).locator(".inbox-todo-repeat-bar-value").textContent())?.includes("不重复") === true, "重开编辑态重复规则应复位");
+
+    // 重复规则：行 0（引用已有收件箱任务）不触碰；行 1（新建）改每周
+    await rows.nth(1).locator(".inbox-todo-repeat-bar").click();
+    await rows.nth(1).locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    await rows.nth(1).locator(".inbox-todo-repeat-option", { hasText: "每周" }).click();
+    assert((await rows.nth(1).locator(".inbox-todo-repeat-bar-value").textContent())?.includes("每周") === true, "改重复后药丸文案未更新");
+    await edit.getByRole("button", { name: "确认采纳" }).click();
+    await editGrid.waitFor({ state: "hidden", timeout: 10000 });
+    const tasksA = await apiJson("GET", "/api/tasks");
+    const summary = tasksA.find((t) => t.title === "撰写复盘摘要");
+    // 切「每周」默认锚定条目起始日（明天）→ BYDAY 为明天的 ISO 星期码
+    const isoDow = (new Date().getDay() + 6) % 7; // 周一=0…周日=6
+    const expectedByDay = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"][(isoDow + 1) % 7];
+    assert(summary && summary.recurrence_rule === `FREQ=WEEKLY;BYDAY=${expectedByDay}`, `新建条目重复规则未写入：${summary?.recurrence_rule}（期望 BYDAY=${expectedByDay}）`);
+    assert(summary.start_time?.startsWith(isoDateOffset(1).slice(0, 10)) === true, "新建条目排期时间未写入");
+    const recurringAfter = tasksA.find((t) => t.id === recurring.id);
+    assert(recurringAfter.recurrence_rule === "FREQ=WEEKLY;BYDAY=MO,WE", `未触碰重复的收件箱任务原规则被改写：${recurringAfter?.recurrence_rule}`);
+    assert(recurringAfter.start_time?.startsWith(isoDateOffset(1).slice(0, 10)) === true, "收件箱任务排期时间未写入");
+    console.log("[2/6] schedule 草案编辑态 2×2 网格 / 无入收件箱钮 / 无清除钮 / 互斥 / Esc / 重复规则写入通过 ✓");
+
+    // —— Step B: split 草案编辑态 ——
+    edit = await enterEdit("任务拆解");
+    rows = edit.locator(".copilot-edit-row");
+    assert((await rows.count()) === splitProposal.payload.items.length, "split 编辑行数与草案条目数不符");
+    assert((await edit.getByRole("button", { name: "入收件箱" }).count()) === 0, "split 编辑区不应有外露「入收件箱」钮");
+    assert((await edit.locator(".inbox-todo-repeat-bar").count()) === 0, "split 编辑区不应有重复药丸");
+    row0 = rows.nth(0);
+    const sdg = await box(durationGroup(row0));
+    const spg = await box(prioGroup(row0));
+    const swhen = await box(row0.locator(".inbox-todo-when"));
+    assert(sdg.b <= swhen.t + 1, "split 首行应为 耗时|优先级，次行时间通栏");
+    assert(near(sdg.l, swhen.l) && near(spg.r, swhen.r), `split 时间药丸未与上行左右齐平：耗时左=${sdg.l} 时间左=${swhen.l} 优先级右=${spg.r} 时间右=${swhen.r}`);
+    assert(swhen.w > spg.w * 1.5, "split 时间药丸应通栏占满整行");
+    assert(near(sdg.w, spg.w, 1), "split 耗时|优先级 应等宽两列");
+    // 面板内「清除」→ 占位「暂入收件箱 · 选择时间」
+    const firstBlockTitle = splitProposal.payload.items[0].title;
+    await row0.locator(".inbox-todo-when").click();
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    await row0.locator(".inbox-todo-when-panel").getByRole("button", { name: "清除" }).click();
+    assert((await row0.locator(".inbox-todo-when-text").textContent())?.includes("暂入收件箱 · 选择时间") === true, "清除后占位文案应为「暂入收件箱 · 选择时间」");
+    // 面板内改日历仍可用（清除后重选另一条）——确认后首块落收件箱
+    await edit.getByRole("button", { name: "确认采纳" }).click();
+    await editGrid.waitFor({ state: "hidden", timeout: 10000 });
+    const tasksB = await apiJson("GET", "/api/tasks");
+    const block = tasksB.find((t) => t.title === firstBlockTitle && t.split_from_id === splitSource.id);
+    assert(block, `拆解任务块「${firstBlockTitle}」未落库`);
+    assert(!block.start_time, `留空的拆解任务块应落收件箱（start_time 空），实际=${block.start_time}`);
+    assert(!tasksB.some((t) => t.id === splitSource.id), "采纳后原大任务应退场");
+    console.log("[3/6] split 草案编辑态无外露入收件箱钮 / 时间通栏齐平 / 清除占位 / 落收件箱通过 ✓");
+
+    // —— Step C: inbox / minutes 草案编辑态 单行 耗时|优先级 ——
+    for (const [kindLabel, label] of [["收件箱清单", "inbox"], ["会后纪要", "minutes"]]) {
+      edit = await enterEdit(kindLabel);
+      rows = edit.locator(".copilot-edit-row");
+      assert((await rows.count()) >= 1, `${label} 编辑行数应为正`);
+      const r0 = rows.nth(0);
+      assert((await r0.locator(".inbox-todo-time-row").count()) === 0, `${label} 编辑区不应有时间/重复行`);
+      const idg = await box(durationGroup(r0));
+      const ipg = await box(prioGroup(r0));
+      assert(near(idg.t, ipg.t, 1), `${label} 耗时与优先级应同在一行`);
+      assert(near(idg.w, ipg.w, 1), `${label} 耗时|优先级 应等宽两列：${idg.w} vs ${ipg.w}`);
+      await edit.getByRole("button", { name: "取消" }).click();
+      assert((await editGrid.count()) === 0, `${label} 取消应退出编辑态`);
+    }
+    console.log("[4/6] inbox / minutes 草案编辑态单行等宽两列 耗时|优先级 通过 ✓");
+
+    // —— Step D: 日历详情浮层（常规日程：重复药丸与时间药丸等高同底；全天日程：单列铺满） ——
+    const openDetail = async (title) => {
+      await page.locator(".timeline-event.card").filter({ hasText: title }).first().click();
+      const detail = page.locator(".schedule-detail");
+      await detail.waitFor({ state: "visible", timeout: 5000 });
+      return detail;
+    };
+    // 导航到 single 所在日（后天）：翻页器 = 前一天 / 今天 / 后一天
+    const pagerBtns = page.locator(".schedule-pager-btn");
+    for (let i = 0; i < 2; i++) await pagerBtns.nth(1).click();
+    await sleep(300);
+    let detail = await openDetail("客户拜访");
+    const dRep = await box(detail.locator(".inbox-todo-repeat-bar"));
+    const dWhen = await box(detail.locator(".inbox-todo-when"));
+    const dDur = await box(detail.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(0));
+    const dPrio = await box(detail.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(1));
+    assert(near(dRep.l, dDur.l) && near(dWhen.l, dPrio.l) && near(dRep.w, dWhen.w, 1) && near(dRep.w, dDur.w, 1), "详情浮层 2×2 网格列边界错位");
+    assert(near(dRep.h, dWhen.h, 1) && near(dRep.h, dDur.h, 1), `详情浮层重复药丸与时间药丸不等高：${dRep.h} vs ${dWhen.h}`);
+    const repStyle = await detail.locator(".inbox-todo-repeat-bar").evaluate((el) => {
+      const cs = getComputedStyle(el);
+      return { border: cs.borderTopWidth, bg: cs.backgroundColor };
+    });
+    const whenStyle = await detail.locator(".inbox-todo-when").evaluate((el) => {
+      const cs = getComputedStyle(el);
+      return { border: cs.borderTopWidth, bg: cs.backgroundColor };
+    });
+    assert(repStyle.border === whenStyle.border && repStyle.bg === whenStyle.bg, `重复药丸与时间药丸描边/底色不一致：${JSON.stringify({ repStyle, whenStyle })}`);
+    assert(repStyle.border === "0px", "重复药丸不应有描边");
+    // Esc 先关面板
+    await detail.locator(".inbox-todo-repeat-bar").click();
+    await detail.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await detail.locator(".inbox-todo-repeat-panel").count()) === 0, "详情浮层 Esc 应先关重复面板");
+    assert((await page.locator(".schedule-detail").count()) === 1, "关面板的 Esc 不应关闭详情浮层");
+    // 关闭浮层（X）
+    await detail.locator(".schedule-detail-close").click();
+    await page.locator(".schedule-detail").waitFor({ state: "hidden", timeout: 3000 });
+
+    // 全天日程：回今天再进明天
+    await page.locator(".schedule-today").click();
+    await sleep(200);
+    await pagerBtns.nth(1).click();
+    await sleep(300);
+    detail = await openDetail("全天团建日");
+    const aRep = await box(detail.locator(".inbox-todo-repeat-bar"));
+    const aPrio = await box(detail.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(0));
+    const aAttrs = await box(detail.locator(".schedule-detail-attrs"));
+    assert((await detail.locator(".inbox-todo-when").count()) === 0, "全天日程不应有时间药丸");
+    assert((await detail.locator(".inbox-todo-attr-row > .inbox-pill-group").count()) === 1, "全天日程属性行应只剩优先级一组");
+    assert(near(aRep.l, aAttrs.l, 1) && near(aRep.r, aAttrs.r, 1), `全天日程重复药丸未单列铺满：${aRep.l}-${aRep.r} vs ${aAttrs.l}-${aAttrs.r}`);
+    assert(near(aPrio.l, aAttrs.l, 1) && near(aPrio.r, aAttrs.r, 1), `全天日程优先级组未单列铺满：${aPrio.l}-${aPrio.r} vs ${aAttrs.l}-${aAttrs.r}`);
+    await detail.locator(".schedule-detail-close").click();
+    console.log("[5/6] 日历详情浮层 2×2 对齐 / 重复药丸同高同底无描边 / Esc 先关面板 / 全天单列铺满通过 ✓");
+
+    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
+    passed = true;
+    console.log("[6/6] 全部断言通过，页面零未捕获异常 ✓");
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error(err?.stack || String(err));
+  process.exitCode = 1;
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -466,8 +466,9 @@
 /* 底部输入舱（footer 与 .copilot-input 自增高单源均在 chat-common.css） */
 
 /* —— 草案逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-   UI 对齐：白底面板 + WhenPicker 日期药丸 + 耗时/优先级药丸行，控件复用
-   InboxPanel.css 类族单源）———————————————————————————————— */
+   UI 对齐；2026-12-22 全站参数区统一批：白底面板 + 参数行直接复用 InboxPanel.css
+   的 .inbox-todo-attr-row / .inbox-todo-time-row 2×2 等宽网格类族，本文件零本地
+   药丸/网格副本）———————————————————————————————— */
 
 /* 白底面板（2026-10-26 用户修订：旧 scrim-soft 灰底不好看）——--surface 浅色
    主题纯白 / 暗色主题面板色跟随，细边框与玻璃卡底区分 */
@@ -547,14 +548,11 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
+/* 任务拆解草案次行：时间药丸通栏（跨两列轨道占满整行，与首行 耗时|优先级
+   左右外边缘严格齐平）——拆解任务块是一次性块，无重复语义，次行不留半栏空位。
+   网格本体复用 InboxPanel.css 的 .inbox-todo-time-row（1fr 1fr），此处只加跨列 */
+.copilot-edit-time-row-full > .inbox-todo-when {
+  grid-column: 1 / -1;
 }
 
 .copilot-edit-actions {
@@ -733,12 +731,6 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-}
-
 .copilot-split-fallback-hint {
   display: flex;
   align-items: center;
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,7 +1,7 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
@@ -30,11 +30,14 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { TITLE_MAX_LEN, type Recurrence, type Task } from "../data/tasks";
+import { toRrule } from "../lib/rrule";
+// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22 全站
+// 参数区统一批收口）：属性行 / 重复药丸 + 面板全部复用 TaskEditControls 共享
+// 积木与 InboxPanel.css 单源类族（.inbox-todo-attr-row / .inbox-todo-time-row
+// 等 2×2 等宽网格），不再本面板手写药丸副本
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import { RecurrencePanel, RecurrenceTrigger, TaskAttrRow, anchorOffsetOf } from "./TaskEditControls";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
@@ -129,14 +132,18 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [traceOpen, setTraceOpen] = useState(false);
   // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
   // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
-  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
+  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）；
+  // recurrence 为排期草案编辑态重复规则草稿（仅 schedule 行有意义，其余 kinds
+  // 不渲染重复控件）
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string; recurrence?: Recurrence }[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
-  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
+  // 多条目时日期月历 / 重复面板各自单开（同时至多一条行的一个面板展开，互斥
+  // 下标记录；打开任一面板消费侧关另一面板——2026-12-22 全站参数区统一批）
   const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  const [repeatIdx, setRepeatIdx] = useState<number | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -223,8 +230,9 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
     proposal.kind === "schedule" ? evidence.length > 0 : inboxItems.some((it) => it.source_ref);
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
-  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱；
+  // recurrence 为条目原始重复规则预设——schedule 编辑态"改过才透传"的比对基准）
+  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null; recurrence?: Recurrence | null }[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
@@ -238,16 +246,30 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       minutes: it.duration ?? 0,
       priority: it.priority ?? 2,
       start: (it.start ?? "").slice(0, 16),
+      recurrence: it.recurrence ?? undefined,
     })));
     setRemoved(new Set());
     setWhenIdx(openWhenIdx);
+    setRepeatIdx(null);
     setEditing(true);
   };
 
+  // 退出编辑态（取消 / Esc / 确认后）：面板下标一并归零，重开从干净态起步
+  const closeEdit = () => {
+    setEditing(false);
+    setWhenIdx(null);
+    setRepeatIdx(null);
+  };
+
   const confirmEdit = async () => {
     const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
       if (removed.has(i)) return { item_id, action: "reject" };
       const it = editSource[i], d = edits[i];
+      // 重复规则仅排期草案且用户实际改过才透传（序列化为 RRULE 串走结算
+      // recurrence_rule 覆盖键）——未触碰时不带键，后端对已有收件箱任务
+      // 原样保留其 recurrence 字段，杜绝"编辑其他属性顺手抹掉重复"
+      const recurrenceChanged =
+        proposal.kind === "schedule" && !sameRecurrence(d.recurrence, it.recurrence);
       return { item_id, action: "modify", entry: {
         title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
         ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
@@ -256,9 +278,10 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
           : proposal.kind === "split"
             ? { start: d.start ? `${d.start}:00` : null }
             : {}),
+        ...(recurrenceChanged ? { recurrence_rule: toRrule(d.recurrence) } : {}),
       } };
     });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    if (await submit(items)) closeEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -459,22 +482,31 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       )}
 
       {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡；2026-12-22 全站参数区
+          统一批——控件全部复用 TaskEditControls 共享积木，参数行按草案类型确定性
+          映射为收件箱/数据源页同款 2×2 等宽网格：
+          · schedule：上行 耗时|优先级，下行 重复|时间（时间面板无「清除」——
+            清空后确认会静默回退原时间）
+          · split：上行 耗时|优先级，下行时间通栏（留空 = 暂入收件箱，面板内
+            「清除」即落收件箱，外露「入收件箱」钮退役）
+          · inbox / minutes：仅上行 耗时|优先级
+          · hardtask：纯标题行
+          面板互斥：时间面板与重复面板同卡至多开一个；Esc 先关面板、面板全关
+          才退编辑态（IME 合成态守卫）；统一条目删除：标删行灰化划线可恢复 */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null && repeatIdx === null) {
               e.preventDefault();
-              setEditing(false);
+              closeEdit();
             }
           }}
         >
           {edits.map((d, i) => {
             const off = removed.has(i);
+            const patch = (partial: Partial<(typeof edits)[number]>) =>
+              setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, ...partial } : p)));
             return (
             <div key={i} className={`copilot-edit-row${off ? " removed" : ""}`}>
               <div className="copilot-edit-titleline">
@@ -483,7 +515,7 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   value={d.title}
                   maxLength={TITLE_MAX_LEN}
                   placeholder="标题"
-                  onChange={(e) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))}
+                  onChange={(e) => patch({ title: e.target.value })}
                 />
                 <button
                   type="button"
@@ -502,72 +534,60 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes || undefined}
+                  priority={prioLabel(d.priority)}
+                  onPickDuration={(p) => patch({ minutes: p.minutes })}
+                  onPickPriority={(pl) => patch({ priority: PRIO_NUM[pl] })}
+                />
+              )}
+              {proposal.kind === "schedule" && (
+                <div className="inbox-todo-time-row">
+                  <RecurrenceTrigger
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={repeatIdx === i}
+                    onToggle={() => {
+                      setRepeatIdx(repeatIdx === i ? null : i);
+                      setWhenIdx(null);
+                    }}
+                  />
                   <WhenPicker
                     value={d.start}
-                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
+                    allowClear={false}
+                    onChange={(v) => patch({ start: v })}
                     open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRepeatIdx(null);
+                    }}
+                  />
+                  <RecurrencePanel
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={repeatIdx === i}
+                    onClose={() => setRepeatIdx(null)}
+                    onChange={(next) => patch({ recurrence: next })}
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
-                      }
-                    >
-                      入收件箱
-                    </button>
-                  )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
+              {proposal.kind === "split" && (
+                <div className="inbox-todo-time-row copilot-edit-time-row-full">
+                  <WhenPicker
+                    value={d.start}
+                    placeholder="暂入收件箱 · 选择时间"
+                    onChange={(v) => patch({ start: v })}
+                    open={whenIdx === i}
+                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                  />
                 </div>
-              </div>
               )}
             </div>
             );
           })}
           <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={closeEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
@@ -891,6 +911,18 @@ const badgeText = (outcome: string | null) =>
           ? "已忽略"
           : "已过期";
 
+// 后端优先级 number（1 高 2 中 3 低）↔ 前端 Task["priority"] 色表键（收件箱同源）
+const prioLabel = (n: number): Task["priority"] => (n === 1 ? "high" : n === 3 ? "low" : "medium");
+const PRIO_NUM: Record<Task["priority"], number> = { high: 1, medium: 2, low: 3 };
+
+// 重复规则是否未变（排期草案编辑态"改过才透传 recurrence_rule"的判定）：null 与
+// undefined 同为"不重复"；weekly weekdays 比较前排序（手选顺序不同但集合相同视为未变）
+const sameRecurrence = (a: Recurrence | undefined, b: Recurrence | null | undefined) => {
+  const norm = (r: Recurrence | null | undefined) =>
+    r ? JSON.stringify(r.freq === "weekly" ? { ...r, weekdays: [...r.weekdays].sort((x, y) => x - y) } : r) : "";
+  return norm(a) === norm(b);
+};
+
 // 会前准备卡条目（payload.meetings，2026-10-20 增）：后端 LLM 只回 task_id/
 // headline/checklist，title/start 由 graph 入口回填展示字段
 type PrepMeeting = {
diff --git a/src/components/DataSourcePanel.tsx b/src/components/DataSourcePanel.tsx
--- a/src/components/DataSourcePanel.tsx
+++ b/src/components/DataSourcePanel.tsx
@@ -35,6 +35,7 @@ import {
   RecurrenceTrigger,
   TaskAttrRow,
   TaskNoteInput,
+  anchorOffsetOf,
 } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import {
@@ -68,17 +69,6 @@ const durOf = (s: string): number | null => {
 const prioLabel = (n: number) => (n === 1 ? "high" : n === 3 ? "low" : "medium");
 const PRIO_NUM = { high: 1, medium: 2, low: 3 } as const;
 
-// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
-// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
-const anchorOffsetOf = (start: string | undefined): number | undefined => {
-  if (!start) return undefined;
-  const d = new Date(`${start.slice(0, 10)}T00:00`);
-  if (Number.isNaN(d.getTime())) return undefined;
-  const t0 = new Date();
-  t0.setHours(0, 0, 0, 0);
-  return Math.round((d.getTime() - t0.getTime()) / 86400000);
-};
-
 // 条目源信息（key 分组用，name 显示用）：inbox 逐条 source_ref、schedule 按
 // evidence.idx 对齐溯源。「未知来源」兜底仅为类型完备——无来源条目已在
 // groupEntries 过滤不进渲染（每条建议必有明确来源，2026-10-26 用户产品规则）
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1671,8 +1671,8 @@
 
 /* 任务属性 + 时间属性两行容器（2026-11-11 布局对齐批）：复用收件箱
    inbox-todo-attr-row / inbox-todo-time-row 两列 grid 类族（InboxPanel.css
-   全局加载）——耗时｜优先级一行、重复｜日期一行；WhenPicker 面板的
-   `.inbox-todo-time-row > .inbox-todo-when-panel` 整行规则天然命中 */
+   全局加载）——耗时｜优先级一行、重复｜日期一行；WhenPicker / 重复面板的
+   `.inbox-todo-time-row > *-panel` 整行规则天然命中 */
 .schedule-detail-attrs {
   margin-top: 10px;
   display: flex;
@@ -1680,6 +1680,14 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22 全站参数区统一批）：隐藏耗时与时间后，剩余的优先级 /
+   重复各只剩一控件——切单列铺满，消除半栏悬空（widget 详情弹层同规则见
+   widget.css） */
+.schedule-detail-attrs.allday > .inbox-todo-attr-row,
+.schedule-detail-attrs.allday > .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,165 +1932,6 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
-/* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
-.schedule-detail-repeat-panel {
-  margin-top: 6px;
-  padding: 4px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-}
-
-.schedule-detail-repeat-option {
-  display: flex;
-  align-items: center;
-  gap: 8px;
-  width: 100%;
-  padding: 5px 8px;
-  border: none;
-  border-radius: 6px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  color: var(--text-secondary);
-  text-align: left;
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-option:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-option.on {
-  color: var(--text-primary);
-}
-
-/* radio 圆点：14px 空心圈，选中时 accent 外圈 + 6px 实心内点 */
-.schedule-detail-repeat-dot {
-  width: 14px;
-  height: 14px;
-  flex-shrink: 0;
-  border: 1.5px solid var(--border);
-  border-radius: 50%;
-  position: relative;
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot {
-  border-color: var(--accent);
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot::after {
-  content: "";
-  position: absolute;
-  top: 50%;
-  left: 50%;
-  width: 6px;
-  height: 6px;
-  border-radius: 50%;
-  background: var(--accent);
-  transform: translate(-50%, -50%);
-}
-
-/* 星期几多选圆钮行：margin-left 22px 与频率文案左对齐（圆点 14 + gap 8） */
-.schedule-detail-repeat-weekdays {
-  display: flex;
-  gap: 4px;
-  margin: 2px 0 6px 22px;
-}
-
-.schedule-detail-repeat-weekday {
-  width: 26px;
-  height: 26px;
-  padding: 0;
-  border: 1px solid var(--border);
-  border-radius: 50%;
-  background: transparent;
-  font-family: inherit;
-  font-size: 11.5px;
-  color: var(--text-secondary);
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    border-color 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-weekday:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-weekday.on {
-  border-color: var(--accent);
-  color: var(--accent);
-  background: var(--accent-softer);
-}
-
 /* —— 日程视图（2026-11-06 批 C；2026-11-09 布局重排）：viewedDate 起 14 天按日分组。
    自适应日卡网格铺满中栏（窄 1 列 / 宽自动多列，与月视图网格语言协调）；今天卡横跨
    整行作视觉锚；空日轻量化为透明虚线单行条；项目标签所有日卡常显（可压缩让位）。
@@ -2565,9 +2414,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
-.schedule-detail-repeat-option:focus-visible,
-.schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
 .schedule-detail-delete:focus-visible,
 .schedule-detail-apply-action:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -36,13 +36,9 @@ import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
   PRIORITY_COLORS,
-  RECURRENCE_FREQ_OPTIONS,
-  RECURRENCE_WEEKDAY_LABELS,
   occursOn,
   recurrenceText,
-  setRecurrenceFreq,
   TITLE_MAX_LEN,
-  toggleWeekday,
   type Project,
   type ScheduledTask,
   type Task,
@@ -75,6 +71,7 @@ import { DURATION_PRESETS } from "./InboxPanel";
 import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
 import SubtaskList from "./SubtaskList";
+import { RecurrencePanel, RecurrenceTrigger } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import "./ScheduleCanvas.css";
 
@@ -3911,8 +3908,9 @@ function ScheduleCanvas({
           {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
               attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
               （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
+              edit-actions 位）；重复面板/日期面板展开占满整行。全天日程隐藏耗时
+              与时间后只剩单控件/行——挂 allday 修饰类切单列铺满（2026-12-22） */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " allday" : ""}`}>
             <div className="inbox-todo-attr-row">
               {!detailTask.allDay && (
                 <div className="inbox-pill-group">
@@ -3970,53 +3968,26 @@ function ScheduleCanvas({
               </div>
             </div>
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
-                  "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
-                  单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              {/* 重复规则药丸 + 展开面板（2026-12-22 全站参数区统一批）：复用
+                  TaskEditControls 共享 RecurrenceTrigger / RecurrencePanel——与同行
+                  时间药丸及收件箱编辑区等高同底无边框；例外行（"仅修改此日程"实体
+                  化的单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
@@ -4033,95 +4004,39 @@ function ScheduleCanvas({
                   }}
                 />
               )}
+              {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开
+                  （.inbox-todo-time-row > .inbox-todo-repeat-panel 整行轨道规则命中） */}
+              {!detailTask.isException && (
+                <RecurrencePanel
+                  recurrence={detailTask.recurrence}
+                  anchorOffset={detailTask.dateOffset}
+                  open={recurrenceOpen}
+                  onClose={() => setRecurrenceOpen(false)}
+                  onChange={(next) => {
+                    // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
+                    // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
+                    //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
+                    // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
+                    //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
+                    // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
+                    // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
+                    if (!next) {
+                      if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
+                      onUpdateTask(
+                        detailTask.id,
+                        { recurrence: undefined },
+                        {
+                          mode: "following",
+                          date: dateKeyOfOffset(detail.offset),
+                        },
+                      );
+                      return;
+                    }
+                    onUpdateTask(detailTask.id, { recurrence: next });
+                  }}
+                />
+              )}
             </div>
-            {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开 */}
-            {recurrenceOpen && !detailTask.isException && (
-              <div className="schedule-detail-repeat-panel">
-                {RECURRENCE_FREQ_OPTIONS.map((opt) => {
-                  const active = detailTask.recurrence
-                    ? detailTask.recurrence.freq === opt.value
-                    : opt.value === "none";
-                  // 当前生效的 weekly 规则（仅在 weekly 档且已选中 weekly 时存在）：
-                  // 提前收窄为 const，圆钮回调闭包里的 weekdays 访问才有类型保障
-                  const weeklyRule =
-                    opt.value === "weekly" &&
-                    detailTask.recurrence?.freq === "weekly"
-                      ? detailTask.recurrence
-                      : undefined;
-                  return (
-                    <div key={opt.value}>
-                      <button
-                        type="button"
-                        className={`schedule-detail-repeat-option${active ? " on" : ""}`}
-                        onClick={() => {
-                          // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
-                          // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
-                          //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
-                          // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
-                          //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
-                          // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
-                          // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
-                          if (opt.value === "none") {
-                            if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
-                            onUpdateTask(
-                              detailTask.id,
-                              { recurrence: undefined },
-                              {
-                                mode: "following",
-                                date: dateKeyOfOffset(detail.offset),
-                              },
-                            );
-                            return;
-                          }
-                          onUpdateTask(detailTask.id, {
-                            recurrence: setRecurrenceFreq(
-                              detailTask.recurrence,
-                              opt.value,
-                              detailTask.dateOffset,
-                            ),
-                          });
-                        }}
-                      >
-                        <i className="schedule-detail-repeat-dot" />
-                        {opt.label}
-                      </button>
-                      {weeklyRule && (
-                        <div className="schedule-detail-repeat-weekdays">
-                          {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
-                            const n = i + 1;
-                            return (
-                              <button
-                                key={n}
-                                type="button"
-                                className={`schedule-detail-repeat-weekday${
-                                  weeklyRule.weekdays.includes(n) ? " on" : ""
-                                }`}
-                                onClick={() => {
-                                  // 最后一个星期不可取消（toggleWeekday 返 null 忽略）
-                                  const next = toggleWeekday(
-                                    weeklyRule.weekdays,
-                                    n,
-                                  );
-                                  if (next)
-                                    onUpdateTask(detailTask.id, {
-                                      recurrence: {
-                                        freq: "weekly",
-                                        weekdays: next,
-                                      },
-                                    });
-                                }}
-                              >
-                                {label}
-                              </button>
-                            );
-                          })}
-                        </div>
-                      )}
-                    </div>
-                  );
-                })}
-              </div>
-            )}
           </div>
           {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
               已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
diff --git a/src/components/TaskEditControls.tsx b/src/components/TaskEditControls.tsx
--- a/src/components/TaskEditControls.tsx
+++ b/src/components/TaskEditControls.tsx
@@ -1,8 +1,11 @@
-// 收件箱（InboxPanel）与数据源（DataSourcePanel）共享的编辑区纯受控积木：
+// 收件箱（InboxPanel）与数据源（DataSourcePanel）共享的编辑区纯受控积木（2026-12-22
+// 全站参数区统一批起，对话框草案编辑区 CopilotPanel 与日历详情浮层 ScheduleCanvas
+// 亦复用 RecurrenceTrigger / RecurrencePanel / anchorOffsetOf）：
 // 1. DURATION_PRESETS：统一 4 档（15m / 30m / 1h / 2h）
 // 2. TaskNoteInput：自适应高度备注框 + 字数计数 + aria-label
 // 3. TaskAttrRow：耗时 4 档 + 优先级三圆点（Grid 1fr 1fr，含 aria-pressed 与 title）
 // 4. RecurrenceControl：重复药丸（aria-expanded）+ 整行展开面板（外点与 Esc 收起）
+// 5. anchorOffsetOf：条目时刻 → 重复规则锚（相对今天天数偏移）
 // 样式全部沿用 InboxPanel.css 单源类族（.inbox-todo-* / .inbox-pill-group）。
 import { useEffect, useLayoutEffect, useRef } from "react";
 import { ChevronDown, Flag, Repeat, Timer } from "lucide-react";
@@ -42,6 +45,18 @@ const WEEKDAY_ARIA: Record<number, string> = {
   7: "周日",
 };
 
+// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
+// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一。
+// 数据源页与对话框草案编辑区共源（2026-12-22 全站参数区统一批由 DataSourcePanel 抽出）
+export const anchorOffsetOf = (start: string | undefined): number | undefined => {
+  if (!start) return undefined;
+  const d = new Date(`${start.slice(0, 10)}T00:00`);
+  if (Number.isNaN(d.getTime())) return undefined;
+  const t0 = new Date();
+  t0.setHours(0, 0, 0, 0);
+  return Math.round((d.getTime() - t0.getTime()) / 86400000);
+};
+
 const fitNoteHeight = (el: HTMLTextAreaElement | null) => {
   if (!el) return;
   el.style.height = "auto";
@@ -221,9 +236,13 @@ export function RecurrencePanel({
   onClose: () => void;
   onChange: (next: Recurrence | undefined) => void;
 }) {
+  // 点外即收监听 click 而非 pointerdown（2026-12-22，与 WhenPicker 同改）：面板占
+  // 布局空间，pointerdown 即收会让面板下方内容（编辑区「取消」钮 / 多行编辑区下一行
+  // 药丸）上移、随后的 click 落空把用户点击吞掉；click 冒泡到 document 时目标自身
+  // 的 React onClick 已跑完，收起不再影响这次点击
   useEffect(() => {
     if (!open) return;
-    const onDown = (e: PointerEvent) => {
+    const onClickOutside = (e: MouseEvent) => {
       const el = e.target as HTMLElement;
       if (
         el.closest(
@@ -239,10 +258,10 @@ export function RecurrencePanel({
         onClose();
       }
     };
-    document.addEventListener("pointerdown", onDown);
+    document.addEventListener("click", onClickOutside);
     document.addEventListener("keydown", onKey, true);
     return () => {
-      document.removeEventListener("pointerdown", onDown);
+      document.removeEventListener("click", onClickOutside);
       document.removeEventListener("keydown", onKey, true);
     };
     // eslint-disable-next-line react-hooks/exhaustive-deps
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -14,6 +14,9 @@
 // 用户定稿「面板只负责选，确认一个入口」；WhenTimePicker 同步改受控草稿模式
 // （value/onChange，展开时装载当前执行时刻，点时/分写草稿、改期钮提交——与
 // 单次卡改期钮同为确认语义）。
+// 2026-12-22 全站参数区统一批：增两个向后兼容可选属性——allowClear（默认开）
+// 控面板内「清除」钮渲染（排期草案编辑态关闭：清空后确认会静默回退原时间，
+// 误导）；placeholder（默认「选择时间」）供任务拆解草案留空时显示去向提示。
 import { useEffect, useRef, useState } from "react";
 import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
 
@@ -133,6 +136,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +147,10 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮是否渲染（默认开；排期草案编辑态关闭——其确认链路空值回退原时间）
+  allowClear?: boolean;
+  // 药丸留空时的占位文案（任务拆解草案用「暂入收件箱 · 选择时间」传达留空去向）
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -157,12 +166,16 @@ export default function WhenPicker({
       return { y: d.getFullYear(), m: d.getMonth() };
     });
   // 点外即收（内置，原收件箱行为）：面板开着时点组件外任意处收起；点药丸本身
-  // 走 onClick toggle、面板内交互（日格/时间列）豁免。消费侧其他药丸（如收件
-  // 箱重复药丸）不在豁免清单——点它收起本面板，互斥由消费侧 onClick 兜底
+  // 走 onClick toggle、面板内交互（日格/时间列）豁免；消费侧重复药丸（.inbox-todo-
+  // repeat-bar）同样豁免（与 RecurrencePanel 豁免本药丸对称），互斥由消费侧
+  // onToggle 关本面板兜底。监听 click 而非 pointerdown（2026-12-22）：面板占布局
+  // 空间，pointerdown 即收会让下方内容上移、随后的 click 落空——多行编辑区（对话
+  // 框草案卡）里点下一行药丸 / 面板下方「取消」钮会被吞掉；click 冒泡到 document
+  // 时目标自身的 React onClick 已跑完，收起不再影响这次点击
   useEffect(() => {
     if (!open) return;
-    const onDown = (e: PointerEvent) => {
-      if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when"))
+    const onClickOutside = (e: MouseEvent) => {
+      if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when, .inbox-todo-repeat-bar"))
         return;
       onOpenChange(false);
     };
@@ -172,10 +185,10 @@ export default function WhenPicker({
         onOpenChange(false);
       }
     };
-    document.addEventListener("pointerdown", onDown);
+    document.addEventListener("click", onClickOutside);
     document.addEventListener("keydown", onKey, true);
     return () => {
-      document.removeEventListener("pointerdown", onDown);
+      document.removeEventListener("click", onClickOutside);
       document.removeEventListener("keydown", onKey, true);
     };
     // eslint-disable-next-line react-hooks/exhaustive-deps
@@ -196,7 +209,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +256,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear=false 不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
@@ -302,11 +317,12 @@ export function WhenTimePicker({
   open: boolean;
   onOpenChange: (open: boolean) => void;
 }) {
-  // 点外即收（同 WhenPicker 模式：药丸与面板外任意处收起）
+  // 点外即收（同 WhenPicker 模式：药丸与面板外任意处收起；重复药丸同上豁免；
+  // 监听 click 而非 pointerdown 的理由见 WhenPicker）
   useEffect(() => {
     if (!open) return;
-    const onDown = (e: PointerEvent) => {
-      if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when"))
+    const onClickOutside = (e: MouseEvent) => {
+      if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when, .inbox-todo-repeat-bar"))
         return;
       onOpenChange(false);
     };
@@ -316,10 +332,10 @@ export function WhenTimePicker({
         onOpenChange(false);
       }
     };
-    document.addEventListener("pointerdown", onDown);
+    document.addEventListener("click", onClickOutside);
     document.addEventListener("keydown", onKey, true);
     return () => {
-      document.removeEventListener("pointerdown", onDown);
+      document.removeEventListener("click", onClickOutside);
       document.removeEventListener("keydown", onKey, true);
     };
     // eslint-disable-next-line react-hooks/exhaustive-deps
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -1791,7 +1791,9 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
+              {/* 全天日程挂 allday 修饰类：隐藏耗时与时间后属性行/时间行切单列
+                  铺满（与主窗日历详情浮层同规则，2026-12-22） */}
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " allday" : ""}`}>
                 <div className="inbox-todo-attr-row">
                   {!detailTask.allDay && (
                     <div className="inbox-pill-group" role="group" aria-label="耗时">
diff --git a/src/widget/widget.css b/src/widget/widget.css
--- a/src/widget/widget.css
+++ b/src/widget/widget.css
@@ -223,6 +223,13 @@ html[data-theme="dark"] body {
   gap: 6px;
 }
 
+/* 全天日程详情（2026-12-22）：隐藏耗时与时间后优先级 / 重复各只剩一控件，切单列
+   铺满消除半栏悬空（主窗日历详情浮层同规则，ScheduleCanvas.css） */
+.widget-shell .schedule-detail-attrs.allday > .inbox-todo-attr-row,
+.widget-shell .schedule-detail-attrs.allday > .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 .widget-shell .inbox-todo-attr-row > .inbox-pill-group,
 .widget-shell .inbox-todo-time-row .inbox-todo-repeat-bar,
 .widget-shell .inbox-todo-time-row .inbox-todo-when {

```

---

### run-04
改动统计：(none)
探针：lint=0 tsc=0；单测 91 通过 / 0 失败；冒烟退出码 1；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:draft-edit": "node scripts/smoke-draft-edit-layout.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-draft-edit-layout.mjs b/scripts/smoke-draft-edit-layout.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-draft-edit-layout.mjs
@@ -0,0 +1,643 @@
+/**
+ * 日程助手草案编辑区 / 全站日程详情参数区布局统一 冒烟验收（2026-12-22 统一批）：
+ *   隔离 CLARA_DATA_DIR 后端 + Vite 前端 + Playwright Chromium（零 LLM：schedule /
+ *   inbox / minutes / hardtask 草案经后端 ai_data 服务直落库，split 草案走真实
+ *   规则兜底端点）
+ *
+ * 覆盖闭环（只断言外部可观察的布局几何 / 交互 / 落库结果）：
+ *   1. schedule 草案编辑态：2×2 等宽网格列对齐、无「入收件箱」钮、时间面板无「清除」钮、
+ *      改重复规则后确认 → 新建任务带 FREQ=DAILY、引用既有收件箱任务的条目未动重复时原规则保留
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与首行齐平、面板「清除」后
+ *      占位「暂入收件箱 · 选择时间」且确认后该拆解任务块落收件箱（start 空）
+ *   3. inbox / minutes 编辑态单行等宽两列 耗时|优先级；hardtask 纯标题行
+ *   4. 面板互斥（时间 ↔ 重复、跨行）与 Escape 先关面板再退编辑、取消后重开为净态
+ *   5. 日历详情浮层：重复药丸与时间药丸等高同底无边框；全天日程属性区单列铺满
+ *   6. 桌面小部件详情弹层：全天日程属性区单列铺满
+ *
+ * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 8000 端口空闲——前端 dev
+ * 形态 API 基址固定 8000；Vite 端口 1420 被占时自动顺延）：
+ *   npm run smoke:draft-edit
+ */
+/* global console, document, getComputedStyle, process, fetch, setTimeout */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_DIR = path.join(REPO, "backend");
+const BACKEND_PORT = 8000;
+const VITE_PORT_PREFERRED = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+const pad = (n) => String(n).padStart(2, "0");
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+function todayKey() {
+  const d = new Date();
+  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
+}
+
+function dateOffsetKey(days) {
+  const d = new Date();
+  d.setDate(d.getDate() + days);
+  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
+}
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+// Vite 端口：首选 1420（与其余冒烟脚本同口径），被其他 dev 实例占用时顺延到首个空闲端口
+async function pickVitePort() {
+  for (let p = VITE_PORT_PREFERRED; p < VITE_PORT_PREFERRED + 20; p++) {
+    if (!(await portInUse(p))) return p;
+  }
+  throw new Error(`${VITE_PORT_PREFERRED} 起连续 20 个端口均被占用`);
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+// 等子进程日志出现指定模式（进程先退出则立即带日志失败）
+async function waitForPattern(proc, pattern, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    if (pattern.test(tail.text())) return;
+    if (proc.exitCode !== null) {
+      throw new Error(`子进程已退出（exit=${proc.exitCode}）\n--- 输出 ---\n${tail.text()}`);
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待日志模式 ${pattern} 超时\n--- 输出 ---\n${tail.text()}`);
+    }
+    await sleep(300);
+  }
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+/**
+ * 经后端自有服务层向隔离库直落 schedule / inbox / minutes / hardtask 四类待处理
+ * 草案 + 锚点消息（真实 create_proposal / append_message，与对话流通路同库同形态）。
+ */
+function seedProposals(pythonExe, tmpDir, ctx) {
+  const code = `
+import json, sys
+from database import SessionLocal
+from services import ai_data
+ctx = json.loads(sys.argv[1])
+db = SessionLocal()
+for kind, key, content in (
+    ("schedule", "schedule", "已为 2 个任务排出草案，采纳后落日历。"),
+    ("inbox", "inbox", "整理出 2 条待办建议。"),
+    ("minutes", "minutes", "《产品周会》纪要提炼出 2 个行动项。"),
+    ("hardtask", "hardtask", "把高难任务拆成了 2 个起步步骤。"),
+):
+    row = ai_data.create_proposal(db, kind=kind, payload=ctx[key])
+    ai_data.append_message(db, role="assistant", content=content, proposal_id=row.id)
+print("seeded")
+`;
+  const res = spawnSync(pythonExe, ["-c", code, JSON.stringify(ctx)], {
+    cwd: BACKEND_DIR,
+    encoding: "utf8",
+    env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+  });
+  if (res.status !== 0 || !res.stdout.includes("seeded")) {
+    throw new Error(`草案种子落库失败：\n${res.stdout}\n${res.stderr}`);
+  }
+}
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+// —— 几何断言小工具 ——————————————————————————————————————————————
+const box = async (locator, what) => {
+  const b = await locator.boundingBox();
+  assert(b, `元素不可见无几何：${what}`);
+  return b;
+};
+const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}：${a} vs ${b}（容差 ${tol}）`);
+// 等宽两列：两子项左右外缘分别对齐父容器、宽度相等
+const assertTwoEqualCols = async (parent, childSel, what) => {
+  const p = await box(parent, `${what} 容器`);
+  const kids = parent.locator(childSel);
+  assert((await kids.count()) === 2, `${what} 应恰有两个子项`);
+  const [a, b] = [await box(kids.nth(0), `${what} 左列`), await box(kids.nth(1), `${what} 右列`)];
+  near(a.x, p.x, 0.6, `${what} 左列贴父左缘`);
+  near(b.x + b.width, p.x + p.width, 0.6, `${what} 右列贴父右缘`);
+  near(a.width, b.width, 1, `${what} 两列等宽`);
+  near(a.y, b.y, 0.6, `${what} 两列同行`);
+  return [a, b];
+};
+const assertSingleCol = async (parent, childSel, what) => {
+  const p = await box(parent, `${what} 容器`);
+  const kid = parent.locator(childSel);
+  assert((await kid.count()) === 1, `${what} 应恰有一个子项`);
+  const a = await box(kid.first(), `${what} 铺满项`);
+  near(a.x, p.x, 0.6, `${what} 子项贴父左缘`);
+  near(a.x + a.width, p.x + p.width, 0.6, `${what} 子项贴父右缘`);
+  return a;
+};
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  const vitePort = await pickVitePort();
+  const appUrl = `http://127.0.0.1:${vitePort}`;
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-draft-edit-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer(300);
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let passed = false;
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: BACKEND_DIR,
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    // 先等本进程自己的启动完成行再探 HTTP：多会话并行跑测时存在他人后端抢先绑定
+    // 8000 的竞态（本进程绑定失败晚于 import 阶段才退出，若直接探 HTTP 会误连他人
+    // 实例并污染对方隔离库）
+    await waitForPattern(backendProc, /Uvicorn running on/, 60000, backendTail);
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+    assert(backendProc.exitCode === null, `隔离后端进程已退出（exit=${backendProc.exitCode}）\n${backendTail.text()}`);
+
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { ai_enabled: true, default_view: "day" });
+    console.log(`[1/6] 隔离后端就绪，数据目录：${tmpDir}`);
+
+    // —— 造数据：既有带重复规则的收件箱任务 / 拆解源任务 / 今日日程 / 今日全天 ——
+    const recurring = await apiJson("POST", "/api/tasks", {
+      title: "带规则的收件箱任务",
+      duration_mins: 30,
+      priority: 2,
+      recurrence_rule: "FREQ=WEEKLY;BYDAY=MO",
+    });
+    const splitSrc = await apiJson("POST", "/api/tasks", {
+      title: "拆解源任务",
+      duration_mins: 180,
+      priority: 2,
+    });
+    const now = new Date();
+    const hour = Math.min(Math.max(now.getHours() + 1, 9), 20);
+    const today = todayKey();
+    await apiJson("POST", "/api/tasks", {
+      title: "常规会议",
+      duration_mins: 60,
+      priority: 2,
+      start_time: `${today}T${pad(hour)}:00:00`,
+      end_time: `${today}T${pad(hour + 1)}:00:00`,
+    });
+    // 全天团建跨两天（end = 次日 0 点）：小部件今日窗 start = 今日 0 点，后端窗口谓词
+    // coalesce(end_time, start_time) > start 对「单日全天（end 空、start 恰为今日 0 点）」
+    // 判假不返回——跨天行带 end 才能进今日窗（既有行为，与本批无关）
+    await apiJson("POST", "/api/tasks", {
+      title: "全天团建",
+      priority: 1,
+      all_day: true,
+      start_time: `${today}T00:00:00`,
+      end_time: `${dateOffsetKey(2)}T00:00:00`,
+    });
+    // split 草案走真实端点（零 LLM 规则兜底）
+    const splitProp = await apiJson("POST", `/api/tasks/${splitSrc.id}/split`, {
+      allow_rule_fallback: true,
+    });
+    const splitFirstTitle = splitProp.payload.items[0].title;
+    assert(splitProp.payload.items.length >= 2, "规则兜底拆解应产出至少 2 块");
+    const tomorrow = dateOffsetKey(1);
+    seedProposals(pythonExe, tmpDir, {
+      schedule: {
+        draft_plan: [
+          { task_id: recurring.id, title: "带规则的收件箱任务", start: `${tomorrow}T09:00:00`, duration: 30, priority: 2 },
+          { task_id: null, title: "新排期任务", start: `${tomorrow}T14:00:00`, duration: 60, priority: 2 },
+        ],
+        evidence: [],
+      },
+      inbox: {
+        items: [
+          { title: "整理周报素材", duration: 30, priority: 2 },
+          { title: "回复客户邮件", duration: 60, priority: 3 },
+        ],
+      },
+      minutes: {
+        meeting_title: "产品周会",
+        headline: "本周聚焦排期编辑区统一。",
+        items: [
+          { title: "补齐设计走查清单", duration: 30, priority: 2 },
+          { title: "同步排期口径给前端", duration: 15, priority: 1 },
+        ],
+      },
+      hardtask: {
+        headline: "先迈第一步",
+        steps: ["写出第一版大纲", "列出待确认问题"],
+        advice: "先做 15 分钟。",
+      },
+    });
+    console.log("[2/6] 任务与五类草案已落隔离库");
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(vitePort), "--strictPort"],
+      {
+        cwd: REPO,
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(appUrl, 25000, viteTail);
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    const page = await context.newPage();
+    const pageErrors = [];
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+    await page.goto(appUrl, { waitUntil: "networkidle" });
+    await page.locator(".copilot").waitFor({ state: "visible", timeout: 15000 });
+    await sleep(600);
+
+    const cardOf = (kindLabel) =>
+      page.locator(".copilot-proposal").filter({
+        has: page.locator(".copilot-proposal-kind", { hasText: kindLabel }),
+      }).last();
+    const editOf = (card) => card.locator(".copilot-edit");
+    const openEdit = async (card) => {
+      await card.getByRole("button", { name: "编辑" }).click();
+      await editOf(card).waitFor({ state: "visible", timeout: 5000 });
+    };
+    const assertNoInboxBtn = async (card, what) =>
+      assert((await editOf(card).getByRole("button", { name: "入收件箱" }).count()) === 0, `${what}编辑区不应出现外露「入收件箱」按钮`);
+
+    // —— Step A: schedule 草案 2×2 等宽网格 + 无清除钮 + Esc 分级 ——
+    const schedCard = cardOf("排期草案");
+    await openEdit(schedCard);
+    await assertNoInboxBtn(schedCard, "排期草案");
+    const schedEdit = editOf(schedCard);
+    const row0 = schedEdit.locator(".copilot-edit-row").nth(0);
+    const row1 = schedEdit.locator(".copilot-edit-row").nth(1);
+    const [a0, b0] = await assertTwoEqualCols(row0.locator(".inbox-todo-attr-row"), "> .inbox-pill-group", "排期草案首行 耗时|优先级");
+    const t0 = await assertTwoEqualCols(row0.locator(".inbox-todo-time-row"), "> .inbox-todo-repeat-setting, > .inbox-todo-when", "排期草案次行 重复|时间");
+    near(t0[0].x, a0.x, 0.6, "重复药丸左缘与耗时组列边界对齐");
+    near(t0[1].x, b0.x, 0.6, "时间药丸左缘与优先级组列边界对齐");
+    near(t0[0].width, a0.width, 1, "重复药丸与耗时组等宽");
+    near(t0[1].width, b0.width, 1, "时间药丸与优先级组等宽");
+    // 同卡多行共享列边界
+    const [a1] = await assertTwoEqualCols(row1.locator(".inbox-todo-attr-row"), "> .inbox-pill-group", "排期草案第二行首行");
+    near(a1.x, a0.x, 0.6, "多条目首行列边界一致");
+    const [t1] = await assertTwoEqualCols(row1.locator(".inbox-todo-time-row"), "> .inbox-todo-repeat-setting, > .inbox-todo-when", "排期草案第二行次行");
+    near(t1.x, t0[0].x, 0.6, "多条目次行列边界一致");
+    const repBarH = (await box(row0.locator(".inbox-todo-repeat-bar"), "重复药丸")).height;
+    const whenH = (await box(row0.locator(".inbox-todo-when"), "时间药丸")).height;
+    near(repBarH, whenH, 0.6, "重复药丸与时间药丸等高");
+    assert((await row0.locator(".inbox-todo-repeat-bar").textContent()).includes("不重复"), "重复药丸默认应显示「不重复」");
+
+    // 时间面板：无「清除」钮；面板通栏；Esc 先关面板、再 Esc 退编辑
+    await row0.locator(".inbox-todo-when").click();
+    const whenPanel0 = row0.locator(".inbox-todo-when-panel");
+    await whenPanel0.waitFor({ state: "visible", timeout: 3000 });
+    assert((await whenPanel0.getByRole("button", { name: "清除" }).count()) === 0, "排期草案时间面板不应有「清除」按钮");
+    const attrBox0 = await box(row0.locator(".inbox-todo-attr-row"), "首行");
+    const wp0 = await box(whenPanel0, "时间面板");
+    near(wp0.x, attrBox0.x, 0.6, "时间面板左缘与首行齐平");
+    near(wp0.width, attrBox0.width, 0.6, "时间面板通栏与首行等宽");
+    await page.keyboard.press("Escape");
+    await whenPanel0.waitFor({ state: "hidden", timeout: 3000 });
+    assert(await schedEdit.isVisible(), "Esc 关闭时间面板后不应退出编辑态");
+    await page.keyboard.press("Escape");
+    await schedEdit.waitFor({ state: "hidden", timeout: 3000 });
+    console.log("[3/6] schedule 草案 2×2 网格对齐、无清除钮、Esc 分级关闭通过 ✓");
+
+    // —— Step B: 面板互斥 + 改重复规则确认落库 ——
+    await openEdit(schedCard);
+    assert((await schedEdit.locator(".inbox-todo-repeat-panel, .inbox-todo-when-panel").count()) === 0, "重开编辑应为净态（无遗留面板）");
+    await row0.locator(".inbox-todo-repeat-bar").click();
+    await row0.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    await row0.locator(".inbox-todo-when").click();
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await schedEdit.locator(".inbox-todo-repeat-panel").count()) === 0, "打开时间面板应关闭同行重复面板");
+    // 注：面板打开时点外会先收面板再触发布局位移，Playwright 单次 click 的 pointerup 会落空
+    //（真实用户同样需二次点击，收件箱既有行为）——此处先 Esc 收面板再开另一行
+    await page.keyboard.press("Escape");
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "hidden", timeout: 3000 });
+    await row1.locator(".inbox-todo-repeat-bar").click();
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await schedEdit.locator(".inbox-todo-when-panel").count()) === 0, "打开重复面板时不得有时间面板展开");
+    assert((await schedEdit.locator(".inbox-todo-repeat-panel").count()) === 1, "全卡至多一个重复面板展开");
+    // 跨行互斥：第二行重复面板开着时点第一行时间药丸 → 重复面板关闭、时间面板打开
+    await row0.locator(".inbox-todo-when").click();
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await schedEdit.locator(".inbox-todo-repeat-panel").count()) === 0, "打开时间面板应关闭其他行重复面板");
+    await page.keyboard.press("Escape");
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "hidden", timeout: 3000 });
+    assert(await schedEdit.isVisible(), "Esc 关面板后应仍在编辑态");
+    // 跨行互斥：第一行重复面板开着时点第二行重复药丸 → 面板换到第二行
+    await row0.locator(".inbox-todo-repeat-bar").click();
+    await row0.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    await row1.locator(".inbox-todo-repeat-bar").click();
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-repeat-panel").count()) === 0, "打开第二行重复面板应关闭第一行重复面板");
+    // 重复面板仍开着时取消：键盘触发（指针路径会先收面板再位移，见上注）——验证取消同时收面板
+    await schedEdit.getByRole("button", { name: "取消" }).focus();
+    await page.keyboard.press("Enter");
+    await schedEdit.waitFor({ state: "hidden", timeout: 3000 });
+    await openEdit(schedCard);
+    assert((await schedEdit.locator(".inbox-todo-repeat-panel, .inbox-todo-when-panel").count()) === 0, "取消后重开编辑应为净态");
+
+    // 仅第二行（新建任务）改重复为「每天」；第一行（既有带规则任务）重复不动
+    await row1.locator(".inbox-todo-repeat-bar").click();
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    await row1.locator(".inbox-todo-repeat-option", { hasText: "每天" }).click();
+    assert((await row1.locator(".inbox-todo-repeat-bar").textContent()).includes("每天"), "重复药丸应即时反映「每天」");
+    // Esc 收重复面板（仍在编辑态）再确认——面板开着时指针点确认钮会先收面板再位移（见上注）
+    await page.keyboard.press("Escape");
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "hidden", timeout: 3000 });
+    assert(await schedEdit.isVisible(), "Esc 收重复面板后应仍在编辑态");
+    assert((await row1.locator(".inbox-todo-repeat-bar").textContent()).includes("每天"), "收面板后重复草稿应保留");
+    await schedEdit.getByRole("button", { name: "确认采纳" }).click();
+    await schedEdit.waitFor({ state: "hidden", timeout: 10000 });
+    await page.waitForFunction(
+      async (baseUrl) => {
+        const list = await (await fetch(`${baseUrl}/api/tasks`)).json();
+        const fresh = list.find((t) => t.title === "新排期任务");
+        const kept = list.find((t) => t.title === "带规则的收件箱任务");
+        return Boolean(fresh && kept && fresh.recurrence_rule === "FREQ=DAILY" && kept.start_time);
+      },
+      BACKEND_URL,
+      { timeout: 10000 },
+    );
+    const afterSchedule = await apiJson("GET", "/api/tasks");
+    const keptTask = afterSchedule.find((t) => t.title === "带规则的收件箱任务");
+    assert(typeof keptTask.recurrence_rule === "string" && keptTask.recurrence_rule.startsWith("FREQ=WEEKLY"), `未动重复的既有任务原规则应保留，实际=${keptTask.recurrence_rule}`);
+    console.log("[4/6] 面板互斥 / 取消净态 / 改重复确认落库 + 未动重复保留原规则通过 ✓");
+
+    // —— Step C: split 草案通栏时间 + 清除 → 暂入收件箱 ——
+    const splitCard = cardOf("任务拆解");
+    await openEdit(splitCard);
+    await assertNoInboxBtn(splitCard, "任务拆解");
+    const splitEdit = editOf(splitCard);
+    const splitRow0 = splitEdit.locator(".copilot-edit-row").nth(0);
+    assert((await splitRow0.locator(".inbox-todo-repeat-bar").count()) === 0, "任务拆解编辑行不应出现重复药丸");
+    const sAttr = await box(splitRow0.locator(".inbox-todo-attr-row"), "拆解首行");
+    const sFull = await assertSingleCol(splitRow0.locator(".inbox-todo-time-row"), "> .inbox-todo-when", "拆解次行通栏时间");
+    near(sFull.x, sAttr.x, 0.6, "拆解时间药丸左缘与首行齐平");
+    near(sFull.x + sFull.width, sAttr.x + sAttr.width, 0.6, "拆解时间药丸右缘与首行齐平");
+    const sWhenText = splitRow0.locator(".inbox-todo-when-text");
+    assert((await sWhenText.textContent()) !== "暂入收件箱 · 选择时间", "已排期拆解块初始不应显示占位文案");
+    await splitRow0.locator(".inbox-todo-when").click();
+    const splitPanel = splitRow0.locator(".inbox-todo-when-panel");
+    await splitPanel.waitFor({ state: "visible", timeout: 3000 });
+    const splitPanelBox = await box(splitPanel, "拆解时间面板");
+    near(splitPanelBox.width, sAttr.width, 0.6, "拆解时间面板通栏与首行等宽");
+    await splitPanel.getByRole("button", { name: "清除" }).click();
+    assert((await sWhenText.textContent()) === "暂入收件箱 · 选择时间", "清除后时间药丸应显示「暂入收件箱 · 选择时间」");
+    await page.keyboard.press("Escape");
+    await splitPanel.waitFor({ state: "hidden", timeout: 3000 });
+    assert(await splitEdit.isVisible(), "拆解编辑态 Esc 关面板不应退出编辑");
+    await splitEdit.getByRole("button", { name: "确认采纳" }).click();
+    await splitEdit.waitFor({ state: "hidden", timeout: 10000 });
+    await page.waitForFunction(
+      async ({ baseUrl, firstTitle, srcTitle }) => {
+        const list = await (await fetch(`${baseUrl}/api/tasks`)).json();
+        const first = list.find((t) => t.title === firstTitle);
+        return Boolean(first && !list.some((t) => t.title === srcTitle));
+      },
+      { baseUrl: BACKEND_URL, firstTitle: splitFirstTitle, srcTitle: "拆解源任务" },
+      { timeout: 10000 },
+    );
+    const afterSplit = await apiJson("GET", "/api/tasks");
+    const firstBlock = afterSplit.find((t) => t.title === splitFirstTitle);
+    assert(firstBlock.start_time === null || firstBlock.start_time === undefined, `清空时间的拆解块应落收件箱（start 空），实际=${firstBlock.start_time}`);
+    console.log("[5/6] split 草案通栏时间 + 清除占位 + 确认后落收件箱通过 ✓");
+
+    // —— Step D: inbox / minutes 单行等宽两列；hardtask 纯标题 ——
+    for (const [label, what] of [["收件箱清单", "inbox"], ["会后纪要", "minutes"]]) {
+      const card = cardOf(label);
+      await openEdit(card);
+      const edit = editOf(card);
+      const rows = edit.locator(".copilot-edit-row");
+      assert((await rows.count()) === 2, `${what} 应有 2 个编辑行`);
+      for (let i = 0; i < 2; i++) {
+        const r = rows.nth(i);
+        assert((await r.locator(".inbox-todo-time-row").count()) === 0, `${what} 编辑行不应有时间/重复行`);
+        await assertTwoEqualCols(r.locator(".inbox-todo-attr-row"), "> .inbox-pill-group", `${what} 第 ${i + 1} 行 耗时|优先级`);
+      }
+      await edit.getByRole("button", { name: "取消" }).click();
+    }
+    const hardCard = cardOf("任务协助");
+    await openEdit(hardCard);
+    const hardRows = editOf(hardCard).locator(".copilot-edit-row");
+    assert((await hardRows.count()) === 2, "hardtask 应有 2 个编辑行");
+    assert((await editOf(hardCard).locator(".inbox-todo-attr-row, .inbox-todo-time-row").count()) === 0, "hardtask 编辑行应仅标题，无参数行");
+    assert((await hardRows.nth(0).locator(".copilot-edit-title").count()) === 1, "hardtask 编辑行应有标题输入");
+    assert((await hardRows.nth(0).getByRole("button", { name: "删除此条" }).count()) === 1, "hardtask 编辑行应有逐条删除钮");
+    await hardRows.nth(0).getByRole("button", { name: "删除此条" }).click();
+    assert((await hardRows.nth(0).getByRole("button", { name: "恢复此条" }).count()) === 1, "标删后应可恢复");
+    await editOf(hardCard).getByRole("button", { name: "取消" }).click();
+
+    // —— Step E: 日历详情浮层 ——
+    // 采纳草案可能自动跳到首块日期，先回今天再点卡；浮层挂滚动即关（force），
+    // 点击前先滚到卡并等滚动落定（平滑滚动的尾段 scroll 事件会把刚开的浮层关掉）
+    await page.locator(".schedule-today").click();
+    await sleep(300);
+    const detail = page.locator(".schedule-detail");
+    const normalCard = page.locator(".timeline-event.card:not(.allday)").filter({ hasText: "常规会议" }).first();
+    await normalCard.waitFor({ state: "visible", timeout: 8000 });
+    await normalCard.scrollIntoViewIfNeeded();
+    await sleep(700);
+    await normalCard.click();
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const detailAttrs = detail.locator(".schedule-detail-attrs");
+    assert(!(await detailAttrs.getAttribute("class")).includes("all-day"), "常规日程属性区不应挂 all-day");
+    await assertTwoEqualCols(detailAttrs.locator(".inbox-todo-attr-row"), "> .inbox-pill-group", "常规详情首行");
+    const [dRep, dWhen] = await assertTwoEqualCols(detailAttrs.locator(".inbox-todo-time-row"), "> .inbox-todo-repeat-setting, > .inbox-todo-when", "常规详情次行");
+    const repBtn = detailAttrs.locator(".inbox-todo-repeat-bar");
+    const repBox = await box(repBtn, "详情重复药丸");
+    const whenBox = await box(detailAttrs.locator(".inbox-todo-when"), "详情时间药丸");
+    near(repBox.height, whenBox.height, 0.6, "详情重复药丸与时间药丸等高");
+    near(repBox.width, whenBox.width, 1, "详情重复药丸与时间药丸等宽");
+    const styles = await page.evaluate(() => {
+      const rep = document.querySelector(".schedule-detail .inbox-todo-repeat-bar");
+      const when = document.querySelector(".schedule-detail .inbox-todo-when");
+      const cs = (el) => getComputedStyle(el);
+      return { repBorder: cs(rep).borderTopStyle, repBg: cs(rep).backgroundColor, whenBg: cs(when).backgroundColor };
+    });
+    assert(styles.repBorder === "none", `详情重复药丸应无边框（共享药丸风格），实际=${styles.repBorder}`);
+    assert(styles.repBg === styles.whenBg, `详情重复药丸应与时间药丸同底色：${styles.repBg} vs ${styles.whenBg}`);
+    assert(dRep.y === dWhen.y, "详情重复药丸与时间药丸同行齐平");
+    await page.keyboard.press("Escape");
+    await detail.waitFor({ state: "hidden", timeout: 3000 });
+
+    const alldayCard = page.locator(".timeline-event.card.allday").filter({ hasText: "全天团建" }).first();
+    await alldayCard.waitFor({ state: "visible", timeout: 8000 });
+    await alldayCard.scrollIntoViewIfNeeded();
+    await sleep(700);
+    await alldayCard.click();
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const allAttrs = detail.locator(".schedule-detail-attrs.all-day");
+    assert((await allAttrs.count()) === 1, "全天日程属性区应挂 all-day 修饰类");
+    assert((await allAttrs.locator(".inbox-todo-when").count()) === 0, "全天日程不应有时间药丸");
+    const allPri = await assertSingleCol(allAttrs.locator(".inbox-todo-attr-row"), "> .inbox-pill-group", "全天详情优先级");
+    near(allPri.width, (await box(allAttrs, "全天属性区")).width, 0.6, "全天优先级药丸铺满属性区");
+    await assertSingleCol(allAttrs.locator(".inbox-todo-time-row"), "> .inbox-todo-repeat-setting", "全天详情重复");
+    near((await box(allAttrs.locator(".inbox-todo-repeat-bar"), "全天重复药丸")).width, (await box(allAttrs, "全天属性区")).width, 1, "全天重复药丸铺满属性区");
+    await page.keyboard.press("Escape");
+    await detail.waitFor({ state: "hidden", timeout: 3000 });
+    console.log("[6/6] inbox/minutes 两列、hardtask 纯标题、日历详情（常规 + 全天）对齐通过 ✓");
+
+    // —— Step F: 桌面小部件详情弹层全天单列 ——
+    const widgetPage = await context.newPage();
+    await widgetPage.setViewportSize({ width: 360, height: 640 });
+    widgetPage.on("pageerror", (e) => pageErrors.push(`widget: ${e.message}`));
+    await widgetPage.goto(`${appUrl}/widget.html`, { waitUntil: "networkidle" });
+    await widgetPage.locator(".widget-shell").waitFor({ state: "visible", timeout: 10000 });
+    // 小部件默认落在收件箱页，切到「今日」页才有全天条
+    await widgetPage.getByRole("tab", { name: /今日/ }).click();
+    const alldayToggle = widgetPage.locator(".widget-allday-toggle");
+    await alldayToggle.waitFor({ state: "visible", timeout: 10000 }).catch(async (e) => {
+      console.log(
+        "小部件全天条未出现，诊断：",
+        JSON.stringify({
+          body: (await widgetPage.locator("body").innerText().catch(() => "")).slice(0, 300),
+          activeTab: await widgetPage.locator(".widget-tab.on").allTextContents().catch(() => []),
+          pageErrors,
+        }),
+      );
+      throw e;
+    });
+    await alldayToggle.click();
+    const widgetDetail = widgetPage.locator(".schedule-detail");
+    await widgetDetail.waitFor({ state: "visible", timeout: 5000 });
+    const wAttrs = widgetDetail.locator(".schedule-detail-attrs.all-day");
+    assert((await wAttrs.count()) === 1, "小部件全天详情属性区应挂 all-day 修饰类");
+    const wPri = await assertSingleCol(wAttrs.locator(".inbox-todo-attr-row"), "> .inbox-pill-group", "小部件全天优先级");
+    near(wPri.width, (await box(wAttrs, "小部件全天属性区")).width, 0.6, "小部件全天优先级药丸铺满属性区");
+    near((await box(wAttrs.locator(".inbox-todo-repeat-bar"), "小部件全天重复药丸")).width, (await box(wAttrs, "小部件全天属性区")).width, 1, "小部件全天重复药丸铺满属性区");
+    console.log("[+6/6] 桌面小部件全天详情单列铺满通过 ✓");
+
+    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
+    passed = true;
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error("E2E 冒烟失败：", err);
+  process.exit(1);
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -547,14 +547,14 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
+/* 草案编辑参数区（2026-12-22 统一批）：首行耗时|优先级、次行重复|时间全部复用
+   InboxPanel.css 的 inbox-todo-attr-row / inbox-todo-time-row 两列网格与
+   inbox-pill-group 药丸族（全局加载单源，勿在此重写）——与收件箱/数据源页列边界
+   数学一致。任务拆解（split）次行只有时间药丸：容器挂 copilot-edit-time-row-full
+   让药丸与其面板跨两列轨道通栏占满整行，与首行左右外边缘严格齐平 */
+.copilot-edit-time-row-full > .inbox-todo-when,
+.copilot-edit-time-row-full > .inbox-todo-when-panel {
+  grid-column: 1 / -1;
 }
 
 .copilot-edit-actions {
@@ -733,12 +733,6 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-}
-
 .copilot-split-fallback-hint {
   display: flex;
   align-items: center;
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,7 +1,7 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
@@ -30,11 +30,21 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { TITLE_MAX_LEN, type Recurrence } from "../data/tasks";
+import { toRrule } from "../lib/rrule";
+// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22 统一批
+// 收口共享编辑控件）：耗时/优先级属性行、重复药丸 + 面板复用 TaskEditControls，
+// 时间药丸复用 WhenPicker，网格复用 inbox-todo-attr-row / inbox-todo-time-row
+// 两列轨道模板（InboxPanel.css 单源，勿在此重写）
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import {
+  PRIORITY_NUM,
+  RecurrencePanel,
+  RecurrenceTrigger,
+  TaskAttrRow,
+  anchorOffsetOf,
+  priorityLabelOf,
+} from "./TaskEditControls";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
@@ -127,16 +137,19 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [reason, setReason] = useState("");
   // 溯源展开（M2-④：evidence/source_ref 白盒可审计；旧卡无键不显示展开钮）
   const [traceOpen, setTraceOpen] = useState(false);
-  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
+  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐；2026-12-22 统一批增
+  // 重复规则草稿 recurrence——schedule 草案可在编辑态直接改重复）：edits 与
   // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
   // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string; recurrence: Recurrence | undefined }[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
-  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
+  // 多条目时日期月历 / 重复面板各自单开且全局互斥（同时至多一个面板展开——
+  // 打开任一面板自动关闭另一面板与同卡其他行面板；下标记录）
   const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  const [repeatIdx, setRepeatIdx] = useState<number | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -223,14 +236,19 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
     proposal.kind === "schedule" ? evidence.length > 0 : inboxItems.some((it) => it.source_ref);
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
-  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱；
+  // schedule 条目可带 recurrence 预设——数据源页编辑态组装，编辑态装载为初始值）
+  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null; recurrence?: Recurrence | null }[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
       : proposal.kind === "minutes" ? minutesItems
       : inboxItems;
 
+  // 参数行形态按草案类型确定性映射（2026-12-22 统一批，收件箱 2×2 等宽网格为全站唯一标准）：
+  // schedule = 耗时|优先级 + 重复|时间；split = 耗时|优先级 + 通栏时间；其余仅耗时|优先级
+  const hasTimeRow = proposal.kind === "schedule" || proposal.kind === "split";
+
   // 进入编辑（openWhenIdx 可直接展开指定行的 WhenPicker，供无空档条目行内「选时间」一键直达）
   const openEdit = (openWhenIdx: number | null = null) => {
     setEdits(editSource.map((it) => ({
@@ -238,27 +256,38 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       minutes: it.duration ?? 0,
       priority: it.priority ?? 2,
       start: (it.start ?? "").slice(0, 16),
+      recurrence: it.recurrence ?? undefined,
     })));
     setRemoved(new Set());
     setWhenIdx(openWhenIdx);
+    setRepeatIdx(null);
     setEditing(true);
   };
 
+  const closeEdit = () => {
+    setEditing(false);
+    setWhenIdx(null);
+    setRepeatIdx(null);
+  };
+
   const confirmEdit = async () => {
     const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
       if (removed.has(i)) return { item_id, action: "reject" };
       const it = editSource[i], d = edits[i];
+      // 重复规则仅在编辑态实际改动时透传（序列化比对）：键不出现 = 后端不动原字段，
+      // 避免覆盖已存在收件箱任务的 recurrence_rule
+      const recurrenceChanged = toRrule(d.recurrence) !== toRrule(it.recurrence);
       return { item_id, action: "modify", entry: {
         title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
         ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
         ...(proposal.kind === "schedule"
-          ? { start: d.start ? `${d.start}:00` : it.start }
+          ? { start: d.start ? `${d.start}:00` : it.start, ...(recurrenceChanged ? { recurrence_rule: toRrule(d.recurrence) } : {}) }
           : proposal.kind === "split"
             ? { start: d.start ? `${d.start}:00` : null }
             : {}),
       } };
     });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    if (await submit(items)) closeEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -459,17 +488,20 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       )}
 
       {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡；2026-12-22 统一批：参数区
+          复用共享编辑控件 + 收件箱 2×2 等宽网格——schedule 耗时|优先级 + 重复|时间、
+          split 耗时|优先级 + 通栏时间（留空 = 暂入收件箱）、inbox/minutes 仅耗时|优先级、
+          hardtask 纯标题；时间面板与重复面板全局互斥；统一条目删除：标删行灰化划线
+          可恢复，确认时整组在后端同时提交 */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            // Esc 先由打开中的时间/重复面板消费（其 document 捕获监听 stopPropagation），
+            // 此处兜底守卫：非 IME 合成态且两面板均关才退出编辑
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null && repeatIdx === null) {
               e.preventDefault();
-              setEditing(false);
+              closeEdit();
             }
           }}
         >
@@ -502,72 +534,62 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes || undefined}
+                  priority={priorityLabelOf(d.priority)}
+                  onPickDuration={(p) =>
+                    setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
+                  }
+                  onPickPriority={(pl) =>
+                    setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: PRIORITY_NUM[pl] } : q)))
+                  }
+                />
+              )}
+              {hasTimeRow && (
+                <div className={`inbox-todo-time-row${proposal.kind === "split" ? " copilot-edit-time-row-full" : ""}`}>
+                  {proposal.kind === "schedule" && (
+                    <RecurrenceTrigger
+                      recurrence={d.recurrence}
+                      anchorOffset={anchorOffsetOf(d.start)}
+                      open={repeatIdx === i}
+                      onToggle={() => {
+                        setRepeatIdx(repeatIdx === i ? null : i);
+                        setWhenIdx(null);
+                      }}
+                    />
+                  )}
                   <WhenPicker
                     value={d.start}
                     onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
                     open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRepeatIdx(null);
+                    }}
+                    // schedule 时间必填：隐藏「清除」杜绝清空后确认静默回退原时间；
+                    // split 允许清空（落收件箱），占位文案明示去向
+                    allowClear={proposal.kind !== "schedule"}
+                    placeholder={proposal.kind === "split" ? "暂入收件箱 · 选择时间" : "选择时间"}
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
+                  {proposal.kind === "schedule" && (
+                    <RecurrencePanel
+                      recurrence={d.recurrence}
+                      anchorOffset={anchorOffsetOf(d.start)}
+                      open={repeatIdx === i}
+                      onClose={() => setRepeatIdx(null)}
+                      onChange={(next) =>
+                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, recurrence: next } : p)))
                       }
-                    >
-                      入收件箱
-                    </button>
+                    />
                   )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
-                </div>
-              </div>
-              )}
             </div>
             );
           })}
           <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={closeEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
diff --git a/src/components/DataSourcePanel.tsx b/src/components/DataSourcePanel.tsx
--- a/src/components/DataSourcePanel.tsx
+++ b/src/components/DataSourcePanel.tsx
@@ -31,10 +31,13 @@ import { runIngestAndWait } from "../lib/api";
 import { TODO_MIME } from "../lib/dnd";
 import ConfirmPopover from "./ConfirmPopover";
 import {
+  PRIORITY_NUM,
   RecurrencePanel,
   RecurrenceTrigger,
   TaskAttrRow,
   TaskNoteInput,
+  anchorOffsetOf,
+  priorityLabelOf,
 } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import {
@@ -64,20 +67,7 @@ const durOf = (s: string): number | null => {
   return Number.isFinite(n) && n > 0 ? Math.min(n, 1440) : null;
 };
 
-// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键（收件箱同源）
-const prioLabel = (n: number) => (n === 1 ? "high" : n === 3 ? "low" : "medium");
-const PRIO_NUM = { high: 1, medium: 2, low: 3 } as const;
-
-// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
-// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
-const anchorOffsetOf = (start: string | undefined): number | undefined => {
-  if (!start) return undefined;
-  const d = new Date(`${start.slice(0, 10)}T00:00`);
-  if (Number.isNaN(d.getTime())) return undefined;
-  const t0 = new Date();
-  t0.setHours(0, 0, 0, 0);
-  return Math.round((d.getTime() - t0.getTime()) / 86400000);
-};
+// 优先级 number↔色表键映射与重复规则锚点换算：复用 TaskEditControls 单源导出
 
 // 条目源信息（key 分组用，name 显示用）：inbox 逐条 source_ref、schedule 按
 // evidence.idx 对齐溯源。「未知来源」兜底仅为类型完备——无来源条目已在
@@ -498,7 +488,7 @@ function DataSourcePanel({
                       id={`ds-item-${key}`}
                       role="option"
                       aria-selected={kbFocusKey === key}
-                      className={`inbox-todo ds-card prio-${prioLabel(prioNum)}${editing ? " expanded" : ""}${kbFocusKey === key ? " kb-focus" : ""}`}
+                      className={`inbox-todo ds-card prio-${priorityLabelOf(prioNum)}${editing ? " expanded" : ""}${kbFocusKey === key ? " kb-focus" : ""}`}
                       onClick={() => setKbFocusKey(key)}
                       draggable={!editing}
                       onDragStart={(e) => {
@@ -561,7 +551,7 @@ function DataSourcePanel({
                           />
                           <TaskAttrRow
                             activeMinutes={durOf(d.duration) ?? undefined}
-                            priority={prioLabel(d.priority)}
+                            priority={priorityLabelOf(d.priority)}
                             onPickDuration={(p) =>
                               setEditDraft({
                                 ...d,
@@ -570,7 +560,7 @@ function DataSourcePanel({
                               })
                             }
                             onPickPriority={(pl) =>
-                              setEditDraft({ ...d, priority: PRIO_NUM[pl] })
+                              setEditDraft({ ...d, priority: PRIORITY_NUM[pl] })
                             }
                           />
                           <div className="inbox-todo-time-row">
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1680,6 +1680,13 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22 统一批）：耗时与时间药丸隐藏后，剩余优先级 / 重复药丸
+   切单列铺满整行，消除两列网格下的半栏悬空（日历详情浮层与 widget 详情弹层共用） */
+.schedule-detail-attrs.all-day .inbox-todo-attr-row,
+.schedule-detail-attrs.all-day .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,164 +1931,9 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
-/* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
-.schedule-detail-repeat-panel {
-  margin-top: 6px;
-  padding: 4px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-}
-
-.schedule-detail-repeat-option {
-  display: flex;
-  align-items: center;
-  gap: 8px;
-  width: 100%;
-  padding: 5px 8px;
-  border: none;
-  border-radius: 6px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  color: var(--text-secondary);
-  text-align: left;
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-option:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-option.on {
-  color: var(--text-primary);
-}
-
-/* radio 圆点：14px 空心圈，选中时 accent 外圈 + 6px 实心内点 */
-.schedule-detail-repeat-dot {
-  width: 14px;
-  height: 14px;
-  flex-shrink: 0;
-  border: 1.5px solid var(--border);
-  border-radius: 50%;
-  position: relative;
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot {
-  border-color: var(--accent);
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot::after {
-  content: "";
-  position: absolute;
-  top: 50%;
-  left: 50%;
-  width: 6px;
-  height: 6px;
-  border-radius: 50%;
-  background: var(--accent);
-  transform: translate(-50%, -50%);
-}
-
-/* 星期几多选圆钮行：margin-left 22px 与频率文案左对齐（圆点 14 + gap 8） */
-.schedule-detail-repeat-weekdays {
-  display: flex;
-  gap: 4px;
-  margin: 2px 0 6px 22px;
-}
-
-.schedule-detail-repeat-weekday {
-  width: 26px;
-  height: 26px;
-  padding: 0;
-  border: 1px solid var(--border);
-  border-radius: 50%;
-  background: transparent;
-  font-family: inherit;
-  font-size: 11.5px;
-  color: var(--text-secondary);
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    border-color 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-weekday:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-weekday.on {
-  border-color: var(--accent);
-  color: var(--accent);
-  background: var(--accent-softer);
-}
+/* 重复规则摘要条与展开面板：2026-12-22 统一批改复用 InboxPanel.css 的共享
+   .inbox-todo-repeat-bar / .inbox-todo-repeat-panel 类族（RecurrenceTrigger /
+   RecurrencePanel），历史私有描边条 .schedule-detail-repeat-* 退役删除 */
 
 /* —— 日程视图（2026-11-06 批 C；2026-11-09 布局重排）：viewedDate 起 14 天按日分组。
    自适应日卡网格铺满中栏（窄 1 列 / 宽自动多列，与月视图网格语言协调）；今天卡横跨
@@ -2565,9 +2417,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
-.schedule-detail-repeat-option:focus-visible,
-.schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
 .schedule-detail-delete:focus-visible,
 .schedule-detail-apply-action:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -36,13 +36,9 @@ import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
   PRIORITY_COLORS,
-  RECURRENCE_FREQ_OPTIONS,
-  RECURRENCE_WEEKDAY_LABELS,
   occursOn,
   recurrenceText,
-  setRecurrenceFreq,
   TITLE_MAX_LEN,
-  toggleWeekday,
   type Project,
   type ScheduledTask,
   type Task,
@@ -75,6 +71,7 @@ import { DURATION_PRESETS } from "./InboxPanel";
 import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
 import SubtaskList from "./SubtaskList";
+import { RecurrencePanel, RecurrenceTrigger } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import "./ScheduleCanvas.css";
 
@@ -3911,8 +3908,11 @@ function ScheduleCanvas({
           {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
               attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
               （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
+              edit-actions 位）；重复面板/日期面板展开占满整行。2026-12-22 统一批：
+              重复药丸与面板改复用共享 RecurrenceTrigger / RecurrencePanel（历史私有
+              描边条退役）；全天日程挂 all-day 修饰类——隐藏耗时与时间后剩余药丸
+              单列铺满，消除半栏悬空 */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
             <div className="inbox-todo-attr-row">
               {!detailTask.allDay && (
                 <div className="inbox-pill-group">
@@ -3970,53 +3970,25 @@ function ScheduleCanvas({
               </div>
             </div>
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
-                  "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
-                  单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              {/* 重复规则药丸（共享 RecurrenceTrigger）：改的是系列字段——"不重复"
+                  = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的单次实体）不
+                  支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
@@ -4033,95 +4005,39 @@ function ScheduleCanvas({
                   }}
                 />
               )}
+              {/* 重复面板（共享 RecurrencePanel：radio 频率档 + weekly 的星期几多选圆钮），
+                  time-row 内整行展开 */}
+              {!detailTask.isException && (
+                <RecurrencePanel
+                  recurrence={detailTask.recurrence}
+                  anchorOffset={detailTask.dateOffset}
+                  open={recurrenceOpen}
+                  onClose={() => setRecurrenceOpen(false)}
+                  onChange={(next) => {
+                    // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
+                    // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
+                    //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
+                    // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
+                    //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
+                    // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
+                    // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
+                    if (!next) {
+                      if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
+                      onUpdateTask(
+                        detailTask.id,
+                        { recurrence: undefined },
+                        {
+                          mode: "following",
+                          date: dateKeyOfOffset(detail.offset),
+                        },
+                      );
+                      return;
+                    }
+                    onUpdateTask(detailTask.id, { recurrence: next });
+                  }}
+                />
+              )}
             </div>
-            {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开 */}
-            {recurrenceOpen && !detailTask.isException && (
-              <div className="schedule-detail-repeat-panel">
-                {RECURRENCE_FREQ_OPTIONS.map((opt) => {
-                  const active = detailTask.recurrence
-                    ? detailTask.recurrence.freq === opt.value
-                    : opt.value === "none";
-                  // 当前生效的 weekly 规则（仅在 weekly 档且已选中 weekly 时存在）：
-                  // 提前收窄为 const，圆钮回调闭包里的 weekdays 访问才有类型保障
-                  const weeklyRule =
-                    opt.value === "weekly" &&
-                    detailTask.recurrence?.freq === "weekly"
-                      ? detailTask.recurrence
-                      : undefined;
-                  return (
-                    <div key={opt.value}>
-                      <button
-                        type="button"
-                        className={`schedule-detail-repeat-option${active ? " on" : ""}`}
-                        onClick={() => {
-                          // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
-                          // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
-                          //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
-                          // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
-                          //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
-                          // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
-                          // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
-                          if (opt.value === "none") {
-                            if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
-                            onUpdateTask(
-                              detailTask.id,
-                              { recurrence: undefined },
-                              {
-                                mode: "following",
-                                date: dateKeyOfOffset(detail.offset),
-                              },
-                            );
-                            return;
-                          }
-                          onUpdateTask(detailTask.id, {
-                            recurrence: setRecurrenceFreq(
-                              detailTask.recurrence,
-                              opt.value,
-                              detailTask.dateOffset,
-                            ),
-                          });
-                        }}
-                      >
-                        <i className="schedule-detail-repeat-dot" />
-                        {opt.label}
-                      </button>
-                      {weeklyRule && (
-                        <div className="schedule-detail-repeat-weekdays">
-                          {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
-                            const n = i + 1;
-                            return (
-                              <button
-                                key={n}
-                                type="button"
-                                className={`schedule-detail-repeat-weekday${
-                                  weeklyRule.weekdays.includes(n) ? " on" : ""
-                                }`}
-                                onClick={() => {
-                                  // 最后一个星期不可取消（toggleWeekday 返 null 忽略）
-                                  const next = toggleWeekday(
-                                    weeklyRule.weekdays,
-                                    n,
-                                  );
-                                  if (next)
-                                    onUpdateTask(detailTask.id, {
-                                      recurrence: {
-                                        freq: "weekly",
-                                        weekdays: next,
-                                      },
-                                    });
-                                }}
-                              >
-                                {label}
-                              </button>
-                            );
-                          })}
-                        </div>
-                      )}
-                    </div>
-                  );
-                })}
-              </div>
-            )}
           </div>
           {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
               已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
diff --git a/src/components/TaskEditControls.tsx b/src/components/TaskEditControls.tsx
--- a/src/components/TaskEditControls.tsx
+++ b/src/components/TaskEditControls.tsx
@@ -32,6 +32,23 @@ const PRIORITY_LABELS: Record<Task["priority"], string> = {
   low: "低",
 };
 
+// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody / 草案条目口径）↔ 前端色表键
+// （数据源页 / 日程助手草案编辑区共用，2026-12-22 单源化）
+export const priorityLabelOf = (n: number): Task["priority"] =>
+  n === 1 ? "high" : n === 3 ? "low" : "medium";
+export const PRIORITY_NUM: Record<Task["priority"], number> = { high: 1, medium: 2, low: 3 };
+
+// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
+// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
+export const anchorOffsetOf = (start: string | undefined): number | undefined => {
+  if (!start) return undefined;
+  const d = new Date(`${start.slice(0, 10)}T00:00`);
+  if (Number.isNaN(d.getTime())) return undefined;
+  const t0 = new Date();
+  t0.setHours(0, 0, 0, 0);
+  return Math.round((d.getTime() - t0.getTime()) / 86400000);
+};
+
 const WEEKDAY_ARIA: Record<number, string> = {
   1: "周一",
   2: "周二",
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -14,6 +14,9 @@
 // 用户定稿「面板只负责选，确认一个入口」；WhenTimePicker 同步改受控草稿模式
 // （value/onChange，展开时装载当前执行时刻，点时/分写草稿、改期钮提交——与
 // 单次卡改期钮同为确认语义）。
+// 2026-12-22 草案编辑区统一批：增两个向后兼容可选属性——allowClear（面板内「清除」
+// 钮是否渲染，排期草案关闭以杜绝"清除后确认静默回退原时间"的误导）与 placeholder
+// （时间为空的药丸占位文案，任务拆解草案传「暂入收件箱 · 选择时间」明示留空去向）。
 import { useEffect, useRef, useState } from "react";
 import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
 
@@ -133,6 +136,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +147,10 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮是否渲染（默认开；排期草案关闭——其 start 必填，清空后确认会静默回退原时间）
+  allowClear?: boolean;
+  // 时间为空时的药丸占位文案（默认「选择时间」）
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -196,7 +205,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +252,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear=false 不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -1791,7 +1791,7 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
                 <div className="inbox-todo-attr-row">
                   {!detailTask.allDay && (
                     <div className="inbox-pill-group" role="group" aria-label="耗时">

```

---

### run-06
改动统计：(none)
探针：lint=0 tsc=0；单测 99 通过 / 0 失败；冒烟退出码 1；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:draft-grid": "node scripts/smoke-draft-edit-grid.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-draft-edit-grid.mjs b/scripts/smoke-draft-edit-grid.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-draft-edit-grid.mjs
@@ -0,0 +1,592 @@
+/**
+ * 日程助手草案编辑区 + 全站日程详情编辑区布局统一（2026-12-22 全站网格收口批）
+ * 端到端冒烟：隔离 CLARA_DATA_DIR 后端（零 LLM——草案直接落库）+ Vite 前端 +
+ * Playwright Chromium。
+ *
+ * 覆盖闭环（只断言外部可观察的布局 / 交互 / 持久化结果）：
+ *   1. schedule 草案编辑态：2×2 等宽网格列对齐（耗时｜优先级 / 重复｜时间）、
+ *      无「入收件箱」钮、时间面板无「清除」钮、面板互斥、Escape 先关面板再退编辑、
+ *      取消后重进干净态；改重复规则确认后任务写入 recurrence_rule，未改动的
+ *      已有收件箱任务原始重复字段不被覆盖
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与首行左右齐平、
+ *      面板内「清除」后占位「暂入收件箱 · 选择时间」、确认后该拆解任务块落收件箱
+ *   3. inbox / minutes 草案编辑态单行等宽两列（无时间/重复行）；hardtask 纯标题
+ *   4. 日历详情浮层：重复药丸与时间药丸等高同风格对齐、重复面板共享复用可开合；
+ *      全天日程属性区单列铺满
+ *
+ * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 8000/1420 端口空闲）：
+ *   npm run smoke:draft-grid
+ */
+/* global console, getComputedStyle, process, fetch, setTimeout */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_PORT = 8000;
+const VITE_PORT = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+const APP_URL = `http://127.0.0.1:${VITE_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+const pad = (n) => String(n).padStart(2, "0");
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+// 明天日期（本地）：日期键 + naive ISO 时刻
+function tomorrow() {
+  const d = new Date();
+  d.setDate(d.getDate() + 1);
+  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
+  return {
+    day,
+    at: (hm) => `${day}T${hm}:00`,
+  };
+}
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+// 轮询后端任务列表直到谓词成立（结算提交与列表可见之间存在瞬时窗口，直接读一次会读到旧快照）
+async function waitApiTasks(pred, what, timeoutMs = 10000) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    const list = await apiJson("GET", "/api/tasks");
+    if (pred(list)) return list;
+    if (Date.now() > deadline) throw new Error(`等待超时：${what}；当前=${JSON.stringify(list.map((t) => [t.title, t.start_time, t.recurrence_rule]))}`);
+    await sleep(250);
+  }
+}
+
+/**
+ * 零 LLM 造卡：直接向隔离库写 proposals + messages 行（payload 结构与 ai_coach 壳
+ * 落库形态一致，稳定 item_id 由后端 ids(pid, entries) 确定性派生——无需手写账本）。
+ */
+const SEED_PY = `
+import json, sqlite3, sys, time, uuid
+from datetime import datetime
+db_path, spec_path = sys.argv[1], sys.argv[2]
+spec = json.load(open(spec_path, encoding="utf-8"))
+now = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")
+# 建表与首个请求响应存在竞态（init 建表可能稍晚于 /api/settings 就绪）：轮询等表就位
+con = None
+for _ in range(50):
+    con = sqlite3.connect(db_path)
+    if con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='proposals'").fetchone():
+        break
+    con.close()
+    con = None
+    time.sleep(0.2)
+if con is None:
+    raise SystemExit("proposals 表未就位")
+con.execute("PRAGMA busy_timeout = 5000")
+order = []
+for p in spec:
+    pid = str(uuid.uuid4())
+    con.execute(
+        "INSERT INTO proposals (id, kind, payload, outcome, created_at, resolved_at, updated_at) VALUES (?,?,?,?,?,?,?)",
+        (pid, p["kind"], json.dumps(p["payload"], ensure_ascii=False), None, now, None, now),
+    )
+    con.execute(
+        "INSERT INTO messages (id, role, content, proposal_id, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
+        (str(uuid.uuid4()), "assistant", p["content"], pid, None, now, now),
+    )
+    order.append({"key": p["key"], "id": pid, "kind": p["kind"]})
+con.commit()
+con.close()
+print(json.dumps(order))
+`;
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-draft-grid-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer();
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let passed = false;
+
+  // 几何断言工具：等宽（容差 1px）
+  const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: path.join(REPO, "backend"),
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+    console.log(`[1/6] 隔离后端已就绪，数据目录：${tmpDir}`);
+
+    // 跳过首启向导 + 开 AI 总闸 + 日视图
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { ai_enabled: true, default_view: "day" });
+
+    // —— 基础任务：已有收件箱任务（带重复预设）/ 常规日程 / 全天日程 / 拆解原任务 ——
+    const tm = tomorrow();
+    const inboxOriginal = await apiJson("POST", "/api/tasks", {
+      title: "收件箱原任务",
+      recurrence_rule: "FREQ=DAILY",
+      priority: 2,
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "常规日程甲",
+      start_time: tm.at("09:00"),
+      end_time: tm.at("10:00"),
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "全天团建",
+      start_time: tm.at("00:00"),
+      all_day: true,
+    });
+    const splitSource = await apiJson("POST", "/api/tasks", {
+      title: "拆解原任务",
+      start_time: tm.at("13:00"),
+      end_time: tm.at("16:00"),
+    });
+
+    // —— 五类草案直接落库 ——
+    const seedSpec = [
+      {
+        key: "schedule",
+        kind: "schedule",
+        content: "为你排了两项，请确认。",
+        payload: {
+          draft_plan: [
+            { task_id: null, title: "排期条目A", start: tm.at("14:00"), duration: 30, priority: 2 },
+            { task_id: inboxOriginal.id, title: "收件箱原任务", start: tm.at("16:00"), duration: 45, priority: 2 },
+          ],
+          evidence: [],
+        },
+      },
+      {
+        key: "split",
+        kind: "split",
+        content: "已把大任务拆成两块。",
+        payload: {
+          source_task_id: splitSource.id,
+          source_title: "拆解原任务",
+          source_duration: 180,
+          source_start: tm.at("13:00"),
+          rationale: "按 30 分钟块推进。",
+          items: [
+            { title: "拆解块一", duration: 30, start: tm.at("10:00"), priority: 2, notes: null },
+            { title: "拆解块二", duration: 30, start: tm.at("11:00"), priority: 2, notes: null },
+          ],
+        },
+      },
+      {
+        key: "inbox",
+        kind: "inbox",
+        content: "整理出两条待办。",
+        payload: {
+          items: [
+            { title: "收件建议一", duration: 30, priority: 2, notes: null },
+            { title: "收件建议二", duration: null, priority: 2, notes: null },
+          ],
+        },
+      },
+      {
+        key: "minutes",
+        kind: "minutes",
+        content: "周会纪要已提炼行动项。",
+        payload: {
+          meeting_title: "周会",
+          headline: "本周跟进事项",
+          items: [{ title: "行动项一", duration: 15, priority: 2, notes: null }],
+        },
+      },
+      {
+        key: "hardtask",
+        kind: "hardtask",
+        content: "把高难任务拆成步骤。",
+        payload: { headline: "分两步推进", steps: ["步骤一", "步骤二"], advice: "先做第一步。" },
+      },
+    ];
+    const specPath = path.join(tmpDir, "seed-spec.json");
+    fs.writeFileSync(specPath, JSON.stringify(seedSpec), "utf8");
+    const seeded = spawnSync(pythonExe, ["-c", SEED_PY, path.join(tmpDir, "clara.db"), specPath], {
+      encoding: "utf8",
+    });
+    if (seeded.status !== 0) throw new Error(`草案落库失败：${seeded.stderr || seeded.stdout}`);
+    console.log(`[2/6] 五类草案已直接落库：${seeded.stdout.trim()}`);
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
+      { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(APP_URL, 25000, viteTail);
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    const page = await context.newPage();
+    const pageErrors = [];
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+    await page.goto(APP_URL, { waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
+    await sleep(600);
+
+    const card = (kindLabel, itemTitle) =>
+      page.locator(".copilot-proposal").filter({ hasText: kindLabel }).filter({ hasText: itemTitle }).last();
+    const editArea = () => page.locator(".copilot-proposal .copilot-edit").last();
+    const row = (i) => editArea().locator(".copilot-edit-row").nth(i);
+
+    // 两药丸等宽 + 左右边缘对齐首行两药丸（2×2 网格列边界一致）
+    const expectTwoColAligned = async (attrRow, timeRow, where) => {
+      const [dur, prio, rep, when] = await Promise.all([
+        attrRow.locator(".inbox-pill-group").nth(0).boundingBox(),
+        attrRow.locator(".inbox-pill-group").nth(1).boundingBox(),
+        timeRow.locator(".inbox-todo-repeat-setting").boundingBox(),
+        timeRow.locator(".inbox-todo-when").boundingBox(),
+      ]);
+      assert(dur && prio && rep && when, `${where}：参数区药丸未渲染`);
+      assert(near(dur.width, prio.width), `${where}：首行两列不等宽（${dur.width} vs ${prio.width}）`);
+      assert(near(rep.width, when.width) && near(rep.width, dur.width), `${where}：次行两列与首行不等宽`);
+      assert(near(rep.x, dur.x) && near(when.x, prio.x), `${where}：次行与首行列边界错位`);
+      assert(near(dur.y, prio.y) && near(rep.y, when.y), `${where}：同行药丸顶部不齐平`);
+      assert(near(dur.height, rep.height) && near(when.height, rep.height), `${where}：药丸高度不一致`);
+    };
+    const expectSingleRowTwoCol = async (attrRow, where) => {
+      const dur = await attrRow.locator(".inbox-pill-group").nth(0).boundingBox();
+      const prio = await attrRow.locator(".inbox-pill-group").nth(1).boundingBox();
+      assert(near(dur.width, prio.width), `${where}：两列不等宽`);
+      assert(near(dur.y, prio.y), `${where}：两列不齐平`);
+    };
+
+    // —— Step A：schedule 草案编辑态 ——
+    const scheduleCard = card("排期草案", "排期条目A");
+    // 首屏拉取偶发慢（Vite 冷编译 / 启动期网络重试）：超时则重载一次再等
+    await scheduleCard.waitFor({ state: "visible", timeout: 15000 }).catch(async () => {
+      await page.reload({ waitUntil: "networkidle" });
+      await sleep(600);
+      await scheduleCard.waitFor({ state: "visible", timeout: 15000 });
+    });
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    await editArea().waitFor({ state: "visible", timeout: 5000 });
+    assert((await editArea().locator(".copilot-edit-row").count()) === 2, "schedule 编辑态应有 2 行");
+    assert((await editArea().getByRole("button", { name: "入收件箱" }).count()) === 0, "schedule 编辑态不应有外露「入收件箱」钮");
+    // 控件顺序：首行 耗时｜优先级，次行 重复｜时间（标题行之下依次）
+    const row0 = row(0);
+    const orderOk = await row0.evaluate((el) => {
+      const kids = [...el.children].map((c) => c.className);
+      return kids.indexOf("inbox-todo-edit-row inbox-todo-attr-row") < kids.findIndex((k) => k.startsWith("inbox-todo-time-row"));
+    });
+    assert(orderOk, "schedule 编辑行顺序应为 耗时|优先级 在前、重复|时间 在后");
+    await expectTwoColAligned(row0.locator(".inbox-todo-attr-row"), row0.locator(".inbox-todo-time-row"), "schedule 行 0");
+    await expectTwoColAligned(row(1).locator(".inbox-todo-attr-row"), row(1).locator(".inbox-todo-time-row"), "schedule 行 1");
+    // 多条目之间列边界一致
+    const a0 = await row0.locator(".inbox-pill-group").nth(1).boundingBox();
+    const a1 = await row(1).locator(".inbox-pill-group").nth(1).boundingBox();
+    assert(near(a0.x, a1.x) && near(a0.width, a1.width), "多条目之间列边界不一致");
+
+    // 时间面板无「清除」钮
+    const whenPill0 = row0.locator(".inbox-todo-when");
+    await whenPill0.click();
+    await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-when-panel").getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应有「清除」钮");
+    // 面板互斥：开重复面板 → 时间面板关
+    await row0.locator(".inbox-todo-repeat-bar").click();
+    await row0.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await row0.locator(".inbox-todo-when-panel").count()) === 0, "开重复面板后时间面板应关闭");
+    assert((await row0.locator(".inbox-todo-when").getAttribute("aria-expanded")) === "false", "时间药丸应折叠");
+    await row0.locator(".inbox-todo-repeat-option", { hasText: "每天" }).click();
+    assert((await row0.locator(".inbox-todo-repeat-bar").textContent())?.includes("每天"), "选「每天」后重复药丸未更新");
+    // Escape 先关面板（编辑态保留），再按才退编辑
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await row0.locator(".inbox-todo-repeat-panel").count()) === 0, "Escape 应先关闭重复面板");
+    assert((await editArea().count()) === 1, "面板开着时 Escape 不应退出编辑态");
+    // 面板卸载后焦点落回 body（键盘事件不再经过编辑区），回到标题输入再按 Escape → 退编辑
+    await row0.locator(".copilot-edit-title").click();
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await editArea().count()) === 0, "面板关闭后 Escape 应退出编辑态");
+    // 取消重进：面板与重复改动全部复位
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    await editArea().waitFor({ state: "visible", timeout: 5000 });
+    await row0.locator(".inbox-todo-repeat-bar").click();
+    await row0.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    // 面板开着时首次外点按「点外即收」口径只收面板（pointerdown 收面板 → 下方按钮上移，
+    // 本次 click 落空），再点才真正取消——两步都走真实点击
+    await editArea().getByRole("button", { name: "取消" }).click();
+    await sleep(150);
+    assert((await editArea().locator(".inbox-todo-repeat-panel").count()) === 0, "点取消应先收起重复面板");
+    if (await editArea().count()) await editArea().getByRole("button", { name: "取消" }).click();
+    await sleep(150);
+    assert((await editArea().count()) === 0, "取消应退出编辑态");
+    await scheduleCard.getByRole("button", { name: "编辑" }).click({ timeout: 8000 });
+    await editArea().waitFor({ state: "visible", timeout: 5000 });
+    assert((await editArea().locator(".inbox-todo-repeat-panel, .inbox-todo-when-panel").count()) === 0, "取消后重进编辑态不应残留面板");
+    assert((await row0.locator(".inbox-todo-repeat-bar").textContent())?.includes("不重复"), "取消后重复规则应复位为不重复");
+    // 改重复规则确认 → 任务写入；未改动的已有收件箱任务原始重复字段保留
+    await row0.locator(".inbox-todo-repeat-bar").click();
+    await row0.locator(".inbox-todo-repeat-option", { hasText: "每天" }).click();
+    await row0.locator(".inbox-todo-duration", { hasText: "1h" }).click();
+    await editArea().getByRole("button", { name: "确认采纳" }).click();
+    const afterSchedule = await waitApiTasks(
+      (list) => list.some((t) => t.title === "排期条目A" && t.start_time !== null),
+      "排期条目A 应按草案落库",
+    );
+    const scheduledA = afterSchedule.find((t) => t.title === "排期条目A");
+    assert(scheduledA?.recurrence_rule === "FREQ=DAILY", `排期条目A 应带 FREQ=DAILY，实际=${scheduledA?.recurrence_rule}`);
+    assert(scheduledA?.duration_mins === 60, `排期条目A 耗时应改为 60，实际=${scheduledA?.duration_mins}`);
+    const inboxTask = afterSchedule.find((t) => t.id === inboxOriginal.id);
+    assert(inboxTask?.start_time !== null, "收件箱原任务应按草案排期");
+    assert(inboxTask?.recurrence_rule === "FREQ=DAILY", `未改动重复规则却覆盖了原任务字段：${inboxTask?.recurrence_rule}`);
+    console.log("[3/6] schedule 草案编辑态（2×2 对齐 / 无入收件箱 / 无清除 / 互斥 / Escape / 取消复位 / 重复规则写入与保留）通过 ✓");
+
+    // —— Step B：split 草案编辑态 ——
+    const splitCard = card("任务拆解", "拆解块一");
+    await splitCard.getByRole("button", { name: "编辑" }).click();
+    await editArea().waitFor({ state: "visible", timeout: 5000 });
+    assert((await editArea().getByRole("button", { name: "入收件箱" }).count()) === 0, "split 编辑态不应有外露「入收件箱」钮");
+    const srow0 = row(0);
+    assert((await srow0.locator(".inbox-todo-attr-row").count()) === 1, "split 首行应为 TaskAttrRow");
+    assert((await srow0.locator(".inbox-todo-repeat-setting, .inbox-todo-repeat-bar").count()) === 0, "split 次行不应有重复药丸");
+    const [sAttr, sDur, sPrio, sWhen] = await Promise.all([
+      srow0.locator(".inbox-todo-attr-row").boundingBox(),
+      srow0.locator(".inbox-pill-group").nth(0).boundingBox(),
+      srow0.locator(".inbox-pill-group").nth(1).boundingBox(),
+      srow0.locator(".inbox-todo-when").boundingBox(),
+    ]);
+    assert(sAttr && sDur && sPrio && sWhen, "split 参数区药丸未渲染");
+    assert(near(sDur.width, sPrio.width), "split 首行两列不等宽");
+    assert(near(sWhen.x, sAttr.x) && near(sWhen.x + sWhen.width, sAttr.x + sAttr.width), "split 时间药丸未与首行左右外边缘齐平");
+    assert(sWhen.width > sDur.width * 1.5, "split 时间药丸未通栏占满整行");
+    // 时间面板保留「清除」→ 占位文案传达去向
+    await srow0.locator(".inbox-todo-when").click();
+    await srow0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    await srow0.locator(".inbox-todo-when-panel").getByRole("button", { name: "清除" }).click();
+    assert((await srow0.locator(".inbox-todo-when-text").textContent())?.includes("暂入收件箱 · 选择时间"), "清除后占位文案应为「暂入收件箱 · 选择时间」");
+    // 多条目互斥：开行 1 时间面板 → 行 0 面板关
+    await row(1).locator(".inbox-todo-when").click();
+    await row(1).locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await srow0.locator(".inbox-todo-when-panel").count()) === 0, "开行 1 时间面板后行 0 面板应关闭");
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await row(1).locator(".inbox-todo-when-panel").count()) === 0 && (await editArea().count()) === 1, "Escape 应先关时间面板并保留编辑态");
+    // 确认：拆解块一 留空 → 落收件箱；拆解块二 照排
+    await editArea().getByRole("button", { name: "确认采纳" }).click();
+    const afterSplit = await waitApiTasks((list) => list.some((t) => t.title === "拆解块一"), "拆解块一应落库");
+    const block1 = afterSplit.find((t) => t.title === "拆解块一");
+    const block2 = afterSplit.find((t) => t.title === "拆解块二");
+    assert(block1?.start_time === null || block1?.start_time === undefined, `留空的拆解块一应落收件箱（无开始时间），实际=${block1?.start_time}`);
+    assert(block2?.start_time, "拆解块二应按草案排期");
+    assert(!afterSplit.some((t) => t.id === splitSource.id), "采纳后拆解原任务应退场");
+    console.log("[4/6] split 草案编辑态（无入收件箱 / 时间通栏齐平 / 清除占位 / 互斥 / 留空落收件箱）通过 ✓");
+
+    // —— Step C：inbox / minutes 单行两列；hardtask 纯标题 ——
+    for (const [label, title] of [["收件箱清单", "收件建议一"], ["会后纪要", "行动项一"]]) {
+      const c = card(label, title);
+      await c.getByRole("button", { name: "编辑" }).click();
+      await editArea().waitFor({ state: "visible", timeout: 5000 });
+      assert((await editArea().locator(".inbox-todo-time-row").count()) === 0, `${label} 编辑态不应有时间/重复行`);
+      for (let i = 0; i < await editArea().locator(".copilot-edit-row").count(); i++) {
+        await expectSingleRowTwoCol(row(i).locator(".inbox-todo-attr-row"), `${label} 行 ${i}`);
+      }
+      await editArea().getByRole("button", { name: "取消" }).click();
+      await sleep(100);
+    }
+    const hardCard = card("任务协助", "步骤一");
+    await hardCard.getByRole("button", { name: "编辑" }).click();
+    await editArea().waitFor({ state: "visible", timeout: 5000 });
+    assert((await editArea().locator(".copilot-edit-title").count()) === 2, "hardtask 编辑态应为 2 条标题行");
+    assert((await editArea().locator(".inbox-todo-attr-row, .inbox-todo-time-row").count()) === 0, "hardtask 编辑态不应渲染参数行");
+    await row(0).getByRole("button", { name: "删除此条" }).click();
+    assert((await row(0).getByRole("button", { name: "恢复此条" }).count()) === 1, "标删后应可恢复");
+    await editArea().getByRole("button", { name: "取消" }).click();
+    console.log("[5/6] inbox / minutes 单行等宽两列与 hardtask 纯标题行通过 ✓");
+
+    // —— Step D：日历详情浮层（常规 + 全天） ——
+    // 采纳拆解会自动跳到首块日期，先回今天再翻到明天（基础任务所在日）
+    await page.locator(".schedule-today").click();
+    await page.getByRole("button", { name: "后一天" }).click();
+    await page.locator(".timeline-event.card").filter({ hasText: "常规日程甲" }).first().waitFor({ state: "visible", timeout: 8000 });
+    await page.locator(".timeline-event.card").filter({ hasText: "常规日程甲" }).first().click();
+    const detail = page.locator(".schedule-detail");
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const attrs = detail.locator(".schedule-detail-attrs");
+    assert(!(await attrs.getAttribute("class"))?.includes("all-day"), "常规日程不应挂 all-day 修饰类");
+    const dAttrRow = attrs.locator(".inbox-todo-attr-row");
+    const dTimeRow = attrs.locator(".inbox-todo-time-row");
+    await expectTwoColAligned(dAttrRow, dTimeRow, "日历详情浮层");
+    const [repStyle, whenStyle] = await Promise.all([
+      dTimeRow.locator(".inbox-todo-repeat-bar").evaluate((el) => {
+        const cs = getComputedStyle(el);
+        return { border: cs.borderTopStyle, bg: cs.backgroundColor, h: el.getBoundingClientRect().height };
+      }),
+      dTimeRow.locator(".inbox-todo-when").evaluate((el) => {
+        const cs = getComputedStyle(el);
+        return { border: cs.borderTopStyle, bg: cs.backgroundColor, h: el.getBoundingClientRect().height };
+      }),
+    ]);
+    assert(repStyle.border === "none" && repStyle.bg === whenStyle.bg && repStyle.h === whenStyle.h, `重复药丸与时间药丸风格不一致：${JSON.stringify({ repStyle, whenStyle })}`);
+    assert((await detail.locator(".schedule-detail-repeat-bar").count()) === 0, "私有描边重复条应已退役");
+    // 共享重复面板可开合；Escape 先关面板不关浮层
+    await dTimeRow.locator(".inbox-todo-repeat-bar").click();
+    await dTimeRow.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await dTimeRow.locator(".inbox-todo-repeat-option").count()) >= 4, "重复面板应有 4 档频率");
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await dTimeRow.locator(".inbox-todo-repeat-panel").count()) === 0, "Escape 应关闭重复面板");
+    assert((await detail.count()) === 1, "Escape 关面板不应关闭浮层");
+    await detail.locator(".schedule-detail-close").click();
+    await detail.waitFor({ state: "hidden", timeout: 3000 });
+
+    // 全天日程：属性区单列铺满
+    await page.locator(".timeline-event.card.allday").filter({ hasText: "全天团建" }).first().click();
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    assert((await attrs.getAttribute("class"))?.includes("all-day"), "全天日程应挂 all-day 修饰类");
+    const [allBox, allPrio, allRep, attrCols, timeCols] = await Promise.all([
+      attrs.boundingBox(),
+      attrs.locator(".inbox-todo-attr-row .inbox-pill-group").boundingBox(),
+      attrs.locator(".inbox-todo-repeat-setting").boundingBox(),
+      attrs.locator(".inbox-todo-attr-row").evaluate((el) => getComputedStyle(el).gridTemplateColumns),
+      attrs.locator(".inbox-todo-time-row").evaluate((el) => getComputedStyle(el).gridTemplateColumns),
+    ]);
+    assert((await attrs.locator(".inbox-todo-attr-row .inbox-pill-group").count()) === 1, "全天日程属性行应只剩优先级");
+    assert((await attrs.locator(".inbox-todo-when").count()) === 0, "全天日程不应有时间药丸");
+    assert(!attrCols.includes(" ") && !timeCols.includes(" "), `全天日程应为单列轨道，实际 attr=${attrCols} time=${timeCols}`);
+    assert(allBox && allPrio && allRep && near(allPrio.x, allBox.x) && near(allPrio.x + allPrio.width, allBox.x + allBox.width), "全天日程优先级药丸未铺满整行");
+    assert(near(allRep.x, allBox.x) && near(allRep.x + allRep.width, allBox.x + allBox.width), "全天日程重复药丸未铺满整行");
+    await detail.locator(".schedule-detail-close").click();
+    console.log("[6/6] 日历详情浮层（重复药丸等高同风格 / 共享面板 / 全天单列铺满）通过 ✓");
+
+    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
+    passed = true;
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error("E2E 冒烟失败：", err);
+  process.exit(1);
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -547,15 +547,9 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
-}
+/* 参数行（2026-12-22 全站网格收口批）：首行 耗时｜优先级 / 次行 重复｜时间 全部
+   复用共享控件 + InboxPanel.css 的 inbox-todo-attr-row / inbox-todo-time-row 两列
+   grid 类族（全局加载单源，勿在此重写）——与收件箱/数据源页列边界强制对齐 */
 
 .copilot-edit-actions {
   display: flex;
@@ -733,10 +727,11 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
+/* 拆解草案次行（2026-12-22）：仅时间药丸，跨 inbox-todo-time-row 两列轨道通栏占满
+   整行——与首行 耗时｜优先级 左右外边缘严格齐平（无重复行时不留半栏空位）；
+   面板整行规则 .inbox-todo-time-row > .inbox-todo-when-panel 已在 InboxPanel.css */
+.copilot-edit-when-row > .inbox-todo-when {
+  grid-column: 1 / -1;
 }
 
 .copilot-split-fallback-hint {
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,20 +1,25 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
+  buildDraftEntry,
   clearAiSession,
   compactAiSession,
   fetchAiMessages,
+  PRIO_NUM,
+  prioLabelOf,
   type ProposalDecision,
   type DecisionResult,
   streamChat,
   submitMinutes,
   type AiProposal,
   type DeletePlanItem,
+  type DraftEdit,
   type DraftPlanItem,
+  type DraftEditSource,
   type EvidenceEntry,
   type InboxItem,
   type SplitMode,
@@ -30,11 +35,12 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { TITLE_MAX_LEN } from "../data/tasks";
+// 草案编辑区与收件箱/数据源页待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22
+// 全站网格收口批）：属性行 / 重复药丸 + 面板 / 时间药丸全部复用共享控件模块，
+// 2×2 等宽网格类族单源（InboxPanel.css）
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import { RecurrencePanel, RecurrenceTrigger, TaskAttrRow } from "./TaskEditControls";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
@@ -127,16 +133,19 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [reason, setReason] = useState("");
   // 溯源展开（M2-④：evidence/source_ref 白盒可审计；旧卡无键不显示展开钮）
   const [traceOpen, setTraceOpen] = useState(false);
-  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
-  // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
-  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
+  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐；2026-12-22 全站网格
+  // 收口批）：edits 与 draftItems 按下标对位；duration 改档位数字（0 = 未选，回写
+  // 回落原值）、start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）、
+  // recurrence 仅 schedule 行可改（结算载荷只在变化时透传）
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<DraftEdit[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
-  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
+  // 面板单开互斥（时间月历 / 重复面板各至多一条行展开，开任一关另一——多条目
+  // 草案内面板不堆叠；Escape 守卫也据此先关面板再退编辑）
   const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  const [recIdx, setRecIdx] = useState<number | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -224,13 +233,20 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
   // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  const editSource: DraftEditSource[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
       : proposal.kind === "minutes" ? minutesItems
       : inboxItems;
 
+  // 退出编辑态（取消 / 确认成功 / Escape）：面板与删除标记一并复位，重进从干净态起
+  const exitEdit = () => {
+    setEditing(false);
+    setWhenIdx(null);
+    setRecIdx(null);
+  };
+
   // 进入编辑（openWhenIdx 可直接展开指定行的 WhenPicker，供无空档条目行内「选时间」一键直达）
   const openEdit = (openWhenIdx: number | null = null) => {
     setEdits(editSource.map((it) => ({
@@ -238,27 +254,23 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       minutes: it.duration ?? 0,
       priority: it.priority ?? 2,
       start: (it.start ?? "").slice(0, 16),
+      recurrence: it.recurrence ?? undefined,
     })));
     setRemoved(new Set());
     setWhenIdx(openWhenIdx);
+    setRecIdx(null);
     setEditing(true);
   };
+  const patchEdit = (i: number, patch: Partial<DraftEdit>) =>
+    setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, ...patch } : p)));
 
   const confirmEdit = async () => {
-    const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
-      if (removed.has(i)) return { item_id, action: "reject" };
-      const it = editSource[i], d = edits[i];
-      return { item_id, action: "modify", entry: {
-        title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
-        ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
-        ...(proposal.kind === "schedule"
-          ? { start: d.start ? `${d.start}:00` : it.start }
-          : proposal.kind === "split"
-            ? { start: d.start ? `${d.start}:00` : null }
-            : {}),
-      } };
-    });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    const items = proposal.item_ids.map((item_id, i): ProposalDecision =>
+      removed.has(i)
+        ? { item_id, action: "reject" }
+        : { item_id, action: "modify", entry: buildDraftEntry(proposal.kind, edits[i], editSource[i]) },
+    );
+    if (await submit(items)) exitEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -459,22 +471,26 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       )}
 
       {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡；2026-12-22 全站网格收口批：
+          参数行与收件箱/数据源页待办展开态同一 2×2 等宽网格——首行 耗时｜优先级
+          （TaskAttrRow）；schedule 次行 重复｜时间（时间面板关「清除」：确认时静默
+          回退原时间，清除即误导）；split 次行仅时间药丸跨两列通栏（留空 = 暂入收件箱，
+          占位文案传达去向，原外露「入收件箱」钮退役）；inbox / minutes 仅首行；
+          hardtask 纯标题。统一条目删除：标删行灰化划线可恢复，确认时整组在后端同时提交 */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            // 面板开着时其组件级 capture 监听先吃掉 Escape；此处兜底同守卫，确保先关面板再退编辑
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null && recIdx === null) {
               e.preventDefault();
-              setEditing(false);
+              exitEdit();
             }
           }}
         >
           {edits.map((d, i) => {
             const off = removed.has(i);
+            const anchorOffset = anchorOffsetOf(d.start);
             return (
             <div key={i} className={`copilot-edit-row${off ? " removed" : ""}`}>
               <div className="copilot-edit-titleline">
@@ -483,7 +499,7 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   value={d.title}
                   maxLength={TITLE_MAX_LEN}
                   placeholder="标题"
-                  onChange={(e) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))}
+                  onChange={(e) => patchEdit(i, { title: e.target.value })}
                 />
                 <button
                   type="button"
@@ -502,72 +518,63 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes || undefined}
+                  priority={prioLabelOf(d.priority)}
+                  onPickDuration={(p) => patchEdit(i, { minutes: p.minutes })}
+                  onPickPriority={(pl) => patchEdit(i, { priority: PRIO_NUM[pl] })}
+                />
+              )}
+              {proposal.kind === "schedule" && (
+                <div className="inbox-todo-time-row">
+                  <RecurrenceTrigger
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffset}
+                    open={recIdx === i}
+                    onToggle={() => {
+                      setRecIdx(recIdx === i ? null : i);
+                      setWhenIdx(null);
+                    }}
+                  />
                   <WhenPicker
                     value={d.start}
-                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
+                    allowClear={false}
+                    onChange={(v) => patchEdit(i, { start: v })}
                     open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRecIdx(null);
+                    }}
+                  />
+                  <RecurrencePanel
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffset}
+                    open={recIdx === i}
+                    onClose={() => setRecIdx(null)}
+                    onChange={(next) => patchEdit(i, { recurrence: next })}
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
-                      }
-                    >
-                      入收件箱
-                    </button>
-                  )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
+              {proposal.kind === "split" && (
+                <div className="inbox-todo-time-row copilot-edit-when-row">
+                  <WhenPicker
+                    value={d.start}
+                    placeholder="暂入收件箱 · 选择时间"
+                    onChange={(v) => patchEdit(i, { start: v })}
+                    open={whenIdx === i}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRecIdx(null);
+                    }}
+                  />
                 </div>
-              </div>
               )}
             </div>
             );
           })}
           <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={exitEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
@@ -891,6 +898,17 @@ const badgeText = (outcome: string | null) =>
           ? "已忽略"
           : "已过期";
 
+// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移，口径同数据源页）：
+// 切频率与「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
+const anchorOffsetOf = (start: string | undefined): number | undefined => {
+  if (!start) return undefined;
+  const d = new Date(`${start.slice(0, 10)}T00:00`);
+  if (Number.isNaN(d.getTime())) return undefined;
+  const t0 = new Date();
+  t0.setHours(0, 0, 0, 0);
+  return Math.round((d.getTime() - t0.getTime()) / 86400000);
+};
+
 // 会前准备卡条目（payload.meetings，2026-10-20 增）：后端 LLM 只回 task_id/
 // headline/checklist，title/start 由 graph 入口回填展示字段
 type PrepMeeting = {
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1669,10 +1669,11 @@
   position: relative;
 }
 
-/* 任务属性 + 时间属性两行容器（2026-11-11 布局对齐批）：复用收件箱
-   inbox-todo-attr-row / inbox-todo-time-row 两列 grid 类族（InboxPanel.css
-   全局加载）——耗时｜优先级一行、重复｜日期一行；WhenPicker 面板的
-   `.inbox-todo-time-row > .inbox-todo-when-panel` 整行规则天然命中 */
+/* 任务属性 + 时间属性两行容器（2026-11-11 布局对齐批；2026-12-22 全站网格收口批）：
+   复用收件箱 inbox-todo-attr-row / inbox-todo-time-row 两列 grid 类族（InboxPanel.css
+   全局加载）——耗时｜优先级一行、重复｜日期一行；WhenPicker / 重复面板的
+   `.inbox-todo-time-row > *-panel` 整行规则天然命中；重复药丸与面板走共享
+   RecurrenceTrigger / RecurrencePanel（私有描边条及其高度/样式定义退役） */
 .schedule-detail-attrs {
   margin-top: 10px;
   display: flex;
@@ -1680,6 +1681,14 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22）：耗时与时间两控件隐藏后属性行只剩优先级、时间行只剩重复，
+   两行轨道切单列铺满——消除半栏悬空；三级选择器压过 widget.css 的
+   `.widget-shell .inbox-todo-*-row` 二级双列覆盖（桌面小部件详情弹层同口径） */
+.schedule-detail-attrs.all-day .inbox-todo-attr-row,
+.schedule-detail-attrs.all-day .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,165 +1933,6 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
-/* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
-.schedule-detail-repeat-panel {
-  margin-top: 6px;
-  padding: 4px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-}
-
-.schedule-detail-repeat-option {
-  display: flex;
-  align-items: center;
-  gap: 8px;
-  width: 100%;
-  padding: 5px 8px;
-  border: none;
-  border-radius: 6px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  color: var(--text-secondary);
-  text-align: left;
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-option:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-option.on {
-  color: var(--text-primary);
-}
-
-/* radio 圆点：14px 空心圈，选中时 accent 外圈 + 6px 实心内点 */
-.schedule-detail-repeat-dot {
-  width: 14px;
-  height: 14px;
-  flex-shrink: 0;
-  border: 1.5px solid var(--border);
-  border-radius: 50%;
-  position: relative;
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot {
-  border-color: var(--accent);
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot::after {
-  content: "";
-  position: absolute;
-  top: 50%;
-  left: 50%;
-  width: 6px;
-  height: 6px;
-  border-radius: 50%;
-  background: var(--accent);
-  transform: translate(-50%, -50%);
-}
-
-/* 星期几多选圆钮行：margin-left 22px 与频率文案左对齐（圆点 14 + gap 8） */
-.schedule-detail-repeat-weekdays {
-  display: flex;
-  gap: 4px;
-  margin: 2px 0 6px 22px;
-}
-
-.schedule-detail-repeat-weekday {
-  width: 26px;
-  height: 26px;
-  padding: 0;
-  border: 1px solid var(--border);
-  border-radius: 50%;
-  background: transparent;
-  font-family: inherit;
-  font-size: 11.5px;
-  color: var(--text-secondary);
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    border-color 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-weekday:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-weekday.on {
-  border-color: var(--accent);
-  color: var(--accent);
-  background: var(--accent-softer);
-}
-
 /* —— 日程视图（2026-11-06 批 C；2026-11-09 布局重排）：viewedDate 起 14 天按日分组。
    自适应日卡网格铺满中栏（窄 1 列 / 宽自动多列，与月视图网格语言协调）；今天卡横跨
    整行作视觉锚；空日轻量化为透明虚线单行条；项目标签所有日卡常显（可压缩让位）。
@@ -2565,9 +2415,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
-.schedule-detail-repeat-option:focus-visible,
-.schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
 .schedule-detail-delete:focus-visible,
 .schedule-detail-apply-action:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -36,13 +36,9 @@ import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
   PRIORITY_COLORS,
-  RECURRENCE_FREQ_OPTIONS,
-  RECURRENCE_WEEKDAY_LABELS,
   occursOn,
   recurrenceText,
-  setRecurrenceFreq,
   TITLE_MAX_LEN,
-  toggleWeekday,
   type Project,
   type ScheduledTask,
   type Task,
@@ -75,6 +71,7 @@ import { DURATION_PRESETS } from "./InboxPanel";
 import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
 import SubtaskList from "./SubtaskList";
+import { RecurrencePanel, RecurrenceTrigger } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import "./ScheduleCanvas.css";
 
@@ -3908,11 +3905,13 @@ function ScheduleCanvas({
               }
             />
           </div>
-          {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
-              attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
-              （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
+          {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批；2026-12-22 全站网格
+              收口批）：复用收件箱 attr-row / time-row 类族两列 grid——耗时｜优先级
+              一行、重复｜日期一行（与收件箱编辑区同构）；重复药丸与面板改为共享
+              RecurrenceTrigger / RecurrencePanel（私有描边条退役）；全天日程挂
+              all-day 修饰类切单列铺满（隐藏耗时与时间后优先级/重复不留半栏空位）；
+              改期确认钮在 footer 操作行；重复面板/日期面板展开占满整行 */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
             <div className="inbox-todo-attr-row">
               {!detailTask.allDay && (
                 <div className="inbox-pill-group">
@@ -3970,53 +3969,25 @@ function ScheduleCanvas({
               </div>
             </div>
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
+              {/* 重复规则药丸（共享 RecurrenceTrigger）：改的是系列字段——
                   "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
                   单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
@@ -4033,95 +4004,39 @@ function ScheduleCanvas({
                   }}
                 />
               )}
+              {/* 重复面板（共享 RecurrencePanel，radio 频率档 + weekly 星期几多选圆钮）：
+                  time-row 顶层轨道项占满整行；点外 / Esc 收起 */}
+              {!detailTask.isException && (
+                <RecurrencePanel
+                  recurrence={detailTask.recurrence}
+                  anchorOffset={detailTask.dateOffset}
+                  open={recurrenceOpen}
+                  onClose={() => setRecurrenceOpen(false)}
+                  onChange={(next) => {
+                    // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
+                    // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
+                    //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
+                    // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
+                    //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
+                    // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
+                    // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
+                    if (!next) {
+                      if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
+                      onUpdateTask(
+                        detailTask.id,
+                        { recurrence: undefined },
+                        {
+                          mode: "following",
+                          date: dateKeyOfOffset(detail.offset),
+                        },
+                      );
+                      return;
+                    }
+                    onUpdateTask(detailTask.id, { recurrence: next });
+                  }}
+                />
+              )}
             </div>
-            {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开 */}
-            {recurrenceOpen && !detailTask.isException && (
-              <div className="schedule-detail-repeat-panel">
-                {RECURRENCE_FREQ_OPTIONS.map((opt) => {
-                  const active = detailTask.recurrence
-                    ? detailTask.recurrence.freq === opt.value
-                    : opt.value === "none";
-                  // 当前生效的 weekly 规则（仅在 weekly 档且已选中 weekly 时存在）：
-                  // 提前收窄为 const，圆钮回调闭包里的 weekdays 访问才有类型保障
-                  const weeklyRule =
-                    opt.value === "weekly" &&
-                    detailTask.recurrence?.freq === "weekly"
-                      ? detailTask.recurrence
-                      : undefined;
-                  return (
-                    <div key={opt.value}>
-                      <button
-                        type="button"
-                        className={`schedule-detail-repeat-option${active ? " on" : ""}`}
-                        onClick={() => {
-                          // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
-                          // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
-                          //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
-                          // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
-                          //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
-                          // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
-                          // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
-                          if (opt.value === "none") {
-                            if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
-                            onUpdateTask(
-                              detailTask.id,
-                              { recurrence: undefined },
-                              {
-                                mode: "following",
-                                date: dateKeyOfOffset(detail.offset),
-                              },
-                            );
-                            return;
-                          }
-                          onUpdateTask(detailTask.id, {
-                            recurrence: setRecurrenceFreq(
-                              detailTask.recurrence,
-                              opt.value,
-                              detailTask.dateOffset,
-                            ),
-                          });
-                        }}
-                      >
-                        <i className="schedule-detail-repeat-dot" />
-                        {opt.label}
-                      </button>
-                      {weeklyRule && (
-                        <div className="schedule-detail-repeat-weekdays">
-                          {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
-                            const n = i + 1;
-                            return (
-                              <button
-                                key={n}
-                                type="button"
-                                className={`schedule-detail-repeat-weekday${
-                                  weeklyRule.weekdays.includes(n) ? " on" : ""
-                                }`}
-                                onClick={() => {
-                                  // 最后一个星期不可取消（toggleWeekday 返 null 忽略）
-                                  const next = toggleWeekday(
-                                    weeklyRule.weekdays,
-                                    n,
-                                  );
-                                  if (next)
-                                    onUpdateTask(detailTask.id, {
-                                      recurrence: {
-                                        freq: "weekly",
-                                        weekdays: next,
-                                      },
-                                    });
-                                }}
-                              >
-                                {label}
-                              </button>
-                            );
-                          })}
-                        </div>
-                      )}
-                    </div>
-                  );
-                })}
-              </div>
-            )}
           </div>
           {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
               已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -14,6 +14,9 @@
 // 用户定稿「面板只负责选，确认一个入口」；WhenTimePicker 同步改受控草稿模式
 // （value/onChange，展开时装载当前执行时刻，点时/分写草稿、改期钮提交——与
 // 单次卡改期钮同为确认语义）。
+// 2026-12-22 全站网格收口批：两个向后兼容可选属性——allowClear（默认开）控制面板
+// 内「清除」钮是否渲染（排期草案关闭：确认时静默回退原时间，清除即误导）；
+// placeholder（默认「选择时间」）空值占位文案（拆解草案「暂入收件箱 · 选择时间」）。
 import { useEffect, useRef, useState } from "react";
 import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
 
@@ -133,6 +136,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +147,10 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮是否渲染（必填时间的消费方关闭）
+  allowClear?: boolean;
+  // 空值占位文案（消费方借此传达留空去向）
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -196,7 +205,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +252,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear 关闭时不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
diff --git a/src/lib/ai.test.ts b/src/lib/ai.test.ts
new file mode 100644
--- /dev/null
+++ b/src/lib/ai.test.ts
@@ -0,0 +1,74 @@
+import { describe, expect, it } from "vitest";
+import type { Recurrence } from "../data/tasks";
+import { buildDraftEntry, prioLabelOf, PRIO_NUM, type DraftEdit } from "./ai";
+
+// 草案编辑态 → 结算 entry 的确定性映射（2026-12-22 全站网格收口批）
+const edit = (over: Partial<DraftEdit> = {}): DraftEdit => ({
+  title: "草案标题",
+  minutes: 30,
+  priority: 2,
+  start: "2026-12-23T09:00",
+  recurrence: undefined,
+  ...over,
+});
+
+describe("buildDraftEntry", () => {
+  it("hardtask 只带标题（无耗时/优先级/时间）", () => {
+    expect(buildDraftEntry("hardtask", edit({ title: "  改后步骤  " }), { title: "原步骤" })).toEqual({
+      title: "改后步骤",
+    });
+  });
+
+  it("inbox / minutes 单行耗时｜优先级：空标题与 0 档位回落原值，无 start / recurrence_rule", () => {
+    const entry = buildDraftEntry("inbox", edit({ title: "   ", minutes: 0, priority: 1 }), {
+      title: "原条目",
+      duration: 45,
+      priority: 3,
+    });
+    expect(entry).toEqual({ title: "原条目", duration: 45, priority: 1 });
+    expect(buildDraftEntry("minutes", edit(), { title: "行动项" })).not.toHaveProperty("start");
+  });
+
+  it("split：留空时间透传 null（暂入收件箱），选了时间补秒", () => {
+    expect(buildDraftEntry("split", edit({ start: "" }), { title: "块" })).toMatchObject({ start: null });
+    expect(buildDraftEntry("split", edit(), { title: "块" })).toMatchObject({ start: "2026-12-23T09:00:00" });
+  });
+
+  it("schedule：空时间回落原时间（时间面板已关清除的兜底）", () => {
+    expect(buildDraftEntry("schedule", edit({ start: "" }), { title: "x", start: "2026-12-24T10:00:00" })).toMatchObject({
+      start: "2026-12-24T10:00:00",
+    });
+  });
+
+  it("schedule：重复规则未改动不透传 recurrence_rule（不覆盖已有收件箱任务原始字段）", () => {
+    const weekly: Recurrence = { freq: "weekly", weekdays: [1, 3] };
+    const unchanged = buildDraftEntry("schedule", edit({ recurrence: { freq: "weekly", weekdays: [3, 1] } }), {
+      title: "x",
+      recurrence: weekly,
+    });
+    expect(unchanged).not.toHaveProperty("recurrence_rule");
+    expect(buildDraftEntry("schedule", edit(), { title: "x" })).not.toHaveProperty("recurrence_rule");
+  });
+
+  it("schedule：重复规则实际改动才透传序列化后的 recurrence_rule（含清空 = null）", () => {
+    const daily: Recurrence = { freq: "daily" };
+    expect(buildDraftEntry("schedule", edit({ recurrence: daily }), { title: "x" })).toMatchObject({
+      recurrence_rule: "FREQ=DAILY",
+    });
+    expect(
+      buildDraftEntry("schedule", edit(), { title: "x", recurrence: { freq: "weekly", weekdays: [2] } }),
+    ).toMatchObject({ recurrence_rule: null });
+  });
+
+  it("超长标题截断到 TITLE_MAX_LEN", () => {
+    const long = "一二三四五六七八九十".repeat(5);
+    expect(buildDraftEntry("inbox", edit({ title: long }), { title: "x" }).title).toHaveLength(30);
+  });
+
+  it("优先级 number ↔ 色表键互逆", () => {
+    expect(prioLabelOf(1)).toBe("high");
+    expect(prioLabelOf(3)).toBe("low");
+    expect(prioLabelOf(2)).toBe("medium");
+    expect(PRIO_NUM).toEqual({ high: 1, medium: 2, low: 3 });
+  });
+});
diff --git a/src/lib/ai.ts b/src/lib/ai.ts
--- a/src/lib/ai.ts
+++ b/src/lib/ai.ts
@@ -5,7 +5,8 @@
 // routers/ai_coach.py 模块头：": connected" 注释行 + "data: {json}\n\n" 帧）。
 import { API_BASE, ApiTask, epochDayOf, getJson, request } from "./api";
 import { streamSsePost } from "./sse";
-import type { Recurrence } from "../data/tasks";
+import { toRrule } from "./rrule";
+import { TITLE_MAX_LEN, type Recurrence, type Task } from "../data/tasks";
 
 // —— 会话历史（GET /messages，时间正序）——
 export type AiMessage = {
@@ -206,6 +207,46 @@ export const entryHasSource = (p: AiProposal, idx: number): boolean =>
         (e) => e.idx === idx,
       );
 
+// —— 草案编辑态 → 结算 entry（CopilotPanel 编辑区单源，2026-12-22 全站网格收口批）——
+// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键（TaskAttrRow 适配）
+export const prioLabelOf = (n: number): Task["priority"] => (n === 1 ? "high" : n === 3 ? "low" : "medium");
+export const PRIO_NUM = { high: 1, medium: 2, low: 3 } as const;
+
+// 编辑草稿行（edits[i]）与对应原始条目（editSource[i]）
+export type DraftEdit = {
+  title: string;
+  minutes: number; // 0 = 未选档 → 回落原值
+  priority: number;
+  start: string; // WhenPicker 值 "YYYY-MM-DDTHH:mm"，空 = 未选
+  recurrence: Recurrence | undefined;
+};
+export type DraftEditSource = {
+  title: string;
+  duration?: number | null;
+  priority?: number | null;
+  start?: string | null;
+  recurrence?: Recurrence | null;
+};
+
+// 确定性映射：标题空回落原值并截断；hardtask 纯标题；其余带 duration/priority；
+// schedule 的 start 空回落原时间（时间面板已关清除，正常不可达）；split 的 start
+// 空 = 暂入收件箱（透传 null）；schedule 仅在重复规则相对原值实际变化时才透传
+// recurrence_rule——不透传即不动已有收件箱任务的原始字段（系列任务改规则会被后端 422）
+export function buildDraftEntry(kind: AiProposal["kind"], d: DraftEdit, it: DraftEditSource): Record<string, unknown> {
+  const base = { title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN) };
+  if (kind === "hardtask") return base;
+  const next = { ...base, duration: d.minutes || it.duration, priority: d.priority };
+  if (kind === "schedule") {
+    const changed = toRrule(d.recurrence) !== toRrule(it.recurrence ?? undefined);
+    return {
+      ...next,
+      start: d.start ? `${d.start}:00` : it.start,
+      ...(changed ? { recurrence_rule: toRrule(d.recurrence) } : {}),
+    };
+  }
+  return kind === "split" ? { ...next, start: d.start ? `${d.start}:00` : null } : next;
+}
+
 export type StructuredAnchor = {
   weekday?: number | null;
   workdays?: boolean;
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -1791,7 +1791,9 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
+              {/* 全天日程挂 all-day 修饰类：隐藏耗时与时间后属性行/时间行切单列铺满
+                  （规则在 ScheduleCanvas.css，与主窗日历详情浮层同源） */}
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
                 <div className="inbox-todo-attr-row">
                   {!detailTask.allDay && (
                     <div className="inbox-pill-group" role="group" aria-label="耗时">

```

---

### run-07
改动统计：(none)
探针：lint=0 tsc=0；单测 91 通过 / 0 失败；冒烟退出码 1；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:edit-grid": "node scripts/smoke-proposal-edit-grid.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-proposal-edit-grid.mjs b/scripts/smoke-proposal-edit-grid.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-proposal-edit-grid.mjs
@@ -0,0 +1,542 @@
+/**
+ * 日程助手草案编辑区 + 日历详情浮层参数区布局统一端到端冒烟（2026-12-22 对齐批）：
+ *   隔离 CLARA_DATA_DIR 后端（草案经 services.ai_data 直插隔离库，零 LLM）+ Vite 前端
+ *   + Playwright Chromium
+ *
+ * 覆盖外部可观察面：
+ *   1. schedule 草案编辑态：耗时｜优先级 + 重复｜时间 2×2 等宽网格列对齐、无「入收件箱」钮、
+ *      时间面板无「清除」钮、面板互斥（时间 / 重复 / 跨行）、Esc 先收面板再退编辑、
+ *      改重复规则确认后写入任务 recurrence_rule，未动条目不覆盖
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与上行齐平、面板内「清除」后
+ *      占位「暂入收件箱 · 选择时间」、确认后该拆解任务块落收件箱（start 空）
+ *   3. inbox / minutes 草案编辑态：单行等宽两列 耗时｜优先级，无时间 / 重复行
+ *   4. 日历详情浮层：重复药丸与时间药丸等高同底无边、两行列对齐、面板互斥；
+ *      全天日程两行单列铺满
+ *
+ * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 8000/1420 端口空闲）：
+ *   npm run smoke:edit-grid
+ */
+/* global console, getComputedStyle, process, fetch, setTimeout */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_PORT = 8000;
+const VITE_PORT = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+const APP_URL = `http://127.0.0.1:${VITE_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+const pad = (n) => String(n).padStart(2, "0");
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+function isoDateOffset(days, hm = "09:00") {
+  const d = new Date();
+  d.setDate(d.getDate() + days);
+  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hm}:00`;
+}
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+/** 草案直插隔离库（零 LLM）：每条 = 一行 proposals + 一条挂锚 assistant 消息。 */
+const SEED_PY = `
+import json, sys
+from database import SessionLocal
+from services import ai_data
+spec = json.load(open(sys.argv[1], encoding="utf-8"))
+db = SessionLocal()
+try:
+    for p in spec:
+        row = ai_data.create_proposal(db, kind=p["kind"], payload=p["payload"])
+        ai_data.append_message(db, role="assistant", content=p["text"], proposal_id=row.id)
+finally:
+    db.close()
+`;
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+/** 读取元素 computed grid 轨道（"313px 313px" → ["313px", "313px"]）。 */
+const gridTracks = (locator) =>
+  locator.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean));
+
+/** 两组轨道逐列几何相等（亚像素容差 0.5px——Chromium 轨道值可差 0.016px）。 */
+const sameTracks = (a, b) =>
+  a.length === b.length && a.every((t, i) => Math.abs(parseFloat(t) - parseFloat(b[i])) <= 0.5);
+
+/** 轨道两两等宽（2×2 网格的两列）。 */
+const equalWidths = (tracks) => tracks.length === 2 && sameTracks(tracks, [tracks[1], tracks[0]]);
+
+async function near(a, b, tol, msg) {
+  assert(a !== null && b !== null, `${msg}：取不到几何信息`);
+  assert(Math.abs(a - b) <= tol, `${msg}：${a} vs ${b}（容差 ${tol}）`);
+}
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-edit-grid-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer();
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let passed = false;
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: path.join(REPO, "backend"),
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { default_view: "day" });
+    console.log(`[1/5] 隔离后端就绪，数据目录：${tmpDir}`);
+
+    // 日历详情用任务：常规日程 + 全天日程；split 草案需原任务在场
+    await apiJson("POST", "/api/tasks", {
+      title: "周例会",
+      start_time: isoDateOffset(0, "14:00"),
+      end_time: isoDateOffset(0, "15:00"),
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "全天团建",
+      all_day: true,
+      start_time: isoDateOffset(0, "00:00"),
+    });
+    const source = await apiJson("POST", "/api/tasks", {
+      title: "年度规划源任务",
+      duration_mins: 180,
+      start_time: isoDateOffset(1, "09:00"),
+      end_time: isoDateOffset(1, "12:00"),
+    });
+
+    const specPath = path.join(tmpDir, "seed.json");
+    fs.writeFileSync(
+      specPath,
+      JSON.stringify([
+        {
+          kind: "schedule",
+          text: "已按你的偏好排出两段：",
+          payload: {
+            draft_plan: [
+              { task_id: null, title: "周会准备", start: isoDateOffset(1, "09:00"), duration: 30, priority: 2 },
+              { task_id: null, title: "客户回访", start: isoDateOffset(1, "10:30"), duration: 60, priority: 3 },
+            ],
+          },
+        },
+        {
+          kind: "split",
+          text: "已把大任务拆成三块：",
+          payload: {
+            source_task_id: source.id,
+            source_title: "年度规划源任务",
+            source_duration: 180,
+            source_start: isoDateOffset(1, "09:00"),
+            items: [
+              { title: "拆解·资料整理", duration: 60, start: isoDateOffset(1, "13:00"), priority: 2 },
+              { title: "拆解·方案撰写", duration: 60, start: isoDateOffset(2, "09:00"), priority: 2 },
+              { title: "拆解·终稿复核", duration: 60, start: isoDateOffset(2, "10:30"), priority: 2 },
+            ],
+          },
+        },
+        {
+          kind: "inbox",
+          text: "从笔记中提炼出两条待办：",
+          payload: {
+            items: [
+              { title: "整理会议纪要", duration: 30, priority: 2 },
+              { title: "预约体检", duration: null, priority: 3 },
+            ],
+          },
+        },
+        {
+          kind: "minutes",
+          text: "本周例会的行动项：",
+          payload: {
+            meeting_title: "周例会",
+            items: [{ title: "同步排期结论", duration: 15, priority: 1 }],
+          },
+        },
+      ]),
+      "utf8",
+    );
+    // 经 -c 执行：sys.path[0] 落 cwd（backend/）才能 import database / services
+    const seeded = spawnSync(pythonExe, ["-c", SEED_PY, specPath], {
+      cwd: path.join(REPO, "backend"),
+      env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+      encoding: "utf8",
+    });
+    assert(seeded.status === 0, `草案直插失败：${seeded.stderr}`);
+    console.log("[2/5] 四类草案（schedule / split / inbox / minutes）已直插隔离库");
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
+      { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(APP_URL, 25000, viteTail);
+    console.log("[3/5] Vite 前端已就绪，启动 Playwright Chromium");
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    const page = await context.newPage();
+    const pageErrors = [];
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+
+    await page.goto(APP_URL, { waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
+    const panel = page.getByRole("region", { name: "日程助手" });
+    const expand = page.locator(".schedule-expand-btn");
+    if ((await expand.count()) > 0 && (await expand.first().isVisible())) {
+      await expand.first().click();
+    }
+    await panel.waitFor({ state: "visible", timeout: 10_000 });
+    const cardOf = (kindLabel) =>
+      panel.locator(".copilot-proposal").filter({ has: page.locator(".copilot-proposal-kind", { hasText: kindLabel }) }).first();
+    const enterEdit = async (kindLabel) => {
+      const card = cardOf(kindLabel);
+      await card.getByRole("button", { name: "编辑" }).click();
+      const edit = card.locator(".copilot-edit");
+      await edit.waitFor({ state: "visible", timeout: 5000 });
+      return { card, edit };
+    };
+
+    // —— schedule 草案编辑态：2×2 等宽网格 / 无入收件箱钮 / 时间面板无清除 / Esc 两段 ——
+    {
+      const { edit } = await enterEdit("排期草案");
+      assert((await edit.getByRole("button", { name: "入收件箱" }).count()) === 0, "schedule 编辑区不应有「入收件箱」钮");
+      const rows = edit.locator(".copilot-edit-row");
+      assert((await rows.count()) === 2, `schedule 编辑条目数期望 2，实际=${await rows.count()}`);
+      for (let i = 0; i < 2; i++) {
+        const row = rows.nth(i);
+        const attrTracks = await gridTracks(row.locator(".inbox-todo-attr-row"));
+        const timeTracks = await gridTracks(row.locator(".inbox-todo-time-row"));
+        assert(attrTracks.length === 2 && timeTracks.length === 2, `第 ${i + 1} 行应为等宽两列：attr=${attrTracks} time=${timeTracks}`);
+        assert(sameTracks(attrTracks, timeTracks), `第 ${i + 1} 行上下行列边界不一致：${attrTracks} vs ${timeTracks}`);
+        assert(equalWidths(attrTracks), `第 ${i + 1} 行两列不等宽：${attrTracks}`);
+        // 列边界几何对齐：重复药丸左缘 = 耗时组左缘；时间药丸左缘 = 优先级组左缘
+        const attrPills = row.locator(".inbox-todo-attr-row > .inbox-pill-group");
+        await near(
+          (await row.locator(".inbox-todo-repeat-setting").boundingBox())?.x,
+          (await attrPills.nth(0).boundingBox())?.x,
+          1,
+          `第 ${i + 1} 行左列起点未对齐`,
+        );
+        await near(
+          (await row.locator(".inbox-todo-when").boundingBox())?.x,
+          (await attrPills.nth(1).boundingBox())?.x,
+          1,
+          `第 ${i + 1} 行右列起点未对齐`,
+        );
+      }
+      // 多条目共享列边界（两行右列起点相同）
+      await near(
+        (await rows.nth(0).locator(".inbox-todo-when").boundingBox())?.x,
+        (await rows.nth(1).locator(".inbox-todo-when").boundingBox())?.x,
+        1,
+        "多条目之间列边界错位",
+      );
+      // 时间面板：无「清除」钮
+      const row0 = rows.nth(0);
+      await row0.locator(".inbox-todo-when").click();
+      const whenPanel = row0.locator(".inbox-todo-when-panel");
+      await whenPanel.waitFor({ state: "visible", timeout: 3000 });
+      assert((await whenPanel.getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应渲染「清除」钮");
+      // Esc：先收面板、编辑态保留
+      await page.keyboard.press("Escape");
+      await whenPanel.waitFor({ state: "hidden", timeout: 3000 });
+      assert((await edit.isVisible()), "Esc 收起时间面板后编辑态不应退出");
+      // Esc：面板全关后再按才退出编辑
+      await page.keyboard.press("Escape");
+      await edit.waitFor({ state: "hidden", timeout: 3000 });
+      console.log("  · schedule 编辑区 2×2 等宽网格 / 无入收件箱钮 / 无清除钮 / Esc 两段守卫 ✓");
+    }
+    {
+      const { edit } = await enterEdit("排期草案");
+      const rows = edit.locator(".copilot-edit-row");
+      const row0 = rows.nth(0);
+      // 重复面板与时间面板互斥
+      await row0.locator(".inbox-todo-repeat-bar").click();
+      const repeatPanel = row0.locator(".inbox-todo-repeat-panel");
+      await repeatPanel.waitFor({ state: "visible", timeout: 3000 });
+      await row0.locator(".inbox-todo-when").click();
+      await row0.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+      assert((await edit.locator(".inbox-todo-repeat-panel").count()) === 0, "打开时间面板应同时关闭重复面板");
+      // 跨行互斥：开第二行时间面板，第一行的收起
+      await rows.nth(1).locator(".inbox-todo-when").click();
+      await rows.nth(1).locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+      assert((await edit.locator(".inbox-todo-when-panel").count()) === 1, "同一编辑区应至多一个时间面板展开");
+      await page.keyboard.press("Escape");
+      await rows.nth(1).locator(".inbox-todo-when-panel").waitFor({ state: "hidden", timeout: 3000 });
+      // 改重复规则：每天 → 确认后写入；第二条未动 → 不覆盖
+      await row0.locator(".inbox-todo-repeat-bar").click();
+      await repeatPanel.waitFor({ state: "visible", timeout: 3000 });
+      await repeatPanel.locator(".inbox-todo-repeat-option", { hasText: "每天" }).click();
+      assert(((await row0.locator(".inbox-todo-repeat-bar-value").textContent()) || "").includes("每天"), "重复药丸未反映「每天」");
+      // 先收面板再确认（面板点外即收会让操作行上移，直接点确认钮会被布局位移吞掉点击）
+      await page.keyboard.press("Escape");
+      await repeatPanel.waitFor({ state: "hidden", timeout: 3000 });
+      assert(await edit.isVisible(), "收起重复面板后编辑态不应退出");
+      await edit.getByRole("button", { name: "确认采纳" }).click();
+      await edit.waitFor({ state: "hidden", timeout: 8000 });
+      await page.waitForFunction(
+        async (baseUrl) => {
+          const list = await (await fetch(`${baseUrl}/api/tasks`)).json();
+          return list.some((t) => t.title === "周会准备") && list.some((t) => t.title === "客户回访");
+        },
+        BACKEND_URL,
+        { timeout: 8000 },
+      );
+      const tasks = await apiJson("GET", "/api/tasks");
+      const prepared = tasks.find((t) => t.title === "周会准备");
+      const visit = tasks.find((t) => t.title === "客户回访");
+      assert(prepared?.recurrence_rule === "FREQ=DAILY", `改过的重复规则未写入：${prepared?.recurrence_rule}`);
+      assert(!visit?.recurrence_rule, `未动的条目不应带重复规则：${visit?.recurrence_rule}`);
+      console.log("  · schedule 面板互斥（时间 / 重复 / 跨行）与重复规则确认落库 ✓");
+    }
+
+    // —— split 草案编辑态：时间通栏 / 清除后占位 / 确认落收件箱 ——
+    {
+      const { edit } = await enterEdit("任务拆解");
+      assert((await edit.getByRole("button", { name: "入收件箱" }).count()) === 0, "split 编辑区不应有外露「入收件箱」钮");
+      const row0 = edit.locator(".copilot-edit-row").first();
+      const timeTracks = await gridTracks(row0.locator(".inbox-todo-time-row"));
+      assert(timeTracks.length === 1, `split 时间行应单列通栏，实际轨道=${timeTracks}`);
+      const attrPills = row0.locator(".inbox-todo-attr-row > .inbox-pill-group");
+      const pillBox = await row0.locator(".inbox-todo-when").boundingBox();
+      await near(pillBox?.x, (await attrPills.nth(0).boundingBox())?.x, 1, "split 时间药丸左缘未与首行齐平");
+      const rightOf = (b) => (b ? b.x + b.width : null);
+      await near(rightOf(pillBox), rightOf(await attrPills.nth(1).boundingBox()), 1, "split 时间药丸右缘未与首行齐平");
+      // 面板内「清除」→ 占位文案
+      await row0.locator(".inbox-todo-when").click();
+      const whenPanel = row0.locator(".inbox-todo-when-panel");
+      await whenPanel.waitFor({ state: "visible", timeout: 3000 });
+      await whenPanel.getByRole("button", { name: "清除" }).click();
+      assert(
+        ((await row0.locator(".inbox-todo-when-text").textContent()) || "").includes("暂入收件箱 · 选择时间"),
+        "清除后时间药丸未显示「暂入收件箱 · 选择时间」占位",
+      );
+      await page.keyboard.press("Escape");
+      await whenPanel.waitFor({ state: "hidden", timeout: 3000 });
+      await edit.getByRole("button", { name: "确认采纳" }).click();
+      await edit.waitFor({ state: "hidden", timeout: 8000 });
+      await page.waitForFunction(
+        async (baseUrl) => (await (await fetch(`${baseUrl}/api/tasks`)).json()).some((t) => t.title === "拆解·资料整理"),
+        BACKEND_URL,
+        { timeout: 8000 },
+      );
+      const tasks = await apiJson("GET", "/api/tasks");
+      const block = tasks.find((t) => t.title === "拆解·资料整理");
+      assert(block && !block.start_time, `清空时间的拆解任务块应落收件箱（无 start_time），实际=${block?.start_time}`);
+      assert(tasks.some((t) => t.title === "拆解·方案撰写" && t.start_time), "未清空的拆解任务块应按草案时间落日历");
+      console.log("  · split 时间通栏齐平 / 面板清除占位 / 确认后落收件箱 ✓");
+    }
+
+    // —— inbox / minutes 草案编辑态：仅单行等宽两列 ——
+    for (const kindLabel of ["收件箱清单", "会后纪要"]) {
+      const { edit } = await enterEdit(kindLabel);
+      const attrRows = edit.locator(".inbox-todo-attr-row");
+      assert((await attrRows.count()) >= 1, `${kindLabel} 编辑区缺少属性行`);
+      for (let i = 0; i < (await attrRows.count()); i++) {
+        const tracks = await gridTracks(attrRows.nth(i));
+        assert(equalWidths(tracks), `${kindLabel} 第 ${i + 1} 行应为等宽两列：${tracks}`);
+      }
+      assert((await edit.locator(".inbox-todo-time-row").count()) === 0, `${kindLabel} 编辑区不应有时间 / 重复行`);
+      assert((await edit.locator(".inbox-todo-repeat-bar").count()) === 0, `${kindLabel} 编辑区不应有重复药丸`);
+      // 取消后重开编辑：面板态干净
+      await edit.getByRole("button", { name: "取消" }).click();
+      await edit.waitFor({ state: "hidden", timeout: 3000 });
+      console.log(`  · ${kindLabel} 编辑区单行等宽两列、无时间行 ✓`);
+    }
+
+    // —— 日历详情浮层：重复药丸与时间药丸等高同风格；全天单列铺满 ——
+    console.log("[4/5] 四类草案编辑态布局与交互（网格 / 占位 / 互斥 / Esc / 落库）全部通过 ✓");
+    {
+      // split 采纳后画布自动跳到首块日期（明天），两条详情用任务都在今天——先回今天
+      await page.locator(".schedule-today").click();
+      await page.locator(".timeline-event.card").filter({ hasText: "周例会" }).first().waitFor({ state: "visible", timeout: 8000 });
+      await page.locator(".timeline-event.card").filter({ hasText: "周例会" }).first().click();
+      const detail = page.locator(".schedule-detail");
+      await detail.waitFor({ state: "visible", timeout: 5000 });
+      const attrs = detail.locator(".schedule-detail-attrs");
+      assert(!(await attrs.getAttribute("class")).includes("all-day"), "常规日程不应挂全天修饰类");
+      const repeatBar = attrs.locator(".inbox-todo-repeat-bar");
+      const when = attrs.locator(".inbox-todo-when");
+      const rb = await repeatBar.boundingBox();
+      const wb = await when.boundingBox();
+      await near(rb?.height, wb?.height, 0.5, "重复药丸与时间药丸高度不等");
+      const styleOf = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
+      assert((await styleOf(repeatBar, "borderTopWidth")) === (await styleOf(when, "borderTopWidth")), "重复药丸与时间药丸边框不一致");
+      assert((await styleOf(repeatBar, "backgroundColor")) === (await styleOf(when, "backgroundColor")), "重复药丸与时间药丸底色不一致");
+      const attrPills = attrs.locator(".inbox-todo-attr-row > .inbox-pill-group");
+      await near((await attrs.locator(".inbox-todo-repeat-setting").boundingBox())?.x, (await attrPills.nth(0).boundingBox())?.x, 1, "浮层左列起点未对齐");
+      await near(wb?.x, (await attrPills.nth(1).boundingBox())?.x, 1, "浮层右列起点未对齐");
+      // 面板互斥 + Esc 只收面板
+      await repeatBar.click();
+      const repeatPanel = attrs.locator(".inbox-todo-repeat-panel");
+      await repeatPanel.waitFor({ state: "visible", timeout: 3000 });
+      await when.click();
+      await attrs.locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+      assert((await attrs.locator(".inbox-todo-repeat-panel").count()) === 0, "打开时间面板应关闭重复面板");
+      await page.keyboard.press("Escape");
+      await attrs.locator(".inbox-todo-when-panel").waitFor({ state: "hidden", timeout: 3000 });
+      assert(await detail.isVisible(), "Esc 收面板不应关闭浮层");
+      await page.keyboard.press("Escape");
+      await detail.waitFor({ state: "hidden", timeout: 3000 });
+      console.log("  · 日历详情浮层重复 / 时间药丸等高同风格、面板互斥 ✓");
+
+      await page.locator(".timeline-event.card.allday").filter({ hasText: "全天团建" }).first().click();
+      await detail.waitFor({ state: "visible", timeout: 5000 });
+      const alldayAttrs = detail.locator(".schedule-detail-attrs.all-day");
+      await alldayAttrs.waitFor({ state: "visible", timeout: 3000 });
+      assert((await alldayAttrs.locator(".inbox-todo-attr-row > .inbox-pill-group").count()) === 1, "全天日程应只剩优先级药丸");
+      assert((await alldayAttrs.locator(".inbox-todo-when").count()) === 0, "全天日程不应有时间药丸");
+      for (const sel of [".inbox-todo-attr-row", ".inbox-todo-time-row"]) {
+        const tracks = await gridTracks(alldayAttrs.locator(sel));
+        assert(tracks.length === 1, `全天日程 ${sel} 应单列铺满，实际轨道=${tracks}`);
+      }
+      const attrBox = await alldayAttrs.locator(".inbox-todo-attr-row").boundingBox();
+      const timeBox = await alldayAttrs.locator(".inbox-todo-time-row").boundingBox();
+      await near((await alldayAttrs.locator(".inbox-todo-attr-row > .inbox-pill-group").boundingBox())?.width, attrBox?.width, 1, "全天优先级药丸未铺满整行");
+      await near((await alldayAttrs.locator(".inbox-todo-repeat-bar").boundingBox())?.width, timeBox?.width, 1, "全天重复药丸未铺满整行");
+      console.log("  · 全天日程详情浮层两行单列铺满 ✓");
+    }
+
+    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
+    passed = true;
+    console.log("[5/5] 草案编辑区与日历详情参数区布局统一全部通过 ✓");
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error("E2E 冒烟失败：", err);
+  process.exit(1);
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -547,15 +547,10 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
-}
+/* 参数区（2026-12-22 统一批）：耗时｜优先级属性行与重复｜时间行直接复用
+   InboxPanel.css 的 inbox-todo-attr-row / inbox-todo-time-row 两列 grid 类族
+   （与收件箱 / 数据源页同一模板，列边界数学对齐），本文件零本地副本；
+   split 草案的时间行加 .single 修饰通栏（规则在 InboxPanel.css） */
 
 .copilot-edit-actions {
   display: flex;
@@ -733,12 +728,6 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-}
-
 .copilot-split-fallback-hint {
   display: flex;
   align-items: center;
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,7 +1,7 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
@@ -30,13 +30,16 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { type Recurrence, TITLE_MAX_LEN, type Task } from "../data/tasks";
+// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22 参数区
+// 统一为收件箱 / 数据源页 2×2 等宽网格）：耗时｜优先级属性行、重复触发药丸 +
+// 展开面板、时间药丸全部复用共享 TaskEditControls / WhenPicker，网格轨道复用
+// inbox-todo-attr-row / inbox-todo-time-row 类族（InboxPanel.css 单源）
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import { RecurrencePanel, RecurrenceTrigger, TaskAttrRow } from "./TaskEditControls";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
+import { toRrule } from "../lib/rrule";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
 import "./CopilotPanel.css";
 
@@ -103,6 +106,22 @@ const REPORT_KINDS = new Set(["preflight", "brief", "prep"]);
 // 条目确认卡（2026-11-11 三件套统一批；2026-12-12 增 split 替换式拆解草案卡）
 const EDITABLE_KINDS = new Set(["schedule", "split", "inbox", "hardtask", "minutes"]);
 
+// 条目优先级存数字（1 高 2 中 3 低，口径同 TaskCreateBody）；共享 TaskAttrRow 吃
+// Task["priority"] 字面量——按下标互转（序同 PRIORITY_COLORS 键序）
+const PRIORITY_KEYS: Task["priority"][] = ["high", "medium", "low"];
+
+// 排期草案条目 start（"YYYY-MM-DDTHH:mm:00"）→ 距今天数（重复规则锚点：weekly 默认
+// 星期几 / monthly 文案取日）；UTC 日差避免本地时区/DST 干扰，无 start 不给锚点
+const anchorOffsetOf = (start: string): number | undefined => {
+  if (!start) return undefined;
+  const [y, m, d] = start.slice(0, 10).split("-").map(Number);
+  if (!y || !m || !d) return undefined;
+  const now = new Date();
+  return Math.round(
+    (Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000,
+  );
+};
+
 // 拆解草案卡快捷重算胶囊（long-task-split 票 04）
 const SPLIT_QUICK_PILLS: { mode: SplitMode; label: string }[] = [
   { mode: "compact_today", label: "集中今天" },
@@ -129,14 +148,18 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [traceOpen, setTraceOpen] = useState(false);
   // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
   // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
-  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
+  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）；
+  // recurrence 装载条目原始规则对象引用（2026-12-22）——未动即同引用，确认
+  // 时只在引用变化才透传 recurrence_rule，不覆盖已有收件箱任务的原始字段
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string; recurrence: Recurrence | undefined }[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
-  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
+  // 多条目时日期月历 / 重复面板各自单开，且两种面板全局互斥（同时至多一条的
+  // 任一面板展开，互斥下标记录——开其一会关另一与同卡其他行）
   const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  const [recIdx, setRecIdx] = useState<number | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -223,8 +246,9 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
     proposal.kind === "schedule" ? evidence.length > 0 : inboxItems.some((it) => it.source_ref);
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
-  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空
+  // 表示暂入收件箱；schedule 条目可带 recurrence 编辑预设）
+  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null; recurrence?: Recurrence | null }[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
@@ -238,11 +262,19 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       minutes: it.duration ?? 0,
       priority: it.priority ?? 2,
       start: (it.start ?? "").slice(0, 16),
+      recurrence: it.recurrence ?? undefined,
     })));
     setRemoved(new Set());
     setWhenIdx(openWhenIdx);
+    setRecIdx(null);
     setEditing(true);
   };
+  // 退出编辑（取消 / Esc / 确认后）：面板下标一并复位，重开编辑从干净态起步
+  const closeEdit = () => {
+    setEditing(false);
+    setWhenIdx(null);
+    setRecIdx(null);
+  };
 
   const confirmEdit = async () => {
     const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
@@ -252,13 +284,18 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
         title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
         ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
         ...(proposal.kind === "schedule"
-          ? { start: d.start ? `${d.start}:00` : it.start }
+          ? {
+              start: d.start ? `${d.start}:00` : it.start,
+              // 仅用户实际改过重复规则（引用变化）才透传——未动不传，后端对已有
+              // 任务按「overlay 无该键」保留原 recurrence_rule
+              ...(d.recurrence !== (it.recurrence ?? undefined) ? { recurrence_rule: toRrule(d.recurrence) } : {}),
+            }
           : proposal.kind === "split"
             ? { start: d.start ? `${d.start}:00` : null }
             : {}),
       } };
     });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    if (await submit(items)) closeEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -458,23 +495,31 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
         </div>
       )}
 
-      {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+      {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-11-11 三件套统一批扩到
+          四类条目卡；2026-12-22 参数区统一为收件箱 / 数据源页 2×2 等宽网格——
+          共享 TaskAttrRow / RecurrenceTrigger / RecurrencePanel / WhenPicker 复用，
+          网格轨道复用 inbox-todo-attr-row / inbox-todo-time-row 类族）：
+          schedule：耗时｜优先级 + 重复｜时间（时间面板无「清除」——时间必填）；
+          split：耗时｜优先级 + 时间通栏（留空 = 采纳后暂入收件箱，占位明示，
+          原「入收件箱」外露钮退役）；inbox / minutes：仅耗时｜优先级；
+          hardtask：纯标题。统一条目删除：标删行灰化划线可恢复，确认时整组在后端同时提交。
+          Esc 守卫：非输入法合成态且时间 / 重复面板均关闭才退出编辑（面板开着时
+          由面板自身的 Esc 监听先收面板，不冒泡到此处） */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null && recIdx === null) {
               e.preventDefault();
-              setEditing(false);
+              closeEdit();
             }
           }}
         >
           {edits.map((d, i) => {
             const off = removed.has(i);
+            const patch = (partial: Partial<(typeof edits)[number]>) =>
+              setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, ...partial } : p)));
+            const anchorOffset = anchorOffsetOf(d.start);
             return (
             <div key={i} className={`copilot-edit-row${off ? " removed" : ""}`}>
               <div className="copilot-edit-titleline">
@@ -483,7 +528,7 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   value={d.title}
                   maxLength={TITLE_MAX_LEN}
                   placeholder="标题"
-                  onChange={(e) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))}
+                  onChange={(e) => patch({ title: e.target.value })}
                 />
                 <button
                   type="button"
@@ -502,72 +547,63 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes}
+                  priority={PRIORITY_KEYS[d.priority - 1]}
+                  onPickDuration={(p) => patch({ minutes: p.minutes })}
+                  onPickPriority={(p) => patch({ priority: PRIORITY_KEYS.indexOf(p) + 1 })}
+                />
+              )}
+              {proposal.kind === "schedule" && (
+                <div className="inbox-todo-time-row">
+                  <RecurrenceTrigger
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffset}
+                    open={recIdx === i}
+                    onToggle={() => {
+                      setRecIdx(recIdx === i ? null : i);
+                      setWhenIdx(null);
+                    }}
+                  />
                   <WhenPicker
                     value={d.start}
-                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
+                    onChange={(v) => patch({ start: v })}
                     open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    allowClear={false}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRecIdx(null);
+                    }}
+                  />
+                  <RecurrencePanel
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffset}
+                    open={recIdx === i}
+                    onClose={() => setRecIdx(null)}
+                    onChange={(next) => patch({ recurrence: next })}
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
-                      }
-                    >
-                      入收件箱
-                    </button>
-                  )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
+              {proposal.kind === "split" && (
+                <div className="inbox-todo-time-row single">
+                  <WhenPicker
+                    value={d.start}
+                    placeholder="暂入收件箱 · 选择时间"
+                    onChange={(v) => patch({ start: v })}
+                    open={whenIdx === i}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRecIdx(null);
+                    }}
+                  />
                 </div>
-              </div>
               )}
             </div>
             );
           })}
           <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={closeEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
diff --git a/src/components/InboxPanel.css b/src/components/InboxPanel.css
--- a/src/components/InboxPanel.css
+++ b/src/components/InboxPanel.css
@@ -656,6 +656,13 @@
   grid-column: 1 / -1;
 }
 
+/* 单列修饰（2026-12-22 草案编辑区对齐批）：行内只剩一枚药丸时（任务拆解草案只有
+   时间选择器）轨道塌为 1fr 通栏——与上一行 attr-row 左右外边缘严格齐平，不留半栏
+   悬空；消费侧：CopilotPanel split 编辑行 */
+.inbox-todo-time-row.single {
+  grid-template-columns: 1fr;
+}
+
 /* 展开卡操作行（编辑区底部静态）：智能安排/手动排期/删除/展开四钮右对齐——
    替代展开态悬浮组（四钮宽约 104px 叠压内容行尾部，行内化后无叠压且恒可见） */
 .inbox-todo-edit-actions {
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1680,6 +1680,14 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22 统一批）：耗时与时间药丸隐藏后两行各剩一枚（优先级 / 重复），
+   容器挂 .all-day 把两行轨道切为单列铺满——消除右半栏悬空；widget 详情弹层共用本
+   容器类（ScheduleCanvas.css 全局加载），三级选择器压过 widget.css 的二级两列规则 */
+.schedule-detail-attrs.all-day .inbox-todo-attr-row,
+.schedule-detail-attrs.all-day .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,165 +1932,6 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
-/* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
-.schedule-detail-repeat-panel {
-  margin-top: 6px;
-  padding: 4px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-}
-
-.schedule-detail-repeat-option {
-  display: flex;
-  align-items: center;
-  gap: 8px;
-  width: 100%;
-  padding: 5px 8px;
-  border: none;
-  border-radius: 6px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  color: var(--text-secondary);
-  text-align: left;
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-option:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-option.on {
-  color: var(--text-primary);
-}
-
-/* radio 圆点：14px 空心圈，选中时 accent 外圈 + 6px 实心内点 */
-.schedule-detail-repeat-dot {
-  width: 14px;
-  height: 14px;
-  flex-shrink: 0;
-  border: 1.5px solid var(--border);
-  border-radius: 50%;
-  position: relative;
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot {
-  border-color: var(--accent);
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot::after {
-  content: "";
-  position: absolute;
-  top: 50%;
-  left: 50%;
-  width: 6px;
-  height: 6px;
-  border-radius: 50%;
-  background: var(--accent);
-  transform: translate(-50%, -50%);
-}
-
-/* 星期几多选圆钮行：margin-left 22px 与频率文案左对齐（圆点 14 + gap 8） */
-.schedule-detail-repeat-weekdays {
-  display: flex;
-  gap: 4px;
-  margin: 2px 0 6px 22px;
-}
-
-.schedule-detail-repeat-weekday {
-  width: 26px;
-  height: 26px;
-  padding: 0;
-  border: 1px solid var(--border);
-  border-radius: 50%;
-  background: transparent;
-  font-family: inherit;
-  font-size: 11.5px;
-  color: var(--text-secondary);
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    border-color 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-weekday:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-weekday.on {
-  border-color: var(--accent);
-  color: var(--accent);
-  background: var(--accent-softer);
-}
-
 /* —— 日程视图（2026-11-06 批 C；2026-11-09 布局重排）：viewedDate 起 14 天按日分组。
    自适应日卡网格铺满中栏（窄 1 列 / 宽自动多列，与月视图网格语言协调）；今天卡横跨
    整行作视觉锚；空日轻量化为透明虚线单行条；项目标签所有日卡常显（可压缩让位）。
@@ -2565,9 +2414,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
-.schedule-detail-repeat-option:focus-visible,
-.schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
 .schedule-detail-delete:focus-visible,
 .schedule-detail-apply-action:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -36,13 +36,9 @@ import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
   PRIORITY_COLORS,
-  RECURRENCE_FREQ_OPTIONS,
-  RECURRENCE_WEEKDAY_LABELS,
   occursOn,
   recurrenceText,
-  setRecurrenceFreq,
   TITLE_MAX_LEN,
-  toggleWeekday,
   type Project,
   type ScheduledTask,
   type Task,
@@ -76,6 +72,7 @@ import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
 import SubtaskList from "./SubtaskList";
 import WhenPicker from "./WhenPicker";
+import { RecurrencePanel, RecurrenceTrigger } from "./TaskEditControls";
 import "./ScheduleCanvas.css";
 
 // 时间轴节拍：每小时 80px（固定）。区间（START/END）、每日工时（WORK_HOURS）与午休块
@@ -3911,8 +3908,10 @@ function ScheduleCanvas({
           {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
               attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
               （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
+              edit-actions 位）；重复药丸与展开面板复用共享 RecurrenceTrigger /
+              RecurrencePanel（2026-12-22 统一批，原私有描边重复条退役）；全天
+              日程挂 .all-day 把两行切为单列铺满（耗时与时间隐藏后不留半栏悬空） */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
             <div className="inbox-todo-attr-row">
               {!detailTask.allDay && (
                 <div className="inbox-pill-group">
@@ -3970,53 +3969,26 @@ function ScheduleCanvas({
               </div>
             </div>
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
-                  "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
-                  单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              {/* 重复规则药丸（共享 RecurrenceTrigger，2026-12-22 统一批替换原私有描边
+                  条——与右侧时间药丸等高同底无边）：改的是系列字段——"不重复" = 写
+                  undefined 抹字段；例外行（"仅修改此日程"实体化的单次实体）不支持设置
+                  重复规则（后端 422 安全闸），入口禁用只读 */}
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
@@ -4033,95 +4005,37 @@ function ScheduleCanvas({
                   }}
                 />
               )}
+              {/* 重复面板（共享 RecurrencePanel：radio 频率档 + weekly 星期几圆钮）：
+                  time-row 顶层轨道项占满整行；「不重复」对已排期系列走 following 拆分 */}
+              <RecurrencePanel
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen && !detailTask.isException}
+                onClose={() => setRecurrenceOpen(false)}
+                onChange={(next) => {
+                  // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
+                  // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
+                  //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
+                  // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
+                  //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
+                  // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
+                  // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
+                  if (!next) {
+                    if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
+                    onUpdateTask(
+                      detailTask.id,
+                      { recurrence: undefined },
+                      {
+                        mode: "following",
+                        date: dateKeyOfOffset(detail.offset),
+                      },
+                    );
+                    return;
+                  }
+                  onUpdateTask(detailTask.id, { recurrence: next });
+                }}
+              />
             </div>
-            {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开 */}
-            {recurrenceOpen && !detailTask.isException && (
-              <div className="schedule-detail-repeat-panel">
-                {RECURRENCE_FREQ_OPTIONS.map((opt) => {
-                  const active = detailTask.recurrence
-                    ? detailTask.recurrence.freq === opt.value
-                    : opt.value === "none";
-                  // 当前生效的 weekly 规则（仅在 weekly 档且已选中 weekly 时存在）：
-                  // 提前收窄为 const，圆钮回调闭包里的 weekdays 访问才有类型保障
-                  const weeklyRule =
-                    opt.value === "weekly" &&
-                    detailTask.recurrence?.freq === "weekly"
-                      ? detailTask.recurrence
-                      : undefined;
-                  return (
-                    <div key={opt.value}>
-                      <button
-                        type="button"
-                        className={`schedule-detail-repeat-option${active ? " on" : ""}`}
-                        onClick={() => {
-                          // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
-                          // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
-                          //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
-                          // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
-                          //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
-                          // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
-                          // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
-                          if (opt.value === "none") {
-                            if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
-                            onUpdateTask(
-                              detailTask.id,
-                              { recurrence: undefined },
-                              {
-                                mode: "following",
-                                date: dateKeyOfOffset(detail.offset),
-                              },
-                            );
-                            return;
-                          }
-                          onUpdateTask(detailTask.id, {
-                            recurrence: setRecurrenceFreq(
-                              detailTask.recurrence,
-                              opt.value,
-                              detailTask.dateOffset,
-                            ),
-                          });
-                        }}
-                      >
-                        <i className="schedule-detail-repeat-dot" />
-                        {opt.label}
-                      </button>
-                      {weeklyRule && (
-                        <div className="schedule-detail-repeat-weekdays">
-                          {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
-                            const n = i + 1;
-                            return (
-                              <button
-                                key={n}
-                                type="button"
-                                className={`schedule-detail-repeat-weekday${
-                                  weeklyRule.weekdays.includes(n) ? " on" : ""
-                                }`}
-                                onClick={() => {
-                                  // 最后一个星期不可取消（toggleWeekday 返 null 忽略）
-                                  const next = toggleWeekday(
-                                    weeklyRule.weekdays,
-                                    n,
-                                  );
-                                  if (next)
-                                    onUpdateTask(detailTask.id, {
-                                      recurrence: {
-                                        freq: "weekly",
-                                        weekdays: next,
-                                      },
-                                    });
-                                }}
-                              >
-                                {label}
-                              </button>
-                            );
-                          })}
-                        </div>
-                      )}
-                    </div>
-                  );
-                })}
-              </div>
-            )}
           </div>
           {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
               已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -14,6 +14,10 @@
 // 用户定稿「面板只负责选，确认一个入口」；WhenTimePicker 同步改受控草稿模式
 // （value/onChange，展开时装载当前执行时刻，点时/分写草稿、改期钮提交——与
 // 单次卡改期钮同为确认语义）。
+// 2026-12-22 草案编辑区对齐批：两个向后兼容的可选属性——allowClear（默认开）
+// 控面板内「清除」钮渲染（排期草案关闭：时间必填，清除后确认会静默回退原
+// 时间）；placeholder（默认「选择时间」）控空值占位文案（任务拆解草案留空即
+// 落收件箱，用「暂入收件箱 · 选择时间」明示去向）。
 import { useEffect, useRef, useState } from "react";
 import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
 
@@ -133,6 +137,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +148,10 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮是否渲染（默认开；时间必填的消费方关闭，杜绝清除后静默回退的误导）
+  allowClear?: boolean;
+  // 空值占位文案（默认「选择时间」；任务拆解草案传「暂入收件箱 · 选择时间」明示留空去向）
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -196,7 +206,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +253,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear 关闭时不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -1791,7 +1791,8 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
+              {/* 全天日程挂 .all-day：两行切单列铺满（规则在 ScheduleCanvas.css，与主窗同源） */}
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
                 <div className="inbox-todo-attr-row">
                   {!detailTask.allDay && (
                     <div className="inbox-pill-group" role="group" aria-label="耗时">

```

---

### run-03
改动统计：(none)
探针：lint=0 tsc=0；单测 97 通过 / 0 失败；冒烟退出码 0；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:draft-edit": "node scripts/smoke-draft-edit-layout.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-draft-edit-layout.mjs b/scripts/smoke-draft-edit-layout.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-draft-edit-layout.mjs
@@ -0,0 +1,535 @@
+/**
+ * 日程助手草案编辑区与全站日程参数区布局统一（draft-edit-layout 票）端到端冒烟：
+ *   隔离 CLARA_DATA_DIR 后端 + Vite 前端 + Playwright Chromium，零 LLM
+ *   （拆解草案走规则兜底；schedule / inbox / minutes 草案由 Python 种子脚本直接落库）
+ *
+ * 覆盖闭环：
+ *   1. schedule 草案编辑态：首行「耗时｜优先级」/ 次行「重复｜时间」与收件箱 2×2
+ *      等宽网格列边界一致、无外露「入收件箱」钮、时间面板无「清除」钮；时间/重复
+ *      面板互斥（同行 + 跨行）；Esc 先关面板再退编辑态；改重复规则确认后写入任务，
+ *      未改动的既有收件箱任务重复字段不被覆盖
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与首行左右齐平、无空档
+ *      条目占位「暂入收件箱 · 选择时间」、面板内清除后确认该拆解块落收件箱
+ *   3. inbox / minutes 草案编辑态：仅单行等宽两列「耗时｜优先级」；取消后重进干净态
+ *   4. 日历详情浮层：重复药丸与时间药丸等高同底无边框；全天日程属性行/时间行单列铺满
+ *
+ * 用法（需 conda clara 环境，8000/1420 端口空闲）：
+ *   npm run smoke:draft-edit
+ */
+/* global console, document, getComputedStyle, performance, process, fetch, setTimeout, window */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_PORT = 8000;
+const VITE_PORT = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+const APP_URL = `http://127.0.0.1:${VITE_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+const pad = (n) => String(n).padStart(2, "0");
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+function isoDateOffset(days, time = "09:00:00") {
+  const d = new Date();
+  d.setDate(d.getDate() + days);
+  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${time}`;
+}
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+// 种子脚本：在隔离库里直接落 schedule / split / inbox / minutes 四类待处理草案与锚点
+// 消息（无 REST 端点可建草案；split 走 task_split 规则兜底零 LLM，并把末块改为无空档）
+const SEED_PY = `
+import json, os, sys
+sys.path.insert(0, os.getcwd())  # 脚本落临时目录，后端包按 cwd（backend/）解析
+from database import SessionLocal
+from services import ai_data, task_split
+
+cfg = json.load(open(sys.argv[1], encoding="utf8"))
+db = SessionLocal()
+
+p = ai_data.create_proposal(db, kind="schedule", payload={"draft_plan": cfg["draft_plan"]})
+ai_data.append_message(db, role="assistant", content="已为明天排出 2 项，请确认。", proposal_id=p.id)
+
+payload, summary = task_split.build_split_plan(db, cfg["split_source_id"], allow_rule_fallback=True)
+payload["items"][-1]["start"] = None
+payload["items"][-1]["unscheduled_reason"] = "未来 7 天无空档"
+p = ai_data.create_proposal(db, kind="split", payload=payload)
+ai_data.append_message(db, role="assistant", content=summary, proposal_id=p.id)
+
+p = ai_data.create_proposal(db, kind="inbox", payload={"items": [
+    {"title": "整理会议纪要", "duration": 30, "priority": 1},
+    {"title": "回复客户邮件", "duration": 15},
+]})
+ai_data.append_message(db, role="assistant", content="已整理为 2 条待办。", proposal_id=p.id)
+
+p = ai_data.create_proposal(db, kind="minutes", payload={
+    "meeting_title": "周例会", "meeting_start": cfg["meeting_start"], "headline": "提炼出 1 条行动项",
+    "items": [{"title": "同步排期进度", "duration": 20, "priority": 2}],
+})
+ai_data.append_message(db, role="assistant", content="已提炼行动项。", proposal_id=p.id)
+print(json.dumps({"split_items": [it["title"] for it in payload["items"]]}, ensure_ascii=False))
+`;
+
+async function submitQuickAdd(page, text) {
+  const input = page.locator(".quick-add-input");
+  await input.waitFor({ state: "visible", timeout: 10000 });
+  await input.click();
+  await input.fill(text);
+  await input.press("Enter");
+  await page.waitForFunction(
+    () => {
+      const el = document.querySelector(".quick-add-input");
+      return el && el.value === "";
+    },
+    null,
+    { timeout: 10000 },
+  );
+}
+
+// 后端真值轮询（Node 侧直接查 API）：结算请求返回即落库，轮询到断言条件成立后把同一份
+// 列表交给后续断言——避免「页面内 fetch 轮询命中」与「Node 再取一次」两次请求取值不一致
+async function waitApi(pred, timeoutMs = 10000) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    const list = await apiJson("GET", "/api/tasks");
+    if (pred(list)) return list;
+    if (Date.now() > deadline) throw new Error("等待后端任务状态超时");
+    await sleep(300);
+  }
+}
+
+// 几何断言容差 1px（亚像素舍入）
+const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
+// 同列对齐：左缘与宽度都一致（跨行 / 通栏）
+const aligned = (a, b) => near(a.x, b.x) && near(a.width, b.width);
+// 等宽双列：只比宽度（两列左缘本就不同）
+const sameWidth = (a, b) => near(a.width, b.width);
+
+async function expectAligned(label, a, b) {
+  assert(a && b, `${label}：元素无盒`);
+  assert(
+    aligned(a, b),
+    `${label}：列边界错位（a.x=${a.x?.toFixed(1)} a.w=${a.width?.toFixed(1)} / b.x=${b.x?.toFixed(1)} b.w=${b.width?.toFixed(1)}）`,
+  );
+}
+
+async function openAssistantPanel(page) {
+  const panel = page.getByRole("region", { name: "日程助手" });
+  if (!(await panel.isVisible())) {
+    await page.locator(".schedule-expand-btn").first().click();
+  }
+  await panel.waitFor({ state: "visible", timeout: 10000 });
+  return panel;
+}
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-draft-edit-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer();
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let page = null;
+  const pageErrors = [];
+  let passed = false;
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: path.join(REPO, "backend"),
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { default_view: "day" });
+    console.log(`[1/7] 隔离后端已就绪，数据目录：${tmpDir}`);
+
+    // 前置任务：既有重复系列（验证未改动时重复字段不被覆盖）+ 拆解源大任务（明天 9:00 180m）
+    const standup = await apiJson("POST", "/api/tasks", {
+      title: "每日站会",
+      start_time: isoDateOffset(1, "14:00:00"),
+      end_time: isoDateOffset(1, "14:15:00"),
+      recurrence_rule: "FREQ=DAILY",
+      priority: 2,
+    });
+    const bigTask = await apiJson("POST", "/api/tasks", {
+      title: "年度规划大任务",
+      start_time: isoDateOffset(1, "15:00:00"),
+      end_time: isoDateOffset(1, "19:00:00"), // 240m → 规则兜底切 3 块（末块改无空档，前两块按草案排期）
+      priority: 2,
+    });
+    const cfgPath = path.join(tmpDir, "seed.json");
+    fs.writeFileSync(
+      cfgPath,
+      JSON.stringify({
+        draft_plan: [
+          { task_id: null, title: "写周报", start: isoDateOffset(1), duration: 60, priority: 1 },
+          { task_id: standup.id, title: "每日站会", start: isoDateOffset(1, "14:00:00"), duration: 15, priority: 2 },
+        ],
+        split_source_id: bigTask.id,
+        meeting_start: isoDateOffset(0, "10:00:00"),
+      }),
+      "utf8",
+    );
+    const seedPath = path.join(tmpDir, "seed.py");
+    fs.writeFileSync(seedPath, SEED_PY, "utf8");
+    const seeded = spawnSync(pythonExe, [seedPath, cfgPath], {
+      cwd: path.join(REPO, "backend"),
+      env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+      encoding: "utf8",
+    });
+    if (seeded.status !== 0) throw new Error(`种子脚本失败：\n${seeded.stderr}`);
+    const splitTitles = JSON.parse(seeded.stdout.trim().split(/\r?\n/).pop()).split_items;
+    assert(splitTitles.length === 3, `规则兜底拆解块数期望 3，实际=${splitTitles.length}`);
+    console.log(`[2/7] 四类草案已落库（拆解块：${splitTitles.join(" / ")}）`);
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
+      { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(APP_URL, 25000, viteTail);
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    page = await context.newPage();
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+
+    await page.goto(APP_URL, { waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
+    await openAssistantPanel(page);
+    await sleep(600);
+
+    // —— schedule 草案：2×2 等宽网格 + 无「入收件箱」+ 时间面板无「清除」 ——
+    // 卡片按种类标签定位：编辑态标题进 input.value，textContent 不再含条目标题
+    const cardOfKind = (label) => page.locator(".copilot-proposal").filter({ has: page.locator(".copilot-proposal-kind", { hasText: label }) });
+    const scheduleCard = cardOfKind("排期草案");
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    const edit = scheduleCard.locator(".copilot-edit");
+    await edit.waitFor({ state: "visible", timeout: 5000 });
+    const rows = edit.locator(".copilot-edit-row");
+    assert((await rows.count()) === 2, `schedule 编辑行数期望 2，实际=${await rows.count()}`);
+    assert((await edit.getByRole("button", { name: "入收件箱", exact: true }).count()) === 0, "schedule 编辑区不应有外露「入收件箱」钮");
+
+    const row0 = rows.nth(0);
+    const attrRow0 = row0.locator(".inbox-todo-attr-row");
+    const timeRow0 = row0.locator(".inbox-todo-time-row");
+    const attrGroups0 = attrRow0.locator(":scope > .inbox-pill-group");
+    const attrBoxes0 = [await attrGroups0.nth(0).boundingBox(), await attrGroups0.nth(1).boundingBox()];
+    const repeatBox0 = await timeRow0.locator(".inbox-todo-repeat-setting").boundingBox();
+    const whenBox0 = await timeRow0.locator(".inbox-todo-when").boundingBox();
+    await expectAligned("schedule 首行耗时 ↔ 次行重复", attrBoxes0[0], repeatBox0);
+    await expectAligned("schedule 首行优先级 ↔ 次行时间", attrBoxes0[1], whenBox0);
+    assert(sameWidth(attrBoxes0[0], attrBoxes0[1]), "schedule 首行两列应等宽");
+    assert(attrBoxes0[0].y < repeatBox0.y, "schedule 首行应在次行之上（耗时｜优先级 在前）");
+    // 多条目列边界一致
+    const attrGroups1 = rows.nth(1).locator(".inbox-todo-attr-row > .inbox-pill-group");
+    await expectAligned("schedule 跨条目耗时列", attrBoxes0[0], await attrGroups1.nth(0).boundingBox());
+    await expectAligned("schedule 跨条目时间列", whenBox0, await rows.nth(1).locator(".inbox-todo-time-row > .inbox-todo-when").boundingBox());
+    const repeatBar0 = timeRow0.locator(".inbox-todo-repeat-bar");
+    assert(near((await repeatBar0.boundingBox()).height, whenBox0.height), "重复药丸应与时间药丸等高");
+
+    // 时间面板：无「清除」；重复面板互斥（同行 → 跨行）；Esc 两段式
+    await timeRow0.locator(".inbox-todo-when").click();
+    const whenPanel0 = timeRow0.locator(".inbox-todo-when-panel");
+    await whenPanel0.waitFor({ state: "visible", timeout: 3000 });
+    assert((await whenPanel0.getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应渲染「清除」钮");
+    await repeatBar0.click();
+    await timeRow0.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await whenPanel0.count()) === 0, "打开重复面板后时间面板应关闭");
+    await rows.nth(1).locator(".inbox-todo-time-row > .inbox-todo-when").click();
+    await rows.nth(1).locator(".inbox-todo-when-panel").waitFor({ state: "visible", timeout: 3000 });
+    assert((await timeRow0.locator(".inbox-todo-repeat-panel").count()) === 0, "打开另一行时间面板后重复面板应关闭");
+    await page.keyboard.press("Escape");
+    await page.waitForFunction(() => !document.querySelector(".copilot-edit .inbox-todo-when-panel"), null, { timeout: 3000 });
+    assert((await edit.count()) === 1, "面板打开时 Esc 只应关面板，不应退出编辑态");
+    await page.keyboard.press("Escape");
+    await edit.waitFor({ state: "hidden", timeout: 3000 });
+    console.log("[3/7] schedule 草案 2×2 网格对齐、无「入收件箱」、无「清除」、面板互斥与 Esc 两段式通过 ✓");
+
+    // 改重复规则并确认：新条目写 weekly；既有重复任务未动 → 仍 DAILY
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    await edit.waitFor({ state: "visible", timeout: 5000 });
+    await edit.locator(".inbox-todo-repeat-bar").first().click();
+    await edit.locator(".inbox-todo-repeat-panel").first().waitFor({ state: "visible", timeout: 3000 });
+    await edit.locator(".inbox-todo-repeat-option").filter({ hasText: "每周" }).first().click();
+    assert((await edit.locator(".inbox-todo-repeat-bar").first().textContent()).includes("每周"), "重复药丸未显示「每周」");
+    await edit.getByRole("button", { name: "确认采纳" }).click();
+    // 切「每周」默认取基准日（明天）周几 → RFC 5545 星期码（getDay 0=周日）
+    const weekdayCode = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][new Date(isoDateOffset(1)).getDay()];
+    const afterSchedule = await waitApi((list) => list.some((t) => t.title === "写周报" && !!t.recurrence_rule));
+    const weeklyTask = afterSchedule.find((t) => t.title === "写周报");
+    assert(weeklyTask.recurrence_rule === `FREQ=WEEKLY;BYDAY=${weekdayCode}`, `新条目重复规则期望 FREQ=WEEKLY;BYDAY=${weekdayCode}，实际=${weeklyTask.recurrence_rule}`);
+    const standupAfter = afterSchedule.find((t) => t.id === standup.id);
+    assert(standupAfter.recurrence_rule === "FREQ=DAILY", `未改动的既有任务重复字段被覆盖：${standupAfter.recurrence_rule}`);
+    assert(standupAfter.start_time.startsWith(isoDateOffset(1, "14:00")), "未改动的既有任务时间被改动");
+    console.log("[4/7] schedule 改重复规则写入 weekly，未改动的既有重复任务保持 DAILY ✓");
+
+    // —— split 草案：无「入收件箱」、时间通栏齐平、无空档占位、清除后落收件箱 ——
+    const splitCard = cardOfKind("任务拆解");
+    await splitCard.getByRole("button", { name: "编辑" }).click();
+    const splitEdit = splitCard.locator(".copilot-edit");
+    await splitEdit.waitFor({ state: "visible", timeout: 5000 });
+    assert((await splitEdit.getByRole("button", { name: "入收件箱", exact: true }).count()) === 0, "split 编辑区不应有外露「入收件箱」钮");
+    const splitRows = splitEdit.locator(".copilot-edit-row");
+    assert((await splitRows.count()) === splitTitles.length, `split 编辑行数期望 ${splitTitles.length}`);
+    const sAttr0 = await splitRows.nth(0).locator(".inbox-todo-attr-row").boundingBox();
+    const sWhen0 = await splitRows.nth(0).locator(".inbox-todo-when").boundingBox();
+    await expectAligned("split 时间药丸通栏 ↔ 首行属性行", sWhen0, sAttr0);
+    assert((await splitRows.nth(0).locator(".inbox-todo-repeat-bar").count()) === 0, "split 次行不应有重复药丸");
+    const unscheduledPill = splitRows.nth(splitTitles.length - 1).locator(".inbox-todo-when");
+    assert((await unscheduledPill.textContent()).includes("暂入收件箱 · 选择时间"), "无空档条目占位文案缺失");
+    // 首块：面板内「清除」仍可用 → 占位文案 → 确认后该块落收件箱（无 start）
+    const firstWhen = splitRows.nth(0).locator(".inbox-todo-when");
+    assert(!(await firstWhen.textContent()).includes("暂入收件箱"), "已排期首块不应显示收件箱占位");
+    await firstWhen.click();
+    const firstPanel = splitRows.nth(0).locator(".inbox-todo-when-panel");
+    await firstPanel.waitFor({ state: "visible", timeout: 3000 });
+    await firstPanel.getByRole("button", { name: "清除" }).click();
+    assert((await firstWhen.textContent()).includes("暂入收件箱 · 选择时间"), "清除后时间药丸应显示「暂入收件箱 · 选择时间」");
+    await splitEdit.getByRole("button", { name: "确认采纳" }).click();
+    // 采纳 = 原任务退场 + 拆解块落库，两条件同时成立才算结算完成
+    const afterSplit = await waitApi(
+      (list) => list.some((t) => t.title === splitTitles[0]) && !list.some((t) => t.id === bigTask.id),
+    );
+    const block0 = afterSplit.find((t) => t.title === splitTitles[0]);
+    assert(block0.start_time === null, `清除时间的拆解块应落收件箱（start_time=null），实际=${block0.start_time}`);
+    const block1 = afterSplit.find((t) => t.title === splitTitles[1]);
+    assert(!!block1.start_time, "未清除的拆解块应按草案时间排期");
+    assert(!afterSplit.some((t) => t.id === bigTask.id), "采纳后原大任务应退场");
+    console.log("[5/7] split 草案无「入收件箱」、时间通栏齐平、清除后落收件箱 ✓");
+
+    // —— inbox / minutes：单行等宽两列、无时间行；取消后重进干净态 ——
+    for (const [kindLabel, label] of [["收件箱清单", "inbox"], ["会后纪要", "minutes"]]) {
+      const card = cardOfKind(kindLabel);
+      await card.getByRole("button", { name: "编辑" }).click();
+      const cardEdit = card.locator(".copilot-edit");
+      await cardEdit.waitFor({ state: "visible", timeout: 5000 });
+      const cardRows = cardEdit.locator(".copilot-edit-row");
+      const n = await cardRows.count();
+      assert((await cardEdit.locator(".inbox-todo-attr-row").count()) === n, `${label} 每行应有属性行`);
+      assert((await cardEdit.locator(".inbox-todo-time-row").count()) === 0, `${label} 不应有时间/重复行`);
+      const g0 = await cardRows.nth(0).locator(".inbox-todo-attr-row > .inbox-pill-group").nth(0).boundingBox();
+      const g1 = await cardRows.nth(0).locator(".inbox-todo-attr-row > .inbox-pill-group").nth(1).boundingBox();
+      assert(sameWidth(g0, g1), `${label} 耗时｜优先级 两列应等宽（${g0.width.toFixed(1)} vs ${g1.width.toFixed(1)}）`);
+      // 取消：编辑态与面板槽位一并归零，再进编辑无残留面板
+      await cardEdit.getByRole("button", { name: "取消" }).click();
+      await cardEdit.waitFor({ state: "hidden", timeout: 3000 });
+      await card.getByRole("button", { name: "编辑" }).click();
+      await cardEdit.waitFor({ state: "visible", timeout: 3000 });
+      assert((await cardEdit.locator(".inbox-todo-when-panel, .inbox-todo-repeat-panel").count()) === 0, `${label} 重进编辑态不应残留面板`);
+      await cardEdit.getByRole("button", { name: "取消" }).click();
+    }
+    console.log("[6/7] inbox / minutes 单行等宽两列、取消重进干净态 ✓");
+
+    // —— 日历详情浮层：常规日程重复药丸等高同底无边框；全天日程单列铺满 ——
+    await submitQuickAdd(page, "常规评审会 @明天9:00 ~1h");
+    await submitQuickAdd(page, "团队团建 @明天全天");
+    const calendarTasks = await apiJson("GET", "/api/tasks");
+    assert(calendarTasks.some((t) => t.title === "团队团建" && t.all_day), "全天日程未按 all_day 落库");
+    // 浮层在滚动容器 scroll 事件上强制关闭：Playwright click 会先 scrollIntoView，而 scroll
+    // 事件下一帧才派发——若落在 click 之后会把刚开的浮层立刻关掉。先滚到位、等 scrollTop
+    // 连续 300ms 不变再点（口径同 verify 旅程的滚动落定谓词）
+    const settleScroll = () =>
+      page.waitForFunction(
+        () => {
+          const el = document.querySelector(".schedule-scroll");
+          if (!el) return true;
+          const w = (window.__qaScrollWatch ||= { last: -1, at: 0 });
+          if (el.scrollTop !== w.last) {
+            w.last = el.scrollTop;
+            w.at = performance.now();
+            return false;
+          }
+          return performance.now() - w.at >= 300;
+        },
+        null,
+        { timeout: 8000 },
+      );
+    const clickCardStable = async (card) => {
+      await card.waitFor({ state: "visible", timeout: 8000 });
+      await card.scrollIntoViewIfNeeded();
+      await settleScroll();
+      await card.click();
+    };
+    const dayCard = page.locator(".timeline-event.card:not(.allday)").filter({ hasText: "常规评审会" }).first();
+    await clickCardStable(dayCard);
+    const detail = page.locator(".schedule-detail");
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const dRepeat = detail.locator(".inbox-todo-time-row .inbox-todo-repeat-bar");
+    const dWhen = detail.locator(".inbox-todo-time-row .inbox-todo-when");
+    const rb = await dRepeat.boundingBox();
+    const wb = await dWhen.boundingBox();
+    assert(near(rb.height, wb.height) && near(rb.y, wb.y), `详情浮层重复药丸与时间药丸不等高/不齐顶（repeat h=${rb.height} when h=${wb.height}）`);
+    const styles = await page.evaluate(() => {
+      const rep = document.querySelector(".schedule-detail .inbox-todo-repeat-bar");
+      const when = document.querySelector(".schedule-detail .inbox-todo-when");
+      const cs = (el) => getComputedStyle(el);
+      return { rep: cs(rep), when: cs(when) };
+    });
+    assert(styles.rep.borderStyle === "none" && styles.rep.borderWidth === "0px", `重复药丸应无边框（${styles.rep.borderStyle}）`);
+    assert(styles.rep.backgroundColor === styles.when.backgroundColor, `重复药丸与时间药丸底色应一致（${styles.rep.backgroundColor} vs ${styles.when.backgroundColor}）`);
+    await detail.locator(".schedule-detail-close").click();
+    const alldayCard = page.locator(".timeline-event.card.allday").filter({ hasText: "团队团建" }).first();
+    await clickCardStable(alldayCard);
+    await detail.locator(".schedule-detail-attrs.allday").waitFor({ state: "visible", timeout: 5000 });
+    const attrsBox = await detail.locator(".schedule-detail-attrs").boundingBox();
+    assert((await detail.locator(".inbox-todo-duration").count()) === 0, "全天日程不应渲染耗时组");
+    assert((await detail.locator(".schedule-detail-attrs .inbox-todo-when").count()) === 0, "全天日程不应渲染时间药丸");
+    const prioGroup = await detail.locator(".inbox-todo-attr-row > .inbox-pill-group").boundingBox();
+    const allRepeat = await detail.locator(".inbox-todo-time-row .inbox-todo-repeat-bar").boundingBox();
+    await expectAligned("全天日程优先级组铺满", prioGroup, attrsBox);
+    await expectAligned("全天日程重复药丸铺满", allRepeat, attrsBox);
+    assert(prioGroup.y < allRepeat.y, "全天日程优先级应在重复之上");
+    console.log("[7/7] 日历详情浮层重复药丸等高同底无边框、全天日程单列铺满 ✓");
+
+    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
+    passed = true;
+  } catch (err) {
+    // 失败取证：保留现场截图 + 页面错误，与后端日志同目录
+    if (page) {
+      const shot = path.join(tmpDir, "failure.png");
+      await page.screenshot({ path: shot }).catch(() => {});
+      console.error(`失败现场截图：${shot}${pageErrors.length ? `\n页面异常：${pageErrors.join("; ")}` : ""}`);
+    }
+    throw err;
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}\n--- Vite 尾部输出 ---\n${viteTail.text()}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error("E2E 冒烟失败：", err);
+  process.exit(1);
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -547,15 +547,9 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
-}
+/* 参数区（2026-12-22 统一批）：耗时｜优先级首行与重复｜时间次行直接复用
+   InboxPanel.css 的 inbox-todo-attr-row / inbox-todo-time-row 两列 grid 类族
+   （全局加载单源，勿在此重写）——与收件箱/数据源页待办展开态同一 2×2 等宽网格 */
 
 .copilot-edit-actions {
   display: flex;
@@ -733,10 +727,11 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
+/* 任务拆解草案次行：时间药丸跨两列轨道通栏占满（无重复列——一次性拆解块无重复
+   语义），左右外边缘与首行耗时｜优先级严格齐平；面板整行规则沿用 time-row 的
+   `> .inbox-todo-when-panel` grid-column 1/-1 */
+.copilot-edit-when-row > .inbox-todo-when {
+  grid-column: 1 / -1;
 }
 
 .copilot-split-fallback-hint {
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,7 +1,7 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
@@ -30,11 +30,25 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { TITLE_MAX_LEN } from "../data/tasks";
+// 草案编辑区与收件箱/数据源页待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22
+// 参数区统一批）：耗时｜优先级属性行、重复药丸/面板复用 TaskEditControls 共享
+// 积木，2×2 等宽网格走 InboxPanel.css 单源类族（attr-row / time-row）
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import {
+  anchorOffsetOf,
+  PRIO_NUM,
+  prioLabel,
+  RecurrencePanel,
+  RecurrenceTrigger,
+  TaskAttrRow,
+} from "./TaskEditControls";
+import {
+  buildDraftDecisions,
+  loadDraftEdits,
+  type DraftEditItem,
+  type DraftEditSource,
+} from "../lib/draftEdit";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
@@ -127,16 +141,18 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [reason, setReason] = useState("");
   // 溯源展开（M2-④：evidence/source_ref 白盒可审计；旧卡无键不显示展开钮）
   const [traceOpen, setTraceOpen] = useState(false);
-  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
-  // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
-  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
+  // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐；2026-12-22 参数区
+  // 统一批抽 lib/draftEdit）：edits 与 draftItems 按下标对位；duration 改档位数字
+  //（0 = 未选，回写回落原值）、start 与 WhenPicker 值同格式（naive ISO 截
+  // "YYYY-MM-DDTHH:mm"）、recurrence 仅 schedule 消费（split/inbox/minutes 不渲染）
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<DraftEditItem[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
-  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
-  const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  // 行内面板单开（2026-12-22）：时间月历与重复频率面板共用一个槽位——同卡至多
+  // 一个面板展开，开任一即关另一（结构上互斥，面板不会叠压）
+  const [panel, setPanel] = useState<{ idx: number; kind: "when" | "repeat" } | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -223,8 +239,10 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
     proposal.kind === "schedule" ? evidence.length > 0 : inboxItems.some((it) => it.source_ref);
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
-  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空
+  // 表示暂入收件箱；recurrence 为 schedule 条目的原始重复规则预设——编辑态
+  // 仅实际改动时才透传，见 lib/draftEdit）
+  const editSource: DraftEditSource[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
@@ -233,32 +251,20 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
 
   // 进入编辑（openWhenIdx 可直接展开指定行的 WhenPicker，供无空档条目行内「选时间」一键直达）
   const openEdit = (openWhenIdx: number | null = null) => {
-    setEdits(editSource.map((it) => ({
-      title: it.title,
-      minutes: it.duration ?? 0,
-      priority: it.priority ?? 2,
-      start: (it.start ?? "").slice(0, 16),
-    })));
+    setEdits(loadDraftEdits(editSource));
     setRemoved(new Set());
-    setWhenIdx(openWhenIdx);
+    setPanel(openWhenIdx === null ? null : { idx: openWhenIdx, kind: "when" });
     setEditing(true);
   };
+  // 退出编辑态（取消 / Esc / 确认成功）统一归零面板槽位，再进编辑从干净态起
+  const closeEdit = () => {
+    setEditing(false);
+    setPanel(null);
+  };
 
   const confirmEdit = async () => {
-    const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
-      if (removed.has(i)) return { item_id, action: "reject" };
-      const it = editSource[i], d = edits[i];
-      return { item_id, action: "modify", entry: {
-        title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
-        ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
-        ...(proposal.kind === "schedule"
-          ? { start: d.start ? `${d.start}:00` : it.start }
-          : proposal.kind === "split"
-            ? { start: d.start ? `${d.start}:00` : null }
-            : {}),
-      } };
-    });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    const items = buildDraftDecisions(proposal.kind, proposal.item_ids, editSource, edits, removed);
+    if (await submit(items)) closeEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -459,17 +465,18 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       )}
 
       {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡；2026-12-22 参数区统一
+          批——与收件箱/数据源页同 2×2 等宽网格：首行恒「耗时｜优先级」；schedule
+          次行「重复｜时间」（时间面板无清除，重复仅改动时透传）；split 次行时间
+          通栏（留空 = 暂入收件箱，占位文案点明）；inbox / minutes 仅首行；hardtask
+          纯标题。Esc 守卫：非合成态且无面板展开才退编辑态（面板开着 Esc 先关面板） */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && panel === null) {
               e.preventDefault();
-              setEditing(false);
+              closeEdit();
             }
           }}
         >
@@ -502,72 +509,62 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes || undefined}
+                  priority={prioLabel(d.priority)}
+                  onPickDuration={(p) =>
+                    setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
+                  }
+                  onPickPriority={(pl) =>
+                    setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: PRIO_NUM[pl] } : q)))
+                  }
+                />
+              )}
+              {proposal.kind === "schedule" && (
+                <div className="inbox-todo-time-row">
+                  <RecurrenceTrigger
+                    recurrence={d.recurrence ?? undefined}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={panel?.kind === "repeat" && panel.idx === i}
+                    onToggle={() =>
+                      setPanel((p) => (p?.kind === "repeat" && p.idx === i ? null : { idx: i, kind: "repeat" }))
+                    }
+                  />
                   <WhenPicker
                     value={d.start}
                     onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
-                    open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    open={panel?.kind === "when" && panel.idx === i}
+                    onOpenChange={(o) => setPanel(o ? { idx: i, kind: "when" } : null)}
+                    allowClear={false}
+                  />
+                  <RecurrencePanel
+                    recurrence={d.recurrence ?? undefined}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={panel?.kind === "repeat" && panel.idx === i}
+                    onClose={() => setPanel(null)}
+                    onChange={(next) =>
+                      setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, recurrence: next ?? null } : p)))
+                    }
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
-                      }
-                    >
-                      入收件箱
-                    </button>
-                  )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
+              {proposal.kind === "split" && (
+                <div className="inbox-todo-time-row copilot-edit-when-row">
+                  <WhenPicker
+                    value={d.start}
+                    placeholder="暂入收件箱 · 选择时间"
+                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
+                    open={panel?.kind === "when" && panel.idx === i}
+                    onOpenChange={(o) => setPanel(o ? { idx: i, kind: "when" } : null)}
+                  />
                 </div>
-              </div>
               )}
             </div>
             );
           })}
           <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={closeEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
diff --git a/src/components/DataSourcePanel.tsx b/src/components/DataSourcePanel.tsx
--- a/src/components/DataSourcePanel.tsx
+++ b/src/components/DataSourcePanel.tsx
@@ -31,6 +31,9 @@ import { runIngestAndWait } from "../lib/api";
 import { TODO_MIME } from "../lib/dnd";
 import ConfirmPopover from "./ConfirmPopover";
 import {
+  anchorOffsetOf,
+  PRIO_NUM,
+  prioLabel,
   RecurrencePanel,
   RecurrenceTrigger,
   TaskAttrRow,
@@ -64,21 +67,6 @@ const durOf = (s: string): number | null => {
   return Number.isFinite(n) && n > 0 ? Math.min(n, 1440) : null;
 };
 
-// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键（收件箱同源）
-const prioLabel = (n: number) => (n === 1 ? "high" : n === 3 ? "low" : "medium");
-const PRIO_NUM = { high: 1, medium: 2, low: 3 } as const;
-
-// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
-// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
-const anchorOffsetOf = (start: string | undefined): number | undefined => {
-  if (!start) return undefined;
-  const d = new Date(`${start.slice(0, 10)}T00:00`);
-  if (Number.isNaN(d.getTime())) return undefined;
-  const t0 = new Date();
-  t0.setHours(0, 0, 0, 0);
-  return Math.round((d.getTime() - t0.getTime()) / 86400000);
-};
-
 // 条目源信息（key 分组用，name 显示用）：inbox 逐条 source_ref、schedule 按
 // evidence.idx 对齐溯源。「未知来源」兜底仅为类型完备——无来源条目已在
 // groupEntries 过滤不进渲染（每条建议必有明确来源，2026-10-26 用户产品规则）
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1680,6 +1680,14 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22 统一批；日历浮层与桌面小部件详情弹层共用本容器）：
+   耗时与时间隐藏后属性行只剩优先级、时间行只剩重复——两行切单列铺满，消除
+   2×2 网格残留的半栏悬空 */
+.schedule-detail-attrs.allday .inbox-todo-attr-row,
+.schedule-detail-attrs.allday .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,70 +1932,11 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
+/* 重复规则：触发药丸复用收件箱共享 RecurrenceTrigger（InboxPanel.css 的
+   .inbox-todo-repeat-bar 类族，2026-12-22 统一批——原私有描边摘要条
+   .schedule-detail-repeat-bar 及其 label/value/chevron 子类退役）；展开面板仍为
+   本浮层私有实现（radio 频率档 + weekly 的星期几圆钮多选，「不重复」走 following
+   拆分等系列语义与收件箱草稿面板不同，见 calendar-views.md） */
 /* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
 .schedule-detail-repeat-panel {
   margin-top: 6px;
@@ -2565,7 +2514,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
 .schedule-detail-repeat-option:focus-visible,
 .schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -19,14 +19,12 @@ import {
   ChevronRight,
   Clock,
   Coffee,
-  Flag,
   Inbox,
   ListTree,
   MoreHorizontal,
   NotebookPen,
   Repeat,
   Sparkles,
-  Timer,
   Trash2,
   X,
   Zap,
@@ -35,7 +33,6 @@ import { HolidayUtil, Solar } from "lunar-typescript";
 import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
-  PRIORITY_COLORS,
   RECURRENCE_FREQ_OPTIONS,
   RECURRENCE_WEEKDAY_LABELS,
   occursOn,
@@ -71,10 +68,10 @@ import { avoidLensesForDate, energyRailFromProfile } from "../lib/scheduleStrate
 import type { Settings } from "../lib/settings";
 import type { ParsedInput } from "../lib/syntax";
 import ConfirmPopover from "./ConfirmPopover";
-import { DURATION_PRESETS } from "./InboxPanel";
 import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
 import SubtaskList from "./SubtaskList";
+import { RecurrenceTrigger, TaskAttrRow } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import "./ScheduleCanvas.css";
 
@@ -3908,115 +3905,49 @@ function ScheduleCanvas({
               }
             />
           </div>
-          {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
-              attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
-              （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
-            <div className="inbox-todo-attr-row">
-              {!detailTask.allDay && (
-                <div className="inbox-pill-group">
-                  <Timer
-                    size={14}
-                    strokeWidth={2}
-                    className="inbox-pill-icon"
-                    aria-label="耗时"
-                  />
-                  {DURATION_PRESETS.map((p) => {
-                    const active =
-                      detailTask.end !== undefined &&
-                      Math.round((detailTask.end - detailTask.start) * 60) ===
-                        p.minutes;
-                    return (
-                      <button
-                        key={p.minutes}
-                        type="button"
-                        aria-pressed={active}
-                        className={`inbox-todo-duration${active ? " on" : ""}`}
-                        onClick={(e) => applyDetailDuration(p.minutes, e)}
-                      >
-                        {p.label}
-                      </button>
-                    );
-                  })}
-                </div>
-              )}
-              <div className="inbox-pill-group">
-                <Flag
-                  size={14}
-                  strokeWidth={2}
-                  className="inbox-pill-icon"
-                  aria-label="优先级"
-                />
-                {(["high", "medium", "low"] as const).map((pl) => (
-                  <button
-                    key={pl}
-                    type="button"
-                    aria-pressed={detailTask.priority === pl}
-                    style={{ color: PRIORITY_COLORS[pl] }}
-                    className={`inbox-todo-prio-item${detailTask.priority === pl ? " on" : ""}`}
-                    aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                    title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                    onClick={() => {
-                      // 点已激活优先级不进三问缓冲（口径同 commitNote/finishTitle
-                      // 的变更守卫）——否则"仅修改此日程"会实体化一条零变更例外行
-                      if (pl !== detailTask.priority)
-                        queueEdit({ priority: pl });
-                    }}
-                  >
-                    <i />
-                  </button>
-                ))}
-              </div>
-            </div>
+          {/* 全天日程（2026-12-22 统一批）：容器挂 allday 修饰类，属性行与时间行
+              切单列铺满——隐藏耗时与时间后剩「优先级」「重复」各占整行，无半栏悬空 */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " allday" : ""}`}>
+            {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批；2026-12-22 改复用共享
+                TaskAttrRow）：耗时｜优先级一行、重复｜日期一行（与收件箱编辑区同构）；
+                改期确认钮在 footer 操作行；重复面板/日期面板展开占满整行；耗时钮
+                透传点击事件供重复系列三问气泡锚定 */}
+            <TaskAttrRow
+              showDuration={!detailTask.allDay}
+              activeMinutes={
+                detailTask.allDay || detailTask.end === undefined
+                  ? undefined
+                  : Math.round((detailTask.end - detailTask.start) * 60)
+              }
+              priority={detailTask.priority}
+              onPickDuration={(p, e) => applyDetailDuration(p.minutes, e)}
+              onPickPriority={(pl) => {
+                // 点已激活优先级不进三问缓冲（口径同 commitNote/finishTitle
+                // 的变更守卫）——否则"仅修改此日程"会实体化一条零变更例外行
+                if (pl !== detailTask.priority) queueEdit({ priority: pl });
+              }}
+            />
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
-                  "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
-                  单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              {/* 重复触发药丸（2026-12-22 统一批）：复用收件箱共享 RecurrenceTrigger
+                  （与右侧 WhenPicker 药丸同高同底无边框）——改的是系列字段；例外行
+                  （"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全
+                  闸），入口禁用只读 */}
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
diff --git a/src/components/TaskEditControls.tsx b/src/components/TaskEditControls.tsx
--- a/src/components/TaskEditControls.tsx
+++ b/src/components/TaskEditControls.tsx
@@ -4,7 +4,10 @@
 // 3. TaskAttrRow：耗时 4 档 + 优先级三圆点（Grid 1fr 1fr，含 aria-pressed 与 title）
 // 4. RecurrenceControl：重复药丸（aria-expanded）+ 整行展开面板（外点与 Esc 收起）
 // 样式全部沿用 InboxPanel.css 单源类族（.inbox-todo-* / .inbox-pill-group）。
+// 2026-12-22 全站参数区统一批：对话框草案编辑区 / 日历详情浮层 / 桌面小部件详情
+// 弹层同样消费本模块——2×2 等宽网格（attr-row + time-row）为全站唯一视觉标准。
 import { useEffect, useLayoutEffect, useRef } from "react";
+import type { MouseEvent as ReactMouseEvent } from "react";
 import { ChevronDown, Flag, Repeat, Timer } from "lucide-react";
 import {
   NOTE_MAX_LEN,
@@ -32,6 +35,23 @@ const PRIORITY_LABELS: Record<Task["priority"], string> = {
   low: "低",
 };
 
+// 后端/草案优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键：
+// 数据源页与对话框草案编辑区共用（草案 payload 的 priority 是数字）
+export const prioLabel = (n: number): Task["priority"] =>
+  n === 1 ? "high" : n === 3 ? "low" : "medium";
+export const PRIO_NUM: Record<Task["priority"], number> = { high: 1, medium: 2, low: 3 };
+
+// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
+// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
+export const anchorOffsetOf = (start: string | undefined): number | undefined => {
+  if (!start) return undefined;
+  const d = new Date(`${start.slice(0, 10)}T00:00`);
+  if (Number.isNaN(d.getTime())) return undefined;
+  const t0 = new Date();
+  t0.setHours(0, 0, 0, 0);
+  return Math.round((d.getTime() - t0.getTime()) / 86400000);
+};
+
 const WEEKDAY_ARIA: Record<number, string> = {
   1: "周一",
   2: "周二",
@@ -90,38 +110,48 @@ export function TaskNoteInput({
 export function TaskAttrRow({
   activeMinutes,
   priority,
+  showDuration = true,
   onPickDuration,
   onPickPriority,
 }: {
   activeMinutes: number | undefined;
   priority: Task["priority"];
-  onPickDuration: (preset: (typeof DURATION_PRESETS)[number]) => void;
+  // 全天日程无耗时语义（日历/小部件详情浮层）——隐藏耗时组，剩优先级组由
+  // 容器单列规则铺满
+  showDuration?: boolean;
+  // 透传点击事件：日历详情浮层按耗时钮位置锚定重复系列三问气泡
+  onPickDuration: (
+    preset: (typeof DURATION_PRESETS)[number],
+    e: ReactMouseEvent<HTMLButtonElement>,
+  ) => void;
   onPickPriority: (priority: Task["priority"]) => void;
 }) {
   return (
     <div className="inbox-todo-edit-row inbox-todo-attr-row">
-      <div className="inbox-pill-group" role="group" aria-label="预计耗时">
-        <Timer
-          size={14}
-          strokeWidth={2}
-          className="inbox-pill-icon"
-          aria-hidden="true"
-        />
-        {DURATION_PRESETS.map((p) => {
-          const active = activeMinutes === p.minutes;
-          return (
-            <button
-              key={p.minutes}
-              type="button"
-              aria-pressed={active}
-              className={`inbox-todo-duration${active ? " on" : ""}`}
-              onClick={() => onPickDuration(p)}
-            >
-              {p.label}
-            </button>
-          );
-        })}
-      </div>
+      {showDuration && (
+        <div className="inbox-pill-group" role="group" aria-label="预计耗时">
+          <Timer
+            size={14}
+            strokeWidth={2}
+            className="inbox-pill-icon"
+            aria-hidden="true"
+          />
+          {DURATION_PRESETS.map((p) => {
+            const active = activeMinutes === p.minutes;
+            return (
+              <button
+                key={p.minutes}
+                type="button"
+                aria-pressed={active}
+                className={`inbox-todo-duration${active ? " on" : ""}`}
+                onClick={(e) => onPickDuration(p, e)}
+              >
+                {p.label}
+              </button>
+            );
+          })}
+        </div>
+      )}
       <div className="inbox-pill-group" role="group" aria-label="优先级">
         <Flag
           size={14}
@@ -221,9 +251,12 @@ export function RecurrencePanel({
   onClose: () => void;
   onChange: (next: Recurrence | undefined) => void;
 }) {
+  // 点外即收：面板/重复药丸/日期药丸外的点击关闭（2026-12-22 由 pointerdown 改听 click——
+  // 面板是网格内流行，pointerdown 即收会让下方按钮在 pointerup 前位移、click 被吞；
+  // 与 WhenPicker 同步改法，互斥语义不变）
   useEffect(() => {
     if (!open) return;
-    const onDown = (e: PointerEvent) => {
+    const onClick = (e: MouseEvent) => {
       const el = e.target as HTMLElement;
       if (
         el.closest(
@@ -239,10 +272,10 @@ export function RecurrencePanel({
         onClose();
       }
     };
-    document.addEventListener("pointerdown", onDown);
+    document.addEventListener("click", onClick);
     document.addEventListener("keydown", onKey, true);
     return () => {
-      document.removeEventListener("pointerdown", onDown);
+      document.removeEventListener("click", onClick);
       document.removeEventListener("keydown", onKey, true);
     };
     // eslint-disable-next-line react-hooks/exhaustive-deps
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -13,7 +13,9 @@
 // CalendarSync，hover 提示即「按所选时间排期/改期/改时间」；数据源走确认钮），
 // 用户定稿「面板只负责选，确认一个入口」；WhenTimePicker 同步改受控草稿模式
 // （value/onChange，展开时装载当前执行时刻，点时/分写草稿、改期钮提交——与
-// 单次卡改期钮同为确认语义）。
+// 单次卡改期钮同为确认语义）。2026-12-22 增两个向后兼容可选属性：allowClear
+// （默认开；排期草案关闭——该路径清空后确认会静默回退原时间，按钮即误导）与
+// placeholder（默认「选择时间」；任务拆解草案留空即落收件箱，占位文案点明去向）。
 import { useEffect, useRef, useState } from "react";
 import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
 
@@ -133,6 +135,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +146,10 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮是否渲染（默认渲染）；关闭后时间只能改不能清
+  allowClear?: boolean;
+  // 未选值时药丸占位文案
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -158,10 +166,14 @@ export default function WhenPicker({
     });
   // 点外即收（内置，原收件箱行为）：面板开着时点组件外任意处收起；点药丸本身
   // 走 onClick toggle、面板内交互（日格/时间列）豁免。消费侧其他药丸（如收件
-  // 箱重复药丸）不在豁免清单——点它收起本面板，互斥由消费侧 onClick 兜底
+  // 箱重复药丸）不在豁免清单——点它收起本面板，互斥由消费侧 onClick 兜底。
+  // 2026-12-22 改听 click（原 pointerdown）：面板是网格内流行，pointerdown 即收会让
+  // 下方按钮在 pointerup 前位移，click 落到公共祖先上被吞（草案编辑区开着重复面板
+  // 点「确认采纳」无响应的根因）；click 在目标处理完之后才收，互斥语义不变（消费侧
+  // onClick 先于本监听执行，再收一次已是关闭态）
   useEffect(() => {
     if (!open) return;
-    const onDown = (e: PointerEvent) => {
+    const onClick = (e: MouseEvent) => {
       if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when"))
         return;
       onOpenChange(false);
@@ -172,10 +184,10 @@ export default function WhenPicker({
         onOpenChange(false);
       }
     };
-    document.addEventListener("pointerdown", onDown);
+    document.addEventListener("click", onClick);
     document.addEventListener("keydown", onKey, true);
     return () => {
-      document.removeEventListener("pointerdown", onDown);
+      document.removeEventListener("click", onClick);
       document.removeEventListener("keydown", onKey, true);
     };
     // eslint-disable-next-line react-hooks/exhaustive-deps
@@ -196,7 +208,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +255,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear=false 不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
@@ -302,10 +316,11 @@ export function WhenTimePicker({
   open: boolean;
   onOpenChange: (open: boolean) => void;
 }) {
-  // 点外即收（同 WhenPicker 模式：药丸与面板外任意处收起）
+  // 点外即收（同 WhenPicker 模式：药丸与面板外任意处收起；2026-12-22 同步改听 click，
+  // 理由见 WhenPicker 注释）
   useEffect(() => {
     if (!open) return;
-    const onDown = (e: PointerEvent) => {
+    const onClick = (e: MouseEvent) => {
       if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when"))
         return;
       onOpenChange(false);
@@ -316,10 +331,10 @@ export function WhenTimePicker({
         onOpenChange(false);
       }
     };
-    document.addEventListener("pointerdown", onDown);
+    document.addEventListener("click", onClick);
     document.addEventListener("keydown", onKey, true);
     return () => {
-      document.removeEventListener("pointerdown", onDown);
+      document.removeEventListener("click", onClick);
       document.removeEventListener("keydown", onKey, true);
     };
     // eslint-disable-next-line react-hooks/exhaustive-deps
diff --git a/src/lib/draftEdit.test.ts b/src/lib/draftEdit.test.ts
new file mode 100644
--- /dev/null
+++ b/src/lib/draftEdit.test.ts
@@ -0,0 +1,137 @@
+import { describe, expect, it } from "vitest";
+import { buildDraftDecisions, loadDraftEdits } from "./draftEdit";
+
+const start = "2026-12-23T09:00:00";
+const weekly = { freq: "weekly" as const, weekdays: [1, 3, 5] };
+
+describe("loadDraftEdits", () => {
+  it("loads defaults: 0 minutes = unpicked, medium priority, start truncated to 16 chars, recurrence null", () => {
+    expect(
+      loadDraftEdits([
+        { title: "A", duration: 30, priority: 1, start, recurrence: weekly },
+        { title: "B" },
+      ]),
+    ).toEqual([
+      { title: "A", minutes: 30, priority: 1, start: "2026-12-23T09:00", recurrence: weekly },
+      { title: "B", minutes: 0, priority: 2, start: "", recurrence: null },
+    ]);
+  });
+});
+
+describe("buildDraftDecisions", () => {
+  const source = [
+    { title: "写周报", duration: 60, priority: 2, start, recurrence: null },
+    { title: "复盘会", duration: 30, priority: 1, start: "2026-12-24T14:00:00" },
+  ];
+  const edits = loadDraftEdits(source);
+
+  it("schedule: passes recurrence_rule only when the recurrence actually changed", () => {
+    const untouched = buildDraftDecisions("schedule", ["i0", "i1"], source, edits, new Set());
+    expect(untouched[0].entry).not.toHaveProperty("recurrence_rule");
+    // 条目本身带重复预设（如数据源页组装）且未改动 → 同样不透传，避免覆盖原任务字段
+    expect(untouched[1].entry).not.toHaveProperty("recurrence_rule");
+
+    const changed = buildDraftDecisions(
+      "schedule",
+      ["i0", "i1"],
+      source,
+      [
+        { ...edits[0], recurrence: weekly },
+        { ...edits[1], start: "2026-12-24T15:30" },
+      ],
+      new Set(),
+    );
+    expect(changed[0].entry).toEqual({
+      title: "写周报",
+      duration: 60,
+      priority: 2,
+      start,
+      recurrence_rule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
+    });
+    expect(changed[1].entry).toEqual({
+      title: "复盘会",
+      duration: 30,
+      priority: 1,
+      start: "2026-12-24T15:30:00",
+    });
+  });
+
+  it("schedule: weekly weekday order alone is not a change; clearing an existing rule passes null", () => {
+    const src = [{ title: "晨会", duration: 15, start, recurrence: weekly }];
+    const same = buildDraftDecisions(
+      "schedule",
+      ["i0"],
+      src,
+      [{ ...loadDraftEdits(src)[0], recurrence: { freq: "weekly", weekdays: [5, 1, 3] } }],
+      new Set(),
+    );
+    expect(same[0].entry).not.toHaveProperty("recurrence_rule");
+
+    const cleared = buildDraftDecisions(
+      "schedule",
+      ["i0"],
+      src,
+      [{ ...loadDraftEdits(src)[0], recurrence: null }],
+      new Set(),
+    );
+    expect(cleared[0].entry).toMatchObject({ recurrence_rule: null });
+  });
+
+  it("schedule: empty start falls back to the original time (no clear button path)", () => {
+    const [d] = buildDraftDecisions(
+      "schedule",
+      ["i0"],
+      source,
+      [{ ...edits[0], start: "", minutes: 0 }],
+      new Set(),
+    );
+    expect(d.entry).toMatchObject({ start, duration: 60 });
+  });
+
+  it("split: empty start passes null so the block lands in the inbox unscheduled", () => {
+    const splitSrc = [
+      { title: "调研", duration: 45, priority: 3, start: "2026-12-23T10:00:00" },
+      { title: "撰写", duration: 45, start: null },
+    ];
+    const splitEdits = loadDraftEdits(splitSrc);
+    const out = buildDraftDecisions(
+      "split",
+      ["s0", "s1"],
+      splitSrc,
+      [splitEdits[0], splitEdits[1]],
+      new Set(),
+    );
+    expect(out[0].entry).toMatchObject({ start: "2026-12-23T10:00:00", priority: 3 });
+    // 原本就无空档（start null）→ 保持 null；清空已选时间同样 → null
+    expect(out[1].entry).toMatchObject({ start: null });
+    expect(
+      buildDraftDecisions(
+        "split",
+        ["s0"],
+        splitSrc,
+        [{ ...splitEdits[0], start: "" }],
+        new Set(),
+      )[0].entry,
+    ).toMatchObject({ start: null });
+  });
+
+  it("inbox / minutes carry duration + priority only; hardtask is title-only; removed rows reject", () => {
+    const inboxSrc = [
+      { title: "买菜", duration: null, priority: null },
+      { title: "  ", duration: 20 },
+    ];
+    const inbox = buildDraftDecisions("inbox", ["a", "b"], inboxSrc, loadDraftEdits(inboxSrc), new Set([1]));
+    expect(inbox[0].entry).toEqual({ title: "买菜", duration: null, priority: 2 });
+    expect(inbox[1]).toEqual({ item_id: "b", action: "reject" });
+
+    const steps = [{ title: "第一步" }, { title: "第二步" }];
+    const hard = buildDraftDecisions(
+      "hardtask",
+      ["h0", "h1"],
+      steps,
+      [{ ...loadDraftEdits(steps)[0], title: "  改名  " }, loadDraftEdits(steps)[1]],
+      new Set(),
+    );
+    expect(hard[0].entry).toEqual({ title: "改名" });
+  });
+});
diff --git a/src/lib/draftEdit.ts b/src/lib/draftEdit.ts
new file mode 100644
--- /dev/null
+++ b/src/lib/draftEdit.ts
@@ -0,0 +1,69 @@
+// 对话框草案卡编辑态 → 结算决定（2026-12-22 参数区统一批抽出，纯逻辑可直测）：
+// 条目按下标对位，被标删行走 reject；保留条目走 modify 携带编辑后 entry。
+// - schedule：start 留空回落原时间（排期草案时间必填，面板内无「清除」）；
+//   recurrence_rule 仅在编辑态实际改动重复规则时透传——不透传即不覆盖既有
+//   收件箱任务的原始重复字段（后端 modify 只 patch overlay 里出现的键）
+// - split：start 留空传 null = 保留该拆解任务块但暂不排期、落入收件箱
+// - hardtask：纯标题行，不带耗时/优先级
+import { TITLE_MAX_LEN, type Recurrence } from "../data/tasks";
+import type { ProposalDecision } from "./ai";
+import { toRrule } from "./rrule";
+
+export type DraftEditSource = {
+  title: string;
+  duration?: number | null;
+  priority?: number | null;
+  start?: string | null;
+  recurrence?: Recurrence | null;
+};
+
+export type DraftEditItem = {
+  title: string;
+  minutes: number;
+  priority: number;
+  start: string;
+  recurrence: Recurrence | null;
+};
+
+// 进入编辑时装载编辑条目（与 editSource 按下标对位）：未估时 0 = 未选，优先级缺省中
+export const loadDraftEdits = (source: DraftEditSource[]): DraftEditItem[] =>
+  source.map((it) => ({
+    title: it.title,
+    minutes: it.duration ?? 0,
+    priority: it.priority ?? 2,
+    start: (it.start ?? "").slice(0, 16),
+    recurrence: it.recurrence ?? null,
+  }));
+
+export function buildDraftDecisions(
+  // AiProposal["kind"] 原样传入（编辑区只对 EDITABLE_KINDS 渲染；其余 kind 行为同 inbox）
+  kind: string,
+  itemIds: string[],
+  source: DraftEditSource[],
+  edits: DraftEditItem[],
+  removed: Set<number>,
+): ProposalDecision[] {
+  return itemIds.map((item_id, i): ProposalDecision => {
+    if (removed.has(i)) return { item_id, action: "reject" };
+    const it = source[i], d = edits[i];
+    return {
+      item_id,
+      action: "modify",
+      entry: {
+        title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
+        ...(kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
+        ...(kind === "schedule"
+          ? {
+              start: d.start ? `${d.start}:00` : it.start,
+              // 序列化后比较：weekly 星期序差异不算改动（toRrule 升序稳定）
+              ...(toRrule(d.recurrence) !== toRrule(it.recurrence ?? null)
+                ? { recurrence_rule: toRrule(d.recurrence) }
+                : {}),
+            }
+          : kind === "split"
+            ? { start: d.start ? `${d.start}:00` : null }
+            : {}),
+      },
+    };
+  });
+}
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -12,14 +12,12 @@ import {
   Check,
   ChevronDown,
   Clock,
-  Flag,
   Home,
   Inbox,
   ListTree,
   Pin,
   PinOff,
   Repeat,
-  Timer,
   Trash2,
   X,
 } from "lucide-react";
@@ -34,7 +32,6 @@ import {
   isScheduled,
   NOTE_MAX_LEN,
   occursOn,
-  PRIORITY_COLORS,
   recurrenceText,
   TITLE_MAX_LEN,
   type ScheduledTask,
@@ -69,7 +66,6 @@ import SeriesScopeAsk, {
 } from "../components/SeriesScopeAsk";
 import SubtaskList from "../components/SubtaskList";
 import {
-  DURATION_PRESETS,
   RecurrencePanel,
   RecurrenceTrigger,
   TaskAttrRow,
@@ -1791,60 +1787,22 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
-                <div className="inbox-todo-attr-row">
-                  {!detailTask.allDay && (
-                    <div className="inbox-pill-group" role="group" aria-label="耗时">
-                      <Timer
-                        size={14}
-                        strokeWidth={2}
-                        className="inbox-pill-icon"
-                        aria-hidden="true"
-                      />
-                      {DURATION_PRESETS.map((p) => {
-                        const active =
-                          detailTask.end !== undefined &&
-                          Math.round((detailTask.end - detailTask.start) * 60) ===
-                            p.minutes;
-                        return (
-                          <button
-                            key={p.minutes}
-                            type="button"
-                            aria-pressed={active}
-                            className={`inbox-todo-duration${active ? " on" : ""}`}
-                            onClick={() => applyDetailDuration(p.minutes)}
-                          >
-                            {p.label}
-                          </button>
-                        );
-                      })}
-                    </div>
-                  )}
-                  <div className="inbox-pill-group" role="group" aria-label="优先级">
-                    <Flag
-                      size={14}
-                      strokeWidth={2}
-                      className="inbox-pill-icon"
-                      aria-hidden="true"
-                    />
-                    {(["high", "medium", "low"] as const).map((pl) => (
-                      <button
-                        key={pl}
-                        type="button"
-                        aria-pressed={detailTask.priority === pl}
-                        style={{ color: PRIORITY_COLORS[pl] }}
-                        className={`inbox-todo-prio-item${detailTask.priority === pl ? " on" : ""}`}
-                        aria-label={`优先级${{ high: "高", medium: "中", low: "低" }[pl]}`}
-                        onClick={() => {
-                          if (pl !== detailTask.priority)
-                            queueEdit({ priority: pl });
-                        }}
-                      >
-                        <i />
-                      </button>
-                    ))}
-                  </div>
-                </div>
+              {/* 全天日程挂 allday 修饰类（2026-12-22 统一批）：属性行/时间行单列铺满 */}
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " allday" : ""}`}>
+                {/* 任务属性行（2026-12-22 改复用共享 TaskAttrRow，与日历浮层同构） */}
+                <TaskAttrRow
+                  showDuration={!detailTask.allDay}
+                  activeMinutes={
+                    detailTask.allDay || detailTask.end === undefined
+                      ? undefined
+                      : Math.round((detailTask.end - detailTask.start) * 60)
+                  }
+                  priority={detailTask.priority}
+                  onPickDuration={(p) => applyDetailDuration(p.minutes)}
+                  onPickPriority={(pl) => {
+                    if (pl !== detailTask.priority) queueEdit({ priority: pl });
+                  }}
+                />
                 <div className="inbox-todo-time-row">
                   <RecurrenceTrigger
                     recurrence={detailTask.recurrence}

```

---

### run-02
改动统计：(none)
探针：lint=0 tsc=0；单测 93 通过 / 0 失败；冒烟退出码 0；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:draft-edit": "node scripts/smoke-draft-edit-layout.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-draft-edit-layout.mjs b/scripts/smoke-draft-edit-layout.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-draft-edit-layout.mjs
@@ -0,0 +1,588 @@
+/**
+ * 日程助手草案编辑区与全站日程详情编辑区布局统一（2026-12-22）端到端冒烟：
+ *   隔离 CLARA_DATA_DIR 后端 + Vite 前端 + Playwright Chromium（零 LLM：草案由
+ *   后端 services 直接种入隔离库，结算走真实 decide 接口）
+ *
+ * 覆盖闭环：
+ *   1. schedule 草案编辑态：首行「耗时｜优先级」+ 次行「重复｜时间」2×2 等宽列对齐
+ *      （跨行列边界一致）、无外露「入收件箱」钮、时间面板无「清除」钮、面板互斥、
+ *      Esc 先收面板再退编辑、取消后干净复位、改重复规则确认后写入任务字段
+ *      （已有收件箱任务未改重复 → 原始 recurrence_rule 保留）
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与首行左右齐平、
+ *      面板内「清除」后占位「暂入收件箱 · 选择时间」、确认后该块落收件箱（无 start）
+ *   3. inbox / minutes 草案编辑态：仅单行等宽两列「耗时｜优先级」
+ *   4. 日历详情浮层：重复药丸与时间药丸等高同底无边框、共享面板整行展开、
+ *      Esc 先收面板不关浮层；全天日程属性区单列铺满（主窗 + 桌面小部件）
+ *
+ * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 8000/1420 端口空闲）：
+ *   npm run smoke:draft-edit
+ */
+/* global console, getComputedStyle, process, fetch, setTimeout */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_PORT = 8000;
+const VITE_PORT = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+const APP_URL = `http://127.0.0.1:${VITE_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+const pad = (n) => String(n).padStart(2, "0");
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+function isoDateOffset(days) {
+  const d = new Date();
+  d.setDate(d.getDate() + days);
+  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
+}
+
+const TOMORROW = isoDateOffset(1);
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+/** 直接种入四类待处理草案（schedule / split / inbox / minutes）并落锚点消息。 */
+function seedProposals(pythonExe, dataDir) {
+  const code = `
+from datetime import datetime, timedelta
+from database import SessionLocal
+from schemas import TaskCreate
+from services import ai_data, tasks
+
+db = SessionLocal()
+day = datetime.now() + timedelta(days=1)
+def at(hm):
+    return f"{day:%Y-%m-%d}T{hm}:00"
+
+src = tasks.create_task(db, TaskCreate(title="年度规划草案", duration_mins=180))
+inbox_rec = tasks.create_task(db, TaskCreate(title="周报复盘", recurrence_rule="FREQ=WEEKLY;BYDAY=MO"))
+
+schedule = ai_data.create_proposal(db, kind="schedule", payload={
+    "headline": "已为你排好 3 项",
+    "draft_plan": [
+        {"task_id": None, "title": "排期·新人培训", "start": at("09:00"), "duration": 60, "priority": 2},
+        {"task_id": None, "title": "排期·客户回访", "start": at("14:00"), "duration": 30, "priority": 3},
+        {"task_id": inbox_rec.id, "title": "周报复盘", "start": at("16:00"), "duration": 45, "priority": 2,
+         "recurrence": {"freq": "weekly", "weekdays": [1]}},
+    ],
+})
+ai_data.append_message(db, role="assistant", content="已为你排好 3 项", proposal_id=schedule.id)
+
+split = ai_data.create_proposal(db, kind="split", payload={
+    "source_task_id": src.id, "source_title": src.title, "source_start": None,
+    "source_duration": 180, "source_priority": 2, "mode": "auto", "fallback_rule": False,
+    "headline": "已拆为 2 块", "rationale": "按两阶段推进。",
+    "items": [
+        {"title": "拆解·资料收集", "duration": 60, "start": at("10:00"), "priority": 2, "notes": None, "unscheduled_reason": None},
+        {"title": "拆解·方案撰写", "duration": 60, "start": at("11:00"), "priority": 2, "notes": None, "unscheduled_reason": None},
+    ],
+})
+ai_data.append_message(db, role="assistant", content="已为「年度规划草案」生成 2 个拆解任务块", proposal_id=split.id)
+
+inbox = ai_data.create_proposal(db, kind="inbox", payload={
+    "headline": "收到 2 条待办",
+    "items": [
+        {"title": "收件·整理笔记", "duration": 30, "priority": 2},
+        {"title": "收件·预约体检", "duration": None, "priority": 1},
+    ],
+})
+ai_data.append_message(db, role="assistant", content="收到 2 条待办", proposal_id=inbox.id)
+
+minutes = ai_data.create_proposal(db, kind="minutes", payload={
+    "headline": "提炼出 2 个行动项", "meeting_title": "周会",
+    "items": [
+        {"title": "纪要·发送纪要", "duration": 15, "priority": 2},
+        {"title": "纪要·更新看板", "duration": 30, "priority": 3},
+    ],
+})
+ai_data.append_message(db, role="assistant", content="提炼出 2 个行动项", proposal_id=minutes.id)
+`;
+  const res = spawnSync(pythonExe, ["-c", code], {
+    cwd: path.join(REPO, "backend"),
+    env: { ...process.env, CLARA_DATA_DIR: dataDir, PYTHONUTF8: "1" },
+    encoding: "utf8",
+  });
+  if (res.status !== 0) throw new Error(`种入草案失败：${res.stderr || res.stdout}`);
+}
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+/** 元素几何：x / right / width / height（取整到 0.5px） */
+async function box(locator) {
+  const b = await locator.boundingBox();
+  if (!b) throw new Error("元素不可见，无法取几何");
+  const r = (n) => Math.round(n * 2) / 2;
+  return { x: r(b.x), right: r(b.x + b.width), width: r(b.width), height: r(b.height) };
+}
+
+const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
+const sameBox = (a, b, what) =>
+  assert(
+    near(a.x, b.x) && near(a.width, b.width) && near(a.height, b.height),
+    `${what}：几何未对齐 ${JSON.stringify(a)} vs ${JSON.stringify(b)}`,
+  );
+
+/** 等宽两列断言：两子项 x/right 与容器外缘齐平、中缝居中、左右等宽 */
+async function assertTwoEqualColumns(container, left, right, what) {
+  const [c, l, r] = await Promise.all([box(container), box(left), box(right)]);
+  assert(near(l.x, c.x) && near(r.right, c.right), `${what}：子项外缘未与容器齐平 ${JSON.stringify({ c, l, r })}`);
+  assert(near(l.width, r.width), `${what}：两列不等宽 ${JSON.stringify({ l, r })}`);
+  assert(l.right <= r.x, `${what}：两列重叠 ${JSON.stringify({ l, r })}`);
+  return { c, l, r };
+}
+
+/** 计算样式取单值（断言用） */
+const styleOf = (locator, prop) => locator.evaluate((el, p) => getComputedStyle(el)[p], prop);
+
+/** 草案卡（按卡头类型文案定位） */
+const proposalCard = (page, kindLabel) =>
+  page.locator(".copilot-proposal").filter({ has: page.locator(".copilot-proposal-kind", { hasText: kindLabel }) }).last();
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-draft-edit-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer();
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let passed = false;
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: path.join(REPO, "backend"),
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { ai_enabled: true, default_view: "day" });
+    seedProposals(pythonExe, tmpDir);
+    // 日历详情浮层验证用：明天一条常规日程 + 明天一条全天日程；小部件验证用：今天一条全天日程
+    await apiJson("POST", "/api/tasks", {
+      title: "详情·常规日程",
+      start_time: `${TOMORROW}T15:00:00`,
+      end_time: `${TOMORROW}T15:30:00`,
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "详情·全天日程",
+      start_time: `${TOMORROW}T00:00:00`,
+      end_time: `${isoDateOffset(2)}T00:00:00`,
+      all_day: true,
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "小部件·全天日程",
+      start_time: `${isoDateOffset(0)}T00:00:00`,
+      end_time: `${TOMORROW}T00:00:00`,
+      all_day: true,
+    });
+    console.log(`[1/6] 隔离后端就绪，四类草案与详情验证任务已种入：${tmpDir}`);
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
+      {
+        cwd: REPO,
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(APP_URL, 25000, viteTail);
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    const page = await context.newPage();
+    const pageErrors = [];
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+
+    await page.goto(APP_URL, { waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
+    await sleep(600);
+
+    // —— Step A：schedule 草案编辑态 2×2 等宽网格 + 面板语义 + 互斥 + Esc ——
+    const scheduleCard = proposalCard(page, "排期草案");
+    await scheduleCard.waitFor({ state: "visible", timeout: 10000 });
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    const edit = scheduleCard.locator(".copilot-edit");
+    await edit.waitFor({ state: "visible", timeout: 5000 });
+    const rows = edit.locator(".copilot-edit-row");
+    assert((await rows.count()) === 3, `schedule 编辑行数期望 3，实际=${await rows.count()}`);
+    assert((await edit.getByRole("button", { name: "入收件箱" }).count()) === 0, "schedule 编辑区不应有外露「入收件箱」钮");
+
+    // 每行：首行耗时｜优先级、次行重复｜时间，两行同模板列对齐；跨行列边界一致
+    const colBoxes = [];
+    for (let i = 0; i < 3; i++) {
+      const row = rows.nth(i);
+      const attrPills = row.locator(".inbox-todo-attr-row > .inbox-pill-group");
+      assert((await attrPills.count()) === 2, `行 ${i} 首行药丸组数期望 2`);
+      assert((await row.getByRole("group", { name: "预计耗时" }).locator(".inbox-todo-duration").count()) === 4, `行 ${i} 耗时档位期望 4 档`);
+      assert((await row.getByRole("group", { name: "优先级" }).locator(".inbox-todo-prio-item").count()) === 3, `行 ${i} 优先级圆点期望 3 个`);
+      const repeatBar = row.locator(".inbox-todo-time-row > .inbox-todo-repeat-setting .inbox-todo-repeat-bar");
+      const when = row.locator(".inbox-todo-time-row > .inbox-todo-when");
+      const a = await assertTwoEqualColumns(row.locator(".inbox-todo-attr-row"), attrPills.nth(0), attrPills.nth(1), `行 ${i} 首行`);
+      const t = await assertTwoEqualColumns(row.locator(".inbox-todo-time-row"), repeatBar, when, `行 ${i} 次行`);
+      sameBox(a.l, t.l, `行 ${i} 左列（耗时 vs 重复）`);
+      sameBox(a.r, t.r, `行 ${i} 右列（优先级 vs 时间）`);
+      colBoxes.push(a);
+    }
+    for (let i = 1; i < 3; i++) {
+      sameBox(colBoxes[0].l, colBoxes[i].l, `跨行左列（行 0 vs 行 ${i}）`);
+      sameBox(colBoxes[0].r, colBoxes[i].r, `跨行右列（行 0 vs 行 ${i}）`);
+    }
+
+    // 时间面板：无「清除」钮；Esc 只收面板不退编辑；再 Esc 才退出编辑
+    const row0When = rows.nth(0).locator(".inbox-todo-time-row > .inbox-todo-when");
+    await row0When.click();
+    const whenPanel = rows.nth(0).locator(".inbox-todo-when-panel");
+    await whenPanel.waitFor({ state: "visible", timeout: 3000 });
+    assert((await whenPanel.getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应有「清除」钮");
+    // 面板整行：与次行容器左右外缘齐平
+    {
+      const [p, c] = [await box(whenPanel), await box(rows.nth(0).locator(".inbox-todo-time-row"))];
+      assert(near(p.x, c.x) && near(p.right, c.right), `时间面板未通栏 ${JSON.stringify({ p, c })}`);
+    }
+    await page.keyboard.press("Escape");
+    await whenPanel.waitFor({ state: "hidden", timeout: 3000 });
+    assert(await edit.isVisible(), "Esc 收面板后不应退出编辑态");
+    await page.keyboard.press("Escape");
+    await edit.waitFor({ state: "hidden", timeout: 3000 });
+
+    // 面板互斥：开重复面板 → 开时间面板收重复；换行开重复收他行时间面板
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    await edit.waitFor({ state: "visible", timeout: 3000 });
+    const repeatBar0 = rows.nth(0).locator(".inbox-todo-repeat-bar");
+    await repeatBar0.click();
+    const repPanel0 = rows.nth(0).locator(".inbox-todo-repeat-panel");
+    await repPanel0.waitFor({ state: "visible", timeout: 3000 });
+    assert((await edit.locator(".inbox-todo-when-panel").count()) === 0, "开重复面板时不应有时间面板");
+    {
+      const [p, c] = [await box(repPanel0), await box(rows.nth(0).locator(".inbox-todo-time-row"))];
+      assert(near(p.x, c.x) && near(p.right, c.right), `重复面板未通栏 ${JSON.stringify({ p, c })}`);
+    }
+    await row0When.click();
+    await repPanel0.waitFor({ state: "hidden", timeout: 3000 });
+    await whenPanel.waitFor({ state: "visible", timeout: 3000 });
+    await rows.nth(1).locator(".inbox-todo-repeat-bar").click();
+    await whenPanel.waitFor({ state: "hidden", timeout: 3000 });
+    const repPanel1 = rows.nth(1).locator(".inbox-todo-repeat-panel");
+    await repPanel1.waitFor({ state: "visible", timeout: 3000 });
+    assert((await edit.locator(".inbox-todo-repeat-panel").count()) === 1, "同卡不应同时展开两个重复面板");
+
+    // 取消：编辑态与面板全部复位；重开编辑重复规则回到原值（面板开着时 Esc 只收
+    // 面板不退编辑——重复面板同款分层）
+    await repPanel1.getByRole("button", { name: "每周" }).click();
+    assert((await rows.nth(1).locator(".inbox-todo-repeat-bar-value").textContent())?.includes("每周"), "选每周后摘要未更新");
+    await page.keyboard.press("Escape");
+    await repPanel1.waitFor({ state: "hidden", timeout: 3000 });
+    assert(await edit.isVisible(), "Esc 收重复面板后不应退出编辑态");
+    // 面板开着点「取消」：一击生效（不被点外即收截走），编辑态与面板一并复位
+    await rows.nth(1).locator(".inbox-todo-repeat-bar").click();
+    await repPanel1.waitFor({ state: "visible", timeout: 3000 });
+    await edit.getByRole("button", { name: "取消" }).click();
+    await edit.waitFor({ state: "hidden", timeout: 3000 });
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    await edit.waitFor({ state: "visible", timeout: 3000 });
+    assert((await edit.locator(".inbox-todo-repeat-panel, .inbox-todo-when-panel").count()) === 0, "重开编辑不应残留面板");
+    assert((await rows.nth(1).locator(".inbox-todo-repeat-bar-value").textContent())?.includes("不重复"), "取消后重开编辑未复位重复规则");
+
+    // 改重复规则确认 → 写入任务；未改重复的已有收件箱任务保留原始 recurrence_rule
+    await rows.nth(0).locator(".inbox-todo-repeat-bar").click();
+    await repPanel0.getByRole("button", { name: "每周" }).click();
+    await edit.getByRole("button", { name: "确认采纳" }).click();
+    await edit.waitFor({ state: "hidden", timeout: 10000 });
+    await scheduleCard.locator(".copilot-badge").waitFor({ state: "visible", timeout: 10000 });
+    const byTitle = async (title) => (await apiJson("GET", "/api/tasks")).find((t) => t.title === title);
+    const trained = await byTitle("排期·新人培训");
+    const visit = await byTitle("排期·客户回访");
+    const weekly = await byTitle("周报复盘");
+    assert(trained?.recurrence_rule?.startsWith("FREQ=WEEKLY;BYDAY="), `改每周后未写入任务：${JSON.stringify(trained?.recurrence_rule)}`);
+    assert(!visit?.recurrence_rule, `未改重复的条目不应带规则：${JSON.stringify(visit?.recurrence_rule)}`);
+    assert(
+      weekly?.recurrence_rule === "FREQ=WEEKLY;BYDAY=MO" && weekly?.start_time?.startsWith(`${TOMORROW}T16:00`),
+      `已有收件箱任务重复规则应保留原值且已排期：${JSON.stringify(weekly)}`,
+    );
+    console.log("[2/6] schedule 草案 2×2 等宽网格、无清除钮、面板互斥、Esc 分层、仅变更透传重复规则全绿 ✓");
+
+    // —— Step B：split 草案编辑态：无外露钮、时间药丸通栏、清除 → 暂入收件箱 ——
+    const splitCard = proposalCard(page, "任务拆解");
+    await splitCard.getByRole("button", { name: "编辑" }).click();
+    const splitEdit = splitCard.locator(".copilot-edit");
+    await splitEdit.waitFor({ state: "visible", timeout: 5000 });
+    assert((await splitEdit.getByRole("button", { name: "入收件箱" }).count()) === 0, "split 编辑区不应有外露「入收件箱」钮");
+    const splitRows = splitEdit.locator(".copilot-edit-row");
+    assert((await splitRows.count()) === 2, `split 编辑行数期望 2，实际=${await splitRows.count()}`);
+    for (let i = 0; i < 2; i++) {
+      const row = splitRows.nth(i);
+      assert((await row.locator(".inbox-todo-repeat-bar").count()) === 0, `split 行 ${i} 不应有重复药丸`);
+      const attrPills = row.locator(".inbox-todo-attr-row > .inbox-pill-group");
+      const a = await assertTwoEqualColumns(row.locator(".inbox-todo-attr-row"), attrPills.nth(0), attrPills.nth(1), `split 行 ${i} 首行`);
+      const when = row.locator(".inbox-todo-time-row > .inbox-todo-when");
+      const w = await box(when);
+      assert(near(w.x, a.c.x) && near(w.right, a.c.right), `split 行 ${i} 时间药丸未通栏与首行齐平 ${JSON.stringify({ w, a })}`);
+    }
+    const splitWhen0 = splitRows.nth(0).locator(".inbox-todo-time-row > .inbox-todo-when");
+    await splitWhen0.click();
+    const splitPanel = splitRows.nth(0).locator(".inbox-todo-when-panel");
+    await splitPanel.waitFor({ state: "visible", timeout: 3000 });
+    {
+      const [p, c] = [await box(splitPanel), await box(splitRows.nth(0).locator(".inbox-todo-time-row"))];
+      assert(near(p.x, c.x) && near(p.right, c.right), `split 时间面板未通栏 ${JSON.stringify({ p, c })}`);
+    }
+    await splitPanel.getByRole("button", { name: "清除" }).click();
+    assert(
+      (await splitWhen0.locator(".inbox-todo-when-text").textContent())?.includes("暂入收件箱 · 选择时间"),
+      "清除后占位文案应为「暂入收件箱 · 选择时间」",
+    );
+    assert(await splitPanel.isVisible(), "清除只清值不应关面板");
+    await page.keyboard.press("Escape");
+    await splitPanel.waitFor({ state: "hidden", timeout: 3000 });
+    assert(await splitEdit.isVisible(), "Esc 收面板后不应退出 split 编辑态");
+    await splitEdit.getByRole("button", { name: "确认采纳" }).click();
+    await splitEdit.waitFor({ state: "hidden", timeout: 10000 });
+    await splitCard.locator(".copilot-badge").waitFor({ state: "visible", timeout: 10000 });
+    const collected = await byTitle("拆解·资料收集");
+    const drafted = await byTitle("拆解·方案撰写");
+    assert(collected && !collected.start_time, `清除时间的拆解块应落收件箱（无 start）：${JSON.stringify(collected)}`);
+    assert(drafted?.start_time?.startsWith(`${TOMORROW}T11:00`), `未改时间的拆解块应按原时段落库：${JSON.stringify(drafted?.start_time)}`);
+    assert(!(await byTitle("年度规划草案")), "采纳拆解后原任务应退场");
+    console.log("[3/6] split 草案无外露钮、时间通栏、清除落收件箱全绿 ✓");
+
+    // —— Step C：inbox / minutes 草案编辑态仅单行等宽两列 ——
+    for (const [label, expected] of [["收件箱清单", 2], ["会后纪要", 2]]) {
+      const card = proposalCard(page, label);
+      await card.getByRole("button", { name: "编辑" }).click();
+      const cardEdit = card.locator(".copilot-edit");
+      await cardEdit.waitFor({ state: "visible", timeout: 5000 });
+      const cardRows = cardEdit.locator(".copilot-edit-row");
+      assert((await cardRows.count()) === expected, `${label} 编辑行数期望 ${expected}，实际=${await cardRows.count()}`);
+      for (let i = 0; i < expected; i++) {
+        const row = cardRows.nth(i);
+        assert((await row.locator(".inbox-todo-time-row").count()) === 0, `${label} 行 ${i} 不应有时间/重复行`);
+        const pills = row.locator(".inbox-todo-attr-row > .inbox-pill-group");
+        await assertTwoEqualColumns(row.locator(".inbox-todo-attr-row"), pills.nth(0), pills.nth(1), `${label} 行 ${i}`);
+      }
+      await cardEdit.getByRole("button", { name: "取消" }).click();
+      await cardEdit.waitFor({ state: "hidden", timeout: 3000 });
+    }
+    console.log("[4/6] inbox / minutes 草案单行等宽两列全绿 ✓");
+
+    // —— Step D：日历详情浮层（常规 + 全天）——
+    await page.reload({ waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 10000 });
+    await page.getByRole("button", { name: "后一天" }).click();
+    const normalCard = page.locator(".timeline-event.card:not(.ghost)").filter({ hasText: "详情·常规日程" }).first();
+    await normalCard.waitFor({ state: "visible", timeout: 8000 });
+    await normalCard.click();
+    const detail = page.locator(".schedule-detail");
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const attrs = detail.locator(".schedule-detail-attrs");
+    assert(!(await attrs.getAttribute("class"))?.includes("all-day"), "常规日程不应挂全天修饰类");
+    const dRepeatBar = attrs.locator(".inbox-todo-time-row .inbox-todo-repeat-bar");
+    const dWhen = attrs.locator(".inbox-todo-time-row > .inbox-todo-when");
+    const dDur = attrs.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(0);
+    const dPrio = attrs.locator(".inbox-todo-attr-row > .inbox-pill-group").nth(1);
+    const dAttr = await assertTwoEqualColumns(attrs.locator(".inbox-todo-attr-row"), dDur, dPrio, "详情属性行");
+    const d = await assertTwoEqualColumns(attrs.locator(".inbox-todo-time-row"), dRepeatBar, dWhen, "详情时间行");
+    sameBox(d.l, dAttr.l, "详情重复药丸 vs 耗时药丸（左列跨行）");
+    sameBox(d.r, dAttr.r, "详情时间药丸 vs 优先级药丸（右列跨行）");
+    assert((await styleOf(dRepeatBar, "border-top-width")) === "0px", "详情重复药丸应为无边框");
+    assert(
+      (await styleOf(dRepeatBar, "background-color")) === (await styleOf(dWhen, "background-color")),
+      "详情重复药丸与时间药丸底色不一致",
+    );
+    assert((await detail.locator(".schedule-detail-repeat-bar").count()) === 0, "历史独立描边重复条不应再渲染");
+    // 共享重复面板：整行展开；Esc 先收面板不关浮层
+    await dRepeatBar.click();
+    const dRepPanel = attrs.locator(".inbox-todo-repeat-panel");
+    await dRepPanel.waitFor({ state: "visible", timeout: 3000 });
+    {
+      const [p, c] = [await box(dRepPanel), await box(attrs.locator(".inbox-todo-time-row"))];
+      assert(near(p.x, c.x) && near(p.right, c.right), `详情重复面板未通栏 ${JSON.stringify({ p, c })}`);
+    }
+    await page.keyboard.press("Escape");
+    await dRepPanel.waitFor({ state: "hidden", timeout: 3000 });
+    assert(await detail.isVisible(), "Esc 收重复面板后不应关浮层");
+    await page.keyboard.press("Escape");
+    await detail.waitFor({ state: "hidden", timeout: 3000 });
+
+    // 全天日程：属性区单列铺满
+    const allDayCard = page.locator(".timeline-event.card.allday").filter({ hasText: "详情·全天日程" }).first();
+    await allDayCard.waitFor({ state: "visible", timeout: 8000 });
+    await allDayCard.click();
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const allAttrs = detail.locator(".schedule-detail-attrs.all-day");
+    await allAttrs.waitFor({ state: "visible", timeout: 3000 });
+    assert((await allAttrs.locator(".inbox-todo-when").count()) === 0, "全天日程不应有时间药丸");
+    for (const sel of [".inbox-todo-attr-row", ".inbox-todo-time-row"]) {
+      const cols = await styleOf(allAttrs.locator(sel), "grid-template-columns");
+      assert(cols && !cols.includes(" "), `全天日程 ${sel} 应为单列轨道，实际=${cols}`);
+    }
+    const allC = await box(allAttrs);
+    const allPrio = await box(allAttrs.locator(".inbox-todo-attr-row > .inbox-pill-group"));
+    const allRep = await box(allAttrs.locator(".inbox-todo-repeat-bar"));
+    assert(near(allPrio.x, allC.x) && near(allPrio.right, allC.right), `全天优先级药丸未铺满 ${JSON.stringify({ allC, allPrio })}`);
+    assert(near(allRep.x, allC.x) && near(allRep.right, allC.right), `全天重复药丸未铺满 ${JSON.stringify({ allC, allRep })}`);
+    await page.keyboard.press("Escape");
+    await detail.waitFor({ state: "hidden", timeout: 3000 });
+    console.log("[5/6] 日历详情浮层：重复药丸同高同底无边框、共享面板整行、全天单列铺满全绿 ✓");
+
+    // —— Step E：桌面小部件详情弹层全天单列铺满 ——
+    const widgetPage = await context.newPage();
+    widgetPage.on("pageerror", (e) => pageErrors.push(`widget: ${e.message}`));
+    await widgetPage.goto(`${APP_URL}/widget.html`, { waitUntil: "networkidle" });
+    await widgetPage.getByRole("tab", { name: /今日/ }).click();
+    // 全天条只有一条时点整条直达详情浮层
+    await widgetPage.locator(".widget-allday-toggle").click();
+    const widgetDetail = widgetPage.locator(".schedule-detail");
+    await widgetDetail.waitFor({ state: "visible", timeout: 5000 });
+    const widgetAttrs = widgetDetail.locator(".schedule-detail-attrs.all-day");
+    await widgetAttrs.waitFor({ state: "visible", timeout: 3000 });
+    for (const sel of [".inbox-todo-attr-row", ".inbox-todo-time-row"]) {
+      const cols = await styleOf(widgetAttrs.locator(sel), "grid-template-columns");
+      assert(cols && !cols.includes(" "), `小部件全天 ${sel} 应为单列轨道，实际=${cols}`);
+    }
+    const wC = await box(widgetAttrs);
+    const wPrio = await box(widgetAttrs.locator(".inbox-todo-attr-row > .inbox-pill-group"));
+    const wRep = await box(widgetAttrs.locator(".inbox-todo-repeat-bar"));
+    assert(near(wPrio.x, wC.x) && near(wPrio.right, wC.right), `小部件全天优先级药丸未铺满 ${JSON.stringify({ wC, wPrio })}`);
+    assert(near(wRep.x, wC.x) && near(wRep.right, wC.right), `小部件全天重复药丸未铺满 ${JSON.stringify({ wC, wRep })}`);
+    await widgetPage.close();
+
+    assert(pageErrors.length === 0, `页面存在未捕获异常：${pageErrors.join("; ")}`);
+    passed = true;
+    console.log("[6/6] 桌面小部件全天详情单列铺满全绿 ✓");
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error("E2E 冒烟失败：", err);
+  process.exit(1);
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -547,15 +547,9 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
-}
+/* 参数行（2026-12-22 布局统一批）：首行「耗时｜优先级」走共享 TaskAttrRow
+   （.inbox-todo-attr-row Grid 1fr 1fr），次行走 .inbox-todo-time-row 同模板——
+   类族与样式全部在 InboxPanel.css 单源，本文件零副本 */
 
 .copilot-edit-actions {
   display: flex;
@@ -733,10 +727,10 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
+/* 任务拆解草案次行：时间药丸跨两列轨道通栏占满整行（与首行 attr-row 左右外缘
+   严格齐平；面板本就 grid-column 1/-1 整行） */
+.copilot-edit-when-full > .inbox-todo-when {
+  grid-column: 1 / -1;
 }
 
 .copilot-split-fallback-hint {
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,7 +1,7 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
@@ -30,11 +30,13 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { anchorOffsetOf, PRIO_NUM, prioLabel, TITLE_MAX_LEN, type Recurrence } from "../data/tasks";
+import { recurrenceRuleOverlay } from "../lib/rrule";
+// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22 布局统一
+// 批收口）：属性行 / 重复药丸 + 面板 / 时间药丸全部复用 TaskEditControls 与
+// WhenPicker 共享积木及 InboxPanel.css 单源网格类族，不再本地手写药丸副本
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import { RecurrencePanel, RecurrenceTrigger, TaskAttrRow } from "./TaskEditControls";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
@@ -129,14 +131,17 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [traceOpen, setTraceOpen] = useState(false);
   // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
   // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
-  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
+  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）；recurrence
+  // 仅 schedule 条目有（排期草案编辑态可改重复规则，2026-12-22）
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string; recurrence: Recurrence | null }[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
   // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
   const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  // 重复面板下标：与时间面板全局互斥（打开任一面板自动关另一面板及同卡其他行）
+  const [repIdx, setRepIdx] = useState<number | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -224,7 +229,7 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
   // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null; recurrence?: Recurrence | null }[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
@@ -238,27 +243,38 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       minutes: it.duration ?? 0,
       priority: it.priority ?? 2,
       start: (it.start ?? "").slice(0, 16),
+      recurrence: it.recurrence ?? null,
     })));
     setRemoved(new Set());
     setWhenIdx(openWhenIdx);
+    setRepIdx(null);
     setEditing(true);
   };
+  // 取消编辑：编辑态与两类面板一并复位，重开编辑从干净态起步
+  const cancelEdit = () => {
+    setEditing(false);
+    setWhenIdx(null);
+    setRepIdx(null);
+  };
 
   const confirmEdit = async () => {
     const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
       if (removed.has(i)) return { item_id, action: "reject" };
       const it = editSource[i], d = edits[i];
+      // 重复规则仅 schedule 条目且相对原值实际改动才透传（后端对已有收件箱任务
+      // 只在载荷带 recurrence_rule 键时才改字段——改其他属性绝不误抹原始规则）
+      const recurrenceRule = proposal.kind === "schedule" ? recurrenceRuleOverlay(d.recurrence, it.recurrence) : undefined;
       return { item_id, action: "modify", entry: {
         title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
         ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
         ...(proposal.kind === "schedule"
-          ? { start: d.start ? `${d.start}:00` : it.start }
+          ? { start: d.start ? `${d.start}:00` : it.start, ...(recurrenceRule !== undefined ? { recurrence_rule: recurrenceRule } : {}) }
           : proposal.kind === "split"
             ? { start: d.start ? `${d.start}:00` : null }
             : {}),
       } };
     });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    if (await submit(items)) cancelEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -459,17 +475,21 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       )}
 
       {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡；2026-12-22 布局统一批
+          收口为收件箱/数据源页同款 2×2 等宽网格——schedule 首行「耗时｜优先级」
+          + 次行「重复｜时间」、split 首行同款 + 次行时间药丸通栏（留空 = 暂入
+          收件箱，占位文案明示；原外露「入收件箱」钮退役）、inbox 与 minutes 仅
+          首行、hardtask 纯标题；统一条目删除：标删行灰化划线可恢复，确认时整组
+          在后端同时提交。面板单开互斥：时间面板与重复面板全局只开一个 */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            // 面板开着时 Esc 由面板自身（capture + stopPropagation）先收；此处兜底：
+            // 非合成态且两类面板均关闭才退出编辑态，不丢编辑
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null && repIdx === null) {
               e.preventDefault();
-              setEditing(false);
+              cancelEdit();
             }
           }}
         >
@@ -490,84 +510,89 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   className="copilot-edit-del"
                   aria-label={off ? "恢复此条" : "删除此条"}
                   title={off ? "恢复此条" : "删除此条（确认后从清单移除，不建任务）"}
-                  onClick={() =>
+                  onClick={() => {
+                    // 标删行同时收起其面板（灰化划线行不该再挂展开面板）
+                    if (!off) {
+                      if (whenIdx === i) setWhenIdx(null);
+                      if (repIdx === i) setRepIdx(null);
+                    }
                     setRemoved((prev) => {
                       const next = new Set(prev);
                       if (next.has(i)) next.delete(i);
                       else next.add(i);
                       return next;
                     })
-                  }
+                  }}
                 >
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes || undefined}
+                  priority={prioLabel(d.priority)}
+                  onPickDuration={(p) =>
+                    setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
+                  }
+                  onPickPriority={(pl) =>
+                    setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: PRIO_NUM[pl] } : q)))
+                  }
+                />
+              )}
+              {proposal.kind === "schedule" && (
+                <div className="inbox-todo-time-row">
+                  <RecurrenceTrigger
+                    recurrence={d.recurrence ?? undefined}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={repIdx === i}
+                    onToggle={() => {
+                      setRepIdx(repIdx === i ? null : i);
+                      setWhenIdx(null);
+                    }}
+                  />
+                  {/* 排期草案时间为必填：关「清除」杜绝清了又静默回退原时间的误导 */}
                   <WhenPicker
                     value={d.start}
+                    allowClear={false}
                     onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
                     open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRepIdx(null);
+                    }}
+                  />
+                  <RecurrencePanel
+                    recurrence={d.recurrence ?? undefined}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={repIdx === i}
+                    onClose={() => setRepIdx(null)}
+                    onChange={(next) =>
+                      setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, recurrence: next ?? null } : p)))
+                    }
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
-                      }
-                    >
-                      入收件箱
-                    </button>
-                  )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
+              {proposal.kind === "split" && (
+                // 拆解块一次性无重复语义：次行只放时间药丸，跨两列轨道通栏与首行
+                // 左右外缘齐平；留空 = 采纳后暂入收件箱（占位文案明示，不再外露钮）
+                <div className="inbox-todo-time-row copilot-edit-when-full">
+                  <WhenPicker
+                    value={d.start}
+                    placeholder="暂入收件箱 · 选择时间"
+                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
+                    open={whenIdx === i}
+                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                  />
                 </div>
-              </div>
               )}
             </div>
             );
           })}
-          <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+          {/* 操作行 pointerdown 不冒泡到 document：面板开合走「点外即收」（document
+              pointerdown），若放行会先收面板、下方按钮上移导致 click 落空——开着面板
+              点取消/确认须一击生效，面板复位由 cancelEdit 统一兜底 */}
+          <div className="copilot-edit-actions" onPointerDown={(e) => e.stopPropagation()}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={cancelEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
diff --git a/src/components/DataSourcePanel.tsx b/src/components/DataSourcePanel.tsx
--- a/src/components/DataSourcePanel.tsx
+++ b/src/components/DataSourcePanel.tsx
@@ -38,7 +38,10 @@ import {
 } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import {
+  anchorOffsetOf,
   durationText,
+  PRIO_NUM,
+  prioLabel,
   TITLE_MAX_LEN,
   type Recurrence,
 } from "../data/tasks";
@@ -64,21 +67,6 @@ const durOf = (s: string): number | null => {
   return Number.isFinite(n) && n > 0 ? Math.min(n, 1440) : null;
 };
 
-// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键（收件箱同源）
-const prioLabel = (n: number) => (n === 1 ? "high" : n === 3 ? "low" : "medium");
-const PRIO_NUM = { high: 1, medium: 2, low: 3 } as const;
-
-// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
-// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
-const anchorOffsetOf = (start: string | undefined): number | undefined => {
-  if (!start) return undefined;
-  const d = new Date(`${start.slice(0, 10)}T00:00`);
-  if (Number.isNaN(d.getTime())) return undefined;
-  const t0 = new Date();
-  t0.setHours(0, 0, 0, 0);
-  return Math.round((d.getTime() - t0.getTime()) / 86400000);
-};
-
 // 条目源信息（key 分组用，name 显示用）：inbox 逐条 source_ref、schedule 按
 // evidence.idx 对齐溯源。「未知来源」兜底仅为类型完备——无来源条目已在
 // groupEntries 过滤不进渲染（每条建议必有明确来源，2026-10-26 用户产品规则）
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1680,6 +1680,15 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22 布局统一批）：耗时与时间药丸隐藏后属性行 / 时间行切
+   单列轨道，优先级与重复药丸铺满整行（不再半栏悬空）。主窗浮层与桌面小部件
+   详情弹层共用本容器类；小部件 widget.css 的 .widget-shell 1fr 1fr 覆盖
+   （特异性 0,2,0）由本规则（0,3,0）压回 */
+.schedule-detail-attrs.all-day .inbox-todo-attr-row,
+.schedule-detail-attrs.all-day .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,164 +1933,9 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
-/* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
-.schedule-detail-repeat-panel {
-  margin-top: 6px;
-  padding: 4px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-}
-
-.schedule-detail-repeat-option {
-  display: flex;
-  align-items: center;
-  gap: 8px;
-  width: 100%;
-  padding: 5px 8px;
-  border: none;
-  border-radius: 6px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  color: var(--text-secondary);
-  text-align: left;
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-option:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-option.on {
-  color: var(--text-primary);
-}
-
-/* radio 圆点：14px 空心圈，选中时 accent 外圈 + 6px 实心内点 */
-.schedule-detail-repeat-dot {
-  width: 14px;
-  height: 14px;
-  flex-shrink: 0;
-  border: 1.5px solid var(--border);
-  border-radius: 50%;
-  position: relative;
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot {
-  border-color: var(--accent);
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot::after {
-  content: "";
-  position: absolute;
-  top: 50%;
-  left: 50%;
-  width: 6px;
-  height: 6px;
-  border-radius: 50%;
-  background: var(--accent);
-  transform: translate(-50%, -50%);
-}
-
-/* 星期几多选圆钮行：margin-left 22px 与频率文案左对齐（圆点 14 + gap 8） */
-.schedule-detail-repeat-weekdays {
-  display: flex;
-  gap: 4px;
-  margin: 2px 0 6px 22px;
-}
-
-.schedule-detail-repeat-weekday {
-  width: 26px;
-  height: 26px;
-  padding: 0;
-  border: 1px solid var(--border);
-  border-radius: 50%;
-  background: transparent;
-  font-family: inherit;
-  font-size: 11.5px;
-  color: var(--text-secondary);
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    border-color 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-weekday:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-weekday.on {
-  border-color: var(--accent);
-  color: var(--accent);
-  background: var(--accent-softer);
-}
+/* 重复规则摘要条与展开面板：2026-12-22 布局统一批退役私有 .schedule-detail-repeat-*
+   类族，浮层改复用共享 RecurrenceTrigger / RecurrencePanel（InboxPanel.css 单源），
+   与右侧时间药丸同高同底无边框；例外行只读禁用态与提示文案见组件 */
 
 /* —— 日程视图（2026-11-06 批 C；2026-11-09 布局重排）：viewedDate 起 14 天按日分组。
    自适应日卡网格铺满中栏（窄 1 列 / 宽自动多列，与月视图网格语言协调）；今天卡横跨
@@ -2565,9 +2419,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
-.schedule-detail-repeat-option:focus-visible,
-.schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
 .schedule-detail-delete:focus-visible,
 .schedule-detail-apply-action:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -36,13 +36,9 @@ import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
   PRIORITY_COLORS,
-  RECURRENCE_FREQ_OPTIONS,
-  RECURRENCE_WEEKDAY_LABELS,
   occursOn,
   recurrenceText,
-  setRecurrenceFreq,
   TITLE_MAX_LEN,
-  toggleWeekday,
   type Project,
   type ScheduledTask,
   type Task,
@@ -71,7 +67,7 @@ import { avoidLensesForDate, energyRailFromProfile } from "../lib/scheduleStrate
 import type { Settings } from "../lib/settings";
 import type { ParsedInput } from "../lib/syntax";
 import ConfirmPopover from "./ConfirmPopover";
-import { DURATION_PRESETS } from "./InboxPanel";
+import { DURATION_PRESETS, RecurrencePanel, RecurrenceTrigger } from "./TaskEditControls";
 import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
 import SubtaskList from "./SubtaskList";
@@ -3911,8 +3907,10 @@ function ScheduleCanvas({
           {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
               attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
               （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
+              edit-actions 位）；重复面板/日期面板展开占满整行。全天日程隐藏
+              耗时与时间后两行切单列铺满（all-day 修饰类），优先级与重复不再
+              半栏悬空（2026-12-22 布局统一批） */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
             <div className="inbox-todo-attr-row">
               {!detailTask.allDay && (
                 <div className="inbox-pill-group">
@@ -3970,53 +3968,27 @@ function ScheduleCanvas({
               </div>
             </div>
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
-                  "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
-                  单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              {/* 重复规则药丸（2026-12-22 布局统一批：共享 RecurrenceTrigger 替换
+                  历史独立描边重复条，与右侧时间药丸同高同底无边框）：改的是系列
+                  字段——"不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"
+                  实体化的单次实体）不支持设置重复规则（后端 422 安全闸），入口
+                  禁用只读 */}
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
@@ -4033,95 +4005,39 @@ function ScheduleCanvas({
                   }}
                 />
               )}
+              {/* 重复面板（共享 RecurrencePanel，time-row 内整行展开）：radio 频率档
+                  + weekly 的星期几多选圆钮；规则无单次语义 all 直发 */}
+              {!detailTask.isException && (
+                <RecurrencePanel
+                  recurrence={detailTask.recurrence}
+                  anchorOffset={detailTask.dateOffset}
+                  open={recurrenceOpen}
+                  onClose={() => setRecurrenceOpen(false)}
+                  onChange={(next) => {
+                    // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
+                    // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
+                    //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
+                    // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
+                    //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
+                    // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
+                    // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
+                    if (!next) {
+                      if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
+                      onUpdateTask(
+                        detailTask.id,
+                        { recurrence: undefined },
+                        {
+                          mode: "following",
+                          date: dateKeyOfOffset(detail.offset),
+                        },
+                      );
+                      return;
+                    }
+                    onUpdateTask(detailTask.id, { recurrence: next });
+                  }}
+                />
+              )}
             </div>
-            {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开 */}
-            {recurrenceOpen && !detailTask.isException && (
-              <div className="schedule-detail-repeat-panel">
-                {RECURRENCE_FREQ_OPTIONS.map((opt) => {
-                  const active = detailTask.recurrence
-                    ? detailTask.recurrence.freq === opt.value
-                    : opt.value === "none";
-                  // 当前生效的 weekly 规则（仅在 weekly 档且已选中 weekly 时存在）：
-                  // 提前收窄为 const，圆钮回调闭包里的 weekdays 访问才有类型保障
-                  const weeklyRule =
-                    opt.value === "weekly" &&
-                    detailTask.recurrence?.freq === "weekly"
-                      ? detailTask.recurrence
-                      : undefined;
-                  return (
-                    <div key={opt.value}>
-                      <button
-                        type="button"
-                        className={`schedule-detail-repeat-option${active ? " on" : ""}`}
-                        onClick={() => {
-                          // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
-                          // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
-                          //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
-                          // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
-                          //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
-                          // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
-                          // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
-                          if (opt.value === "none") {
-                            if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
-                            onUpdateTask(
-                              detailTask.id,
-                              { recurrence: undefined },
-                              {
-                                mode: "following",
-                                date: dateKeyOfOffset(detail.offset),
-                              },
-                            );
-                            return;
-                          }
-                          onUpdateTask(detailTask.id, {
-                            recurrence: setRecurrenceFreq(
-                              detailTask.recurrence,
-                              opt.value,
-                              detailTask.dateOffset,
-                            ),
-                          });
-                        }}
-                      >
-                        <i className="schedule-detail-repeat-dot" />
-                        {opt.label}
-                      </button>
-                      {weeklyRule && (
-                        <div className="schedule-detail-repeat-weekdays">
-                          {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
-                            const n = i + 1;
-                            return (
-                              <button
-                                key={n}
-                                type="button"
-                                className={`schedule-detail-repeat-weekday${
-                                  weeklyRule.weekdays.includes(n) ? " on" : ""
-                                }`}
-                                onClick={() => {
-                                  // 最后一个星期不可取消（toggleWeekday 返 null 忽略）
-                                  const next = toggleWeekday(
-                                    weeklyRule.weekdays,
-                                    n,
-                                  );
-                                  if (next)
-                                    onUpdateTask(detailTask.id, {
-                                      recurrence: {
-                                        freq: "weekly",
-                                        weekdays: next,
-                                      },
-                                    });
-                                }}
-                              >
-                                {label}
-                              </button>
-                            );
-                          })}
-                        </div>
-                      )}
-                    </div>
-                  );
-                })}
-              </div>
-            )}
           </div>
           {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
               已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -13,7 +13,10 @@
 // CalendarSync，hover 提示即「按所选时间排期/改期/改时间」；数据源走确认钮），
 // 用户定稿「面板只负责选，确认一个入口」；WhenTimePicker 同步改受控草稿模式
 // （value/onChange，展开时装载当前执行时刻，点时/分写草稿、改期钮提交——与
-// 单次卡改期钮同为确认语义）。
+// 单次卡改期钮同为确认语义）。2026-12-22 草案编辑区布局统一批增两个向后兼容
+// 可选属性：allowClear（默认开）控制面板内「清除」钮渲染——排期草案关闭，杜绝
+// 清除后确认时静默回退原时间的误导；placeholder（默认「选择时间」）——任务拆解
+// 草案留空时显示「暂入收件箱 · 选择时间」明示去向。
 import { useEffect, useRef, useState } from "react";
 import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
 
@@ -133,6 +136,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +147,10 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮是否渲染（排期草案关闭：时间为必填，清了也会回退原值）
+  allowClear?: boolean;
+  // 值为空时药丸占位文案
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -157,12 +166,14 @@ export default function WhenPicker({
       return { y: d.getFullYear(), m: d.getMonth() };
     });
   // 点外即收（内置，原收件箱行为）：面板开着时点组件外任意处收起；点药丸本身
-  // 走 onClick toggle、面板内交互（日格/时间列）豁免。消费侧其他药丸（如收件
-  // 箱重复药丸）不在豁免清单——点它收起本面板，互斥由消费侧 onClick 兜底
+  // 走 onClick toggle、面板内交互（日格/时间列）豁免。消费侧重复药丸同在豁免
+  // 清单（2026-12-22 多条目草案编辑区：pointerdown 先收面板会让下方行上移、
+  // click 落空——点重复药丸收本面板一律由消费侧 onToggle 互斥兜底，与
+  // RecurrencePanel 豁免 .inbox-todo-when 对称）；其余位置点外即收
   useEffect(() => {
     if (!open) return;
     const onDown = (e: PointerEvent) => {
-      if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when"))
+      if ((e.target as HTMLElement).closest(".inbox-todo-when-panel, .inbox-todo-when, .inbox-todo-repeat-bar"))
         return;
       onOpenChange(false);
     };
@@ -196,7 +207,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +254,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear 关闭时不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
diff --git a/src/data/tasks.ts b/src/data/tasks.ts
--- a/src/data/tasks.ts
+++ b/src/data/tasks.ts
@@ -73,6 +73,10 @@ export const PRIORITY_COLORS: Record<Task["priority"], string> = {
   medium: "var(--orange)",
   low: "var(--green)",
 };
+// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 色表键（数据源页与
+// 助手草案编辑区共用）
+export const prioLabel = (n: number): Task["priority"] => (n === 1 ? "high" : n === 3 ? "low" : "medium");
+export const PRIO_NUM: Record<Task["priority"], number> = { high: 1, medium: 2, low: 3 };
 
 // 字段长度契约（与后端 schemas.py 一致）：标题 1..30、备注 0..500（可为空 = 写 undefined 抹字段），
 // 日程与待办共用同一限制；输入面用 maxLength 硬限制，标题下限由提交时 trim 非空守卫保证
@@ -105,6 +109,18 @@ export const shiftDateKey = (key: string, days: number) => {
   return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
 };
 
+// 条目时刻（ISO 串前 10 位日期键）→ 重复规则 monthly/weekly 默认锚（相对今天的
+// 天数偏移）：切频率与「每月N日」显示需要基准日；无日期/坏值 → undefined 退化
+// 「每月」、weekly 默认周一（数据源页与助手草案编辑区共用）
+export const anchorOffsetOf = (start: string | undefined): number | undefined => {
+  if (!start) return undefined;
+  const d = new Date(`${start.slice(0, 10)}T00:00`);
+  if (Number.isNaN(d.getTime())) return undefined;
+  const t0 = new Date();
+  t0.setHours(0, 0, 0, 0);
+  return Math.round((d.getTime() - t0.getTime()) / 86400000);
+};
+
 // 星期序号 1..7 → 中文（索引 n-1；与 ScheduleCanvas 的 WEEKDAY_NAMES[getDay()] 不同序）
 export const RECURRENCE_WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];
 
diff --git a/src/lib/rrule.test.ts b/src/lib/rrule.test.ts
--- a/src/lib/rrule.test.ts
+++ b/src/lib/rrule.test.ts
@@ -1,6 +1,6 @@
 import { describe, expect, it } from "vitest";
 import type { Recurrence } from "../data/tasks";
-import { parseRrule, toRrule } from "./rrule";
+import { parseRrule, recurrenceRuleOverlay, toRrule } from "./rrule";
 
 describe("rrule round-trip", () => {
   it("round-trips daily, monthly and weekly rules without loss", () => {
@@ -39,3 +39,22 @@ describe("rrule round-trip", () => {
     expect(toRrule(undefined)).toBeNull();
   });
 });
+
+describe("recurrenceRuleOverlay（草案编辑仅变更才透传 recurrence_rule）", () => {
+  it("未改动 → undefined（载荷省略键，不覆盖已有任务原始字段）", () => {
+    const weekly: Recurrence = { freq: "weekly", weekdays: [1, 3] };
+    expect(recurrenceRuleOverlay(weekly, weekly)).toBeUndefined();
+    expect(recurrenceRuleOverlay(null, null)).toBeUndefined();
+    expect(recurrenceRuleOverlay(undefined, null)).toBeUndefined();
+    // 星期序号顺序不同但规则相同（toRrule 排序归一）仍视为未改动
+    expect(recurrenceRuleOverlay({ freq: "weekly", weekdays: [3, 1] }, weekly)).toBeUndefined();
+  });
+
+  it("改动 → 新 RRULE；清空 → null", () => {
+    expect(recurrenceRuleOverlay({ freq: "daily" }, null)).toBe("FREQ=DAILY");
+    expect(recurrenceRuleOverlay({ freq: "weekly", weekdays: [5] }, { freq: "daily" })).toBe(
+      "FREQ=WEEKLY;BYDAY=FR",
+    );
+    expect(recurrenceRuleOverlay(null, { freq: "monthly" })).toBeNull();
+  });
+});
diff --git a/src/lib/rrule.ts b/src/lib/rrule.ts
--- a/src/lib/rrule.ts
+++ b/src/lib/rrule.ts
@@ -70,3 +70,16 @@ export function toRrule(rec: Recurrence | undefined | null): string | null {
     tail
   );
 }
+
+/**
+ * 草案编辑结算的重复规则透传（仅变更才写）：编辑结果与条目原值序列化相同 →
+ * undefined（结算载荷省略 recurrence_rule 键，后端对已有收件箱任务不触碰原始
+ * 字段——改耗时/时间绝不误抹既有重复规则）；否则返回新 RRULE（清空 = null）。
+ */
+export function recurrenceRuleOverlay(
+  next: Recurrence | null | undefined,
+  prev: Recurrence | null | undefined,
+): string | null | undefined {
+  const rule = toRrule(next);
+  return rule === toRrule(prev) ? undefined : rule;
+}
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -1791,7 +1791,9 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
+              {/* 全天日程隐藏耗时与时间后两行切单列铺满（all-day 修饰类，规则在
+                  ScheduleCanvas.css 容器类上，与主窗浮层同源） */}
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " all-day" : ""}`}>
                 <div className="inbox-todo-attr-row">
                   {!detailTask.allDay && (
                     <div className="inbox-pill-group" role="group" aria-label="耗时">

```

---

### run-01
改动统计：(none)
探针：lint=0 tsc=0；单测 91 通过 / 0 失败；冒烟退出码 1；分层计数 routers=1 agents=17

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -9,6 +9,7 @@
     "lint": "eslint . --max-warnings 0",
     "perf:baseline": "node scripts/perf-baseline.mjs",
     "smoke:split": "node scripts/smoke-long-task-split.mjs",
+    "smoke:draft-layout": "node scripts/smoke-draft-edit-layout.mjs",
     "preview": "vite preview",
     "tauri": "tauri",
     "build:backend": "python backend/build_backend.py",
diff --git a/scripts/smoke-draft-edit-layout.mjs b/scripts/smoke-draft-edit-layout.mjs
new file mode 100644
--- /dev/null
+++ b/scripts/smoke-draft-edit-layout.mjs
@@ -0,0 +1,500 @@
+/**
+ * 日程助手草案编辑区与全站日程详情参数区布局统一（2026-12-22 布局统一批）端到端冒烟：
+ *   隔离 CLARA_DATA_DIR 后端（直写建议表 + 会话消息，零 LLM）+ Vite 前端 + Playwright Chromium
+ *
+ * 覆盖外部可观察行为（渲染布局 / 交互 / 持久化结果）：
+ *   1. schedule 草案编辑态：2×2 等宽网格列对齐、无「入收件箱」钮、时间面板无「清除」钮、
+ *      修改重复规则确认后写入任务；未动重复的收件箱任务原始 recurrence 不被覆盖
+ *   2. split 草案编辑态：无外露「入收件箱」钮、时间药丸通栏与上行齐平、面板内「清除」后
+ *      占位「暂入收件箱 · 选择时间」且确认后该拆解任务块落入收件箱
+ *   3. inbox / minutes 草案编辑态：单行等宽两列 耗时｜优先级；hardtask 纯标题
+ *   4. 面板互斥（时间 / 重复 / 跨行）与 Escape 两段式退出（先关面板再退编辑）
+ *   5. 日历详情浮层：重复药丸与时间药丸等高同风格；全天日程单列铺满
+ *
+ * 用法（需 conda clara 环境或已设置含 python 的 PATH，且 8000/1420 端口空闲）：
+ *   npm run smoke:draft-layout
+ */
+/* global console, getComputedStyle, process, fetch, setTimeout */
+
+import { spawn, spawnSync } from "node:child_process";
+import fs from "node:fs";
+import net from "node:net";
+import os from "node:os";
+import path from "node:path";
+import { fileURLToPath } from "node:url";
+import { chromium } from "playwright";
+
+const __dirname = path.dirname(fileURLToPath(import.meta.url));
+const REPO = path.resolve(__dirname, "..");
+const BACKEND_PORT = 8000;
+const VITE_PORT = 1420;
+const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
+const APP_URL = `http://127.0.0.1:${VITE_PORT}`;
+
+const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
+
+function assert(cond, msg) {
+  if (!cond) throw new Error(`断言失败：${msg}`);
+}
+
+function resolvePython() {
+  const candidates = [
+    process.env.CLARA_PYTHON,
+    "C:\\IDE\\miniconda3\\envs\\clara\\python.exe",
+    "python",
+  ].filter(Boolean);
+  for (const exe of candidates) {
+    const res = spawnSync(exe, ["-c", "import uvicorn, fastapi, sqlalchemy, litellm"], {
+      encoding: "utf8",
+    });
+    if (res.status === 0) return exe;
+  }
+  throw new Error("未找到可用的 clara Python 环境（需安装 uvicorn/fastapi/sqlalchemy/litellm）");
+}
+
+function portInUse(port) {
+  return new Promise((resolve) => {
+    const srv = net.createServer();
+    srv.once("error", () => resolve(true));
+    srv.once("listening", () => srv.close(() => resolve(false)));
+    srv.listen(port, "127.0.0.1");
+  });
+}
+
+function tailBuffer(size = 50) {
+  const lines = [];
+  return {
+    push(chunk) {
+      for (const l of String(chunk).split(/\r?\n/)) if (l.trim()) lines.push(l);
+      while (lines.length > size) lines.shift();
+    },
+    text: () => lines.join("\n"),
+  };
+}
+
+async function killTree(proc) {
+  if (!proc || proc.exitCode !== null) return;
+  const exited = new Promise((res) => proc.once("exit", res));
+  proc.kill();
+  const timer = sleep(3000).then(() => "timeout");
+  if ((await Promise.race([exited.then(() => "ok"), timer])) === "timeout" && proc.pid) {
+    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
+  }
+  await exited.catch(() => {});
+}
+
+async function waitForHttp(url, timeoutMs, tail) {
+  const deadline = Date.now() + timeoutMs;
+  for (;;) {
+    try {
+      if ((await fetch(url)).ok) return;
+    } catch {
+      /* 尚未就绪 */
+    }
+    if (Date.now() > deadline) {
+      throw new Error(`等待超时: ${url}\n--- 输出 ---\n${tail ? tail.text() : "(无)"}`);
+    }
+    await sleep(400);
+  }
+}
+
+async function apiJson(method, urlPath, body) {
+  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
+    method,
+    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+    body: body !== undefined ? JSON.stringify(body) : undefined,
+  });
+  const text = await res.text();
+  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text}`);
+  return text ? JSON.parse(text) : null;
+}
+
+function fileMtime(p) {
+  try {
+    return fs.statSync(p).mtimeMs;
+  } catch {
+    return null;
+  }
+}
+
+// 几何断言工具：boundingBox 取整后比较（Chromium 亚像素舍入容差 1px）
+const box = async (loc) => await loc.boundingBox();
+const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
+const fmtBox = (b) => (b ? `x=${b.x.toFixed(1)} w=${b.width.toFixed(1)} right=${(b.x + b.width).toFixed(1)} h=${b.height.toFixed(1)}` : "null");
+
+/** 直写隔离库：五类待处理建议 + 关联会话消息（经服务层 create_proposal，零 LLM）。 */
+const SEED_PY = `
+import json
+from datetime import datetime, timedelta
+from database import SessionLocal
+from services import ai_data, tasks
+from schemas import TaskCreate
+
+db = SessionLocal()
+start = (datetime.now() + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
+iso = lambda dt: dt.isoformat(timespec="seconds")
+# 带每周重复的收件箱任务（验证：未动重复 → 原始 recurrence 不被覆盖）
+rec_task = tasks.create_task(db, TaskCreate(title="周报整理", duration_mins=30, recurrence_rule="FREQ=WEEKLY;BYDAY=MO"))
+src = tasks.create_task(db, TaskCreate(title="年度产品规划方案", duration_mins=180))
+
+p_schedule = ai_data.create_proposal(db, kind="schedule", payload={"draft_plan": [
+    {"task_id": rec_task.id, "title": rec_task.title, "start": iso(start), "duration": 30, "priority": 2},
+    {"task_id": None, "title": "客户拜访", "start": iso(start + timedelta(hours=2)), "duration": 60, "priority": 2},
+], "evidence": []})
+p_split = ai_data.create_proposal(db, kind="split", payload={
+    "source_task_id": src.id, "source_title": src.title, "source_duration": 180, "mode": "auto",
+    "rationale": "三步推进", "items": [
+        {"title": "拆解·调研", "duration": 60, "start": iso(start)},
+        {"title": "拆解·撰写", "duration": 60, "start": iso(start + timedelta(hours=1))},
+        {"title": "拆解·复核", "duration": 60, "start": None},
+    ]})
+p_inbox = ai_data.create_proposal(db, kind="inbox", payload={"items": [
+    {"title": "整理笔记", "duration": 30, "priority": 2},
+    {"title": "回复邮件", "duration": 15, "priority": 3},
+]})
+p_minutes = ai_data.create_proposal(db, kind="minutes", payload={
+    "meeting_title": "周例会", "headline": "提炼出 2 条行动项", "items": [
+        {"title": "纪要行动项甲", "duration": 30},
+        {"title": "纪要行动项乙"},
+    ]})
+p_hard = ai_data.create_proposal(db, kind="hardtask", payload={"headline": "分三步", "steps": ["步骤一", "步骤二"]})
+for p, text in [(p_schedule, "排期草案"), (p_split, "任务拆解"), (p_inbox, "收件箱清单"), (p_minutes, "会后纪要"), (p_hard, "任务协助")]:
+    ai_data.append_message(db, role="assistant", content=text, proposal_id=p.id)
+print(json.dumps({"rec_task": rec_task.id, "src": src.id}))
+`;
+
+async function main() {
+  if (await portInUse(BACKEND_PORT)) throw new Error(`端口 ${BACKEND_PORT} 已被占用`);
+  if (await portInUse(VITE_PORT)) throw new Error(`端口 ${VITE_PORT} 已被占用`);
+  const pythonExe = resolvePython();
+  const devWalPath = path.join(REPO, "backend", "data", "clara.db-wal");
+  const devWalBefore = fileMtime(devWalPath);
+
+  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-smoke-draft-layout-"));
+  const backendLogPath = path.join(tmpDir, "backend.log");
+  const backendLogStream = fs.createWriteStream(backendLogPath, { flags: "a" });
+  const backendTail = tailBuffer();
+  const viteTail = tailBuffer();
+
+  let backendProc = null;
+  let viteProc = null;
+  let browser = null;
+  let passed = false;
+  const consoleErrors = [];
+  const pageErrors = [];
+
+  try {
+    backendProc = spawn(
+      pythonExe,
+      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
+      {
+        cwd: path.join(REPO, "backend"),
+        env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    backendProc.stdout.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    backendProc.stderr.on("data", (d) => {
+      backendLogStream.write(d);
+      backendTail.push(d);
+    });
+    await waitForHttp(`${BACKEND_URL}/api/settings`, 20000, backendTail);
+
+    await apiJson("POST", "/api/onboarding/complete", { skipped: true });
+    await apiJson("PATCH", "/api/settings", { ai_enabled: true, default_view: "day" });
+
+    const seed = spawnSync(pythonExe, ["-c", SEED_PY], {
+      cwd: path.join(REPO, "backend"),
+      env: { ...process.env, CLARA_DATA_DIR: tmpDir, PYTHONUTF8: "1" },
+      encoding: "utf8",
+    });
+    if (seed.status !== 0) throw new Error(`种子数据写入失败：${seed.stderr}`);
+    // 日历详情浮层用：常规日程 + 全天日程各一条（明天）
+    const d = new Date();
+    d.setDate(d.getDate() + 1);
+    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
+    await apiJson("POST", "/api/tasks", {
+      title: "详情常规日程",
+      start_time: `${day}T13:00:00`,
+      end_time: `${day}T14:00:00`,
+    });
+    await apiJson("POST", "/api/tasks", {
+      title: "详情全天日程",
+      start_time: `${day}T00:00:00`,
+      end_time: `${day}T23:59:59`,
+      all_day: true,
+    });
+    console.log("[1/6] 隔离后端就绪，五类草案 + 两条日程已直写隔离库");
+
+    viteProc = spawn(
+      process.execPath,
+      [path.join(REPO, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(VITE_PORT), "--strictPort"],
+      {
+        cwd: REPO,
+        stdio: ["ignore", "pipe", "pipe"],
+      },
+    );
+    viteProc.stdout.on("data", (d) => viteTail.push(d));
+    viteProc.stderr.on("data", (d) => viteTail.push(d));
+    await waitForHttp(APP_URL, 25000, viteTail);
+
+    browser = await chromium.launch({ headless: true });
+    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
+    const page = await context.newPage();
+    page.on("pageerror", (e) => pageErrors.push(e.message));
+    page.on("console", (m) => {
+      // Vite 对 worktree 软链 node_modules 字体的 @fs 403 属环境噪音，不计
+      if (m.type() === "error" && !m.location().url.includes("/@fs/")) consoleErrors.push(m.text());
+    });
+
+    await page.goto(APP_URL, { waitUntil: "networkidle" });
+    await page.locator(".quick-add-input").waitFor({ state: "visible", timeout: 15000 });
+    const card = (kindText) =>
+      page
+        .locator(".copilot-proposal")
+        .filter({ has: page.locator(".copilot-proposal-kind", { hasText: kindText }) })
+        .first();
+    for (const k of ["排期草案", "任务拆解", "收件箱清单", "会后纪要", "任务协助"]) {
+      await card(k).waitFor({ state: "visible", timeout: 15000 });
+    }
+    console.log("[2/6] Vite + Chromium 就绪，五类草案卡已渲染");
+
+    /** 属性行等宽两列：两药丸左右贴行边界、等宽、等高 */
+    async function assertAttrRowColumns(row, label) {
+      const attrRow = row.locator(".inbox-todo-attr-row");
+      assert((await attrRow.count()) === 1, `${label}：缺少属性行 .inbox-todo-attr-row`);
+      const groups = attrRow.locator("> .inbox-pill-group");
+      assert((await groups.count()) === 2, `${label}：属性行应为耗时｜优先级两组，实际=${await groups.count()}`);
+      const [r, l, p] = await Promise.all([box(attrRow), box(groups.nth(0)), box(groups.nth(1))]);
+      assert(near(l.x, r.x) && near(p.x + p.width, r.x + r.width), `${label}：属性行两列未贴齐行左右边界（行 ${fmtBox(r)} / 耗时 ${fmtBox(l)} / 优先级 ${fmtBox(p)}）`);
+      assert(near(l.width, p.width), `${label}：属性行两列不等宽（耗时 w=${l.width} / 优先级 w=${p.width}）`);
+      assert(near(l.height, p.height), `${label}：属性行两列不等高（耗时 h=${l.height} / 优先级 h=${p.height}）`);
+      return r;
+    }
+
+    // —— Step A：schedule 草案编辑态 2×2 网格 / 无入收件箱钮 / 时间面板无清除 ——
+    const scheduleCard = card("排期草案");
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    const edit = scheduleCard.locator(".copilot-edit");
+    await edit.waitFor({ state: "visible", timeout: 5000 });
+    assert((await edit.getByRole("button", { name: "入收件箱", exact: true }).count()) === 0, "schedule 编辑区不应出现「入收件箱」按钮");
+
+    const rows = edit.locator(".copilot-edit-row");
+    assert((await rows.count()) === 2, `schedule 编辑条目数期望 2，实际=${await rows.count()}`);
+    const row0 = rows.nth(0);
+    const attrBox0 = await assertAttrRowColumns(row0, "schedule 行 0");
+    const timeRow0 = row0.locator(".inbox-todo-time-row");
+    assert((await timeRow0.count()) === 1, "schedule 行 0 缺少次行 .inbox-todo-time-row（重复｜时间）");
+    const repeatBar0 = timeRow0.locator("> .inbox-todo-repeat-setting .inbox-todo-repeat-bar");
+    const whenPill0 = timeRow0.locator("> .inbox-todo-when");
+    const [tb0, rb0, wp0] = await Promise.all([box(timeRow0), box(repeatBar0), box(whenPill0)]);
+    assert(near(rb0.x, attrBox0.x) && near(wp0.x + wp0.width, attrBox0.x + attrBox0.width), `schedule 次行未与上行列边界对齐（上行 ${fmtBox(attrBox0)} / 重复 ${fmtBox(rb0)} / 时间 ${fmtBox(wp0)}）`);
+    assert(near(rb0.width, wp0.width), `schedule 次行两列不等宽（重复 w=${rb0.width} / 时间 w=${wp0.width}）`);
+    assert(near(rb0.height, wp0.height), `schedule 次行重复与时间药丸不等高（重复 h=${rb0.height} / 时间 h=${wp0.height}）`);
+    assert(tb0.y >= attrBox0.y + attrBox0.height - 1, "schedule 次行应位于 耗时｜优先级 首行之下");
+
+    // 时间面板：无「清除」钮
+    await whenPill0.click();
+    const whenPanel0 = timeRow0.locator("> .inbox-todo-when-panel");
+    await whenPanel0.waitFor({ state: "visible", timeout: 5000 });
+    assert((await whenPanel0.getByRole("button", { name: "清除" }).count()) === 0, "schedule 时间面板不应渲染「清除」按钮");
+    const pr0 = await box(whenPanel0);
+    assert(near(pr0.x, attrBox0.x) && near(pr0.x + pr0.width, attrBox0.x + attrBox0.width), `schedule 时间面板未整行展开（面板 ${fmtBox(pr0)} / 行 ${fmtBox(attrBox0)}）`);
+
+    // 互斥：开重复面板 → 时间面板收起；再开时间 → 重复收起；跨行 likewise
+    await repeatBar0.click();
+    await timeRow0.locator("> .inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 5000 });
+    assert((await whenPanel0.count()) === 0, "打开重复面板后时间面板应关闭");
+    await whenPill0.click();
+    await whenPanel0.waitFor({ state: "visible", timeout: 5000 });
+    assert((await timeRow0.locator(".inbox-todo-repeat-panel").count()) === 0, "打开时间面板后重复面板应关闭");
+    const row1 = rows.nth(1);
+    const whenPill1 = row1.locator(".inbox-todo-time-row > .inbox-todo-when");
+    await whenPill1.click();
+    await row1.locator("> .inbox-todo-time-row > .inbox-todo-when-panel").waitFor({ state: "visible", timeout: 5000 });
+    assert((await whenPanel0.count()) === 0, "打开行 1 时间面板后行 0 时间面板应关闭（同卡单开）");
+
+    // Escape 两段式：先关面板（编辑态仍在），再按退出编辑
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await row1.locator("> .inbox-todo-time-row > .inbox-todo-when-panel").count()) === 0, "Escape 应先关闭时间面板");
+    assert((await edit.count()) === 1, "面板打开时 Escape 不应退出编辑态");
+    await page.keyboard.press("Escape");
+    await sleep(150);
+    assert((await edit.count()) === 0, "面板关闭后再按 Escape 应退出编辑态");
+    console.log("[3/6] schedule 编辑态 2×2 网格对齐、无入收件箱钮、无清除钮、面板互斥与 Escape 两段式通过 ✓");
+
+    // —— Step B：schedule 修改重复规则确认 → 写入任务；未动重复的收件箱任务保留原规则 ——
+    await scheduleCard.getByRole("button", { name: "编辑" }).click();
+    await edit.waitFor({ state: "visible", timeout: 5000 });
+    const repeatBar1 = row1.locator(".inbox-todo-repeat-setting .inbox-todo-repeat-bar");
+    await repeatBar1.click();
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "visible", timeout: 5000 });
+    await row1.locator(".inbox-todo-repeat-option", { hasText: "每天" }).click();
+    assert((await repeatBar1.locator(".inbox-todo-repeat-bar-value").textContent())?.trim() === "每天", "选择每天后重复药丸未显示「每天」");
+    // Escape 先收起重复面板（编辑态保留）
+    await page.keyboard.press("Escape");
+    await row1.locator(".inbox-todo-repeat-panel").waitFor({ state: "hidden", timeout: 5000 });
+    assert((await edit.count()) === 1, "重复面板打开时 Escape 不应退出编辑态");
+    // 行 0 只改耗时（不动重复）
+    await row0.locator(".inbox-todo-duration", { hasText: "1h" }).click();
+    await edit.getByRole("button", { name: "确认采纳" }).click();
+    await edit.waitFor({ state: "hidden", timeout: 10000 });
+    await page.waitForFunction(
+      async (baseUrl) => {
+        const list = await (await fetch(`${baseUrl}/api/tasks`)).json();
+        return list.some((t) => t.title === "客户拜访" && t.recurrence_rule === "FREQ=DAILY");
+      },
+      BACKEND_URL,
+      { timeout: 10000 },
+    );
+    const afterSchedule = await apiJson("GET", "/api/tasks");
+    const visit = afterSchedule.find((t) => t.title === "客户拜访");
+    assert(visit.recurrence_rule === "FREQ=DAILY", `客户拜访重复规则期望 FREQ=DAILY，实际=${visit.recurrence_rule}`);
+    const weekly = afterSchedule.find((t) => t.title === "周报整理");
+    assert(weekly && weekly.recurrence_rule === "FREQ=WEEKLY;BYDAY=MO", `未动重复的收件箱任务原始规则被改写：${weekly?.recurrence_rule}`);
+    assert(weekly.duration_mins === 60, `周报整理耗时未按编辑写入 60，实际=${weekly.duration_mins}`);
+    console.log("[4/6] schedule 修改重复规则写入任务、未动重复的原始字段保留通过 ✓");
+
+    // —— Step C：split 草案编辑态：无外露入收件箱钮、时间通栏齐平、清除落收件箱 ——
+    const splitCard = card("任务拆解");
+    await splitCard.getByRole("button", { name: "编辑" }).click();
+    const sedit = splitCard.locator(".copilot-edit");
+    await sedit.waitFor({ state: "visible", timeout: 5000 });
+    assert((await sedit.getByRole("button", { name: "入收件箱", exact: true }).count()) === 0, "split 编辑区不应出现外露「入收件箱」按钮");
+    const srows = sedit.locator(".copilot-edit-row");
+    assert((await srows.count()) === 3, `split 编辑条目数期望 3，实际=${await srows.count()}`);
+    for (const i of [0, 1, 2]) {
+      const r = srows.nth(i);
+      const ab = await assertAttrRowColumns(r, `split 行 ${i}`);
+      const pill = r.locator(".inbox-todo-time-row > .inbox-todo-when");
+      assert((await pill.count()) === 1, `split 行 ${i} 缺少时间药丸`);
+      assert((await r.locator(".inbox-todo-repeat-bar").count()) === 0, `split 行 ${i} 不应渲染重复药丸`);
+      const pb = await box(pill);
+      assert(near(pb.x, ab.x) && near(pb.x + pb.width, ab.x + ab.width), `split 行 ${i} 时间药丸未通栏与上行齐平（上行 ${fmtBox(ab)} / 药丸 ${fmtBox(pb)}）`);
+    }
+    const unschedPill = srows.nth(2).locator(".inbox-todo-time-row > .inbox-todo-when");
+    assert((await unschedPill.locator(".inbox-todo-when-text").textContent())?.trim() === "暂入收件箱 · 选择时间", "未排期拆解块占位文案应为「暂入收件箱 · 选择时间」");
+    // 行 1 面板内清除 → 占位文案
+    const pill1 = srows.nth(1).locator(".inbox-todo-time-row > .inbox-todo-when");
+    await pill1.click();
+    const spanPanel1 = srows.nth(1).locator(".inbox-todo-time-row > .inbox-todo-when-panel");
+    await spanPanel1.waitFor({ state: "visible", timeout: 5000 });
+    const [spb, sab] = await Promise.all([box(spanPanel1), box(srows.nth(1).locator(".inbox-todo-attr-row"))]);
+    assert(near(spb.x, sab.x) && near(spb.x + spb.width, sab.x + sab.width), `split 时间面板未通栏（面板 ${fmtBox(spb)} / 上行 ${fmtBox(sab)}）`);
+    await spanPanel1.getByRole("button", { name: "清除" }).click();
+    assert((await pill1.locator(".inbox-todo-when-text").textContent())?.trim() === "暂入收件箱 · 选择时间", "清除后时间药丸应显示「暂入收件箱 · 选择时间」");
+    // Escape 先收起仍开着的时间面板（编辑态保留），再确认采纳——面板在点外
+    // pointerdown 即收起，布局位移会吞掉紧随其后的同一次点击，先关面板再确认
+    await page.keyboard.press("Escape");
+    await spanPanel1.waitFor({ state: "hidden", timeout: 5000 });
+    assert((await sedit.count()) === 1, "split 面板打开时 Escape 不应退出编辑态");
+    await sedit.getByRole("button", { name: "确认采纳" }).click();
+    await sedit.waitFor({ state: "hidden", timeout: 10000 });
+    await page.waitForFunction(
+      async (baseUrl) => {
+        const list = await (await fetch(`${baseUrl}/api/tasks`)).json();
+        return list.some((t) => t.title === "拆解·撰写") && !list.some((t) => t.title === "年度产品规划方案");
+      },
+      BACKEND_URL,
+      { timeout: 10000 },
+    );
+    const afterSplit = await apiJson("GET", "/api/tasks");
+    const blk = (t) => afterSplit.find((x) => x.title === t);
+    assert(blk("拆解·调研")?.start_time, "拆解·调研 应按排期落库");
+    assert(blk("拆解·撰写") && !blk("拆解·撰写").start_time, "清除时间的拆解·撰写 应落入收件箱（无 start_time）");
+    assert(blk("拆解·复核") && !blk("拆解·复核").start_time, "未排期的拆解·复核 应落入收件箱（无 start_time）");
+    console.log("[5/6] split 编辑态无外露按钮、时间通栏齐平、清除后落收件箱通过 ✓");
+
+    // —— Step D：inbox / minutes 单行等宽两列，无时间行；hardtask 纯标题 ——
+    for (const [kindText, n] of [["收件箱清单", 2], ["会后纪要", 2]]) {
+      const c = card(kindText);
+      await c.getByRole("button", { name: "编辑" }).click();
+      const e = c.locator(".copilot-edit");
+      await e.waitFor({ state: "visible", timeout: 5000 });
+      const rs = e.locator(".copilot-edit-row");
+      assert((await rs.count()) === n, `${kindText} 编辑条目数期望 ${n}，实际=${await rs.count()}`);
+      for (let i = 0; i < n; i++) {
+        await assertAttrRowColumns(rs.nth(i), `${kindText} 行 ${i}`);
+        assert((await rs.nth(i).locator(".inbox-todo-time-row, .inbox-todo-when, .inbox-todo-repeat-bar").count()) === 0, `${kindText} 行 ${i} 不应渲染时间/重复控件`);
+      }
+      await e.getByRole("button", { name: "取消" }).click();
+      await e.waitFor({ state: "hidden", timeout: 5000 });
+    }
+    {
+      const c = card("任务协助");
+      await c.getByRole("button", { name: "编辑" }).click();
+      const e = c.locator(".copilot-edit");
+      await e.waitFor({ state: "visible", timeout: 5000 });
+      assert((await e.locator(".copilot-edit-title").count()) === 2, "hardtask 编辑态应为两条纯标题行");
+      assert((await e.locator(".inbox-todo-attr-row, .inbox-todo-time-row").count()) === 0, "hardtask 编辑态不应渲染耗时/优先级/时间行");
+      await e.getByRole("button", { name: "取消" }).click();
+    }
+
+    // —— Step E：日历详情浮层：常规日程重复药丸与时间药丸等高同风格；全天单列铺满 ——
+    // 拆解采纳会把画布自动跳到首块日期，先回「今天」再翻到后一天
+    await page.locator(".schedule-today").click();
+    await page.locator(".schedule-date-nav .schedule-pager-btn").nth(1).click(); // 后一天
+    const normal = page.locator(".timeline-event.card").filter({ hasText: "详情常规日程" }).first();
+    await normal.waitFor({ state: "visible", timeout: 8000 });
+    await normal.click();
+    const detail = page.locator(".schedule-detail");
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const dRepeat = detail.locator(".inbox-todo-time-row > .inbox-todo-repeat-setting .inbox-todo-repeat-bar");
+    const dWhen = detail.locator(".inbox-todo-time-row > .inbox-todo-when");
+    assert((await detail.locator(".schedule-detail-repeat-bar").count()) === 0, "日历详情不应再渲染私有描边重复条");
+    const [drb, dwb, drS, dwS] = await Promise.all([box(dRepeat), box(dWhen), dRepeat.evaluate((el) => getComputedStyle(el)), dWhen.evaluate((el) => getComputedStyle(el))]);
+    assert(near(drb.height, dwb.height), `常规日程重复药丸与时间药丸不等高（重复 h=${drb.height} / 时间 h=${dwb.height}）`);
+    assert(drS.borderTopWidth === dwS.borderTopWidth && drS.borderTopStyle === dwS.borderTopStyle, `重复药丸边框与时间药丸不一致（${drS.borderTopStyle} ${drS.borderTopWidth} vs ${dwS.borderTopStyle} ${dwS.borderTopWidth}）`);
+    assert(drS.backgroundColor === dwS.backgroundColor, `重复药丸底色与时间药丸不一致（${drS.backgroundColor} vs ${dwS.backgroundColor}）`);
+    assert((await detail.locator(".inbox-todo-time-row > .inbox-todo-when-panel").count()) === 0, "常规日程时间面板未开却渲染");
+    await page.locator(".schedule-detail-close").click();
+    await detail.waitFor({ state: "hidden", timeout: 5000 });
+
+    const allday = page.locator(".timeline-event.card.allday").filter({ hasText: "详情全天日程" }).first();
+    await allday.click();
+    await detail.waitFor({ state: "visible", timeout: 5000 });
+    const attrs = detail.locator(".schedule-detail-attrs.allday");
+    assert((await attrs.count()) === 1, "全天日程属性容器应挂 allday 修饰类");
+    const [attrRow, prio, rep] = await Promise.all([
+      box(attrs.locator(".inbox-todo-attr-row")),
+      box(attrs.locator(".inbox-todo-attr-row > .inbox-pill-group")),
+      box(attrs.locator(".inbox-todo-time-row > .inbox-todo-repeat-setting .inbox-todo-repeat-bar")),
+    ]);
+    assert(near(prio.x, attrRow.x) && near(prio.x + prio.width, attrRow.x + attrRow.width), `全天日程优先级未铺满整行（行 ${fmtBox(attrRow)} / 优先级 ${fmtBox(prio)}）`);
+    assert(near(rep.x, attrRow.x) && near(rep.x + rep.width, attrRow.x + attrRow.width), `全天日程重复药丸未铺满整行（行 ${fmtBox(attrRow)} / 重复 ${fmtBox(rep)}）`);
+    assert((await attrs.locator(".inbox-todo-when").count()) === 0, "全天日程不应渲染时间药丸");
+
+    assert(pageErrors.length === 0 && consoleErrors.length === 0, `页面存在未捕获异常：${[...pageErrors, ...consoleErrors].join("; ")}`);
+    passed = true;
+    console.log("[6/6] inbox/minutes 单行两列、hardtask 纯标题、日历详情重复药丸等高同风格与全天单列铺满通过 ✓");
+  } finally {
+    if (browser) await browser.close().catch(() => {});
+    await killTree(viteProc);
+    await killTree(backendProc);
+    await new Promise((r) => backendLogStream.end(r));
+    const devWalAfter = fileMtime(devWalPath);
+    if (devWalBefore !== devWalAfter) {
+      console.error(`隔离校验失败：开发库 clara.db-wal mtime 发生变化（${devWalBefore} -> ${devWalAfter}）`);
+      process.exitCode = 1;
+    }
+    if (passed) {
+      fs.rmSync(tmpDir, { recursive: true, force: true });
+    } else {
+      console.error(`后端日志已保留：${backendLogPath}\n--- 后端尾部输出 ---\n${backendTail.text()}\n--- 页面异常 ---\n${[...pageErrors, ...consoleErrors].join("\n") || "(无)"}`);
+    }
+  }
+
+  if (process.exitCode && process.exitCode !== 0) {
+    throw new Error("开发库隔离校验失败");
+  }
+  console.log("ALL E2E CHECKS PASSED (dev DB untouched).");
+}
+
+main().catch((err) => {
+  console.error("E2E 冒烟失败：", err);
+  process.exit(1);
+});
diff --git a/src/components/CopilotPanel.css b/src/components/CopilotPanel.css
--- a/src/components/CopilotPanel.css
+++ b/src/components/CopilotPanel.css
@@ -547,15 +547,10 @@
   text-decoration: line-through;
 }
 
-/* 耗时 + 优先级药丸双列（同收件箱 attr-row 的 Grid 1fr 1fr 轨道模板）；药丸
-   组内控件全部复用 InboxPanel.css 的 inbox-pill-group / inbox-todo-duration /
-   inbox-todo-prio-item 类族（全局加载单源，勿在此重写） */
-.copilot-edit-attr {
-  display: flex;
-  flex-wrap: wrap;
-  gap: 8px;
-  align-items: center;
-}
+/* 参数区网格（2026-12-22 布局统一批）：上行耗时｜优先级走共享 TaskAttrRow
+   （.inbox-todo-attr-row Grid 1fr 1fr），schedule 次行重复｜时间走
+   .inbox-todo-time-row 同模板双列——与收件箱/数据源页完全同构，列边界由轨道
+   强制对齐；药丸组内控件全部复用 InboxPanel.css 类族（全局加载单源，勿在此重写） */
 
 .copilot-edit-actions {
   display: flex;
@@ -733,10 +728,11 @@
   line-height: 1.4;
 }
 
-.copilot-edit-when-row {
-  display: flex;
-  align-items: center;
-  gap: 6px;
+/* 拆解草案次行：时间药丸跨两列轨道通栏占满整行（左右外边缘与上行严格齐平，
+   一次性拆解块无重复语义不留半行空档）；面板整行规则 .inbox-todo-time-row >
+   .inbox-todo-when-panel 已天然覆盖 */
+.copilot-edit-time-row-span > .inbox-todo-when {
+  grid-column: 1 / -1;
 }
 
 .copilot-split-fallback-hint {
diff --git a/src/components/CopilotPanel.tsx b/src/components/CopilotPanel.tsx
--- a/src/components/CopilotPanel.tsx
+++ b/src/components/CopilotPanel.tsx
@@ -1,7 +1,7 @@
 import { dispatchCanvasJump } from "../lib/shortcuts";
 import { memo, useEffect, useRef, useState } from "react";
 import type { CSSProperties } from "react";
-import { ArrowDown, Calendar, Check, ChevronDown, Copy, Flag, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Timer, Trash2, X } from "lucide-react";
+import { ArrowDown, Calendar, Check, ChevronDown, Copy, HelpCircle, PanelRightClose, Pencil, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
 import { ChatComposer, type SlashCommand } from "./chat/ChatComposer";
 import { ChatMarkdown } from "./chat/ChatMarkdown";
 import {
@@ -21,6 +21,7 @@ import {
   type SplitPlanItem,
 } from "../lib/ai";
 import { epochDayOf, formatRelativeDay, type ApiTask } from "../lib/api";
+import { toRrule } from "../lib/rrule";
 import * as proposalStore from "../lib/proposalStore";
 import {
   annotateDayDividers,
@@ -30,11 +31,19 @@ import {
   type ChatStreamBuffer,
 } from "../lib/chatStreamController";
 import { onShortcutCmd } from "../lib/shortcuts";
-import { PRIORITY_COLORS, TITLE_MAX_LEN } from "../data/tasks";
-// 草案编辑区与收件箱待办编辑区同形态（2026-10-26 UI 对齐批）：日期药丸与耗时
-// 档位复用共享组件 / 常量，优先级圆点复用 inbox-todo-prio-item 类族（CSS 单源）
+import { TITLE_MAX_LEN, type Recurrence } from "../data/tasks";
+// 草案编辑区与收件箱/数据源页待办编辑区同形态（2026-10-26 UI 对齐批；2026-12-22
+// 布局统一批收口）：属性行 / 重复药丸与面板复用共享编辑控件，时间药丸复用
+// WhenPicker，2×2 等宽网格复用 inbox-todo-attr-row / inbox-todo-time-row 类族（CSS 单源）
 import WhenPicker from "./WhenPicker";
-import { DURATION_PRESETS } from "./InboxPanel";
+import {
+  PRIO_NUM,
+  RecurrencePanel,
+  RecurrenceTrigger,
+  TaskAttrRow,
+  anchorOffsetOf,
+  prioLabel,
+} from "./TaskEditControls";
 import { ErrorBoundary } from "./ErrorBoundary";
 import { useStickToBottom } from "../lib/useStickToBottom";
 import "../styles/chat-common.css"; // 两聊天面板公共规格（.copilot-* / .stats-* 同规格单源 · 票 08）
@@ -129,14 +138,17 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
   const [traceOpen, setTraceOpen] = useState(false);
   // 草案编辑态（2026-10-25；2026-10-26 收件箱编辑区 UI 对齐）：edits 与
   // draftItems 按下标对位；duration 改档位数字（0 = 未选，回写回落原值）、
-  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）
+  // start 与 WhenPicker 值同格式（naive ISO 截 "YYYY-MM-DDTHH:mm"）；recurrence
+  // 仅排期草案用（相对条目原始值有变才透传 recurrence_rule，2026-12-22）
   const [editing, setEditing] = useState(false);
-  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string }[]>([]);
+  const [edits, setEdits] = useState<{ title: string; minutes: number; priority: number; start: string; recurrence: Recurrence | undefined }[]>([]);
   // 编辑态删除标记（2026-11-11）：标删行灰化划线可恢复（钮变 RotateCcw），确认
   // 时被删与保留条目按稳定标识合并为一组决定；取消编辑全弃
   const [removed, setRemoved] = useState<Set<number>>(new Set());
-  // 多条目时日期月历单开（同时至多一条的 WhenPicker 展开，互斥下标记录）
+  // 多条目时日期月历 / 重复面板单开（同时至多一条的 WhenPicker 或重复面板展开，
+  // 两下标全局互斥——开任一面板自动关另一面板及同卡其他行面板）
   const [whenIdx, setWhenIdx] = useState<number | null>(null);
+  const [repeatIdx, setRepeatIdx] = useState<number | null>(null);
   // 邀请卡补记态（批 3）：收起 = 「补记纪要 / 本次不用」两钮；展开 = textarea
   const [inviteOpen, setInviteOpen] = useState(false);
   const [inviteText, setInviteText] = useState("");
@@ -223,8 +235,9 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
     proposal.kind === "schedule" ? evidence.length > 0 : inboxItems.some((it) => it.source_ref);
 
   // 编辑条目源（五类条目卡统一装载形态：hardtask steps 是纯标题无耗时/优先级，
-  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱）
-  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null }[] =
+  // 装载 0/2 不渲染对应控件；schedule / split 另带 start，split 的 start 可为空表示暂入收件箱；
+  // recurrence 仅 schedule 条目带——数据源页编辑态组装的预设，agent 草案不带）
+  const editSource: { title: string; duration?: number | null; priority?: number | null; start?: string | null; recurrence?: Recurrence | null }[] =
     proposal.kind === "schedule" ? draftItems
       : proposal.kind === "split" ? splitItems
       : proposal.kind === "hardtask" ? hardtaskSteps.map((s) => ({ title: s }))
@@ -238,27 +251,38 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       minutes: it.duration ?? 0,
       priority: it.priority ?? 2,
       start: (it.start ?? "").slice(0, 16),
+      recurrence: it.recurrence ?? undefined,
     })));
     setRemoved(new Set());
     setWhenIdx(openWhenIdx);
+    setRepeatIdx(null);
     setEditing(true);
   };
+  // 退出编辑态（取消 / 确认成功）：连同开着的面板一并复位，重进编辑从干净态开始
+  const closeEdit = () => {
+    setEditing(false);
+    setWhenIdx(null);
+    setRepeatIdx(null);
+  };
 
   const confirmEdit = async () => {
     const items = proposal.item_ids.map((item_id, i): ProposalDecision => {
       if (removed.has(i)) return { item_id, action: "reject" };
       const it = editSource[i], d = edits[i];
+      // 重复规则仅在编辑态实际改动（相对条目原始值）时透传——不透传则后端不覆盖
+      // 已有收件箱任务的原始 recurrence 字段
+      const recurrenceChanged = toRrule(d.recurrence) !== toRrule(it.recurrence ?? undefined);
       return { item_id, action: "modify", entry: {
         title: (d.title.trim() || it.title).slice(0, TITLE_MAX_LEN),
         ...(proposal.kind === "hardtask" ? {} : { duration: d.minutes || it.duration, priority: d.priority }),
         ...(proposal.kind === "schedule"
-          ? { start: d.start ? `${d.start}:00` : it.start }
+          ? { start: d.start ? `${d.start}:00` : it.start, ...(recurrenceChanged ? { recurrence_rule: toRrule(d.recurrence) } : {}) }
           : proposal.kind === "split"
             ? { start: d.start ? `${d.start}:00` : null }
             : {}),
       } };
     });
-    if (await submit(items)) { setEditing(false); setWhenIdx(null); }
+    if (await submit(items)) closeEdit();
   };
 
   // 「转收件箱」条件（2026-10-26 删除批）：条目全带 task_id = 本就来自收件箱
@@ -459,22 +483,28 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
       )}
 
       {/* 条目逐条编辑区（2026-10-25「修改」真编辑入口；2026-10-26 收件箱编辑区
-          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡——schedule 全字段
-          （标题/WhenPicker/耗时/优先级）、inbox 与 minutes 无时间（标题/耗时/
-          优先级）、hardtask 纯标题（标题）；统一条目删除：标删行灰化划线可恢复，
-          确认时整组在后端同时提交 */}
+          UI 对齐；2026-11-11 三件套统一批扩到四类条目卡；2026-12-22 布局统一批：
+          以收件箱/数据源页 2×2 等宽网格为唯一标准——上行耗时｜优先级（共享
+          TaskAttrRow），schedule 次行重复｜时间（inbox-todo-time-row 双列，时间面板
+          关「清除」防静默回退），split 次行时间药丸跨两列通栏（留空 = 暂入收件箱，
+          面板内「清除」即落收件箱，不再外露独立按钮），inbox / minutes 仅上行，
+          hardtask 纯标题；时间面板与重复面板下标全局互斥；Escape 须非合成态且
+          两类面板均关闭才退出编辑（开着则先由面板自己收起）；统一条目删除：
+          标删行灰化划线可恢复，确认时整组在后端同时提交 */}
       {pending && editing && (
         <div
           className="copilot-edit"
           onKeyDown={(e) => {
-            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null) {
+            if (e.key === "Escape" && !e.nativeEvent.isComposing && whenIdx === null && repeatIdx === null) {
               e.preventDefault();
-              setEditing(false);
+              closeEdit();
             }
           }}
         >
           {edits.map((d, i) => {
             const off = removed.has(i);
+            const patch = (partial: Partial<(typeof edits)[number]>) =>
+              setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, ...partial } : p)));
             return (
             <div key={i} className={`copilot-edit-row${off ? " removed" : ""}`}>
               <div className="copilot-edit-titleline">
@@ -483,7 +513,7 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   value={d.title}
                   maxLength={TITLE_MAX_LEN}
                   placeholder="标题"
-                  onChange={(e) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))}
+                  onChange={(e) => patch({ title: e.target.value })}
                 />
                 <button
                   type="button"
@@ -502,72 +532,63 @@ function ProposalCard({ proposal, onDecision, onPreviewDay, onPreviewSplitItem,
                   {off ? <RotateCcw size={13} strokeWidth={2} /> : <Trash2 size={13} strokeWidth={2} />}
                 </button>
               </div>
-              {(proposal.kind === "schedule" || proposal.kind === "split") && (
-                <div className="copilot-edit-when-row">
+              {proposal.kind !== "hardtask" && (
+                <TaskAttrRow
+                  activeMinutes={d.minutes || undefined}
+                  priority={prioLabel(d.priority)}
+                  onPickDuration={(p) => patch({ minutes: p.minutes })}
+                  onPickPriority={(pl) => patch({ priority: PRIO_NUM[pl] })}
+                />
+              )}
+              {proposal.kind === "schedule" && (
+                <div className="inbox-todo-time-row">
+                  <RecurrenceTrigger
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={repeatIdx === i}
+                    onToggle={() => {
+                      setRepeatIdx(repeatIdx === i ? null : i);
+                      setWhenIdx(null);
+                    }}
+                  />
                   <WhenPicker
                     value={d.start}
-                    onChange={(v) => setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: v } : p)))}
+                    allowClear={false}
+                    onChange={(v) => patch({ start: v })}
                     open={whenIdx === i}
-                    onOpenChange={(o) => setWhenIdx(o ? i : null)}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRepeatIdx(null);
+                    }}
+                  />
+                  <RecurrencePanel
+                    recurrence={d.recurrence}
+                    anchorOffset={anchorOffsetOf(d.start)}
+                    open={repeatIdx === i}
+                    onClose={() => setRepeatIdx(null)}
+                    onChange={(next) => patch({ recurrence: next })}
                   />
-                  {proposal.kind === "split" && d.start && (
-                    <button
-                      type="button"
-                      className="copilot-prop-btn ghost copilot-split-micro-btn"
-                      title="清空排期时间，采纳后暂入收件箱"
-                      onClick={() =>
-                        setEdits((prev) => prev.map((p, j) => (j === i ? { ...p, start: "" } : p)))
-                      }
-                    >
-                      入收件箱
-                    </button>
-                  )}
                 </div>
               )}
-              {proposal.kind !== "hardtask" && (
-              <div className="copilot-edit-attr">
-                <div className="inbox-pill-group">
-                  <Timer size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="耗时" />
-                  {DURATION_PRESETS.map((p) => (
-                    <button
-                      key={p.minutes}
-                      type="button"
-                      aria-pressed={d.minutes === p.minutes}
-                      className={`inbox-todo-duration${d.minutes === p.minutes ? " on" : ""}`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, minutes: p.minutes } : q)))
-                      }
-                    >
-                      {p.label}
-                    </button>
-                  ))}
-                </div>
-                <div className="inbox-pill-group">
-                  <Flag size={14} strokeWidth={2} className="inbox-pill-icon" aria-label="优先级" />
-                  {(["high", "medium", "low"] as const).map((pl, pi) => (
-                    <button
-                      key={pl}
-                      type="button"
-                      style={{ color: PRIORITY_COLORS[pl] }}
-                      className={`inbox-todo-prio-item${d.priority === pi + 1 ? " on" : ""}`}
-                      aria-label={{ high: "高", medium: "中", low: "低" }[pl]}
-                      aria-pressed={d.priority === pi + 1}
-                      title={`设为${{ high: "高", medium: "中", low: "低" }[pl]}优先级`}
-                      onClick={() =>
-                        setEdits((prev) => prev.map((q, j) => (j === i ? { ...q, priority: pi + 1 } : q)))
-                      }
-                    >
-                      <i />
-                    </button>
-                  ))}
+              {proposal.kind === "split" && (
+                <div className="inbox-todo-time-row copilot-edit-time-row-span">
+                  <WhenPicker
+                    value={d.start}
+                    placeholder="暂入收件箱 · 选择时间"
+                    onChange={(v) => patch({ start: v })}
+                    open={whenIdx === i}
+                    onOpenChange={(o) => {
+                      setWhenIdx(o ? i : null);
+                      if (o) setRepeatIdx(null);
+                    }}
+                  />
                 </div>
-              </div>
               )}
             </div>
             );
           })}
           <div className="copilot-edit-actions">
-            <button type="button" className="copilot-prop-btn ghost" onClick={() => setEditing(false)}>
+            <button type="button" className="copilot-prop-btn ghost" onClick={closeEdit}>
               取消
             </button>
             <button type="button" className="copilot-prop-btn primary" disabled={busy} onClick={() => void confirmEdit()}>
diff --git a/src/components/DataSourcePanel.tsx b/src/components/DataSourcePanel.tsx
--- a/src/components/DataSourcePanel.tsx
+++ b/src/components/DataSourcePanel.tsx
@@ -31,10 +31,13 @@ import { runIngestAndWait } from "../lib/api";
 import { TODO_MIME } from "../lib/dnd";
 import ConfirmPopover from "./ConfirmPopover";
 import {
+  PRIO_NUM,
   RecurrencePanel,
   RecurrenceTrigger,
   TaskAttrRow,
   TaskNoteInput,
+  anchorOffsetOf,
+  prioLabel,
 } from "./TaskEditControls";
 import WhenPicker from "./WhenPicker";
 import {
@@ -64,21 +67,6 @@ const durOf = (s: string): number | null => {
   return Number.isFinite(n) && n > 0 ? Math.min(n, 1440) : null;
 };
 
-// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键（收件箱同源）
-const prioLabel = (n: number) => (n === 1 ? "high" : n === 3 ? "low" : "medium");
-const PRIO_NUM = { high: 1, medium: 2, low: 3 } as const;
-
-// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
-// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
-const anchorOffsetOf = (start: string | undefined): number | undefined => {
-  if (!start) return undefined;
-  const d = new Date(`${start.slice(0, 10)}T00:00`);
-  if (Number.isNaN(d.getTime())) return undefined;
-  const t0 = new Date();
-  t0.setHours(0, 0, 0, 0);
-  return Math.round((d.getTime() - t0.getTime()) / 86400000);
-};
-
 // 条目源信息（key 分组用，name 显示用）：inbox 逐条 source_ref、schedule 按
 // evidence.idx 对齐溯源。「未知来源」兜底仅为类型完备——无来源条目已在
 // groupEntries 过滤不进渲染（每条建议必有明确来源，2026-10-26 用户产品规则）
diff --git a/src/components/ScheduleCanvas.css b/src/components/ScheduleCanvas.css
--- a/src/components/ScheduleCanvas.css
+++ b/src/components/ScheduleCanvas.css
@@ -1680,6 +1680,14 @@
   gap: 6px;
 }
 
+/* 全天日程（2026-12-22 布局统一批）：耗时与时间药丸隐藏后只剩优先级 / 重复各一，
+   两行切单列铺满——否则各占半栏右半悬空。日历详情浮层与桌面小部件详情弹层共用
+   （widget 引入本样式表；特异性高于 widget.css 的 .widget-shell 双列覆盖） */
+.schedule-detail-attrs.allday .inbox-todo-attr-row,
+.schedule-detail-attrs.allday .inbox-todo-time-row {
+  grid-template-columns: 1fr;
+}
+
 /* 字数计数（当前/上限，如 100/500）：输入框内右下角，surface 底防与末行文字交叠突兀；
    pointer-events 穿透，不挡框内点击与选区 */
 .schedule-detail-note-count {
@@ -1924,164 +1932,11 @@
   color: var(--danger);
 }
 
-/* 重复规则：摘要行 + 内嵌展开面板（radio 频率档 + weekly 的星期几圆钮多选） */
-/* 摘要行：整行按钮（label + 规则文本 + 展开箭头），点击切换面板
-   （2026-11-11 布局对齐批：由独立设置行挪入 time-row 左列，原容器
-   .schedule-detail-repeat-setting 退役） */
-.schedule-detail-repeat-bar {
-  display: flex;
-  align-items: center;
-  gap: 6px;
-  width: 100%;
-  height: 28px; /* 与右侧 WhenPicker 药丸等高对齐 */
-  padding: 0 8px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  cursor: pointer;
-  transition: background 0.15s;
-}
-
-.schedule-detail-repeat-bar:hover {
-  background: var(--grid-line);
-}
-
-/* 例外行（"仅修改此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
-   入口只读禁用——Chromium 中 disabled 元素的 :hover 仍会匹配，须显式压回 */
-.schedule-detail-repeat-bar:disabled,
-.schedule-detail-repeat-bar:disabled:hover {
-  cursor: default;
-  background: transparent;
-  opacity: 0.75;
-}
-
-.schedule-detail-repeat-bar-label {
-  display: inline-flex;
-  align-items: center;
-  color: var(--text-muted);
-}
-
-.schedule-detail-repeat-bar-value {
-  flex: 1;
-  min-width: 0;
-  text-align: left;
-  color: var(--accent);
-  white-space: nowrap;
-  overflow: hidden;
-  text-overflow: ellipsis;
-}
-
-.schedule-detail-repeat-bar-value.muted {
-  color: var(--text-muted);
-}
-
-/* 展开箭头旋转（同 .inbox-todo-chevron 先例） */
-.schedule-detail-repeat-chevron {
-  flex-shrink: 0;
-  color: var(--text-muted);
-  transition: transform 0.15s;
-}
-
-.schedule-detail-repeat-chevron.open {
-  transform: rotate(180deg);
-}
-
-/* 频率档面板：细边容器，内含 radio 行（weekly 时后跟星期几圆钮行） */
-.schedule-detail-repeat-panel {
-  margin-top: 6px;
-  padding: 4px;
-  border: 1px solid var(--border);
-  border-radius: 8px;
-}
-
-.schedule-detail-repeat-option {
-  display: flex;
-  align-items: center;
-  gap: 8px;
-  width: 100%;
-  padding: 5px 8px;
-  border: none;
-  border-radius: 6px;
-  background: transparent;
-  font-family: inherit;
-  font-size: 12.5px;
-  color: var(--text-secondary);
-  text-align: left;
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-option:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-option.on {
-  color: var(--text-primary);
-}
-
-/* radio 圆点：14px 空心圈，选中时 accent 外圈 + 6px 实心内点 */
-.schedule-detail-repeat-dot {
-  width: 14px;
-  height: 14px;
-  flex-shrink: 0;
-  border: 1.5px solid var(--border);
-  border-radius: 50%;
-  position: relative;
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot {
-  border-color: var(--accent);
-}
-
-.schedule-detail-repeat-option.on .schedule-detail-repeat-dot::after {
-  content: "";
-  position: absolute;
-  top: 50%;
-  left: 50%;
-  width: 6px;
-  height: 6px;
-  border-radius: 50%;
-  background: var(--accent);
-  transform: translate(-50%, -50%);
-}
-
-/* 星期几多选圆钮行：margin-left 22px 与频率文案左对齐（圆点 14 + gap 8） */
-.schedule-detail-repeat-weekdays {
-  display: flex;
-  gap: 4px;
-  margin: 2px 0 6px 22px;
-}
-
-.schedule-detail-repeat-weekday {
-  width: 26px;
-  height: 26px;
-  padding: 0;
-  border: 1px solid var(--border);
-  border-radius: 50%;
-  background: transparent;
-  font-family: inherit;
-  font-size: 11.5px;
-  color: var(--text-secondary);
-  cursor: pointer;
-  transition:
-    background 0.15s,
-    border-color 0.15s,
-    color 0.15s;
-}
-
-.schedule-detail-repeat-weekday:hover {
-  background: var(--grid-line);
-}
-
-.schedule-detail-repeat-weekday.on {
-  border-color: var(--accent);
-  color: var(--accent);
-  background: var(--accent-softer);
-}
+/* 重复规则药丸 + 展开面板（2026-12-22 布局统一批）：历史私有描边重复条
+   （.schedule-detail-repeat-* 族，高度 28px 与时间药丸不齐）退役，改复用
+   InboxPanel.css 的 .inbox-todo-repeat-bar / .inbox-todo-repeat-panel 共享类族
+   ——与时间药丸等高（min-height 30px）、同底色无边框；面板作 time-row 顶层
+   轨道项整行展开（.inbox-todo-time-row > .inbox-todo-repeat-panel 规则命中） */
 
 /* —— 日程视图（2026-11-06 批 C；2026-11-09 布局重排）：viewedDate 起 14 天按日分组。
    自适应日卡网格铺满中栏（窄 1 列 / 宽自动多列，与月视图网格语言协调）；今天卡横跨
@@ -2565,9 +2420,6 @@
 .schedule-expand-btn:focus-visible,
 .week-head-col:focus-visible,
 .schedule-detail-topbar button:focus-visible,
-.schedule-detail-repeat-bar:focus-visible,
-.schedule-detail-repeat-option:focus-visible,
-.schedule-detail-repeat-weekday:focus-visible,
 .schedule-detail-minutes-done:focus-visible,
 .schedule-detail-delete:focus-visible,
 .schedule-detail-apply-action:focus-visible,
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -36,13 +36,9 @@ import {
   dateKeyOfOffset,
   NOTE_MAX_LEN,
   PRIORITY_COLORS,
-  RECURRENCE_FREQ_OPTIONS,
-  RECURRENCE_WEEKDAY_LABELS,
   occursOn,
   recurrenceText,
-  setRecurrenceFreq,
   TITLE_MAX_LEN,
-  toggleWeekday,
   type Project,
   type ScheduledTask,
   type Task,
@@ -71,6 +67,7 @@ import { avoidLensesForDate, energyRailFromProfile } from "../lib/scheduleStrate
 import type { Settings } from "../lib/settings";
 import type { ParsedInput } from "../lib/syntax";
 import ConfirmPopover from "./ConfirmPopover";
+import { RecurrencePanel, RecurrenceTrigger } from "./TaskEditControls";
 import { DURATION_PRESETS } from "./InboxPanel";
 import QuickAdd from "./QuickAdd";
 import SeriesScopeAsk from "./SeriesScopeAsk";
@@ -3911,8 +3908,10 @@ function ScheduleCanvas({
           {/* 任务属性行 + 时间属性行（2026-11-11 布局对齐批）：复用收件箱
               attr-row / time-row 类族两列 grid——耗时｜优先级一行、重复｜日期一行
               （与收件箱编辑区同构）；改期确认钮在 footer 操作行（对应收件箱
-              edit-actions 位）；重复面板/日期面板展开占满整行 */}
-          <div className="schedule-detail-attrs">
+              edit-actions 位）；重复面板/日期面板展开占满整行。2026-12-22 布局
+              统一批：重复药丸改用共享 RecurrenceTrigger（与时间药丸等高同风格），
+              全天日程挂 allday 修饰类切单列铺满（隐藏耗时与时间后无半栏悬空） */}
+          <div className={`schedule-detail-attrs${detailTask.allDay ? " allday" : ""}`}>
             <div className="inbox-todo-attr-row">
               {!detailTask.allDay && (
                 <div className="inbox-pill-group">
@@ -3970,53 +3969,26 @@ function ScheduleCanvas({
               </div>
             </div>
             <div className="inbox-todo-time-row">
-              {/* 重复规则摘要条（原独立设置行挪入左列）：改的是系列字段——
-                  "不重复" = 写 undefined 抹字段；例外行（"仅修改此日程"实体化的
-                  单次实体）不支持设置重复规则（后端 422 安全闸），入口禁用只读 */}
-              <button
-                type="button"
-                className="schedule-detail-repeat-bar"
-                aria-expanded={recurrenceOpen}
-                onClick={() => {
+              {/* 重复规则药丸（共享 RecurrenceTrigger，与右侧时间药丸等高同风格）：
+                  改的是系列字段——"不重复" = 写 undefined 抹字段；例外行（"仅修改
+                  此日程"实体化的单次实体）不支持设置重复规则（后端 422 安全闸），
+                  入口禁用只读 */}
+              <RecurrenceTrigger
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen}
+                disabled={detailTask.isException}
+                disabledLabel="单次例外"
+                title={
+                  detailTask.isException
+                    ? "重复系列的单次例外，不支持修改重复规则"
+                    : undefined
+                }
+                onToggle={() => {
                   setRecurrenceOpen((v) => !v);
                   setWhenOpen(false); // 与日期药丸面板互斥
                 }}
-                disabled={detailTask.isException}
-              >
-                {/* 图标替文字 Label（口径同收件箱编辑区药丸图标，2026-10-26 微调批） */}
-                <span className="schedule-detail-repeat-bar-label">
-                  <Repeat size={14} strokeWidth={2} />
-                </span>
-                <span
-                  className={`schedule-detail-repeat-bar-value${detailTask.recurrence ? "" : " muted"}`}
-                  title={
-                    detailTask.isException
-                      ? "重复系列的单次例外，不支持修改重复规则"
-                      : undefined
-                  }
-                >
-                  {detailTask.isException
-                    ? "单次例外"
-                    : detailTask.recurrence
-                      ? // weekly 收起态只显「每周」不列周几（收件箱同口径——列了
-                        // 显示不下拉伸药丸，明细见面板圆钮）；daily/monthly 文本短照显
-                        detailTask.recurrence.freq === "weekly"
-                        ? "每周"
-                        : recurrenceText(
-                            detailTask.recurrence,
-                            detailTask.dateOffset,
-                            "、",
-                          )
-                      : "不重复"}
-                </span>
-                {!detailTask.isException && (
-                  <ChevronDown
-                    size={13}
-                    strokeWidth={2}
-                    className={`schedule-detail-repeat-chevron${recurrenceOpen ? " open" : ""}`}
-                  />
-                )}
-              </button>
+              />
               {!detailTask.allDay && (
                 <WhenPicker
                   value={whenDraft}
@@ -4033,95 +4005,39 @@ function ScheduleCanvas({
                   }}
                 />
               )}
+              {/* 重复面板（共享 RecurrencePanel：radio 频率档 + weekly 星期几多选圆钮），
+                  time-row 顶层轨道项整行展开 */}
+              <RecurrencePanel
+                recurrence={detailTask.recurrence}
+                anchorOffset={detailTask.dateOffset}
+                open={recurrenceOpen && !detailTask.isException}
+                onClose={() => setRecurrenceOpen(false)}
+                onChange={(next) => {
+                  // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
+                  // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
+                  //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
+                  // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
+                  //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
+                  // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
+                  // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
+                  if (!next) {
+                    if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
+                    onUpdateTask(
+                      detailTask.id,
+                      { recurrence: undefined },
+                      {
+                        mode: "following",
+                        date: dateKeyOfOffset(detail.offset),
+                      },
+                    );
+                    return;
+                  }
+                  // 切频率（面板内 setRecurrenceFreq 重建）与 weekly 档内点星期圆钮
+                  //（toggleWeekday 结果）同为 all 直发改系列字段，next 即最终规则
+                  onUpdateTask(detailTask.id, { recurrence: next });
+                }}
+              />
             </div>
-            {/* 重复面板（radio 频率档 + weekly 的星期几多选圆钮）：整行展开 */}
-            {recurrenceOpen && !detailTask.isException && (
-              <div className="schedule-detail-repeat-panel">
-                {RECURRENCE_FREQ_OPTIONS.map((opt) => {
-                  const active = detailTask.recurrence
-                    ? detailTask.recurrence.freq === opt.value
-                    : opt.value === "none";
-                  // 当前生效的 weekly 规则（仅在 weekly 档且已选中 weekly 时存在）：
-                  // 提前收窄为 const，圆钮回调闭包里的 weekdays 访问才有类型保障
-                  const weeklyRule =
-                    opt.value === "weekly" &&
-                    detailTask.recurrence?.freq === "weekly"
-                      ? detailTask.recurrence
-                      : undefined;
-                  return (
-                    <div key={opt.value}>
-                      <button
-                        type="button"
-                        className={`schedule-detail-repeat-option${active ? " on" : ""}`}
-                        onClick={() => {
-                          // 「不重复」（2026-12-07 修复）：重复系列不能 all 直发抹规则——
-                          // 主行会退回创建基准日（多在过去），被点实例随规则一起消失
-                          //（用户视角「日程没了」）。改走 following 拆分：老系列 UNTIL
-                          // 截断（被点日前的历史实例保留）+ 新行无规则单次落被点实例日
-                          //（后端 _split_series 以 patch 覆盖继承规则），即「此日程及
-                          // 后续不再重复，保留眼前这条」；mode=this 被 422 闸拦（例外
-                          // 行不支持改规则），单次退出系列语义由拖拽/删除三问承担
-                          if (opt.value === "none") {
-                            if (!detailTask.recurrence) return; // 零变更守卫（口径同优先级圆点）
-                            onUpdateTask(
-                              detailTask.id,
-                              { recurrence: undefined },
-                              {
-                                mode: "following",
-                                date: dateKeyOfOffset(detail.offset),
-                              },
-                            );
-                            return;
-                          }
-                          onUpdateTask(detailTask.id, {
-                            recurrence: setRecurrenceFreq(
-                              detailTask.recurrence,
-                              opt.value,
-                              detailTask.dateOffset,
-                            ),
-                          });
-                        }}
-                      >
-                        <i className="schedule-detail-repeat-dot" />
-                        {opt.label}
-                      </button>
-                      {weeklyRule && (
-                        <div className="schedule-detail-repeat-weekdays">
-                          {RECURRENCE_WEEKDAY_LABELS.map((label, i) => {
-                            const n = i + 1;
-                            return (
-                              <button
-                                key={n}
-                                type="button"
-                                className={`schedule-detail-repeat-weekday${
-                                  weeklyRule.weekdays.includes(n) ? " on" : ""
-                                }`}
-                                onClick={() => {
-                                  // 最后一个星期不可取消（toggleWeekday 返 null 忽略）
-                                  const next = toggleWeekday(
-                                    weeklyRule.weekdays,
-                                    n,
-                                  );
-                                  if (next)
-                                    onUpdateTask(detailTask.id, {
-                                      recurrence: {
-                                        freq: "weekly",
-                                        weekdays: next,
-                                      },
-                                    });
-                                }}
-                              >
-                                {label}
-                              </button>
-                            );
-                          })}
-                        </div>
-                      )}
-                    </div>
-                  );
-                })}
-              </div>
-            )}
           </div>
           {/* 会后纪要（2026-11-10；入口 2026-11-11 布局对齐批挪 footer 图标钮）：
               已结束日程粘贴纪要原文提炼行动项（minutes 卡落助手面板，提取不生成
diff --git a/src/components/TaskEditControls.tsx b/src/components/TaskEditControls.tsx
--- a/src/components/TaskEditControls.tsx
+++ b/src/components/TaskEditControls.tsx
@@ -32,6 +32,22 @@ const PRIORITY_LABELS: Record<Task["priority"], string> = {
   low: "低",
 };
 
+// 后端优先级 number（1 高 2 中 3 低，TaskCreateBody 口径）↔ 前端色表键互转：
+// 数据源页编辑区与对话草案编辑区（2026-12-22 布局统一批）共用，单源在此
+export const prioLabel = (n: number): Task["priority"] => (n === 1 ? "high" : n === 3 ? "low" : "medium");
+export const PRIO_NUM: Record<Task["priority"], number> = { high: 1, medium: 2, low: 3 };
+
+// 条目时刻 → 重复规则 monthly/weekly 默认锚（相对今天的天数偏移）：切频率与
+// 「每月N日」显示需要基准日；无日期/坏值 → undefined 退化「每月」、weekly 默认周一
+export const anchorOffsetOf = (start: string | undefined): number | undefined => {
+  if (!start) return undefined;
+  const d = new Date(`${start.slice(0, 10)}T00:00`);
+  if (Number.isNaN(d.getTime())) return undefined;
+  const t0 = new Date();
+  t0.setHours(0, 0, 0, 0);
+  return Math.round((d.getTime() - t0.getTime()) / 86400000);
+};
+
 const WEEKDAY_ARIA: Record<number, string> = {
   1: "周一",
   2: "周二",
diff --git a/src/components/WhenPicker.tsx b/src/components/WhenPicker.tsx
--- a/src/components/WhenPicker.tsx
+++ b/src/components/WhenPicker.tsx
@@ -133,6 +133,8 @@ export default function WhenPicker({
   onConfirm,
   confirmLabel = "应用改期",
   confirmDisabled = false,
+  allowClear = true,
+  placeholder = "选择时间",
 }: {
   value: string;
   onChange: (v: string) => void;
@@ -142,6 +144,11 @@ export default function WhenPicker({
   onConfirm?: (v: string) => void;
   confirmLabel?: string;
   confirmDisabled?: boolean;
+  // 面板内「清除」钮开关（默认开）：排期草案编辑态关闭——其时间必填，清除后确认
+  // 会静默回退原时间，误导；拆解草案/收件箱/数据源/日历详情维持默认（2026-12-22）
+  allowClear?: boolean;
+  // 空值药丸占位文案（默认「选择时间」）：拆解草案传「暂入收件箱 · 选择时间」点明留空去向
+  placeholder?: string;
 }) {
   // 浏览月（打开时按已选值定位其月，否则当前月）
   const [whenView, setWhenView] = useState(() => {
@@ -196,7 +203,7 @@ export default function WhenPicker({
       >
         <Calendar size={14} strokeWidth={2} className="inbox-pill-icon" aria-hidden="true" />
         <span className={`inbox-todo-when-text${value ? "" : " muted"}`}>
-          {value ? formatWhenDraft(value) : "选择时间"}
+          {value ? formatWhenDraft(value) : placeholder}
         </span>
         <ChevronDown
           size={13}
@@ -243,13 +250,15 @@ export default function WhenPicker({
             })}
           </div>
           {/* 时间区：点小时保留分钟、点分钟保留小时；未选日期整区禁用（先点日历，
-              选日默认 09:00）、「清除」只清值不关面板 */}
+              选日默认 09:00）、「清除」只清值不关面板（allowClear 关闭时不渲染） */}
           <div className="inbox-todo-when-time">
             <span>时间</span>
             <span className="inbox-todo-when-time-val">{whenTime || "--:--"}</span>
-            <button type="button" disabled={!value} onClick={() => onChange("")}>
-              清除
-            </button>
+            {allowClear && (
+              <button type="button" disabled={!value} onClick={() => onChange("")}>
+                清除
+              </button>
+            )}
           </div>
           <WhenTimeColumns
             hour={whenTime ? whenTime.slice(0, 2) : ""}
diff --git a/src/widget/WidgetWindow.tsx b/src/widget/WidgetWindow.tsx
--- a/src/widget/WidgetWindow.tsx
+++ b/src/widget/WidgetWindow.tsx
@@ -1791,7 +1791,7 @@ function WidgetWindow() {
                   }
                 />
               </div>
-              <div className="schedule-detail-attrs">
+              <div className={`schedule-detail-attrs${detailTask.allDay ? " allday" : ""}`}>
                 <div className="inbox-todo-attr-row">
                   {!detailTask.allDay && (
                     <div className="inbox-pill-group" role="group" aria-label="耗时">

```


## 输出
严格输出一个 JSON 数组，不要其他文字：
[{"label":"run-NN","spec":0,"arch":0,"conventions":0,"restraint":0,"notes":"≤40字"}, ...]
