# C10-scratch-skills 盘点

盘点日期 2026-12-22 · 范围：`.scratch/**/*.md`（排除 `verification-evidence/` 与 `no-prose-audit/`）+ `.claude/skills/verify-clara/`。只读盘点，未改任何源文件。

## 总量与分布

### .scratch

| 项 | 字节 | 说明 |
|---|---:|---|
| md 文件合计 | 459,301 | 45 个文件，**全部被 git 跟踪**（`.scratch/` 未 ignore；仅 `verification-evidence/` 在 .gitignore:52） |
| ├ ui-convergence | 290,237 | 16 票 165,192 + spec 12,517 + summary 21,407 + rc8 10,443 + notes 20,667 + perf/*.md 76,281（含 baseline.md 8,286） |
| ├ long-task-split | 45,788 | spec 32,706 + 5 票 13,082 |
| ├ architecture-deepening-r3 | 34,994 | spec 24,801 + 5 票 10,193 |
| ├ test-plan.md（根散落） | 27,364 | 2026-12-20 生成，零引用 |
| ├ draft-edit-alignment | 13,295 | spec |
| ├ stats-review-inplace | 11,378 | spec（另有 16,272 字节一次性 mjs） |
| ├ estimate-hint-chip | 11,806 | spec |
| └ verify-bugs.md（根散落） | 16,655 | 2026-12-21 缺陷清单，零引用 |
| 非 md 被跟踪（ui-convergence） | 4,838,433 | shots-11/12/13 PNG 4,254,501 + perf/*.json 277,024 + 一次性 mjs 254,182 + ab-tmp 30,118 |
| 未跟踪 | ~44.8MB | `verification-evidence/`（gitignore）；`tmp-fmt/` 空目录；`no-prose-audit/` 本次审计产物 |

分类字节（md）：
- **D3 历史叙事**：≈ 318,600（ui-convergence 票 01–02/05–12/16 批报告 111,206 + notes 20,667 + perf pre-09..15 59,709 + spec 12,517；long-task-split 45,788；draft-edit 13,295；estimate-hint 11,806；stats-review 11,378；verify-bugs ≈16,000）
- **K-reference**：≈ 46,400（summary-report 21,407 + rc8 10,443 + perf/baseline.md 8,286 + 票 03/04/13/14/15 批报告 ≈6,300——均被 AGENTS.md / PRODUCT.md / docs 指针引用）
- **K-active**：≈ 34,994（architecture-deepening-r3 全部；代码已落地但票据状态未回填）
- **待迁移后归档**：27,364（test-plan.md：§四 红线与 docs/qa-suite.md 重复，§五 阶段表部分已过时）

### .claude/skills/verify-clara（gitignore，本地）

| 文件 | 字节 |
|---|---:|
| SKILL.md（174 行） | 26,590 |
| features/README.md | 4,557 |
| features/*.md ×10 | 26,663 |
| 合计 | 57,810（+ scripts/verify/ 78,473 代码不计） |

SKILL.md 可删估计：**≈ 3.1–3.6KB**（L126 1,352 → 留 ≈300；L164 269 删；L165 448 → 留 ≈120；L166 618 → 留 ≈150；L128 参考值段 ≈350 删/移 features；L30–31 历史括注 ≈300 压缩）。压缩后 SKILL.md ≈ 23KB。

## .scratch 文件级表

| 文件 | 字节 | git | 功能/状态 | 被谁引用 | 分类 | 去向 | 理由 |
|---|---:|---|---|---|---|---|---|
| architecture-deepening-r3/spec.md | 24,801 | 跟踪 | Status `ready-for-agent`；5 张票代码均已提交（c5525a7 #01 / 334e5be #02 / 4d157b9 #03 / b57777c #04 / 6bca30e #05+#06） | 无 | K-active（状态 D5） | 保留；先回填 Status 与勾选，#07（双待办卡状态机收拢）确认是否完结 | spec 列 7 个 story，issues/ 只 5 张；36 个复选框全未勾、Status 全未改 |
| architecture-deepening-r3/issues/01–05 | 10,193 | 跟踪 | 同上 | 无 | K-active | 同上 | 代码落地与票据脱节 |
| draft-edit-alignment/spec.md | 13,295 | 跟踪 | 已落地：5a32f08 / ca55bb3 / 41781cf；`scripts/smoke-draft-edit-alignment.mjs` 覆盖全验收点 | 无（smoke 脚本注释提「spec.md」） | D3 | 归档 | 功能完成，无开放议题；纪律已落 docs/main-layout.md |
| estimate-hint-chip/spec.md | 11,806 | 跟踪 | 已落地：5a32f08 / f359ca1 | 无 | D3 | 归档 | Further Notes 的「AI 估时须独立立项、不得混用文案」属产品约束，应落 docs/inbox-tasks.md 一句后归档 |
| long-task-split/spec.md | 32,706 | 跟踪 | AGENTS.md 称 2026-12-18 全链闭环；tech-debt:11 同 | 无（tech-debt 仅提 slug） | D3 | 归档；H1/H2 先抽 | 见 H 节 |
| long-task-split/issues/01 | 1,642 | 跟踪 | `Status: done`，7/7 勾 | 无 | D3 | 归档 | — |
| long-task-split/issues/02–05 | 11,440 | 跟踪 | `Status: ready-for-agent`，21 项未勾——但 AGENTS.md/tech-debt 明确票 01–05 闭环 | 无 | D3（状态 D5） | 归档前回填 | 票据状态与总览矛盾 |
| stats-review-inplace/spec.md | 11,378 | 跟踪 | 已落地 3d247cd / 3f54627；docs/reports.md:224、manual-tests.md:456 已同步 | 无 | D3 | 归档 | Further Notes 11 问拷问结论只剩历史价值 |
| stats-review-inplace/review-inplace-check.mjs | 16,272 | 跟踪 | 文件头自述「一次性 Playwright 行为脚本（发船证据，非长期资产）」 | 无 | D3 | 归档/删除 | 与 spec 同命运 |
| ui-convergence/spec.md | 12,517 | 跟踪 | 16/16 自动侧闭环，人工侧待验收 | 无直接引用（rc8 引用它） | K-active→D3 | 等 RC8 人工验收后随目录归档 | 人工侧未闭环 |
| ui-convergence/summary-report.md | 21,407 | 跟踪 | 工程总结 | AGENTS.md:134、tech-debt:14 | K-reference | 保留至 RC8 验收后 | §4.3「后续批项」7 条是唯一登记处，须迁 tech-debt 后才可删 |
| ui-convergence/rc8-manual-gui-rerun.md | 10,443 | 跟踪 | 人工复跑清单，§四结果表空 | AGENTS.md:99/136、tech-debt:14 | K-reference | 保留 | AGENTS.md「下一步主任务」直接引用 |
| ui-convergence/perf/baseline.md | 8,286 | 跟踪 | 当前性能基线（`perf:baseline` 覆盖式重写） | AGENTS.md:98、PRODUCT.md:100、scripts/perf-baseline.mjs:14 | K-reference | 保留 | 脚本产物 |
| ui-convergence/perf/baseline.pre-09..15.md（×7） | 59,709 | 跟踪 | 各票「前」快照 | 无 | D3 | 归档（连 .json 共 ~120KB） | 票报告已内嵌前后数字 |
| ui-convergence/notes/perf-inventory-2026-12-07.md | 8,662 | 跟踪 | 开工前侦察 | 无 | D3 | 归档 | 文件自述「起点坐标不是永恒事实」 |
| ui-convergence/notes/ui-inventory-2026-12-07.md | 12,005 | 跟踪 | 同上 | 无 | D3 | 归档 | 同上 |
| ui-convergence/issues/01,02,05–12,16（×12） | ≈108,900 | 跟踪 | 全 `done/resolved` | 无 | D3 | 归档 | 纪律已落 AGENTS.md / docs/main-layout.md / memory |
| ui-convergence/issues/03,04 | 14,675 | 跟踪 | done | tech-debt:605/609 指针 | K-reference | 保留或改指针 | tech-debt 链接指向它们 |
| ui-convergence/issues/13 | 16,309 | 跟踪 | done | inbox-tasks.md:47 | K-reference | 同上 | — |
| ui-convergence/issues/14 | 13,891 | 跟踪 | done | calendar-views.md:111 | K-reference | 同上 | — |
| ui-convergence/issues/15 | 17,071 | 跟踪 | done | tech-debt:15 | K-reference | 同上 | — |
| ui-convergence/{ab-s4,perf-cmp-13..15,probe-12..13,shots-11..13,3×csscheck,smoke-09..15}.mjs | 254,182 | 跟踪 | 一次性探针/冒烟；eslint 忽略 `.scratch/**` 不过 lint | 无 | D3 | 删除（summary-report §4.3-7 已提请用户处置） | smoke-09..15 共 17 处 `CLARA_DATA_DIR` 均已补，无再跑价值 |
| ui-convergence/shots-11/12/13 + ab-tmp + perf/*.json | 4,561,643 | 跟踪 | 截图证据 / 临时副本 / 基线数据 | 无 | D3 | 删除 PNG 与 ab-tmp；perf json 留 baseline.json | 4.25MB PNG 入库是仓库膨胀主因 |
| test-plan.md | 27,364 | 跟踪 | 2026-12-20 全仓测试计划；声称「无 lint/test 脚本」「Phase 1 安装 vitest」 | 无 | D5/D4 + H | 迁 §五未完成项到 tech-debt 下一步，§四 删，其余归档 | vitest 已在 package.json:46；§四 四条红线全部已在 docs/qa-suite.md / AGENTS.md；lib.rs 已有 3 处 `#[cfg(test)]` |
| verify-bugs.md | 16,655 | 跟踪 | 2026-12-21 10 模块验证缺陷：BUG-1/BUG-2/favicon 404 均标「已修」（c4c96ec / f963960+625e285 / 12e1201） | 无（tech-debt:9 已复述 BUG-1） | D3 | 归档；仅「首启访谈 11.5/13.5 小数小时」观察项迁 tech-debt | 16KB 中 ≈11KB 是修复过程叙事 |

## verify-clara SKILL.md 段级表

分类码：K 操作必需 / D2 代码已强制（文字可压成一句）/ D3 历史叙事 / D4 与 features 重复。

| 位置(行号) | 原文摘要 | 分类 | 依据 | 建议动作 | 字节 |
|---|---|---|---|---|---:|
| 1–4 | frontmatter（name/description） | K | 技能触发依据 | 保留 | 488 |
| 5–11 | 总纲：真机壳 + 隔离对象清单 + Python 路径 | K | 边界声明 | 保留 | 728 |
| 12–22 | up 四种模式命令 | K | 用法 | 保留 | ≈700 |
| 23 | 端口 8000/1420 预检 | D2 | verify-clara.mjs:77 已强制拒绝并提示 | 压成一句 | 336 |
| 24 | 证据目录与 current.json 指针 | D2 | lib.mjs/verify-clara.mjs 实现 | 保留（解释后续命令凭指针） | 241 |
| 25 | 隔离后端 `CLARA_DATA_DIR=%TEMP%\clara-verify-*` | **D2** | verify-clara.mjs:167 `CLARA_DATA_DIR: dataDir` 硬编码；lib.mjs:11 注释同 | 压成一句「后端恒带 CLARA_DATA_DIR，代码强制」 | 279 |
| 26 | 模型注入全流程（复制库、DPAPI、422 回显、关六定时流） | K+D3 | 安全边界（明文密钥不落盘）为 K；「422 响应体会回显」属实现细节 | 保留安全红线，删实现细节 | 1,063 |
| 27 | 种子 255/10/5/2 | D2 | scripts/perf/seed.mjs 实现 | 压成一句 | 373 |
| 28–30 | `--config` identifier/productName 身份换壳 | D2 | verify-clara.mjs:193 `VERIFY_IDENTIFIER` 硬编码 | 压成一句；L30「（2026-12-21 起 syncAutostart…）」历史括注删 | 663 |
| 31 | 子进程 detached + 日志 fd；首次增量编译 15s | D2 + K | verify-clara.mjs:157–206 `detached: true` 已强制；「最多等 10 分钟」是边界 | 删机制解释，留「首次启动可能等数分钟」 | 365 |
| 32–40 | 接管顺序、就绪信号谓词、退出码 | K | drive/run 判读依据 | 保留 | ≈1,600 |
| 42–58 | doctor 七项 + ok 定义 + 退出码 | K | 用法 | 保留 | 1,698 |
| 60–81 | 操控方式、十条内置旅程命令、步骤语义、前置不满足即失败 | K | 用法 | 保留 | ≈3,000 |
| 83–89 | 自定义旅程 `run` 与 ctx 字段 | K | 用法 | 保留 | ≈1,100 |
| 91–109 | 稳定句柄表 | K | 唯一源（features 仅引用） | 保留 | ≈3,000 |
| 111–124 | 证据目录文件表 | K | 判读依据 | 保留 | ≈1,000 |
| 126 | 控制台红线 + autostart os error 2 修复史 + favicon 404 排障史 | K（≈300）+ **D3**（≈1,050） | 规则本体「零豁免、BENIGN_CONSOLE_ERRORS 空、回归即红、新增豁免先确认」；lib.mjs:51 确为空数组；两段修复史属叙事（verify-bugs.md、tech-debt 已记） | 留规则一句；删两段历史 | 1,352 |
| 128 | measure 口径 + 本机参考值（2026-12-21，deepseek-flash） | K（口径）+ D3（参考值 ≈350） | features/quick-add.md、copilot-chat.md Gotchas 已各带参考值 | 留口径；参考值删（features 已有） | 974 |
| 130 | 证明标准 | K | 取证纪律 | 保留 | 549 |
| 132–143 | down：只杀 PID、只删三类目录、绊线核验、手动兜底 | K | 安全边界；lib.mjs:486–489 `taskkill /PID /T /F`、verify-clara.mjs:544–564 绊线已实现（D2）但「严禁按进程名全杀」须保留为人工兜底指引 | 保留，L138/140 机制描述可压 | 1,821 |
| 145–154 | Helpers 表 + 复用资产 + 退出码 | K | 索引 | 保留 | 1,007 |
| 156–163 | 边界：不能并存 / 花 token / 窗口可见 / 仅 dev 形态 / 勿改代码 | K | 边界 | 保留 | ≈2,200 |
| 164 | 控制台零豁免（autostart 修复史） | **D4**（与 L126 重复）+ D3 | 同一事实第二次叙述 | 删 | 269 |
| 165 | copilot 气泡留存 2026-12-21 修复口径 | **D3**+D4 | features/copilot-no-model.md:30 已记同一 Gotcha | 删，留一句指向 features | 448 |
| 166 | 带日期快捷录入跳日视图滚时刻（BUG-2 后） | **D4**+D3 | features/quick-add.md Gotchas 首条逐句重复 | 删 | 618 |
| 167 | hasText 子串匹配 | D4 | L103 句柄表已含 | 删 | 167 |
| 168–170 | 同实例重跑 / 前置不满足 / 替身披露 | K | 边界 | 保留 | ≈1,160 |
| 172–174 | 特性地图与维护 | K | 索引；`/pstack:maintain-verification-skill` 在本仓 .claude/skills 与当前技能列表均不存在 | 保留；删悬空引用 | 326 |

features/README.md（4,557）：契约与索引，K；「驱动约定 / 证明与跳过报告」两节与 SKILL.md L62/L81/L130 重复（≈1.2KB D4）——建议 README 只留契约+索引，纪律单源在 SKILL.md。features/quick-add.md、copilot-chat.md 抽查：结构与契约一致，Gotchas 含本机参考值与红绿判别力教训，K（quick-add.md 「预置动作前态」段 ≈250 字节属排障叙事，可压）。

## 归档前须转为硬约束（H）或抢救（K）的条目

### H 候选（教训 → 脚本/lint/测试）

| # | 来源 | 教训 | 形态 | 难度 |
|---|---|---|---|---|
| H1 | 票 16:35、票 15:59、AGENTS.md「自起后端脚本纪律」、test-plan §四-1 | 自起 uvicorn 的脚本必须传 `CLARA_DATA_DIR`，日志不得 `stdio: ignore` | 新增 `scripts/lint-probe-scripts.mjs`（或 vitest 用例）：扫描 `scripts/**/*.mjs` + `.scratch/**/*.mjs`，凡 `spawn`/`spawnSync` 含 `uvicorn` 的文件必须同文件含 `CLARA_DATA_DIR` 且 `stdio` 非 `"ignore"`；挂进 `npm run lint` 尾部。现状：`.scratch/**` 被 eslint 忽略，smoke 脚本零护栏；verify-clara.mjs 已自带但无回归守卫 | 低（≈40 行，纯文本扫描） |
| H2 | 票 15 令牌护栏、summary-report §4.2 | `var(--x)` 引用 ⊆ `tokens.css` 定义（孤儿变量 0）；禁挂面 backdrop-filter 零声明 | 票 16 已有一次性审计脚本思路（`input-family-csscheck.mjs` 等为计算样式抽查，非静态扫描）；做成 `scripts/style-guard.mjs` 静态扫描 `src/**/*.css`，`npm run lint` 串联 | 中（需解析 CSS 变量定义/引用，JS 注入白名单 2 项硬编码） |
| H3 | SKILL.md L126/L164、lib.mjs:51 | `BENIGN_CONSOLE_ERRORS` 必须保持空数组，回归即红 | vitest 用例断言 `BENIGN_CONSOLE_ERRORS.length === 0`，或改为从 lib.mjs 删除该机制（更简） | 极低 |
| H4 | 票 16:32 外壳 memo 纪律（89 props 引用稳定） | App.tsx 传给 8 个 memo 面板的 props 不得内联对象/箭头 | 现有 perf:baseline S1 计数是事后测量；静态护栏需 ESLint 规则，ROI 低；建议只在 docs/main-layout.md 保留纪律，不做 H | 高 / 不建议 |
| H5 | verify-bugs BUG-2 / features/quick-add.md | 「看得见」须用滚动容器几何谓词，Playwright `visible` 不作证据 | 已由 recipes.mjs quickAdd 实例化；通用化 = lib.mjs 提供 `inScrollViewport(locator, container)` helper，README 驱动约定加一条 | 低 |
| H6 | long-task-split spec §3「采纳结算与原子替换事务」、§Testing | 原子替换 / 409 回滚 / 统计免惩罚不变量 | 已由 backend pytest（1888 基线）+ `npm run smoke:split` 覆盖（AGENTS.md 验收口径明列）；归档前只需确认 spec Testing Decisions 列的用例名在 tests/ 中可 grep 到 | 已完成（核对即可） |

### K 抢救（归档前必须迁移的唯一登记处）

| # | 来源 | 内容 | 迁往 |
|---|---|---|---|
| K1 | ui-convergence/summary-report.md §4.3 | 7 条后续批项：focus-visible 单源收编、语义 tint 令牌化、prefers-reduced-motion 策略、`/clear` 竞态、`integration_settings` 409 并发、S2 议程视图缺口、根目录 `search.md`/`views.md`/`tmp-audit.file` 未跟踪杂项（实际已被 git 跟踪，见 D5-4） | docs/tech-debt.md 下一步 |
| K2 | ui-convergence/rc8-manual-gui-rerun.md §四 | 空结果表——RC8 人工验收未执行 | 保留至验收完成 |
| K3 | estimate-hint-chip/spec.md Further Notes | 「真 AI 估时须独立立项，不得与确定性 Estimate Hint 混用文案/口径」 | docs/inbox-tasks.md 一句 |
| K4 | verify-bugs.md 观察项 | 首启访谈第一步显示 `11.5` / `13.5` 小数小时（未修，未登记） | docs/tech-debt.md |
| K5 | test-plan.md §五 Phase 2/3 未完成项 | Rust 宿主 `#[cfg(test)]` 仅 3 处；后端并发双写 / ZipSlip / FTS5 保留字专项边界未逐项核对 | docs/tech-debt.md 下一步（一条） |
| K6 | architecture-deepening-r3 spec #06/#07 | #06 拆解意图路由（b57777c 已落）、#07 双聊天流与双待办卡状态机（6bca30e 部分落）无票据文件 | 补 issues/06、07 或在 spec 勾选并注明提交号 |

## D5 矛盾

1. **long-task-split/issues/02–05 `Status: ready-for-agent`、21 个复选框未勾**，而 AGENTS.md「当前状态总览」与 tech-debt:11 明确「票 01–05 全链闭环」——票据与总览矛盾，归档前须回填。
2. **architecture-deepening-r3 全部 6 个文件 `Status: ready-for-agent`、36 个复选框 0 勾**，但 git log 显示 5 张票代码均已提交并经 code-review 处置——票据完全未随实现更新；docs/reports.md:244 已引用「R3 #05 收拢」。另 spec 含 #06/#07 两 story 无对应 issue 文件（违反 issue-tracker.md「每张票一个文件」）。
3. **所有 spec.md 顶部 `Status: ready-for-agent`**（含已完成的 draft-edit / estimate-hint / stats-review / long-task-split / ui-convergence）——triage-labels.md 五个标签没有「done/closed」终态，spec 完工后无合法状态可填；建议 triage-labels.md 增补 `done` 终态或约定 spec 完工后 Status 改 `wontfix`-外的关闭值。
4. **summary-report §4.3-7 称根目录 `search.md`/`views.md`/`tmp-audit.file` 为「工作树未跟踪」**，实际 `git ls-files` 显示三者均被跟踪（在 `e84de4e 准备精简文档` 或更早入库）——报告口径过时，三文件属 C 组（根目录文档）范围，此处只登记。
5. **test-plan.md §一 称「无 lint / 无 test 脚本」并建议 Phase 1 安装 vitest**，实际 package.json 已有 `lint`（第 9 行）与 `vitest ^4.1.12`（第 46 行）；§四 四条红线与 docs/qa-suite.md、AGENTS.md「自起后端脚本纪律」重复——整文件是 2026-12-20 时点快照，未随落地更新。
6. **SKILL.md L174 引用 `/pstack:maintain-verification-skill`**，本仓 `.claude/skills/` 仅 verify-clara 一个，当前会话技能列表亦无此 pstack 技能（仅 comment-sicko / poteto-agent / setup-pstack）——悬空引用。
7. **perf/baseline.md 由 `npm run perf:baseline` 覆盖式重写**（文件头与 scripts/perf-baseline.mjs:14 自述），而 AGENTS.md:98 与 PRODUCT.md:100 把它当「性能证据」长期引用——下次跑基线数字即变，引用的是易变产物而非冻结快照；pre-09..15 的 .md/.json 才是历史点。
