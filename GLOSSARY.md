# GLOSSARY · 领域词汇表

> 架构审查沉淀的领域概念。新概念在深化落地时登记；术语与
> docs/ 模块文档冲突时以本表为准并回改文档。架构词汇（module / interface /
> depth / seam / adapter / leverage / locality）见 codebase-design 体系，不入本表。

## 领域

- **待办 / 日程**：同一任务实体的两种状态——无开始时刻、住收件箱的是待办，有开始时刻、上时间轴的是日程；排期只改状态不换实体。_Avoid_: 把待办与日程当作两种对象或两张表、「待办转日程」（实为同一任务被排期）。

## 后端

- **注入上下文（InjectedRules）**：`services/ai_data.injected_rules(db)`——记忆/人格注入配方（core 铁律段 + ref 参考段 + all 合并单列表）的单源形态；`with_personality=False` 是「草案口吻由引擎承载」的夜间预排语义（有意降格）。
- **AI 可用性闸门（check_ai / AiGate）**：`services/llm.check_ai(db)`——「ai_enabled + 零激活」两条件判定与规范文案的单源；纯模型探测（不判 ai_enabled）不是闸门，别混用。
- **规范行（canonical row）/ 行口径编解码（row_codec）**：`services/row_codec.py`——同步域唯一行形态的编解码单源；策略（SYNC_TABLES / NATURAL_KEYS / 合并真值表 / 写库编排）住 sync_engine，不属编解码——策略变更与口径变更的速率和失败形态不同。
- **SSE 运行时（sse_kit）**：`services/sse_kit.py`——连接生命周期的 seam，不懂业务帧语义、不做错误翻译；前端镜像 `src/lib/sse.ts streamSsePost` 刻意无重连——请求作用域流重发会重复落用户消息。
- **共享工具面（agents/common）**：`agents/common.py`——子图与主图节点的公共库；nodes.py 的同名下划线名是兼容锚点，新代码一律直连 common。
- **排期缓冲口径（engine 常量单源）**：`agents/engine.py` 顶部四常量；改值 = 排期行为面变化，须评估全入口。
- **桌面轮次编排（stream_turn_events）**：`chat_turn.stream_turn_events(message, graph)`——桌面端对话轮次的 SSE 事件编排；远程渠道（chat_channels.handle_incoming）是 invoke 非流式形态，与桌面流式编排保持各自。
- **同步域写事务（writing）**：`sync_engine.writing(db)`——同步域写事务（登记式删除 + 退出逆拓扑统一执行 + commit/rollback）的单源。
- **任务数据 store（taskStore）**：`src/lib/taskStore.ts`——tasks/projects/loadedFromDay 的两窗单源与统一写命令入口（跨窗一致性靠内嵌 notifyPeer）。
- **找槽单源（candidate_slots）**：`services/tasks.py`——找槽单源（suggest_slot 是其 k=1 薄包装）；finder 的十约束组装在 `agents/scheduler/finder.pick_candidate`。
- **本地缓存（Local Cache）**：本机衍生的临时结果存储，可随时重算、带过期时间（TTL / 跨自然日），不纳入多设备同步；区别于永久留档的业务产物（如 `StatsReport`）。

## 前端

- **日程详情浮层（Schedule Detail Popover）**：主窗日历三视图与小部件「今日」页共用的、点击日程卡弹出的编辑浮层（`ScheduleDetailPopover`，ADR-0003）；底栏四钮（拆解 / 退回 / 纪要 / 删除）按日程状态显隐、两处同一规则。_Avoid_: 悬浮卡片、日程卡片（后者指时间轴上的方块）。
- **会后纪要（Minutes）**：已结束日程在日程详情浮层内粘贴会议纪要原文、提取为行动项的过程；行动项是落收件箱的待办，可在该日程的浮层回看并勾选完成。仅主窗口具备该能力（结果面在日程助手面板）。_Avoid_: 周期复盘报告、本期小结。
- **时间轴引导层（Timeline Guides）**：主窗日视图与小部件「今日」页时间轴上卡片之外的层（`TimelineGuides` / `FocusGuard` / `DayOverloadBar` 共用组件）：精力轨道（用户可见文案「黄金精力段」「精力低谷段」，自定义模式带「（自定义）」）、拖拽期「黄金专注区」高亮与「记忆红线 · <规则原文>」透镜、午休建议块「建议午休时间」、会议缓冲「会前缓冲 / 会后缓冲」、会议过载条「插入 30m 缓冲」、专注预览条「<目标日>最长连续空档 A → B 分钟」（悬在「添加日程」输入框 / 小部件今日页输入框之下）与熔断胶囊「移至 HH:MM 保住专注」；两面同一组件，文案以代码为准。
- **展示层冻结线（presentation freeze line）**：UI 统一美化与性能优化工程
  （2026-12-07 起）的验收标尺——「数据与行为的可观察结果不变，展示层自由」。
  冻结面：组件 props 契约、state 形状与放置、hooks 调用与顺序、事件处理器
  语义、API 调用与数据处理、SSE 消费逻辑、taskStore 数据层。自由面：
  className 与样式、DOM 结构、CSS 文件组织、动画、纯展示组件的拆分/合并
  （被拆方对外 props 契约不变）。灰区（条件渲染重组、受控表单结构改动、
  语义标签替换）须逐例过审后方可动。
- **复盘引导会话（review session）**：统计问答面板 `mode=review` 的会话
  形态——AI 按三步框架（最满意 → 最大卡点 → 下期改进）逐项引导反思，
  总结轮产出沉淀候选、用户确认后落 Tier 2（source=stats_chat）。触发与
  退出是前端会话态；后端只认 mode 参数追加引导指令，无轮次状态机。用户
  嘴里的「复盘」默认指它，勿与「周期复盘报告」混称。
- **周期复盘报告（StatsReport）**：周/月锚定周期的 AI 报告留档（手动生成
  或周日晚自动），带建议打卡清单（advice_items 四态）与成长对比；统计页
  「周期复盘」区块展示的是它——结构化留档产物，非对话过程。
- **本期小结（AI 洞察 / Stats Insight）**：统计报告页「概览」顶部按滚动窗口（近 7/30/90 天）生成的三段式 AI 小结，属带过期策略的**本地缓存**产物，非永久留档；与**周期复盘报告**分属不同口径与生命周期。
- **复盘上下文（build_review_context）**：名字带「复盘」但与复盘引导会话
  无关——洞察/报告/问答三调用点共用的注入构建器（画像/分位基线/上期
  报告结论/偏差聚类/行为模式），统计域 LLM 注入的单源。
- **清单子项（Subtask）**：附属于单个任务内部的轻步骤勾选条，无独立排期、
  不上日历时间轴。_Avoid_: 可排期子任务、拆解子任务。
- **长任务（Long Task）**：预计耗时严格超过 2 小时（`> 120` 分钟）且非会议、
  非全天、非重复的单次任务，自动触发主动**任务拆解**提醒。_Avoid_: 高难任务、大日程。
- **任务拆解（Task Split）**：将一个大任务分解并**替换**为多个独立可排期任务的
  过程；采纳后原任务退场，不再留在日历或收件箱中。_Avoid_: 追加子任务、父子任务组。
- **拆解任务块（Split Task）**：经**任务拆解**生成的独立可排期任务，继承原任务
  的归属与优先级并保留替换溯源，本身是一等日程实体。_Avoid_: 子任务、清单子项。
- **高可信采集直通（apply_trusted_direct / TrustedDirectResult）**：`services/data_ingest.apply_trusted_direct`——对话采集与定时工作流共用的单一可信直通落库命令，调用方仅保留各自的通知传输差异（SSE `applied` 帧 vs 工作流 `ingest` 广播）。
- **渠道适配器（ChannelAdapter / InboundEvent）**：`services/channel_adapters/base.py`——聊天通讯渠道 **seam**，平台专有状态全部收归 adapter 内部；协调器 `services/chat_channels.ChannelCoordinator` 仅负责目录与配置持久化、epoch 守卫、入站公共握手（`dispatch_inbound`）与推送分发。
- **草案与幽灵块 store（proposalStore）**：`src/lib/proposalStore.ts`——待审草案列表、激活幽灵预览块（含任务拆解替换目标标识）、批量确认草案与派生数据源待审计数的唯一数据源。
- **聊天流式缓冲控制器（chatStreamController）**：`src/lib/chatStreamController.ts`——主对话面板与统计问答面板共用的进程内流式缓冲控制器（动画帧增量合并、主动中止留字、错误轮标记与「结束后是否重拉历史」的单一判定）。
- **错误轮**：对话发送以 SSE `error` 帧（闸门 / `agent_error`）或网络层失败收尾的
  轮次。与 AI 可用性闸门正交：闸门是一种错误轮的来源。错误轮服务端不落 assistant
  行（闸门轮次连 user 行也不落），故面板不得以服务端历史整组替换本地消息。
- **历史耗时参考（Estimate Hint）**：基于近 90 天同类已完成任务实际耗时统计得出的
  均值建议（需样本 ≥ 2），用于辅助用户补全未填估时或校准偏差较大的估时；纯确定性
  统计，不依赖 AI 推理。_Avoid_: AI 建议耗时、AI 预估、智能估时。
- **快捷录入（Quick Add）**：全程序唯一的任务录入入口（`QuickAdd` + `src/lib/syntax.ts` 确定性文法：`#` 项目、`@` 时间/日期/周期/全天、`~` 耗时、`!` 优先级），主窗与桌面小部件同一组件；铁律「不猜时间」——无 `@` 的输入落收件箱成为**待办**，绝不代码强排。_Avoid_: 添加待办输入框（带 `@` 建的是**日程**）、自然语言解析、两套文法。
