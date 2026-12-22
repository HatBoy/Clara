# AI 面向文档审计 · 逐条盘点分类总表

> 范围：AGENTS.md（常驻）+ docs/**（含 adr/、agents/、RELEASE_ACCEPTANCE.md）+ PRODUCT/DESIGN/GLOSSARY + .scratch/**/*.md + .claude/skills/verify-clara。
> 逐条明细见 `inventory/C0…C10`（共 11 组、约 360KB）。字节口径（`wc -l` 对单行巨段严重低估：main-layout.md 仅 16 行却有 27KB）。
> 分类码：**D1** 复述代码 · **D2** 已有机器强制 · **D3** 历史叙事 · **D4** 重复/模板 · **D5** 过时/矛盾 · **H** 可转硬约束 · **K** 须保留为文字 · **R** 参考/档案。

## 一、总量与分布（瘦身前）

| 组 | 文件 | 字节 | D1 | D2 | D3 | D4 | D5 | H | K | R | 可删估计 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| C0 | AGENTS.md（常驻） | 24,026 | 7,900 | — | 3,300 | 1,200 | 500 | 3,600 | 7,300 | — | ≈12,400 |
| C1 | PRODUCT.md | 10,660 | 1,249 | 0 | 0 | 0 | 454 | 406 | 8,145 | 423 | 1,700 |
| C1 | GLOSSARY.md | 11,102 | 7,440 | 0 | 132 | 0 | 0 | 0 | 3,530 | 0 | 7,570 |
| C1 | DESIGN.md | 34,835 | 26,190 | 0 | 0 | 616 | 276 | 1,212 | 6,539 | 0 | 27,080 |
| C1 | docs/README.md | 2,503 | 0 | 0 | 0 | (与 AGENTS 索引重复) | 0 | 0 | 175 | 2,314 | 2,500 |
| C1 | docs/development.md | 2,833 | 336 | 0 | 0 | 229 | 657 | 0 | 1,457 | 146 | 1,220 |
| C1 | docs/agents/*.md（3 文件） | 4,348 | 0 | 0 | 0 | 2,364 | 0 | 0 | 1,934 | 0 | 2,364 |
| C1 | docs/adr/*.md（2 文件） | 6,154 | 556 | 0 | 881 | 84 | 0 | 0 | 3,081 | 1,473 | 1,521 |
| C1 | backend/tests/RELEASE_ACCEPTANCE.md | 11,183 | 0 | 0 | 7,184 | 0 | 264 | 0 | 3,171 | 530 | 7,450 |
| C2 | docs/backend-core.md | 23,655 | 4,400 | 3,700 | 5,900 | 1,350 | 600 | 0 | 7,700 | 0 | 17,650 |
| C2 | docs/api-link.md | 10,975 | 3,300 | 0 | 4,500 | 0 | 500 | 0 | 2,650 | 23 | 8,300 |
| C2 | docs/ai-pipeline.md | 37,737 | 11,500 | 1,000 | 10,000 | 650 | 1,100 | 0 | 12,500 | 300 | 23,000 |
| C2 | docs/scheduled-jobs.md | 19,528 | 7,500 | 1,000 | 3,300 | 300 | 2,000 | 0 | 6,500 | 0 | 12,500 |
| C2 | docs/reminders.md | 13,781 | 3,000 | 500 | 4,500 | 0 | 200 | 0 | 5,900 | 0 | 7,700 |
| C2 | docs/model-providers.md | 13,579 | 4,700 | 300 | 2,800 | 0 | 550 | 0 | 5,500 | 0 | 8,000 |
| C2 | docs/qa-suite.md | 5,730 | 100 | 400 | 60 | 0 | 0 | 0 | 4,300 | 700 | 100 |
| C3 | docs/ai-agents.md | 98,348 | 41,847 | 2,097 | 15,129 | 9,577 | 15,041 | 221 | 12,458 | 1,824 | 74,157 |
| C4 | docs/ai-ingest.md | 81,116 | 21,800 | 5,100 | 44,100 | 0 | 4,500 | 0 | 10,000 | 0 | 75,500 |
| C4 | docs/datasource.md | 20,951 | 7,400 | 600 | 1,800 | 0 | 2,800 | 0 | 7,800 | 0 | 12,600 |
| C4 | docs/data-mcp.md | 32,305 | 14,600 | 0 | 7,300 | 0 | 3,300 | 0 | 7,000 | 0 | 24,600 |
| C4 | docs/data-cli.md | 21,021 | 13,700 | 1,100 | 3,900 | 0 | 0 | 0 | 2,200 | 0 | 18,700 |
| C4 | docs/data-composio.md | 17,993 | 14,200 | 0 | 2,100 | 0 | 800 | 0 | 800 | 0 | 17,100 |
| C5 | docs/main-layout.md | 26,863 | 6,300 | 0 | 3,600 | 1,900 | 1,600 | 1,400 | 4,600 | 0 | 13,400 |
| C5 | docs/calendar-views.md | 55,661 | 20,500 | 1,800 | 6,500 | 1,500 | 2,600 | 1,300 | 8,000 | 200 | 32,900 |
| C5 | docs/inbox-tasks.md | 34,757 | 12,500 | 200 | 3,500 | 4,300 | 2,100 | 300 | 6,000 | 300 | 22,900 |
| C5 | docs/quick-add.md | 6,452 | 3,600（含 D2 1,300） | — | 500 | 550 | 300 | 0 | 1,400 | 0 | 4,900 |
| C5 | docs/search.md | 5,208 | 2,400（含 D2 600） | — | 600 | 900 | 60 | 0 | 1,300 | 0 | 3,900 |
| C6 | docs/settings.md | 24,678 | 9,100 | 1,700 | 3,250 | 3,300 | 1,300 | 350 | 5,200 | 150 | 18,650 |
| C6 | docs/shortcuts.md | 15,825 | 6,200 | 500 | 1,400 | 750 | 950 | 630 | 4,700 | 590 | 9,800 |
| C6 | docs/reports.md | 32,390 | 8,100 | 9,300 | 2,500 | 1,500 | 1,000 | 1,000 | 8,300 | 0 | 22,400 |
| C7 | docs/windows-widget.md | 19,451 | 9,250 | 0 | 1,250 | 60 | 250 | 550 | 7,300 | 0 | 9,750 |
| C7 | docs/sync-backup.md | 24,004 | 6,550 | 13,100 | 760 | 0 | 1,550 | 600 | 3,900 | 300 | 21,900 |
| C7 | docs/chat-comm.md | 25,385 | 8,450 | 8,600 | 200 | 200 | 3,300 | 350 | 7,400 | 1,400 | 20,750 |
| C8 | docs/tech-debt.md | 250,517 | — | — | 137,482 | 600 | 5,562 | ≈2,000 | 106,059（取舍 94K + 开放 12K） | — | 143,600 |
| C9 | docs/manual-tests.md | 97,836 | — | — | ≈17,000（已闭环章节） | — | — | 0 | ≈4,000（运维经验） | 80,836 | ≈17,000 |
| C9 | docs/qa-bug-checklist.md | 14,429 | 0 | — | 10,400 | (与 qa-suite 重复) | 0 | 0 | 4,000 | — | 10,400 |
| C9 | docs/improvement-backlog.md | 11,023 | — | — | (档案) | — | (与 PRODUCT 矛盾) | 0 | 少量 | 11,023 | 11,023 |
| C9 | docs/ai-optimization.md | 31,133 | — | — | (档案) | — | (行号全失效) | 0 | 2 条纪律 | 31,133 | 31,133 |
| C9 | docs/product-blueprint.md | 15,089 | — | — | (档案) | — | (打包命令矛盾) | 0 | 0 | 15,089 | 15,089 |
| C9 | docs/clara_prd_v2_0.md | 27,560 | — | — | (档案) | — | — | 0 | 0 | 27,560 | 27,560 |
| C9 | docs/提示词.md + 参考提示词.md | 26,668 | — | — | — | 26,668（逐字节相同） | — | 0 | 0 | 个人素材 | 26,668 |
| C9 | docs/测试提示词.md | 10,629 | — | — | — | — | 含「可清空 WebDAV」危险指令 | 0 | 0 | 0 | 10,629 |
| C9 | docs/场景用例.md | 4,285 | — | — | — | 已转写为用例 | — | 0 | 0 | 0 | 4,285 |
| C9 | docs/cpto-implementation.md | 3,331 | 0 | 0 | 0 | 0 | 0 | 0 | 3,331 | 0 | 0（漏出索引） |
| C10 | .scratch/**/*.md（45 文件） | 459,301 | — | — | 318,600 | — | — | — | 81,400（引用 46.4K + 进行中 35K） | — | 318,600（+27,400 迁移后） |
| C10 | .scratch 非 md（截图/一次性脚本/perf json，git 跟踪） | 4,840,000 | — | — | — | — | — | — | — | — | 建议处置（见 C10） |
| C10 | .claude/skills/verify-clara/SKILL.md + features/ | 57,810 | — | (D2：隔离/PID 清理已由 lib.mjs 强制) | ≈3,500 | 1,500 | — | 0 | 其余 | — | ≈3,500 |
| | **合计（md）** | **≈1,785,000** | | | | | | | | | **≈1,160,000（65%）** |

## 二、三类处置

### A. 可删的废话（D1/D2/D3/D4/D5，≈1.16MB）——本步直接执行

| 类 | 典型 | 代表证据 |
|---|---|---|
| D1 复述代码 ≈ 420KB | 目录树、像素值、字段清单、函数签名、组件名、代码块原文 | AGENTS.md L34–57 目录树（1.8KB）；DESIGN.md 76% 为 tokens.css 复述；ai-agents.md D1 41.8KB；GLOSSARY 7.4KB 为模块 README 内嵌 |
| D2 已有机器强制 ≈ 52KB | 三守卫/真值表/双 zip/epoch 守卫/口径钉死 | sync-backup.md 13.1KB（test_guard_a/b/c、test_merge_*）；reports.md 9.3KB（test_stats 46 例）；chat-comm.md 8.6KB |
| D3 历史叙事 ≈ 620KB | 「2026-xx-xx 增/改/修」「审查修复」「票 15/批 2」「已落地」、用例计数流水 | tech-debt.md 137KB（55%）；ai-ingest.md §七–§九 27.7KB；ai-agents.md §四 60/80/100 分档 5.5KB；AGENTS.md「当前状态总览」4.7KB |
| D4 重复/模板 ≈ 60KB | 与他文重复；外部技能包模板 | `提示词.md` ≡ `参考提示词.md`（md5 相同）；docs/agents/ 四文件 2.4KB 模板（Wayfinding 整节本仓库 0 使用）；AGENTS 索引 ≡ docs/README.md；qa-bug-checklist §三/§六 ≡ qa-suite |
| D5 过时/矛盾 ≈ 70KB（含于上） | 见下「会直接误导智能体的矛盾」 | |

**会直接误导智能体的 D5（必须优先处理，证据见各组文件）：**
1. docs/development.md：写 onefile → `src-tauri/bin/`、`externalBin`——实际 `--onedir` → `src-tauri/resources/backend/`、`bundle.resources`（build_backend.py:329/390–406，tauri.conf.json:72–73）。这是 AI 读到的**唯一**打包流程说明。
2. docs/chat-comm.md 飞书章节：整段描述已被替换的 lark_oapi SDK 机制（`ws_client.loop` hack、`CreateMessageRequestBuilder`）；且 L152/156「凭据明文、原样回显」与自身 §八安全注记及 `test_channel_list_omits_secrets` 相反。
3. docs/ai-agents.md §2.2/§2.3 主图与节点表：仍为 2026-10-20 前的 `intensity_tagger/schedule_planner/task_coach` 单图；代码已是 `confirm_shortcut` 首跳 + 八意图 + 双子图。
4. docs/backend-core.md：「阶段一 / models.py 两表 / ai_coach 占位 501 / agents 四文件占位」——现为 26 表、18 路由、12 文件。
5. 滚动条「5px」：AGENTS.md、calendar-views、inbox-tasks、search 均写 5px；CSS 实测 21 处 **4px**（`--scrollbar-thumb`，非 scrim 加深）。
6. docs/shortcuts.md：「15 个动作」、表格缺 `open-search`——lib.rs:232–249 为 16 项。
7. docs/tech-debt.md：L404「vitest 不引入」（现有 97 例）；L362「快照含 API key 明文」（test_config_backup.py:39 已锁零凭据）；L417「prep/hardtask 无独立开关」（models.py:264–265 有）；同文件内「过载熔断闸 / lark loop hack / router 不注入历史 / QA 不接溯源」等已被后文推翻但旧条目未标废弃。
8. 测试计数漂移：AGENTS「1888」、qa-suite「~1817」、qa-bug-checklist「1798 RC8」、backend-core「86」——实测 `pytest --collect-only` 2027。
9. docs/manual-tests.md 4 处仍写「删库重启 seed 重灌」，违反 2026-11-15 零灌入拍板（backend/main.py:69–71）。
10. docs/测试提示词.md 含「可清空 WebDAV」指令——对真实云端有破坏风险。
11. docs/reminders.md 同段内 TOAST 常量 15000/450（实为 12000/220）、「推迟 15 分」（实为 10/60）并存。
12. docs/model-providers.md L8「API Key GET 原样回显」与自身末段「只返回 api_key_set」矛盾。
13. main-layout.md「十菜单」——SettingsDialog.tsx 实为 11 项；calendar-views.md 4 处自相矛盾（+N 药丸、CalendarSync、议程翻页、ALLDAY_ROW_H）。
14. PRODUCT.md「v1.1.0」（tauri.conf 1.3.0）、「docs/screenshots/ 为空目录」（目录不存在）。

### B. 应转为硬约束（H）——已实现 11 项（本步），其余列为后续建议

| # | 原文字规则（出处） | 硬约束（已落地并验证「真实违规会失败」） |
|---|---|---|
| H1 | routers 只做编解码、禁返回 ORM、业务下沉 services（AGENTS L28–29） | `backend/tests/test_architecture_boundaries.py::test_routers_are_thin_http_shells`（AST：禁 db.commit/add/…/execute/query、禁 sqlalchemy 查询构造；`return <变量>` 须 `response_model`）。现状违规 `routers/sync.py:92 db.commit()` 已下沉为 `sync_config.record_connection_test` |
| H2 | agents 节点经 services 读数据、禁 import router（AGENTS L30） | `::test_agents_read_data_via_services_only`——**现状 4 文件 17 处违规**（arbiter/graph/reflection/profiler），以 `AGENTS_QUERY_DEBT` 棘轮只减不增 |
| H3 | 不用 SQLModel；用 SSE 不用 WebSocket（AGENTS L24/L32） | `::test_no_sqlmodel_and_no_websocket`（禁 sqlmodel 导入/依赖、禁 `@*.websocket` 路由；`websockets` 是钉钉/企微 SDK 合法依赖不禁） |
| H4 | service 不知 HTTP（backend-core） | 同上测试扩：`services/`、`agents/` 禁 `fastapi` 导入（现状零违规） |
| H5 | SQLite 落用户数据目录（AGENTS L31） | `::test_sqlite_lives_in_user_data_dir_when_packaged`（frozen → `%APPDATA%\clara`；`CLARA_DATA_DIR` 优先） |
| H6 | Rust 宿主不读写 SQLite（AGENTS L18） | `::test_rust_host_never_touches_sqlite`（Cargo.toml/Cargo.lock 禁 rusqlite/sqlx/diesel/sea-orm） |
| H7 | 单实例插件必须第一个注册（AGENTS L110） | `::test_single_instance_plugin_registered_first`（lib.rs 首个 `.plugin(`） |
| H8 | tauri crate 与 npm api 同 major.minor（AGENTS L110） | `::test_tauri_crate_matches_npm_api_minor`（Cargo.toml ↔ package-lock） |
| H9 | 严禁排除 tokenizers/rich、仅 `--optimize=1`（AGENTS L103–108） | `::test_build_script_trim_guards`（解析 `_EXTRA_EXCLUDES` 与 args） |
| H10 | 自起 uvicorn 的脚本必传 `CLARA_DATA_DIR`（AGENTS L100） | `::test_scripts_starting_backend_isolate_data_dir`（扫描 scripts/**.mjs） |
| H11 | Enter/Esc 处理器 IME 守卫、合成事件须经 nativeEvent（AGENTS L99、main-layout L12、DESIGN、PRODUCT） | ESLint 规则 `clara/ime-composing-guard`（`eslint-rules/`，已挂 `eslint.config.js`；按钮激活模式自动豁免）；自检 `eslint-rules/ime-composing-guard.test.ts` 6 例 |
| H12 | 可滚动容器配 4px 细滚动条 + Firefox 兜底；backdrop-filter 禁挂面（main-layout L7–8） | `scripts/audit/css-conventions.test.ts`（含合成违规自检）。现状违规 `.widget-project-menu` 已补滚动条规则 |
| H13 | Rust/TS 快捷键表同集合同默认键位（shortcuts.md） | `scripts/audit/shortcut-parity.test.ts`（lib.rs ↔ shortcuts.ts，16 项） |
| — | vitest 97 例无 npm 脚本、不在验证门 | `package.json` 新增 `"test": "vitest run"`；AGENTS 验证清单补入 |

**后续建议（本步未转、文字暂留为 K）**：页面级 130s 端点 ↔ `call_llm(retry=False)` 映射测试（tech-debt O1 未闭环正因无护栏）；采集提示词必含注入防护句与 `<<<DATA` 定界；`reset_source_health` 四通道挂点完整性；MCP 池路径回落一次性桥接；健康度五维权重常量冻结；`:focus-visible` 运行时探针（Playwright：焦点元素 computed outline 不得为 UA 默认 `auto`）；`qa-suite` 六红线 → conftest autouse（dependency_overrides 快照、get_data_dir 隔离）；memo 面板 props 引用稳定（待 React Compiler lint）；测试硬编码未来日期到期扫描；triage-labels 增 `done` 终态（票据状态与实现脱节的根因）。

### C. 必须保留为文字（K，≈ 480KB → 压缩后估计 ≈ 250KB）——进入消融评估的「存疑长篇」

| 类别 | 代表 | 理由 |
|---|---|---|
| 架构判断与设计理由 | 「让 UI 归 UI」IPC 开销；SSE 单向流理由；不用向量库/记忆框架（用户底线）；只合并不覆盖的同步语义 | 从代码推不出「为什么」 |
| 运维/排障坑 | conda PATH POSIX 形式；CLARA_DATA_DIR 事故链；WebDAV 兼容坑；Windows 树杀与 .cmd 解析；`.ics` 写盘 `newline=""`；IME 合成事件 `isComposing` 恒 undefined（已转规则，理由保留一句） | 失败模式不可从代码推出 |
| 策略/安全守卫 | 禁主动 build；禁擅自 push；零灌入测试数据（用户拍板）；「定稿后除明确要求外不再改动样式」；提示词注入防护；密钥只写 | 人的决策，不可机械判定 |
| 产品取舍理由（tech-debt R1–R35） | 2026-11-01「维持不做 20 条 / 解禁 7 项」；意志优先（明示钟点不自动挪期）；同步≠排期；用户拍板回撤清单 | 防止重复提案已否决方案 |
| 开放债清单（tech-debt O1–O42） | retry=False 未套三入口；ui-convergence 后续 7 项；真实层复跑；DW-5 | 排期新工作前须知道 |
| 契约单源 | `call_llm` 签名语义、`draft_plan` schema、SSE 协议、pending 生命周期 | 代码里分散、文字是唯一汇总（D1 但保留） |
| 参考/档案（R） | manual-tests 真机用例 80KB；ADR；RELEASE_ACCEPTANCE 放行条件 3KB | 无自动化替代 |

### D. 档案处置建议（需用户确认——涉及 git 跟踪文件/整文件移动）

| 对象 | 建议 |
|---|---|
| docs/提示词.md + 参考提示词.md（26.7KB，相同） | 移出 docs/（个人素材，非项目规则；零引用） |
| docs/测试提示词.md（10.6KB） | 删除或归档（含危险指令；已被 test_qa_d1–d10 / RELEASE_ACCEPTANCE / qa-suite 覆盖） |
| docs/场景用例.md、clara_prd_v2_0.md、product-blueprint.md、ai-optimization.md、improvement-backlog.md（89KB） | 归档到 docs/archive/；先抢救 ai-optimization §九 2 条纪律、backlog「不做」裁定 |
| docs/qa-bug-checklist.md | §四对账 + §七手工项（4KB）并入 qa-suite.md，余归档 |
| docs/README.md | 与 AGENTS 索引二选一（建议保留 git 跟踪的 AGENTS 版） |
| docs/agents/*.md | 压成本仓库实际约定 3 行进 AGENTS.md；余为外部技能包模板 |
| docs/tech-debt.md | 重构为「开放债 + 不可推出取舍」≤ 15KB；按日期批次归档 |
| .scratch/ui-convergence（含 4.25MB PNG、254KB 一次性 mjs）、long-task-split、draft-edit-alignment、estimate-hint-chip、stats-review-inplace | 功能已闭环 → 归档；**先迁移** summary-report §4.3 的 7 条后续项与 verify-bugs 观察项到 tech-debt |
| 仓库根 search.md / views.md | Playwright ARIA 快照误入库（提交 3460221），非文档，建议 git rm |
