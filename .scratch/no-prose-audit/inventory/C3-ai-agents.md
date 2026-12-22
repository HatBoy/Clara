# C3-ai-agents 盘点

## docs/ai-agents.md（98348）

| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1-3 | 标题+依据 PRD v2.2 手写/配套分工 | D3 | PRD v2.2 为归档蓝图；L5 自述手写区也全由 AI 编写，分工前提已废 | 删，留一句定位 | 472 |
| 2 | L5 | 现状 2026-10-16 pytest 568 | D3 | 日期叙事+用例计数（现 2027 例） | 删 | 482 |
| 3 | L6 | 2026-10-20 六批落地 pytest 756 | D3 | 日期叙事+计数 | 删 | 446 |
| 4 | L7 | 2026-10-21 复查五批修复 pytest 772 | D3 | 日期叙事+计数 | 删 | 370 |
| 5 | L11-14 | 分工总览表头 | D1 | — | 随表删 | 66 |
| 6 | L15 | state.py 手写 TypedDict | D1 | state.py:18 为 MessagesState 子类；「手写」归属已废 | 删 | 74 |
| 7 | L16-18 | graph.py / briefs.py / task_split 行 | D1 | graph.py:53-58 重导出；briefs.py 五入口属实 | 删（文件头已自述） | 644 |
| 8 | L19 | nodes.py 五角色节点函数 | D5 | nodes.py:215-894 仅 confirm_shortcut/center_router/qa_answerer/smalltalk_node/minutes_extractor/delete_confirmer/settings_handler；无强度标注/日程规划/任务教练/代理分配 | 删 | 137 |
| 9 | L20-23 | prompts/reflection/llm/三表 CRUD 行 | D1 | 属实 | 删 | 543 |
| 10 | L24 | ai_coach.py SSE 壳 P0 先整段返回 | D5 | chat_turn.py:450 graph().stream(stream_mode=[custom,values])；ai-pipeline.md:86 | 删 | 109 |
| 11 | L25-27 | 工作流骨架/前端/测试替身 行 | D1 | 属实 | 删 | 353 |
| 12 | L29 | 原则：推理逻辑 vs 管道 | K | 分工判据，不可机械编码 | 保留（去「手写」措辞） | 125 |
| 13 | L31 | 文件按职责切；共享物三不复制；文件名被动态 import 钉死 | K | workflows.py:917/1197 _load_agent(agents.graph / agents.reflection) 属实；设计理由 | 保留 | 909 |
| 14 | L37-41 | 2.1 标题/学习点/State 字段建议 | D3 | 练习口吻 | 删 | 271 |
| 15 | L43-56 | State 字段表 12 行 | D5 | state.py:19-38 无 intensity_tag；schedule_context 为 dict 非 list[dict]；preflight 生产者为 strategist；缺 core_memory/pending/active_split/applied_plan/question_plan/resolved_proposal/bulk/minutes_meta/split_proposal 九键 | 删，改为指向 state.py | 1202 |
| 16 | L58 | 进阶练习 Annotated reducer P0 不必用 | D5 | state.py:18 class AgentState(MessagesState) 已带 messages reducer | 删 | 104 |
| 17 | L60-64 | 2.2 学习点+已落地图结构六分支 | D5 | graph.py:842-859 _INTENT_EDGES 八分支（+settings/minutes）；graph.py:963 START→confirm_shortcut 首跳 | 删 | 251 |
| 18 | L66-73 | ASCII 图（六分支/旧节点） | D5 | graph.py:951-965 节点清单无 intensity_tagger/schedule_planner/task_coach | 删，以 graph.py 模块头 ASCII 图为单源 | 809 |
| 19 | L75 | _route_by_intent 非法兜底 smalltalk | D2 | test_agents_nodes.py:353 assert _route_by_intent(bogus)==smalltalk_node | 删 | 157 |
| 20 | L76 | LLM 调用数 schedule 3/qa 2…超 PRD 口径 | D3 | 2026-10-20 起口径；调用数可从代码数出；PRD 差异已登记 tech-debt | 删 | 288 |
| 21 | L78 | 入口契约：ai_coach 以 graph.invoke 驱动 | D5 | chat_turn.py:450 .stream(state, stream_mode=[custom,values])；token 流式 2026-10-16 起（nodes.py:648） | 改为一句：build_graph 由 chat_turn.load_graph 加载 | 214 |
| 22 | L80 | 速查原则：先问触发器是谁 | K | 判断方法（chat 入口才进主图/定时走独立入口/规则层不进认知区） | 保留 | 214 |
| 23 | L82-110 | 速查代码块（分支路径） | D5 | schedule 分支仍写 intensity_tagger→schedule_planner（已迁 agents/scheduler，graph.py:844-846）；缺 confirm_shortcut 首跳 | 删 | 2438 |
| 24 | L112-118 | 功能→路径表前 5 行 | D1 | 属实 | 删 | 582 |
| 25 | L119-120 | minutes / task_split 预路由两行 | D1 | graph.py:856-858；nodes.py:187；task_split 属实 | 删 | 544 |
| 26 | L121-124 | run_preflight 独立管道等 4 行 | D1 | 属实 | 删 | 419 |
| 27 | L126-128 | 2.3 五角色节点函数标题+学习点 | D5 | nodes.py 仅 7 个节点函数，无「五角色」 | 删 | 197 |
| 28 | L130 | 统一签名+qa/smalltalk 流式 _delta_emitter | D1 | nodes.py:66,648,725 属实；invoke 下 no-op 有测 test_agents_nodes.py:801 | 删 | 638 |
| 29 | L132-133 | 节点表头 | D1 | — | 随表删 | 103 |
| 30 | L134 | center_router 行（预路由/历史注入） | D1 | nodes.py:306；正则 nodes.py:149-188 属实；主体为机制复述+日期 | 删；预路由设计理由（堵误判 smalltalk 谎报通路）并入 K | 1811 |
| 31 | L135 | intensity_tagger 行 | D5 | nodes.py 无此函数；graph.py:951-961 无此节点 | 删 | 352 |
| 32 | L136 | schedule_planner 行 | D5 | 已迁 agents/scheduler/（graph.py:844-846 注释自述「旧 schedule_planner 单节点整链迁入」） | 删 | 2313 |
| 33 | L137 | qa_answerer 行 | D1 | nodes.py:566 属实 | 删 | 922 |
| 34 | L138 | task_coach 行 | D5 | nodes.py 无 task_coach；build_coach_brief 全 backend 0 命中；coach→strategist（graph.py:848-850） | 删 | 1224 |
| 35 | L139 | smalltalk_node 行 | D1 | nodes.py:655 属实；含措辞防线理由 | 理由（禁内部限制外泄致三连死循环）留 K 一句，余删 | 1061 |
| 36 | L140 | delete_confirmer 行 | D1 | nodes.py:806 属实 | 删 | 255 |
| 37 | L141 | dispatcher 未实现 | D5 | agents/strategist/dispatcher.py 存在（strategist/__init__.py:42） | 删 | 129 |
| 38 | L143 | 命名对照 2026-10-12 | D3 | 旧名仅存 git 历史 | 删 | 382 |
| 39 | L145 | task_coach 三触发器 | D5 | task_coach/build_coach_brief 已退役（本文 L228/L231 自述 coach_system_prompt 删除） | 删 | 904 |
| 40 | L147-154 | 秘书视野注入表 | D1 | 列「chat task_coach」已失效（局部 D5）；余可从 intake/context_fetcher 读出 | 删 | 576 |
| 41 | L156 | 写库红线：节点不写库，落库经前端 Apply→update_task | D2 | 已被 `backend/tests/test_architecture_boundaries.py::test_agents_read_data_via_services_only` 强制（AST 扫 db/session.add/commit/delete/query + 棘轮允许清单）；该文件 2026-12-22 00:18 由并行会话新建、当前 untracked 未提交。注意允许清单暴露存量债：reflection.py 9 处/graph.py 4/arbiter.py 3/profiler.py 1 直接写库或查询——「一律不写库」与代码不符（局部 D5） | 测试落地后删规则文字，只留「落库经前端 Apply→update_task」契约一句 | 290 |
| 42 | L158 | 2.3b 标题（2026-10-20） | D3 | 日期标题 | 去日期 | 157 |
| 43 | L160 | 用户定案：统一引擎/批量退役/工时预算/偏好硬闸 | K | 产品决策与真机教训（无预算堆满今天；三闸宁漏勿误） | 保留 | 1648 |
| 44 | L162-179 | plan_slots/auto_schedule_run 代码块 | D1 | engine.py:58-64 签名多 day_high_count（文档滞后） | 删，指向 engine.py | 1245 |
| 45 | L181-184 | 入口表 | D1 | 属实 | 删 | 434 |
| 46 | L186-189 | 2.3c 标题+五节点管道 | D1 | scheduler/__init__.py:43-54 属实 | 留一行节点序 | 341 |
| 47 | L191 | intake 节点 | D1 | 属实；含日期叙事 | 删 | 749 |
| 48 | L192 | profiler 节点 | D1 | 属实；含「快照透传 memory_rules」坑 | 坑留 K 一句，余删 | 1986 |
| 49 | L193 | 条件边三岔 | D1 | scheduler/__init__.py:51 | 删 | 154 |
| 50 | L194 | context 节点 | D1 | 属实 | 删 | 474 |
| 51 | L195 | finder 十道硬约束 | D1 | finder.py:52 FREQ_GUARD_DAYS 属实 | 删，指向 finder.py | 1071 |
| 52 | L196 | adjudicator 节点 | D1 | 属实；含 Bug#5 修复叙事 | 删 | 1184 |
| 53 | L198 | SchedulerState 规格键 | D1 | scheduler/state.py | 删 | 387 |
| 54 | L200 | 问询 kind 域/clash_titles/displace 出口 | D1 | 属实 | 删 | 923 |
| 55 | L202-205 | 2.3d 标题+四节点管道 | D1 | strategist/__init__.py:38-47 属实 | 留一行节点序 | 334 |
| 56 | L207 | classifier 五步短路栈 | D1 | classifier.py:145-152 upsert 属实 | 删 | 785 |
| 57 | L208 | context_fetcher 取数矩阵 | D1 | context_fetcher.py:57-67,81 属实；含日期叙事 | 删 | 1711 |
| 58 | L209 | brain 节点 | D1 | 属实 | 删 | 549 |
| 59 | L210 | dispatcher 三流向；不级联 scheduler | K | 「LLM 不叠加，用户拍板」为产品取舍；余为复述 | 取舍一句留 K，余删 | 1129 |
| 60 | L212 | StrategistState 键 | D1 | strategist/state.py | 删 | 335 |
| 61 | L214 | 内部 kind 域/origin 派生键 | D1 | ai_data.active_pending 可读出 | 删 | 667 |
| 62 | L216 | cron 收编；问询行锚点优先 | K | 坑：挂 preflight 行顶替 active_pending 锚点致问询失活；tests 未锁定 | 保留 | 593 |
| 63 | L218 | LLM 调用数预算 | D1 | 可数 | 删 | 179 |
| 64 | L220 | 两条记忆产出链并存；统计域只产 Tier 2 | K | 用户拍板口径；「事实无冲突消解语义不经 arbiter」为设计理由 | 保留 | 1024 |
| 65 | L222-226 | 2.4 标题/学习点/已落地清单 | D3 | 练习口吻 | 删 | 274 |
| 66 | L228 | 提示词常量清单（含 PLANNER_PROMPT） | D5 | prompts.py 无 PLANNER_PROMPT（scheduler/prompts.py:17 PROFILER_PROMPT；全库 grep 仅注释命中）；漏 MINUTES/SETTINGS/HEARTBEAT_ADVICE/BRIEF/PREP/HARDTASK | 删清单；ROUTER 规则扩写理由精简留 K | 1271 |
| 67 | L229 | REFLECT/RESOLVE | D1 | prompts.py:273,294 | 删 | 80 |
| 68 | L230 | 私人秘书化批 3 提示词重写 | D3 | 批次叙事 | 删 | 747 |
| 69 | L231 | 教练提示词已迁出 | D3 | 批次叙事（同时是 L138/L145 过时的证据） | 删 | 285 |
| 70 | L232 | REFLECT/RESOLVE 对话学习 | D3 | 批次叙事 | 删 | 467 |
| 71 | L233-237 | SOURCE_DIGEST…assemble_system_prompt 六条 | D1 | prompts.py:316-369 属实（assemble_system_prompt 现多 core_rules 参数） | 删 | 780 |
| 72 | L238 | 人格区六则/风格四档/personality_rules | D4 | ai-pipeline.md:63「个性化人格注入」同内容；矩阵测试 test_agents_nodes.py:1861 | 删，指向 ai-pipeline | 1201 |
| 73 | L240 | 记忆注入双通道+置信分级格式 | K | 组装约定（JSON 节点显式键 vs 自然语言节点 system 尾部）；ai_data.py:88 rule_label；ai-pipeline.md:39 部分重复 | 保留约定一句 | 574 |
| 74 | L242-244 | 2.5 标题（练习重点）+学习点 | D3 | 练习口吻 | 删 | 254 |
| 75 | L246 | 入口契约 run_reflection 签名 | D1 | reflection.py:322 属实；ReflectionReport 字段为超集（reflection.py:90-108） | 删 | 297 |
| 76 | L248 | 已落地执行链 intro | D3 | 批次叙事 | 删 | 133 |
| 77 | L250 | 步 0 规则库维护 | D1 | ai_data.py:499；reflection.py:122 | 删 | 580 |
| 78 | L251 | 步 0.5 三清 | D1 | ai_data.py:218/232；episodic.py:160 | 删 | 266 |
| 79 | L252 | 步 1 行为归纳三信号 | D1 | reflection.py:155；含 clamp 理由 | 理由一句（顺口一说≠稳定习惯）留 K，余删 | 1113 |
| 80 | L253 | 步 2 冲突消解/让位硬闸/例外开放必合并 | K | 判断依据：只有用户明示信号配动 user_manual；例外开放 keep 丢语义/new 裸矛盾；硬闸已有测 test_reflection.py:417、test_arbiter.py、test_qa_real_llm.py:328 | 保留（去批次编号） | 1705 |
| 81 | L254 | 步 3 落库/印证演化 | D1 | reflection.py:252 | 删 | 461 |
| 82 | L255-258 | 2026-12-11 双轨调优三段 | D3 | 日期批次叙事（事实可在 engine/preference_slots/reflection 读出） | 删，tech-debt 已登记 | 1734 |
| 83 | L260 | 纪律：解析失败整批丢弃；modified 偏离不可得 | D2 | test_reflection.py:220,228 垃圾零落库 | 原则一句留 K，余删 | 323 |
| 84 | L264-266 | 三 标题（2026-10-11 升级） | D3 | 日期标题 | 去日期 | 125 |
| 85 | L268-281 | init_llm 代码块上半 | D1 | llm.py:344-351 属实；ai-pipeline.md:25 同内容 | 删，指向 ai-pipeline §2 | 851 |
| 86 | L282-285 | timeout 不暴露：固定 120s 常量 | D5 | llm.py:55 _SMALL_CALL_TIMEOUT_S=45.0；llm.py:328-332 _timeout_for ≤200 tokens 45s；ai-pipeline.md:30 | 删 | 382 |
| 87 | L286-305 | init_llm 注释+call_llm 代码块 | D1 | llm.py:507-512 签名含 retry 属实；ai-pipeline.md:26 同内容 | 删，指向 ai-pipeline §2 | 1413 |
| 88 | L307-311 | 3.2 services 函数清单 | D1 | tasks.py:172/316、settings.py:105、model_providers.py:125、ai_data.py:319-739 全部属实 | 删 | 489 |
| 89 | L313-319 | 六个入口前 5 条 | D1 | briefs.py:77/209/333、graph.py:633 属实（run_* 定义在 briefs.py，graph 仅重导出） | 删 | 673 |
| 90 | L320 | run_hard_task 高难协助流入口 | D5 | scheduled-jobs.md:43-44：hardtask 已收编 task_split.build_split_plan，run_hard_task 仅余 15m 破冰 | 删 | 190 |
| 91 | L321 | run_custom_brief | D1 | briefs.py:521 | 删 | 165 |
| 92 | L325-329 | 落地实录引语（commit 哈希）+每步四问 | D3 | 实施史；分档为施工脚手架（memory：transition-score-scaffolding） | 删 | 734 |
| 93 | L331-335 | 4.0 开工第一天 | D4 | AGENTS.md「日常开发调试」同内容 | 删 | 332 |
| 94 | L337-342 | 4.1 第 1 步 60 分档 | D3 | 实施史；验证命令重复 L619 | 删 | 551 |
| 95 | L344-349 | 4.2 第 2 步 | D3 | 实施史；引用的 test_chat_not_ready_with_real_stub 已改名（test_ai_coach.py:128） | 删 | 700 |
| 96 | L351-356 | 4.3 第 3 步 三分类 | D3 | 实施史；三分类已过时（nodes.py:78 七分类） | 删 | 618 |
| 97 | L358-363 | 4.4 第 4 步 排子链 | D3 | 实施史；intensity_tagger/schedule_planner 已退役 | 删 | 1294 |
| 98 | L365-370 | 4.5 第 5 步 run_preflight | D3 | 实施史；build_coach_brief 已不存在 | 删 | 824 |
| 99 | L372-377 | 4.6 第 6 步 run_reflection | D3 | 判据已由 test_reflection.py:202-240 锁定 | 删 | 723 |
| 100 | L379-381 | 顺序硬逻辑+配套到位时点 | D3 | 实施史 | 删 | 332 |
| 101 | L385-386 | 五 标题 | D3 | — | 保留标题 | 53 |
| 102 | L387 | 节点读数据调 services，禁摸 ORM/禁 import router | D2 | 已被 `backend/tests/test_architecture_boundaries.py::test_agents_read_data_via_services_only`（L44-58：import routers / sqlalchemy 查询构造 / db·session 方法）强制，存量违规走 AGENTS_QUERY_DEBT 棘轮；文件为并行会话 2026-12-22 00:18 新建、untracked 未提交——若该测试最终未入库则回落 H（难度 易） | 测试提交后删本条 | 113 |
| 103 | L388 | P0 节点不写库 | D2 | 同上（SESSION_METHODS 含 add/delete/commit/flush）；棘轮允许清单 reflection.py 9 处写库=规则与代码不符（局部 D5） | 测试提交后删本条 | 87 |
| 104 | L389 | 提示词只在 prompts.py | H | 无强制；且 scheduler/prompts.py、strategist/prompts.py 已是合法第二三处→规则本身过时 | 改写为「只在 */prompts.py」+扫描测试（难度 中） | 67 |
| 105 | L390 | LLM 调用线程隔离铁律 | K | 约定（同步节点由 LangGraph 扔 executor） | 保留 | 99 |
| 106 | L391 | 零激活 NoActiveModelError 上抛 | D2 | test_llm.py 零激活用例；test_ai_coach.py:117 no_model 引导事件 | 删 | 76 |
| 107 | L393 | 常见坑清单 intro | R | — | 保留标题 | 65 |
| 108 | L395 | 坑1 naive 本地时间无时区后缀 | H | tests 无 draft_plan.start tzinfo 断言；理由（draftToGhost 只认 naive）为 K | 新增 scheduler 出口 naive 断言（难度 易） | 154 |
| 109 | L396 | 坑2 json_mode 三层防御 | D2 | parsing.py:22 loads_obj；test_agents_nodes.py/test_llm.py <think> 用例 | 删 | 481 |
| 110 | L397 | 坑3 token 预算分工 ContextOverflowError 前置 | D2 | test_llm.py:148 test_call_llm_context_overflow_blocks_request | 删 | 242 |
| 111 | L398 | 坑4 task_id 幻觉：prompt 给真实 id 清单 | K | 提示词工程守卫（部分白名单测试覆盖，未逐一核实） | 保留一句 | 112 |
| 112 | L399 | 坑5 两会话陷阱 | K | 测试排障经验（agents_practice.py:20 同记） | 保留 | 186 |
| 113 | L400 | 坑6 意图兜底 | D2 | test_agents_nodes.py:353 | 删 | 132 |
| 114 | L401 | 坑7 晨间空消息 | D2 | test_workflows.py:559 消息落库断言；test_run_preflight.py:91 零任务兜底 | 删 | 196 |
| 115 | L402 | 坑8 测试基线三处耦合点 | D3 | 已完成事项 | 删 | 116 |
| 116 | L403 | 坑9 同步铁律/提示词不散落 | D4 | 重复 L389/L390 | 删 | 131 |
| 117 | L404 | 坑10 不预写：dispatcher/心跳文案/token 流式/ReAct | D5 | HEARTBEAT_ADVICE_PROMPT（prompts.py:164）、token 流式（nodes.py:648）、strategist dispatcher 均已落地；仅补采 ReAct 未做 | 删或只留 ReAct 一句 | 147 |
| 118 | L408-410 | 六 标题（2026-09-20 落地版 pytest 397） | D3 | 日期+计数 | 去日期计数 | 343 |
| 119 | L412-422 | 6.1 build_initial_state 位置与三键 | D5 | 实际在 services/chat_turn.py:33（2026-10-23 下沉）；返回五键含 core_memory/active_split（chat_turn.py:43-49） | 改写为指向 chat_turn | 392 |
| 120 | L424 | 注入序/pending 快照/injected_rules/双段分档 | D1 | ai_data.py:104-171 属实（60 条/4500 字符 ai_data.py:145）；AGENTS.md 索引误指本节为「记忆系统 §6.1」 | 精简为契约要点；修正 AGENTS.md 索引指向 §2.5 | 1984 |
| 121 | L426-428 | 6.2 标题「壳消费九个键」 | D5 | 表内 11 行（L432-442）；finalize_turn 另消费 intent/minutes_meta（chat_turn.py:81,263）；L103 又称「六键」 | 改为「以 chat_turn.finalize_turn 为准」 | 258 |
| 122 | L430-435 | resolved_proposal/question_plan/applied_plan/final_reply 行 | D1 | ai-pipeline.md:93 声明本节为单一事实源；applied 降级有测 test_ai_coach.py:711 | 保留（契约单源） | 1321 |
| 123 | L436-440 | draft_plan/preflight/inbox_items/delete_plan/evidence 行 | D1 | 属实 | 保留（契约单源） | 808 |
| 124 | L441-442 | bulk / split_proposal 行 | D1 | chat_turn.py:82,242 属实 | 保留（契约单源） | 1104 |
| 125 | L444 | 采集轮口径 | D4 | datasource.md:18 from_ingest 标记同内容 | 删，指向 datasource.md | 541 |
| 126 | L446 | 对话轮结算补账（declined→rejected） | K | 坑：outcome 超 Literal 炸 GET /proposals 500 | 保留一句 | 512 |
| 127 | L448 | 精力峰谷注入 | D1 | stats.py:1628 energy_peak_low | 删 | 346 |
| 128 | L450 | settings 分支只出 final_reply | D4 | ai-pipeline.md:65「对话设置通路」 | 删 | 326 |
| 129 | L452-478 | draft_plan 条目 schema 代码块 | D1 | common.py:85 clean_draft_entry；含 origin 三值语义 | 保留（契约单源），去日期注释 | 2097 |
| 130 | L480 | 输入侧注入键 weather | D1 | ai-pipeline.md:48 同内容 | 删 | 466 |
| 131 | L482-504 | pending 生命周期代码块 | K | 会话记忆语义设计（活跃判定/消费/顶替/超期）；active_pending 有测 test_ai_data.py | 保留（契约单源） | 1806 |
| 132 | L506 | GET /proposals question 行前端跳过 | D1 | — | 删 | 225 |
| 133 | L508-511 | 6.3 标题+build_graph 签名 | D1 | graph.py:937 属实；「graph().invoke」注释过时（stream） | 保留签名，去 invoke 注释 | 71 |
| 134 | L512-517 | run_preflight 签名与注释 | D5 | 「高优筛选 priority≤2 回退全量」已退役（L216 自述）；「核心复用 nodes.build_coach_brief」不存在；定义在 briefs.py:77 | 改写 | 587 |
| 135 | L518-528 | run_ingest/run_reflection 签名 | D1 | graph.py:633；reflection.py:322 属实 | 保留 | 690 |
| 136 | L530 | 落地进展 2026-10-16 全量落地 | D3 | checkpointer ValueError 哨兵有测 test_run_ingest.py:428 | 删 | 694 |
| 137 | L532-534 | 6.4 SSE 事件协议 | D5 | 缺 status 帧（chat_turn.py:417；ai-pipeline.md:86 九挂点）；其余属实 | 补 status 帧 | 1431 |
| 138 | L536-565 | 6.5 ai_data 精确签名 | D4 | ai-pipeline.md:35-46 同内容且更新 | 删，指向 ai-pipeline | 1912 |
| 139 | L567-581 | tasks.py 排期配套签名 | D1 | tasks.py:1293/1140/1208/1092 属实 | 删 | 1201 |
| 140 | L583-602 | 对话滚动上下文签名 | D4 | ai-pipeline.md:50-57 同内容 | 删 | 1841 |
| 141 | L604 | init_llm/call_llm 见 §3.1 | D1 | 指针 | 删 | 138 |
| 142 | L606-615 | 6.6 practice 自测模板+pytest 收集规则 | R | 文件存在；「基线恒 310 passed」过时（D3）；显式路径跳过收集规则是坑（K） | 留收集规则一句，余删 | 1059 |
| 143 | L617 | agents_practice_graph.py 参考实现 | R | 文件存在 | 删或留一行指针 | 700 |
| 144 | L619 | 第 1 步验证命令 | D4 | 重复 L340 | 删 | 178 |
| 145 | L621-630 | 6.7 测试基线联动表 | D3 | 落地批次叙事；测试名均存在 | 删 | 1260 |
| 146 | L632-659 | 6.8 对话滚动上下文 | D4 | ai-pipeline.md:50-61 同内容 | 删，指向 ai-pipeline | 2460 |
| 147 | L661 | 新增测试文件列表 | D1 | 四文件存在 | 删 | 285 |
| 148 | L665-667 | 七 标题+功能切片/认知角色原则 | K | 设计原则 | 保留 | 209 |
| 149 | L669 | 数据接入：采集在 services 提炼在 agents | K | 边界理由（MCP async 桥接复杂度不进 agents） | 保留 | 563 |
| 150 | L670 | 记忆画像没有画像智能体 | K | 架构判断 | 保留 | 225 |
| 151 | L671 | 辅导场景分工+evidence 六溯源键专用 | K | evidence 语义专用是设计规则；task_coach/schedule_planner 名已过时（局部 D5） | 保留 evidence 规则，去过时节点名 | 549 |
| 152 | L672 | 一功能一智能体是反模式 | K | 设计原则 | 保留 | 276 |
| 153 | L674-675 | 本周例外 | D1 | pause_until（models.py:715；ai_data.py:96/450/514；MemorySettings.tsx:455-477）；有测 test_module04_memory_strategy.py:82、test_time_strategy.py:36；章节错挂 §七 下 | 删或迁记忆文档 | 384 |
| 154 | L677-678 | 任务拆解四入口收口 | D4 | ADR-0002；scheduled-jobs.md:43-46 同内容 | 删，指向 ADR | 655 |
| 155 | L679-682 | 保序排期/预路由/锚点/免惩罚 | D1 | task_split.py；chat_turn.py:69-72；ai_data.py:260 | 删，指向代码/ADR | 1460 |

### 小结：各类字节分布、可删字节估计、须保留字节估计

- 文件总字节 98348；表内覆盖 98194（差额为分隔线 `---` 与纯空行）。
- 字节分布：D1 41847；D2 2097；D3 15129；D4 9577；D5 15041；H 221；K 12458；R 1824；合计 98194。
- 可删字节估计（建议动作含「删」的行）：74157（D1+D2+D3+D4+D5；含 #41/#102/#103 共 490B——其 D2 依赖并行会话新建且尚未提交的 test_architecture_boundaries.py，若未入库则这 490B 回落 H）。
- 须保留字节估计（K + 契约单源 D1 + H + R）：24037；其中 K 12458、H 221、R 1824、契约 D1（§2.3c/§2.3d 节点序、§6.1 注入序、§6.2 表、draft_plan schema、§6.3 签名）8750。
- 保留部分仍可再压缩约 40-50%（去日期/批次编号/括号内修复叙事），目标文档体积约 20-25KB。
- 注：backend 代码注释大量引用本文档章节锚点（§五 坑②/两会话陷阱、§六/§6.1/§6.2/§6.3/§3.1/§二/§七，见 llm.py/chat_turn.py/reflection.py 等 docstring），重排章节须同步改锚点或保留编号。
- 盘点期间环境变化（非本会话所为）：git status 新增 ` M backend/routers/sync.py`、` M backend/services/sync_config.py`、` M eslint.config.js`、`?? backend/tests/test_architecture_boundaries.py`（00:18 新建）；后者已覆盖本文 #41/#102/#103 的分层规则，未覆盖 #104（提示词单源）与 #112（naive start）。
