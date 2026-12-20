# Clara 存量程序系统性测试计划

> 生成日期：2026-12-20  
> 扫描范围：`backend/`（FastAPI + SQLAlchemy 2.0 + LangGraph + SQLite WAL）、`src/`（React 19 + TypeScript + Vite）、`src-tauri/`（Tauri 2 Rust 宿主）、`scripts/`（Playwright 自动化脚本）  
> 约束声明：本计划基于只读全局扫描制定，未修改任何业务代码；所有用例严格从公开接口、导出函数、UI 交互面或 Tauri Command 切入，**严禁测试私有变量与内部实现细节**。

---

## 一、现有测试框架识别与覆盖现状

### 1.1 测试基础设施现状盘点

| 层级 | 已安装框架 / 工具 | 配置文件 / 入口 | 现有覆盖规模 | 覆盖缺口评估 |
|---|---|---|---|---|
| **后端 Python** (`backend/`) | `pytest` + FastAPI `TestClient` + 内存 SQLite (`StaticPool`, `foreign_keys=ON`) | `backend/pytest.ini`<br>`backend/tests/conftest.py` | 93 个 `test_*.py` 文件（确定性基线 ~1888 例）+ `real_llm` / `real_webdav` 真实层门控 | **覆盖高**；单元/集成测试齐全，但高并发幂等、跨模块边界回归（如拆解+统计+同步联动）需纳入统一回归清单 |
| **前端 E2E** (`scripts/`) | `playwright` (`^1.65.2`) | `scripts/smoke-long-task-split.mjs`<br>`scripts/perf-baseline.mjs` | 仅 1 个功能冒烟脚本（长任务拆解）+ 1 个四场景性能基线脚本 | **覆盖极薄**；日常排期、拖拽、搜索、收件箱、统计报告、设置页均无 Playwright 回归 |
| **前端单元 / 组件** (`src/`) | **未安装**（仅有 `eslint` 与 `tsc --noEmit` 静态门禁） | 无 | **0 个测试文件** | **完全空白**；`src/lib/` 下 `syntax.ts`、`rrule.ts`、`api.ts`、`taskWrites.ts`、`taskStore.ts`、`longTaskPrompt.ts`、`sse.ts` 等核心纯函数与 UI 组件均无自动化单测 |
| **Rust 宿主** (`src-tauri/`) | Rust 内置 `cargo test` | `src-tauri/src/lib.rs` | 仅 2 个 `#[test]`（`shortcut_defaults_parse`、`shortcut_defaults_no_conflict`） | **覆盖极低**；13 个 `#[tauri::command]` 的参数校验、端口/布局持久化、快捷键冲突与 Sidecar 生命周期边界基本无测 |

### 1.2 推荐安装的最小测试依赖（仅补齐空白层）

后端（`pytest`）与浏览器 E2E（`playwright`）已就绪，**无需新增依赖**。仅前端单元/组件层需要补充最小依赖（与现有 Vite 8 + React 19 + TypeScript 6 生态原生兼容）：

```bash
# 阶段 1（最小必装）：覆盖 src/lib/* 纯函数与状态管理单测
npm install -D vitest

# 阶段 2（组件测试按需追加）：覆盖 src/components/* 关键交互组件
npm install -D jsdom @testing-library/react @testing-library/user-event @testing-library/dom
```

> **选型理由**：项目已使用 Vite 8，选择 `vitest` 可直接复用 Vite 的 TS/ESM 转换管线，零额外打包配置；比 Jest 更轻量且无 ESM 兼容成本。

---

## 二、测试模块划分总览（按业务核心度排序）

| 编号 | 模块名称 | 优先级 | 涉及代码域 | 当前覆盖状态 |
|---|---|---|---|---|
| **01** | 核心日程与任务数据读写 | **P0** | `backend/routers/{tasks,projects,search,undo,export}.py`, `backend/services/{tasks,projects,search,undo,export}.py` | 后端较完善，缺极端并发与跨视图 E2E |
| **02** | AI 排期与长任务智能拆解引擎 | **P0** | `backend/routers/ai_coach.py`, `backend/agents/{graph,engine,scheduler/*,strategist/*}`, `backend/services/{chat_turn,task_split,proposal_decisions}.py` | 后端与拆解冒烟完善，缺流式中断与并发轮次回归 |
| **03** | 同步、备份与灾难恢复 | **P0** | `backend/routers/sync.py`, `backend/services/{sync_engine,sync_merge,sync_webdav,backup,row_codec,config_backup}.py`, `backend/database.py` | 后端有专项用例，缺异常中断/损坏包全量矩阵 |
| **04** | 记忆系统与时间策略引擎 | **P1** | `backend/routers/{ai_coach,time_strategy}.py`, `backend/agents/{reflection,arbiter}.py`, `backend/services/{episodic,preference_slots,time_strategy}.py` | 后端有确定性用例，缺 FTS5 极端输入与策略冲突回归 |
| **05** | 外部数据接入与通讯渠道 | **P1** | `backend/routers/{ingest,integrations,mcp_servers,cli_tools,chat_channels}.py`, `backend/services/{data_ingest,ics_import,local_folder,cli_tools,chat_channels,feishu_client}.py` | 后端有 mock 单测，缺超长/畸形载荷与凭证隔离边界 |
| **06** | 提醒调度、定时任务与统计报告 | **P1** | `backend/routers/{reminders,jobs,stats}.py`, `backend/services/{reminders,workflows,jobs,stats,llm_usage}.py`, `src/components/{ReportsPanel,StatsChatPanel}.tsx` | 后端有基础用例，缺前端图表/问答与 SSE 断连回归 |
| **07** | 前端核心逻辑与 Tauri 桌面宿主边界 | **P2** | `src/lib/{syntax,rrule,api,taskStore,taskWrites,longTaskPrompt,sse,scheduleStrategy}.ts`, `src/components/{QuickAdd,ScheduleCanvas,InboxPanel,SearchModal}.tsx`, `src-tauri/src/lib.rs` | **最大缺口**（前端单测 0，Rust 仅 2 例） |

---

## 三、分模块详细测试计划

---

### 模块 01：核心日程与任务数据读写（P0）

**覆盖目标**：保障任务（含重复系列）、项目、统一搜索、撤销栈及 CSV/ICS 导出的 CRUD 正确性、外键约束与数据一致性。

#### 测试切入边界（Seam）
- **HTTP API 入口**：
  - `GET / POST / PATCH / DELETE /api/tasks`、`GET /api/tasks/{task_id}`、`POST /api/tasks/{task_id}/auto-schedule`、`GET /api/tasks/estimate-hint`
  - `GET / POST / PATCH / DELETE /api/projects`
  - `GET /api/search?q=&include_done=`
  - `GET / POST /api/undo`
  - `POST /api/export/tasks-csv`、`POST /api/export/tasks-ics`
- **Service 公开函数**（纯数据层边界校验）：`services.tasks.purge_expired_soft_deletes(db)`、`services.search.search_all(db, ...)`

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **任务全生命周期与项目关联**：创建项目 → 创建带 `project_id`、`start_time`、`end_time`、`priority` 的任务 → 更新为完成态 → 按日期窗口查询 `GET /api/tasks` 验证命中 → 删除项目后核对关联任务的 `project_id` 置空或级联行为符合外键定义。
2. **重复系列三模式编辑/删除与撤销闭环**：创建带 `rrule` 的重复任务 → 分别按 `mode=this`（仅本次，生成例外/拆分）、`mode=following`（本次及之后）、`mode=all`（整个系列）执行修改/删除 → 调用 `POST /api/undo` 验证原子恢复到变更前快照。
3. **统一搜索多维命中**：对包含中文标题、备注、拼音首字母及相对时间词（如「明天」「下周」）的查询调用 `GET /api/search`，验证返回任务（含系列展开实例）、项目与建议条目的排序与过滤准确。

**边界与异常场景（Edge & Failure Cases）**
1. **空值与非法时间区间**：`title=""` / 纯空白字符串、`end_time < start_time`、非法 `priority` 或不存在的 `project_id` 提交至 `POST /api/tasks`，必须返回 `422`（或外键冲突 `409`），且不落脏数据。
2. **超长输入与特殊字符注入**：超长 `title`（>2000 字符）、超长 `notes`（>50KB）、含 SQL 通配符（`%`、`_`、`'`）与 Emoji/RTL 字符的搜索词调用 `GET /api/search` 与 `POST /api/export/tasks-csv`，验证不触发 500、CSV 正确转义防公式注入。
3. **并发重复触发与幂等删除**：两个并发请求同时 `DELETE /api/tasks/{id}` 或同时 `POST /api/undo` 消耗同一条撤销栈项，验证首个成功、第二个返回明确 `404`/`409` 或空撤销提示，且不触发 SQLite 锁死（`503` 兜底而非 `500`）。
4. **文件系统不可写时导出失败**：向 `POST /api/export/tasks-csv` / `tasks-ics` 传入无权限目录或非法路径，验证返回结构化错误码与中文提示，且不残留半截空文件。

---

### 模块 02：AI 排期与长任务智能拆解引擎（P0）

**覆盖目标**：保障自然语言对话路由、排期子图/幕僚长子图双轨执行、长任务替换式拆解（ADR-0001/0002）、草案卡采纳/拒绝的原子性与 SSE 流式输出稳定性。

#### 测试切入边界（Seam）
- **HTTP API 入口**：
  - `POST /api/ai/chat`（SSE 流）、`GET /api/ai/messages`、`POST /api/ai/session/clear`、`POST /api/ai/session/compact`
  - `POST /api/tasks/{task_id}/split`、`POST /api/ai/meeting-minutes`
  - `GET /api/ai/proposals`、`POST /api/ai/proposals/{proposal_id}/decide`、`POST /api/ai/proposals/{proposal_id}/accept-item`
- **Agent / Service 公开入口**：
  - `agents.graph.run_chat(...)`、`agents.engine` 公开排期入口、`services.task_split` 公开拆解/重算/采纳入口（LLM 替身统一打单点 `services.llm.call_llm`）。

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **对话排期 → 草案卡 → 服务端结算闭环**：通过 `POST /api/ai/chat` 发送排期请求（注入确定性 LLM 替身）→ 接收 SSE 事件流与 `draft_plan` 草案卡 → 调用 `POST /api/ai/proposals/{id}/decide` 按服务端 `item_ids` 确认 → 验证真实任务落库且草案状态更新为已决。
2. **长任务智能拆解与原子替换 + 回滚**：对时长 `>120m` 的任务调用 `POST /api/tasks/{id}/split` → 获取 `split` 草案卡（含保序子块与排期）→ 确认采纳后验证原大任务被原子替换、全部子块按序落盘 → 调用 `POST /api/undo` 验证原子恢复原大任务并清除全部子块。
3. **会后纪要提炼行动项**：调用 `POST /api/ai/meeting-minutes` 提交会议文本 → 生成结构化待确认草案卡 → 逐条采纳部分行动项并拒绝其余项，验证仅被采纳项创建任务。

**边界与异常场景（Edge & Failure Cases）**
1. **空消息与超长上下文触发压缩**：发送空字符串/纯换行至 `POST /api/ai/chat` 应被拒（`422`）；连续构造超长历史对话后触发 `POST /api/ai/session/compact`，验证上下文按预算压缩且不丢失最近待决草案引用。
2. **LLM 超时 / 返回非法 JSON / 空响应降级**：替身注入 `TimeoutError`、截断 JSON 或缺字段响应，验证排期/拆解不崩溃、SSE 正常发出错误事件并闭合流、不写入半成品任务且不污染撤销栈。
3. **同一草案并发重复采纳（防双写）**：对同一 `proposal_id` 并发发送两次 `POST /api/ai/proposals/{id}/decide`（确认采纳），验证同一 `item_id` 仅写入 1 条任务，第二次请求幂等返回或报已决冲突。
4. **并发对话轮次锁与中途故障回滚**：在上一轮 `POST /api/ai/chat` 未结束时发起第二轮请求，验证 `chat_turn` 轮次锁正确串行化或返回忙碌提示；在多条目采纳中途注入数据库异常，验证整批回滚、任务表与草案状态一致。

---

### 模块 03：同步、备份与灾难恢复（P0）

**覆盖目标**：保障 WebDAV 全自动三路增量合并、22 张同步表 `updated_at` 触发器、双阶段原子恢复、退出冲刷守卫及配置快照自愈的零数据丢失底线。

#### 测试切入边界（Seam）
- **HTTP API 入口**：
  - `GET / PATCH /api/sync`、`POST /api/sync/test`、`POST /api/sync/run`
  - `POST /api/sync/resolve-restore`、`POST /api/sync/reset-base`
  - `POST /api/sync/backup`、`POST /api/sync/restore`、`POST /api/sync/merge-analyze`、`POST /api/sync/merge-apply`
- **Service 公开入口**：
  - `services.sync_engine.flush_on_exit()`、`services.backup.apply_pending_restore()`、`services.backup.has_pending_restore()`、`services.config_backup.maybe_restore_and_snapshot(...)`、`services.row_codec` 编解码公开函数（全部隔离 `CLARA_DATA_DIR` 与 `tmp_path`）。

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **双端三路合并（A/B 环回同步）**：实例 A 新增/修改任务并 `POST /api/sync/run` 推至本地 Mock WebDAV → 实例 B 同步拉取并修改不同字段后推送 → 实例 A 再次同步，验证三路合并保留双方变更、LWW 时间戳一致且无重复行。
2. **完整备份 → 双阶段恢复 → 恢复后三选对账**：调用 `POST /api/sync/backup` 生成 zip → 写入脏数据后调用 `POST /api/sync/restore` 生成 `PENDING` 标记 → 模拟重启执行 `apply_pending_restore()` → 验证库内容精确回滚且 WebDAV 自动同步处于暂停保护态，需经 `POST /api/sync/resolve-restore`（`push_local` / `merge` / `dismiss`）解除。
3. **增量合并导入（merge-analyze → merge-apply）**：对外部备份 zip 依次调用 `merge-analyze` 与 `merge-apply`（分别测试 `overwrite` 与 `skip` 策略），验证差异统计准确且按策略合入。

**边界与异常场景（Edge & Failure Cases）**
1. **存在 `PENDING` 恢复标记时跳过退出冲刷**：造出待应用恢复标记后触发 `lifespan` 关闭路径，验证不会调用 `flush_on_exit()` 把恢复前脏数据推上 WebDAV。
2. **损坏 / 截断 / 路径穿越备份包**：向 `POST /api/sync/restore` 与 `merge-analyze` 传入非 zip 文件、缺核心库文件的 zip、含 `../` ZipSlip 路径的恶意包，必须安全拒绝（`400`/`422`）且不破坏当前数据目录。
3. **WebDAV 网络断连、429 限频与并发 `POST /api/sync/run`**：Mock WebDAV 返回 `503`/`429`/`ConnectionError` 或长耗时阻塞时并发触发两次 `POST /api/sync/run`，验证单飞锁防重入、本地快照与 `manifest` 不损坏、恢复网络后可自愈收敛。
4. **裸 SQL 漏更 `updated_at` 触发器守卫**：直接更新 22 张同步表中任意一行且不显式传 `updated_at`，验证 SQLite 触发器自动补盖新时间戳，避免同步增量漏推。

---

### 模块 04：记忆系统与时间策略引擎（P1）

**覆盖目标**：保障双层确定性记忆（Tier 1 规则四槽 + Tier 2 FTS5 trigram 情节事实）、规则冲突检测、夜间反思演化、仲裁让位闸，以及生物钟精力轨道/过载检测/15m 破冰的准确性。

#### 测试切入边界（Seam）
- **HTTP API 入口**：
  - `GET / POST / PATCH / DELETE /api/ai/memory-rules`、`POST /api/ai/memory-rules/conflict-check`
  - `GET / DELETE /api/ai/episodic-facts`
  - `GET /api/strategy/focus`、`GET / POST /api/strategy/calibrations`、`POST /api/strategy/rules/{rule_id}/pause`、`GET /api/strategy/overload`、`POST /api/strategy/tasks/{task_id}/icebreak`
- **Service / Agent 公开入口**：`services.episodic` 写入与检索公开接口、`agents.reflection` 夜间反思入口、`agents.arbiter` 仲裁公开入口。

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **规则增改查与冲突检测闭环**：通过 `POST /api/ai/memory-rules` 创建偏好规则 → 提交语义相悖的新规则至 `POST /api/ai/memory-rules/conflict-check` 验证检出冲突 → 通过 `POST /api/strategy/rules/{id}/pause` 暂停规则后验证排期上下文不再注入该规则。
2. **FTS5 情节记忆写入、检索与删除**：写入多条中英文情节事实 → 按子串/关键词检索验证 trigram 命中 → 调用 `DELETE /api/ai/episodic-facts/{id}` 后验证主表与 `episodic_facts_fts` 虚表同步清除、不再命中。
3. **滞留任务 15m 破冰与过载评估**：对长期滞留任务调用 `POST /api/strategy/tasks/{id}/icebreak`，验证生成可执行的 15 分钟微启动任务/更新状态；向某日塞入超负荷任务后调用 `GET /api/strategy/overload`，验证返回过载信号与建议。

**边界与异常场景（Edge & Failure Cases）**
1. **FTS5 特殊语法字符防崩溃**：向情节检索传入空串、纯标点、单字、FTS5 保留词/运算符（`AND`、`OR`、`NOT`、`"`、`*`、`NEAR()`），验证正确转义不抛 `OperationalError`。
2. **同批证据跨夜防刷置信度**：连续两夜以同一组遥测 `event_ids` 触发夜间反思，验证第二夜不会重复抬升规则置信度（anti-replay 守卫生效）。
3. **极值校准数据与不存在的资源**：向 `POST /api/strategy/calibrations` 传入越界时段/空载荷，或对已删除 `rule_id`/`task_id` 调用 `pause`/`icebreak`，必须返回 `422`/`404` 且不污染记忆表。

---

### 模块 05：外部数据接入与通讯渠道（P1）

**覆盖目标**：保障四源采集（Composio / MCP / 本地文件夹 / CLI）、`.ics` 导入、增量游标与条目级拒绝隔离，以及飞书/钉钉/企微/微信渠道配置、远程确认与凭证安全。

#### 测试切入边界（Seam）
- **HTTP API 入口**：
  - `POST /api/ingest/run`、`POST /api/ingest/ics`、`GET / PUT /api/ingest/sources/{key}`
  - `GET / POST / PATCH / DELETE /api/mcp`、`GET / PUT / POST /api/mcp/local-folder`
  - `GET / POST / PUT / DELETE /api/cli/tools/...`
  - `GET / PUT / DELETE /api/chat-channels/{provider}`、`POST /api/chat-channels/{provider}/test`、`PUT /api/chat-channels/{provider}/enabled`
  - `GET / PUT / POST / DELETE /api/integrations/...`
- **Service 公开入口**：`services.ics_import` 解析入口、`services.cli_tools` 安全执行器入口、`services.doc_converter` 文档转换入口。

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **`.ics` 日历文件导入与去重**：上传标准含 `VEVENT`（含 `TZID`、全天事件、重复规则）的 `.ics` 至 `POST /api/ingest/ics`，验证任务准确入库；重复导入同一文件时按 `UID` 去重不产生双份日程。
2. **数据采集台账与条目级拒绝隔离**：触发 `POST /api/ingest/run`（注入假源数据）产出待审草案卡 → 拒绝其中 1 条并采纳其余条目 → 验证被拒绝条目的 `rejected_at` 精确置位，二轮采集同一指纹不再重复弹窗。
3. **通讯渠道配置持久化与连通性测试**：通过 `PUT /api/chat-channels/feishu` 保存配置 → 调用 `POST /api/chat-channels/feishu/test`（Mock 远端接口）验证返回结构化连通结果 → `GET /api/chat-channels` 验证密钥字段按只写/脱敏契约不回显明文。

**边界与异常场景（Edge & Failure Cases）**
1. **本地文件夹路径越界与不支持文件格式**：在 `local-folder` 配置或访问根目录之外的路径（`../` 穿越、符号链接逃逸）或传入损坏 `.docx`/`.pdf`/`.xlsx`，必须被拒绝且不崩溃。
2. **CLI 自定义只读命令注入防护**：向 `POST /api/cli/tools/custom` 或 `test` 提交含管道/重定向/危险写命令（如 `; rm`、`&&`、`|`、非白名单命令）或超长输出/超时命令，验证安全执行器拦截或超时终止并清理子进程。
3. **畸形 `.ics` 与超大载荷**：上传空文件、非 UTF-8 编码、缺失 `DTSTART` 或超过上限的 `.ics` 文件，验证返回明确 `422` 错误详情，不产生半导入脏记录。
4. **渠道 Worker 重复启停与并发测试**：快速连续切换 `PUT /api/chat-channels/{provider}/enabled`（开→关→开），验证 epoch 守卫丢弃旧连接回调，不泄漏后台线程。

---

### 模块 06：提醒调度、定时任务与统计报告（P1）

**覆盖目标**：保障提醒 SSE 推送与稍后推迟、定时任务 `agent_loop` 槽位认领与自定义简报 CRUD、统计聚合口径（含拆解替换免惩罚）及统计独立问答。

#### 测试切入边界（Seam）
- **HTTP API 入口**：
  - `GET /api/reminders/stream`、`POST /api/reminders/{task_id}/snooze`
  - `GET /api/jobs`、`GET / POST / PATCH / DELETE /api/jobs/briefs`
  - `GET /api/stats/summary`、`GET / POST /api/stats/reports`、`GET /api/stats/insight`、`GET /api/stats/ai-usage`、`GET /api/stats/energy-profile`
  - `POST /api/stats/ask`、`GET / POST / DELETE /api/stats/messages`、`POST /api/stats/export-image`
- **Frontend 组件入口**：`ReportsPanel.tsx`（三视图分段切换 + 近 7/30/90 天筛选）、`StatsChatPanel.tsx`（快捷提问胶囊 + 流式回答展示）。

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **提醒稍后推迟（Snooze）与时间重算**：对即将触发的任务调用 `POST /api/reminders/{task_id}/snooze`，验证下一次提醒时间按请求分钟数准确推后，且不误改任务本身起止时间。
2. **自定义简报 CRUD 与定时槽位防重复认领**：通过 `POST /api/jobs/briefs` 创建自定义简报 → 模拟到达 `brief_min` 触发调度 → 验证同一日期槽位仅执行并推送一次，重启或下一 tick 不重复触发。
3. **统计聚合口径与拆解替换免惩罚**：准备「已完成 / 已取消 / 被拆解替换的原大任务 / 拆解子块」四类样本数据，调用 `GET /api/stats/summary?days=7`，验证被拆解替换的原大任务不计入取消/拖延惩罚，完成率与工时统计准确。

**边界与异常场景（Edge & Failure Cases）**
1. **空库统计与非法天数参数**：全新空库调用 `GET /api/stats/summary`、`energy-profile`、`ai-usage`，验证全部返回零值结构而非除零异常（`ZeroDivisionError`）；传入 `days=0` / `days=-5` / `days=999` 返回 `422`。
2. **常驻 SSE 订阅在应用关闭时主动释放**：连接 `GET /api/reminders/stream` 或 `GET /api/ai/stream` 后触发服务端优雅关闭信号，验证连接在超时内主动结束、不阻塞 Uvicorn 退出。
3. **PNG 导出非法 Base64 / 超大图片与并发生成报告**：向 `POST /api/stats/export-image` 传入损坏 Base64 或非法路径返回 `400`/`422`；并发请求 `POST /api/stats/reports` 生成同周期周报，验证不产生重复乱序报告。

---

### 模块 07：前端核心逻辑与 Tauri 桌面宿主边界（P2）

**覆盖目标**：填补当前仓库最大的自动化盲区——前端 `src/lib/*` 纯业务逻辑、`src/components/*` 关键交互面，以及 `src-tauri/src/lib.rs` 的 13 个 `#[tauri::command]` 与持久化契约。

#### 测试切入边界（Seam）
- **前端纯函数（Vitest 直接导入公开导出）**：
  - `src/lib/syntax.ts`：`parseInput`（快捷录入三符号文法）
  - `src/lib/rrule.ts`：`parseRrule` / `toRrule`（往返序列化）
  - `src/lib/api.ts`：`toFrontendTask`、`toFrontendProject`、`toNaiveLocalISO`、`epochDayOf`、`dayStartOf`、`errDetail`、`priorityToNum`
  - `src/lib/taskWrites.ts`：`carveSeriesRow`、`mergeTaskPatch`、`applyScheduleTime`、`dropOrCarveTask`
  - `src/lib/taskStore.ts`：`upsertTasks`、`removeTasks`、`mapTask`、`extendWindow`、`applyPeer`、`getSnapshot`
  - `src/lib/longTaskPrompt.ts`：`isEligibleLongTask`、`shouldPromptLongTask`、`recordTaskIgnored`、`shouldOfferMute`
  - `src/lib/sse.ts`：`streamSsePost`（Mock `fetch` ReadableStream）
- **前端关键 UI 组件（Vitest + Testing Library / Playwright）**：
  - `QuickAdd.tsx`（含中文输入法 `isComposing` 守卫）、`SearchModal.tsx`（防抖与跳转）、`ReportsPanel.tsx`、`ScheduleCanvas.tsx`（拖拽/冲突预览）
- **Rust Tauri 宿主（`cargo test`）**：
  - `src-tauri/src/lib.rs` 中可解耦测试的纯逻辑与命令校验函数：`set_close_behavior`、`set_server_port`、`set_layout`、`update_shortcut` / `reset_shortcuts`、路径前缀清洗（`\\?\`）及 `SHORTCUT_DEFAULTS` 唯一性。

#### 必测用例清单

**正常核心流程（Happy Path）**
1. **快捷录入三符号文法与 RRULE 往返无损**：对 `parseInput` 输入包含标题、时间、项目 `#`、优先级 `!` 等组合字符串，验证解析出的结构体完整准确；对日/周/月/自定义重复规则执行 `parseRrule(toRrule(rec))`，验证往返等价。
2. **前端任务 Store 乐观写与跨窗同步**：通过 `upsertTasks` → `applyScheduleTime` → `applyPeer`（模拟小部件窗口回传更新），验证 `getSnapshot()` 返回的列表顺序、日期索引与项目映射实时一致。
3. **Rust 宿主合法配置持久化与快捷键重置**：向端口/布局/关闭行为校验逻辑传入合法值（端口 `8086`、`"hide"`/`"quit"`、合法栏宽）与合法快捷键组合，验证校验通过并正确序列化；重置后恢复全部 16 个默认快捷键且两两无冲突。

**边界与异常场景（Edge & Failure Cases）**
1. **IME 组合输入（`isComposing=true`）按 Enter/Esc 不误提交/误关闭**：在 `QuickAdd`、`ChatComposer`、`SearchModal` 触发 `isComposing: true` 的 `Enter` / `Escape` 键盘事件，验证不触发创建任务、发送消息或关闭弹窗。
2. **SSE 跨块截断、多事件粘包与 AbortSignal 中止**：向 `streamSsePost` 喂入半个 UTF-8 多字节汉字被拆在两个 chunk、单 chunk 含多条 `data:` 事件、以及中途触发 `AbortController.abort()`，验证不乱码、不丢帧、立刻终止读取不泄漏。
3. **长任务提醒防骚扰边界**：对恰好 `=120m`、标题匹配会议正则、全天任务、重复任务调用 `isEligibleLongTask` 均返回 `false`；同一任务忽略后改属性不重弹；连续忽略 3 个不同长任务后 `shouldOfferMute` 返回 `true`。
4. **Rust 宿主非法边界输入拦截**：`set_close_behavior("invalid")`、`set_server_port(80)` / `set_server_port(0)`、`set_layout` 极端越界值、`update_shortcut` 传入无法解析键串或与其他动作冲突的键串，均必须返回 `Err(...)` 且不覆写原配置文件。

---

## 四、测试隔离与执行红线（仓库专属纪律）

执行任何自动化测试或新增用例时，必须遵守本仓库已沉淀的工程红线（详见 `docs/qa-suite.md` 与 `AGENTS.md`）：

1. **强制隔离用户数据目录**：任何自起 Uvicorn 或触碰 `sync_engine` / `backup` 的测试与 Playwright 脚本，**必须**注入临时 `CLARA_DATA_DIR=<tmp_dir>`，严禁连到 `backend/data/clara.db`（防触发真实 WebDAV 同步与自动备份）。
2. **后端 SessionLocal 模块级绑定**：`agents` 与 `services/workflows.py` 存在 `from database import SessionLocal` 的模块级绑定，新增测试必须复用 `conftest.py` 的 `fresh_db` / `client` fixture，严禁私自覆写 `app.dependency_overrides`。
3. **LLM 替身单点注入**：确定性测试一律只 patch `services.llm.call_llm`，不向外部模型发真实请求；真实层测试由 `CLARA_QA_REAL=1` / `CLARA_QA_WEBDAV=1` 独立门控。
4. **跨午夜与相对日期稳定性**：涉及「今天/明天/下周五」的用例必须固定锚点时间（如周三 `09:00`）或使用日期窗口断言，避免跨日飘红。

---

## 五、分阶段落地建议

| 阶段 | 目标 | 执行命令 / 产物 |
|---|---|---|
| **Phase 1（补齐最大短板）** | 安装 `vitest`，为模块 07 的 `src/lib/{syntax,rrule,api,taskWrites,taskStore,longTaskPrompt,sse}.ts` 建立纯函数单测套件 | `npx vitest run` |
| **Phase 2（Rust 宿主加固）** | 在 `src-tauri/src/lib.rs` 补齐参数校验、路径清洗与快捷键冲突的 `#[cfg(test)]` 单元测试 | `cd src-tauri && cargo test` |
| **Phase 3（后端高危边界补漏）** | 对照模块 01~06 清单核查现有 93 个 `test_*.py`，补齐并发双写、ZipSlip/畸形载荷、FTS5 保留词、SSE 优雅退出等专项边界用例 | `conda activate clara && cd backend && python -m pytest -q` |
| **Phase 4（前端组件与 E2E 扩面）** | 引入 Testing Library 覆盖 `isComposing` 与核心交互；扩展 Playwright 覆盖「创建→拖拽→搜索→撤销→统计」主干 E2E | `npm run lint && npx tsc --noEmit && npm run smoke:split` |
