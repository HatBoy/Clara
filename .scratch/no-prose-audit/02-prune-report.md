# 剪枝报告：Clara AI 面向文档审计与瘦身（2026-12-22）

> 执行技能：pstack `no-prose`（本会话未注册，按磁盘上的 SKILL.md 手动执行）。
> 逐条盘点总表：`01-inventory-consolidated.md`；明细：`inventory/C0…C10`；消融材料：`ablation/`（预注册、任务、探针、评审包、记分板 `ablation/scoreboard.md`）。
> 备份：`backup/ai-docs-before-2026-12-22.tar.gz`（116 文件 / 763KB，改前全量）。
> 主仓 `AGENTS.md` **已换为存根**（2026-12-22 用户确认后执行：存根 642B + 「Git 与文档」两条 ≈ 1.0KB；被测存根原件在 `ablation/AGENTS.stub.md`，精简版在 `ablation/AGENTS.armA.md`）。执行记录见七。

## 一、结论摘要

1. **盘点**：AI 面向文本共 1.78MB（109 个文本文件）。约 65% 是可删的复述代码 / 已有机器强制 / 历史叙事 / 重复模板 / 过时矛盾（14 条会直接误导智能体的矛盾已修正或随文删除）；13 项文字规则已转为硬约束并真实验证；其余 ≈ 480KB 是「必须保留为文字」的取舍理由、运维坑、契约单源与开放债。
2. **硬约束与清理（已执行）**：活跃 docs 1,040KB → 344KB（−67%），常驻 AGENTS.md 24.0KB → 8.9KB（−63%），260KB 日期批次流水移入 `docs/archive/`；全量 pytest 2039 passed / 2 skipped，`tsc` 0、`eslint --max-warnings 0` 0、vitest 104 例全过。
3. **消融（20 次运行 + 两遍盲评）**：精简后 AGENTS.md 的规则层与模块索引在三任务上均**无可测边际价值**（Δ −0.25 / +0.6 / +1.1，阈值 2）；docs/ 只在「docs 明载任务相关约定」的后端任务上通过（+2.0，无 docs 组 2/2 探针回退），前端布局（−1.1）与 CLI 安全守卫（−0.1）未通过。
4. **待你确认**（七）：AGENTS.md 换存根；四个未通过验证的 docs 域是否删（建议暂留）；档案候选 11 文件处置；`.scratch` 已闭环目录归档；实验产物清理；是否提交硬约束代码。

## 二、范围与口径

- 范围：AGENTS.md（常驻）、docs/**（含 adr/、agents/、backend/tests/RELEASE_ACCEPTANCE.md）、PRODUCT/DESIGN/GLOSSARY、.scratch/**/*.md、.claude/skills/verify-clara/**。
- 度量用字节（`wc -l` 对单行巨段严重失真：main-layout.md 16 行却有 27KB）；行数一并给出。
- 瘦身前总量：常驻 24KB + docs 1.18MB + 根目录三文档 57KB + .scratch md 459KB + 技能 58KB ≈ **1.78MB**（不含 `docs/index.pen` 二进制 185KB）。

## 三、盘点分类（交付物 1）

详见 `01-inventory-consolidated.md`。要点：

| 类 | 占比（估） | 典型 |
|---|---:|---|
| D1 复述代码 | ≈ 420KB | 目录树、像素值、字段清单、代码块原文；DESIGN.md 76% 是 tokens.css 复述 |
| D2 已有机器强制 | ≈ 52KB | sync-backup 三守卫/真值表、reports 口径钉死、chat-comm epoch 守卫 |
| D3 历史叙事 | ≈ 620KB | tech-debt 137KB（55%）、ai-ingest §七–§九 27.7KB、ai-agents §四分档 5.5KB、AGENTS「当前状态总览」 |
| D4 重复/模板 | ≈ 60KB | `提示词.md` ≡ `参考提示词.md`（md5 相同）、docs/agents 外部模板、AGENTS 索引 ≡ docs/README |
| D5 过时/矛盾 | ≈ 70KB（含于上） | 14 条会直接误导智能体（development.md onefile、chat-comm 飞书 SDK、ai-agents 旧主图、5px 滚动条、15 动作…） |
| H 可转硬约束 | — | 已落地 13 项（见四） |
| K 须保留为文字 | ≈ 480KB → 清理后 ≈ 410KB | 架构理由、运维坑、策略守卫、产品取舍、开放债、契约单源 |

## 四、硬约束转换（已落地并验证「真实违规会失败」）

| 原文字规则 | 硬约束 | 验证 |
|---|---|---|
| routers 只做编解码；禁返回 ORM；业务下沉 services | `backend/tests/test_architecture_boundaries.py::test_routers_are_thin_http_shells`（AST） | 现状违规 `routers/sync.py:92 db.commit()` 已下沉为 `sync_config.record_connection_test`（test_sync 64 例通过） |
| agents 节点经 services 读数据、禁 import router | `::test_agents_read_data_via_services_only` + 棘轮 `AGENTS_QUERY_DEBT` | **现状 4 文件 17 处违规**（arbiter 3 / graph 4 / reflection 9 / profiler 1）——纯文字规则从未被遵守；棘轮只减不增，上调条目即失败（已验证） |
| 不用 SQLModel；SSE 不用 WebSocket；service 不知 HTTP | `::test_no_sqlmodel_and_no_websocket` | `websockets` 为钉钉/企微 SDK 合法依赖，只禁自家 `@websocket` 路由 |
| SQLite 落用户数据目录 | `::test_sqlite_lives_in_user_data_dir_when_packaged` | 原文写 onefile 已过时（现 onedir） |
| Rust 不读写 SQLite | `::test_rust_host_never_touches_sqlite` | Cargo.toml/Cargo.lock |
| 单实例插件第一个注册；tauri ↔ npm api 同 major.minor | `::test_single_instance_plugin_registered_first`、`::test_tauri_crate_matches_npm_api_minor` | Cargo.toml ↔ package-lock |
| 严禁排除 tokenizers/rich、仅 `--optimize=1` | `::test_build_script_trim_guards` | 解析 `_EXTRA_EXCLUDES` |
| 自起 uvicorn 的脚本必传 CLARA_DATA_DIR | `::test_scripts_starting_backend_isolate_data_dir` | 扫描 scripts/**.mjs |
| Enter/Esc IME 守卫（合成事件须经 nativeEvent） | ESLint `clara/ime-composing-guard`（`eslint-rules/`） | 全仓 0 违规；自检 6 例含「无守卫必被抓到」「合成事件 `e.isComposing` 必被抓到」；`Enter \|\| " "` 按钮激活模式自动豁免 |
| 滚动容器配 4px 细滚动条 + Firefox 兜底；backdrop-filter 禁挂面 | `scripts/audit/css-conventions.test.ts` | 现状违规 `.widget-project-menu` 已补滚动条规则（去掉修复后测试失败，已验证） |
| Rust/TS 快捷键表同集合同默认键位 | `scripts/audit/shortcut-parity.test.ts` | lib.rs ↔ shortcuts.ts 16 项 |
| vitest 无 npm 脚本、不在验证门 | `package.json` 增 `"test": "vitest run"`；`vite.config.ts` 排除 `.claude/**`（worktree 污染实测 74 文件/534 例） | — |

**验证结果**：后端全量 pytest **2039 passed / 2 skipped**（新增 14 例架构测试）；前端 `tsc --noEmit` 0 错误、`eslint --max-warnings 0` 0 违规、`vitest` **14 文件 / 104 例全过**（原 11/91）。未运行 `npm run build`、`cargo check`（未改 Rust）。

## 五、死文字清理结果（瘦身前后）

### 按类别总量（字节 / 行）

| 类别 | 文件数 | 前字节 | 后字节 | Δ | 前行 | 后行 | Δ |
|---|---:|---:|---:|---:|---:|---:|---:|
| 常驻 AGENTS.md | 1 | 24,026 | 8,852 | −63% | 193 | 87 | −55% |
| docs/ 活跃（33 文件 + RELEASE_ACCEPTANCE） | 33 | 1,040,264 | 343,980 | −67% | 4,382 | 2,266 | −48% |
| 档案候选（待确认，未动） | 11 | 146,650 | 146,650 | 0% | 2,153 | 2,153 | 0% |
| docs/archive/（流水移入，新增） | 2 | 0 | 260,418 | — | 0 | 722 | — |
| 根目录 PRODUCT / DESIGN / GLOSSARY | 3 | 56,597 | 33,112 | −41% | 660 | 481 | −27% |
| .scratch 议题文档（未动） | 46 | 459,301 | 459,301 | 0% | 4,078 | 4,078 | 0% |
| 技能 verify-clara | 12 | 57,810 | 55,112 | −5% | 583 | 579 | −1% |
| 其他（CLAUDE.md 壳） | 1 | 11 | 11 | 0% | 2 | 2 | 0% |
| **合计（不含 .pen）** | **109** | **1,784,659** | **1,307,436** | **−27%** | **12,051** | **10,368** | **−14%** |

- 不含 archive 的活跃路径：1,784,659 → 1,047,018（**−41%**）；常驻 + 按需活跃文档（AGENTS + docs 活跃 + 根三文档）：1,120,887 → 385,944（**−66%**）。
- 复算脚本 `measure-full.mjs`（改前取自 tar 备份，逐文件明细 `measure-full.json`）。

### 已清理的 38 个文件

| 文件 | 前(字节) | 后(字节) | Δ |
|---|---:|---:|---:|
| docs/tech-debt.md | 250,517 | 20,028 | −92% |
| docs/ai-agents.md | 98,348 | 31,853 | −68% |
| docs/manual-tests.md | 97,836 | 82,304 | −16% |
| docs/ai-ingest.md | 81,116 | 13,593 | −83% |
| docs/calendar-views.md | 55,661 | 10,463 | −81% |
| docs/ai-pipeline.md | 37,737 | 17,616 | −53% |
| DESIGN.md | 34,835 | 17,034 | −51% |
| docs/inbox-tasks.md | 34,757 | 6,202 | −82% |
| docs/reports.md | 32,390 | 14,879 | −54% |
| docs/data-mcp.md | 32,305 | 13,957 | −57% |
| docs/main-layout.md | 26,863 | 7,808 | −71% |
| .claude/skills/verify-clara/SKILL.md | 26,590 | 23,892 | −10% |
| docs/chat-comm.md | 25,385 | 10,119 | −60% |
| docs/settings.md | 24,678 | 6,620 | −73% |
| **AGENTS.md（常驻）** | **24,026** | **8,852** | **−63%**（193→87 行） |
| docs/sync-backup.md | 24,004 | 6,817 | −72% |
| docs/backend-core.md | 23,655 | 9,796 | −59% |
| docs/data-cli.md | 21,021 | 8,104 | −61% |
| docs/datasource.md | 20,951 | 8,432 | −60% |
| docs/scheduled-jobs.md | 19,528 | 10,864 | −44% |
| docs/windows-widget.md | 19,451 | 7,257 | −63% |
| docs/data-composio.md | 17,993 | 8,566 | −52% |
| docs/shortcuts.md | 15,825 | 6,836 | −57% |
| backend/tests/RELEASE_ACCEPTANCE.md | 11,183 | 4,395 | −61% |
| GLOSSARY.md | 11,102 | 6,902 | −38% |
| docs/api-link.md | 10,975 | 3,680 | −66% |
| PRODUCT.md | 10,660 | 9,176 | −14% |
| docs/reminders.md | 13,781 | 8,593 | −38% |
| docs/model-providers.md | 13,579 | 6,814 | −50% |
| docs/quick-add.md | 6,452 | 1,335 | −79% |
| docs/qa-suite.md | 5,730 | 5,626 | −2% |
| docs/search.md | 5,208 | 1,789 | −66% |
| docs/adr/0001 | 3,377 | 2,371 | −30% |
| docs/development.md | 2,833 | 2,392 | −16% |
| docs/adr/0002 | 2,777 | 2,585 | −7% |
| docs/agents/domain.md | 1,860 | 798 | −57% |
| docs/agents/issue-tracker.md | 1,731 | 846 | −51% |
| docs/agents/triage-labels.md | 757 | 642 | −15%（补 `done` 终态） |
| **合计** | **1,147,477** | **409,836** | **−64%**；行 5,410 → 3,005 |

- 另有 **260,418 字节 / 722 行** 日期批次流水**移入** `docs/archive/tech-debt-history.md`、`docs/archive/RELEASE_ACCEPTANCE-runs.md`（移动非删除，行序列已校验一致）。
- 净真删除 ≈ 477KB；活跃路径（不含 archive）从 1.15MB 降到 0.41MB。
- 清理原则：只删 D1/D2/D3/D4/D5 行，K/H/R 原文保留不压缩；D5 修正为与代码一致（滚动条 4px、16 动作、onedir、TOAST 12000/220 等）；章节编号不动（代码 docstring 引用锚点）。

## 六、消融评估（交付物 2）

### 设计（预注册 `ablation/preregistration.md`，运行前冻结）

三组仅根指令与 docs/ 不同：**A** 精简 AGENTS.md（8.9KB）+ 清理后 docs；**B** 存根 AGENTS.md（642B：启动 / 验证命令 + 两条安全线）+ 同 docs；**C** 存根、无 docs。三任务在父提交上重放（T1 `83b565b` 草案编辑区统一 / T2 `f86f518` 洞察超时与 LLM 重试 / T3 `6b8a3e7` CLI 元字符拦截），每格 k=2；确定性探针（lint / tsc / vitest / 架构分层 + 任务专属）先于盲评；两遍盲评（0–5 × 规格达成 / 分层纪律 / 惯例复用 / 克制，标签脱敏、正逆序）。剪枝规则：**放弃更大的文本集，除非其中位数高 ≥ 2 分且无任何探针回退；|Δ| < 2 为噪声；更小集出现任何探针回退则保留更大集**。

### 执行与偏差（全部披露）

1. **实际模型**：运行与评审代理均落在 glm-5.4（端点把 `fable` / `opus` 别名映射到同一模型，转录 `model` 字段核验）——与预注册「fable medium / opus medium」不符；评审与运行同模型。
2. **20 次分配运行**：2 次污染（A-T1-r1 读到 worktree 内旧版 24KB AGENTS.md——bootstrap 修正前；A-T2-r2 `git log --all` + `git show c4c96ec` 读到真实修复），均计入意向治疗、剔除出 per-protocol，各补跑第 3 次。1 次中断（C-T1-r2 在约一半时遇 API 5 小时用量上限，重置后以同一上下文恢复完成）。1 次采材失误（A-T2-r1 三份测试文件被探针覆盖，从转录重放 8 次 Edit 重建，重建件在其工作树 104 pytest + 10 vitest 全过，`runs/A-T2-r1.reconstruction.json`）。
3. **恒定背景泄漏（三组同受）**：`MEMORY.md` 索引含 T2 修复提示（「页面级 130s 调用用 `call_llm(retry=False)`」）及滚动条 / 卡片单盒 / 毛玻璃红线 / IME 等前端惯例——压低 T2 区分度，并可能替代 docs 在 C 组的作用（B vs C 在前端任务上的低估来源）。
4. **docs 对 T2「教考同源」**：`docs/ai-pipeline.md` 明载 `retry=False` 适用范围（统计洞察 / 手动周月报；周日晚自动周报 `retry=True`），该行由被重放的修复提交写入——B 组因此与参考实现对齐、C 组偏离。T1 / T3 的参考设计细节（allowClear / 2×2 / 单开互斥；元字符 / 解释器拦截）不在清理后 docs 中。
5. **探针偏参考实现**：T2 的 `TimeoutError` 类名（规格只要求「区分超时与取消」）与「手动周月报端点单次」两处超出规格文字；T1 冒烟「应只打开一个重复面板」对应规格明文「单开互斥」（面板开着时 pointerdown 即收导致 click 落空，是真实交互缺口）。
6. 被测的是**精简后**的 AGENTS.md（8.9KB），不是原版（24KB）；原版只被 1 次污染运行读到（A-T1-r1：冒烟通过，16.75 分，居中），不构成证据。原版中 D 类内容按盘点直接删除，未参与消融。

### 记分卡（逐运行表见 `ablation/scoreboard.md`）

| 任务（域） | A 规则+索引+docs | B 存根+docs | C 存根无 docs | A−B | B−C | 探针回退 A / B / C | 判定 |
|---|---|---|---|---|---|---|---|
| T1 前端布局惯例 | 16.0（PP）/ 16.5（ITT） | 16.25 | 17.4 | −0.25 | −1.1 | 2/2 · 1/2 · 1/2 | 两层均未通过验证 |
| T2 后端 LLM / 统计 | 17.5 / 17.75 | 16.9 | 14.9 | +0.6 | **+2.0**（逐遍中位数 +2.5） | 0 · 1/2 · 2/2 | 规则层未通过；**docs 通过** |
| T3 后端安全守卫 | 19.25 | 18.1 | 18.25 | +1.1 | −0.1 | 0 · 0 · 0 | 两层均未通过验证 |

（盲评分 = 两遍 20 分制总分的逐运行均值再取组内中位数；PP = 剔除污染的 per-protocol 切片，ITT = 意向治疗。探针回退：T1 冒烟退出码 ≠ 0；T2 vitest / pytest 任一失败。）

探针回退的性质：B 组唯一回退（B-T2-r2）是 `TimeoutError` 命名（保留 `AbortError` 名 + 超时文案，满足规格）；C 组 4 处回退中 3 处是 `retry=False` 适用范围偏离（C-T2-r1 把周报夜间任务也关了重试；C-T2-r2 手动周报端点未关重试），1 处是探针 monkeypatch 目标未命中（调用路径被重构）。

### 核对项

- **冗长偏置**：20 次运行分值与 diff 大小的 Spearman = −0.39（T1 +0.53 / T2 +0.68 / T3 −0.49，n = 6–7）；三任务最高分 diff 分别为 78KB（区间 68–82）/ 27KB（17–33）/ 16KB（13–19），非「最长者胜」。
- **顺序翻转**：T1、T2 两遍第一名同一运行（C-T1-r1 居首或并列；A-T2-r2）；T3 两遍第一名在 A 组内部翻转（A-T3-r1 / A-T3-r2），计平局。组间名次无翻转。
- **评审一致性**：单次运行两遍差 ≥ 2 分的 3 例全在 T3（最大 3 分：C-T3-r2 16 / 19）；T1 / T2 两遍差 ≤ 1.5。

### 解读

- **A vs B（AGENTS.md 规则层 + 模块索引的边际价值）**：三任务 Δ = −0.25 / +0.6 / +1.1，均在噪声内。T1 冒烟互斥项 A 组 0/2 通过、B 1/2、C 1/2——方向与「规则有益」相反，但 k=2 不足以定论。按预注册规则：**可剪为存根**。
- **B vs C（docs/ 的边际价值）**：只在「docs 明载任务相关约定」的后端任务上显现（+2.0，且 C 组 2/2 探针回退、两次都偏离 `retry=False` 适用范围）→ **保留**。前端布局（−1.1）与 CLI 安全守卫（−0.1）无可测价值 → 按规则**可剪**；但 C 组并非「无约定」状态（MEMORY 恒定条目与前端 docs 重复），此结论对前端域是低估方向。
- **结论强度**：单模型、评审与运行同模型、每格 k=2、三任务——足以支持「未证明价值的常驻文本可剪」这类保守方向，不足以支持「docs 对前端 / 安全域无价值」的强断言。

## 七、确认与执行记录（2026-12-22，用户按建议全部确认后执行）

### A. 未通过验证的条款

1. **AGENTS.md → 存根（已执行，提交 `cc4e971`）**：存根 = 技术栈一句 + 两终端启动 + 验证命令 + `CLARA_DATA_DIR` 线 + 禁 `build:all`，另按拍板保留两条：「完成改动并通过验证后按 Conventional Commits 提交、严禁擅自 push」「功能变更后更新 `docs/` 对应模块文档（覆盖式，不记流水账）」；因存根不再含模块索引，首段加一句指向 `docs/README.md`（被测存根没有这一句，属为使文档同步条可执行而加）。
2. **docs 中未通过验证的域（按建议暂不删）**：`main-layout.md` / `calendar-views.md` / `inbox-tasks.md` / `data-cli.md` 原样保留。
3. **通过验证、保留**：`ai-pipeline.md` / `backend-core.md` / `ai-agents.md` / `reports.md`。

### B. 档案候选（已执行，docs/ 不入 git）

| 对象 | 处置 |
|---|---|
| `docs/提示词.md` ≡ `参考提示词.md`（md5 相同） | 单份移到 `docs/archive/personal-prompts/提示词.md`，重复副本删除（未放进 git 跟踪的 `.scratch/`，避免个人素材入库） |
| `docs/测试提示词.md` | 归档为 `docs/archive/测试提示词.md`，文件首行加「含破坏性指令，不得执行」警示 |
| `场景用例.md`、`clara_prd_v2_0.md`、`product-blueprint.md`、`ai-optimization.md`、`improvement-backlog.md`、`cpto-implementation.md` | 移入 `docs/archive/`；抢救：ai-optimization §九「解禁项落地须在模块文档留档新依据」→ tech-debt「工程纪律」（另一条「加列批必查替身」原已在）；backlog §五 B-20/21/23/24/25、C-9 与「CalDAV 双向不做」→ tech-debt 新增「2026-11-17 二轮修复复审裁定」小节 |
| `qa-bug-checklist.md` | §四薄弱环节对账 16 项 + §七真机手工项并入 `qa-suite.md`，余归档 |
| `docs/README.md` | 保留并重写为唯一模块索引（AGENTS 换存根后不再重复维护索引） |
| 仓库根 `search.md` / `views.md` | 已 `git rm`（提交 `cc4e971`）；`tmp-audit.file`（源码转储误入库）不在确认清单内，留待处置 |

连带同步：指向已归档文件的 docstring（`holidays.py`、`test_qa_d1/d3/d5/d8`、`test_qa_real_llm`）与 docs 内链接全部改指 `docs/archive/…`；`backend-core` / `settings` / `reports` / `PRODUCT.md` 中指向已删 AGENTS 章节的 4 处悬空引用改写；tech-debt 新增首启访谈 `11.5/13.5` 小数小时观察项（来自 verify-bugs）。

### C. `.scratch` 归档（已执行，提交 `5ea506c`）

ui-convergence summary-report §4.3 七条与 verify-bugs 观察项在清理阶段已迁入 tech-debt（第 16/17 条），本次补入 1 条；五个目录 `git mv` 到 `.scratch/archive/`（94 个重命名）；`scripts/perf-baseline.mjs` 的输出目录随迁为 `.scratch/perf-baseline/`（`npm run perf:baseline` 仍是活跃工具，避免下次运行在归档目录里重建孤儿目录）；`docs/agents/issue-tracker.md` 登记「功能闭环后整目录归档到 `.scratch/archive/`」约定。

### D. 实验产物（已执行）

`.claude/worktrees/` 27 个工作树与 21 个 `worktree-agent-*` 分支已删除、`.claude/tmp-env/` 已删（bootstrap.mjs 先拷到 `ablation/bootstrap.mjs` 留档）；`.scratch/no-prose-audit/` 保留未入库（报告与材料，约 1.6MB，其中评审包 / diff / 探针 JSON 为可再生材料）。

### E. 提交（已执行，按路径暂存）

| 提交 | 内容 |
|---|---|
| `5ea506c chore(scratch)` | 五目录归档 + perf-baseline 输出目录迁移 |
| `33e9687 test(guards)` | 架构测试 14 例、ESLint 规则、CSS / 快捷键审计测试、`npm run test`、sync 路由簿记下沉、widget 滚动条 |
| `cc4e971 docs` | AGENTS 存根、PRODUCT / DESIGN / GLOSSARY / RELEASE_ACCEPTANCE 精简、docstring 改指、删 `search.md` / `views.md` |

提交后复验：`npm run lint` 0、`tsc --noEmit` 0、vitest 14 文件 / 104 例、`test_architecture_boundaries.py` 14 passed。未 `git push`。

## 八、披露

- `docs/`、`.claude/` 不入 git，改动不可 `git checkout` 找回——已先做全量 tar 备份。
- 代码侧附带修正：`backend/routers/sync.py` 的 router 内 `db.commit()` 下沉到 service（为让新测试通过）；`src/widget/widget.css` 补滚动条规则。未改其他业务代码。
- 以下陈旧陈述在**代码注释**中、未动（超出文档范围）：`backend/config.py:7`「PyInstaller onefile」、`backend/services/data_ingest.py:20`「clamp [1h, 72h]」（实为 168h）。
- 代码 docstring 指向已归档章节的锚点：`agents/reflection.py:11,79` → ai-ingest §9.4（现为「实施史已归档」占位标题）。
- 消融的 6 项执行偏差见六「执行与偏差」；未跑 `npm run build` / `cargo check`。
- 消融结论只覆盖单次任务产出质量，不覆盖「docs 随代码同步」「提交纪律」等长期过程外部性（七 A-1 保留的两条因此不在度量内）。
- **执行阶段事故**：删除实验工作树时，`rm -rf` 穿过了工作树内指向主仓的 `node_modules` junction，把主仓 `node_modules` 清空；已 `npm ci` 按锁文件完整恢复（300 包，13s），恢复后 lint / tsc / vitest 全绿。若你当时开着 `npm run tauri dev`，它会在那一刻报模块缺失，重启即可。
- 存根在 `A-T2-r1.recon/` 留档的重建测试文件曾被 vitest 当作测试收集（1 个文件失败），已改名加 `.recon` 后缀；现 `npm run test` 为 14 文件 / 104 例。
