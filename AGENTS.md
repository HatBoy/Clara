# AGENTS.md

本文件为本仓库的跨工具唯一项目规则源（Antigravity 直接加载本文件，`CLAUDE.md` 仅通过 `@AGENTS.md` 引用本文件）。本文件只保留架构核心、项目约定与模块索引；各功能模块的定稿约束、实现细节、已知取舍全部在 `docs/` 模块文档中（见「模块文档索引」），动手改对应模块前先读其文档。历史批次明细归档在 `docs/tech-debt.md`，完整历史在 `git log`。

## 项目概述

Clara 是一个 AI 日程助手桌面应用，采用双进程架构：

- **前端宿主进程**（`src/` + `src-tauri/`）：Tauri 2 (Rust + React 19 + TypeScript + Vite)，只负责 UI 渲染与系统级交互（快捷键、托盘、进程生命周期管理）
- **后端边车进程**（`backend/`）：Python FastAPI，包揽全部业务逻辑——存储（SQLite）、定时调度、AI 推理（LangGraph 状态机 + 记忆系统）、第三方 API 接入

### 架构核心原则

物理边界："让 UI 归 UI，让系统归系统，让数据与计算归 Python"。避免在 Rust 和 Python 之间频繁传递大量数据包（IPC 开销大），通过 HTTP/SSE 轻量交互。

各层职责红线：
- **React（WebView）**：渲染 Timeline、聊天对话框、状态机进度。不在前端过滤日程数据、不写排重等业务逻辑
- **Rust（宿主）**：应用启动时拉起 Python 进程、关闭时杀死进程（防僵尸进程）；注册全局快捷键、系统托盘。**不让 Rust 读写 SQLite**
- **Python（边车）**：所有业务流、数据流、定时任务收敛于此，直接通过 ORM 操作 SQLite

### 通信协议

- 短链接（指令控制与数据拉取）：标准 HTTP RESTful
- 长链接（大模型流式输出、状态机进度）：**用 SSE，不用 WebSocket**（单向流更轻量，断线自动重连）

### 分层红线（后端）

- routers 只做 HTTP 编解码与状态码，业务逻辑一律下沉 services
- ORM（models）与 API 契约（schemas）分离，禁止 router 直接返回 ORM 对象
- agents 节点读数据一律调 services，禁止在 node 里重写查询、禁止 import router
- SQLite 路径必须落用户数据目录（Windows `%APPDATA%\clara\`）：PyInstaller onefile 下工作目录不确定——此坑在 config.py 第一天规避
- 技术选型：SQLAlchemy 2.0（`Mapped` 声明式）+ Pydantic v2 分离（**不用 SQLModel**）

## 后端目录架构

```text
backend/
├── main.py                 # FastAPI 入口：装配 app、CORS、挂载 routers（仅此职责）
├── config.py               # 配置：端口、数据库路径（区分 dev 与打包形态）
├── database.py             # SQLite 引擎/会话管理（WAL、get_db、init 建表）
├── models.py / schemas.py  # ORM 表结构 / Pydantic 请求响应模型
├── services/               # 业务逻辑层（tasks/schedules/llm/workflows/ai_data/
│                           #   data_ingest/chat_turn/chat_channels/mcp_session/
│                           #   cli_tools/integrations/local_folder/job_rules/
│                           #   jobs/preference_slots/weather/holidays/arbiter/
│                           #   sync_engine/sync_webdav/sync_config/sync_merge/backup/
│                           #   row_codec=同步域规范行编解码/sse_kit=SSE与后台任务运行时/
│                           #   task_split=替换式任务拆解与保序排期/…）
├── routers/                # HTTP 薄壳（schedules/tasks/projects/settings/reminders/
│                           #   ai_coach/ingest/mcp_servers/cli_tools/integrations/
│                           #   chat_channels/jobs/sync/…）
├── agents/                 # LangGraph：graph.py 双入口 + engine.py 统一排期引擎 +
│   ├── scheduler/          #   排期子图（intake→profiler→context→finder→adjudicator）
│   ├── strategist/         #   幕僚长子图（classifier→context_fetcher→brain→dispatcher）
│   └── common.py=子图共享工具面 / prompts.py / nodes.py / state.py / parsing.py / arbiter.py
└── tests/                  # pytest + TestClient（内存 SQLite，外键开，1888 例基线）
```

## 常用命令与验证门禁

### 日常开发调试（两个终端，先开终端 1）

```bash
# 终端 1：Python 后端（conda activate clara），热重载
cd backend && uvicorn main:app --host 127.0.0.1 --port 8000 --reload

# 终端 2：Tauri/React 前端（项目根目录）
npm run tauri dev
```

dev 数据库在 `backend/data/clara.db`。**2026-11-15 起任何模式启动一律零灌入测试数据**（用户拍板——启动重灌干扰程序测试）；需要测试数据手动跑 `cd backend && python gen_test_data.py`（随机生成日程，支持 `--count/--days/--wipe`）；用户配置由 `data/config_snapshot.json` 启动自愈恢复，勿删快照。

### 验证命令（按改动域执行）

- 前端 Lint：`npm run lint`（`eslint . --max-warnings 0`）
- 前端类型检查：`npx tsc --noEmit`
- Rust 编译检查：`cd src-tauri && cargo check`
- 后端测试：`conda activate clara && cd backend && python -m pytest`
- 拆解端到端冒烟：`npm run smoke:split`（需 `conda clara` 环境）
- 真机壳验证技能 `verify-clara`（`.claude/skills/verify-clara/`，helper `scripts/verify/verify-clara.mjs`）：`up / doctor / drive <recipe> / down`，机制与边界见 SKILL.md
- 禁止主动运行：`npm run build` / `npm run build:all`（除非用户明确要求，默认由人工触发）

### 打包发布（conda activate clara 后，项目根目录，人工或显式要求时执行）

```bash
npm run build:all    # = 先 PyInstaller 编 sidecar → src-tauri/bin/，再 tauri build
```

产物：`src-tauri/target/release/bundle/nsis/Clara_<version>_x64-setup.exe`（targets 已限定 nsis）。版本单源在 `src-tauri/tauri.conf.json`（关于页动态读取）。**红线：改过后端必须重跑 build:backend 再 tauri build**（`build:all` 串联已消手动顺序风险）。

## Git 规范

- 默认分支 `main`，**严禁擅自执行 `git push`**（仅在用户明确要求时推送）。
- 完成改动并通过对应验证后，先 `git status` 检查无敏感/无关/临时文件，再按需暂存并提交，遵循 Conventional Commits（`<type>(<scope>): <subject>`）。

## 关键实现细节

- **前端渲染性能基线**（2026-12-07 ui-convergence 批 1）：`npm run perf:baseline`（conda clara 环境，独占 8000/1420 端口）一条命令起隔离环境→四场景→基线报告→关停；产物 `.scratch/ui-convergence/perf/baseline.{md,json}` 覆盖式，优化票复跑对照即前后数字；探针/假流/口径详见票 02 批报告与 scripts/ 文件头。S4 假流自票 05 起双口径（低频 5 字/帧×70ms + 高频 1 字/帧×5ms——rAF 节流收益只有高频窗口可测）；跨日跑测存在 S2/S3 计数类确定性漂移（票 05 批报告登记，前后对比认同日双跑）。
- **UI 一致性收敛工程（ui-convergence，2026-12-07–12-10；规格与报告在 `.scratch/ui-convergence/`）**：**全 16 票自动侧已闭环**，**人工侧真机验收与 RC8 GUI 复跑待用户集中执行**（清单见 `.scratch/ui-convergence/rc8-manual-gui-rerun.md`）。改前端样式前的硬纪律：lint + tsc 双静态门；新增文字按钮与文本输入挂 tokens.css 全局族（勿在组件 CSS 复制盒视觉）；新增可交互元素补 `:focus-visible`（全站惯例已成文 docs/main-layout.md）；新增 Enter 提交类输入 handler 与 Esc 关闭监听补 `isComposing` 守卫（合成事件走 `nativeEvent`，全站惯例已成文 docs/main-layout.md）；新增纵向滚动容器补 5px 细滚动条 + Firefox 兜底；纯全局 CSS 无 mixin，规则副本散落是架构常态。Windows 上给 npm 脚本加 conda 环境须用 POSIX 形式 `PATH="/c/IDE/miniconda3/envs/clara:$PATH"`——`C:/…` 形式 MSYS 内部 `which` 认得但传给 Windows 子进程后搜不到。
- **自起后端脚本纪律**：任何脚本/探针自起 uvicorn 必须传 `CLARA_DATA_DIR=<临时目录>`（perf:baseline 与 smoke-NN 脚本已带）——漏传即连 dev 库 `backend/data/clara.db`，读到真实 sync_settings 后会对用户 WebDAV 做真实同步、触发自动备份并认领当日工作流槽位（2026-12-09 探针事故，处置见 docs/tech-debt.md 2026-12-10 条目）；探针后端日志落文件勿 `stdio: ignore`，跑测前后核对 dev 库 `clara.db-wal` mtime 不变。`database._ensure_updated_at_triggers` 已覆盖全部 22 张同步表（含 `tasks`/`app_settings` 等 12 张补挂 `WHEN NEW.updated_at IS OLD.updated_at` 守卫触发器），裸 SQL 更新漏带 `updated_at` 时自动补盖时间戳以保障同步 LWW 一致性。
- **发版验收**：八模块确定性验收、性能口径、真实服务门控及上线限制见 `backend/tests/RELEASE_ACCEPTANCE.md`；只用单人统一聊天上下文。
- **开发关停**：提醒与工作流的常驻 SSE 订阅在 Uvicorn 开始关闭时主动结束，不依赖前端先断开；开发模式仍由后端终端的 Ctrl+C 停止 reload 父子进程。
- **打包裁剪红线**：
  - **LiteLLM**：生成静态 hiddenimports 清单，不执行被排除的代理管理包；保留 SDK 启动实测加载的 `_native`，排除 `litellm/proxy/_experimental/out/`、`proxy/swagger/`、`proxy/_lazy_openapi_snapshot.json`、`proxy/logo*` 与 HF 元数据；动态 exclude 惰性小众供应商/proxy 子包/rust_bridge 本体（详见 `docs/model-providers.md` 打包裁剪节）。**严禁排除 `tokenizers`（`litellm/utils.py:50` 顶层硬导入）与 `rich`（`mcp.server.fastmcp.utilities.logging` 运行时硬导入）**。
  - **飞书**：已切换为轻量自研 `services/feishu_client.py`（零 `lark_oapi` / `google.protobuf` 依赖），打包显式排除 `lark_oapi`、`Crypto`。
  - **文档解析**：已切换为轻量自研 `services/doc_converter.py`（按后缀确定性分发），打包显式排除 `markitdown`、`magika`、`onnxruntime`、`numpy`、`pandas`、`pypdfium2`、`pdfplumber`、`PIL._avif`、`xlsxwriter`、`fsspec`。
  - **MCP**：只收集 SDK 客户端、服务端、共享与平台子包；不扫描可选的 `mcp.cli`，构建不依赖 `typer`。
  - **字节码优化**：启用 `--optimize=1`（严禁 `--optimize=2`，保留 `@tool` / `@mcp.tool()` 所需的 `__doc__`）。
- **Sidecar 机制**：`build_backend.py` 以 PyInstaller `--onedir` 打包 `main.py` 并镜像同步至 `src-tauri/resources/backend/`（由 `tauri.conf.json` 的 `bundle.resources` 映射为 `<resource_dir>/backend/`，交由 NSIS LZMA Solid 统一压缩，避免 `--onefile` zlib 双层压缩失效）；`src-tauri/src/lib.rs` 清洗 Windows `\\?\` 前缀后经 `app.shell().command(bin_path)` 启动（自动带 `CREATE_NO_WINDOW`），保留 Job Object 灭树与 `stdin` 优雅关闭协议。`src-tauri/resources/backend/.gitkeep` 保障干净 clone 后 `cargo check` / `tauri dev` 不报错。dev 固定端口 8000 不自动拉起（恒双终端手动启动）；打包版由宿主 spawn 时 `--port N` 传入（默认 8086）。`smoke_test` 强制传临时 `CLARA_DATA_DIR` 隔离真实用户库。
- **宿主依赖钉线**：`src-tauri/Cargo.toml` 钉 `tauri = "~2.11"` + `tauri-plugin-global-shortcut = "~2.3"`——crate 须与 npm 侧 `@tauri-apps/api`(2.11.x) 同 major.minor，否则 dev 启动报 mismatch 警告；升 npm 时两行同步放开；改这两行会触发全量重解析，正解见 docs/shortcuts.md §二（lock 恢复法）。**单实例插件 `tauri-plugin-single-instance = "~2.3"`**（**必须 Builder 第一个注册**；2.5.x 起 require tauri ^2.12 与钉线冲突——升 tauri 时此行同步放开）。
- README.md 是开源发布 README（中文主 + README.en.md 英文，截图占位在 docs/screenshots/，用户手动补图）；早期目标蓝图已移 `docs/product-blueprint.md`。

## 当前状态总览（覆盖式快照，2026-12-19）

**当前实现**：日历与 AI 双轨严格保持单文件 SQLite WAL + FTS5 trigram（零向量库/零本地 Embedding）。近期核心演进（完整批次明细与既定取舍见 `docs/tech-debt.md` 与对应模块文档）：
- **2026-12-11 全维审计四批 + 双轴审查闭环**：稳定性/数据安全（Windows Job Object、恢复后 WebDAV 暂停与三选解决条、22 表 `updated_at` 守卫、分级超时）、双轨排期与记忆自学习调优、UI/UX 精修，以及生物钟精力轨道 / 8s 专注熔断 / 过载检测 / 滞留任务 15m 破冰微创新。
- **2026-12-18 长任务智能拆解与替换式排期全链闭环（ADR-0001 / ADR-0002）**：统一拆解引擎 `services/task_split.py` 收口四入口（`>120m` 胶囊提醒、手动拆解、对话预路由/微调、夜间 `hardtask`），原子替换原大任务并支持 `Ctrl+Z` 回滚与统计免取消/拖延惩罚，隔离库 `npm run smoke:split` 全绿。
- **2026-12-19 统计报告页「幕僚案头」重构**：三视图分段（案头简报 / 时间与精力 / 周期复盘）+ `@container report` 三栏响应式 + Canvas 主题实时重绘 + 右栏欢迎态快捷提问（详见 `docs/reports.md`）。

**验收口径**：全量后端 pytest 1888 例全绿、前端 `eslint --max-warnings 0` + `tsc --noEmit` 零错误零警告、隔离库 Playwright 拆解端到端冒烟（`npm run smoke:split`）全绿、Rust `cargo check` 零错误零警告。

| 功能域 | 现状 | 文档 |
|---|---|---|
| 日历核心 | 三栏布局、日/周/月三视图、拖拽排期（**冲突预览 + 冲突数**）、收件箱与项目右栏、快捷录入三符号文法、日程完成态、**撤销最近一次操作**（进程内快照栈）、**会议前后虚拟缓冲块**、提醒调度（SSE + 独立提醒窗 + 稍后推提醒 + Windows 可操作 toast）、窗口/栏宽持久化、桌面小部件、首启入职访谈、生物钟精力轨道与专注熔断 | main-layout / calendar-views / inbox-tasks / quick-add / reminders / windows-widget |
| 全局快捷键 | 16 动作（含 open-search），设置页两列格子 + 自定义/被占用徽标，shortcuts.json 持久化（Rust 侧） | shortcuts.md |
| 统一搜索 | 标题/备注/拼音首字母/时间词解析，任务（系列实例展开）+ 项目 + 建议条目，三入口（侧栏框/Ctrl+K/Ctrl+Alt+F）+ 跳转定位 | search.md |
| 统计报告 | 三栏「幕僚案头」布局：三视图分段（**案头简报 / 时间与精力 / 周期复盘**）+ 近 7/30/90 天 + PNG 导出 + `@container report` 响应式 + 主题自适应 Canvas 图表 + 右栏独立问答 `StatsChatPanel`（含 4 快捷提问胶囊）；已排除拆解替换原大任务惩罚 | reports.md |
| 设置中心 | 十一菜单全实现：通用偏好 / 个性化人格 / 模型接入（LiteLLM + 辅助小模型槽）/ 智能体（AI 用量与成本面板）/ 数据接入 / 聊天通讯 / 记忆画像 / 定时任务 / 同步备份（WebDAV 全自动增量同步 + 退出冲刷 + 恢复对账 + 7 天三槽备份 + CSV/.ics 导出）/ 快捷键 / 关于我们 | settings.md 及各专项文档 |
| AI 智能体 | chat 八意图路由、排期子图与幕僚长子图双轨、统一混合排期引擎、**长任务智能拆解与替换式排期（`services/task_split.py`）**、会后纪要→行动项提炼、滞留任务 15m 破冰、滚动上下文压缩、人格注入、流式打字机 + Markdown | ai-agents.md / ai-pipeline.md |
| 记忆系统 | 双层确定性架构（Tier 1 规则四槽 + Tier 2 情节事实 FTS5 trigram）+ 行为遥测 + 夜间反思自进化 + 仲裁者让位闸 | ai-agents.md §6.1 |
| 数据接入 | 四源管道（Composio / MCP + 本地文件夹 / CLI 三精选 + 自定义只读命令）、增量游标与台账、结构化源零 LLM 直映射、高可信直通、数据源页、`.ics` 日历文件导入 | ai-ingest.md / data-*.md / datasource.md |
| 聊天通讯 | 飞书/钉钉/企微长连接 + 微信扫码（iLink），远程对话式确认（草案/删除）、定时任务推送渠道链、连接错误分类提示 | chat-comm.md |
| 定时任务 | agent_loop 60s tick 判定即认领：晨间 / 采集多槽 / 夜间三合一 / 会前准备 / 高难任务（收编至 `task_split` 产 `split` 草案卡）/ 会后纪要邀请 / 自定义简报 / 心跳监控 | scheduled-jobs.md |
| 前端 UI 收敛 | ui-convergence 16/16 票自动侧闭环（ESLint 护栏、渲染收窄、令牌单源、冻结线双轴审计零违例）；**人工侧集中真机验收待用户执行** | main-layout.md + .scratch/ui-convergence/summary-report.md |

**下一步主任务**：真实层复跑（真实 LLM 13 例含 Bug#4 真仲裁终验 + 真实 WebDAV 完整三轮，闭环 RC8 批 R3 失败与 `qa-test-bb11…` 残留目录清理）→ RELEASE_ACCEPTANCE.md 终稿；按 `.scratch/ui-convergence/rc8-manual-gui-rerun.md` 重打安装包后集中复核 ui-convergence 人工真机视觉/手感 + RC8 安装形态退出冲刷/升级恢复/启动时间 + DW-5 widget 双窗与 GUI 手感项。全部遗留与取舍见 `docs/tech-debt.md`。

## 模块文档索引

| 文档 | 范围（何时读） | 状态 |
|---|---|---|
| [PRODUCT.md](PRODUCT.md) | 产品事实（用户 / 定位 / 长期红线 / 范围边界 / 品牌 / 证据 / 原则 / 改造边界）——动 UI 或做产品取舍前必读；视觉系统不在此，归 DESIGN.md | 已落地（2026-12-16 impeccable init） |
| [DESIGN.md](DESIGN.md) | 设计系统：北极星「幕僚案头」/ 幕僚印色 / 紧凑字阶 / 三栏与时间轴布局 / 分层玻璃与阴影四档 / 形状与虚线语法 / 全局控件族 / Do & Don't——frontmatter 令牌为规范值（与 tokens.css 同源），改任何样式前与 main-layout.md 并读；sidecar `.impeccable/design.json` 供面板渲染，重生成 DESIGN.md 时同步 | 已落地（2026-12-16 impeccable document） |
| [main-layout.md](docs/main-layout.md) | 三栏布局 / 拖拽 / 毛玻璃体系与 backdrop-filter 红线 / 滚动条惯例 / Sidebar / SettingsDialog 骨架——改布局、样式、弹层前必读 | 持续演进 |
| [calendar-views.md](docs/calendar-views.md) | 日 / 周 / 月三视图 / 卡片唯一盒子约束 / 重复展开 / 拖拽拉伸 / 详情浮层——改日程卡、视图前必读 | 持续演进 |
| [inbox-tasks.md](docs/inbox-tasks.md) | 收件箱与项目右栏 / 待办编辑区 / 一键智能安排 / 拖拽流转——改右栏或待办交互前必读 | 持续演进 |
| [quick-add.md](docs/quick-add.md) | 快捷录入三符号文法——改录入行为前必读 | 已定稿 |
| [shortcuts.md](docs/shortcuts.md) | 全局快捷键：持久化 / 16 动作 / 分发链 / 改键与冲突 / 依赖版本配套——改快捷键前必读 | 已落地 |
| [search.md](docs/search.md) | 统一搜索：端点契约 / 时间词解析 / 拼音匹配 / 三入口与跳转链 / 取舍——改搜索前必读 | 已落地（2026-11-06 四档） |
| [reports.md](docs/reports.md) | 统计报告页：「幕僚案头」三视图 / `@container report` / StatsChatPanel 独立对话 / 聚合口径与拆解免惩罚 / AI 周月报留档 / Canvas 主题自适应图表 / PNG 导出——改统计前必读 | 已落地（2026-12-19 幕僚案头重构） |
| [backend-core.md](docs/backend-core.md) | models / schemas / services / routers / seed / 删除场景 / 列迁移——改后端任何逻辑前必读 | 持续演进 |
| [api-link.md](docs/api-link.md) | api.ts 转换层 / 乐观更新与自愈 / rrule——改前后端契约前必读 | 持续演进 |
| [settings.md](docs/settings.md) | 设置全链（控件族 / 系统级接通 / 端口架构）——改设置项前必读 | 持续演进 |
| [scheduled-jobs.md](docs/scheduled-jobs.md) | 定时任务全链：触发模型 / 任务目录 / 识别规则 / briefs CRUD——改 workflows、job_rules 前必读 | 已落地 |
| [reminders.md](docs/reminders.md) | 提醒调度循环 / SSE 推送 / 提醒窗 / 提示音 | 已实现 |
| [model-providers.md](docs/model-providers.md) | 模型接入：ModelProvider 表 / LiteLLM 统一协议 / 密钥只写与行内清除 / 激活互斥 / 辅助小模型槽 | 已定稿 |
| [data-composio.md](docs/data-composio.md) | Composio 云端应用接入 | 已定稿 |
| [data-mcp.md](docs/data-mcp.md) | MCP 客户端 / 本地文件夹内置服务端 / 精选模板 | 已实现 |
| [data-cli.md](docs/data-cli.md) | CLI 工具第四源：适配器注册表 / 安全执行器 / 自定义只读命令——改 cli_tools 前必读 | 已落地 |
| [windows-widget.md](docs/windows-widget.md) | 窗口与栏宽持久化 / 桌面小部件 / 双窗同步协议 | 已定稿 |
| [sync-backup.md](docs/sync-backup.md) | 同步备份全链：WebDAV 三路合并引擎（三守卫/冷启动三分支/增量语义/updated_at 触发器地基）/ 双 zip 格式兼容 / 自动备份槽位与清理红线 / WebDAV 兼容坑 | 已落地（2026-11-14） |
| [ai-agents.md](docs/ai-agents.md) | AI 智能体分工：双子图架构 / 统一排期引擎 / 记忆系统 §6.1 / 接缝契约（call_llm / build_graph / run_* / draft_plan schema / SSE 协议 / pending 生命周期）/ 红线与常见坑——动手写 agents/ 前必读 | 已落地 |
| [ai-pipeline.md](docs/ai-pipeline.md) | AI 配套管道：llm 封装 / 工作流调度 / SSE 壳 / 滚动上下文 / 人格注入 / 降级矩阵——改 AI 配套任何环节前必读 | 已实现 |
| [ai-ingest.md](docs/ai-ingest.md) | 数据接入采集与提炼：管道 / 游标与台账 / trusted 直通 / 结构化直映射——改 data_ingest、采集工作流前必读 | 已落地 |
| [tech-debt.md](docs/tech-debt.md) | 全部技术债 / 已知取舍 / 审查修复记录 / 下一步——排期新工作前先读 | 持续登记 |
| [qa-suite.md](docs/qa-suite.md) | QA 套件：双轨制架构（确定性 ~1817 例 + 真实 LLM/WebDAV env 门控）/ 替身纪律六红线 / 断言口径速查（含 prompt-reach 探针）——写或改 test_qa_* 前必读 | 已落地（2026-11-24 验收批） |
| [chat-comm.md](docs/chat-comm.md) | 聊天通讯渠道：worker 与 epoch 守卫 / 远程确认 / 推送渠道链——改 chat_channels、chat_turn 前必读 | 已落地 |
| [datasource.md](docs/datasource.md) | 数据源页：建议第二视图 / 条目级结算 / 直排两通路——改 DataSourcePanel 前必读 | 已落地 |
| [manual-tests.md](docs/manual-tests.md) | 真机统一测试用例（P0/M/N/A/D/CM/MEM/S/NB 系列全清单）——真机冒烟照单执行，结果回填 | 持续回填 |
| [ai-optimization.md](docs/ai-optimization.md) | AI 全链优化方案（四轮迭代 + 9 批计划）——九批已于 2026-11-01 全量落地，留档备查 | 已落地 |
| [product-blueprint.md](docs/product-blueprint.md) | 早期目标蓝图（产品定位 / 破局点 / 数据来源设计哲学）——溯源产品定位时读 | 已归档 |

## 模块文档使用与维护规则

1. **动手改某功能模块前，先读对应模块文档**——定稿约束、红线、已知取舍都登记在模块文档内，不在本文件
2. **功能变更后更新对应模块文档**（覆盖式更新现状，不记流水账），并同步上方索引行的状态；本文件只在大方向变化时更新，且控制总大小远低于 24KB
3. **新增功能模块时**在 `docs/` 新建模块文档（英文 kebab-case 命名）并在索引登记
4. **状态流水账只进 `docs/tech-debt.md`**（当日条目制）——`AGENTS.md` 状态区保持上表的覆盖式快照，不追加历史叙述

## Agent skills

### Issue tracker

议题以本地 markdown 文件跟踪，位于 `.scratch/<feature-slug>/`。见 `docs/agents/issue-tracker.md`。

### Triage labels

分诊标签沿用五个默认角色字符串，与角色名一致。见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文布局：根目录 `GLOSSARY.md` + `docs/adr/`。见 `docs/agents/domain.md`。
