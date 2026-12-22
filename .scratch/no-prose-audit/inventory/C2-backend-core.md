# C2-backend-core 盘点

> 字节按 UTF-8 估算（awk length 逐行求和≈文件大小）。D2 判定依据：backend/tests 100 个 test_*.py（1924 个 `def test_`），无任何架构分层扫描测试（grep `import ast|layering|分层` 零命中）；前端 tsc strict + ESLint stock + vitest src/lib/*.test.ts。

## docs/backend-core.md（23655）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1 标题 | 后端数据模型与服务（阶段一） | D5 | 标题仍称「阶段一」；models.py 已 26 张表（models.py:29-1057） | 改标题或并入 AGENTS.md 后端节 | 44 |
| 2 | L3-11 改动入口表 | main/config/database/models/schemas/routers/services/agents/tests 职责 | D1 | 目录职责可从代码直接读出；与 AGENTS.md「后端目录架构」重复（D4 成分） | 删，保留 AGENTS.md 目录树 | 640 |
| 3 | L13 | 分层红线见 ../CLAUDE.md；历史用例数量不作为当前基线 | D5 | CLAUDE.md 仅 `@AGENTS.md` 壳，红线正文在 AGENTS.md；后半句自我声明 | 改链 AGENTS.md 或删 | 173 |
| 4 | L15a | models.py「两表」Project/Task 全字段清单（UUID36/String(20)/String(30)/JSON…） | D1 | 字段类型直接读 models.py:29-140；「两表」框定过时（26 表） | 删字段清单；标题改「核心两张业务表」 | 1300 |
| 5 | L15b | all_day 2026-11-06 批 B / cancelled_dates 已废弃 2026-09-14 / parent_id 墓碑行 2026-09-14 / reschedule_count 2026-10-22 / done_at 2026-10-22 / ever_scheduled·deleted_at 2026-09-14 / created_at 2026-09-14 修正 | D3 | 全部为带日期演进标注 | 剥离日期，只留语义（见 #6） | 450 |
| 6 | L15c | start_time 空=未排期（收件箱↔日历分界）；all_day 占天不占时段、duration 不变式四处豁免、busy 按整天；cancelled_dates 废列保留原因（SQLite 删列 rebuild 表）；墓碑=parent_id+is_deleted 影子行；reschedule_count 只计实际挪动；ever_scheduled 置过不清回；created_at 必 Python 侧 naive 因 CURRENT_TIMESTAMP 是 UTC 与 now() 比对恒差时区 | K | 建模语义与「为什么」从代码看不出（UTC 时差坑、删列 rebuild 坑）；**H**：all_day 行 duration 恒空、created_at naive 可写测试 | 保留，精简措辞 | 1100 |
| 7 | L16a | TaskOut/ProjectOut/ProjectCreate/TaskUpdate/TaskCreate 字段与 validator 清单；长度约束；_RRULE_PATTERN；PRIORITY_INT | D1 | schemas.py 可直接读出 | 删 | 700 |
| 8 | L16b | parent_id 2026-09-17 增 / 写侧 2026-09-13 增 / TaskCreate 2026-09-14 增 / UNTIL 2026-09-14 增 / cancelled_dates 字段已删 2026-09-14 | D3 | 日期叙事 | 删 | 250 |
| 9 | L16c | Update 全字段 Optional，「显式 null=清空/键不出现=不动」靠 model_fields_set，service 用 exclude_unset 禁 exclude_none | D2 | 行为由 tests/test_tasks.py:232（note null 清空）/:254/:331（start null 联动清 end）/:342 强制；禁 exclude_none 本身无 AST 检查（**H** 易：services 内 grep exclude_none 需白名单 routers/ai_coach.py:261） | 一句话保留 + 可选 AST 规则 | 200 |
| 10 | L16d | 例外行经 PATCH 设 recurrence 422；priority INT↔字符串；start/end 过 _to_naive_local | D2 | test_tasks「例外行设 recurrence 422」「时区归一」用例 | 删 | 300 |
| 11 | L17a | Subtask 表列清单 + ix_subtasks_task_id | D1 | models.py:174 | 删 | 250 |
| 12 | L17b | 独立表而非 Task.parent_id 自引用（该列被墓碑/例外占用）；无软删列、父软删期间保留、purge 连带清孤儿；编辑=全量替换 | K | 建模取舍理由 | 保留 | 315 |
| 13 | L18a | list 三种互斥口径；unscheduled 排除 done 行（收件箱语义）而窗口查询保留 done 行（busy 防双订）；OR 谓词使 ix_tasks_start_time 无法范围扫（本机量级接受） | K | 语义分叉理由与索引取舍从代码看不出 | 保留 | 700 |
| 14 | L18b | 散布日期：「2026-09-14 增」「2026-09-14 审查修复」「2026-10-22 起」「2026-11-17 二轮批 1 起」「2026-09-13 增」等 | D3 | 全段约 20 处批次/审查修复标注 | 剥离 | 700 |
| 15 | L18c | create_task/update_task/delete_task/expand_occurrences/calendar_load_summary/busy_intervals/apply_plan_entries 签名与参数；FLASH_DELETE_SECONDS=300 / SOFT_DELETE_TTL_DAYS=7 | D1 | services/tasks.py:46,48 常量；签名见源码 | 删签名，常量留给代码 | 600 |
| 16 | L18d | 例外行聚合仅内存不 commit（autoflush=False）；update/delete 内部用 _fetch_active 不聚合防脏对象落废弃列；by_parent set 去重；挖空集合并入活体例外当前 start 日 | K+D2 | 「DB 列不被写回」已有测试（test_tasks 例外聚合用例）→ D2；其余为坑说明 K | 保留一句坑说明 | 800 |
| 17 | L18e | Clone & Override：this 实体化继承/锚定/sort_order 继承/幂等复用；following UNTIL 截断+子行迁移（审查修复理由）；_validate_series_mode 四校验防 API 复活已删实例；空 patch 校验顺序；例外行设 recurrence 422 | K+D2 | 行为已由 test_tasks「编辑 8 例」「mode 校验 422 三例」「空 body 422」强制（D2）；「为什么校验」理由为 K | 行为描述删，留 2-3 句理由 | 1800 |
| 18 | L18f | 显式 null 拦 422（Optional 放行但列 NOT NULL）；end⇒start；合并态校验；耗时三字段一致性强制重算；ever_scheduled 置位；db.refresh | D2 | test_tasks「duration 重算三用例」「end 无 start 422」「start null 联动」 | 删 | 900 |
| 19 | L18g | 6 场景删除策略判定矩阵及理由（闪建闪删物理删=纯噪音不进学习样本；草稿流产 7 天 TTL 留复盘窗口；排期取消永久软删=高价值资产；墓碑永生；UNTIL 截断；场景 6 连带软删子行）；purge 四条件 | K+D2 | 产品取舍理由 K；行为已由 test_tasks「删除 6 场景」系列强制 | 保留理由，删场景细节复述 | 1600 |
| 20 | L19a | projects 服务函数清单、ConflictError/ValueError 翻译、sort_order=max+1 | D1+H | 「service 不知 HTTP」无测试强制（**H** 易：AST 扫 services/ 无 fastapi import/HTTPException，已核实当前零违例）；行为 test_projects 覆盖 | 删清单 | 300 |
| 21 | L19b | delete_project 同事务两步；name 墓碑重写 `原名[:7]+"#del#"+id[:8]`（软删行占唯一约束） | K | 墓碑 hack 原因 | 保留 | 200 |
| 22 | L19c | 写路径 2026-09-13 增 | D3 | 日期 | 删 | 60 |
| 23 | L20 | config_backup：七张配置表 dump、重建特征判定、datetime isoformat 往返、挂点顺序、快照滞后一版窗口 | K | 机制与「为什么」；表清单 D1 成分（config_backup.py:33-49） | 保留机制段 | 650 |
| 24 | L20 | 2026-10-22 增 / 2026-11-14 清单加 sync_settings | D3 | 日期 | 删 | 150 |
| 25 | L21a | 同步备份域四服务文件清单、/api/sync 前缀、backup/restore 迁移 | D4 | 与 docs/sync-backup.md 重复；前缀见 routers/sync.py:39 | 删，留一句链 sync-backup.md | 400 |
| 26 | L21b | `_migrate_updated_at_columns`（10 张表补 updated_at） | D5 | database.py:571-573 `_NEEDS_UPDATED_AT` 12 张 + :604-608 `_EXTRA_SYNC_UA_TABLES` 12 张（触发器 24 表；代码 docstring 自身也写 10） | 改为「清单驱动，新增列两处配套」 | 150 |
| 27 | L21c | WHEN 守卫触发器语义（业务写自动盖章、同步引擎显式写远端时间戳不触发）；新增列时记得两处配套 | K | 触发器意图从代码难读；**H** 中：SYNC_TABLES 防呆已有（database.py:585 一带），trigger 目标覆盖可加断言 | 保留 | 320 |
| 28 | L22a | tasks/projects 路由清单与状态码；POST/PATCH/DELETE mode/date Query 参数 | D1 | routers/tasks.py、routers/projects.py | 删 | 400 |
| 29 | L22b | 「routers/ai_coach.py 占位 501；agents/ 四文件注释占位」 | D5 | routers/ai_coach.py 363 行 18 条路由（:77-359）；agents/ 12 文件约 4900 行 | 删 | 70 |
| 30 | L22c | 2026-09-14 增/加 等日期标注 | D3 | 日期 | 删 | 200 |
| 31 | L23a | seed 机制：2026-11-15 起 lifespan 零调用、用户拍板、gen_test_data 手动生成、--count/--days/--wipe | D4 | AGENTS.md「日常开发调试」节逐字重复 | 删，留一句链 AGENTS.md | 600 |
| 32 | L23b | seed_data 117 任务+3 项目；seed_if_empty 仅 pytest fixture；lifespan 保留 seed_memory_rules_if_empty 是功能行为；gen_test_data 分布 25%/20%/20%/7% | D1+K | 数量可读 seed_data.py:1；「seed_memory_rules 是功能非测试数据」为判读依据 K | 保留后者一句 | 265 |
| 33 | L24a | test_tasks 16 读+45 写用例逐条清单、全库 79→86 例、审查修复再增 7 例；test_projects 15 用例清单 | D3 | 用例计数流水；现 test_tasks 115 def / test_projects 15 def（计数已漂移） | 全删 | 2600 |
| 34 | L24b | conftest：内存 SQLite+StaticPool+dependency_overrides；create_all 直建表不走 init_db——迁移须独立内存库直测（曾漏 Inspector 方法名崩溃）；legacy db.query 无 scalar_one 须 2.0 风格 | K+D2 | 盲区说明 K；test_database.py:20 已直测 _migrate_task_columns（D2）；scalar_one 坑 K | 保留两句 | 450 |
| 35 | L25 | 任务拆解替换式模型（2026-12-18 ADR-0002）：split_from_id/replaced_by_split_at 列、decide kind=split、409 条件、undo 快照、统计免惩罚、修复 priority 映射 | D3+K | 实施实录为主；K 成分：split_from_id 不建外键以隔离 parent_id 语义、统计排除被替换原任务 | 压成 3 句，细节归 ADR-0002/ai-agents.md | 1382 |
| 36 | L26 | 日志惯例：basicConfig INFO；业务日志一律 service 层 getLogger(__name__)；HTTP 行靠 uvicorn access log；router 不打日志 | K+H | 约定；**H** 易：AST 扫 routers/ 无 logger 调用（routers/tasks.py、projects.py 当前 0 处） | 保留 + 可选扫描 | 544 |
| 37 | L28 | 提醒与工作流常驻 SSE 订阅在 Uvicorn 关闭时主动结束… | D4 | AGENTS.md「开发关停」逐字重复 | 删 | 177 |

### 小结 backend-core.md
- 分布：D1 ≈ 4400 / D2 ≈ 3700 / D3 ≈ 5900 / D4 ≈ 1350 / D5 ≈ 600 / K ≈ 7700 / H（含于 K/D2 标注）。
- 可删（D1+D3+D4+D5）≈ 17,650 B；须保留（K+D2 一句话化）≈ 6,000 B。

## docs/api-link.md（10975）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1 | 前后端读写链路 | R | 标题 | 保留 | 23 |
| 2 | L3 | 由 CLAUDE.md 拆分而来（2026-09-20）；范围；2026-09-13 读写落地阶段一闭环 | D3 | 拆分史+日期 | 删 | 270 |
| 3 | L5 | 读写链路已接通（2026-09-13 读/写同日落地） | D3 | 日期叙事 | 删 | 133 |
| 4 | L7a | API_BASE export let 可变基址 2026-09-16 增；fetchProjects/fetchTasks 三口径；toFrontendTask 字段映射清单；toFrontendProject；request()/createProject…/deleteTask 签名 | D1 | src/lib/api.ts:14,632,719 等可直接读出 | 删 | 1500 |
| 5 | L7b | 禁用 toISOString（UTC 串让窗口左移一天）；dayStartOf 必须 new Date(1970,0,1+day) 本地 0 点不可 day×86400000；round 防毛刺 | K+H | 坑说明 K；**H** 易：vitest 已覆盖 src/lib，可加 epochDayOf/dayStartOf 往返断言 | 保留 | 350 |
| 6 | L7c | toTaskPatch 用 `"key" in patch` 判键存在：组件约定显式 undefined=清空，JSON.stringify 丢 undefined 键须翻 null | K+H | 契约原因 K；**H** 易：vitest 对 toTaskPatch({note: undefined}) 断言含 notes:null | 保留 | 200 |
| 7 | L7d | 2026-09-16/09-13/09-14 增扩标注 | D3 | 日期 | 删 | 300 |
| 8 | L8 | HTTP 底座超时与取消分流（2026-12-21 BUG-1）：getJson 15s / request 30s，定时器 abort 带 TimeoutError reason；调用方按 name 分流 AbortError=取消静默 / TimeoutError=错误态 | K+D1 | 契约 K（api.ts:46-53,98-100,719-723 实现）；「此前两者同为裸 AbortError…130s 被吞」为 D3 | 保留分流契约 3 句，删 BUG-1 叙事 | 600 |
| 9 | L9a | App.tsx 十个 handler 写回接线（2026-09-13/09-14/09-17 日期密集）：乐观更新、recoverFromWriteError、handleAddProject 返回 Promise、handleCreateTask 流程、this/following 乐观分支、项目寻址混合期 | D3+D5 | 全段为实施史；且与同文 L12 矛盾：写命令已收 taskStore（recoverFromWriteError 现在 src/lib/taskStore.ts:362，handleCreateTask 仅薄委托 App.tsx:1118-1120） | 删整段，由 L12 替代 | 3000 |
| 10 | L9b | API 调用一律在 setState updater 体外（StrictMode 双跑双发）；必须先 POST 拿 UUID 再入 state（后续 rename/star/delete 全靠 id）；end undefined ⟺ 不发 end_time 键；API 层用 project_id 前端内部用 name | K | 约定原因从代码看不出 | 保留 4 句 | 750 |
| 11 | L10a | rrule.ts parseRrule 只认三键、超集/坏格式 null 降级；toRrule 升序稳定、until 拼尾 T235959 前一晚口径 | D1+H | 代码可读（rrule.ts:20,62）；**H** 易：vitest 对 parseRrule('FREQ=X') null 断言 | 删复述 | 400 |
| 12 | L10b | 2026-09-14 扩 / 2026-09-13 增 | D3 | 日期 | 删 | 100 |
| 13 | L11a | 数据加载策略：历史侧滚动窗口、未来侧开放；tasks 累积 upsert 缓存保序；loadedFromDay epoch day 绝对序号防跨午夜漂移；onVisibleRangeChange 步长 90 天；无 loading UI | K | 设计理由与取舍（App.tsx:758-772 实现） | 保留 | 900 |
| 14 | L11b | 2026-09-13 窗口化改造同日用户确认定稿定稿后不再改动 | D3 | 日期+定稿叙事 | 删 | 250 |
| 15 | L12a | lib/taskStore.ts（2026-11-18 架构批；2026-12-21 R3 深化）：store 吸收 taskWrites 与全部写命令、this/following 后端成功后才广播、TaskStorePort 假替身 | D1+D3 | 写命令清单可读 taskStore.ts:401 等；日期叙事 | 压成 3 句契约 | 884 |
| 16 | L13 | Task.id number→string UUID 全链路纯类型改动 | D3 | 一次性迁移实录 | 删 | 239 |

### 小结 api-link.md
- 分布：D1 ≈ 3,300 / D3 ≈ 4,500 / D5 ≈ 500（含于 #9）/ K ≈ 2,650 / R 23。
- 可删 ≈ 8,300 B；须保留 ≈ 2,650 B（toISOString 坑、updater 体外、UUID 先拿、超时分流契约、窗口策略）。

## docs/ai-pipeline.md（37737）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 导言 | 2026-09-20 落地…10-16 微调…10-20 增…同日六批…10-21 复查五批…Track B 七批…10-26 定稿；全库 772/865/1040 passed | D3 | 纯演进叙事+用例计数 | 全删 | 1683 |
| 2 | L7 §1 标题 | models.py 四新表 + AppSettings 两列 | D5 | 下表列 7 张表（memory_rules/messages/proposals/workflow_runs/episodic_facts/memory_dismissals/behavior_events） | 改「数据层」 | 61 |
| 3 | L11-17 表 | 七表列名/类型/约束/source 枚举/默认值 | D1 | models.py:602-851 可直接读出 | 删表，改一句链 models.py | 2400 |
| 4 | L11-17 表内 | question 行不入 adoption_stats/dedup_context kind 过滤集（零统计污染）；payload 内部 kind 八值域（表行形态不变）；workflow_runs 原子认领 rowcount=1 才真跑；总量上限 120 由 service 守 | K | 语义意图非列清单；部分有测试（test_ai_data adoption_stats）→ D2 成分 | 保留 4句 | 500 |
| 5 | L11-17 表内 | 2026-11-03 增 / 2026-10-17 增 / 2026-10-21 扩 | D3 | 日期 | 删 | 350 |
| 6 | L19 | AppSettings ai_enabled/morning_brief_min/weather_city；_MINUTE_FIELDS 30 粒度；_migrate_app_settings_columns 自动补列 | D1 | models.py:234 | 删 | 315 |
| 7 | L21 | 数据约定：naive 本地时间、UUID 主键、JSON 列整体替换 setattr 禁就地改 | K+H | 全库约定；**H** 中：JSON 列就地改可由 SQLAlchemy 不可变检测（已有既有行为）或 grep `.append(` 于 JSON 列 | 保留一句 | 109 |
| 8 | L25a | init_llm 签名、5s TTL 微缓存键、invoke/bind_tools/stream 能力 | D1 | services/llm.py:340-344 可读 | 删 | 600 |
| 9 | L25b | json_mode 思考短路理由（anthropic 思考吃光输出、qwen enable_thinking×response_format 不兼容）；loads_obj 剥 `<think>` 第二道防线 | K | 坑说明 | 保留 | 500 |
| 10 | L25c | 2026-10-26 增 / 2026-10-21 | D3 | 日期 | 删 | 250 |
| 11 | L26 | call_llm 签名与 retry 语义：retry=False 时 SDK num_retries=0 + 引擎 max_retries=0 两层归零；页面级 130s 对齐服务端 120s；空正文二次尝试独立 | K+D1 | 重试分层语义 K（llm.py:369-418）；签名 D1 | 保留语义 3 句 | 700 |
| 12 | L26 | 2026-12-21 增仅关键字可选项…真机根因见 tech-debt | D3 | 日期叙事 | 删 | 150 |
| 13 | L27a | call_llm_stream 签名；reasoning_content 不进回调；异常裸奔 | D1 | llm.py 可读 | 删 | 300 |
| 14 | L27b | 前导 `<think>` 三态过滤状态机（pending/thinking/plain，保留尾部 7 字符防闭合标签跨 chunk） | K | 为何三态而非简单剥离 | 保留 | 450 |
| 15 | L27c | 2026-10-16 增 / 2026-10-26 提速批 1 | D3 | 日期 | 删 | 130 |
| 16 | L28 | 引擎选型 ChatLiteLLM（自写 BaseChatModel 路线淘汰）及官方兜底能力清单；薄子类只加固 ContextOverflowError 前置拦截与 reasoning_content 剥离（DeepSeek 拒收 400） | K | 选型理由与两处加固原因 | 保留 | 900 |
| 17 | L29a | _thinking_params 按 provider 前缀分发清单；零思考三分支族级压（qwen/glm/DeepSeek 全族/Gemini/OpenAI o） | D1+K | 映射表 D1（llm.py:127-260）；「DeepSeek 2026 线默认开思考且与正文共享 max_tokens 致 CompactPartialError」为坑 K | 删映射表，留 DeepSeek 坑一句 | 1000 |
| 18 | L29b | 2026-10-09 zai 踩坑口径延续 / 2026-12-08 族级放宽 | D3 | 日期 | 删 | 200 |
| 19 | L30 | 参数策略理由：temperature 0（各家默认不一，分类/JSON 要可复现）；max_tokens None 走厂商默认（钉值低上限 400）；qa/smalltalk 2000 触发 <2048 不注入思考；timeout 分档 ≤200→45s 其余 120s | K | 取舍理由（llm.py:51-55,138 常量） | 保留 | 1000 |
| 20 | L30 | 2026-10-11 定 / 2026-10-26 提速批 1 / 2026-10-26 | D3 | 日期 | 删 | 220 |
| 21 | L31 | 引擎行为细节：base_url 以 api_base 键、api_key 空传 EMPTY、timeout 120s、请求侧自有键 | D1 | llm.py 可读；test_llm 覆盖 kwargs 透传/EMPTY（D2） | 删 | 246 |
| 22 | L32 | LITELLM_LOCAL_MODEL_COST_MAP 必须在 import litellm 前设 | K+H | 坑（llm.py:36 setdefault）；**H** 易：测试子进程 `import services.llm` 后断言 os.environ 值且 litellm 已在 sys.modules | 保留一句 | 99 |
| 23 | L33 | 同步阻塞，async 侧一律 asyncio.to_thread | K | 约定 | 保留 | 85 |
| 24 | L37 | 三表业务层单文件一域（拆文件只会互相 import） | K | 结构理由 | 保留 | 97 |
| 25 | L39-46a | list_memory_rules 注入序；upsert 同 category+content 合并、满 120 淘汰；record_proposal_outcome 幂等；expire_stale；decay 90 天 0.1 步；adoption 阈值 ≥10 且 ≥60%；种子 3 条；day_user_excerpts 四道闸 | D1+D2 | ai_data.py:29-52,319-1215 可读；test_ai_data.py 覆盖注入序/淘汰/outcome/expire/adoption/种子（D2） | 删复述 | 1100 |
| 26 | L39-46b | 2026-10-22 批 3 增 / 2026-10-16 增 / 2026-10-20 批 4 | D3 | 日期 | 删 | 200 |
| 27 | L48a | weather.py forecast_for_city 两跳、行形状、缓存 TTL、test_weather 8 例 | D1+D3 | 代码可读；现 test_weather 12 def | 删 | 600 |
| 28 | L48b | 任何异常一律 None + warning 永不抛（排期不依赖天气）；httpx trust_env=False（本机代理拦外呼） | K | 降级安全理由 | 保留 | 300 |
| 29 | L50-55a | ChatState 单例行、游标；chat_context/pending_compaction_slice/compaction_due/chat_recent_k 签名；CHAT_COMPRESS_CHARS 6000 | D1 | ai_data.py:36-52,801-906 | 删 | 600 |
| 30 | L50-55b | 双阈值理由（条数管短消息高频、字符管长消息低频）；注入窗自适应但压缩保留窗恒 K=10（切片口径单源，少量重叠无害） | K | 取舍理由 | 保留 | 550 |
| 31 | L57a | compact_chat_history 常量 4000/12000、max_tokens 900、摘要 ≤500 字 | D1+D5 | 常量可读 ai_data.py:48,51-52；「≤500 字」仅提示词要求，落库钳制 CHAT_SUMMARY_MAX_CHARS=2000（ai_data.py:46-48） | 删常量；改「提示词 ≤500 字、落库钳 2000」 | 400 |
| 32 | L57b | 每成功块即落库推游标；块失败抛 CompactPartialError(done) 定义在 services 层防 routers→agents 环；自动路径全吞下轮续压 | K | 断点续压语义与环依赖原因 | 保留 | 300 |
| 33 | L59 | 触发与开关：fire-and-forget + `_bg_compact_tasks` 强引用池；gate 单点在 compact_history_async 首行；开关与 ai_enabled 正交；手动 /compact 不经此函数 | K | gate 位置与「为什么单点」 | 保留（去日期） | 500 |
| 34 | L59 | 2026-10-26 / reason 词汇表沿用 | D1+D3 | — | 删 | 200 |
| 35 | L61 | 摘要消费面扩全：qa/smalltalk、router、intake→profiler、strategist 三场景；「此前摘要只被 qa/smalltalk 消费…遗忘的最大根因」 | D3+D1 | 此前…现在…叙事 | 压成一句「摘要注入全部 LLM 入口」 | 546 |
| 36 | L63 | 人格注入：AppSettings 三列、personality_rules、两入口前置 memory_rules、清单端点 text 不出、前端 PersonalizeSettings；测试四文件 | D1+D3 | 代码可读；日期 2026-10-20 | 压成 3 句（两入口同源 + text 不出原因） | 947 |
| 37 | L65a | 对话设置通路痛点与链路：center_router 七分类、settings_handler、chat_config 四函数、_CHAT_SETTINGS 白名单 14 键、journal_change、undo 反演、facts 同跳 | D1 | chat_config.py:48 可读 | 删 | 1200 |
| 38 | L65b | 空库预检省一次仲裁 LLM 但只要有规则仍走仲裁（difflib 拦不住语义矛盾）；signal=user 可 merge/replace；仲裁失败降级直写；反思链让位硬闸白名单扩 chat | K | 设计理由与保护级 | 保留 | 700 |
| 39 | L65c | 2026-10-22 批 3 / 2026-11-17 二轮批 1 / 2026-11-03 批 2 / 批 6 增；test_chat_settings 15 例 | D3 | 日期+计数（现 22 def） | 删 | 500 |
| 40 | L69 | 不引 APScheduler；agent_loop 60s tick 判定认领→create_task；触发语义「不漏」非「准时」 | K | 核心语义 | 保留 | 143 |
| 41 | L71a | 晨间：now ≥ morning_brief_min 且当日未认领；runner 条件不满足静默跳过（认领行已落不重试）；assistant 消息锚点问询行优先（挂 preflight 行会顶替锚点）；生日前瞻零 LLM 扫 7 天 | K | 语义与坑 | 保留（去批次） | 600 |
| 42 | L71b | 2026-10-21 Track B 收编 / 2026-10-22 批 5 增 | D3 | 日期 | 删 | 350 |
| 43 | L72a | 夜间：≥ nightly_start_min 且（空闲或启动宽限 120s）；nightly_enabled 关整流停；碎片聚合规则；反思异常单独吞；前夜综述零激活静默 | K | 语义；test_workflows 覆盖前夜综述段（D2 成分） | 保留 | 600 |
| 44 | L72b | 2026-10-21 复查批 D1/C、2026-10-16 接线、Track B 收编 | D3 | 日期 | 删 | 380 |
| 45 | L73 | 四流独立开关与 ai_enabled 正交（总闸关全部 LLM，流开关只关自己） | K | 语义（scheduled-jobs.md 重复 → D4 成分） | 保留一句 | 221 |
| 46 | L74 | 脉搏监控每 3h；OVERLOAD_RATIO 0.8；同常量联动 _run_ingest 熔断 | D1+K | workflows.py:48,56 可读；熔断联动 K | 删常量 | 250 |
| 47 | L74 | 2026-10-16 增 / 2026-10-21 批 C 收口 | D3 | 日期 | 删 | 66 |
| 48 | L76 | _is_idle：距最近 HTTP 活动 ≥10min 且无进行中单次日程；重复实例不判（取舍见 tech-debt） | K | 判定口径 | 保留 | 183 |
| 49 | L78 | 负荷复用 reminders._parse_rule/_cancelled_dates；单次任务无 end 按 1h 与前端卡片几何同口径 | K | 口径一致性约束 | 保留 | 145 |
| 50 | L80 | SSE 三件套镜像 reminders；补账轮（>10min）跳过 broadcast 与渠道推送「准点通知，补账留痕」 | D4+K | 详见 scheduled-jobs.md §一（D4） | 删，留一句链 | 300 |
| 51 | L84 | 2026-11-18 架构批：轮次编排下沉 chat_turn.stream_turn_events…历史叙述保留 | D3 | 日期+迁移说明 | 删（保留「以 chat_turn 为准」一句） | 399 |
| 52 | L86a | POST /chat 流式驱动全流程：前置快查、to_thread、call_soon_threadsafe 跨线程、异常包标记、三分支翻译、断连 producer.cancel | D1 | routers/ai_coach.py + chat_turn.py:402 可读 | 删 | 1100 |
| 53 | L86b | 断连即丢本轮回复（_finalize_turn 在 else 分支）；db Session 全程只在事件循环线程（线程隔离铁律） | K | 语义取舍与铁律 | 保留 2 句 | 250 |
| 54 | L86c | 2026-10-16 / 2026-10-26 增 status 帧 | D3 | 日期 | 删 | 100 |
| 55 | L87-91 | /session/clear、/session/compact、/messages、/proposals、/memory-rules、/episodic-facts、/stream 端点与状态码 | D1+D5 | 可读 routers/ai_coach.py:77-359；清单不完整：缺 /meeting-minutes、/proposals/{id}/decide、accept-item、settle-items、/philosophies 共 18 条路由 | 删，改一句「端点见 routers/ai_coach.py」 | 1150 |
| 56 | L88 | CompactPartialError→partial 端点永不 500；自动开关不影响此端点 | K | 契约 | 并入 #55 保留一句 | (含) |
| 57 | L93 | 事件协议与 final state 出口契约见 ai-agents.md §6.2/§6.4（单一事实源）；2026-10-17 增 applied 帧 | D4+D3 | 指向单一事实源 | 删 | 332 |
| 58 | L97 | lib/ai.ts 类型与 streamChat 手解析 SSE、draftToGhost 口径 | D1 | 可读 | 删 | 298 |
| 59 | L98a | CopilotPanel 实施史：2026-12-21 错误轮例外、2026-10-26 status 文案、2026-10-16 打字机、2026-10-21 面板常驻/指令系统/联想弹层（2026-12-16 isComposing） | D3 | 整段按日期串行 | 删叙事骨架 | 2200 |
| 60 | L98b | 面板常驻原因（卸载掐断 SSE 且丢面板态）；错误轮/中止轮 finally 跳过消息重拉（整组替换会抹本地气泡）；reply 终帧后切 Markdown（防流中半截语法跳动）；指令本地执行不落库；user/error 恒纯文本 | K | 「为什么」 | 保留 5 句 | 900 |
| 61 | L99 | proposalStore / chatStreamController（2026-12-21 R3 #05）职责清单 | D1+D3 | 代码可读 | 压 2 句 | 965 |
| 62 | L100 | 幽灵方块：proposalStore.activeDraft→ghostEvents→ghosts prop；ADR-0001；不挂 backdrop-filter | D1+K | 遵守 ADR 与红线 K 成分 | 保留 2 句 | 411 |
| 63 | L101a | 问号弹层：hover 开合 120ms 延迟、透明桥、frost 局部 rgba 0.55、z-index 30 | D1 | CSS/组件可读 | 删 | 700 |
| 64 | L101b | 「弹层列 HINT_PHRASES 七条（模块级常量）」 | D5 | src/ 全树无 HINT_PHRASES；现为 HINT_GROUPS 分组（CopilotPanel.tsx:1464-1470） | 删或改 HINT_GROUPS | 150 |
| 65 | L101c | 语句点击不清输入框（用户草稿不丢）；2026-10-20 增 | K+D3 | 交互取舍 K；日期 D3 | 保留一句 | 240 |
| 66 | L102 | 采纳落库 applyDraftItems 流程 | D1 | 可读 | 删 | 213 |
| 67 | L103 | AgentSettings/MemorySettings 控件清单；2026-10-18 增 / 2026-10-22 批 3 | D1+D3 | 可读 | 删 | 529 |
| 68 | L104 | 工作流事件分发；不过滤 aiEnabled（overload 是规则层提醒） | K | 原因 | 保留一句 | 200 |
| 69 | L106-114 §7 | 测试基建：各测试文件覆盖清单、替身模式、全库基线 568/632、2026-10-16/10-18 增 | D3+R | 用例清单与计数流水；文件地图对写测试有参考价值 | 压成「替身先例文件列表」5 行，其余删 | 1300 |

### 小结 ai-pipeline.md
- 分布：D1 ≈ 11,500 / D2 ≈ 1,000（含于标注）/ D3 ≈ 10,000 / D4 ≈ 650 / D5 ≈ 1,100 / K ≈ 12,500 / R ≈ 300。
- 可删（D1+D3+D4+D5）≈ 23,000 B；须保留 ≈ 13,000 B（llm 层坑与参数理由、压缩语义、触发语义、断连语义、前端取舍）。

## docs/scheduled-jobs.md（19528）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 2026-10-20 落地四批提交；2026-10-21 复查批 D1；核心定调不建事件总线不建新调度器、识别零 LLM、每流每日 ≤1 次 | D3+K | 日期 D3；定调 K | 删日期留定调 | 379 |
| 2 | L7a | 时间触发谓词 = now ≥ *_min + 流开关 + workflow_runs 唯一认领；语义「不漏」错过照样补跑 | K | 语义 | 保留 | 350 |
| 3 | L7b | 四流独立开关与 ai_enabled 正交（总闸关全部 LLM，流开关只关自己）；nightly 关整流停 | K | 语义；test_workflows/test_jobs 有 claim 谓词测试（D2 成分） | 保留 | 300 |
| 4 | L7c | 2026-10-21 复查批 D1 / 同 ingest_enabled 先例 | D3 | 日期 | 删 | 100 |
| 5 | L8a | 周级触发：weekday()==6 门即补账窗；错过即作废（跨零点 period_range 锚新一周，补发是语义 bug）；与 nightly_enabled 正交 | K | 理由（workflows.py:319-335） | 保留 | 450 |
| 6 | L8b | 2026-11-07 统计 120 分档 | D3 | 日期 | 删 | 100 |
| 7 | L9 | 任务触发=定时规则扫描非事件驱动；理由：颗粒度是天，实时化埋点复杂收益低 | K | 产品取舍 | 保留 | 325 |
| 8 | L10a | 补账收敛「准点触发才通知，补账只留痕」：MORNING_CATCHUP_WINDOW_MIN=180 整跳；其余流 _catchup_silent 跳过 broadcast/_fire_push 但落卡；ingest 取最近已过槽 | K | 语义（workflows.py:59,62,484） | 保留 | 650 |
| 9 | L10b | 2026-10-25 / 口径同提醒 120s / 取舍登记 tech-debt 当日条目 | D3 | 日期 | 删 | 200 |
| 10 | L11 | 任务识别口径透明零成本可解释；LLM 生成时自带 skip 兜底 | K | 原则 | 保留 | 180 |
| 11 | L13-27 表 | 注册表 GET /api/jobs 行：key/触发/说明/LLM 次数 | D1+D5 | services/jobs.py:112-240 可读；「九行」过时：9 个 key + heartbeat + N 条 brief 行 | 删表，留一句「注册表后端单源」 | 1900 |
| 12 | L29a | JobOut 形状；desc 后端单源前端不硬编码；enabled 口径；last_run_at=workflow_runs max(created_at) 无记录 null | D1+K | 可读；「不谎报成功」K | 保留 2 句 | 400 |
| 13 | L29b | heartbeat 走内存口径原因（纯规则每 3h 落行日增 8 行撑表；用户反馈无开关无从确认在跑）；首跑吃启动宽限 + 过载提醒日去重（启动即弹过载的真机坑）；chat_autocompact 不落 workflow_runs（每轮落行撑爆台账） | K | 设计理由 | 保留 | 900 |
| 14 | L29c | 2026-10-21 起全行动态 / 曾恒 True / 2026-10-21 五点修缮 / 2026-11-04 真机批 / 2026-10-26 | D3 | 日期叙事 | 删 | 600 |
| 15 | L31-36a | job_rules 纯函数：重要会议判据、高难任务判据与权重、系列会议缺口两路合流、_task_dur 口径 | D1+D2 | job_rules.py 可读；test_job_rules 15 def 覆盖（含上周一缺口回归） | 删判据复述 | 900 |
| 16 | L33/34 | 「用户打的 priority 就是最可靠信号」；明确 <90 分钟短任务一律跳过 | K | 信号取舍 | 保留 2 句 | 250 |
| 17 | L40 | 编排定案：三新流独立 claim 不挂 nightly 尾部（挂尾部会把空闲门槛耦合进 prep）；各开独立 SessionLocal | K | 架构理由 | 保留 | 400 |
| 18 | L42/44 | prep/brief 流程：to_thread→create_proposal→append_message→broadcast 载荷形状；_parse_prep_out 白名单后滤 | D1 | workflows.py 可读 | 删 | 700 |
| 19 | L43 | hardtask 2026-12-18 收编至 task_split：skip/split 卡/渠道推送/兼容保留 | D1+D3 | 流程复述+日期 | 压 2 句 | 900 |
| 20 | L46 | 五类运行器收拢 agents/briefs.py；零直接 ORM 查询；人格注入复用 injected_rules | D1+K | 「零直接 ORM」为红线 K（**H** 中：AST 扫 agents/briefs.py 无 Session/select） | 保留红线一句 | 600 |
| 21 | L48 | 周报自动生成（2026-11-07）：不建卡、to_thread generate_report、降级矩阵与手动端点有意分叉（模板周报自动落留档=污染） | K+D3 | 分叉理由 K；日期 D3；细节链 reports.md | 保留分叉理由 | 500 |
| 22 | L50 | 会后纪要邀请（2026-11-10 批 3）：唯一事件窗驱动流、15~120min 窗、_has_minutes_trace、每日至多一次、候选在认领前查、拒绝=永久不再邀、不推渠道 | K | 语义与理由 | 保留（去日期） | 900 |
| 23 | L54 | 会前重推定案：不直插 Reminder 行（no-op），改 claim_due 载荷附 prep_proposal_id；天然继承放弃路径；卡已消费无标记 | K | 设计理由 | 保留 | 600 |
| 24 | L58a | custom_briefs 表列清单；≤3 条、同 brief_min 唯一、%30 校验；端点状态码 | D1+D2 | models.py:882、services/jobs.py 可读；test_jobs 24 def 覆盖 | 删 | 350 |
| 25 | L58b | instruction 用户文本直通 LLM 不做注入防御（同 ai_philosophy_custom 先例） | K | 取舍 | 保留一句 | 100 |
| 26 | L62 | JobsSettings 四组控件逐项（2026-10-21 五点修缮；2026-11-07 加 weekly_report 行；AI 总闸关闭 disabled；自动收录门槛禁用） | D1+D3 | 组件可读；日期密集 | 删 | 1400 |
| 27 | L62 | AI 总闸关闭时全组控件 disabled、各流设置保留重开即恢复 | K | 交互原则 | 保留一句 | 130 |
| 28 | L63-64 | AgentSettings 只剩 AI 助手组；数据采集组迁 JobsSettings；nightlyStartAt↔nightly_start_min 换算 | D3+D1 | 迁移史+换算可读 | 删 | 502 |
| 29 | L65 | ProposalCard prep/split/hardtask/brief 四分支内容 | D1 | 组件可读 | 删 | 473 |
| 30 | L66 | App.tsx AI 事件白名单硬编码 if 链；2026-11-04/11-07；handleAcceptProposal hardtask 分支=applyHardtaskSteps | D1+D3 | 可读 | 删 | 400 |
| 31 | L70 §八 | 测试：CRUD 走 client；asyncio.run 驱动；替身打 briefs.build_* 层（替身 _load_agent 会绕过行检查，教训见 §九）；nightly_start_min=1080 测边界 | K+D4 | 替身纪律 K；与 qa-suite.md 重复 | 保留 1 句或归 qa-suite | 300 |
| 32 | L68 | test_jobs 18 例 + test_job_rules 13 例 | D3 | 计数（现 24/15 def） | 删 | 106 |
| 33 | L74-83 §九 | 十条取舍：错过即丢、brief 补账一次、clear_pending 同命运、实时化不做、weekly 窗、run_key 否决、两入口分叉 | K | 产品/架构取舍 | 保留（去掉编号叙事） | 900 |
| 34 | L77 | 「prep/hardtask 无独立开关（ai_enabled 总闸覆盖，需求出现再加列）」 | D5 | 与同文 §一「四流独立开关 prep_enabled/hardtask_enabled」矛盾；models.py AppSettings 有 prep_enabled/hardtask_enabled，workflows.py:295 `_claim_prep` 受开关 | 删此条 | 85 |
| 35 | L85 | 前夜综述对明日连续空档影响；60 分钟专注消失时加提醒不自动挪会议 | K | 行为规格 | 保留 | 250 |

### 小结 scheduled-jobs.md
- 分布：D1 ≈ 7,500 / D2 ≈ 1,000（含于标注）/ D3 ≈ 3,300 / D4 ≈ 300 / D5 ≈ 2,000 / K ≈ 6,500。
- 可删 ≈ 12,500 B；须保留 ≈ 6,500 B（触发/认领/补账语义、心跳内存口径理由、编排定案、会前重推、取舍清单）。

## docs/reminders.md（13781）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 导言 | 由 CLAUDE.md 拆分（2026-09-20）；2026-09-15/09-16/10-22/12-19 四段演进（悬浮框改独立窗、分级提前量、Toast 精修清单） | D3 | 日期演进叙事 | 全删 | 996 |
| 2 | L5 | 已实现（2026-09-15，三项设置触发链路；2026-09-16 改独立置顶弹窗） | D3 | 日期 | 删 | 240 |
| 3 | L7a | 任务级分级提前量：只抬不降（会议 60 / 差旅 40 / 取 max / 用户档更大尊重）；「不提醒」档恒不抬（提前 60 分钟只响声音无意义）；差旅正则自持因 services 层不 import agents；并集窗一次捞全再按自身档窄窗判定 | K | 语义与层级原因（reminders.py:52-54,57）；档位矩阵有测试（test_reminders 分级纯函数 → D2 成分）；**H** 易：AST 扫 services/ 无 `from agents`/`import agents` | 保留（去日期） | 1100 |
| 4 | L7b | 2026-10-22 批 2 | D3 | 日期 | 删 | 150 |
| 5 | L8a | reminder_loop 三段：tick 20s / 窗 40s；scan_due 单次 SQL + 系列枚举今明两天；lead=None 且提示音关才短路；claim_due DELETE 认领原子防双发；载荷字段；放弃路径（过期 >120s、软删/未排期/完成、fire_at≠start−有效提前量）；call_later 精确触发 | D1+D2 | 常量 reminders.py:36-43 可读；行为 test_reminders 35 def 覆盖 | 删参数复述 | 1200 |
| 6 | L8b | 设计理由：不引 APScheduler；lead=None 短路条件（无输出通道才跳）；过期宽限防启动补发风暴；fire_at 口径校验防改期/档位漂移（改标题使普通任务变会议）；_BYDAY_TO_ISO 私有复制不互 import；口径变更联动 clear_pending | K | 「为什么」；**H** 易：services 不 import agents 同 #3 | 保留 | 900 |
| 7 | L8c | 2026-09-16 提示音独立通道 / 2026-10-22 增 / 2026-11-17 批 | D3 | 日期 | 删 | 200 |
| 8 | L9 | SSE 推送：GET /api/reminders/stream、ping 30s、进程内队列无回放、lifespan 挂载 | D1 | routers/reminders.py:18 | 删 | 323 |
| 9 | L10a | 前端呈现实施史：2026-09-16 重做/扩 corner 档/修复、2026-10-22 批 2、2026-11-17 批 1/批 4、2026-12-10 票 15 | D3 | 整段按日期串行 | 删叙事骨架 | 2200 |
| 10 | L10b | tauri.conf reminder 窗口 420×300 无边框透明 focus:false；capabilities 补 reminder 与 core:window:allow-show/hide/set-position；shadow:false；Vite 多页入口 | D1 | 配置可读（tauri.conf.json:23-35） | 删 | 700 |
| 11 | L10c | 坑与原因：core:window:default 不含操作类命令（缺权限 show 静默失败曾致「有声无框」）；shadow:false 因 DWM 阴影留痕；reminder.css 压 body 背景因 tokens 暗色刷色块；显隐控制权在主窗口；窗口常驻复用不销毁；入场动画 delay 因 hide→show 首帧合成数百 ms | K | 排障经验 | 保留 | 800 |
| 12 | L10d | TOAST_DISPLAY_MS=15000 可见 / TOAST_FADING_MS=450 淡出 | D5 | ReminderToast.tsx:12-13 为 12000 / 220（同段前文「12s 到时」反而正确） | 删常量或改 12000/220 | 120 |
| 13 | L10e | 「完成」/「推迟 15 分」（Clock）两胶囊钮 | D5 | reminders.py:42 `SNOOZE_MINUTES_CHOICES=(10,60)`；同文 L3 「10m/1h」；ReminderToast.tsx:284「10 分钟后再提醒」 | 改「10m/1h」 | 80 |
| 14 | L10f | 稍后只推迟提醒不动日程：manual 行 claim 跳过改期校验、宽限 2h（睡眠唤醒迟响好过无声蒸发）；clear_pending 只删 auto；扫描撞唯一键保留 manual；提醒窗 notifyPeer 单向发 main | K | 语义与理由（reminders.py:43,266-272） | 保留 | 700 |
| 15 | L10g | Windows 可操作 toast：show_actionable_reminder 三按钮、reminder-toast-action 回主窗、AUMID、非 Windows 回落插件通知；纯浏览器回落 inline | D1 | lib.rs:756-778 可读 | 压 2 句 | 700 |
| 16 | L11 | test_reminders 26 用例（批 2 增 6、2026-09-16 三例…）；全库 890 passed | D3 | 计数流水（现 35 def） | 全删 | 766 |
| 17 | L12 | 已知取舍：断线错过不回放；过期 >120s 放弃；重锚旧 fire_at 放行；纯浏览器通知 no-op；多卡堆叠裁剪；完全退出后提醒窗销毁回落页内；分级上限 60 不加档；widget 陈旧；稍后不改日程；manual 行参与同步双端各响；纯浏览器直开 reminder.html 两条未捕获异常须豁免 | K | 取舍与排障 | 保留 | 1247 |

### 小结 reminders.md
- 分布：D1 ≈ 3,000 / D2 ≈ 500（含于标注）/ D3 ≈ 4,500 / D5 ≈ 200 / K ≈ 5,900。
- 可删 ≈ 7,700 B；须保留 ≈ 6,000 B（分级语义、放弃路径理由、Tauri 权限/阴影/背景坑、稍后语义、取舍清单）。

## docs/model-providers.md（13579）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 由 CLAUDE.md 拆分（2026-09-20）；2026-09-16 定稿不再改动 | D3 | 日期 | 删 | 266 |
| 2 | L5 | 已实现并定稿（2026-09-16）；UI 参考 docs/模型接入.png；LiteLLM 重构见 docs/backend-core.md | D3+D5 | `docs/模型接入.png` 不存在；backend-core.md 无 LiteLLM 内容（交叉引用失效） | 删 | 409 |
| 3 | L7a | ModelProvider 表列清单（String(30)/200/100、context_length 八档、last_test_* 三列、is_active）；服务函数清单；路由前缀 /api/models 与状态码 | D1 | models.py:375、routers/model_providers.py:31-93 可读；路由清单缺 `POST /{id}/aux`（:74 辅助小模型槽） | 删 | 1500 |
| 4 | L7b | 硬删有意偏离 projects 软删（无复盘价值、含 api_key 不宜留墓碑、免墓碑重写 hack）；删激活行不级联、零激活态由 agent 处理 | K | 取舍理由 | 保留 | 250 |
| 5 | L7c | base_url 空=官方路由、api_key 空传 EMPTY（SDK 构造期要求非空）；LITELLM_LOCAL_MODEL_COST_MAP 先设（跳过联网拉价格表）；litellm 异常是兄弟关系非父子嵌套（Timeout 非 APIConnectionError 子类），捕获链须逐层显式；兜底不读 str(e) 防泄露 key；探测失败也是 200 | K | 坑与原因；probe 替身测试 test_model_providers 40 def 覆盖分类（D2 成分）；**H** 易：LITELLM env 先设同 ai-pipeline #22 | 保留 | 1300 |
| 6 | L7d | 2026-09-16 LiteLLM 重构 / 2026-10-26 增 1M 档 / 阶段二消费；test_model_providers 36 用例、全库 156 passed；删 dev 库重灌 | D3 | 日期+计数（现 40 def） | 删 | 700 |
| 7 | L8a | api.ts 模型节七函数与类型；ModelSettings 卡片/内联表单/测试时机逐项 | D1 | 代码可读 | 删 | 1800 |
| 8 | L8b | 连接徽标绑 last_test_ok 不绑激活态（避免「激活但失联显示在线」数据谎言）；破坏性操作不做乐观；保存后自动测速 | K | 交互取舍 | 保留 2 句 | 300 |
| 9 | L8c | 「API Key（GET 原样回显免重填，Eye 显隐）」 | D5 | 与同文 L11「只返回 api_key_set」矛盾；schemas.py:491,583 Out 仅 `api_key_set: bool` | 删此句 | 120 |
| 10 | L9 | 已知取舍：api_key 本机明文接受；测速判据=不抛异常（网关 200 包错误体）；max_tokens:1 对推理模型可能被拒；探测阻塞 10s；模型串格式靠 hint 不强制；import 多 ~2s；零激活态；自动测速失败仅 console.error；徽标 rgba 非 color-mix | K | 取舍与原因 | 保留 | 1249 |
| 11 | L11 | 当前 API 写入密钥但只返回 api_key_set，编辑留空保留，输入框遮罩；「清除原密钥」立即删除不提交草稿 | K+D1 | 当前契约（安全策略） | 保留 | 220 |
| 12 | L13-15 | 打包裁剪（2026-11-11 拍板）；litellm 1.101.0 116MB 全树收包；exe 141.4→131.6MB；机制落 build_backend.py 三常量 | D3 | 历史测量数字与日期 | 压 1 句「机制在 build_backend.py」 | 530 |
| 13 | L17a | 当前构建契约：静态 hook-litellm.py、_LITELLM_EXCLUDED_DATA、--onedir --optimize=1（严禁 2 保留 @tool __doc__）、显式排除清单、严禁排除 tokenizers 与 rich、smoke_test 临时 CLARA_DATA_DIR | D1+K+H | 清单 D1（build_backend.py:124-140,330,374-380）；「严禁 tokenizers（utils.py 顶层硬导入）/rich（fastmcp logging 硬导入）」「严禁 optimize=2」为 K；**H** 中：打包后 smoke 启动 sidecar 断言 `import tokenizers, rich` 与 @tool docstring 非空 | 保留两句红线，删清单 | 790 |
| 14 | L19-22 | 历史裁剪口径三条：急切集合不裁（~953 模块）、惰性目录排除（78+73+rust_bridge 共 153 项）、枚举陷阱（namespace 目录 pkgutil 漏报须 os.scandir） | D3+K | 历史数字 D3（原文自称「以下数量为历史版本测量」）；枚举陷阱 K | 删数字，留枚举陷阱 2 句 | 1161 |
| 15 | L24 | 惰性保留清单：国内五家、聚合商、本地部署栈；dashscope 是 qwen 前缀宿主目录漏登即 qwen 被裁；逃生通道 openai/ + Base URL | D1+K | 清单 D1（build_backend.py:44）；dashscope 坑与逃生通道 K | 删清单留 2 句 | 500 |
| 16 | L26 | 「惰性≠无人引用」两教训（LiteLLMProxyChatConfig 每请求先执行、openai_files_endpoints 按需 import）；新裁剪须过 frozen 模拟 + exe 冒烟两道验证 | K+H | 坑与验证纪律；**H** 中：frozen 模拟可脚本化（build_backend 或 smoke 六例 probe） | 保留 | 819 |
| 17 | L28 | 误配闭环：APIConnectionError 特判 "No module named" → 固定文案；hint 不列全清单防漂移 | K+D1 | 「真值闭环在后端文案」策略 K；其余 D1 | 保留策略 1 句 | 300 |
| 18 | L30 | 旧版全树收集的日志形态（不适用于当前静态清单） | D3 | 原文自认不适用 | 删 | 342 |

### 小结 model-providers.md
- 分布：D1 ≈ 4,700 / D2 ≈ 300（含于标注）/ D3 ≈ 2,800 / D5 ≈ 550 / K ≈ 5,500。
- 可删 ≈ 8,000 B；须保留 ≈ 5,500 B（硬删理由、EMPTY/异常兄弟关系/env 坑、取舍清单、密钥只写策略、tokenizers/rich 红线、惰性≠无人引用）。

## docs/qa-suite.md（5730）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 本地层：默认 pytest 排除真实层；test_qa_d1~d10 历史编号≠八模块；八模块映射在 summarize_release.GROUPS，新 QA 文件必须登记；各形态分别取证 | K+R | 门控说明；GROUPS 核实 summarize_release.py:9-18（8 组） | 保留 | 453 |
| 2 | L4 | 真实层单独门控：开关不足，还需专用配置/额度账本/独立 DAV 子目录；不要把密码写进命令或报告 | K | 运维纪律 | 保留 | 218 |
| 3 | L5 | 发版证据：RELEASE_ACCEPTANCE.md 与 manual-tests.md 链接；通过数不当永久基线 | R+K | 链接 | 保留 | 280 |
| 4 | L9-14 | 运行命令（conda/pytest/CLARA_QA_REAL/CLARA_QA_WEBDAV） | R | 命令块；pytest.ini:3-10 markers 核实 | 保留 | 350 |
| 5 | L18-21 红线 1 | LLM 替身单点只打 services.llm.call_llm；分发键引用 prompts 常量本体（qa_helpers.KEY_* 单源）；.format 模板作全键会失配 | K+H | 坑 K；**H** 中：conftest autouse 记录 monkeypatch 目标，断言被 patch 的 `call_llm` 仅 services.llm（替身越界即 fail） | 保留 | 300 |
| 6 | L22-27 红线 2 | 模块级 SessionLocal 绑定：conftest 只换 database.SessionLocal 不跟随；收集期导入即绑 dev 库；替身一律打源模块属性 | K+H | 坑 K（qa_helpers 已有 patch_* helper → 部分机器化）；**H** 易：session fixture 断言各模块 SessionLocal.kw.bind.url 为内存库 | 保留 | 450 |
| 7 | L28-29 红线 3 | dependency_overrides 全局态：一律 conftest client，严禁覆盖 override（坏 lambda 曾 187 例连坐） | H+K | **H** 易：conftest autouse 对比 `app.dependency_overrides` 与基线快照，测试结束不一致即 fail | 保留一句 + 加护栏 | 170 |
| 8 | L30-32 红线 4 | 触碰 sync_engine/backup 的用例必须隔离 get_data_dir（tmp_path）；真 dev sync_snapshot 是用户基线 | H+K | **H** 易：autouse fixture 对所有测试 monkeypatch get_data_dir→tmp_path（根治而非逐用例） | 保留一句 + 加护栏 | 200 |
| 9 | L33 红线 5 | 真实层门控：CLARA_QA_MODEL/KEY/URL/BUDGET_DIR；BUDGET_ATTEMPTS 40（2026-11-24 由 30 上调）；凭据落 tests/.qa_env 不进命令/报告/Git；DAV 前缀 CLARA_QA_DAV_ | K+D3 | 运维纪律 K（qa_model_gate.py:14、.gitignore:48 核实）；「由 30 上调」D3 | 保留（去上调史） | 560 |
| 10 | L34-38 红线 6 | WebDAV A/B 编排：webdav_enabled=False 只配 URL；全部走手动 run；坚果云写限频每次重置窗口，重复跑必 BlockedTemporarily，失败后静默 ≥30 分钟 | K | 运维经验 | 保留 | 450 |
| 11 | L42-44 | 排期链断言口径：router stub intent、时间词走规则；锚日选周三（qa_helpers 默认 2026-11-25 09:00）；跨午夜用日期窗口断言 | K+D2 | 锚日默认已机器化 qa_helpers.py:150 → D2 成分；跨午夜断言原则 K | 保留 2 句 | 280 |
| 12 | L45-47 | 幕僚长：KEY_SCENARIO 分发键；cron 直打零分类；question_proposal_id 语义 | K+D1 | qa_helpers.py:44 KEY_SCENARIO | 保留 1 句 | 240 |
| 13 | L48-53 | 记忆：REFLECT/RESOLVE schema 先例；反思非 skip 前提 _decided_proposal；keep 升档 0.6→0.75→0.8 需 4 轮；候选 source_ids 由 _reflect_candidates 派生不透传；跨夜每夜须新遥测事件（2026-11-24） | K+H | 替身构造规则 K（test_qa_d4_memory.py:163 `_decided_proposal`）；升档数学可由 ai_data 常量测试强制（**H** 易） | 保留（去日期） | 500 |
| 14 | L54-57 | prompt-reach 探针：MultiKeyLLMCapture.systems(KEY_ADJUDICATOR)；finder clean 条目必须回传 profile（Bug#5 修复点） | K+D2 | 观测面已机器化 qa_helpers.py:47,108 → D2；「改 finder 输出形态时必查」K | 保留 1 句 | 290 |
| 15 | L58-60 | 采集：fetch_recent 替身绕过台账，依赖对账的用例预插 IngestionItem；拒绝隔离证据=rejected_at 精确置位 | K | 替身构造规则 | 保留 | 270 |
| 16 | L62-64 | settle_draft 用回执任务 ID 核对真实状态、禁止替身先写任务；文件库并发同条目只写一次；test_restore_process_death_is_retryable 强退复核；链 cpto-implementation.md | K+R | 纪律 K；test_sync.py:616 核实；链接 R | 保留 | 486 |

### 小结 qa-suite.md
- 分布：D1 ≈ 100 / D2 ≈ 400（已机器化的 qa_helpers 面）/ D3 ≈ 60 / K ≈ 4,300 / R ≈ 700 / H 标注 4 条。
- 可删 ≈ 100 B；须保留 ≈ 5,600 B（本文已属高信噪比，主要是把红线 3/4 转为 conftest 护栏后可删文字）。

## 全组合计

| 文件 | 总字节 | D1 | D2 | D3 | D4 | D5 | K | R | 可删 | 须保留 |
|---|---|---|---|---|---|---|---|---|---|---|
| backend-core.md | 23655 | 4400 | 3700 | 5900 | 1350 | 600 | 7700 | 0 | 17650 | 6000 |
| api-link.md | 10975 | 3300 | 0 | 4500 | 0 | 500 | 2650 | 23 | 8300 | 2650 |
| ai-pipeline.md | 37737 | 11500 | 1000 | 10000 | 650 | 1100 | 12500 | 300 | 23000 | 13000 |
| scheduled-jobs.md | 19528 | 7500 | 1000 | 3300 | 300 | 2000 | 6500 | 0 | 12500 | 6500 |
| reminders.md | 13781 | 3000 | 500 | 4500 | 0 | 200 | 5900 | 0 | 7700 | 6000 |
| model-providers.md | 13579 | 4700 | 300 | 2800 | 0 | 550 | 5500 | 0 | 8000 | 5500 |
| qa-suite.md | 5730 | 100 | 400 | 60 | 0 | 0 | 4300 | 700 | 100 | 5600 |
| **合计** | **124985** | 34500 | 6900 | 31060 | 2300 | 4950 | 45050 | 1023 | **77250** | **45250** |

## D5 矛盾清单（证据见各行）

1. backend-core L1/L15「阶段一 / models.py 两表」— models.py 26 张表（models.py:29-1057）。
2. backend-core L13 分层红线链 `../CLAUDE.md` — CLAUDE.md 仅 `@AGENTS.md` 壳。
3. backend-core L21「_migrate_updated_at_columns 10 张表」— database.py:571-573 `_NEEDS_UPDATED_AT` 12 张 + :604-608 `_EXTRA_SYNC_UA_TABLES` 12 张（代码 docstring 同样过时）。
4. backend-core L22「routers/ai_coach.py 占位 501；agents/ 四文件注释占位」— routers/ai_coach.py 363 行 18 路由；agents/ 12 文件。
5. backend-core L24 test_tasks「16 读+45 写…全库 86 例」— 现 test_tasks 115 def，全库 1924 def/100 文件。
6. api-link L9「App.tsx 十个 handler…recoverFromWriteError」— 写命令已收 taskStore（src/lib/taskStore.ts:362），与同文 L12 矛盾。
7. ai-pipeline §1 标题「四新表」— 表列 7 行。
8. ai-pipeline L57「摘要 ≤500 字」— 落库钳制 CHAT_SUMMARY_MAX_CHARS=2000（ai_data.py:46-48）。
9. ai-pipeline L86「_status_emitter 九挂点」— agents/ 内调用点 4 处（nodes.py:459、graph.py:803/820/903）。
10. ai-pipeline L87-91 ai_coach 端点清单缺 /meeting-minutes、/decide、/accept-item、/settle-items、/philosophies（routers/ai_coach.py:77-359）。
11. ai-pipeline L101「HINT_PHRASES 七条模块级常量」— src/ 无此符号，现为 HINT_GROUPS。
12. ai-pipeline L65「test_chat_settings 15 例」— 现 22 def。
13. scheduled-jobs §二「GET /api/jobs 九行」— jobs.py:112-240 出 9 key + heartbeat + N brief。
14. scheduled-jobs §九 #4「prep/hardtask 无独立开关」— 与 §一 四流独立开关矛盾（models.py prep_enabled/hardtask_enabled；workflows.py:295）。
15. reminders L10「TOAST_DISPLAY_MS=15000 / TOAST_FADING_MS=450」— ReminderToast.tsx:12-13 为 12000/220。
16. reminders L10「推迟 15 分」— reminders.py:42 SNOOZE_MINUTES_CHOICES=(10,60)，同文 L3「10m/1h」。
17. model-providers L8「API Key GET 原样回显免重填」— 与同文 L11 矛盾；schemas.py:491,583 仅 api_key_set。
18. model-providers L5「docs/模型接入.png」不存在；「LiteLLM 见 backend-core.md」无该内容。
19. reminders L11「test_reminders 26 / 全库 890」、model-providers L7「36 / 全库 156」— 现 35 / 40 def（计数漂移）。

## H 候选（规则 → 检查形态 → 难度）

| 规则 | 检查形态 | 难度 |
|---|---|---|
| service/agents 层不知 HTTP（无 fastapi import / HTTPException） | pytest 用 ast 扫 services/、agents/ 无 `fastapi` 导入（当前零违例） | 易 |
| services 不 import agents（reminders 差旅正则自持） | 同上 AST 扫描 services/ 无 `agents` 导入 | 易 |
| 业务日志只在 service 层，router 不打日志 | AST 扫 routers/ 无 `logging.getLogger`/`logger.` | 易 |
| created_at/updated_at 用 Python 侧 naive datetime.now | 测试遍历 models 所有 DateTime 列 default 或行为测试（建行后 created_at 与 datetime.now() 差 < 1 分钟） | 中 |
| services patch 场景禁 exclude_none（仅 exclude_unset） | AST 扫 services/ `model_dump(exclude_none=True)` 零命中（白名单 routers/ai_coach.py:261） | 易 |
| LITELLM_LOCAL_MODEL_COST_MAP 在 import litellm 前设 | 子进程 `import services.llm` 后断言 env 与 litellm 已加载 | 易 |
| 新增同步表三处配套（列 + _NEEDS_UPDATED_AT + 触发器） | 对 SYNC_TABLES 每表 inspector 断言有 updated_at 列与触发器（database.py 已有 SYNC_TABLES 防呆，可扩） | 中 |
| all_day 行 duration 恒空 / 不排期行 duration 可自由设 | 行为测试（未核实 test_tasks 是否已有；有则记 D2） | 易 |
| 前端禁 toISOString / dayStartOf 本地 0 点 / toTaskPatch key-in 翻 null | vitest src/lib/api.test.ts 三条断言 | 易 |
| parseRrule 超集/坏格式 null 降级 | vitest src/lib/rrule.test.ts | 易 |
| 打包严禁排除 tokenizers/rich、禁 optimize=2 | build_backend 单测：excludes 集合不含二者、args 含 `--optimize=1`；打包后 smoke 断言 `import tokenizers, rich` | 中 |
| 新 litellm 裁剪须过 frozen 模拟 | 脚本：sys.modules 置 None 后跑六例 probe（build_backend 或 smoke 内置） | 中 |
| QA 红线 3：dependency_overrides 不得被覆盖 | conftest autouse 快照对比 app.dependency_overrides | 易 |
| QA 红线 4：触碰 sync/backup 必隔离 get_data_dir | conftest autouse 对全部测试 monkeypatch get_data_dir→tmp_path | 易 |
| QA 红线 2：模块级 SessionLocal 不得绑 dev 库 | session fixture 断言各被测模块 SessionLocal 的 bind url 为内存库 | 易 |
| QA 红线 1：LLM 替身只打 services.llm.call_llm | conftest 记录 monkeypatch 目标，非 services.llm.call_llm 即 fail | 中 |
| QA：keep 升档 0.6→0.75→0.8 需 4 轮 | ai_data 常量行为测试 | 易 |
