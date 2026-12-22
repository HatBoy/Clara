# AGENTS.md

本仓库唯一的跨工具项目规则源（`CLAUDE.md` 仅以 `@AGENTS.md` 引用它）。模块细节在 `docs/`（见文末索引），历史取舍与开放债在 `docs/tech-debt.md`，完整历史在 `git log`。

## 架构红线

双进程：Tauri 宿主（`src/` + `src-tauri/`，Rust + React）只做 UI 渲染、快捷键、托盘与进程生命周期；Python 边车（`backend/`，FastAPI）包揽全部业务、存储、调度与 AI。进程间只走 HTTP REST + SSE（不用 WebSocket——单向流更轻、断线自动重连），避免 IPC 大包往返。

- React 不做业务逻辑（不过滤日程、不排重）；Rust 不读写 SQLite；数据与计算一律归 Python。
- routers 只做 HTTP 编解码与状态码翻译，业务下沉 services；ORM（models）与契约（schemas）分离；agents 节点经 services 读数据、不 import router。机器强制：`backend/tests/test_architecture_boundaries.py`（含存量违规棘轮清单 `AGENTS_QUERY_DEBT`，只减不增）。
- SQLAlchemy 2.0 + Pydantic v2（不用 SQLModel）；SQLite 单文件，打包形态落用户数据目录（工作目录不确定，`config.get_data_dir` 单点，`CLARA_DATA_DIR` 可覆盖）。

## 开发

两个终端，先开后端：`cd backend && uvicorn main:app --host 127.0.0.1 --port 8000 --reload`（conda `clara` 环境），再 `npm run tauri dev`。dev 固定 8000、不自动拉起。

- dev 库 `backend/data/clara.db`。任何模式启动**零灌入测试数据**（启动重灌会干扰测试）；要数据手动跑 `cd backend && python gen_test_data.py`。
- `backend/data/config_snapshot.json` 是用户配置的启动自愈快照，勿删。
- 任何脚本/探针自起 uvicorn **必传 `CLARA_DATA_DIR=<临时目录>`**——漏传即连 dev 库，会做真实 WebDAV 同步、触发自动备份（2026-12-09 事故）。探针日志落文件；跑测前后核对 dev 库 `clara.db-wal` mtime 不变。
- Windows 下给 npm 脚本补 conda 环境必须用 POSIX 形式：`PATH="/c/IDE/miniconda3/envs/clara:$PATH"`（`C:/…` 形式子进程搜不到）。
- 新增同步表/列：`database.py` 的列迁移清单、`SYNC_TABLES`、`_ensure_updated_at_triggers` 三处配套。
- 宿主依赖成组升级：`src-tauri/Cargo.toml` 的 `tauri ~X.Y` 须与 npm `@tauri-apps/api` 同 major.minor（升 npm 时两行同步放开）；单实例插件必须第一个注册；lock 恢复法见 `docs/shortcuts.md`。前两者有测试强制。

## 改前端样式前

- 新文字按钮/文本输入挂 `src/styles/tokens.css` 全局控件族，勿在组件 CSS 复制盒视觉；纯全局 CSS 无 mixin，规则副本散落是架构常态。
- 新可交互元素补 `:focus-visible`（规格单源在 tokens.css 按钮/输入族）；memo 过的外壳面板新增 props 须引用稳定（useMemo/useCallback），内联对象或箭头函数会打穿 memo 且无机器护栏。
- 纵向滚动容器用 4px 细滚动条（照 `.schedule-scroll`，Firefox `scrollbar-width: thin` 兜底）；含 fixed 后代的表面本体禁挂 `backdrop-filter`（改走 `::before` 垫层）。两者由 `scripts/audit/css-conventions.test.ts` 强制。
- Enter/Esc 处理器的 IME 组合态守卫由 ESLint `clara/ime-composing-guard` 强制（合成事件上 `e.isComposing` 不存在，须经 `nativeEvent`）。

## 验证（按改动域，完成前必跑）

- 前端：`npm run lint`、`npx tsc --noEmit`、`npm run test`
- Rust：`cd src-tauri && cargo check`
- 后端：`conda activate clara && cd backend && python -m pytest`
- 拆解端到端：`npm run smoke:split`；真机壳：`verify-clara` 技能（`.claude/skills/verify-clara/`，`up / doctor / drive / down`）
- 禁止主动运行 `npm run build` / `npm run build:all`，除非用户明确要求。

## 打包（仅用户要求时）

`npm run build:all`（conda `clara` 环境，项目根目录）= 先 PyInstaller 编边车再 tauri build；产物在 `src-tauri/target/release/bundle/nsis/`。裁剪红线（严禁排除 tokenizers/rich、仅 `--optimize=1`）有测试强制；其余裁剪细节见 `docs/model-providers.md`，流程见 `docs/development.md`。

## Git

默认分支 `main`；严禁擅自 `git push`。验证通过后 `git status` 核对无敏感/临时文件，按路径显式暂存，Conventional Commits（`<type>(<scope>): <subject>`）。

## 文档与议题

- 改某模块前先读其文档；改完覆盖式更新现状（不记流水账）；新模块在 `docs/` 新建英文 kebab-case 文档并登记到下表。
- 日期叙事、修复记录、状态流水只进 `docs/tech-debt.md`；排期新工作先读它的「下一步」。
- 议题跟踪 `.scratch/<feature-slug>/spec.md` + `issues/NN-<slug>.md`（顶部 `Status:` 行）；术语 `GLOSSARY.md`；决策 `docs/adr/`。

## 模块索引

| 文档 | 何时读 |
|---|---|
| [PRODUCT.md](PRODUCT.md) | 产品事实（用户 / 定位 / 长期红线 / 范围边界 / 品牌）——动 UI 或做产品取舍前必读 |
| [DESIGN.md](DESIGN.md) | 设计系统：北极星「幕僚案头」/ 幕僚印色 / 紧凑字阶 / 分层玻璃 / 全局控件族 / Do & Don't——改任何样式前与 main-layout.md 并读 |
| [main-layout.md](docs/main-layout.md) | 三栏布局 / 拖拽 / 毛玻璃体系与 backdrop-filter 红线 / 滚动条惯例 / Sidebar / SettingsDialog 骨架 |
| [calendar-views.md](docs/calendar-views.md) | 日 / 周 / 月 / 议程四视图 / 卡片唯一盒子约束 / 重复展开 / 拖拽拉伸 / 详情浮层 |
| [inbox-tasks.md](docs/inbox-tasks.md) | 收件箱与项目右栏 / 待办编辑区 / 一键智能安排 / 拖拽流转 |
| [quick-add.md](docs/quick-add.md) | 快捷录入三符号文法 |
| [shortcuts.md](docs/shortcuts.md) | 全局快捷键：持久化 / 16 动作 / 分发链 / 改键与冲突 / 宿主依赖配套与 lock 恢复 |
| [search.md](docs/search.md) | 统一搜索：端点契约 / 时间词解析 / 拼音匹配 / 三入口与跳转链 |
| [reports.md](docs/reports.md) | 统计报告页：「幕僚案头」三视图 / StatsChatPanel / 聚合口径 / Canvas 主题自适应 / PNG 导出 |
| [backend-core.md](docs/backend-core.md) | models / schemas / services / routers / seed / 6 场景删除策略 / 列迁移 |
| [api-link.md](docs/api-link.md) | api.ts 转换层 / 乐观更新与自愈 / rrule |
| [settings.md](docs/settings.md) | 设置全链（控件族 / 系统级接通 / 端口架构） |
| [scheduled-jobs.md](docs/scheduled-jobs.md) | 定时任务全链：触发模型 / 任务目录 / 识别规则 / briefs CRUD |
| [reminders.md](docs/reminders.md) | 提醒调度循环 / SSE 推送 / 提醒窗 / 提示音 |
| [model-providers.md](docs/model-providers.md) | 模型接入：ModelProvider 表 / LiteLLM 统一协议 / 密钥只写 / 激活互斥 / 辅助小模型槽 / 打包裁剪 |
| [data-composio.md](docs/data-composio.md) · [data-mcp.md](docs/data-mcp.md) · [data-cli.md](docs/data-cli.md) | 数据接入连接器：Composio / MCP + 本地文件夹 / CLI 只读命令 |
| [windows-widget.md](docs/windows-widget.md) | 窗口与栏宽持久化 / 桌面小部件 / 双窗同步协议 |
| [sync-backup.md](docs/sync-backup.md) | 同步备份全链：WebDAV 三路合并 / 冷启动分支 / 双 zip 格式 / 自动备份槽位 / WebDAV 兼容坑 |
| [ai-agents.md](docs/ai-agents.md) | AI 智能体分工：双子图架构 / 统一排期引擎 / 记忆系统（§2.5）/ 接缝契约 / 红线与常见坑——动手写 agents/ 前必读 |
| [ai-pipeline.md](docs/ai-pipeline.md) | AI 配套管道：llm 封装 / 工作流调度 / SSE 壳 / 滚动上下文 / 人格注入 / 降级矩阵 |
| [ai-ingest.md](docs/ai-ingest.md) | 数据接入采集与提炼：管道 / 游标与台账 / trusted 直通 / 注入防护 |
| [datasource.md](docs/datasource.md) | 数据源页：建议第二视图 / 条目级结算 / 直排两通路 |
| [chat-comm.md](docs/chat-comm.md) | 聊天通讯渠道：worker 与 epoch 守卫 / 远程确认 / 推送渠道链 |
| [development.md](docs/development.md) | 两种进程模型 / 数据目录 / 构建安装包 / 常见误判 |
| [cpto-implementation.md](docs/cpto-implementation.md) | 时间策略 / 设备密钥 / proposal_decisions 结算 / 三段延迟基线 |
| [qa-suite.md](docs/qa-suite.md) | QA 套件：双轨制 / 替身纪律红线 / 断言口径——写或改 test_qa_* 前必读 |
| [manual-tests.md](docs/manual-tests.md) | 真机统一测试用例——真机冒烟照单执行 |
| [tech-debt.md](docs/tech-debt.md) | 开放技术债 / 不可从代码推出的取舍 / 审查修复记录——排期新工作前先读 |
| [RELEASE_ACCEPTANCE.md](backend/tests/RELEASE_ACCEPTANCE.md) | 发版放行条件 / 复跑规程 / 真实服务门控与上线限制 |
| product-blueprint.md · ai-optimization.md · clara_prd_v2_0.md | 溯源资料，不代表现状 |
