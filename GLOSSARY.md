# GLOSSARY · 领域词汇表

> 架构审查（2026-11-17 起）沉淀的领域概念。新概念在深化落地时登记；术语与
> docs/ 模块文档冲突时以本表为准并回改文档。架构词汇（module / interface /
> depth / seam / adapter / leverage / locality）见 codebase-design 体系，不入本表。

## 后端

- **注入上下文（InjectedRules）**：`services/ai_data.injected_rules(db)` 的产出——
  记忆/人格注入配方的单源形态：core（铁律段）+ ref（参考段）+ all（合并单列表，
  `state["memory_rules"]` 契约）。顺序约束（settings 读取 → personality_rules →
  format_memory_lines 双段）全部藏在其 implementation 内；`with_personality=False`
  是「草案口吻由引擎承载」的夜间预排语义（有意降格），`settings=` 供并行只读段
  防竞态传入。
- **AI 可用性闸门（check_ai / AiGate）**：`services/llm.check_ai(db)` 的产出——
  「ai_enabled + 零激活」两条件判定与规范文案的单源。reason 域 {"disabled",
  "no_model"}；响应机制（SSE 帧 / HTTPException / 静默跳过 / 渠道 hint）是各
  调用方的合法差异，不属闸门。纯模型探测（不判 ai_enabled）不是闸门，别混用。
- **规范行（canonical row）/ 行口径编解码（row_codec）**：`services/row_codec.py`
  定义的同步域唯一行形态——datetime 族 isoformat 字符串 / JSON 列对象 /
  非空布尔 None→False / 列集过滤 / pk 规范序 / 冻结 sha1 字节形态（I1-I6
  不变量，docstring 可执行对照 test_row_codec.py）。`writable_row` 产物只可
  即时喂 execute（含 null() 构造）。策略（SYNC_TABLES / NATURAL_KEYS / 合并
  真值表 / 写库编排）住 sync_engine，不属编解码——策略变更与口径变更的速率
  和失败形态不同。
- **SSE 运行时（sse_kit）**：`services/sse_kit.py`——连接生命周期的 seam：
  帧（sse_frame/CONNECTED/PING）、订阅流（subscribe_stream）、线程桥
  （StreamDone/StreamFailure 信封 + deliver + stream_worker）、强引用池
  （spawn）。kit 不懂业务帧语义、不做错误翻译（降级矩阵是各端点职责）。
  前端镜像：`src/lib/sse.ts streamSsePost`（POST 分帧单源，刻意无重连——
  请求作用域流重发会重复落用户消息）。
- **共享工具面（agents/common）**：`agents/common.py`——子图与主图节点的
  公共库（时间文本解析 / 标题归一相似 / 草案钳制 / 问询文案 / emitter /
  排期钳制常量 / bump_day_load）。nodes.py 的同名下划线名是兼容锚点，
  新代码一律直连 common。
- **排期缓冲口径（engine 常量单源）**：`agents/engine.py` 顶部四常量——
  TAIL_BUFFER_MIN（决策层批内虚拟延长）/ CHAIN_TAIL_BUFFER_MIN（长会链尾/
  差旅落地）/ MEETING_TAIL_MIN / MEETING_HEAD_MIN（单场会议前后，会前与
  前端虚拟块同口径）。改值 = 排期行为面变化，须评估全入口。

## 2026-11-18 第二轮增补

- **桌面轮次编排（stream_turn_events）**：`chat_turn.stream_turn_events(message,
  graph)`——桌面端对话轮次的 SSE 事件编排（轮次锁/信封消费/错误翻译/压缩调度）。
  graph 由 router 层加载传入（`ai_coach._load_graph` 测试锚点）；帧序契约由语句
  顺序结构性保证。远程渠道（chat_channels.handle_incoming）是 invoke 非流式
  形态，与桌面流式编排保持各自。
- **同步域写事务（writing）**：`sync_engine.writing(db)`——PRAGMA defer FK +
  登记式删除 + 退出逆拓扑（子先父后）统一执行 + commit/rollback 单源。消费方：
  run_sync 阶段 2 / apply_merge；`_write_local` 内保留直调兜底 PRAGMA。
- **任务数据 store（taskStore）**：`src/lib/taskStore.ts`——tasks/projects/
  loadedFromDay 的两窗单源与统一写命令入口（每 WebView 窗口一个模块实例，
  跨窗一致性靠内嵌 notifyPeer）。对外暴露高语义写命令（创建、排期、字段编辑、
  按作用域删除、智能排期、项目增删改星标），内部收口项目名↔ID 映射派生、
  完整创建负载组装、重复系列 `this`/`following` 写库成功后广播 `reload` 的
  严格时序、失败回滚重载恢复，并经 `TaskStorePort`（HTTP + 跨窗通知 / 内存
  替身）支持无 React 直测；原浅层 `taskWrites.ts` 纯变换已吸收进 store。
- **找槽单源（candidate_slots）**：`services/tasks.py`——suggest_slot 是
  candidate_slots(k=1) 薄包装（无 anchor/allowed 维度严格等价，对拍用例锁定）；
  finder 的十约束组装在 `agents/scheduler/finder.pick_candidate`（原内嵌闭包
  提升的具名函数）。

## 前端

- **展示层冻结线（presentation freeze line）**：UI 统一美化与性能优化工程
  （2026-12-07 起）的验收标尺——「数据与行为的可观察结果不变，展示层自由」。
  冻结面：组件 props 契约、state 形状与放置、hooks 调用与顺序、事件处理器
  语义、API 调用与数据处理、SSE 消费逻辑、taskStore 数据层。自由面：
  className 与样式、DOM 结构、CSS 文件组织、动画、纯展示组件的拆分/合并
  （被拆方对外 props 契约不变）。灰区（条件渲染重组、受控表单结构改动、
  语义标签替换）须逐例过审后方可动。

## 2026-12-08 统计域增补

- **复盘引导会话（review session）**：统计问答面板 `mode=review` 的会话
  形态——AI 按三步框架（最满意 → 最大卡点 → 下期改进）逐项引导反思，
  总结轮产出沉淀候选、用户确认后落 Tier 2（source=stats_chat）。触发与
  退出是前端会话态；后端只认 mode 参数追加引导指令，无轮次状态机。用户
  嘴里的「复盘」默认指它，勿与「周期复盘报告」混称。
- **周期复盘报告（StatsReport）**：周/月锚定周期的 AI 报告留档（手动生成
  或周日晚自动），带建议打卡清单（advice_items 四态）与成长对比；统计页
  「周期复盘」区块展示的是它——结构化留档产物，非对话过程。
- **复盘上下文（build_review_context）**：名字带「复盘」但与复盘引导会话
  无关——洞察/报告/问答三调用点共用的注入构建器（画像/分位基线/上期
  报告结论/偏差聚类/行为模式），统计域 LLM 注入的单源。

## 2026-12-11 任务拆解域增补

- **清单子项（Subtask）**：附属于单个任务内部的轻步骤勾选条，无独立排期、
  不上日历时间轴。_Avoid_: 可排期子任务、拆解子任务。
- **长任务（Long Task）**：预计耗时严格超过 2 小时（`> 120` 分钟）且非会议、
  非全天、非重复的单次任务，自动触发主动**任务拆解**提醒。_Avoid_: 高难任务、大日程。
- **任务拆解（Task Split）**：将一个大任务分解并**替换**为多个独立可排期任务的
  过程；采纳后原任务退场，不再留在日历或收件箱中。_Avoid_: 追加子任务、父子任务组。
- **拆解任务块（Split Task）**：经**任务拆解**生成的独立可排期任务，继承原任务
  的归属与优先级并保留替换溯源，本身是一等日程实体。_Avoid_: 子任务、清单子项。

## 2026-12-21 第三轮深化增补

- **高可信采集直通（apply_trusted_direct / TrustedDirectResult）**：
  `services/data_ingest.apply_trusted_direct`——对话采集与定时工作流共用的单一
  直通落库命令，内部私有 `_split_trusted_direct` 按「源 `trusted` ∧ 台账
  `domain ∈ {todo, calendar}`」分桶。对外收口日程整批原子落库（`ValueError`
  整批回退、成功统一写 `auto=True` 与 `from_ingest=True` 元数据）、待办逐条
  落库（单条失败仅该条回退）、已采纳草案登记、采集台账标记与剩余草案
  `task_id` 去重规范化，调用方仅保留各自的通知传输差异（SSE `applied` 帧 vs
  工作流 `ingest` 广播）。
- **渠道适配器（ChannelAdapter / InboundEvent）**：
  `services/channel_adapters/base.py` 定义的聊天通讯渠道 **seam**——将飞书、
  钉钉、企微、微信四个生产平台的连接探测（`probe`）、长连接/长轮询工作线程
  （`start_worker`）、主动推送（`push`）与运行态重置（`reset_state`）封装进
  独立 adapter。平台专有状态（停止事件、前次连接、扫码票据、会话令牌）全部
  收归 adapter 内部；协调器 `services/chat_channels.ChannelCoordinator` 仅负责
  目录与配置持久化、epoch 守卫、入站公共握手（`dispatch_inbound`：epoch 拦截
  → 幂等去重 → 非文本提示 → 目标缓存 → 投递轮次）与推送分发，支持通过内存
  `FakeChannelAdapter` 零全局 monkeypatch 直测。
- **草案与幽灵块 store（proposalStore）**：`src/lib/proposalStore.ts`——
  待审草案列表、激活幽灵预览块（含任务拆解替换目标标识）、批量确认草案与派生
  数据源待审计数（`dsPendingCount`）的唯一数据源。合并原顶层、主对话面板、
  数据源页三路并行草案拉取为单一受代数防抖保护的刷新通道（`refreshProposals`），
  内部收口 409 冲突自动刷新对齐、部分结算防回退、任务拆解草案被忽略/替换时的
  幽灵块平滑交接，以及卡片确认与 SSE `applied` 双路径共用的拆解采纳回执计算
  （`computeSplitAdoptReceipt`）。通过 `ProposalStorePort` 支持内存替身直测。
- **聊天流式缓冲控制器（chatStreamController）**：`src/lib/chatStreamController.ts`——
  主对话面板（`CopilotPanel`）与统计问答面板（`StatsChatPanel`）共用的进程内
  控制器，统一动画帧增量合并（`createChatStreamBuffer`）、主动中止留字并阻断
  滞后帧、错误轮标记与「结束后是否重拉历史」的单一判定（`markErrored` /
  `shouldReloadHistory`：主动停止轮与错误轮都不重拉，保留本地气泡；目前由
  `CopilotPanel` 消费，`StatsChatPanel` 无历史重拉、暂以本地 `hadError` 跟踪同一
  概念）、错误重试定位（`findRetryUserContent`）与 O(n) 单遍自然日分隔线标注
  （`annotateDayDividers`）。模型就绪态由 `App.tsx` 顶层单源拉取并下传。
- **错误轮**：对话发送以 SSE `error` 帧（闸门 / `agent_error`）或网络层失败收尾的
  轮次。与 AI 可用性闸门正交：闸门是一种错误轮的来源。错误轮服务端不落 assistant
  行（闸门轮次连 user 行也不落），故面板不得以服务端历史整组替换本地消息。
- **历史耗时参考（Estimate Hint）**：基于近 90 天同类已完成任务实际耗时统计得出的
  均值建议（需样本 ≥ 2），用于辅助用户补全未填估时或校准偏差较大的估时；纯确定性
  统计，不依赖 AI 推理。_Avoid_: AI 建议耗时、AI 预估、智能估时。
