# C8-tech-debt 盘点

> 对象：`docs/tech-debt.md`（250,517 B / 617 行，单 H1，按 `- **日期 标题**` 条目组织；最长单行 4,794 B）。
> 方法：全文按 20–24 行分段读完（未抽样）；每个顶层条目为一行，状态不同的子项拆行；「已修复」声称以 git log / 代码 grep 抽查 17 处（见 D5 节证据）。字节为按条目内占比估算（单行内无法精确切分），总误差 < ±3%。
> 阅读日：2026-12-22。

## 总量与分布

| 分类 | 字节 | 占比 | 说明 |
|---|---:|---:|---|
| D3 历史叙事（已闭环） | 137,482 | 55.1% | 批次落地 / 审查修复记录，内容只描述当时怎么改 |
| K-rationale 取舍理由（须保留） | 94,049 | 37.7% | 仍有效的设计取舍、用户拍板、明确禁区；其中约 7 KB 与模块文档重复（见 D4） |
| K-open 开放债 / 下一步 | 12,010 | 4.8% | 约 40 项（去重后），散落在 38 个条目的「遗留 / 待办 / 登记不修」尾巴里 |
| D5 过时 / 矛盾 | 5,562 | 2.2% | 19 处与当前代码 / 其他文档 / 同文件后条目矛盾（全部附证据） |
| D4 重复 | 600 | 0.2% | 同文件内重复；另有 ~7 KB 与 search/ai-pipeline/chat-comm/ai-ingest/sync-backup/model-providers 文档重复（计入 K-rationale） |
| H（可与测试/lint 互证） | ≈2,000 | 0.8%（K-rat 子集） | 见「H 候选」节，不重复计字节 |
| 空行 / 换行 | ≈814 | 0.3% | |
| **合计** | **250,517** | 100% | |

**核心结论**：55% 是已闭环历史，可整体归档；真正必须「排期前先读」的内容（K-open + K-rationale）约 106 KB，仍太大——其中 K-rationale 的 60% 已在模块文档有落点，tech-debt.md 可以收缩到一份 ≤15 KB 的「开放债清单 + 不可推出取舍」。

## 条目表

| # | 位置(行号) | 日期 | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|---:|
| 1 | 1–8 | — | 文档头 + 历史重写注记（旧哈希仅锚点） | K-rationale | filter-branch 重写后哈希失真，按主题 grep | 保留为文件头 | 752 |
| 2 | 9 前半 | 12-21 | 统计洞察超时静默吞掉修复 | D3 | `34d8027`；真机复验 run 20261221-132659 | 归档 | 3200 |
| 3 | 9 遗留 a/c/d/f | 12-21 | retry=False 未套 icebreak/minutes/ingest | K-open | grep `retry=False` 仅 routers/stats.py、services/stats.py | 保留 | 900 |
| 4 | 9 遗留 b/e/g/h | 12-21 | 重试叠加/超时文案/缓存逐出取舍 | K-rationale | 后台工作流无截止可接受 | 保留 | 700 |
| 5 | 9 顺带 i/ii | 12-21 | AGENTS.md 视图名待改；粗体标记直显 | K-open | AGENTS.md 仍写「案头简报/时间与精力/周期复盘」 | 保留 | (含上) |
| 6 | 10 | 12-21 | 错误轮气泡被重拉抹除 + autostart 误报 | D3 | vitest 71→81；`markErrored` 已落地 | 归档 | 1800 |
| 7 | 10 登记 | 12-21 | refreshKey 重拉仍抹错；StatsChat 未迁 | K-open/K-rat | 低频取舍 + 待迁 | 保留 | 678 |
| 8 | 11 | 12-18 | 长任务拆解与替换式排期闭环 | D3 | AGENTS.md 状态总览已登记 | 归档 | 1986 |
| 9 | 12 前半 | 12-16 | IME 组合态守卫 18 处收口 | D3 | `625e285`/`f963960`；legacy-scan 11→4 | 归档 | 1700 |
| 10 | 12 登记不做 | 12-16 | 本地 ESLint 规则不做（用户拍板） | K-rationale | 仓库无本地规则先例 | 保留 | 400 |
| 11 | 12 待办 | 12-16 | manual-tests IME-1…9 待人工回填 | K-open | 组合态自动化不可驱动 | 保留 | 263 |
| 12 | 13 前半 | 12-11 | 全维审计四批双轴审查清零 | D3 | `day_overload_check` 下沉等 | 归档 | 1800 |
| 13 | 13 取舍①–⑦ | 12-11 | 用户拍板维持的 7 条既定取舍 | K-rationale | 锁定 test_qa_* 契约 | 保留 | 1227 |
| 14 | 14 | 12-10 | ui-convergence 收口 + 后续批项①–⑦ | K-open | summary-report.md；AGENTS.md「下一步」同述 | 保留（D3 部分归档） | 2491 |
| 15 | 15 | 12-10 | 票 15 登记：tint/focus 后续 + 事故留痕 | K-open/K-rat/D3 | ①② 与 L14 重复（D4）；防再犯纪律已在 AGENTS.md | 精简保留防再犯 | 2065 |
| 16 | 16 | 12-08 | 压缩空正文修复（DeepSeek 族级放宽） | D3/K-rat | `_is_deepseek_thinking`；漂移红观察 | 归档；保留漂移红口径 | 2153 |
| 17 | 18 | 11-24 | 发版前八模块验收批 | D3 | RELEASE_ACCEPTANCE.md 存在 | 归档 | 1700 |
| 18 | 18 待办 | 11-24 | 真实层复跑 + RELEASE_ACCEPTANCE 终稿 | K-open | AGENTS.md 下一步主任务 | 保留 | 711 |
| 19 | 19 | 11-24 | 打包冒烟脚本化（build_backend.py） | D3 | 已落地 | 归档 | 800 |
| 20 | 19 留登记 | 11-24 | TZID+VTIMEZONE 不在冒烟关 | K-open | 冒烟仅 health/jobs | 保留 | 234 |
| 21 | 20 前半 | 11-23 | 七维度 QA 批（108+11+10 例） | D3 | qa_helpers / pytest.ini markers | 归档 | 2000 |
| 22 | 20 事故沉淀 | 11-23 | 测试基建事故四起纪律 | K-rationale | conftest client fixture 铁律等 | 保留 | 800 |
| 23 | 20 观察 | 11-23 | _MAX_ITEMS_PER_SOURCE 新源绕过；留人工 | K-open | data_ingest.py | 保留 | 311 |
| 24 | 21 | 11-23 | 架构二轮后真机模拟批 | D3/K-rat | 60/21 密度；双机关 A 自动同步 | 归档；口径保留 | 1999 |
| 25 | 23 | 11-18 | 架构深化第二轮（chat_turn/sync/taskStore） | D3 | `e16175d` taskStore | 归档 | 1700 |
| 26 | 23 ③/待补 | 11-18 | 时间决策全量委托收口留待真机；DW 系列 | K-open | finder.py / engine.py | 保留 | 591 |
| 27 | 25 | 11-17 | 架构深化批 8 单元（row_codec/sse_kit…） | D3/K-rat | 裁定不做 + 薄委托方法论 | 归档；方法论保留 | 2882 |
| 28 | 26 | 11-17 | v1.1.0 真机批（5 缺陷修复 + 观察项） | D3/K-rat | JSON null 三路修复等 | 归档；观察项保留 | 3440 |
| 29 | 27 | 11-17 | 二轮修复三批（21 提交）+ 复审裁定不修 | D3/K-rat | 裁定不修清单 | 归档；裁定保留 | 4136 |
| 30 | 28 | 11-17 | 回撤日程模板（用户裁定价值不足） | D3/K-rat | 旧库物理表保留不重建 | 归档；取舍保留 | 799 |
| 31 | 29 | 11-17 | 回撤出行预留 + 存模板弹窗修复 | D3/K-rat | 覆盖层状态不依赖点外关闭锚点 | 归档 | 1153 |
| 32 | 30 | 11-17 | 产品建议四批（撤销栈/toast/PNG 导出） | D3/K-rat | 待真机①；取舍②–⑥ | 归档；取舍保留 | 1670 |
| 33 | 32 | 11-12 | 重复系列实例语义修复（三问批） | D3/K-rat | `_shift_weekly_byday`；R-1~8 待回填 | 归档 | 1541 |
| 34 | 34 | 11-12 | 全局文字按钮统一（扁平化定稿） | D3/K-rat | tokens.css 四族单源（DESIGN.md 已收） | 归档 | 1415 |
| 35 | 36 | 11-11 | minutes 卡三件套对齐 | D3 | — | 归档 | 1062 |
| 36 | 38 | 11-11 | .ics 日历导入落地 | D3 | ①widget 陈旧已被 L23 闭环（D5） | 归档 | 1891 |
| 37 | 39 | 11-11 | 幕僚长大脑截断修复 | D3/K-rat | call_llm_json 伞方法论 | 归档 | 974 |
| 38 | 40 | 11-11 | 确认卡三件套统一（四类卡） | D3/K-rat | 用户拍板；有意不扩清单 | 归档；取舍保留 | 1561 |
| 39 | 41 | 11-11 | 排期草案编辑态逐条删除 | D3 | — | 归档 | 734 |
| 40 | 42 | 11-10/11 | 会后纪要→行动项三批落地 | D3/K-rat | 新取舍 5 条；120 分后续 4 项 | 归档；取舍保留 | 3089 |
| 41 | 43–51 | 11-08 | 统计报告页全面重构（八子项） | D3 | 已被 12-19 幕僚案头重构再覆盖 | 归档 | 3513 |
| 42 | 52 | 11-07 | 统计 120 分档四项（周报自动化） | D3/K-rat | 两入口有意分叉；自定义范围砍 | 归档；取舍保留 | 1780 |
| 43 | 53 | 11-06 | 统计报告页重设计四批 | D3 | 含勘误留痕 | 归档 | 1100 |
| 44 | 54 | 11-06 | 统一搜索四档落地 | D3/D4 | 取舍六条见 search.md §六 | 归档 | 937 |
| 45 | 55 | 11-06 | 打包版测试数据泄漏清账 | D3/D5 | 「dev 测试数据行为不变」已被 11-15 零灌入推翻 | 归档 | 738 |
| 46 | 56–60 | 11-05 | 打包链 litellm 四层窟窿 + 依赖减肥 | D3/K-rat/D5 | lark_oapi 与 Nuitka 两处过时 | 归档；llms 保留/冒烟关卡保留 | 2777 |
| 47 | 61–65 | 11-05 | 快捷键三修 + 连接错误分类 | D3/K-rat | conn-error 文案协议约定（H） | 归档；协议保留 | 3033 |
| 48 | 66–71 | 11-05 | 采集同步链三连修 | D3/K-rat/K-open | 时间升级自动化后续项 | 归档；取舍保留 | 2605 |
| 49 | 72–79 | 11-05 | 结构化源零 LLM 直映射 | D3/K-rat | 排期触发面五处（用户拍板） | 归档；取舍保留 | 4897 |
| 50 | 81–89 | 11-05 | 私人秘书对话智能真机专批（七修） | D3/K-rat | 取舍①–⑦；sim 脚本资产 | 归档；取舍保留 | 5113 |
| 51 | 91–96 | 11-04 | 手动刷新 + 采集全链日志 + 熔断闸移除 | D3/K-rat | 用户拍板「数据同步永不拦」 | 归档；取舍保留 | 3521 |
| 52 | 98–100 | 11-04 | 真机日志批：409 净化 + settle 422 | D3/K-open | 按卡一次 settle 登记后续优化 | 归档 | 1460 |
| 53 | 102–107 | 11-04 | 通知分轨重构（三轨口径） | D3/K-rat | 用户产品决策 | 归档；口径保留 | 1854 |
| 54 | 109–116 | 11-04 | 启动体验三修 + 消息生命周期四层 | D3/K-rat/K-open | 托盘角标登记后续 | 归档；框架保留 | 3823 |
| 55 | 118–133 | 11-03/04 | 记忆模块九批（选型裁定 + 偏差） | D3/K-rat/K-open | Letta/Engram 不引入；锚形态直消费后续 | 归档；裁定保留 | 4939 |
| 56 | 134–156 | 11-02 | 真机三轮终极测试批（四问题 + 续批） | D3/K-rat/K-open | 测试观察不修 ~10 项 | 归档；观察项保留 | 7234 |
| 57 | 158–166 | 11-01 | AI 全链九批优化落地取舍 | D3/K-rat/K-open | 假日禁排不做；锚消费后续 | 归档；取舍保留 | 2443 |
| 58 | 168 | 11-01 | 优化批 3 两项「评估后不做」 | D4/D3 | 与 L159 逐字重复 | 删除（指向 L159） | 1183 |
| 59 | 170–173 | 11-01 | 优化方案定稿：解禁 7 / 维持不做 20 | K-rationale/D3 | 覆盖历史「不做」条目的权威口径 | 保留 | 2966 |
| 60 | 175–178 | 10-26 | 夜间重要整理重写 + 草案卡对齐 | D3/K-rat | 预排只产卡不写库（用户指令） | 归档；语义保留 | 2012 |
| 61 | 180–190 | 10-26 | 日程助手提速六批取舍 | D3/K-rat | Map 并发限 3；宁漏勿误等 | 归档；取舍保留 | 3967 |
| 62 | 191–199 | 10-26 | 对话上下文压缩体系取舍 | D3/K-rat/D4 | 机制在 ai-pipeline.md §3 | 归档；指向文档 | 2128 |
| 63 | 200–204 | 10-26 | 数据源页无来源批（每条建议必有来源） | D3/K-rat | 用户产品规则 | 归档；规则保留 | 1521 |
| 64 | 205–209 | 10-25 | 真机三问题批取舍 | D3/K-rat | 报告类卡由过期清理收 | 归档 | 1354 |
| 65 | 210–218 | 10-25 | 启动补账收敛 + 草案卡修缮取舍 | D3/K-rat | 晨间 180min 整跳；静默不推渠道 | 归档；取舍保留 | 2214 |
| 66 | 219–226 | 10-25 | 功能边界批（三批）取舍 | D3/K-rat | 边界一句话（原始数据止步数据源页…） | 归档；边界保留 | 2440 |
| 67 | 227–234 | 10-24 | 收件箱/数据源排期统一批（auto_apply 退役） | D3/K-rat | 物理列残留无害 | 归档 | 2011 |
| 68 | 235–243 | 10-24 | 高可信数据源直通批取舍 | D3/K-rat/K-open | Composio 未标域待接入时补 | 归档；取舍保留 | 2384 |
| 69 | 245–250 | 10-24 | 数据源页单条操作批取舍 | D3/K-rat | 双视图并发观察项 | 归档 | 1370 |
| 70 | 252–258 | 10-23 | 数据源页三批取舍 | D3/K-rat/K-open | 「schedule 出口不标」已被 L221 推翻（D5）；可选增强 3 项 | 归档；剔除过时项 | 1828 |
| 71 | 259–268 | 10-23 | 采集提频 + 溯源持久化 + 教练溯源 | D3/K-rat/D5 | QA 不接溯源已被 L171 解禁 | 归档；取舍保留 | 4441 |
| 72 | 270–277 | 10-23 | 渠道推送取舍 8 条 | K-rationale/D4 | chat-comm.md 已收 | 指向 chat-comm.md | 1770 |
| 73 | 279–284 | 10-23 | 对话智能三连修复取舍 | D3/K-rat | router 注入 6 条历史 | 归档 | 2570 |
| 74 | 285–295 | 10-23 | 聊天通讯二批（企微/微信）取舍 | K-rat/K-open | aibot 冒烟待验；CM-7~10 待人工 | 保留 | 2743 |
| 75 | 297–308 | 10-23 | 聊天通讯渠道落地取舍 12 条 | K-rationale/D4/D3 | 群聊不做（用户定案）等；chat-comm.md 已收 | 指向 chat-comm.md | 2214 |
| 76 | 309–313 | 10-23 | 真机三修复（lark 回帖/loop/secret 回显） | D3/D5 | lark ws loop hack 已随 lark_oapi 退役 | 归档 | 1347 |
| 77 | 314–317 | 10-23 | 真机二轮三修复 | D3 | — | 归档 | 1069 |
| 78 | 318–321 | 10-23 | 真机三轮三修复 | D3 | — | 归档 | 933 |
| 79 | 322 | 10-23 | 飞书单聊事件 ERROR 噪音 | D3/K-rat | 逐事件注册不做全局兜底 | 归档 | 478 |
| 80 | 323 | 10-22/23 | 任务依赖功能整链撤除 | D3/K-rat | 用户决策；git 02b09c5 可找回 | 归档；决策保留 | 882 |
| 81 | 324–331 | 10-22 | 场景用例八例补强取舍 | K-rat/D5 | 「会议尾缓冲无可见块」「节假日无 API」已过时 | 保留；剔除过时项 | 2233 |
| 82 | 332–339 | 10-22 | 对话自然语言设置落地取舍 | D3/K-rat | 偏好规则是软约束 | 归档；取舍保留 | 1914 |
| 83 | 340–345 | 10-22 | 分级提前量 + Toast 操作按钮取舍 | D3/K-rat/D5 | 「系统通知无操作按钮」已被可操作 toast 推翻 | 归档；剔除过时项 | 1607 |
| 84 | 346–349 | 10-22 | 完成态地基取舍 | D3/K-rat | done_at 不进 config_backup | 归档 | 1231 |
| 85 | 350–356 | 10-22 | 冲突让位闭环取舍 6 条 | K-rationale | displace 不出改期卡 / 不施加日预算 | 保留 | 1507 |
| 86 | 357–363 | 10-22 | 真机四问题 + 智能体全链日志取舍 | D3/K-rat/D5 | 「快照含 API key 明文」与 L13 零凭据契约矛盾 | 归档；剔除矛盾项 | 2078 |
| 87 | 364–376 | 10-21 | Track B 幕僚长子图落地取舍 | D3/K-rat/D5 | 直排绕过画像（用户拍板）；「Task 无完成列」「两链并存」过时 | 归档；取舍保留 | 3533 |
| 88 | 377–387 | 10-21 | 排期子图落地取舍 10 条 | K-rationale | no_slot 不自动挪期；通勤静态常量 | 保留 | 2824 |
| 89 | 388–392 | 10-21 | 谎报修复 + 指令系统定稿 | D3/K-rat | 「指令就是指令」精确匹配（用户定案） | 归档；定稿保留 | 3259 |
| 90 | 393–396 | 10-21 | 真机三问题（常驻渲染/思考剥离/clear） | D3/K-rat/D5 | /clear 宽松正则已被 L391 退役 | 归档 | 2040 |
| 91 | 397–404 | 10-21 | 私人秘书化复查五批取舍 | D3/K-rat/D5 | 「vitest 不引入，tsc 为准」与 L9/L10 矛盾 | 归档；剔除矛盾项 | 2727 |
| 92 | 405–412 | 10-20 | 私人秘书化六批取舍 | D3/K-rat | Session 跨线程铁律等 | 归档；铁律保留 | 2106 |
| 93 | 413–422 | 10-20 | 定时任务四批取舍 | D3/K-rat/K-open/D5 | 「prep/hardtask 无独立开关」与 models.py 矛盾 | 归档；剔除矛盾项 | 1991 |
| 94 | 423–429 | 10-20 | 收件箱智能排期二次修订取舍 | D3/K-rat | 批量按钮退役全走对话 | 归档 | 1560 |
| 95 | 430–433 | 10-20 | 个性化页四点取舍 | D3/K-rat | 冲突拦截仅前端；冲突对人工静态判定 | 归档 | 1005 |
| 96 | 434–444 | 10-20 | 三需求五批次取舍 | D3/K-rat/D4/D5 | 「router 不注入历史」已被 L281 推翻；L443 与 L428 重复 | 归档 | 2678 |
| 97 | 445–449 | 10-18 | 排期助手两场景三修复取舍 | D3/K-rat | insisted 撞 busy 照落（意志优先） | 归档；取舍保留 | 1357 |
| 98 | 450–456 | 10-18 | 真机三问题批 2-4 取舍 | D3/K-rat | 天气是环境事实非用户意志 | 归档 | 1812 |
| 99 | 457 | 10-18 | dev 边车拉起策略变更（用户决策） | K-rationale/D4 | AGENTS.md 已收「dev 固定端口不自动拉起」 | 指向 AGENTS.md | 998 |
| 100 | 458–467 | 10-17 | 排期优化批 3 取舍 | D3/K-rat/D5 | 「全量 history 不注入」已被 router 注入推翻 | 归档 | 2980 |
| 101 | 469–475 | 10-16 | PRD 查漏补缺（两修 + 四登记） | D3/D5/K-rat | 过载熔断闸已被 L95 移除；缓冲块/信任阈值已落地 | 归档；保留⑥ category 截断不改 | 2865 |
| 102 | 476–481 | 10-16 | chat 流式打字机 + Markdown 取舍 | D3/K-rat | json_mode 四分支不流式（技术约束） | 归档；取舍保留 | 1520 |
| 103 | 482–488 | 10-16 | 阶段二手写区落地取舍 | D3/K-rat/D5 | modified 不回流 / ReAct 未做 / 系列展开 均已落地 | 归档；保留 evidence 语义定案 | 2447 |
| 104 | 489 | 10-16 | 采集编排取舍（预算共享；graph.py 不迁） | K-rationale/D3 | 定案不迁 graph.py | 保留 | 918 |
| 105 | 490 | 10-16 | 飞书 MCP 通道全链移除 | D3/K-open | 钉钉 MCP 卡待 dws 实测后删 | 归档 | 921 |
| 106 | 491–496 | 10-16 | lark-cli 真机回填与授权检测修复 | D3/K-rat | ok_contains 格式绑定 | 归档 | 2337 |
| 107 | 497–504 | 10-15 | CLI 工具第四源风险与取舍 | D3/K-rat/K-open | 打包形态 PATH 冒烟待验 | 归档；取舍保留 | 2058 |
| 108 | 505–509 | 10-15 | 跨天重复日程双防线 | D3/K-rat/K-open | 指纹剔除集只覆盖顶层键 | 归档 | 1645 |
| 109 | 510–517 | 10-15 | 数据价值筛选 120 分配套 | D3/K-rat/D5 | 窗口 72h/168h；markitdown 已换 doc_converter | 归档 | 2667 |
| 110 | 518–524 | 10-15 | 采集降噪与每源配置面板撤销 | K-rationale/K-open | 用户定案；Obsidian/钉钉映射待实测 | 保留 | 2641 |
| 111 | 525–528 | 10-15 | 数据接入页验证链路七问题 | D3/K-rat/K-open | MCP 联调待手测；enrich 排期再议 | 归档 | 2619 |
| 112 | 529–538 | 10-14 | 数据采集提炼 80/100 分遗留 10 条 | K-rationale/D4 | ai-ingest.md §十二已收 | 指向 ai-ingest.md | 1844 |
| 113 | 539–544 | 10-11 | init_llm 封装遗留 5 条 | D3/K-rat | reasoning_content 剥离；引擎版本钉段 | 归档 | 1457 |
| 114 | 545–549 | 10-09 | 阶段二开工准备遗留三项 | D3 | 全部已落地（coach 分支/前夜综述/替身化） | 归档 | 1478 |
| 115 | 550 | 10-09 | 窗口/栏宽持久化审查（无 bug） | D3/K-open | 边缘弱点①②③「排期新工作再评估」 | 归档；弱点保留 | 1634 |
| 116 | 551–563 | 09-20 | 阶段二配套层遗留 12 条 | D3/K-rat/D5 | 「无清空入口」「无取消重试」「Toast 借提醒管线」均已过时 | 归档；保留单线会话口径 | 2088 |
| 117 | 564 | 09-18 | Composio + MCP 双路接入遗留 | D3/K-open/K-rat | Composio 卡配置钮；MCP 联调待手测 | 保留待手测项 | 726 |
| 118 | 566 | 09-17 | widget 编辑重复日程双 422 修复 | D3/K-open | 「恢复为重复」通道后续项 | 归档；后续项保留 | 1299 |
| 119 | 567 | 09-14 | 全量业务逻辑审查修复 13 项 | D3/K-rat | 登记不修 5 条 | 归档 | 2109 |
| 120 | 568 | — | 下一步=阶段二真机冒烟（已完成） | D3/D5 | 「seed 按当天固定」已被零灌入推翻 | 归档 | 853 |
| 121 | 569 | 09-13 | 写路径已知取舍 5 条 | K-rationale | 排期写回失败仅日志；PATCH 不串行化 | 保留 | 617 |
| 122 | 570 | 09-13 | 数据加载取舍 + dateOffset 跨午夜 bug | K-rat/K-open? | api.ts 窗口记账已改绝对 epoch day；未见针对 tasks[].dateOffset 的专项提交 | 保留（标注疑已修） | 810 |
| 123 | 571 | — | 视图遗留 4 条 | D5/K-open/K-rat | 「列表仅装饰」已被议程视图推翻；待办完成态已做 | 剔除过时；保留 3 条 | 392 |
| 124 | 572 | — | 月视图已知取舍 2 条 | K-rationale | 拖动中切视图；矮窗口截断 | 保留 | 184 |
| 125 | 573 | — | 重复规则已知边界 | D3/K-rat | 跨天 weekly 重锚 / 拖动改时间 已被 11-12 三问批修复 | 归档；保留 UNTIL/挖空锚取舍 | 1234 |
| 126 | 574 | 09-15 | 设置模块配套取舍 4 条 | K-rationale | 诚实接受口径（用户确认）；首帧闪烁守数据归 Python | 保留 | 761 |
| 127 | 575 | 11-06 | 八功能批 A–E 登记项 ①–⑪ | D3/K-rat/K-open/D5 | ①②闭环；④「不扩 agenda」与 ScheduleCanvas 矛盾；CalDAV 不做 | 保留取舍；剔除④ | 1760 |
| 128 | 576–581 | 11-11 | litellm 打包裁剪登记项 | K-rationale/D4/H | model-providers.md 打包裁剪节已收；两道验证纪律 | 指向 model-providers.md | 1903 |
| 129 | 582–590 | 11-14 | 同步备份落地登记项 8 条 | K-rationale/D4/K-open | sync-backup.md 已收（自述勿重复登记） | 指向 sync-backup.md | 2052 |
| 130 | 591–595 | 11-15 | 迭代四（三端一致）登记项 4 条 | K-rationale/D4 | 只合并不覆盖；30s 收敛下限 | 指向 sync-backup.md | 951 |
| 131 | 596–599 | 11-16 | 打包真机七问题批登记项 3 条 | K-rationale | 启动等待 60s；统计问答非实时 | 保留 | 894 |
| 132 | 600–604 | 11-16 | 同步真机二轮修复登记 | D3/K-rat | LWW 未来时间戳无防御 | 归档；取舍保留 | 1133 |
| 133 | 605–608 | 12-07 | ui-convergence 票 03 登记 | D3/K-rat/H | 未定义变量回退 30 处已收编（grep 0 处）；memo 纪律 | 归档；纪律保留 | 1488 |
| 134 | 609–613 | 12-07 | 票 04 登记 | D3/K-rat/H | 分钟级降淡取舍；Session 漂移实证 | 归档；取舍保留 | 1368 |
| 135 | 614–617 | 12-07 | 「不重复」改完日程消失修复 | D3/K-rat | 非回归澄清；用户库残留说明 | 归档 | 1334 |

## 仍然开放的技术债/下一步（必须保留）

| # | 日期 | 事项 | 涉及文件 |
|---|---|---|---|
| O1 | 2026-12-21 | 同类 130s 页面级 LLM 调用 `icebreakTask` / 会后纪要 `submitMinutes` / `runIngestAndWait` 未套用 `retry=False`（grep 确认仅 stats 两处落地） | backend/routers/ai_coach.py、services/stats.py（先例） |
| O2 | 2026-12-21 | `_INSIGHT_CACHE` 无 single-flight，快速切范围重复生成（可加 per-days 在途锁） | backend/services/stats.py |
| O3 | 2026-12-21 | 思考模型单次 >120s 洞察恒回落规则文案——是否对洞察关思考 / 走 aux 槽，产品决策未动 | backend/services/stats.py、llm.py |
| O4 | 2026-12-21 | 设置页 14 处 `name === "TimeoutError" ? … : …` 三目可抽 `isTimeoutError(e)` 谓词 | src/components/SettingsDialog 及设置子页 |
| O5 | 2026-12-21 | `StatsChatPanel` 仍以本地 `hadError` 跟踪错误轮，未迁 `buf.markErrored()` | src/components/StatsChatPanel.tsx |
| O6 | 2026-12-21 | AGENTS.md 两处统计页视图名待改（设计名「案头简报/时间与精力/周期复盘」→ UI 标签「概览/时段与习惯/周报月报」）；洞察总评首行 `**粗体**` 直显、周报 CJK 紧邻 `**` 不渲染 | AGENTS.md、src/components/ReportsPanel.tsx |
| O7 | 2026-12-16 | manual-tests IME-1…9 真机用例待人工回填 | docs/manual-tests.md |
| O8 | 2026-12-10 | ui-convergence 后续批项：① `:focus-visible` 散落 20+ 文件收编 tokens.css ② 语义 tint 淡底色板令牌化 ③ 全站 `prefers-reduced-motion` 策略 ④ `StatsChatPanel` 斜杠联想点击 `/clear` 竞态 ⑤ `DataSettings` 全新空库 StrictMode 首访 `integration_settings.id` UNIQUE 409（后端 `get_or_create` 并发） ⑥ S2 性能脚本不含议程视图切换 ⑦ 根目录 3 个未跟踪文件清理 | src/tokens.css、src/components/DataSettings.tsx、backend/services/integrations.py、scripts/perf |
| O9 | 2026-12-10 | 人工侧真机验收：按 rc8-manual-gui-rerun.md 重打安装包集中复核 + RC8 安装形态退出冲刷/升级恢复/启动时间 | .scratch/ui-convergence/rc8-manual-gui-rerun.md |
| O10 | 2026-11-24 | 真实层复跑（真实 LLM 13 例含 Bug#4 仲裁终验 + 真实 WebDAV 三轮含 RC8 R3）+ `qa-test-bb11…` 残留目录清理 + RELEASE_ACCEPTANCE.md 终稿（凭据待用户落 `backend/tests/.qa_env`） | backend/tests/RELEASE_ACCEPTANCE.md、tests/test_real_* |
| O11 | 2026-11-24 / 11-11 | TZID+VTIMEZONE（.ics 深链）运行时冒烟不在打包关卡，下次正式打包专打；aibot `--collect-submodules` 冒烟同批待验 | backend/build_backend.py |
| O12 | 2026-11-23 | `_MAX_ITEMS_PER_SOURCE=20` 消费点单源在 fetch 层，新源接入路径绕过即全量进卡（低优先）；DW 系列 / 退出冲刷 CTRL_BREAK / 夜间锚点过夜 留人工 | backend/services/data_ingest.py、docs/manual-tests.md |
| O13 | 2026-11-23 / 11-18 | DW-5 widget 双窗；拖拽三问双窗一致性 / ics 导入与采集后 widget 刷新 / 主窗历史翻页 / 撤销后双窗刷新 待真机 | docs/manual-tests.md、src/lib/taskStore.ts |
| O14 | 2026-11-18 / 11-17 | 时间决策全量委托收口（finder 委托共享内核，候选 6 蓝图）留待真机验证排期质量 | backend/agents/scheduler/finder.py、engine.py |
| O15 | 2026-11-17 | 自动备份 7 天滚动 prune 择时验证；打包形态抽查单；Windows toast 按钮与 AUMID 开发态名称真机验证 | backend/services/backup.py、src-tauri/src/lib.rs |
| O16 | 2026-11-12 | manual-tests R-1~8 重复实例三问真机回填 | docs/manual-tests.md |
| O17 | 2026-11-11 | 会后纪要 120 分后续：纪要数据源自动接入（飞书妙记 lark CLI）/ 决议沉淀记忆 / 远程渠道确认推送 / 统计「会议行动项达成率」 | backend/agents/strategist、services/stats.py |
| O18 | 2026-11-05 | 既有无时间待办 + 源侧加时间 → 理想行为是补时间升级进日历，现跳过不重复建（经 update_task 单点实现） | backend/services/data_ingest.py |
| O19 | 2026-11-05 | inbox 直映射 notes=None（源备注藏在 body JSON）按源适配；Composio 未标域待 Notion/日历类接入时补 `_COMPOSIO_FETCH_ACTIONS`/`_MCP_DOMAINS` | backend/services/data_ingest.py |
| O20 | 2026-11-04 | 「确认全部」按卡一次 `settleProposalItems(idx[])` 少 N-1 次请求（需 App 层拆落库/收缩两段 API） | src/App.tsx、src/components/DataSourcePanel.tsx |
| O21 | 2026-11-04 | 托盘/任务栏角标（Rust 侧 badge）登记后续 | src-tauri/src/lib.rs |
| O22 | 2026-11-03 / 11-01 | 锚形态直消费（finder 硬过滤读 memory_rules 锚而非文本解析）——需注入契约演进（三键红线），收益暂不敌契约手术风险 | backend/agents/scheduler/finder.py、services/ai_data.py |
| O23 | 2026-11-02 | 测试观察不修 ~10 项：/compact 无事可做时 compacted=0 无 reason；「给钟点+你定也行」判 fuzzy；无指代改期猜最近任务；中英混合「3pm」被按时差改早八；删除同名多条只删最近；歧义删除文案未列候选；直落路径不出差旅「路上」条目；口述星期与库日期错位未纠偏；体检 insisted 后附注缺「上午空腹」 | backend/agents/nodes.py、parsing.py |
| O24 | 2026-10-26 | jobs 行 `chat_autocompact` 恒无 last_run_at（可选 ChatState.last_compacted_at） | backend/services/chat_turn.py、routers/jobs.py |
| O25 | 2026-10-23 | manual-tests CM-7~CM-10 企微/微信真机（凭据探测、单聊收发、互踢回归、扫码接入、过期重扫） | docs/manual-tests.md、backend/services/chat_channels |
| O26 | 2026-10-23 | 数据源页可选增强：原始条目视图（ingestion_items 白盒审计）；聊天面板采集卡与数据源页去重观察 | src/components/DataSourcePanel.tsx |
| O27 | 2026-10-22 | Toast 系列提醒卡只「推迟」无完成入口（低频）；未排期系列不支持完成 | src/components/ReminderToast.tsx、backend/services/tasks.py |
| O28 | 2026-10-21 | 任务触发实时化（建任务即时协助需事件源埋点，日扫已覆盖）P2 | backend/services/workflows.py |
| O29 | 2026-10-20 | `test_auto_schedule_endpoint_ok` 18:30 边界时间敏感抖动观察项 | backend/tests/test_tasks.py |
| O30 | 2026-10-18 | applied 事件载荷未瘦身（tasks 全量 TaskOut 含 notes）；策略槽 now 下限已修 | backend/agents/nodes.py |
| O31 | 2026-10-16 | PRD 补登记③ 任务教练 MCP 材料检索增强 P2（前夜综述检索本地文档产材料清单） | backend/services/mcp_servers.py |
| O32 | 2026-10-16 / 10-15 | 钉钉 MCP 卡待 dws CLI 真机实测后物理删除；Obsidian/钉钉映射表仍 None 待实测 | src/lib/mcpTemplates.ts、backend/services/cli_tools.py、docs/ai-ingest.md §三 |
| O33 | 2026-10-16 | TAGGER LLM 增强开关（TAGGER_PROMPT 预留未接线）P2 | backend/agents/common.py |
| O34 | 2026-10-15 | CLI 打包形态 PATH（GUI 继承精简 PATH 兜底）真机冒烟待验；指纹剔除集只覆盖顶层键；`list_source_actions` enrich 云调用排期再议 | backend/services/cli_tools.py、data_ingest.py |
| O35 | 2026-10-09 | 窗口/栏宽边缘弱点：① get_layout 偶发失败首跑防抖写回以默认值覆写记忆值 ② restore_state 静默吞错后默认几何覆写 `.window-state.json` ③ 插件非原子写 | src-tauri/src/lib.rs、src/lib/tauri.ts |
| O36 | 2026-09-18 | Composio 已连接卡「配置」按钮无操作；MCP tauri dev 联调 + 打包冒烟（docx/pdf/xlsx 实文件）待用户手测 | src/components/DataSettings.tsx、docs/data-mcp.md |
| O37 | 2026-09-17 | 例外行「恢复为重复」通道（删例外实体 + 清该日挖空让主系列复活）后续项 | backend/services/tasks.py、src/components/ScheduleCanvas.tsx |
| O38 | 2026-09-13 | tasks[].dateOffset 跨午夜冻结错位一天（**疑已修**：api.ts 窗口记账改绝对 epoch day，画布有跨午夜锚点；未见专项提交，需真机确认） | src/lib/api.ts、src/App.tsx |
| O39 | — | 视图遗留：周视图「点列头跳日」未做；日历卡片不能反向拖回收件箱；Esc 取消拖拽侧栏项目高亮个别浏览器滞留 | src/components/ScheduleCanvas.tsx、Sidebar.tsx |
| O40 | 2026-11-06 | 心跳 `_overload_advice` 未升级为挪期草案（走 Proposal 卡链）；备份恢复 dev 形态需手动重启后端 | backend/services/workflows.py |
| O41 | 2026-11-14 | 同步表文件全量传输无压缩（gzip 留后续）；`pre-restore-*.db` 安全副本无保留上限 | backend/services/sync_webdav.py、backup.py |
| O42 | 2026-11-05 | 快捷键两列视觉/被占用徽标/Ctrl+Alt+S/断网徽标 真机验证（11-23 批已覆盖大部分，未逐项回填） | docs/manual-tests.md |

## 仍然有效的设计取舍/用户拍板决策（必须保留，去重合并）

| # | 主题 | 取舍 / 决策 | 来源条目 |
|---|---|---|---|
| R1 | 用户底线 | 向量库 / embedding 不引入；记忆框架（Letta / AgentRecall·Engram·Hmem）不 pip 引入，纯手写双层确定性架构（Tier 1 规则四槽 + Tier 2 FTS5） | 11-03/04, 11-01 |
| R2 | 维持不做 20 条（2026-11-01 重评） | 任务依赖、auto_apply、批量按钮、单卡 use_ai、通勤实时路况、no_slot 自动挪期、TURN_LOCK 看门狗、json 分支流式/伪打字机、群聊唤醒、每源采集配置 UI、飞书 MCP、渠道信息进提示词/远程轮流式、两条记忆链合并、dispatcher 级联、category 重排、新独立 cron/事件总线、LLM 响应缓存、夜间四段全并行、ModelProvider 自动故障切换、预路由换 LLM | 11-01 (L172) |
| R3 | 解禁 7 项口径 | 有界工具循环（≤2 跳/默认关）、节假日静态年表（非 API）、JSON 修复重试（仅 schedule 链）、QA 溯源静态摘录、smalltalk temperature 0.7、周回顾条件段、辅助小模型槽——历史「不做」条目以本口径为准 | 11-01 (L171) |
| R4 | 意志优先 | 用户明示钟点撞 busy → conflict_queue 问询（「坚持原时间」可消费）；撞偏好窗/日预算/政务周末照落只附注；`_from_user` 软闸全豁免；no_slot 只问询不自动挪期（挪期是破坏性决策必须用户点头）；rescheduled 不做钟点复核 | 11-05, 10-26, 10-21, 10-18 |
| R5 | 同步 ≠ 排期 | 采集草案跳过排期后验（源数据时间权威，撞期照落让用户自行处理）；采集过载熔断闸整体移除（数据同步永不拦，过载引导归 heartbeat 唯一载体）；排期触发面仅五处且全部有用户输入/确认在环 | 11-05, 11-04 |
| R6 | 功能边界一句话 | 原始数据止步数据源页、AI 沟通产物留对话框、批量确认收口弹窗；定时采集综述全文不进对话框；每条建议必有明确来源（宁缺勿假） | 10-25, 10-26 |
| R7 | 通知分轨 | 打断轨 = 日程提醒 + 会前重推；收件箱轨 = 晨报/前夜/overload/prep/hardtask/brief（信息性）；徽标轨 = 采集轮；chat_sync 无通知；「先降后升」通知不做；未读位点取「面板可见时刻」非 per-message | 11-04 |
| R8 | 记忆四通道仲裁 | 确认制（strategist）不仲裁只纠偏预查；chat_config 走仲裁；反思链走仲裁；手动 CRUD 冲突预检端点；让位闸 signal != user 不得动 user_manual/chat；undo prefer 删行不记纠偏账；REFLECT existing 保持短格式 | 11-03/04, 10-21 |
| R9 | 中文检索 | FTS5 trigram 是短语匹配，三层召回（MATCH → 2-gram 评分 → LIKE）；QA 收件箱保底 20 行 | 11-03/04, 11-02 |
| R10 | 确认卡边界 | 四类条目确认卡统一三件套；delete 卡/preflight/prep/brief 有意不扩；闸门轮次零落库契约、错误行不持久化（防污染 LLM 上下文）；预排草案只产卡不写库；其余 kind 卡「修改」隐藏 | 11-11, 12-21, 10-26, 10-25 |
| R11 | LLM 成本不叠加 | 幕僚长直排绕过画像与裁决（用户拍板）；批量排期零 LLM 走引擎；裁决器 slots 非空才调；json_mode 大 JSON 一律走 call_llm_json 伞 | 10-21, 10-25, 10-21, 11-11 |
| R12 | 流式 | json_mode 分支不流式、无伪打字机（半截 JSON 不可消费）；流中不渲染半截 Markdown，终帧切换；远程轮无打字机 | 10-16, 10-23 |
| R13 | 指令系统 | 「指令就是指令」：COMMANDS 精确匹配本地执行（宽松后缀退役）；/stop 走 abort；远程渠道不识别 /compact | 10-21, 10-26 |
| R14 | 远程渠道 | 群聊 @ 唤醒不做（用户定案仅单聊）；渠道信息不进提示词；对话式确认放弃内联按钮（微信无按钮能力，四渠道统一）；推送不落库；碎片块/采集卡不推渠道；微信 24h 尽力而为；TURN_LOCK 无看门狗 | 10-23 |
| R15 | 用户拍板回撤 | 任务依赖整链撤除（不在心智模型的功能即噪音）；日程模板撤除；出行预留撤除；每源采集配置 UI 撤除；自定义时间范围砍；紧接抑制/首任务今日重点砍；日程助手两轮拟物按钮被否→扁平现代 | 10-23, 11-17, 10-15, 11-07, 10-22, 11-12 |
| R16 | dev/发布纪律 | dev 恒双终端手动启动（只有发布编译 exe）；发布前必重跑 build_backend.py；lark_oapi 已切换自研 feishu_client；自起后端脚本必带 CLARA_DATA_DIR 临时库 + 日志落文件；任何模式启动零灌入测试数据 | 10-18, AGENTS.md, 12-10 |
| R17 | 打包取舍 | litellm.llms 厂商适配器保留（用户拍板：模型选择空间）；~25 小众供应商目录不裁；~150 行 Hidden import ERROR 为正常形态；exe 冒烟为打包固定关卡；exclude 清单升级后两道验证（frozen 模拟 + exe 冒烟）必须重跑 | 11-05, 11-11 |
| R18 | 评估后不做（极简） | get_settings 模块缓存、finalize 合并 commit、_merge_table 收编、get_or_create 四份不抽、router 与取数投机并行、router+classify 合并、TURN_LOCK 分锁、本地 ESLint 规则（IME 守卫仅文档成文） | 11-01, 11-17, 10-26, 12-16 |
| R19 | 全维审计既定取舍 7 条 | 混合批次不剥离 2 分钟事项；单任务不设免 LLM 分支；不做 distinct_days 硬筛；待推表 manifest 原子提交点落 Base；config_snapshot.json 零凭据；详情浮层全天无日期选择器/月视图无 +N；Track B json_mode 增量解码 | 12-11 |
| R20 | 同步备份 | 只合并不覆盖（union 全自动化，覆盖恢复另承担）；LWW 无时钟偏差/未来时间戳防御；仅 Basic Auth；表文件全量传输无压缩；无 ETag 乐观锁；合并导入不删本地行；守卫拦截需手动重置基线无「强制继续」；快照目录不进 zip；30s 收敛下限 | 11-14, 11-15, 11-16 |
| R21 | 假日 / 通勤 / 天气 | 假日禁排硬闸不做（个人日历假日排个人事务天经地义，静态年表 holidays.py 调休表留空）；通勤静态 30 分钟（用户决策不接地图 API）；天气是环境事实非用户意志、指引是提示词级软约束 | 11-01, 10-21, 10-18 |
| R22 | 偏好规则软约束 | finder 十道硬约束不解析规则文本，覆盖不到的偏好宁漏勿误；chat 偏好不与既有规则语义去重；撤销粒度 = 一轮；偏好解析正则复杂形态先行 | 10-22, 10-26 |
| R23 | thinking 参数 | qwen/glm/deepseek 平台默认开思考且与正文共享 max_tokens，「不传参≠关」须族级压；json_mode 短路；max_tokens<2048 小调用不注入；改 `_no_thinking` 后真机探针复验必做（替身测不出） | 10-21, 11-02, 12-08 |
| R24 | 架构铁律 | db Session 全程只在事件循环线程（to_thread 各开 SessionLocal）；模块级 `from database import SessionLocal` 绑定测试一律打源模块属性；HTTP 用例一律 conftest client fixture 严禁覆盖 dependency_overrides；chat 轮 graph 必须在 router 层加载后传入（测试锚点保命）；迁移一律「新 interface + 旧名薄委托续租」 | 10-21, 11-23, 11-18, 11-17 |
| R25 | 测试纪律 | 替身对齐 ORM 消费面（加列批必查）；硬编码未来日期自带到期日，一周未跑全量应预期漂移红；耗时类测量须复跑/同 Session A/B 定谳；流式回归用例 ≥3 帧；gen 密度 60/21（预算闸 480 工时）；双机脚本测试关 A 自动同步；QA 时钟隔离 conftest autouse 恒 False | 10-23, 12-08, 12-07, 11-02, 11-23, 10-25 |
| R26 | 前端性能纪律 | 8 外壳面板 React.memo + props 引用稳定（内联对象/箭头打穿 memo）；画布六组派生 useMemo deps 原始值；`monthGridStart` 链式 memo 勿合回（React Compiler lint 硬要求）；分钟级降淡不随 tick 刷新（常驻不发热优先）；条件挂载面板不可收一次性 CustomEvent（用 props 计数器）；三入口跳转竞态口径各自最优 | 12-07, 11-05, 11-06 |
| R27 | 旧库不重建 | 旧物理表/列保留不重建（schedule_templates、location/travel_mins、auto_apply 列、TaskDependency 显式 DROP 例外、旧空 schedules 表）；历史旧卡不写一次性迁移 | 11-17, 10-24, 10-23, 09-20 |
| R28 | 排期引擎 | planner 单条逐调 plan_slots（O(N²) 可忽略）；引擎尾随缓冲只作用同批；avoid 判定跨午夜只按起点 weekday；两分钟短路 pending 活跃轮豁免；expand_occurrences 近似（不支 INTERVAL）；agent similar 只查新建条目；直排 busy 全窗权威源与场景取数解耦 | 10-26, 11-01, 10-21, 10-17, 10-22 |
| R29 | 采集管线 | Map 并发限 3；窗口 72h/168h（宁重叠不遗漏）；预算模块态重启归零；MCP source_key 用 name；直通无 busy 查重闸；lark 一源两域不做域级开关；todoist/dingtalk/dida365 接入即预开；时间升级/有可解析开始时间即进日历（过去也照抄） | 10-26, 10-15, 10-14, 10-24, 11-05 |
| R30 | 写路径 / 数据加载 | 排期写回失败仅日志；项目无 toast 基础设施；PATCH 不按任务串行化；跨天 end clamp ≤22；未排期待办不分页；「诚实接受」口径（四入口 end ≤ 可视区间终点，用户确认，不采纳 Google/Outlook 全天轴） | 09-13, 09-15 |
| R31 | 设置 | 首帧亮色闪烁（设置在后端，不引入 localStorage，守数据归 Python）；哲学不做 id 存在性校验（防 services→agents 反向依赖）；冲突拦截仅前端；自定义文本直通不做注入防御 | 09-15, 10-20, 10-20 |
| R32 | 删除 / 改期 | 删除确认卡只支持非重复任务且 LLM 唯一命中；displace 系列挡路者不出改期卡、不施加日预算闸；改排期不自动（task_id 非空防御性跳过）；删除预定位壳词表是启发式 | 10-16, 10-22, 10-17, 10-22 |
| R33 | 定时任务 | prep/hardtask 错过即丢无补账；brief 已认领后修改不重跑；workflow_runs 不加 run_key（否决记录）；报点 tick 最坏 4 次并发；夜间 ≥2 件有槽才出卡、NIGHT_PICK_MAX=5；晨间窗外 180min 整跳、补账静默不推渠道 | 10-20, 10-26, 10-25 |
| R34 | 分级提醒 | 分级上限 60 分钟；仅声音档不抬升；推迟计数不对称（系列 this 新建例外不计）；提醒窗操作后 widget 陈旧属同队列 | 10-22 |
| R35 | 提交哈希 | 2026-11-24 历史重写前提交哈希仅作主题锚点，按 `git log --oneline --all \| grep <主题>` 找新哈希 | 文件头 |

## H 候选

| # | 规则 | 当前形态 | 可机械强制的检查 | 难度 | 备注 |
|---|---|---|---|---|---|
| H1 | 自起后端的脚本必带 `CLARA_DATA_DIR` 临时库 + 日志落文件 | 仅 AGENTS.md 文字 + smoke 脚本已带 | 脚本扫描：`scripts/**/*.{mjs,py,sh}` 中 spawn uvicorn/clara-backend 的文件须含 `CLARA_DATA_DIR` 字面（或运行时断言 `os.environ["CLARA_DATA_DIR"]`）；CI 单测 1 例 | 低 | 12-10 事故（真实同步上云）证明值得 |
| H2 | 页面级有客户端截止的 LLM 端点必须 `retry=False` | 仅 L9 (a) 文字 | 映射表测试：前端 `timeoutMs ≤ 130_000` 的端点集合 ↔ 后端 handler 调 `call_llm/generate_*` 时传 `retry=False`；或 run_ingest / minutes / icebreak 服务函数签名断言 | 中 | 当前 O1 未闭环正因无护栏 |
| H3 | `conn-error.ts` 前缀归类依赖后端文案关键词（「无法连接/网络/超时」/「凭据/鉴权」） | 仅协议约定 | 后端测试：枚举 `chat_channels` / integrations 探测 except 文案，断言含至少一个关键词 | 低 | 新增端点漏词即归 unknown |
| H4 | litellm exclude 清单升级后两道验证（frozen 模拟 probe + exe 冒烟） | build_litellm_excludes + probe 六例，手动 | 把 frozen 模拟六例固化为 pytest（标记 `build`），requirements 升级触发 | 中 | 需要构建环境 |
| H5 | 外壳/画布 memo 纪律（props/deps 引用稳定） | React Compiler lint `preserve-manual-memoization` 覆盖链式 memo；其余 code review | `eslint-plugin-react-memo` / `react-hooks/exhaustive-deps` 已开；可加自定义规则禁止 8 外壳面板 JSX 传内联对象/箭头 | 中 | 12-07 票 03/04 |
| H6 | IME 组合态守卫（Enter 提交 / Esc 关闭处理器必带 `nativeEvent.isComposing`） | 用户拍板不做本地 ESLint 规则；`modern-web-guidance legacy-scan` 可复跑（4 条已知误报） | 保留现状；若 overturned：AST 规则匹配 `key === "Enter"` 处理器首行守卫 | 中 | 明确「不做」决策，列出备查 |
| H7 | 测试替身对齐 ORM 消费面（加列批必查替身） | 文字约定 | 不可机械（替身形态分散）；可用 `SimpleNamespace` 替身集中工厂 + 与 `Model.__table__.columns` 对齐断言 | 高 | 仅在集中工厂落地后可行 |
| H8 | 测试文件不得硬编码绝对未来日期（自带到期日） | 文字观察 | pytest 收集期扫描 test 源码 `20\d\d-\d\d-\d\dT` 字面 > today 的用例打 marker 警告 | 中 | 12-08 test_qa_d5 漂移红实例 |
| H9 | 采集链不得读过载熔断（数据同步永不拦） | 代码已删熔断段 | 回归测试：`_run_ingest` 源码/行为断言不读 `load_ratio` | 低 | 防止再次张冠李戴 |
| H10 | `SYNC_TABLES` 全表 `updated_at` 守卫触发器 | 启动防呆断言已落地 | 已机械强制（D3） | — | 列出以确认无需再登记 |

（已在代码/测试中强制、文档可改为指针的 H：四族按钮类名 tokens.css 单源 → ui-convergence 批 0 ESLint 护栏；`config_snapshot` 零凭据 → `test_config_backup.py:39`；哲学 conflicts 对称性测试；流式 ≥3 帧用例；`test_llm.py` 引擎版本哨兵。）

## D5 矛盾

| # | 行号 | 文档陈述 | 当前事实 | 证据 |
|---|---|---|---|---|
| X1 | 404 | 「前端零测试基建（vitest 不引入，tsc 为准）」 | vitest 已引入并有 84 例 | package.json:10 `"test": "vitest run"`、:47 `vitest ^4.1.12`；L9「vitest 81→84」、L10「71→81」 |
| X2 | 362 | 「快照含 API key 明文…未加密」 | 快照零凭据（SecretText 写库即句柄） | L13 ⑤ 自述；`backend/tests/test_config_backup.py:39 assert "api_key" not in snap` |
| X3 | 55 | 「补闸与 refill 同口径（dev 测试数据行为不变）」 | 2026-11-15 起任何模式零灌入 | AGENTS.md；`backend/main.py:71 seed_if_empty 仅供 pytest fixture` |
| X4 | 58 / 311 | 「lark_oapi 102MB 不可精收」；「lark ws 模块级 loop hack，SDK 升级需复查」 | lark_oapi 整体排除、自研 feishu_client，loop hack 不存在 | `build_backend.py:138 "lark_oapi"`；`feishu.py:1 零 lark_oapi 依赖`；grep `ws_client.loop` 0 处 |
| X5 | 58 | 「进一步压体积只剩 Nuitka——留档备选」 | 2026-11 实验跑通但体积反增 38% 已放弃（文档未登记结论） | docs/ 仅 tech-debt.md 与 product-blueprint.md 提 Nuitka；用户记忆 nuitka-migration-attempt-outcome |
| X6 | 417 | 「prep/hardtask 无独立开关：ai_enabled 总闸覆盖」 | 四流开关早已独立 | `backend/models.py:264-265 prep_enabled/hardtask_enabled`；同文档 L401 自述四流开关 |
| X7 | 341 | 「系统通知形态无操作按钮…不做点击通知跳转」 | Windows 可操作 toast 已落地（完成/10 分钟/1 小时） | `src-tauri/src/lib.rs:740`；Cargo.toml:41；同文档 L30 批 4 |
| X8 | 327 | 「会议尾缓冲无可见块（可见缓冲块条目登记不做）」 | 会议前后虚拟缓冲块已落地（纯渲染） | 同文档 L30 ③；AGENTS.md 功能域表 |
| X9 | 329 | 「法定节假日无 API（年维护表不做红线）…只到提示词条款」 | 静态年表 services/holidays.py 已落地 | 同文档 L171 解禁②；AGENTS.md services 列表 |
| X10 | 571 / 575④ | 「列表仅 UI 装饰置灰、无切换逻辑」；「defaultView 枚举不扩 agenda」 | 议程视图已是可选 viewMode | `src/components/ScheduleCanvas.tsx:510 useState<"day"\|"week"\|"month"\|"agenda">` |
| X11 | 366 | 「Task 无完成状态列，夜间完成度四源近似」 | done_at 列已存在 | `backend/models.py:113`；同文档 L346 完成态地基（10-22） |
| X12 | 38 ① | 「widget 窗不订阅 SSE（导入后今日小部件可能陈旧）」 | taskStore peer 广播已闭环 | 同文档 L23 ④；commit `e16175d` |
| X13 | 471 | 「`_run_ingest` 负荷率 >80% 熔断跳过」 | 熔断闸已整体移除 | 同文档 L95「张冠李戴…用户拍板移除」 |
| X14 | 483 / 487 / 266 | 「modified 偏离不回流」「补采 ReAct 用户主动排除」「QA 问答节点不接溯源」 | 三项均已被解禁并落地 | 同文档 L171 解禁①④、L166 modified_diff、L173 批 4/8 清账 |
| X15 | 438 / 460 | 「router…不注入对话历史」「全量 history 不注入」 | router 走 LLM 分类时注入近 6 条历史 | 同文档 L281（10-23） |
| X16 | 9(i) + AGENTS.md | 统计页三视图「案头简报 / 时间与精力 / 周期复盘」 | UI 标签为「概览 / 时段与习惯 / 周报月报」（`3730678`） | 同文档 L9 自述「AGENTS.md 两处待改」；AGENTS.md 状态表与功能域表仍为设计名 |
| X17 | 558 | 「无多会话/清空入口；面板每次发送后 finally 全量重拉」 | /clear 已有；错误轮/中止轮跳过重拉 | 同文档 L391、L10、L392 |
| X18 | 560 / 561 | 「chat 流无前端取消重试」「晨间/过载 Toast 借用 ReminderEvent 形状」 | /stop 已有；AI 事件不再走提醒管线 | 同文档 L391、L104 |
| X19 | 374 | 「related 召回…将来接 embedding 是升级点」 | 与用户底线「向量库/embedding 不做」冲突 | 同文档 L172 |
| X20 | 512 | 「markitdown 转换（贵）只该花在大概率命中的素材上」 | markitdown 已被自研 doc_converter 取代并打包排除 | AGENTS.md 打包裁剪红线 |

## D4 重复（同文件内）

| 行号 | 重复对象 | 处理 |
|---|---|---|
| 168 | 159「两项评估后不做」逐字重复 | 删 168，保留 159 |
| 443 | 428「收件箱批量不冻结统一 now 基准」 | 删 443 |
| 161 | 128「锚形态直消费后续项」同一开放项 | 合并为一处（O22） |
| 15 ①② | 14 ①②（tint 色板 / focus-visible 收编） | 合并为一处（O8） |
| 9(a) 与 9 遗留 / 19 与 38③（TZID 冒烟） | 同一待办两处登记 | 合并（O11） |
| 21 / 23 / 26 留人工 DW 系列 | 三处登记同一组真机项 | 合并（O13） |

跨文档重复（计入 K-rationale，建议改为指针）：L54 → search.md §六；L62 → ai-pipeline.md §3；L72/L75 → chat-comm.md；L112 → ai-ingest.md §十二；L128 → model-providers.md 打包裁剪节；L129/L130 → sync-backup.md（自述「勿重复登记」）；L99 → AGENTS.md。
