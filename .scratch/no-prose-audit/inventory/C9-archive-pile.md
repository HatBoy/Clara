# C9-archive-pile 盘点

盘点日期 2026-12-22。只读；证据列中的行号均为当前工作树。字节数取自 `wc -c`。

## 文件级总表

| 文件 | 字节 | 性质 | 被谁引用 | 去向判定 | 理由 |
|---|---|---|---|---|---|
| docs/manual-tests.md | 97836 | 真机用例库 + 已回填结果 + 流水账 | AGENTS.md:169 索引行；PRODUCT.md:99；docs/README.md:17；qa-suite.md:5；sync-backup.md:128（SB 系列）；datasource.md:85（D-7~19）；tech-debt.md 多处历史条目；ai-optimization.md:179/204；verify-clara features/README.md:58、SKILL.md:170 | **R-reference 保留并瘦身**：删 5 块已闭环/作废章节（≈17KB），其余 ≈81KB 保留 | 仍须真实 LLM/真机 GUI 的用例无自动化替代；内含 4 处 D5（零灌入后仍写「seed 重灌」）须改 |
| docs/qa-bug-checklist.md | 14429 | QA 批执行记录 + Bug 台账 + 对账 + 复跑指南 | docs/README.md:21；tech-debt.md:18/20（历史条目） | **拆分后归档**：§四 对账表 + §七 手工项（≈4KB）并入 qa-suite.md；其余 ≈10.4KB R-archive | §一/二/五 与 tech-debt 2026-11-23/24 条目重复（D3）；§三/§六 已被 qa-suite.md「红线与纪律」「运行」吸收（D4）；基线数 1817 与 AGENTS.md 1888 矛盾（D5） |
| docs/improvement-backlog.md | 11023 | 2026-11-16 建议清单 | 仅 docs/README.md:22 | **R-archive**（整文件移出）；删除第 19/20 条 | 20 条中 11 条已实现、2 条已回撤、第 19/20 条与 PRODUCT.md:72-73 范围边界直接矛盾；未做项（11/12/14/17/18）须确认已在 tech-debt 登记 |
| docs/ai-optimization.md | 31133 | 已全量落地的优化方案（九批） | AGENTS.md:170 索引行；docs/README.md:22；tech-debt.md:118/158/168/170（历史条目） | **R-archive**（整文件移出）；抢救 §九 两条纪律 | 九批 2026-11-01 全量落地（AGENTS.md:170 自述「留档备查」）；§十 行号引用已全部失效（D5） |
| docs/product-blueprint.md | 15089 | 早期架构 + 产品定位蓝图 | AGENTS.md:111、171；docs/README.md:22 | **R-archive**（整文件移出）；AGENTS.md 两行同步改指向 | AGENTS.md 已标「已归档」；打包命令与 `build:all` 红线矛盾（D5）；「行为废气」概念 PRODUCT.md 已承接（2 处命中） |
| docs/clara_prd_v2_0.md | 27560 | PRD v2.2（2026-10-09） | ai-agents.md:3（「依据 PRD v2.2」）；docs/README.md:22；tech-debt.md:469（历史） | **R-archive**（整文件移出）；ai-agents.md:3 改措辞 | 里程碑 P0/P1/P2 全部越过；规则层/AI 层分层、降级矩阵等约束已由 ai-agents.md（规则层 11 处）/ai-pipeline.md 承接；文件内 pytest 310、五角色节点等描述已过时 |
| docs/提示词.md | 13334 | 英文个人生产力提示词库（Next Best Action / 90-Minute Power Block…） | 零引用 | **D4 + R-archive**（删除） | 与参考提示词.md 字节级相同（`cmp` 零输出，md5 均为 02368e16b48f28e0abc798e6047a2e96）；非项目规则，属用户个人素材 |
| docs/参考提示词.md | 13334 | 同上 | 零引用 | **R-archive**（移出 docs/ 或删除） | 不是「面向 AI 的项目规则」——无一条涉及 Clara 代码、命令或约束 |
| docs/测试提示词.md | 10629 | 一次性 QA 生成提示词（2026-11-24） | 零引用（它自己引用 场景用例.md） | **R-archive → 建议删除** | 八模块已由 test_qa_d1~d10 + test_qa_perf + test_qa_real_llm/webdav + RELEASE_ACCEPTANCE.md + qa-suite.md 完整覆盖；内含「可清空 WebDAV 数据」「直接修复直至 100% 通过」等不可复用指令 |
| docs/场景用例.md | 4285 | 早期 15 条排期场景 | docs/README.md:22；测试提示词.md:15（后者自述「比较老、有些已明确不做」） | **R-archive → 建议删除** | 场景已全部转写为 manual-tests M-1~M-8 / SU-1~SU-8 并有 test_qa_d1/d3 确定性用例；编号断档（缺 10） |
| docs/cpto-implementation.md | 3331 | 数据可靠性与时间策略**现状**说明（2026-11-24） | docs/README.md:21；qa-suite.md:64 | **保留**（非档案）；补进 AGENTS.md 模块索引或并入 backend-core/sync-backup | 是唯一以现状口径描述 `services/time_strategy.py`、`device_secrets` DPAPI、`proposal_decisions` decide 端点、三段延迟基线的文档；所述文件与测试均存在 |

## 章节级明细

### manual-tests.md（31 章 + 文件头）

自动化覆盖抽查（6 章）：P0-2b 就医上午 → test_qa_d1_commonsense（42 个测试文件含「就医/上午」）；MEM → test_qa_d4_memory.py（含跨夜置信演化）；SB → test_qa_real_webdav.py 10 场景 + test_sync.py::test_restore_process_death_is_retryable（退出冲刷/强退恢复）；DW-1~4 → scripts/verify Playwright 配方（文件内已 [x]），DW-5 widget 窗 Tauri 专属仍人工；IME-1~12 → pytest 零命中 `isComposing`，仅 ESLint legacy-scan 静态护栏，运行态必须人工；NB-4 首启访谈 → verify-clara `onboarding` 配方覆盖「跳过引导」路径。verify-clara 已有配方：chat-plan-draft / copilot-chat / copilot-no-model / onboarding / quick-add / search / settings / shell-navigation / smart-schedule / stats-chat（无数据源页、拖拽、提醒、设置各子页配方）。

**可删章节**（已闭环或作废；结果已在 tech-debt 对应日条目留档）

| 块 | 行 | 字节 | 判定 | 依据 |
|---|---|---|---|---|
| 文件头 blockquote 流水账 | 5 | ≈1400 | D3 | 2026-10-17→11-08 增补史，纯叙事 |
| 五d TD 任务依赖 | 273-276 | 177 | D5 作废 | 文件内自标「整功能已撤除、用例作废」 |
| 九 快速勾选清单 | 380-422 | 3179 | D3 过时 | 只覆盖 P0/C/S/R/W/D/J/A/M，缺后 15 章；仍写「W-3 过载熔断」而 W-3 已改为「采集不拦」（L234） |
| SB 同步备份 | 545-561 | 4366 | 已闭环（全 [x] 2026-11-17） | test_qa_real_webdav + test_sync_webdav 覆盖；L547「dev 形态 seed 恒灌测试数据」D5 |
| 2026-11-23 架构二轮真机批回填 | 604-608 | 2295 | D3 | 全 [x]，与 tech-debt 2026-11-23 条目重复 |
| MT-1~5/5b/8（已 [x] 部分） | 525-529, 532 | ≈2100 | 已闭环 | 仅留 MT-6（UI 目验）/MT-7（prep 上期遗留）≈1KB |
| DW-1~4 + 浏览器冒烟复测 | 582-585, 587 | ≈1780 | 已闭环 | 仅留 DW-5（≈400B，AGENTS.md「下一步」仍列） |
| NB-8 / NB-10/11/13/14/16 | 571-578 | ≈1900 | 作废 / 已 [x] | NB-8 自标回撤；其余后端 ✓ |
| 小计 | | **≈17.0KB** | | |

**须保留章节**（≈80.8KB）：〇 环境准备 999 / 一 P0 11917 / 二 C 1616 / 二b M 3578 / 二c N 2792 / 三 S 6891 / 四 R 回归 3687 / 五 W 2228 / 五b J 2320 / 二d CS 1457 / 五c RM 2744 / 五e SU 2022 / 五f SC 1227 / 六 D 8255（可瘦身：D-17~D-19 为控件布局细节，≈3KB 可压）/ 七 X 1249（从未回填，可选）/ 七b A 2914 / 七c CM 4893（tech-debt:295 CM-7~10 待用户执行）/ 八 故障速查 910 / 十 MEM 1856 / 十一 SA 5315 / 打包形态抽查单 1504 / OPT 999（从未回填）/ MT-6/MT-7 ≈1000 / R 系列重复实例 1442 / NB 未勾项 ≈2900 / DW-5 ≈400 / IME 2399。

### qa-bug-checklist.md

| 节 | 行 | 判定 | 说明 |
|---|---|---|---|
| 一 总览 / 性能摘要 | 14-26 | D3 | 三轮结果已在 tech-debt.md:18/20；数字（1698/1706/1817）与 AGENTS.md 1888 基线矛盾（D5） |
| 二 Bug 台账 Bug#1/2/4/5 | 28-82 | D3 | 全部已修并有回归测试（文件内自标）；Bug#4 真实层终验仍待（AGENTS.md「下一步」一致） |
| 三 测试基建事故 | 84-114 | **D4** | 五条中 1/2 = qa-suite.md 红线 2，3 = 红线 3，4 = 红线 4，逐条语义一致（已核对两文件）；qa-suite 版本是规则态，本节是事故叙事 |
| 四 薄弱环节对账 16 项 | 116-135 | **K（须抢救）** | 仍 open：#6 过夜打锚、#10 退出冲刷真机（test_restore_process_death_is_retryable 已覆盖库置换/强退，任务栏 CTRL_BREAK 仍手工）、#15 DW 系列（DW-5 open）、#8 多设备命名空间防呆；其余为「设计如此/宁漏勿误」的既定取舍 |
| 五 三轮执行记录 | 137-152 | D3 | 与 tech-debt 2026-11-23 条目重复 |
| 六 复跑指南 | 154-167 | D4 + 轻微 D5 | 命令有效：run_release_round.py / test_qa_real_llm.py / test_qa_real_webdav.py / summarize_release.py / qa_model_gate.py 均存在；但 `set CLARA_QA_REAL=1`（cmd 形式）与 qa-suite.md POSIX 形式不一致，且基线注释「1817」过时；正式三轮入口（run_release_round.py）本节未提 |
| 七 真机手工项 | 169-175 | **K（须抢救）** | 仍 open：toast 三按钮/PNG 导出 GUI 手感、DW-5、CTRL_BREAK 关停、限频自然恢复、过夜打锚；与 manual-tests DW-5 / RC8 清单重叠 |

## 归档前须抢救的 K/H 条目清单

**K（文字保留）——共 14 条**

来源 qa-bug-checklist.md：
1. K-1 §四 #1：钟点级哲学规则不加硬闸——解析粒度不到钟点级，错收比漏掉更糟；真实 LLM 遵守率 3/3 即够用（负向用例锁定）。
2. K-2 §四 #2：避让动词不含「不开会/别开会」是「宁漏勿误」设计，非缺陷。
3. K-3 §四 #3：危机正则「不紧急」误命中，修复方向 `(?<!不)紧急`（负向 xfail 锁定，危害低）。
4. K-4 §四 #4：「下周五」>7 天降级 inbox，修复方向 = 相对日词解析进 planner 起点。
5. K-5 §四 #5：遥测锚点 prev_start 跨天拖拽语义错位，维持现状。
6. K-6 §四 #8：WebDAV 无多设备命名空间防呆，产品提示留后续。
7. K-7 §四 #9：坚果云写限频每次请求重置窗口，A/B 套件须控轮次密度（qa-suite 红线 6 已有，对账表补「503 退避自愈」实证）。
8. K-8 §七：五项真机手工 open 清单（见上）——并入 qa-suite.md 末尾或 manual-tests 对应章节。

来源 ai-optimization.md §九：
9. K-9 「加列批必查测试替身」——SimpleNamespace 替身须镜像新列，否则 source_key/source_evidence 首跑即炸（tech-debt.md:268 有同义条目，可只留一处）。
10. K-10 「提示词改动配解析防御测试」——qa-suite.md:54 prompt-reach 探针已承接，归档时在 qa-suite 补一句「改 prompts 必配 systems 断言」即可。

来源 manual-tests.md：
11. K-11 L523：uvicorn `--reload` 实例在 backend/ 写 .py 会撞在途 LLM 请求整体僵死，真机测试须自起无 reload 实例（tech-debt 7 处 reload 命中，须确认已登记）。
12. K-12 L547：dev 双实例手测法本身仍有效（A 正常 8000 + B 换端口独立 data 目录），但「B 机先清 seed」已失效（见 D5-1）。
13. K-13 L333：天气指引是提示词级软约束无代码硬闸，连续不遵守登记提示词回退项。
14. K-14 L236：记忆规则 90 天衰减不适用人工（pytest 覆盖）、补采 ReAct 用户明确排除——避免后人重新提议。

来源 improvement-backlog.md：
15. K-15 §五 二轮复审「不做」裁定六条（B-20/21/23/24/25、C-9）——若 tech-debt 未登记则迁入，防止重复提案。

**H（可转硬约束）——共 4 条**

| # | 规则 | 形态 | 难度 |
|---|---|---|---|
| H-1 | 归档后 AGENTS.md/docs 不得残留指向已移出文件的链接 | scripts 校验：`grep` AGENTS.md + docs/*.md 中 `](<归档文件名>)`，命中即 fail（可并入现有 lint 脚本或 pre-commit） | 低 |
| H-2 | manual-tests.md 禁止出现「seed 重灌 / 删库重灌」措辞（2026-11-15 零灌入红线） | pytest 单例：读 docs/manual-tests.md 断言不含 `seed 恒灌`、`seed 重灌`、`重启 seed` | 低 |
| H-3 | QA 文档基线数与 AGENTS.md 同源 | 不建议硬化（数字随批变动）；改为文档只写命令不写基线 | — |
| H-4 | 测试提示词类文件不得含「清空 WebDAV」「修复直至 100% 通过」类破坏性指令 | 不值得硬化；直接删除文件即可 | — |

## D5 矛盾

| # | 文件:行 | 文内陈述 | 当前事实 | 证据 |
|---|---|---|---|---|
| D5-1 | manual-tests.md:547 | 「dev 形态 seed 恒灌测试数据会污染首同步并集」 | 2026-11-15 起任何模式启动零灌入 | backend/main.py:69-71 注释 + 只调 `seed_memory_rules_if_empty`，`seed_if_empty` 仅 pytest fixture |
| D5-2 | manual-tests.md:555（SB-6）、:478（SA-11）、:378（故障速查「删它即重置数据…重启重建」） | 删 clara.db 重启会 seed 重灌 | 同上；测试数据须手动 `gen_test_data.py`（AGENTS.md「日常开发调试」段） | 同上 |
| D5-3 | manual-tests.md:385 | 勾选清单「W-3 过载熔断」 | W-3 已于 2026-11-04 改为「过载日采集不拦，熔断闸已移除」（同文件 L234） | 同文件 |
| D5-4 | manual-tests.md:484-491（SA-13/SA-14） | 雷达卡、「时间花费·按项目」标题、KPI 六格、报告首行【总评】 | 2026-12-19 统计页重构为三视图「案头简报 / 时间与精力 / 周期复盘」+ 幕僚指标带 | docs/reports.md:3-4；AGENTS.md 状态区 2026-12-19 条目 |
| D5-5 | qa-bug-checklist.md:12/159 | 基线 1817 | AGENTS.md 验收口径 1888 | AGENTS.md「验收口径」 |
| D5-6 | qa-bug-checklist.md:163/166 | `set CLARA_QA_REAL=1 &&` cmd 形式 | qa-suite.md:12-13 用 POSIX 形式；AGENTS.md 要求 npm 脚本用 POSIX PATH 前缀 | qa-suite.md「运行」 |
| D5-7 | ai-optimization.md:214 | 「已核验关键行号」engine.py:94 静默 except、ai_data.py:626 adoption_stats 零生产消费 | engine.py:94 现为会议缓冲注释；adoption_stats 在 ai_data.py:1057 且有消费方（:1099） | sed 实查 |
| D5-8 | product-blueprint.md:57-68 | 打包 = `cd backend && python build_backend.py` 再 `npm run tauri build`（手动两步） | 红线：改后端必须 `build:all` 串联，手动顺序已消 | AGENTS.md「打包发布」；package.json:15-16 |
| D5-9 | improvement-backlog.md 第 19 条（团队/共享日历）、第 20 条（英文 UI） | 列为「战略储备」 | PRODUCT.md:72-73 明确「单机单人」「简体中文唯一界面语言，不计划 UI 国际化」 | PRODUCT.md 范围边界 |
| D5-10 | improvement-backlog.md 第 6/10 条 | 列为待做 | 日程模板与出行预留 2026-11-17 已回撤 | manual-tests.md:562/571 |
| D5-11 | 测试提示词.md:49 | 「可以清空 WebDAV 服务的数据」 | 生产纪律：探针/脚本必带 `CLARA_DATA_DIR` 隔离，不得对真实 WebDAV 做破坏性操作；tech-debt 2026-12-09 探针事故已登记 | AGENTS.md「自起后端脚本纪律」 |
| D5-12 | 场景用例.md:7/20 | 疫苗自动推算多针并避开生理期、饮酒标签推断 | 疫苗多针已实现（SU-4）；「生理期」「饮酒标签」从未实现，且 场景用例.md 被 测试提示词.md:15 自述「有些场景已明确不做了」 | manual-tests.md:282 SU-4 |

## 归档前须处理的引用清单

- AGENTS.md:111（product-blueprint）、:169（manual-tests 保留，索引行改「瘦身版」）、:170（ai-optimization 删除索引行）、:171（product-blueprint 删除索引行）。
- docs/README.md:17（manual-tests 保留）、:21（qa-bug-checklist → 改指 qa-suite）、:22（五个归档文件整行删除）。
- docs/ai-agents.md:3（「依据 PRD v2.2」→ 改为「历史依据见归档」或删除括注）。
- docs/qa-suite.md:5、:64（cpto-implementation 保留，无需改）。
- docs/sync-backup.md:128、docs/datasource.md:85（引用 manual-tests SB / D 系列：SB 章节归档后 sync-backup.md:128 须改指 test_qa_real_webdav）。
- tech-debt.md 中对 ai-optimization / manual-tests 的历史条目属流水账，按 AGENTS.md 规则不改正文，仅保证归档目录名可达。
- cpto-implementation.md 未入 AGENTS.md 模块索引——建议补索引行（范围：数据可靠性与时间策略现状；何时读：改 sync_engine/backup/device_secrets/proposal_decisions/time_strategy 前）。

## 字节汇总

- 可归档/删除：提示词.md 13334 + 参考提示词.md 13334 + 测试提示词.md 10629 + 场景用例.md 4285 + improvement-backlog.md 11023 + ai-optimization.md 31133 + product-blueprint.md 15089 + clara_prd_v2_0.md 27560 + qa-bug-checklist.md 归档部分 ≈10400 + manual-tests.md 可删块 ≈17000 = **≈153.8KB**（本组 11 文件共 241983 字节的 64%）。
- 须保留：manual-tests.md ≈80.8KB + qa-bug-checklist 抢救 ≈4.0KB（并入 qa-suite.md）+ cpto-implementation.md 3331 = **≈88.2KB**。
