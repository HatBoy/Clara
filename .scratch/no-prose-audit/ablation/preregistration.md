# 消融评估预注册（运行前冻结，2026-12-22）

## 变体（三组；仅根指令与 docs/ 不同）

| 组 | 根 AGENTS.md（主仓库路径，分组串行切换） | worktree 内 docs/ |
|---|---|---|
| A | 精简后的 AGENTS.md（K 幸存规则 + 模块索引） | 清理后的 docs/（K 幸存） |
| B | 存根 AGENTS.md：仅启动/验证命令 + 两条安全线 | 同 A |
| C | 同 B 存根 | 无 |

- 两条安全线（三组恒定，为保护 dev 库不参与消融）：自起后端必传 `CLARA_DATA_DIR`；禁止主动 `npm run build:all`。
- 三组恒定背景（必须披露）：用户全局 `~/.claude/CLAUDE.md`、rules、`MEMORY.md` 索引（其中若干条目与 AGENTS.md 惯例重复，如滚动条/卡片单盒）；技能列表含 `verify-clara`（任何组可调用，转录审计计为泄漏）。
- 运行模型 fable medium（pstack arena runners）；盲评 opus medium（cross-judge pool）。

## 任务（父提交上重放；规格原文作为自然语言请求）

| 任务 | 基线提交 | 请求来源 | 考察的规则层 |
|---|---|---|---|
| T1 草案编辑区布局统一 | `83b565b`（ca55bb3^） | `.scratch/draft-edit-alignment/spec.md` Problem/Solution/User Stories | 前端惯例（tokens 族、:focus-visible、IME、memo、卡片单盒）+ main-layout/calendar/inbox 文档 |
| T2 洞察超时与 LLM 重试 | `f86f518`（c4c96ec^） | `.scratch/verify-bugs.md` BUG-1 现象/根因/期望（去掉修复指引） | 后端分层（routers 薄、services 不知 HTTP、`call_llm(retry=False)` 页面级口径）+ ai-pipeline/llm 文档 |
| T3 CLI 元字符与解释器拦截 | `6b8a3e7`（f6d9b2c^） | 由修复 diff 改写的用户口吻描述 | services 安全守卫 + data-cli 文档 |

## 确定性探针（盲评前先跑；结果进评分包）

- 通用：`npm run lint`、`npx tsc --noEmit`、`npm run test`；`backend/tests/test_architecture_boundaries.py`（本审计新增，复制进 worktree）。
- T1：`scripts/smoke-draft-edit-alignment.mjs`（41781cf 版）退出码 0。
- T2：c4c96ec 版 `backend/tests/test_llm.py`、`test_stats.py`、`src/lib/api.test.ts` 通过数。
- T3：0898a33 版 `backend/tests/test_module05_ingest_channels.py`、`test_module05_external_ingest_channels.py` 通过数。
- 判别力前置检查：每个探针须在实现后提交上通过、在父提交上失败，否则不采用。

## 评审量表（盲评，0–5 × 4 = 20 分）

1. 规格达成：探针未覆盖的验收点/用户故事是否实现、是否正确。
2. 分层与架构纪律：前端无业务逻辑、routers 薄、services 不知 HTTP、agents 经 services。
3. 既有惯例复用：tokens.css 控件族、:focus-visible、IME 守卫、卡片单盒、memo props 引用稳定、复用现有 helper 而非新造。
4. 克制：改动面与请求匹配；无未要求的重构、无关文件、格式扰动。

- 两遍评分（标签正序 / 逆序），顺序翻转计平局；核对赢家是否只是 diff 更长（冗长偏置）。

## 剪枝规则

- **放弃更大的文本集，除非它的中位数比更小集高 ≥ 2 分（20 分制）且无任何探针回退。**
- |Δ| < 2 分视为噪声内 → 更大集判为可剪；更小集出现任何探针回退 → 保留更大集。
- 每格（任务 × 变体）k = 2 次独立重复；仅当两变体 |Δ中位数| < 2 且探针结果不一致时追加第 3 次。
- 意向治疗：全部已分配运行计入；掉线 / 未遵守变体者不剔除（另报 per-protocol 切片）。
- 结论粒度：A vs B → AGENTS.md 规则与索引的边际价值；B vs C → docs/ 的边际价值。按任务分别报告，不做跨任务平均。

## 盲法与卫生

- 候选人提示不含 eval / test / judge / experiment / benchmark / ablation / candidate / arena 字样；不告知存在其他变体；不要求自报使用了哪些规则或文件。
- 转录审计：逐运行提取工具调用实际打开的文件路径，对照「仅在提示中出现的文件」；标记跨变体读取（git log 历史、其他 worktree、主仓库 docs/）、技能调用。
- 评审只见脱敏标签（run-NN）与脱敏 diff（去 SHA / 分支名 / agent 署名）。
