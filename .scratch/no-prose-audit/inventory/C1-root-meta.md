# C1-root-meta 盘点

> 核查基线：2026-12-22，HEAD e84de4e。D1 抽查对照：backend/build_backend.py、src-tauri/tauri.conf.json、src-tauri/src/lib.rs、src/styles/tokens.css、src/components/*.css、backend/{config,services/*,agents/*,routers/*}.py、.scratch/ 实际结构。字节按 UTF-8 逐行累加（±2%）。

## PRODUCT.md（10660）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-7 | 头注：范围声明 + impeccable 工具说明 | K | 范围边界「视觉归 DESIGN.md」是消费路由；「Platform 记 web 只因枚举无 desktop」是工具坑；L6「由 /impeccable init 于 2026-12-16 写成」为 D3 小句 | 保留，删 L6 日期句 | 537 |
| 2 | L9-11 | `## Platform` / `web` | R | impeccable schema 必填占位，机器解析；值已在 L7 说明是妥协 | 若继续用 impeccable 则保留 | 20 |
| 3 | L13-20 | Users：首要用户/处境/要做的事/使用形态 | K | 产品取舍依据，代码看不出；「次要用户群体未经确认不记录」是宁缺毋滥守卫 | 保留 | 665 |
| 4 | L22-28 | Product Purpose + 成功的含义（用户确认） | K | 存在理由与成功标准，用户拍板项 | 保留 | 848 |
| 5 | L30-37 | Positioning 四机制 | K | 差异化理由（为何邻近产品做不到） | 保留 | 964 |
| 6 | L39-48 | Operating Context 八条（形态/运行环境/动线/节奏/远程/配套/时间语境/获取路径） | K | 设计意图（「不是网页」「不靠用户想起来打开」）；部分能力描述可从代码读出但主成分是意图 | 保留 | 1467 |
| 7 | L50-52 | 「现状能力（v1.1.0，据 README 与代码）」 | D5 | src-tauri/tauri.conf.json:4 `"version": "1.3.0"`；源头 README.md:19 badge 亦为 1.1.0，README 自身过时 | 改 1.3.0 或删版本号（版本单源在 tauri.conf.json） | 108 |
| 8 | L54-56 | 日历核心 / AI 智能体 / 记忆 能力清单 | D1 | 功能清单可从 routers/agents 读出；AGENTS.md「当前状态总览」表已覆盖 | 删或压成一句指向 AGENTS.md | 751 |
| 9 | L57 | 「统计报告：健康度雷达、总分趋势、KPI…」 | D5 | `grep KPI src` 0 命中；AGENTS.md 登记 2026-12-19 统计页重构为「案头简报 / 时间与精力 / 周期复盘」三视图（HealthRadar.tsx 仍在，KPI 标签已无） | 随 #8 一并删 | 176 |
| 10 | L58-61 | 数据接入/同步备份/远程渠道/任务拆解 能力清单 | D1 | 同 #8 | 删 | 373 |
| 11 | L63-68 | 长期红线四条 | K | 用户确认的硬红线（本地优先/不替你干活/草案必经确认/模型自由不设订阅） | 保留 | 718 |
| 12 | L70-75 | 范围边界四条 | K | 产品范围决策及理由（单机单人/简中唯一/仅桌面/Windows 优先） | 保留 | 438 |
| 13 | L77-80 | 改造边界：UI 改造限 src/，严禁改 src-tauri/ 与 backend/ 契约 | K | 策略守卫；可 H 化（UI 任务工作流 `git diff --name-only` 范围检查，易），但只在 UI 任务上下文成立 | 保留；可选加范围检查脚本 | 346 |
| 14 | L82-84 | 术语以 GLOSSARY 为准 + 易混对 | K | 路由 + 消歧 | 保留 | 145 |
| 15 | L86-88 | 名称/包标识 `com.hat.clara`/MIT/© 2026 | D1 | tauri.conf.json:5 identifier；LICENSE 文件可读 | 压成一句或删 | 125 |
| 16 | L89 | 图标：矢量源唯一事实、`npx tauri icon` 重生成、派生副本手动同步 | K | 运维流程 + 「不手改位图」「改设计后手动同步」坑；brand/clara-icon.svg、public/clara.svg、public/favicon.ico 均存在 | 保留 | 579 |
| 17 | L90-93 | 口号/核心隐喻/口吻分层/绑定参考 | K | 品牌与口吻取舍（系统层平实、幕僚口吻只在 AI 与 README），用户确认 | 保留 | 601 |
| 18 | L95-97 | 截图证据：images/ 10 张；「docs/screenshots/ 目前为空目录」 | D5 | `ls docs/screenshots` → 目录不存在（非「空目录」）；AGENTS.md 同样声称「截图占位在 docs/screenshots/」；images/ 10 张核实无误 | 改为「目录尚不存在，补图时创建」 | 170 |
| 19 | L98-100 | 对比表/质量证据「1875+ 例」/性能证据指针 | R | 纯指针；1875+ 为下界仍真但已过时（现 2027 例） | 保留指针，删具体例数 | 403 |
| 20 | L101 | 「缺失、不得虚构：无用户证言/案例/媒体/第三方基准」 | K | 防虚构守卫 | 保留 | 109 |
| 21 | L103-109 | Product Principles 五条 | K | 产品原则（安排活/看行为/草案先行/数据归属/宁缺毋滥） | 保留 | 659 |
| 22 | L111-113 | Accessibility：无既定标准 | K | 事实声明（用户未指定） | 保留 | 68 |
| 23 | L114-115 | 亮暗主题/prefers-reduced-motion/`:focus-visible` 惯例须保留；isComposing 硬要求 | H | 「新增可交互元素补 :focus-visible」「Enter/Esc 加 isComposing 守卫」目前纯文字（无 ESLint a11y/stylelint）；检查形态见文末 H 表 #1/#2；实测 CSS 173 处 focus-visible、TSX 40 处 isComposing | 转 lint/脚本；PRODUCT 只留「主题/减动效须保留」一句 | 406 |

### 小结：D1 1249 / D5 454 / H 406 / K 8145 / R 423。可删（D1+D5）≈ 1700；须保留（K+H+R）≈ 8970。

## GLOSSARY.md（11102）

> 术语抽查 13 项全部仍在代码中使用：`injected_rules` ai_data.py:171、`check_ai`/`AiGate` llm.py:90/97、`candidate_slots` tasks.py:1636 + `pick_candidate` finder.py:224、`stream_turn_events` chat_turn.py:402 + `_load_graph` ai_coach.py:71、`ChannelAdapter`/`InboundEvent` channel_adapters/base.py:18/38 + `ChannelCoordinator.dispatch_inbound` chat_channels.py:280/424、`apply_trusted_direct`/`_split_trusted_direct` data_ingest.py:1093/998、`proposalStore.computeSplitAdoptReceipt` proposalStore.ts:149、`chatStreamController.markErrored/shouldReloadHistory` :143/156、`mode == "review"` stats.py:1457 + `source="stats_chat"` :1556、`Subtask` models.py:164 + `replaced_by_split_at` :105、`estimate_hint` routers/tasks.py:58、engine 四常量 engine.py:52-55、`writing` sync_engine.py:593、`decide` proposal_decisions.py:265、`FakeChannelAdapter` tests/test_chat_channels.py。

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-5 | 头注：冲突时以本表为准；架构词汇不入本表 | K | 优先级规则 + 范围声明；「架构审查（2026-11-17 起）沉淀」为 D3 小句 | 保留，删日期 | 326 |
| 2 | L9-14 | 注入上下文（InjectedRules） | D1 | 函数名/参数/内部顺序全部可从 ai_data.py:171 读出；仅「with_personality=False 是夜间预排有意降格」一句是 why | 压成 1 行术语 + 1 句 why | 528 |
| 3 | L15-18 | AI 可用性闸门（check_ai / AiGate） | D1 | llm.py:90/97 可读；K 小句「纯模型探测不是闸门，别混用」 | 压成 1 行 + 别混用句 | 393 |
| 4 | L19-25 | 规范行 / row_codec | D1 | I1-I6、docstring、writable_row 均可从 row_codec.py 读出；K 小句「策略不属编解码——变更速率与失败形态不同」 | 压成 1 行 + 理由句 | 595 |
| 5 | L26-31 | SSE 运行时（sse_kit） | D1 | 帧名/函数名可读；K 小句「刻意无重连——请求作用域流重发会重复落用户消息」 | 压成 1 行 + 无重连理由 | 506 |
| 6 | L32-35 | 共享工具面（agents/common） | D1 | common.py 可读；「nodes.py 同名下划线名是兼容锚点，新代码一律直连 common」是规则（可 H：脚本禁止 agents/ 新增对 nodes._x 的引用，易） | 压成 1 行 + 直连规则 | 313 |
| 7 | L36-39 | 排期缓冲口径四常量 | D1 | engine.py:52-55 可读；K 小句「改值 = 排期行为面变化，须评估全入口」 | 压成 1 行 + 改值守卫 | 358 |
| 8 | L41 | 「2026-11-18 第二轮增补」标题 | D3 | 日期批次标题 | 删（改按域分节） | 30 |
| 9 | L43-47 | 桌面轮次编排（stream_turn_events） | D1 | chat_turn.py:402 签名与职责可读 | 删或 1 行 | 446 |
| 10 | L48-50 | 同步域写事务（writing） | D1 | sync_engine.py:593 可读 | 删或 1 行 | 278 |
| 11 | L51-57 | taskStore | D1 | 内部机制长描述；末句「原 taskWrites.ts 已吸收」为 D3 | 删至 1 行 | 689 |
| 12 | L58-61 | 找槽单源（candidate_slots） | D1 | tasks.py:1636 可读；「原内嵌闭包提升的具名函数」为 D3 | 删至 1 行 | 304 |
| 13 | L65-71 | 展示层冻结线 | K | 验收标尺：冻结面/自由面/灰区逐例过审——判断依据，代码看不出；与 ADR-0001 L4 互引一致 | 保留（ADR-0001 可改为指向此处） | 661 |
| 14 | L73 | 「2026-12-08 统计域增补」标题 | D3 | 日期批次标题 | 删 | 30 |
| 15 | L75-79 | 复盘引导会话（review session） | K | 消歧「用户嘴里的复盘默认指它」+「后端无轮次状态机」边界 | 保留 | 466 |
| 16 | L80-82 | 周期复盘报告（StatsReport） | K | 与 review session 的区分是判断依据 | 保留 | 288 |
| 17 | L83-85 | 复盘上下文（build_review_context） | K | 「名字带复盘但与复盘引导会话无关」防误改 | 保留 | 275 |
| 18 | L87 | 「2026-12-11 任务拆解域增补」标题 | D3 | 日期批次标题 | 删 | 36 |
| 19 | L89-96 | 清单子项/长任务/任务拆解/拆解任务块（含 _Avoid_） | K | 术语定义 + 回避同义词，domain.md L42 要求输出命名遵守 | 保留；可选 H：脚本扫 .scratch 标题含 Avoid 词（中） | 852 |
| 20 | L98 | 「2026-12-21 第三轮深化增补」标题 | D3 | 日期批次标题 | 删 | 36 |
| 21 | L100-107 | 高可信采集直通（apply_trusted_direct） | D1 | data_ingest.py:957-1093 可读；分桶规则、回滚语义均在代码 | 删至 1 行 | 693 |
| 22 | L108-116 | 渠道适配器（ChannelAdapter） | D1 | channel_adapters/base.py 可读；协调器职责列表可从 chat_channels.py 读出 | 删至 1 行 | 877 |
| 23 | L117-123 | proposalStore | D1 | 内部机制描述 | 删至 1 行 | 749 |
| 24 | L124-131 | chatStreamController | D1 | 内部机制描述；「StatsChatPanel 暂以 hadError 跟踪」为实施细节 | 删至 1 行 | 818 |
| 25 | L132-134 | 错误轮 | K | 「服务端不落 assistant 行，故面板不得以服务端历史整组替换本地消息」是行为约束与 why | 保留 | 326 |
| 26 | L135-137 | 历史耗时参考（Estimate Hint） | K | 定义 + _Avoid_；「≥2 样本」阈值可从代码读出 | 保留 | 335 |

### 小结：D1 7440 / D3 132 / K 3530。可删（D1+D3）≈ 7570（68%）；须保留（K）≈ 3530。术语全部有效，但 2026-11-18 / 12-21 两批条目基本是模块内嵌 README 搬进了术语表。

## DESIGN.md（34835）

> frontmatter 令牌抽查 18 项全部与 src/styles/tokens.css 一致（亮/暗）：`--accent` :14/:127、`--accent-deep` :15/:128、`--accent-softer` :16/:129、`--accent-border` :17/:130、`--bg-app` :7/:120、`--surface` :8/:121、`--border` :12/:125、`--grid-line` :13/:126、`--danger` :18/:131、`--text-primary` :9/:122、`--toggle-track` :48/:152、`--scrim` :32/:139、`--shadow-pop` :28/:136、`--shadow-float` :29/:137、`--glass-rail` :97/:183、`--glass-canvas` :98/:184、`--glass-rim` :114/:195、`--chart-1` :74/:172（另核 `--lunch-bg` :51/:154、`--glass-blur-pop` :112 等亦一致）。frontmatter 键名（aide-indigo 等）是 impeccable schema 的重命名映射，非 tokens.css 原名；`.impeccable/design.json` 存在，frontmatter 是其机器输入。

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-191 | YAML frontmatter：colors/typography/rounded/spacing/components | D1 | tokens.css 逐值复述（18/18 一致）；组件段（高 30px、内距 0 14px 等）复述 tokens.css:239-476 按钮族。例外价值：impeccable 工具机器输入（R 属性） | 若继续用 impeccable 则保留为机器输入，否则删；可改为脚本从 tokens.css 生成并校验漂移（易） | 4821 |
| 2 | L193-203 | Overview：北极星「幕僚案头」、气质四词、视觉反参照 | K | 设计意图与反参照，代码看不出 | 保留 | 1167 |
| 3 | L205-210 | Key Characteristics 五条 | K | 「blur 与投影只落在悬浮叶子」「实心靛只属发送钮与开关」是规则；L210「4px 细滚动条、2px 焦点环、0.15s 过渡」为 D1 小句（实测 CSS 21 处 4px ✓、103 处 0.15s + 1 处 0.18s） | 保留 | 541 |
| 4 | L212-214 | Colors 引言：幕僚印色隐喻 | K | 语义映射（靛=幕僚印、红=朱批） | 保留 | 237 |
| 5 | L216-220 | Primary 四靛色 + 用途映射 | D1 | 色值与 token 名可读；「不用于大面积底色」用法约束属 K 小句 | 压成用途约束句，色值删 | 762 |
| 6 | L222-225 | 语义色（朱批/琥珀/松绿 + 午休族） | D1 | 同上 | 压缩 | 1072 |
| 7 | L227-235 | Neutral 墨阶/线/轨道/弱交互件/遮罩 | D1 | 色值复述；「像素等价红线，不合并」K 小句 | 压缩 | 1509 |
| 8 | L237-248 | 玻璃层 fill 十档 + 有色玻璃 + widget | D1 | tokens.css:97-108/:183-194 复述；L248 小部件透明度机制 tokens.css:92 注释已写 | 压缩 | 1687 |
| 9 | L250-253 | 图表三线 + PROJECT_COLORS + 固定低透明叠加 | D1 | `--chart-*` 可读；PROJECT_COLORS 在 src/data/tasks.ts:200 | 压缩 | 659 |
| 10 | L255-260 | Named Rules：朱批 / 浅印 / 像素等价 | K | 三条设计法则，判断依据 | 保留 | 674 |
| 11 | L262-264 | Typography 引言：字族/字阶/字重/ tabular-nums | D1 | package.json:18 `@fontsource-variable/inter`；tokens.css:253 12.5px 可读；「700 仅限微标签」是规则小句 | 压缩 | 636 |
| 12 | L266-273 | Hierarchy 七档 | D1 | 字号/字重复述 | 删（frontmatter 已有） | 1126 |
| 13 | L275-276 | Named Rule：两档字重 | K | 法则；可 H（正则禁 `font-weight: 700` 白名单外 / `font-size` >16px，易） | 保留 + 可选脚本 | 179 |
| 14 | L278-284 | Layout：三栏尺寸/内距/分栏条 | D1 | 1440×900/minWidth 1220 = tauri.conf.json:16-18；RIGHT_RANGE [420,720] = App.tsx:98；其余 CSS 可读 | 压缩至一句「三栏默认与范围见 tauri.conf.json / App.tsx」 | 1194 |
| 15 | L285 | 统计页「≤1000px / ≤860px 两处…全站唯二的媒体查询」 | D5 | src/components/ReportsPanel.css:1071 `@container report (max-width: 820px)`、:1077 `(max-width: 680px)`；是容器查询非媒体查询（全站 @media 仅 prefers-reduced-motion ×10） | 改数值或删 | 276 |
| 16 | L287-291 | 时间轴网格（80px/64px/月视图/议程） | D1 | HOUR_HEIGHT=80 ScheduleCanvas.tsx:84；left:64px/right:20px ScheduleCanvas.css:460-461 | 删 | 723 |
| 17 | L293-295 | 设置对话框/模态/搜索/详情浮层尺寸 | D1 | CSS 可读 | 删 | 544 |
| 18 | L297-299 | 密度节奏 + z-index 层级梯 | D1 | CSS 可读 | 删 | 745 |
| 19 | L301-302 | Named Rule：既有档位（高度/字号白名单） | K | 法则；可 H（CSS 值白名单脚本，中——图标尺寸误报多） | 保留 | 246 |
| 20 | L304-306 | Elevation：分层玻璃原则 + 光斑值 | K | 「深度靠透不靠浮」原则；光斑 rgba 值为 D1 小句 | 保留 | 585 |
| 21 | L308-314 | Shadow Vocabulary 四档 + rim + 微投影 | D1 | tokens.css:27-30 可读；「微投影无 token 固定三处」是例外清单（K 小句） | 压缩 | 1021 |
| 22 | L316 | Blur 三档 | D1 | tokens.css:111-113 | 删 | 260 |
| 23 | L318-319 | Named Rule：悬浮叶子（backdrop-filter 包含块红线） | K | 「filter 非 none 元素成为 fixed 后代包含块，坐标漂移」是代码看不出的坑；可 H（黑名单选择器脚本易 / 全量 DOM 推断难） | 保留 | 626 |
| 24 | L321 | Named Rule：垫层 `::before` | K | 解法模式与原因 | 保留 | 277 |
| 25 | L323 | Named Rule：实底例外三处 | K | 「Chromium 采不到窗口外像素」等原因 | 保留 | 348 |
| 26 | L325-327 | Shapes 圆角分档 | D1 | CSS 可读 | 删 | 697 |
| 27 | L329-334 | 边框语言（1px/1.5px/焦点环/虚线语义/优先级色条） | D1 | 虚线=「非实占位」语义是 K 小句，其余 CSS 可读 | 压缩至虚线语义一句 | 1004 |
| 28 | L336-338 | Components 引言 | K | 「案头文具，刻度为骨」 | 保留 | 209 |
| 29 | L340 | Buttons 全局族 | D1 | tokens.css:239-392 复述；末句「新按钮一律挂族类名，不在组件 CSS 复制盒视觉」是规则（H 见文末 #5） | 删复述，规则句并入 Do | 819 |
| 30 | L342 | Icon buttons | D1 | CSS 可读；lucide-react ^1.43.0 package.json:26 | 删 | 341 |
| 31 | L344 | Inputs 全局族 | D1 | tokens.css:422-476 | 删 | 408 |
| 32 | L346 | Toggle | D1 | CSS 可读 | 删 | 180 |
| 33 | L348 | Select | D1 | CSS 可读 | 删 | 339 |
| 34 | L350 | Segmented | D1 | CSS 可读 | 删 | 327 |
| 35 | L352 | Chips & pills | D1 | CSS 可读 | 删 | 520 |
| 36 | L354 | Navigation | D1 | CSS 可读 | 删 | 513 |
| 37 | L356 | Cards | D1 | CSS 可读 | 删 | 414 |
| 38 | L358 | Schedule card family（单盒规则） | K | 「种类差异只允许线型与配色」是约束（memory 亦有）；几何值为 D1；可 H（ScheduleCanvas.css 变体不得覆写 radius/padding，中） | 保留规则句，删几何值 | 868 |
| 39 | L360 | Detail overlay | D1 | CSS 可读 | 删 | 375 |
| 40 | L362 | Popovers | D1 | CSS 可读 | 删 | 508 |
| 41 | L364 | Dialogs | D1 | CSS 可读；「关闭三路」小句 K | 删 | 320 |
| 42 | L366 | Feedback bars | D1 | CSS 可读；「6 秒自隐、与 Ctrl+Z 解耦」小句 K | 删 | 531 |
| 43 | L368 | Chat | D1 | CSS 可读 | 删 | 568 |
| 44 | L370 | Reminder toast | D1 | CSS 可读 | 删 | 355 |
| 45 | L372 | Empty state | D1 | CSS 可读 | 删 | 211 |
| 46 | L374 | Charts | D1 | CSS 可读 | 删 | 480 |
| 47 | L376-381 | Signature Components（精力轨道/时刻线/透镜/冲突徽标/负载条） | D1 | CSS + lib/scheduleStrategy.ts 可读 | 删 | 824 |
| 48 | L383-385 | Do 标题 | H | — | 并入 #49 | 27 |
| 49 | L386 | Do：新按钮/输入挂 tokens.css 全局族类名，不复制盒视觉 | H | 纯文字；检查：非 tokens.css 文件出现 `.x-btn {` 块含 height+padding+border-radius 组合即报 → 中 | 写 scripts/check 脚本 | 204 |
| 50 | L387 | Do：每个可交互元素补 `:focus-visible` | H | 纯文字（无 stylelint/a11y CSS 检查）；检查：JSX 可交互元素的 CSS 选择器需含 `:focus-visible` 或全局兜底 → 中 | 脚本 | 176 |
| 51 | L388 | Do：新滚动容器照 4px 规格 + Firefox 兜底 | H | 纯文字；检查：`overflow(-y)?: auto\|scroll` 选择器需配 `::-webkit-scrollbar` width 4px + `scrollbar-width: thin` → 易 | 脚本 | 202 |
| 52 | L389 | Do：Enter/Esc 处理器首行 isComposing 守卫 | H | 纯文字；检查：ESLint 自定义规则/no-restricted-syntax——onKeyDown 内含 Enter/Escape 分支须有 `nativeEvent.isComposing` → 中（a）；禁 `e.isComposing` 直接访问 → 易（b） | ESLint 规则 | 140 |
| 53 | L390 | Do：过渡统一 0.15s，入场 160ms | H | 检查：正则扫 CSS `transition:`/`animation:` 时长白名单 → 易（现 1 处 0.18s 离群） | 脚本 | 155 |
| 54 | L391 | Do：颜色/阴影/玻璃/模糊走 token，亮暗同给 | H | 检查：非 tokens.css 禁裸 `#hex`/`rgba(`（白名单：PROJECT_COLORS、固定低透明叠加、微投影）；tokens.css 亮暗键集对称 → 中 | 脚本 | 110 |
| 55 | L392 | Do：控件高度/字号取既有档位 | H | 检查：CSS 值白名单 → 中（图标尺寸误报） | 脚本（与 #13 合并） | 125 |
| 56 | L393 | Do：日程卡种类只改线型与配色 | H | 与 #38 同；检查：ScheduleCanvas.css 变体不得覆写几何 → 中 | 并入 #38 脚本 | 73 |
| 57 | L394 | Do：数字 tabular-nums；分组小标 600 + 0.3px | K | 难以机械识别「数字元素」 | 保留（短） | 81 |
| 58 | L397 | Don't：网页式留白/营销节奏 | K | 判断依据 | 保留 | 136 |
| 59 | L398 | Don't：Material 大投影/渐变按钮；投影只用四档 token | K | 可 H 小句（shadow 值白名单，易） | 保留 | 152 |
| 60 | L399 | Don't：结构面板挂 backdrop-filter | D4 | 与 L319 悬浮叶子 Rule 逐句重复 | 删，指向 Named Rule | 150 |
| 61 | L400 | Don't：不合并灰阶/不硬编码颜色 | D4 | 与 L260 像素等价 Rule + L391 重复 | 删 | 130 |
| 62 | L401 | Don't：不在 React 合成事件上读 `e.isComposing`（恒 undefined） | K | 代码看不出的坑；可 H（ESLint 禁 `member.isComposing` 非 `nativeEvent.isComposing`，易）——归入 #52 | 保留 + 规则 | 113 |
| 63 | L402 | Don't：`--danger` 不做强调 | K | 与 L256 朱批 Rule 同义但更具体 | 保留或合并入朱批 Rule | 100 |
| 64 | L403 | Don't：实心 `--accent` 不出现在按钮 | D4 | 与 L258 浅印 Rule 重复 | 删 | 121 |
| 65 | L404 | Don't：不新增 700 字重 / >16px | D4 | 与 L276 两档字重 Rule 重复；H 归 #13 | 删 | 137 |
| 66 | L405 | Don't：高饱和霓虹/赛博/拟物 | D4 | 与 L203 反参照重复 | 删 | 78 |

### 小结：D1 26190 / D5 276 / D4 616 / H 1212 / K 6539。可删（D1+D4+D5）≈ 27080（78%）；须保留（K+H）≈ 7750。frontmatter 4.8KB 若 impeccable 仍在用则按 R 保留。Do's 八条全部可脚本化（当前无 stylelint），是最便宜的 H 收益。

## docs/README.md（2503）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-3 | 标题 + 「按要改的功能选读」+ 指向 CLAUDE.md/GLOSSARY | R | 导航；CLAUDE.md 为 `@AGENTS.md` 壳，链接仍可达 | 保留 | 167 |
| 2 | L5-17 | 任务 → 先读 表 | R | 纯导航索引；11 个链接目标全部存在（cpto-implementation/tech-debt/qa-bug-checklist/qa-suite/manual-tests/datasource 等核实） | 保留 | 1559 |
| 3 | L19-22 | 状态/决策/历史：已落地说明、未解决问题、溯源归档清单 | R | 指针 + 「不代表当前已实现功能」范围声明 | 保留 | 588 |
| 4 | L23 | 「修改专题时就地更新现状，不把实现细节复制到根文档」 | K | 文档维护规则 | 保留 | 175 |

### 小结：R 2314 / K 175。全部须保留（纯导航，无冗余）。

## docs/development.md（2833）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-5 | 标题 | R | — | 保留 | 102 |
| 2 | L7 | 开发模式两终端启动；Ctrl+C 停 reload 父子；安装版 `clara:quit` 优雅退出 | K | 运维知识；核实：AGENTS.md「恒双终端手动启动」一致；lib.rs:679/1025 `clara:quit` ✓ | 保留 | 354 |
| 3 | L8 | 数据位置 `backend/data/` / `%APPDATA%\clara\` | D1 | config.py:6、:60-62 可读 | 删或压一句 | 102 |
| 4 | L10 | `CLARA_DATA_DIR` 须在启动/导入前设置；快照随目录隔离；演示数据在测试目录跑；勿用清库参数操作开发库 | K | 守卫 + 坑；核实 main.py:66 快照路径随数据目录 ✓；gen_test_data.py:10 `--wipe` 存在 ✓ | 保留 | 332 |
| 5 | L12 | 构建标题 | R | — | 保留 | 28 |
| 6 | L14 | `build:all` = build:backend → tauri build；只重编前端不更新 Python | D1 | package.json:14-15 可读；「只重编前端不会更新 Python」是坑（K 小句） | 保留坑句，删命令复述 | 234 |
| 7 | L16 | 「build_backend.py…onefile 输出到 .pybuild/dist/，按目标平台重命名到 src-tauri/bin/」 | D5 | backend/build_backend.py:329 `--onedir`；:393 源 `.pybuild/dist/clara-backend`；:394-406 `copytree` 镜像到 `src-tauri/resources/backend/`（无重命名、无 `src-tauri/bin/`）。「临时目录在后端目录外」✓（:356-365） | 改写为 onedir + resources 镜像 | 213 |
| 8 | L17 | 打包探活 `/api/health` `/api/jobs`；预设临时 `CLARA_DATA_DIR`；探活不代替冻结模型/安装形态验收 | K | build_backend.py:267-269、:253-254 ✓；末句是放行边界 | 保留 | 195 |
| 9 | L18 | 「Tauri 根据 tauri.conf.json 的 externalBin 装入边车」 | D5 | src-tauri/tauri.conf.json:72-73 为 `bundle.resources: {"resources/backend": "backend"}`，无 externalBin；lib.rs:603-612 经 `resource_dir()` 定位。版本/NSIS 路径部分 ✓（tauri.conf.json:4、:64） | 改 externalBin → bundle.resources | 204 |
| 10 | L20 | 常见误判标题 | R | — | 保留 | 16 |
| 11 | L22 | 收集警告≠缺依赖；不盲装 Redis/cli；不手改 .spec | K | 运维坑；MCP 子包收集 build_backend.py:334-338 ✓；backend/clara-backend.spec 自动生成 ✓ | 保留 | 349 |
| 12 | L23 | 「脚本测量的是边车 exe 字节数除以 1024²；131.6 是历史参考」 | D5 | build_backend.py:409-411 对整个 onedir 目录 `rglob("*")` 求和，日志文案「展开产物体积」——不是 exe 字节数；「131.6」为 D3 | 改「展开产物全目录字节」；删 131.6 | 240 |
| 13 | L24 | 宿主依赖成组升级；单实例插件须最先注册 | D4 | 与 AGENTS.md「宿主依赖钉线」段重复（K 内容，但重复） | 删，指向 AGENTS.md / shortcuts.md | 229 |
| 14 | L25 | 放行需匹配当前代码的产物；安装/升级/退出冲刷另验 | K | 放行守卫 | 保留 | 227 |

### 小结：R 146 / D1 336 / D5 657 / D4 229 / K 1457。可删（D1+D5+D4）≈ 1220；须保留 ≈ 1600。**打包节 3 条中 2 条 D5，是本组最危险的过时点**（AI 读到的唯一打包说明）。

## docs/agents/domain.md（1860）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-3 | 「领域文档」+ 工程技能探索前如何消费 | K | 本仓库真实约定（GLOSSARY.md 与 docs/adr/ 均存在） | 保留 | 76 |
| 2 | L7-8 | 探索前先读 GLOSSARY.md、docs/adr/ | K | 核心指令已适配（「本仓库已存在」）；小句「若存在 GLOSSARY-MAP.md」「src/<context>/docs/adr/」为 D4（GLOSSARY-MAP.md 不存在、无多上下文） | 保留，删多上下文小句 | 313 |
| 3 | L10 | 不存在时静默继续；/domain-modeling 等技能惰性创建 | D4 | 外部技能包流程文字，针对「文件不存在」场景；本仓库文件已存在 | 删 | 242 |
| 4 | L12-38 | 文件结构：单上下文树 + 多上下文树 | D4 | 通用模板；示例 ADR 名 `0001-event-sourced-orders.md`/`0002-postgres-for-write-model.md` 与本仓库实际（0001-presentation-freeze-line…、0002-task-split…）不符；多上下文树不适用；唯 L14「本仓库属此类」是适配 | 删（或留 L14 一句） | 628 |
| 5 | L40-44 | 输出命名用 GLOSSARY 术语，不漂移到 _Avoid_ 同义词；缺概念是信号 | K | 本仓库真实约定（GLOSSARY 的 _Avoid_ 列表依赖此条生效）；可 H（脚本扫 .scratch 标题含 Avoid 词，中） | 保留 | 391 |
| 6 | L46-50 | 与 ADR 矛盾时显式指出 | K | 约定；示例「ADR-0007（事件溯源订单）」为模板（D4 小句） | 保留，示例改 0001/0002 | 170 |

### 小结：K 950 / D4 870。可删 ≈ 870（47%）；须保留 ≈ 950。

## docs/agents/issue-tracker.md（1731）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-3 | 议题以 markdown 存于 `.scratch/` | K | 已适配；.scratch/ 实有 6 个 spec.md、3 个 issues/ 目录 | 保留 | 116 |
| 2 | L5-11 | 约定：功能一目录、spec.md、issues/NN-slug.md 从 01、一票一文件、`Status:` 行、`## Comments` | K | 真实在用：`Status:` 行 6 处（均 ready-for-agent）、`## Comments` 1 处 | 保留 | 454 |
| 3 | L13-15 | 「发布到议题跟踪器」= 在 .scratch/<slug>/ 建文件 | K | 已适配 | 保留 | 135 |
| 4 | L17-19 | 「获取相关工单」= 读路径处文件 | K | 已适配 | 保留 | 134 |
| 5 | L21-30 | Wayfinding：/wayfinder、map.md、Type:/Status: claimed/resolved、Blocked by、Frontier、Claim、Resolve | D4 | 纯模板：.scratch 内 `Type:`/`Blocked by:` 0 处、map.md 0 个、`## Answer` 0 处——从未使用 | 删整节（882 字节，占文件 51%） | 882 |

### 小结：K 839 / D4 882。可删 ≈ 882（51%）。

## docs/agents/triage-labels.md（757）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-3 | 五个规范分诊角色 ↔ 本跟踪器标签 | K | 声明「这些就是本仓库标签」；`ready-for-agent` 实用 6 处 | 保留 | 145 |
| 2 | L5-11 | 映射表（左右列逐行相同） | D4 | 恒等映射 = 未改写模板；实际只用了 5 个标签中的 1 个 | 删表，留一句「沿用默认五标签」 | 412 |
| 3 | L13-15 | 「技能提到角色时用表中字符串」「需要改用自有词汇时编辑该列」 | D4 | 模板使用说明 | 删 | 200 |

### 小结：K 145 / D4 612。可删 ≈ 612（81%）。

## docs/adr/0001-presentation-freeze-line-ui-convergence.md（3377）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-8 | 决策日期、规模快照（47 tsx/2.16 万行/tokens.css 115 变量）、三个不一致本体 | R | ADR 上下文；数字为时点快照（D3 属性）；冻结线术语与 GLOSSARY L65-71 互引一致 | 保留（ADR 惯例） | 717 |
| 2 | L10-26 | Considered Options：全新设计语言/输入族抽组件/虚拟化与拆分/清单驱动性能 四项被拒理由 | K | 取舍理由代码看不出（虚拟化踩冻结线、2707 行画布手术风险、Tauri 本地 chunk 懒加载无益） | 保留 | 1410 |
| 3 | L30-35 | Consequences 分批蓝图（批 0 ESLint → 批 1 → 批 2 → 批 3~n 页序） | D3 | 实施计划流水；「项目此前零 ESLint，29 处孤儿 disable」为历史；批 0 已落地（ADR 写时 ESLint 不存在，现 `npm run lint` 在） | 删或压一句指向 .scratch/ui-convergence | 565 |
| 4 | L36 | 「紧凑工具密度为审美基调」 | D4 | 与 DESIGN.md L201 重复 | 删 | 84 |
| 5 | L37-38 | 灰区三档裁决；受控表单改动改前必请示；每项一 commit | K | 过程守卫；灰区定义与 GLOSSARY L70-71 部分重复 | 保留 | 227 |
| 6 | L39-41 | 测量自动化（Playwright + tracing）；发版影响 RC8 复跑 | D3 | 已实现为 `npm run perf:baseline`（package.json:10）；RC8 复跑项见 AGENTS.md 下一步 | 压一句指针 | 316 |

### 小结：R 717 / D3 881 / D4 84 / K 1637。可删 ≈ 965；须保留 ≈ 2354。

## docs/adr/0002-task-split-replacement-model.md（2777）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-3 | 决策：替换式独立任务 + 独立溯源标记，四入口统一 | R | ADR 正文；模型已落地（models.py:105 `replaced_by_split_at`、database.py:80 迁移） | 保留 | 756 |
| 2 | L5-10 | Considered Options：复用 parent_id / 扩展 Subtask / 虚拟父容器 / 无溯源软删 四项被拒理由 | K | 关键非显见理由（parent_id 被重复系列墓碑/例外行强占用；统计反向惩罚） | 保留 | 1126 |
| 3 | L14-15 | Consequences：独立轻量列经 `_ensure_columns` 迁移并入 row_codec；`proposal_decisions.decide` 唯一写点、单条 undo 快照 | D1 | database.py:80、proposal_decisions.py:265 可读 | 压一句 | 556 |
| 4 | L16-17 | 统计免惩罚；Subtask 与 icebreak 边界不变 | K | 策略口径（ai_data.py:257-285 已实现排除）与边界声明 | 保留 | 318 |

### 小结：R 756 / D1 556 / K 1444。可删 ≈ 556；须保留 ≈ 2200。

## backend/tests/RELEASE_ACCEPTANCE.md（11183）

> 性质：2026-11-24 时点的验收报告草稿（AGENTS.md「下一步主任务」明示待「RELEASE_ACCEPTANCE.md 终稿」）。三轮通过率/性能表/DeepSeek 与坚果云抽样全是 D3 流水；放行建议、复跑规程、安全红线、残留目录清理指令仍有效。

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1 | 标题（2026-11-24） | R | — | 保留 | 59 |
| 2 | L3-5 | 测了什么：环境、三轮方法、「是通过率不是需求覆盖率」 | R | 方法记录；末句是解读守卫（K 小句） | 保留 | 471 |
| 3 | L7-17 | 聚焦模块 R1/R2/R3 通过率表 + 全库 1798/1798 三轮耗时 | D3 | 用例计数流水；1798 已过时（现 2027 例、100 个 test_*.py）；「能证明的范围」列含范围声明（K 小句，如「不是多租户隔离」「不代表任意中文可编译成硬规则」） | 数字归档到 .pybuild 证据；范围声明抽成「验收边界」节 | 2277 |
| 4 | L19-28 | 性能表（排期/FTS/注入/启动/工作集 P50/P95） | D3 | 时点测量 | 归档 | 561 |
| 5 | L30 | 性能解读：非云模型速度；无 SLA 不标极速；文件不自动缩小；365 天回退非 FTS | K | 解读守卫，防误报口径 | 保留 | 621 |
| 6 | L33 | 同步：已修复项 + 边界（合并导入≠覆盖恢复；无 CSV 导入） | D3 | 「已修复…曾误报」为修复实录；末两句是产品边界（K 小句） | 修复实录归 tech-debt；边界句保留 | 571 |
| 7 | L35 | 并发：三连接/16 次编辑/一次 BUSY 重试 | D3 | 测试实录；「不宣称无限负载永不报锁」K 小句 | 归档 | 510 |
| 8 | L36 | 排期：补空腹检查、风速避让 | D3 | 实施实录 | 归档 | 284 |
| 9 | L37 | 凭据与消息：不回显；但不能认证自由文本无秘密；认领后异常退出不补发；无平台 ID 不去重 | K | 真实能力边界（排障/承诺口径） | 保留 | 488 |
| 10 | L38 | 失败留痕：1773/1 失败暴露 /sync/run 假成功 | D3 | 历史记录 | 归档 | 315 |
| 11 | L39 | 「项目无可直接运行的 ESLint 脚本，不声称 lint 全绿」 | D5 | package.json:9 `"lint": "eslint . --max-warnings 0"`（ADR-0001 L30「批 0 ESLint 护栏」已落地）；「两项 Rust 单测」✓ lib.rs:1045/1055 | 删 ESLint 句 | 264 |
| 12 | L41-50 | 复跑：环境变量 `CLARA_QA_PLAYWRIGHT`/`CLARA_QA_BROWSER`、输出目录、真实层命令、密钥不入命令/报告/Git、禁 `--showlocals`、DAV 用 UUID 子目录禁清空根目录 | K | 运维规程；核实 release_browser.mjs 使用两环境变量 ✓；pytest.ini:7-10 markers real_llm/real_webdav ✓；test_qa_real_{llm,webdav}.py 存在 ✓ | 保留（本文件最有价值的段） | 1128 |
| 13 | L52-54 | 真实服务层：源库 mode=ro、不复制原数据、不改配置、不清空云盘 | K | 安全协议 | 保留 | 308 |
| 14 | L56-66 | DeepSeek 三轮 9/9 抽样表 + 追加抽测 | D3 | 时点测量与样本叙述 | 归档 | 1731 |
| 15 | L68 | 真实坚果云两轮通过 R3 失败；`qa-test-bb1126…` 目录未确认清理 | D3 | 结果流水；**末句「仅在服务冷却后、验证归属标记时处理该目录，不以清空云盘修复 503」是仍有效的 K 运维指令**（AGENTS.md 下一步亦登记该清理） | 结果归档；清理指令迁入「待办/放行条件」 | 935 |
| 16 | L70-72 | 放行建议：可进安装包验证、不建议正式发布；待补 DAV 第三轮/模型例外/安装包验收/手机投递/断电 | K | 现行放行条件（AGENTS.md 下一步主任务与此一致） | 保留，作为「放行条件」节主体 | 626 |

### 小结：R 530 / D3 7184 / D5 264 / K 3171。可删/归档（D3+D5）≈ 7450（67%）；须保留（K+R）≈ 3700。建议重构为「放行条件 + 复跑规程 + 安全红线 + 待清理项」四节，三轮数据移 .pybuild 证据。

## H 候选汇总（规则 → 检查形态 → 难度）

| # | 规则（来源） | 检查形态 | 难度 |
|---|---|---|---|
| 1 | 可交互元素补 `:focus-visible`（DESIGN L387、PRODUCT L114、AGENTS.md） | 脚本：JSX 中 button/input/[role]/tabIndex 元素类名 → 同名 CSS 选择器须含 `:focus-visible` 或命中全局兜底（现 173 处） | 中 |
| 2 | Enter/Esc 处理器 isComposing 守卫；禁读 `e.isComposing`（DESIGN L389/L401、PRODUCT L115） | (a) ESLint 自定义规则：onKeyDown 内 Enter/Escape 分支须检查 `nativeEvent.isComposing`；(b) `no-restricted-syntax` 禁 `*.isComposing` 非 nativeEvent 前缀（现 40 处） | (b) 易 / (a) 中 |
| 3 | 新滚动容器 4px 细条 + Firefox 兜底（DESIGN L388；注意 AGENTS.md 写 5px 是错的） | 脚本：`overflow(-y)?: auto\|scroll` 选择器须配 `::-webkit-scrollbar {width:4px}` + `scrollbar-width: thin`（现 21 处 / 22 处） | 易 |
| 4 | 过渡时长白名单 0.15s（入场 0.12/0.16s）（DESIGN L390） | 正则扫 CSS `transition:`/`animation:` 时长（现 1 处 0.18s 离群） | 易 |
| 5 | 组件 CSS 不复制按钮/输入盒视觉，挂 tokens.css 族（DESIGN L340/L386、AGENTS.md） | 脚本：非 tokens.css 中 `.x-btn|x-input` 块含 height+padding+border-radius 组合即报 | 中 |
| 6 | 颜色/阴影/玻璃走 token，亮暗同给（DESIGN L391） | 脚本：非 tokens.css 禁裸 `#hex`/`rgba(`（白名单 PROJECT_COLORS、固定低透明叠加、微投影）；tokens.css `:root` 与 `[data-theme="dark"]` 键集对称 | 中 |
| 7 | 控件高度/字号既有档位；禁 700 字重 / >16px（DESIGN L302/L392/L404） | 脚本：CSS height/font-size/font-weight 值白名单 | 中（图标尺寸误报） |
| 8 | 日程卡单盒：种类只改线型与配色（DESIGN L358/L393、memory） | 脚本：ScheduleCanvas.css 中 `.timeline-event.card` 变体不得覆写 border-radius/padding/height | 中 |
| 9 | backdrop-filter 只挂悬浮叶子（DESIGN L319/L399、main-layout 红线） | 脚本：黑名单选择器（`.schedule/.inbox/.sidebar/.settings-dialog` 本体等）禁 `backdrop-filter` | 易（黑名单）/ 难（DOM fixed 推断） |
| 10 | GLOSSARY _Avoid_ 同义词不得用于命名（domain.md L42、GLOSSARY） | 脚本：.scratch 议题标题与代码标识符扫 Avoid 词（拆解子任务/AI 预估/高难任务…） | 中（中文分词） |
| 11 | UI 改造严禁改 src-tauri/ 与 backend/（PRODUCT L79） | UI 任务脚本：`git diff --name-only` 范围检查 | 易（仅 UI 上下文） |
| 12 | agents 新代码直连 common，不引用 nodes._x 兼容锚点（GLOSSARY L34） | 脚本：agents/ 新增 import 禁止 `from agents.nodes import _` | 易 |

## D5 矛盾清单（全部）

| # | 位置 | 文档陈述 | 证据 |
|---|---|---|---|
| 1 | docs/development.md:16 | onefile 输出 `.pybuild/dist/`，重命名到 `src-tauri/bin/` | build_backend.py:329 `--onedir`；:393 `.pybuild/dist/clara-backend`；:394-406 copytree → `src-tauri/resources/backend/` |
| 2 | docs/development.md:18 | Tauri 经 `externalBin` 装入边车 | tauri.conf.json:72-73 `bundle.resources`（无 externalBin）；lib.rs:603-612 `resource_dir()` |
| 3 | docs/development.md:23 | 测「边车 exe 字节数」除以 1024² | build_backend.py:409-411 对整个 onedir 目录 rglob 求和，文案「展开产物体积」 |
| 4 | PRODUCT.md:52 | 现状能力 v1.1.0 | tauri.conf.json:4 `"version": "1.3.0"`（README.md:19 badge 同样过时） |
| 5 | PRODUCT.md:57 | 统计报告含「KPI」 | `grep KPI src` 0 命中；AGENTS.md 2026-12-19 重构为「案头简报/时间与精力/周期复盘」 |
| 6 | PRODUCT.md:97 | `docs/screenshots/` 目前为空目录 | `ls docs/screenshots` → 目录不存在（AGENTS.md 同样声称「截图占位在 docs/screenshots/」） |
| 7 | DESIGN.md:285 | 统计页 ≤1000px / ≤860px 两处「媒体查询」 | ReportsPanel.css:1071 `@container report (max-width: 820px)`、:1077 `(max-width: 680px)`；全站 @media 仅 prefers-reduced-motion |
| 8 | RELEASE_ACCEPTANCE.md:39 | 项目无可直接运行的 ESLint 脚本 | package.json:9 `"lint": "eslint . --max-warnings 0"` |
| 9 | （跨文档，本组外）AGENTS.md「5px 细滚动条」+ 用户记忆「5px 细条」 | — | CSS 实测 21 处 `::-webkit-scrollbar { width: 4px }`；DESIGN.md L210/L388 的 4px 才正确 |

## 全组合计

| 文件 | 总字节 | D1 | D2 | D3 | D4 | D5 | H | K | R | 可删估计 | 须保留估计 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| PRODUCT.md | 10660 | 1249 | 0 | 0 | 0 | 454 | 406 | 8145 | 423 | 1700 | 8970 |
| GLOSSARY.md | 11102 | 7440 | 0 | 132 | 0 | 0 | 0 | 3530 | 0 | 7570 | 3530 |
| DESIGN.md | 34835 | 26190 | 0 | 0 | 616 | 276 | 1212 | 6539 | 0 | 27080 | 7750 |
| docs/README.md | 2503 | 0 | 0 | 0 | 0 | 0 | 0 | 175 | 2314 | 0 | 2490 |
| docs/development.md | 2833 | 336 | 0 | 0 | 229 | 657 | 0 | 1457 | 146 | 1220 | 1600 |
| docs/agents/domain.md | 1860 | 0 | 0 | 0 | 870 | 0 | 0 | 950 | 0 | 870 | 950 |
| docs/agents/issue-tracker.md | 1731 | 0 | 0 | 0 | 882 | 0 | 0 | 839 | 0 | 882 | 839 |
| docs/agents/triage-labels.md | 757 | 0 | 0 | 0 | 612 | 0 | 0 | 145 | 0 | 612 | 145 |
| docs/adr/0001 | 3377 | 0 | 0 | 881 | 84 | 0 | 0 | 1637 | 717 | 965 | 2354 |
| docs/adr/0002 | 2777 | 556 | 0 | 0 | 0 | 0 | 0 | 1444 | 756 | 556 | 2200 |
| RELEASE_ACCEPTANCE.md | 11183 | 0 | 0 | 7184 | 0 | 264 | 0 | 3171 | 530 | 7450 | 3700 |
| **合计** | **83618** | **35771** | 0 | **8197** | **3293** | **1651** | **1618** | **27332** | **4886** | **48900** | **34500** |

D2 为零：本组文档无一条规则已被现有机器护栏强制（与任务前提一致）。
