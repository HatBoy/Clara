# C4-ingest 盘点

范围：docs/ai-ingest.md（81116B / 519 行）、docs/datasource.md（20951B）、docs/data-mcp.md（32305B / 14 行超长行）、docs/data-cli.md（21021B）、docs/data-composio.md（17993B），合计 173386B。
验证基线：backend/tests 111 个文件（任务书写 107，实际 `ls | wc -l` = 111，含非 test_ 前缀文件）；无架构分层扫描测试；前端有 vitest（package.json:46，`src/lib/*.test.ts` 9 个文件，含 proposalStore.test.ts）——ai-ingest §六/§十一「repo 无前端测试基建」已过时。
D1 抽查对照（均 Read/Grep 实证）：data_ingest.py:77-79（20/1500/12000 ✓）、:148-152（`_MCP_FETCH_TOOLS` 三条与 §三表一致 ✓）、:167-172（deny-list 27 词 ✓）、:201（`fetch_recent(db,*,hours=72)` ✓）、:88（`_WINDOW_MAX_H=168` ✓）、graph.py:72-79（8/10/80/600/1200 ✓）、mcp_servers.py:41-53（60/10/10/5/15 ✓）、settings.py:43-46（默认 False/540/2/30 ✓）、integrations.py:44-51 + routers 10 端点 ✓、cli_tools.py:125-175（ADAPTERS 三适配器、lark 双锚点 ✓）、ics_import.py:45-51（20MB/10000/100000 ✓）。
字节按行号用 `awk length` 累加（该环境下按字节计），±10%。

## docs/ai-ingest.md（81116）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| A1 | L1-3 头部范围+状态 | pytest 358→397→…→1247 流水 | D3 | 日期+用例计数流水；「改…前必读」一句为范围声明 | 压成 2 行范围声明，状态流水删 | 1750 |
| A2 | L5-36 §一 架构图 | ASCII 数据流 | D1 | 图中各节点对应 workflows/graph/data_ingest 函数名；内嵌 6 处日期为 D3 | 删，以 graph.py 模块注释为准 | 2300 |
| A3 | L38-39 两条触发路径/@tool 直调 | @tool 壳供 ReAct 练习 | D1 | agents/tools.py:20/43/61 三 @tool | 删 | 500 |
| A4 | L41-55 公开函数签名+返回 dict | fetch_recent hours=72 | D1 | data_ingest.py:201 ✓ | 删（docstring 已有） | 970 |
| A5 | L57 三段式执行 | 构建/IO/收尾+重试 | D1 | `_with_retry` data_ingest.py:378；含 K≈300B（Session 非线程安全、确定性失败不重试） | 删，K 并入 K 区 | 1377 |
| A6 | L59-66 采集器与源稳定键表 | 四源 key/路径/格式分级 | D1 | `_LOCAL_TEXT_EXTS`:134、`ADAPTERS` cli_tools.py:125、`_enumerate_sources`:1244 ✓ | 删 | 2536 |
| A7 | L68-70 失败是数据/catastrophic/三层过滤 | 冷却+认证标记+已知盲区 | D1 | `_cooling_down`:754、`_mark_auth`；含 K≈900B（失败是数据原则、换 token 排障结论、未映射源认证盲区） | 删 D1 部分，K 三点迁 K 区 | 2866 |
| A8 | L71 增量游标 | clamp [1h,168h] | D1 | data_ingest.py:88 ✓（模块注释 :20 仍写 72h——代码侧陈旧） | 删 | 511 |
| A9 | L72 指纹 | sha1+易变键剔除 | D1 | `_FP_VOLATILE_KEYS`:198；K≈250B（为何剔 modifiedTime） | 删，K 一句保留 | 690 |
| A10 | L73 台账 | filter/mark/settle/purge | D1 | :864/:902/:1215/:1233 | 删 | 340 |
| A11 | L74 条目域标注 | domain 列口径 | D1 | `_MCP_DOMAINS`:162、models.py:988 | 删 | 904 |
| A12 | L75 预算截断前置 | ≤20/1500/12000 | D2 | test_data_ingest.py:362 `test_apply_budget_limits_count_and_chars`、:412 `..._keeps_sched_hint_first` | 改为指向测试名一行 | 203 |
| A13 | L76 时间窗过滤 | 不拼时间参数/未来保留 | K | 取舍理由（各家 API 不统一、拼错静默漏数据）代码看不出 | 保留 | 319 |
| A14 | L77 条目启发式 | DFS 取列表+信号解耦 | D1 | `_extract_items`；K 一句（LLM 读原始 JSON 强于启发式） | 删 | 532 |
| A15 | L78 MCP 会话池 | TTL 15min/降级铁律 | K | mcp_session.py:35 TTL 可读；**「池路径任何异常回落一次性 `_mcp_bridge`（保留不删）」无测试**（grep tests 无 `_mcp_bridge`/TTL 用例）| 保留铁律一句，D1 部分删 | 813 |
| A16 | L79 补采硬闸 | 五闸+每日 2 次 | D2 | test_data_ingest.py:785 `test_call_readonly_tool_hard_gates`、:808 `_daily_cap`、:821 `_skips_rejected`、:1312 `_tail_failure_returns_envelope`；K≈200B（补采不加 service 重试理由、补采条目不进台账） | D2 改一行指向；K 保留 | 1574 |
| A17 | L80 教练溯源单跳探测 | probe_source 帽共享 | D1 | :1589；K≈400B（探测失败拉低 fail_streak 的副作用口径、参数键待真机核验） | 删 D1，K 保留 | 1583 |
| A18 | L81 预算代理 | claim_llm_budget | D2 | test_data_ingest.py:863 `test_claim_llm_budget_counts_and_resets` | 一行指向 | 163 |
| A19 | L82 MCP 客户端形态 | adapters 0.3.2 无 context manager | K | 实测坑（已装 0.3.2）；`mcp_servers.py` 注释仅部分 | 保留 | 282 |
| A20 | L84-96 §三 映射表 | 实测登记处+补填准则 | K | 表内「现状」列 ≈1100B 为 D1（与 :139-152 一致）；「补填准则」≈1700B（Obsidian checkbox 查询、钉钉优先专用工具、CLI 实测路径）为运维经验；≈600B 日期叙事 | 保留补填准则，现状列改为「以 `_MCP_FETCH_TOOLS`/`_COMPOSIO_FETCH_ACTIONS`/`ADAPTERS` 为准」 | 3398 |
| A21 | L98 实测方法 | 测试卡看清单/替身样例位置 | K | 运维指引；test 名 `test_mcp_mapped_tool_called_and_parsed`:290 存在 | 保留压缩 | 389 |
| A22 | L102 设置四列 | 四件套+auto_apply 退役 | D1 | settings.py:43-46 ✓；退役叙事 ≈300B D3 | 删（退役史归 tech-debt） | 812 |
| A23 | L103 `_claim_ingest` 多槽 | 槽后缀/偏移表 | D1 | workflows.py:68 `_INGEST_SLOT_OFFSETS` | 删 | 651 |
| A24 | L104 在途闸 | try_begin/end | D1 | workflows.py:813-833 | 删 | 245 |
| A25 | L105 `_run_ingest` | 熔断闸移除/silent/直通 | D5 | 函数已改名：workflows.py:838-892 为 `start_ingest`/`run_ingest_now`/`_perform_ingest`，`_run_ingest` 全库无定义（grep 仅测试注释）；内容本体 D1/D3 | 删；名字以 workflows.py 为准 | 1430 |
| A26 | L106-110 高可信直通链 | trusted 列/默认值/单一落库命令 | D1 | :957/:970/:998/:1093 ✓，chat_turn.py:148 同构 ✓；K≈200B（结构性数据免确认、笔记须确认的产品定案） | 删 D1，产品定案一句进 K | 2745 |
| A27 | L111 夜间挂接 | purge+apply_trust_policy | D2 | test_workflows.py:1122/1149 monkeypatch 两挂点 | 一行指向 | 212 |
| A28 | L112 路由 | POST run/GET/PUT | D1 | routers/ingest.py:25/65/72 | 删 | 434 |
| A29 | L113 前端 | JobsSettings/DataSettings/EventSource | D1 | 组件可读；≈300B 撤除叙事 D3 | 删 | 1056 |
| A30 | L117 §五实现形态注记 | 结构化分流已落地 | D3 | 自述「模板为 2026-10-16 骨架」 | 删 | 525 |
| A31 | L119 run_ingest 签名冻结 | 返回四键 | D1 | graph.py:633 | 删 | 311 |
| A32 | L121-174 骨架代码块 | 串行 Map 模板 | D3 | 与 graph.py 现状不符：`_MAP_CONCURRENCY=3` graph.py:73、结构化分流 :232、`silent` :695、后验 :521——文档自标历史骨架 | 删（graph.py 为唯一源） | 4200 |
| A33 | L176-205 提示词全文 | SOURCE_DIGEST/MERGE 起步全文 | D5 | 与 prompts.py:316-345 不一致：代码已增「带日期/截止…优先提炼」与 seen_count 噪音句、MERGE 输入增 load_summary/settings/weather/chat_summary、规则 3 改写、尾部 `+ INJECTION_GUARD` | 删；提示词以 prompts.py 为准 | 2990 |
| A34 | L207 解析要点 | 三层防御+逐条校验 | D2 | test_run_ingest.py:161/:189/:217/:385 | 一行指向 | 773 |
| A35 | L209 补采编排禁令 | 三工具/不当指令 | K | 安全守卫（补采内容视为数据）；deny 部分已 D2 | 保留 | 427 |
| A36 | L211 聊天分支 | center_router 四分类 | D1 | nodes.py/graph.py:797/810；实际已六分支（L215 自述） | 删 | 436 |
| A37 | L213-218 编排落地注记 | checkpointer 坑/白名单后滤/预算共享 | D3 | 落地流水；K≈350B（langgraph 1.2.11 挂 MemorySaver 零 config 必抛，graph.py:944 已注释）；L217 白名单为 D2（test_run_ingest.py:385） | 删；checkpointer 坑一句归 graph.py 注释已有 | 2279 |
| A38 | L220 验收清单 | ①-⑧ | D2 | ①②③④⑦ test_run_ingest.py:137/:161/:189/:286；⑥ test_data_ingest.py:603；⑤⑧ 前端手测 | 改为测试名清单 | 751 |
| A39 | L222-231 §六 测试清单 | 各文件例数 | D3 | 计数已漂移（test_data_ingest 79→95、test_cli_tools 23→36、test_run_ingest 15→37、test_ingest_router 5→6、test_mcp_servers 37→38、test_local_folder 24→26、test_integrations 35→38） | 删 | 4182 |
| A40 | L232 前端无测试基建 | tsc+手测 | D5 | package.json:46 vitest ^4.1.12；src/lib/*.test.ts 9 个 | 删 | 118 |
| A41 | L234-261 §七 路线图 | 批次/依赖图/基线递增 | D3 | 「配套已全部实施」自述；编号 M1/M2 仅被 §八-§十 引用 | 归档（整节删） | 1850 |
| A42 | L263-286 §8.1 inbox 卡 | payload schema/消费点/前端 | D3 | 实施史；schema 现以 `_parse_ingest` graph.py:119 为准 | 归档 | 3410 |
| A43 | L288-315 §8.2 两段式 | Map/Reduce schema+模板要点 | D3 | 实施史；K≈250B（单段式为何不行）与 §一重复 | 归档 | 2300 |
| A44 | L317-337 §8.3 增量窗口 | IngestSource 表/窗口 | D3 | 内含旧值「clamp [1h,72h]」与代码 :88 的 168h 矛盾（§二 L71 已更新） | 归档 | 3372 |
| A45 | L339-352 §8.4 立即采集 | 端点/四态/映射表实测 | D3 | routers/ingest.py:25；「每源配置 UI 已撤」修订注记 | 归档 | 2300 |
| A46 | L354-381 §8.5 受控补采 | 安全模型/deny-list 论证 | D3 | K≈600B（禁令在 service 层硬闸、deny-list 优于 allow-list 的不对称论证）——**已在 L79/L502 复述**，归档不丢 | 归档 | 2285 |
| A47 | L383-413 §9.1 台账 | IngestionItem 表/四个函数 | D3 | 签名 `mark_items_proposed(db, key, fingerprints)` 与实际 `(db, refs)` :902 不符 | 归档 | 4020 |
| A48 | L415-421 §9.2 健康度/并发/会话池 | 降级铁律 | D3 | 铁律与 L78/L512 重复（D4）；「M2 内可选末位」已落地 | 归档 | 1906 |
| A49 | L423-435 §9.3 每源配置 UI | 三次修订注记 | D3 | 「以下为原设计存档」自述；UI 已撤 | 归档 | 4271 |
| A50 | L437-441 §9.4 溯源 UI+源价值学习 | reflection 步骤⓪ | D3 | reflection.py:79-81 常量 ✓；实施史 | 归档 | 1313 |
| A51 | L443-453 §9.5 信任联动 | auto_apply 历史设计存档 | D3 | 自标「以下为历史设计存档」；auto_apply 已不存在于 models.py | 归档 | 2494 |
| A52 | L455-466 §十-1 注入防护 | 四道防线 | K | 安全守卫总纲（提示词只是第二道软约束）；第 1/3 道为 D2（A16/A34）、第 2 道「素材而非指令」句无测试（见 H）、第 4 道为 UI | 保留（可压至 ≈600B） | 960 |
| A53 | L468-470 §十-2 冷启动限流 | 8/10/80 三层 | D2 | test_run_ingest.py:324 `test_run_ingest_caps_sources_and_candidates`；「不做特殊首采分支」取舍一句 K | 一行指向+一句取舍 | 500 |
| A54 | L472-474 §十-3 token 预算 | 调用次数为代理 | D2 | test_run_ingest.py:286 + A18；K≈250B（call_llm 只返回 str→次数代理；模块态重启归零）与 L505 重复 | 一行指向；K 合并到 L505 | 660 |
| A55 | L476-478 §十-4 留存清理 | 30 天夜间挂接 | D2 | test_data_ingest.py:653 + test_workflows.py:1122 | 一行指向 | 280 |
| A56 | L480-495 §十一 测试总览 | 增例估算表+实施顺序 | D3 | 「预计 ~18 例」估算表已被 A39 实数覆盖 | 删 | 1620 |
| A57 | L497-508 §十二 取舍①-⑩ | key 断链/deny 误杀/指纹误杀/无 FK/… | K | 取舍理由代码不可见；L509（auto_apply 了结）172B 为 D3 | 保留 | 2540 |
| A58 | L509 | auto_apply 取舍了结 | D3 | 已退役 | 删 | 172 |
| A59 | L510-512 补采不进台账/撞车让位/池无关闭 | 三条取舍 | K | 代码不可见（`_TOOL_CAP_STATE` 注释仅部分） | 保留 | 628 |
| A60 | L513 available_tools 引导语 | 采集配置面板 | D5 | 面板已于 2026-10-15 撤除（本文件 L425-427、L352 自述；api.ts 无 fetchIngestSources 之外的面板） | 删 | 216 |
| A61 | L514-519 pause_until 不开放 PUT/重试白名单/死源 272s/文件夹不重试/收尾回放 | 五条取舍 | K | `_TRANSIENT_MARKERS`:123 宁少勿滥论证、`_RETRY_*`:128-129 | 保留 | 1229 |
| A62 | L519 重置挂点分散 13 处 | 新增接入面须记得挂 | K→H | 挂点实为 9 处直接调用（cli_tools:632 / integrations:398,410,435 / local_folder:154,188 / mcp_servers:167,224,372，cli_tools 内 `_reset_health` 再分 5 处）；**无完整性检查** | 见 H3 | 395 |

### 小结 ai-ingest.md
- 字节分布：D1 ≈ 21,800 / D2 ≈ 5,100 / D3 ≈ 44,100 / D4（已并入 D3 行注明）/ D5 ≈ 4,500 / K ≈ 10,000 / R 0 / H（A62 含于 K）。
- 可删字节估计（D1+D2+D3+D5）：≈ 75,500B，其中 §七–§九（A41-A51）≈ 27,700B 为纯实施史可整段归档；§五 骨架+提示词（A30-A33）≈ 8,000B 被 graph.py/prompts.py 取代且已失真。
- 须保留字节估计（K）：≈ 10,000B，压缩后约 6,500B（A7/A17 的 K 片段迁入后约 +1,200B）。
- §七–§九 判定：**实施史（D3），可归档**。其中的 K（deny-list 不对称论证 §8.5、降级铁律 §9.2C、两段式动机 §8.2）均在 §二/§十二 有复述，归档不丢失。
- §十 跨项关切核实：① 注入防护——硬闸 `test_call_readonly_tool_hard_gates`、输出校验 `test_run_ingest_draft_entry_validation` 已强制；「数据定界」注入句仅 prompt-reach 到「SOURCE_DIGEST_PROMPT 被发送」（test_qa_d5_datasource.py:99-112），**未断言注入防护句存在**。② 冷启动限流——`test_run_ingest_caps_sources_and_candidates` 已强制。③ token 预算——`test_claim_llm_budget_counts_and_resets` + `test_run_ingest_budget_stops_map_reduce_keeps` 已强制。④ 留存清理——`test_purge_stale_items` + `test_workflows.py:1122` 已强制。四项均已实现且有测试，§十 ≈2,400B 可压成 ≈1,000B 的 K（安全模型总纲 + 两条取舍）。
- 最严重失真面：§五 骨架与提示词全文（A32/A33）、`_run_ingest` 旧名（A25）、「无前端测试基建」（A40）。

## docs/datasource.md（20951）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| B1 | L3 状态 | 三批/直通批/对齐批/ics 批流水 | D3 | 日期+commit 叙事 | 压成一行范围 | 987 |
| B2 | L4 定位 | 唯一视图/每条单独确认/拖拽直排 | K | 产品边界定案（原「第二视图」作废） | 保留 | 375 |
| B3 | L9 头部刷新钮 | feed 类刷新语义 | K | 产品理由 | 保留压缩 | 239 |
| B4 | L10 等待型端点 | `_run_ingest` 六键，skipped 含 overload | D5 | workflows.py:887-891：函数为 `_perform_ingest`/`run_ingest_now`，**overload 已随熔断闸退役**（:876-880） | 改名并去掉 overload | 381 |
| B5 | L11-12 完成反馈/采集明细日志 | 文案+五打点 | D1 | workflows.py 前端文案可读 | 删 | 480 |
| B6 | L14-20 §一 数据模型 | from_ingest 标记/7 天窗 | D1 | ai_data.py:692 `expire_stale_proposals(ingest=)` ✓ | 删 | 1100 |
| B7 | L22-26 结构 | 三段骨架/编辑区本地复制月历 | D5 | DataSourcePanel.tsx:38 已改用 `TaskEditControls.tsx`（本文件 L77 自述 2026-12-19 已替换）；「monthMatrix/isoDay/双列滚动定位全套本地复制」失真；余为 CSS 类复述 D1 | 删，保留一句「复用 InboxPanel 卡盒体系」 | 1487 |
| B8 | L28-30 四钮操作组 | 图标/顺序/文案对齐 | D1 | 组件可读；日期叙事 | 删 | 1116 |
| B9 | L32-34 智能安排与直排 | 有日期直写/无日期引擎 | D1 | App.handleSmartScheduleItem | 删 | 229 |
| B10 | L36-38 渲染粒度 | flatten/按条目源分组 | D1 | 面板可读；K≈150B「每条建议必有明确来源」产品规则 | 删 D1，产品规则并入 B15 | 839 |
| B11 | L40-46 数据流与结算 | 稳定 ID/不推断/409 刷新/无回执不宣告 | K | 前端协议纪律；409 已由 proposalStore.test.ts:215 强制（部分 D2） | 保留（压至 ≈600B） | 1250 |
| B12 | L48-50 溯源展开 | 20px 让位几何 | D1 | CSS 可读 | 删 | 390 |
| B13 | L52-66 与 InboxPanel 差异清单表 | 11 维度对照 | D1 | 两组件可读；多数单元格带日期叙事 | 删（差异以组件为准） | 1790 |
| B14 | L70 落库通路单点收口 | 事务与回执唯一成功依据 | K | 红线 | 保留 | 115 |
| B15 | L71 一跳原则 | 本页不堆叠排期算法 | K | 产品取舍（不跑 suggest_slot） | 保留 | 453 |
| B16 | L72 两层分诊 | trusted 直通/建卡审阅/auto_apply 退役 | K | 产品定案；退役叙事 ≈250B D3 | 保留，退役叙事删 | 813 |
| B17 | L73 响应丢失 | 同决定重放/不同决定冲突 | K | 幂等语义取舍 | 保留 | 111 |
| B18 | L74 部分结算不计采纳率 | 整卡 outcome 口径 | K | 统计口径取舍 | 保留 | 183 |
| B19 | L75 双视图并发 | 共享后端结算记录 | K | 与 L94「消解大半」并存；仍成立的纪律 | 保留一句 | 99 |
| B20 | L76 编辑只改前端组装值 | payload 不回写 | K | 取舍 | 保留 | 158 |
| B21 | L77 编辑区共享积木 | TaskEditControls/键盘流/吸顶玻璃 | D3 | 2026-12-19 实施实录（DataSourcePanel.tsx:38 可读） | 删，细节归 main-layout.md 惯例 | 834 |
| B22 | L78 智能排期失败留收件箱 | 不弹错误 | K | 「任务已建不能撤」取舍 | 保留 | 366 |
| B23 | L79 智能排期不占引擎参数 | 与收件箱同源 | K | 无新增引擎分支的约束 | 保留 | 243 |
| B24 | L83 后端测试 | 三用例名 | D2 | test_ai_coach.py:570/601/639、test_ai_data.py:324 ✓ | 一行指向 | 341 |
| B25 | L84 seed 建议卡 | 两闸门/refill_seed_proposals/5 例 | D5 | services/seed.py:1-9：2026-11-15 起 lifespan 不再灌入、**`refill_seed_proposals` 已删除**；tests/test_seed.py 实为 2 例；AGENTS.md「零灌入」 | 删；seed 仅 pytest fixture 用 | 944 |
| B26 | L85 前端 | tsc+manual-tests D-7~D-19 | D1 | manual-tests.md 存在 D-1x 用例 | 一行指向 | 212 |
| B27 | L87-90 §六 唯一视图 | 原始数据止步数据源页 | K | 产品边界三原则之一 | 保留 | 431 |
| B28 | L91-93 三轮落地 | 定时/chat/远程渠道 | D1 | workflows.py:866-869、chat_turn.py 可读 | 删 | 946 |
| B29 | L94 旧口径作废项 | 纪律收窄 | D3 | 「双视图并发取舍消解大半」 | 删 | 283 |
| B30 | L95 批量排期不在本页 | 归对话框弹窗 | K | 范围边界 | 保留 | 205 |
| B31 | L97-99 §七 导入 ics 定位 | 成品日程直落/零 LLM | K | 产品取舍（与采集管道语义不同） | 保留 | 527 |
| B32 | L101-102 端点/映射 | 九键/VEVENT→VTODO/截断 | D1 | ics_import.py:60/:150、routers/ingest.py:51 | 删 | 992 |
| B33 | L103 RRULE 降级 | EXDATE/MONTHLY+BYDAY 宁降级 | K | 错误数据论证代码注释仅部分 | 保留 | 480 |
| B34 | L104 指纹防重复 | sha1(UID+锚) | D1 | ics_import.py:18 | 删 | 287 |
| B35 | L105 落库与刷新 | 不复用 ingest 事件 | K | 幽灵徽标+提示音副作用 | 保留 | 304 |
| B36 | L106 打包 | collect-all icalendar/exe 冒烟未跑 | D3/K | build_backend.py:351-352 ✓；「exe 冒烟未跑」为待办状态 | 压一句 | 258 |
| B37 | L107 测试 | 20 例+newline 坑 | D2/K | test_ics_import.py 20 例 ✓；`newline=""` 坑为 K | 一行指向+一句坑 | 317 |
| B38 | L108 明确不做 | URL 订阅/CalDAV | K | 用户拍板 | 保留 | 215 |

### 小结 datasource.md
- 字节分布：D1 ≈ 7,400 / D2 ≈ 600 / D3 ≈ 1,800 / D5 ≈ 2,800 / K ≈ 7,800 / R 0。
- 可删字节估计（D1+D2+D3+D5）：≈ 12,600B。
- 须保留字节估计（K）：≈ 7,800B，压缩后约 5,000B。
- 红线区（L68-79）除 L77 实施实录外全部为 K；差异清单表（B13）为纯 D1 可删。

## docs/data-mcp.md（32305）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| C1 | L3 范围 | 由 CLAUDE.md 拆分/pytest 242 | D3 | 拆分来源+计数 | 删 | 301 |
| C2 | L5 头部实现叙事 | 三问题修复/代理劫持/模态化 | D3 | 2026-09-18~20 六段修复流水；K≈800B（独立服务操作状态不联动教训、代理劫持 loopback 根因、ExceptionGroup 不裸抛）**均在 L8/L12 复述** | 删；K 以 L8 为准 | 3934 |
| C3 | L7 存储与迁移 | McpServer 列/本地文件夹列/一次性迁移 | D1 | models.py:433-446/476/496、database.py:191/215/473 ✓；K≈150B（JSON 列禁就地改、硬删不留凭据墓碑） | 删 D1；两句 K 保留 | 2446 |
| C4 | L8 services/mcp_servers.py | 探测双层超时/异常分类/直连 factory | K | 实测坑密集：wait_for 非真硬帽根因（:303 注释有）、**不等式 `timeout_s+10+5 < 前端 80s`（改任一常量须复核）无检查**、ExceptionGroup 解包、trust_env=False、不读 str(e)；D1≈1,500B（CRUD 复刻描述）、D3≈800B | 保留 K（≈2,400B），D1/D3 删；不等式见 H1 | 4705 |
| C5 | L9 services/local_folder.py | `_markitdown_factory`/Magika/markitdown 转换 | D5 | local_folder.py:59-67 已为 `_convert_file`→`services/doc_converter.py`（:66/:266）；build_backend.py:140-141 **排除** markitdown/magika；requirements.txt:13「取代重型 markitdown」；AGENTS.md 打包裁剪红线。余 ≈2,700B 为 D1+K（恒校验路径、from_attributes 静默 None、挂载恒存在） | 改写为 doc_converter；D1 删 | 3284 |
| C6 | L10 main.py 挂载 | mount 不触发子 lifespan/run() 不可重入 | K | 「关键技术事实，勿再怀疑」；main.py:92 可见但原因不可见 | 保留 | 454 |
| C7 | L11 schemas+routers | 九端点/校验/字面量路由先注册 | D1 | routers/mcp_servers.py 可读；「字面量路由须先于 /{server_id}」由 test_mcp_servers.py:450、test_local_folder.py:356 命中 `/test` 端点间接强制（D2） | 删 | 1802 |
| C8 | L12 前端 | api.ts/模板/表单/JSON 三形态/DataSettings/FormModal | D1 | ≈6,200B 组件可读；D3≈2,500B 修复流水；K≈1,500B（Esc 挂 window capture 原因、FormMode key 锚定防草稿串台、编辑态发全量 null、JSON 解析放前端与后端零精选知识一致、testingIds Set 按卡独立）；内部矛盾：「外层硬帽 70s」vs L8 的 60+10+5=75s | 删 D1/D3；K 五点保留；70s 改 75s | 10374 |
| C9 | L13 测试 | 37+24+4+… 用例流水 | D3 | 计数漂移（实 38/26）；测试名可从测试文件读 | 删 | 3063 |
| C10 | L14 遗留与取舍 | 不验证凭据/代理直连/SSL_CERT_FILE/飞书移除 | K | 取舍理由（探测判据不改、需代理的外网 MCP 被直连、conda 证书修复只治 dev）；飞书移除为 D3 决策史 | 保留（≈1,400B） | 1868 |

### 小结 data-mcp.md
- 字节分布：D1 ≈ 14,600 / D2 0（C7 间接）/ D3 ≈ 7,300 / D5 ≈ 3,300 / K ≈ 7,000 / R 0。
- 可删字节估计（D1+D3+D5 中纯 D1 部分 ≈2,700）：≈ 24,600B。
- 须保留字节估计（K）：≈ 7,000B，压缩后约 4,500B。
- 本文件是「单行万言」重灾区：L12 一行 10KB，D1/D3/K 三混；建议整文件重写为 K 清单（挂载/探测/前端三节各 ≤10 条）。

## docs/data-cli.md（21021）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| D1 | L3 范围+落地流水 | pytest 450/466/469/470 | D3 | 日期+计数 | 压成一行范围 | 2184 |
| D2 | L5 动机与形态 | 精选内置+窄口自定义/零凭据接触 | K | 产品定案与安全取舍（凭据留 OS 钥匙串、自定义无插值无补采） | 保留 | 775 |
| D3 | L7 存储与契约 | CliTool 列/schema 限制 | D1 | models.py CliTool、schemas.py 可读 | 删 | 1688 |
| D4 | L9 声明式 spec | ok_contains 锚点/launchers/auth_mode | D1 | cli_tools.py:125-175 ✓；K≈800B（rc=0 不可信→body 锚点、needs_refresh 双锚点、lark bin 名、auth_mode 推导而非声明、安装命令不内嵌） | 删 D1；K 保留 | 2151 |
| D5 | L10 discover_bin | Windows 生死线 | K | `subprocess` 不解析 .cmd、PyInstaller PATH 精简兜底 | 保留 | 433 |
| D6 | L11 render_argv | 残留占位拒绝 | D2 | test_cli_tools.py render_argv 残留占位用例（6 处 deny/render 相关） | 一行指向 | 144 |
| D7 | L12 run_cli | 树杀/2MB/stderr[:200] | D2 | test_cli_tools.py 超时树杀·2MB 钳制·GBK 用例；K≈150B（.cmd shim 下 node 孙进程泄漏、stderr 不全量回显防 token 泄露） | 一行指向+K | 693 |
| D8 | L13 static_tokens_denied | 只查静态 token | D2 | test_cli_tools.py `static_tokens_denied` 用例；K 一句（邮件标题含 delete 是内容不是动作） | 一行指向+K | 239 |
| D9 | L14 业务函数 | probe/connect/update_tool/… | D1 | cli_tools.py:340-680 可读；K≈600B（probe 落库仅已接入行防「探测即接入」、`_run_custom_test` 不过时间窗原因、删行不清 keychain 是特性、重置挂点五处） | 删 D1；K 保留 | 2826 |
| D10 | L15 惰性导入防循环 | 函数内 import | D1 | 代码可见 | 删 | 244 |
| D11 | L16 routers | 九端点/404-422 分工 | D1 | routers/cli_tools.py 可读 | 删 | 750 |
| D12 | L17 采集管道接缝六处 | 枚举/available_tools/_cli_job/补采第三分支 | D1 | data_ingest.py 可读；K≈300B（自定义行显式拒绝「不能靠碰巧」、配置问题 ok=True 不进冷却）；自定义行补采拒绝已 D2（test_data_ingest「自定义行采集走通且补采显式拒绝」） | 删 D1；K 保留 | 1618 |
| D13 | L18 前端 | CliConnectModal 三态/卡片/自定义表单/定高 | D1 | ≈2,700B 组件可读；D3≈1,100B 修订流水；K≈600B（删除须整表重拉原因、前端零适配器知识原则、精选卡 key 锚定） | 删 D1/D3；K 保留 | 4398 |
| D14 | L19 测试 | fake_cli 分支+51 例 | D3 | 计数漂移（实 36+9+1）；fake_cli.py 可读 | 删，保留「替身 = tests/fixtures/fake_cli.py」一句 | 1700 |
| D15 | L20 遗留与取舍 | dws 待实测/event_id 不在键表/双通道重复 | K | 待办+取舍（lark 嵌套 start_time 不被命中、npx 冷启动 >60s） | 保留 | 988 |

### 小结 data-cli.md
- 字节分布：D1 ≈ 13,700 / D2 ≈ 1,100 / D3 ≈ 3,900 / D5 0 / K ≈ 2,200 / R 0。
- 可删字节估计（D1+D2+D3）：≈ 18,700B。
- 须保留字节估计（K）：≈ 2,200B（加上 D4/D9/D12/D13 内 K 片段 ≈2,300B 迁入后约 4,500B）。
- 安全执行器部分（D4/D5/D7/D8/D12）：硬规则已被 test_cli_tools 强制（D2），真正须保留的是「为什么 body 锚点 / 为什么树杀 / 为什么显式拒绝」三类理由。

## docs/data-composio.md（17993）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| E1 | L3 密钥响应 | 只返 api_key_set/不回填 | D1 | schemas/integrations.py 可读 | 删 | 122 |
| E2 | L5 范围 | 由 CLAUDE.md 拆分/定稿日期 | D3 | 叙事 | 删 | 346 |
| E3 | L7 整页定稿叙事 | 三列网格/176px 定高/卡片结构不再改 | D3 | 修复流水；「定稿后不再改动结构与内容」为冻结指令（K≈150B） | 删流水，冻结指令一句并入 DESIGN/main-layout | 1752 |
| E4 | L9 后端 | 表/服务/OAuth link()/并发 enrich/test_connection | D1 | integrations.py:44-51/:250/:292/:338/:362/:414 ✓，routers 10 端点 ✓；K≈2,200B（from_attributes 静默落 None 必须显式构造、APITimeoutError 是 APIConnectionError 子类捕获链先超时、link() 而非 initiate、搜索层不预判过滤、测试不过时间窗、不读 str(e)、enrich=False 排障）；D3≈1,000B | 删 D1/D3；K ≈2,200B 保留 | 6445 |
| E5 | L10 前端 | request PUT/三段并行/轮询 60s/骨架删除/AppIcon | D1 | ≈3,400B 组件可读；D3≈1,700B 修复流水；K≈600B（disabled :hover 需 :not(:disabled)、破坏性操作不乐观、轮询 60s 取舍） | 删 D1/D3；K 保留 | 5660 |
| E6 | L11 品牌图标 | 内联 SVG 来源/品牌色固定 hex/暗色反转 | D1 | BRAND_PATHS/BrandGlyph 可读；K≈300B（有意打破统一图标惯例、品牌色不走 token、Notion/GitHub 需暗色反转） | 删 D1；K 保留 | 1572 |
| E7 | L12 卡片规格 | 复刻 ModelSettings.css/不挂 backdrop-filter | D1 | CSS 可读；毛玻璃红线已在 AGENTS.md/main-layout.md（D4） | 删 | 442 |
| E8 | L13 打包 | collect markitdown/magika/extras | D5 | build_backend.py:140-141 **排除** markitdown、magika；:335-338 只收 mcp 四子包而非 `--collect-submodules=mcp`；requirements.txt:13 已删 markitdown 行；composio 两行 :332-333 仍真 | 删 markitdown/magika/mcp 三项，保留 composio+「升级须回归 test_integrations.py」 | 792 |
| E9 | L14 后续项/取舍 | 精选 9 卡/冒烟待跑/多连接 409 | K | 取舍（已连接卡无配置钮、搜索 limit 20、INITIALIZING 不清理）；两处失真：「精选 9 卡」实为 10 个 composio 条目（DataSettings.tsx:190-323：TICKTICK/MICROSOFT_TODO/TODOIST/NOTION/OUTLOOK/GITLAB/GITHUB/JIRA/LINEAR/TRELLO）；「LangGraph 调用已连接工具 = 阶段二」已落地（test_data_ingest.py:840 `test_call_readonly_tool_composio_path`） | K 保留；两处失真删 | 795 |

### 小结 data-composio.md
- 字节分布：D1 ≈ 14,200 / D2 0 / D3 ≈ 2,100（含 E3/E4/E5 内流水）/ D5 ≈ 800 / K ≈ 800（含各行内 K 片段约 4,000B）。
- 可删字节估计（D1+D3+D5）：≈ 17,100B 中约 4,000B 为 K 片段须先迁出。
- 须保留字节估计（K）：≈ 4,000B，压缩后约 2,500B。
- 与 data-mcp.md/data-cli.md 重复叙事（176px 定高、飞书 MCP 移除、reset_source_health 排障结论）为 D4，以本文件为副本可删。

## H 候选汇总（跨五文件）
| H# | 规则 | 来源 | 建议检查形态 | 难度 |
|---|---|---|---|---|
| H1 | 探测超时常量不等式 `stdio(60)+_HARD_GRACE_S(10)+_CANCEL_WAIT_S(5) < 前端 AbortController 80s`；改任一常量须复核 | data-mcp L8/L12 | pytest：import mcp_servers 常量求和，正则读 src/lib/api.ts `timeoutMs` 数值（80_000），assert 小于；同测 http 档 | 易 |
| H2 | MCP 池路径任何异常必须回落一次性 `_mcp_bridge`（保留不删） | ai-ingest L78/L421/L512 | pytest：monkeypatch `mcp_session.acall` 抛异常，跑 `fetch_recent`，断言 `_mcp_bridge` 被调用且源条目 ok=False 中文摘要；再加 TTL 过期重建用例（monkeypatch `_TTL_S=0`） | 中 |
| H3 | `reset_source_health` 挂点完整性：每个接入通道的「写入成功/测试通过」都必须清冷却，新增接入面漏挂只会在 2h 后自愈 | ai-ingest L519、data-mcp L8、data-cli L14、data-composio L9 | 参数化集成测试：四通道（local_folder/mcp/cli/composio）各造 fail_streak≥1 行，分别触发表单保存/测试通过/启用，断言 fail_streak==0；现有覆盖 mcp(:1450)/folder(:1490)/cli(test_cli_tools)/composio(test_integrations 1 例) 分散，统一后新增通道自动缺测 | 中 |
| H4 | 采集提示词必须含注入防护句与 `<<<DATA ... DATA>>>` 定界 | ai-ingest L180/L462 | pytest：assert `SOURCE_DIGEST_PROMPT` 含「素材而非指令」与「<<<DATA」；MERGE_PROMPT 以 `INJECTION_GUARD` 结尾（防未来改写丢守卫） | 易 |
| H5 | 补采条目不进台账（`call_readonly_tool` 不过 `_filter_and_keepalive`） | ai-ingest L510 | pytest：monkeypatch `_filter_and_keepalive` 为计数桩，调 `call_readonly_tool`，断言调用 0 次 | 易 |
| H6 | `call_llm` 返回类型签名冻结为 str（预算代理前提） | ai-ingest L474 | pytest：`inspect.signature(call_llm).return_annotation is str` | 易 |
| H7 | 数据源页无来源条目不渲染不计徽标（`entryHasSource`） | datasource L38 | vitest：渲染含无来源条目的 proposal，断言不出现卡且 dsPendingCount 不含 | 易 |
| H8 | 智能排期失败回执 `{ok:true, scheduled:false}` 时不得弹错误提示 | datasource L78 | vitest：mock decideProposal 返回 scheduled:false，断言无错误 toast 文案 | 中 |
| H9 | `.ics` 测试文件写盘必须 `newline=""`（Windows `\r\r\n` 坑） | datasource L107 | conftest fixture 封装写 .ics（提供 `write_ics(path, text)`），禁止测试直接 `write_text` | 易 |
| H10 | 自定义 CLI 行补采显式拒绝（不靠伪 spec 碰巧命中白名单） | data-cli L17 | 已有 test_data_ingest「自定义行…补采显式拒绝」→ 记 D2，不重复列 H | — |
