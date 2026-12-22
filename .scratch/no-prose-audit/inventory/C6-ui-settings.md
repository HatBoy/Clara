# C6-ui-settings 盘点

> 只读审计。D1 抽查对照代码：SettingsDialog 11 菜单 / PORT_EDITABLE / isComposing 守卫 / syncAutostart / lib.rs 插件与 dev 分叉 / stats 权重与阈值 / test_settings 用例数 / HealthRadar 半径 / .report-overview-band / .mem-error 定义位置，结果见各行「依据」。

## docs/settings.md（24678）

| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| S1 | L3 | 由 CLAUDE.md 拆分（2026-09-20）+ 范围声明 | D3 | 带日期的来源叙事；范围声明可留一句 | 压缩为「范围：设置全链 + 端口架构」一句 | 150 |
| S2 | L3 | 2026-12-19 全 11 页全宽统一：4 组导航/580px 行宽/28px 按钮四档 | D1 | SettingsDialog.tsx:33-63 四组 11 项；settings-skeleton.css:141 `.settings-action-btn` 均可直读 | 删，改为「骨架与按钮族见 settings-skeleton.css」 | 1100 |
| S3 | L3 续 | 各页打磨流水（哲学网格 3×2、快捷键 2 列、定时任务解除寄生…） | D3 | 逐页演进叙述 | 删（细节已在各页代码/专项文档） | 130 |
| S4 | L5 | 设置全链已实现（2026-09-15…定稿…同日增…） | D3 | 日期流水 | 删 | 250 |
| S5 | L5 尾 | 通用偏好内容定稿，除明确要求不再改动 | K | 产品取舍（冻结线） | 保留一句 | 80 |
| S6 | L7 | AppSettings 单行宽表字段清单 + 列迁移 | D1 | models.py 直读；抽查 notify_style corner / widget_transparency 与 test_settings.py:91,100 一致 | 删，留「字段见 models.AppSettings」 | 700 |
| S7 | L7 | services/settings.py 校验：空 patch/分钟%30/跨度≥240/午休 clamp 后 <30 关闭 | D2 | test_settings.py:144 `test_patch_minute_granularity_422`、:127 `test_patch_calendar_span_too_short_422`、:170/:181 clamp 与关闭 | 删，留测试文件指针 | 400 |
| S8 | L7 | schemas Literal 枚举拦非法值 | D2 | test_settings.py:79 `test_patch_invalid_enum_422` | 删 | 120 |
| S9 | L7 尾 | tests/test_settings.py 19 用例（增 corner/透明度…） | D5 | `grep -c "def test_"` = 34（含 2026-12 后 long_task_split_prompt 等），计数过时 | 删用例计数 | 250 |
| S10 | L8 | settings.ts 类型/DEFAULT/applyTheme 三态 + matchMedia 清理 | D1 | src/lib/settings.ts 直读 | 删 | 250 |
| S11 | L8 | api.ts 分钟⇄小时换算双程收口 | D1 | 与 api-link.md 重复 | 删或指向 api-link.md | 100 |
| S12 | L8 | App.tsx 启动四请求并行 + syncAutostart 按差异落笔（2026-12-21） | D1 | tauri.ts:43-51 isEnabled 后差异落笔 ✓ | 删日期，留「DB 为真源单向同步」一句 | 400 |
| S13 | L8 | handleUpdateSettings 乐观→PATCH→失败重拉回滚 | D1 | App.tsx 直读；乐观更新自愈口径归 api-link.md | 指向 api-link.md | 250 |
| S14 | L9 | GeneralSettings 四组十二行；端口行 PORT_EDITABLE 仅打包可编辑 | D1 | GeneralSettings.tsx:104 ✓ | 删 | 600 |
| S15 | L9 | 端口输入 isComposing 守卫（2026-12-16） | D1 | GeneralSettings.tsx:232 ✓ | 删（守卫规则应全局化，见 H1） | 150 |
| S16 | L9 | 外观组：三段图标 + 默认视图 + viewMode effect 对齐一次 | D1 | 代码直读 | 删 | 400 |
| S17 | L9 | 小部件透明度 SetSlider 10–80 默认 20 | D2 | test_settings.py:100 `test_patch_widget_transparency`（9/81 → 422） | 删 | 150 |
| S18 | L9 | 日历与排期：minSpan=240/午休对/工时档/会议缓冲块开关 | D1 | 代码直读 | 删 | 350 |
| S19 | L9 | 提醒档/通知形式/提示音/轻提示音 | D1 | 代码直读 | 删 | 200 |
| S20 | L9 | 通知分轨（2026-11-04 拍板）：打断轨 vs 收件箱轨；采集轮不落聊天框 | K | 产品取舍理由（对标 Time-sensitive vs Scheduled Summary） | 保留 | 450 |
| S21 | L9 | SettingsControls 五控件前缀 set-；SetToggle 复刻 32×18；role=radiogroup | D1 | 代码直读 | 删 | 230 |
| S22 | L9 | SetSelect 弹层 fixed 根因：absolute 撑大 scrollHeight 触发程序性滚动被滚动关闭捕获 | K | 非显而易见的坑（fixed 脱离滚动容器） | 保留，压缩到 ~200B | 350 |
| S23 | L9 | 三路关闭：点外/Esc capture stopPropagation/滚动 contains 豁免 | D1 | 代码直读 | 删 | 200 |
| S24 | L9 | 档外值兜底（2026-10-21）显示原值 | D1 | 代码直读 + 日期 | 删 | 150 |
| S25 | L9 | SetSlider draft/commit 分治：onChange 拖动连发=PATCH 风暴；--fill 桥接伪元素 | K | 设计理由（伪元素无法内联样式） | 保留一句 | 350 |
| S26 | L9 | SetTimeRangeSelect 48×30 档；minSpan 前端禁用防 422；跨行约束交后端 | D1 | 代码直读 | 删 | 250 |
| S27 | L9 | .settings-body 与弹层 5px 细滚动条惯例 | D4 | main-layout.md 滚动条惯例 + 全局 memory 已成文 | 删 | 200 |
| S28 | L9 尾 | 提示音选中即预览 | D1 | 代码直读 | 删 | 80 |
| S29 | L10 | PersonalizeSettings 受控 + 样式归位（2026-12-08 票 07） | D1 | 文件位置直读 | 删 | 200 |
| S30 | L10 | ①回复风格四档 | D1 | 代码直读 | 删 | 100 |
| S31 | L10 | ②哲学网格 GET /api/ai/philosophies 带 conflicts 后端单源 | D1 | 代码直读 | 删 | 350 |
| S32 | L10 | 冲突拦截：两分钟法则↔时间块/深度工作；后端 PATCH 不校验（防反向依赖） | K | 不校验的理由（services→agents 反向依赖） | 保留，压缩 | 400 |
| S33 | L10 | 严选记录：原八则裁要事优先/精要主义 | D3 | 演进记录 | 删（归 tech-debt） | 120 |
| S34 | L10 | ③SetTextarea/SetInput 行为 + isComposing + maxLength 1000 | D1 | SettingsControls.tsx:82,126,236 ✓ | 删，守卫规则见 H1 | 400 |
| S35 | L10 | api.ts aiPhilosophy join/split；`"aiPhilosophy" in patch` 防误清 | D1 | 代码直读；test_settings.py:296 覆盖归一化 | 删 | 200 |
| S36 | L10 尾 | 人格注入两入口见 ai-pipeline.md §3 | R | 跨文档指针 | 保留 | 150 |
| S37 | L11 | JobsSettings ①每日节奏六行三对合并（原九行太重复…） | D4 | scheduled-jobs.md:62 同文复述 | 删，指向 scheduled-jobs.md | 700 |
| S38 | L11 | AI 总闸关闭全组禁点 | D4 | scheduled-jobs.md:62 | 删 | 200 |
| S39 | L11 | 自动收录信任门槛 <10 样本/<60% 采纳率置灰 | D4 | scheduled-jobs.md:62 | 删 | 200 |
| S40 | L11 | ②AI 自动增强 prep/hardtask 受控开关 | D4 | scheduled-jobs.md:62 | 删 | 200 |
| S41 | L11 | ③自定义简报 ≤3/同刻唯一/30 分钟粒度；行样式复用记忆画像页 .mem-* | D5 | `grep -c "mem-" JobsSettings.tsx` = 0；且本文 L3 自述「解除 .mem-* 寄生」——自相矛盾 | 删 | 250 |
| S42 | L11 | ④监控 heartbeat 内存口径 | D4 | scheduled-jobs.md:62 | 删 | 200 |
| S43 | L11 | 四流开关后端全链：四列 + 认领谓词闸 + 注册表镜像 | D4 | scheduled-jobs.md 全链文档 | 删 | 200 |
| S44 | L11 | AgentSettings 组一：AI 开关 + 长任务拆解提醒开关 + 天气城市 | D1 | AgentSettings.tsx:87-89 ✓ | 删 | 250 |
| S45 | L11 | AiUsageCard 两轮打磨三版定稿（去成本列/去 chip/居中大数字/柱条/按模型表） | D3 | 设计演进叙事，现状在 AiUsageCard.tsx/.css | 删 | 650 |
| S46 | L11 | ai_usage_events 在 SYNC_EXCLUDED_TABLES（不同步） | D1 | sync_engine 常量直读 | 删 | 100 |
| S47 | L11 | 天气城市「测试」钮 GET /api/settings/weather-test | D2 | test_settings.py:323 `test_weather_test_endpoint` | 删 | 200 |
| S48 | L11 | AI 总闸前端联动（2026-10-21）：原只作用后端…现入口灰化/引导卡 | D3 | 「原…现…」叙事；现状在代码 | 删 | 450 |
| S49 | L11 | 设置 PATCH 失败回滚（批 D2） | D4 | 与 L8 重复 | 删 | 100 |
| S50 | L11 尾 | 记忆画像/个性化页批 D2 两修；哲学上限 8→6 | D3 | 批次记录 | 删 | 200 |
| S51 | L12 | 首启访谈：onboarded_at 迁移回填 / 三步 / 展示条件 / Esc=稍后 / complete 事务 | D1 | 代码直读 | 压缩为 2 句 | 629 |
| S52 | L13 | tauri.ts 守卫层 isTauri 判 __TAURI_INTERNALS__ | D1 | tauri.ts:20 ✓ | 删 | 150 |
| S53 | L13 | syncAutostart 仅差异落笔（此前无条件 disable 报 os error 2，2026-12-21 修） | D1 | tauri.ts:43-51 ✓；tauri.ts:38-39 注释已含原因 | 删（原因在代码注释） | 250 |
| S54 | L13 | lib.rs tray-icon / autostart Builder::new().build() / CloseBehavior / 托盘菜单 / CloseRequested | D1 | lib.rs:827,874 ✓ | 删 | 500 |
| S55 | L13 尾 | capabilities 增 autostart:default | D1 | 配置直读 | 删 | 80 |
| S56 | L14 | 菜单十一项（jobs 与 shortcut 之间插 sync） | D1 | SettingsDialog.tsx:48,57 ✓ | 删 | 60 |
| S57 | L14 | SyncSettings 自管理 /api/sync 凭证域隔离先例 | D4 | sync-backup.md | 删 | 250 |
| S58 | L14 | 三组内容：WebDAV / 导入导出合行 / 自动备份 | D4 | sync-backup.md 五/六节 | 删 | 700 |
| S59 | L14 | AboutSettings 瘦身只留三项 | D1 | 代码直读 | 删 | 80 |
| S60 | L14 | App.tsx SSE 白名单加 sync 事件（不进未读/提示音轨） | D1 | 代码直读 | 删 | 100 |
| S61 | L14 尾 | SetInput 增 maxLength/type prop | D1 | 代码直读 | 删 | 80 |
| S62 | L15 | main.rs 一行调用 run() | D1 | 代码直读 | 删 | 100 |
| S63 | L15 | dev 分叉：探测 8000 复用，空闲不 spawn 只 eprintln | D4 | AGENTS.md:109「dev 固定端口 8000 不自动拉起」；lib.rs:983-991 ✓ | 删，指向 AGENTS.md | 200 |
| S64 | L15 | 旧 spawn 路径拉起过期二进制 + 数据分裂根因 | D3 | 历史根因叙事 | 归 tech-debt | 400 |
| S65 | L15 | 发布打包前必须重跑 build_backend.py | D4 | AGENTS.md「红线：改过后端必须重跑 build:backend」 | 删 | 100 |
| S66 | L15 | 打包版读端口 N：空闲 spawn / Clara 双开复用 / 他程序占用弹冲突不 spawn | D1 | lib.rs:992-1000 ✓ | 删（L21 已述） | 250 |
| S67 | L15 | Job Object KILL_ON_JOB_CLOSE 双层机制与原理 | K | 非显而易见设计（OS 关句柄内核灭树，崩溃/强杀都覆盖）；AGENTS.md 仅一句 | 保留，压缩 | 500 |
| S68 | L15 | ② 正常关窗时 RunEvent::Exit 主动 kill 作快速路径 | D5 | lib.rs:1020-1033：Exit 先写 `clara:quit\n` 等 24s 优雅退出，超时才 kill——已非「主动 kill 快速路径」（AGENTS.md:109 已称「stdin 优雅关闭协议」） | 改为优雅关闭协议一句 | 80 |
| S69 | L15 | 已注册命令与插件清单 shell/opener/autostart/notification/window-state | D5 | lib.rs:815 `tauri_plugin_single_instance`、:831 `tauri_plugin_dialog` 已注册，清单漏两项 | 删清单（invoke_handler 直读） | 400 |
| S70 | L15 尾 | capabilities 已含 core/opener/shell/autostart:default | D1 | 配置直读 | 删 | 100 |
| S71 | L17 | 端口可配置定稿：8000 易冲突、dev 固定、定稿后不改结构 | K | 产品取舍 + 冻结线 | 保留 | 330 |
| S72 | L19 | 架构决策：端口真源 = Tauri 侧 server_port.json，不进 SQLite；两条理由 | K | 鸡生蛋 + Rust 不读 SQLite 红线 | 保留 | 605 |
| S73 | L20 | _resolve_port 行为：坏值回退 8000；8086 仅 Rust 默认；main.py 零改动 | D2 | test_config.py 5 用例（:6-27）✓ | 删，留测试指针 | 400 |
| S74 | L20 尾 | commit c311a6d；全库 161 passed | D3 | 提交号与历史计数 | 删 | 170 |
| S75 | L21 | DEFAULT_SERVER_PORT=8086 + read_server_port 全容错 + 写侧校验 1024–65535 | H | lib.rs:67,78 ✓ 但无测试；建议 cargo test：临时目录缺文件/坏 JSON/越界 → 回默认（易） | 转测试后删文 | 350 |
| S76 | L21 | health 探测手写 HTTP、read_timeout 2s、MessageBoxW 冲突提示后继续启动 | D1 | lib.rs:556-590 ✓ | 删 | 700 |
| S77 | L21 尾 | spawn .args 统一；冲突分支不 manage，try_state 判空 | D1 | lib.rs:46 已改为 `Mutex<Option<…>>` 单次 manage，描述仍成立但形态已变 | 删 | 300 |
| S78 | L22 | API_BASE export let + initApiBase + 两入口 await + fetchServerPort/setServerPort | D1 | api.ts/tauri.ts:62-76 直读 | 删 | 600 |
| S79 | L22 尾 | 循环依赖分析：tauri.ts→api.ts 仅 type import | K | 设计约束（防运行时环） | 保留一句 | 150 |
| S80 | L23 | 风险与取舍登记 5 条（双开边缘/空数据/health 判据/保留端口/损坏回默认） | K | 刻意不处理的边界与理由 | 保留 | 676 |

### 小结 settings.md
- 总字节 24678。分布约：D1 9100 / D2 1700 / D3 3250 / D4 3300 / D5 1300 / H 350 / K 5200 / R 150。
- 可删字节（D1+D2+D3+D4+D5）：约 18650；其中 D2 须先确认测试指针写入。须保留（K+R+H 转测试后的指针）：约 5700，压缩后目标 ~3500。
- 重点 D5：L7 用例计数、L11 `.mem-*`、L15 Exit 快速路径与插件清单。

## docs/shortcuts.md（15825）

| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| C1 | L3 | 范围：15 个全局热键动作…用户三约束 | D5 | lib.rs:232-249 `SHORTCUT_DEFAULTS` 16 项（含 `open-search` Ctrl+Alt+F）；search.md:11 称「第 16 个动作」；AGENTS.md 称 16 动作 | 改 16；三约束属一次性任务约束，删 | 414 |
| C2 | L5 标题 | 15 项，两端单源需逐行对齐 | H | 数量亦错；建议脚本（Node）比对 lib.rs `SHORTCUT_DEFAULTS` id 集合与 src/lib/shortcuts.ts `SHORTCUT_ACTIONS` id 集合及数量（易），挂 `npm run lint` 前置或 verify doctor | 转检查后删文 | 72 |
| C3 | L7 | 权威源 SHORTCUT_DEFAULTS；SHORTCUT_ACTIONS 只给中文名；改默认键须同改两处 | H | 同上检查形态；另可加 cargo test 断言默认表 id 与前端表一致（需读 ts 文本，中） | 保留一句指针 + 检查 | 224 |
| C4 | L11 | toggle-main Ctrl+Alt+C，Rust 直接执行 | D1 | lib.rs:233 ✓ | 删（表整体可由代码生成或删） | 149 |
| C5 | L12 | toggle-widget Alt+\ | D1 | lib.rs:234 ✓ | 删 | 114 |
| C6 | L13 | 三页切换 Ctrl+Alt+F1/F2/F3 | D1 | lib.rs:235-237 ✓ | 删 | 183 |
| C7 | L14 | toggle-right Ctrl+Alt+R | D1 | lib.rs:238 ✓ | 删 | 103 |
| C8 | L15 | 日/周/月 Ctrl+Alt+D/W/M | D1 | lib.rs:239-241 ✓ | 删 | 110 |
| C9 | L16 | go-today Ctrl+Alt+T | D1 | lib.rs:242 ✓ | 删 | 84 |
| C10 | L17 | prev/next Alt+[ / Alt+]；翻页口径 ±1/±7/±1 月 | D1 | lib.rs:244-245 ✓ | 删 | 151 |
| C11 | L18 | quick-add Ctrl+Alt+N 不预填草稿 | D1 | lib.rs:246 ✓ | 删 | 128 |
| C12 | L19 | open-assistant Ctrl+Alt+Z（弃 Ctrl+Alt+A） | D1 | lib.rs:247 ✓；避让理由与 L58 重复 | 删 | 181 |
| C13 | L20 | sync-now Ctrl+Alt+S；2026-11-05 二修推翻首版 | D1 | lib.rs:248 ✓；叙事与 L42/L61 三重重复 | 删 | 289 |
| C14 | L22 | 落选候选：搜索、新建项目… | D5 | 「搜索」已实现为 `open-search`（lib.rs:243），落选清单过时 | 删 | 141 |
| C15 | L26 | 键位落 Rust json 而非 SQLite 的三条理由 | K | 设计理由（启动早期读表、后端缺席可用、架构红线） | 保留 | 303 |
| C16 | L27 | ShortcutTable {bindings, failed}；读表与默认合并坏值回落；failed 不持久化 | D1 | lib.rs:254-291 ✓ | 删 | 540 |
| C17 | L28 | 一次注册一个 handler，按下反查 action id | D1 | lib.rs 直读 | 删 | 266 |
| C18 | L29 | best-effort 注册，失败 eprintln 并记 failed | D1 | lib.rs:429-436 ✓（注释含同样文字） | 删 | 306 |
| C19 | L30 | 三命令语义：占用检测/回滚旧键/成功才落盘/四者一致 | D1 | lib.rs:382-444 ✓ | 删，留「四者一致」不变量一句 | 526 |
| C20 | L31 | same_shortcut 只比 mods+key；曾是 E0609 根因 | D1 | lib.rs:261-263 ✓（E0609 为历史） | 删 | 281 |
| C21 | L32 | 键串文法（parse_hotkey 实证）：修饰键/主键/符号/F1-F24 | R | 库行为参考 | 保留（可移到 GLOSSARY 或保留于此） | 587 |
| C22 | L33 | 依赖版本配套：~2.11 与 npm 同 major.minor；重解析顶升坑与 lock 恢复法 | K | 锁文件处理经验（Cargo.lock 恢复老配套），无法机械编码；版本号 2.11.1/2.11.4 为 lockfile 快照（当前 node_modules 一致） | 保留；去版本号细节 | 1269 |
| C23 | L33 续 | tauri crate 与 @tauri-apps/api 同 major.minor | H | 无任何检查（package.json 写 `^2`，Cargo.toml `~2.11`）；建议脚本比对 Cargo.lock `tauri` version 与 node_modules/@tauri-apps/api/package.json version 的 major.minor（易）；另 cargo test 断言 single_instance 为 Builder 第一个 `.plugin(`（源码扫描脚本易，cargo test 需构造 Builder 难） | 转检查 | (含于 C22) |
| C24 | L35 标题 | 全部 15 动作走全局热键 | D5 | 16 项（lib.rs:243） | 改 16 | 85 |
| C25 | L37 | Rust handler：窗口级两动作直接执行，其余 show_main 后 emit | D1 | lib.rs 直读 | 删 | 139 |
| C26 | L38 | tauri.ts 四壳 fetch/update/reset/onAppShortcut | D1 | tauri.ts:156-196 ✓ | 删 | 272 |
| C27 | L39 | App 单 effect 订阅 + window CustomEvent 总线，不建框架 | K | 分发链设计决策（一次一条总线） | 保留压缩 | 408 |
| C28 | L40 | 组件订阅清单（ScheduleCanvas/QuickAdd/Copilot/DataSource） | D1 | 代码直读 | 删 | 384 |
| C29 | L41 | 两级时序 setTimeout(0) + rAF（隐藏态 focus no-op） | K | 非显而易见坑 | 保留 | 214 |
| C30 | L42 | sync-now 不走事件转派：条件挂载与订阅建立竞速；refreshingRef 而非 state | K | 竞速与 StrictMode 双跑坑；含「2026-11-04 批」叙事 | 保留，压缩到 ~500B | 967 |
| C31 | L43 | capabilities 零改动 | D3 | 一次性改动说明 | 删 | 162 |
| C32 | L47 | 骨架类消费清单 + 两列格子（2026-11-05 二修） | D1 | settings-skeleton.css 直读；票 07 叙事 | 删 | 776 |
| C33 | L48 | 状态徽标「自定义」/「被占用」判定 | D1 | ShortcutSettings.tsx 直读 | 删 | 348 |
| C34 | L49 | 捕获控件：window capture 先于 document、stopPropagation、preventDefault、e.repeat | D1 | 代码直读（window capture 顺序理由可留一句） | 删 | 576 |
| C35 | L50 | 必须含修饰键（F1-F24 豁免），裸键不吃别人按键 | H | 规则内联在组件，无测试；建议抽纯函数 `isComboAllowed` 入 src/lib/shortcuts.ts + vitest（中：需重构）；理由一句保留 | 转测试 | 335 |
| C36 | L51 | 非桌面环境页级提示与禁用 | D1 | 代码直读 | 删 | 136 |
| C37 | L52 | SettingsDialog 只两处触碰；导航项此前已存在 | D3 | 一次性改动清单 | 删 | 203 |
| C38 | L53 前半 | CSS 专属类清单 | D1 | ShortcutSettings.css 直读 | 删 | 350 |
| C39 | L53 尾 | 不用 .mem-error（只在 MemorySettings.css 定义） | D5 | `grep -rln "\.mem-error" src` 仅命中 src/styles/settings-skeleton.css——已迁入共享骨架，别页可用 | 删 | 130 |
| C40 | L57 | 取舍：全部全局热键，换「隐藏也能唤起」一致性 | K | 产品取舍 | 保留 | 230 |
| C41 | L58 | 默认键避让清单（QQ 截图/系统菜单/浏览器后退/Ctrl+Alt+1） | K | 选键理由（改默认键时防回退） | 保留 | 352 |
| C42 | L59 | Windows HotKey already registered 语义与排障结论 | K | 平台知识（1409 = 外部抢占；无法反查持有者） | 保留，压缩 | 500 |
| C43 | L59 片段 | 默认表两两不重复（文件尾单测把关） | D2 | lib.rs:1055 `shortcut_defaults_no_conflict`；:1045 `shortcut_defaults_parse` | 删括注 | 169 |
| C44 | L60 | failed 不做运行期自愈；改键失败回滚 | D4 | lib.rs:251-253 注释同文 | 保留一句结论或指向注释 | 385 |
| C45 | L61 | sync-now 唤窗取舍 | D4 | 与 L20 表注、L42 重复 | 删（结论并入 L30） | 366 |
| C46 | L62 | 存量 shortcuts.json 不被新默认表覆盖，需「恢复默认」 | K | 改默认键时的防漂移守卫（lib.rs:280-287 行为 ✓） | 保留 | 279 |
| C47 | L63 | 改键只在设置页；reset 全表级 | K | 范围取舍 | 保留 | 129 |
| C48 | L67 | cargo check 干净；cargo test shortcut 2 passed | D2 | lib.rs:1045-1064 两测试存在 ✓ | 删状态记录，留「cargo test 守默认表」指针 | 178 |
| C49 | L68 | tsc 零错误；ESLint 纳入 lint | D2 | `npm run lint` | 删 | 149 |
| C50 | L69 | 真机冒烟待验清单（二修待验 7 项） | D3 | 状态流水，归 manual-tests.md | 移交 manual-tests.md | 524 |
| C51 | L70 | 同日两修待真机确认（mismatch 警告消失 / F1-F3） | D3 | Cargo.lock tauri 2.11.5 + api 2.11.1 已一致；状态记录 | 删 | 255 |

### 小结 shortcuts.md
- 总字节 15825。分布约：D1 6200 / D2 500 / D3 1400 / D4 750 / D5 950 / H 630 / K 4700 / R 590。
- 可删（D1+D2+D3+D4+D5）：约 9800。须保留（K+R+H 检查）：约 5900，压缩后目标 ~3500。
- H 候选 3 项：两端 id 集合/数量一致性脚本（易）、Cargo.lock 与 npm api major.minor 比对脚本（易）、单实例插件注册顺序扫描（易）、修饰键规则 vitest（中）。

## docs/reports.md（32390）

| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| R1 | L3-6 | 2026-11-06 落地；2026-12-19 幕僚案头重构清单 | D3 | 带日期演进清单 | 压缩为一句 + 「改统计页前必读」 | 382 |
| R2 | L10-11 | AI 定位：事后复盘，不越界排期/草案卡 | K | 分工红线 | 保留 | 195 |
| R3 | L12-14 | 长记忆共用接口；不进 ChatTurn/不染 pending/不注入人格 | K | 边界约束 | 保留 | 277 |
| R4 | L15-17 | 复盘事实只落 Tier 2，不直写 memory_rules | K | 边界 + 理由（夜间反思蒸馏） | 保留（L376 重复项删） | 242 |
| R5 | L21-24 | NAV_ITEMS / ViewId / 三栏 / display:none 常驻 | D1 | 代码直读 | 删 | 381 |
| R6 | L25-31 | 三视图重组；UI 标签「概览/时段与习惯/周报月报」vs 设计名；container-type report | D1 | ReportsPanel.tsx:58-60 ✓；ReportsPanel.css:210-211 ✓ | 保留 UI 标签对照一句（真机驱动依赖），其余删；标签漂移见 H | 640 |
| R7 | L32-35 | 结论条去 Sparkles 紫星方徽与 2px 顶条 | D3 | 重构差异叙事（且与 L324 矛盾，见 R74） | 删 | 200 |
| R8 | L33-35 | TimeoutError 与 AbortError 分流，超时进重试分支 | D1 | api.ts:51 ✓；后端单次尝试见 R22 | 删 | 300 |
| R9 | L35-36 | 幕僚指标带：3 组紧凑卡、≤16px、移除 6 个悬浮 ? | D3 | 去「监工化」差异叙事；产品取向可留一句（memory stats-value-discipline） | 压缩为一句取舍 | 200 |
| R10 | L37-39 | 待你拍板合一；离开 inboxed 只更新状态，保留已建待办不物理删 | D2 | test_stats.py:1007 `test_advice_inboxed_status_persists_and_annotates`、:1042 todo_id 锚点 | 删，留测试指针 | 314 |
| R11 | L39 | 核心分布双栏 | D1 | 代码直读 | 删 | 40 |
| R12 | L40-41 | EnergyCurve ResizeObserver 轴字恒 10px；作息规则卡内滚动 240px | D1 | 代码直读 | 删 | 206 |
| R13 | L42-43 | 热力图修错字「推迟热点」、去重复时段 chips | D3 | 修复记录 | 删 | 230 |
| R14 | L43-45 | 雷达半径放大至 0.34*size、网格 0.55、底列数值 | D5 | HealthRadar.tsx:53 `size * 0.31`（非 0.34）；:73 globalAlpha 0.55 ✓——像素值复述已漂移 | 删 | 230 |
| R15 | L46-48 | 周期复盘：AbortController 取消、头行→打卡→正文顺序、aria-expanded | D1 | 代码直读 | 删 | 263 |
| R16 | L49-51 | 历史沿革勘误：速览卡/双模式/预警卡/generateSuggestions 已删 | D3 | 历史记录（grep 确认已不存在） | 归 tech-debt | 247 |
| R17 | L53 | 免拆解替换惩罚：replaced_by_split_at 排除出统计/健康度/热力/画像/报告/反思 | D2 | test_task_split.py:810 `test_split_replaced_task_excluded_from_stats_health_report_and_energy`、:905 夜间反思 | 留一句 + ADR-0002 指针 | 593 |
| R18 | L57-60 | GET /summary 四块/报告模式不带/warnings action 仅两种 | D2 | test_stats.py:664 `test_summary_page_mode_blocks_and_warning_actions`、:675 | 删，留指针 | 376 |
| R19 | L61-63 | GET /insight TTL 一天、降级不缓存、refresh 跳过 | D2 | test_stats.py:701 `test_insight_llm_cached_and_fallback` | 删 | 300 |
| R20 | L64-67 | LLM 单次尝试 retry=False（BUG-1）；此前两层重试撑到 360s+ | D2 | test_stats.py:733 `test_insight_requests_single_llm_attempt`；叙事部分 D3 | 留规则一句，删「此前」叙事 | 525 |
| R21 | L68-77 | POST /ask SSE：入参/注入面/facts 帧/to_thread 桥/前置 ai_enabled | D2 | test_stats.py:518 review 指令与 facts 帧、:809 history、:831 无模型 error、:983 worker thread | 压缩为契约要点 2 行 | 900 |
| R22 | L78 | GET /reports 最新在前 limit 20 | D1 | stats.py:1472 `limit: int = 20` ✓ | 删 | 67 |
| R23 | L79-82 | POST /reports 同步 def；手动 retry=False；周日晚自动入口保持重试 | D2 | test_stats.py:196 单次尝试、:212 `test_weekly_auto_report_keeps_llm_retry` | 删，留指针 | 370 |
| R24 | L83-87 | advice 打卡四态/todo_id 锚点/越界 422 不存在 404 | D2 | test_stats.py:412 `test_set_advice_status_flow`、:1042 | 删 | 430 |
| R25 | L88-90 | POST /facts upsert confidence 0.7；空字段 422 | D2 | test_stats.py:541 `test_stats_facts_endpoint` | 删 | 230 |
| R26 | L91-94 | stats_messages 持久化；/clear 物理删；history 尾部 6 条前端携带 | D2 | test_stats.py:967 roundtrip；「此前纯前端 useState」为 D3 | 删叙事 | 350 |
| R27 | L95-97 | export .md 校验：绝对路径+.md+父目录 422，不存在 404 | D2 | test_stats.py:646 `test_export_report_validations` | 删 | 270 |
| R28 | L98-99 | api.ts StatsSummary / askStats 帧解析 | D1 | 代码直读；转换层归 api-link.md | 删 | 150 |
| R29 | L100-102 | energy-profile 指针；export-image 校验失败 422 | D2 | test_energy_usage.py:242 `test_export_stats_png_writes_file_and_validates` | 删 | 160 |
| R30 | L103-104 | GET /ai-usage 消费方是 AiUsageCard | D1 | 路由直读 | 删 | 100 |
| R31 | L109 | 完成数按 done_at 落窗（待办/日程分列） | H | test_stats.py 无「全天日程时间花费恒 0」/分列断言（grep `_task_dur\|all_day` 零命中）；建议 pytest 构造全天日程 + 待办断言 todos_done/events_held 分列（易） | 转测试 | 84 |
| R32 | L110 | 时间花费按 _task_dur 近似，全天恒 0 | H | 同上无断言；理由见 L372（保留为 K） | 转测试 | 75 |
| R33 | L111-112 | 实际 vs 计划只用 done 事件 planned_min/delta_min 真值快照 | K | 口径选择理由（历史真值快照） | 保留一句 | 140 |
| R34 | L113-114 | 环比 delta = 上一同长窗三数差；done_rate/backlog 不进 delta | D2 | test_stats.py:82 `test_summary_delta_load_and_lag`、:693 `set(avg) == {三键}` | 删 | 195 |
| R35 | L115-117 | prev_avg = 过去 4 期滚动平均；2026-11-08 改加宽窗合批 | D2 | test_stats.py:686 `test_prev_avg_batched_shape`（periods=4）；日期叙事 D3 | 删 | 259 |
| R36 | L118 | 负载率 = 排期总分钟 ÷（每日工时×天数） | D2 | test_stats.py:61 `load_rate == round(scheduled/(480*7), 2)` | 删 | 81 |
| R37 | L119-121 | 健康度五维权重 0.25/0.2/0.15/0.25/0.15；rhythm 参数占位 | H | stats.py:296 weights 直读；tests 无权重断言（grep `weights\|0.25` 零命中）——而 L368 明言改权重破坏跨期可比，正是最该钉死的数；建议 pytest 断言 weights dict 字面值 + 构造 summary 手算加权和（易） | 转测试 | 287 |
| R38 | L122-123 | 周期锚定：周一本周一/月本月 1 号；与页面滚动窗两套口径 | D2 | test_stats.py:152 `test_period_range_anchors` | 删，留「两套口径」一句 | 190 |
| R39 | L124-127 | 月报成长指标两侧单算 health/warnings（2026-11-08 修复） | D2 | test_stats.py:840 `test_growth_health_and_warnings_present` | 删叙事 | 315 |
| R40 | L131-134 | 报告生成链：period_range→build_review_context→call_llm→剥离→落库 | D1 | stats.py:1196-1270 直读 | 删 | 320 |
| R41 | L135-141 | 结构化尾部「Markdown + 文末小块」而非 json_mode 的理由；无块原文照存 | K | 取舍理由（中文+代码块转义错误率）；降级路径 test_stats.py:304 覆盖 | 保留 | 420 |
| R42 | L142-144 | 上期注入 digest 1200 字护栏；completed 标注/dropped 跳过 | D2 | test_stats.py:265 `test_previous_review_truncates_long_content`、:229 | 删 | 230 |
| R43 | L145-147 | 周报成长对比周月同构 | D2 | test_stats.py:342 `test_weekly_growth_metrics` | 删 | 230 |
| R44 | L148-150 | 周日晚自动生成 + 两入口降级矩阵分叉 | D2 | test_stats.py:212；任务目录归 scheduled-jobs.md | 删 | 200 |
| R45 | L151-152 | 不注入人格；回落 _fallback_report；手动 retry=False | D4 | 与 L64-67、L79-82 重复；test_stats.py:162 覆盖 | 删 | 160 |
| R46 | L153-155 | StatsReport (period_type, period_start) 无唯一约束；payload 列迁移 | D1 | models.py / database.py 直读 | 删 | 230 |
| R47 | L159-160 | build_review_context 三调用点单源，返回八字段 | D1 | stats.py:924 ✓ | 删 | 130 |
| R48 | L162-164 | profile：Tier 1 参考段 + Tier 2 ≤20/≤10 条/≤1500 字符 | D1 | 代码直读 | 删 | 250 |
| R49 | L165-167 | quantiles：近 8 期 P25/P50/P75，样本 <3 或全零 None | D2 | test_stats.py:507 `test_baseline_quantiles_cold_start`（periods==8） | 删 | 240 |
| R50 | L168-169 | prev_report 取同型/最近任意型；advice 结构化优先 | D1 | 代码直读 | 删 | 170 |
| R51 | L170-171 | deviations ≤5 簇 | D1 | 代码直读 | 删 | 130 |
| R52 | L172-173 | goals：category=「改进目标」≤5 条 | D2 | test_stats.py:447 `test_goal_rules_injected_into_insight` | 删 | 190 |
| R53 | L174-175 | patterns 周期模式单算补齐 | D1 | 代码直读 | 删 | 140 |
| R54 | L176-177 | warnings 消费 quantiles：p75>0 防空报，severity low 并列取前 3 | D2 | test_stats.py:470 `test_warnings_personal_baseline` | 删 | 180 |
| R55 | L181-184 | 行为推断纪律：数据门槛、宁缺毋滥、上限 3 | K | 产品价值纪律（memory stats-value-discipline）；上限经 test_stats.py:560 `_PATTERN_MAX` 钉死 | 保留纪律句 | 320 |
| R56 | L186-192 | 四规则阈值（<50% 且低 ≥15pt、改期 ≥3、超 ≥15 分钟、≥5 项 ≤30%） | D2 | test_stats.py:560 `test_behavior_insights_rules`（触发 + 静默） | 删，留指针 | 560 |
| R57 | L196-199 | generate_insight：零数据早退→上下文→四段 + fact_candidates | D2 | test_stats.py:597 早退、:385 剥离落事实 | 删 | 370 |
| R58 | L200-202 | 注入面键清单 | D2 | test_stats.py:892 `test_insight_injects_memory_and_previous_review` 断言键集 | 删 | 200 |
| R59 | L203-205 | _INSIGHT_CACHE 进程内 dict TTL 一天 | D4 | 与 L61-63 重复；test_stats.py:701 | 删 | 230 |
| R60 | L206-207 | 降级：规则预警 + 习惯结论拼三段 | D2 | test_stats.py:701 fallback 断言 | 删 | 140 |
| R61 | L208-215 | 超时对齐 BUG-1：retry=False、TimeoutError、失去 SDK 瞬态重试代价 | D2 | test_stats.py:733；「同一类 130s 调用尚未套用登记 tech-debt」为 D4 | 留代价一句（K），删叙事 | 580 |
| R62 | L216 | 热力矩阵大数组永不进任何 LLM 注入 | H | tests grep `heatmap\|heat` 零命中；建议 pytest 在 generate_insight/generate_report/ask 三处捕获 prompt 断言不含热力矩阵键（易） | 转测试 | 54 |
| R63 | L220-223 | ask system 组成：_ASK_SYSTEM_PROMPT + JSON + search_facts k=3 + 报告结论 | D2 | test_stats.py:937 `test_ask_injects_profile_facts_and_review` | 删 | 270 |
| R64 | L224-234 | 复盘引导 = 对话透镜：进入短语精确匹配、不清屏、facts 帧→确认条→自动退出 | D1 | StatsChatPanel.tsx:51-53 ✓；test_stats.py:518 覆盖 router 侧；「原 header 按钮已删」为 D3 | 压缩为 3 行 | 700 |
| R65 | L235-242 | 退出三通道对称规则；/clear 同时退出复盘 | H | 短语集合在 StatsChatPanel.tsx:51-53 内联，无 vitest；建议抽 `reviewCommand(text, mode)` 纯函数入 src/lib + vitest 覆盖「普通态透传/复盘态静默/对称」（中） | 转测试 | 600 |
| R66 | L243 | 流式短暂显示 json 尾部块可接受 | K | 已接受的小瑕疵 | 保留一句 | 40 |
| R67 | L244-251 | 与 CopilotPanel 共用 chatStreamController；rAF 合并；-59% 提交数 | D1 | 代码直读；性能数字归 perf 报告（D3） | 删数字，留共享底座一句 | 450 |
| R68 | L255-258 | 精力画像口径：done 落完成桶、abandon 无 prev 不落桶、06–23 | D2 | test_energy_usage.py:47 `test_energy_profile_peak_low_and_rhythm_rules`；abandon 口径修正理由为 K | 留理由一句 | 290 |
| R69 | L259-263 | ENERGY_SAMPLE_MIN=3 / TOTAL_MIN=8；峰谷 tie-break 取样本多 | D2 | test_energy_usage.py:36 collecting、:65 tie-break | 删 | 310 |
| R70 | L264-267 | 排期链消费四口（intake/profiler/engine） | D1 | ai-agents.md 排期引擎域 | 指向 ai-agents.md | 270 |
| R71 | L268-277 | 两卡同排两轮打磨；.report-duo 模板 3fr/2fr；灰色块清理 | D3 | ReportsPanel.css:570 `.report-duo` ✓（模板规则一句 D1），其余为打磨叙事 | 留模板一句 | 650 |
| R72 | L281-288 | PNG 导出：fonts.ready + 双 rAF + 懒加载 html2canvas；捕获态；后端 15MB/魔数 | D1 | ReportsPanel.tsx:543-546 ✓；后端校验 D2 test_energy_usage.py:242 | 删，留测试指针 | 650 |
| R73 | L289 | 保留 .md 导出；不做 PDF | K | 范围取舍 | 保留 | 15 |
| R74 | L293-295 | HBars label 列宽上限 110px | D1 | StatsCharts.tsx:62-65 ✓ | 删 | 230 |
| R75 | L297 | devicePixelRatio 缩放 setTransform | D1 | 代码直读；可作为 Canvas 组件约定（见 R76） | 并入 R76 | 60 |
| R76 | L298-302 | 容器自适应：ResizeObserver→setState→重绘；三种图各自策略 | K | Canvas 自适应坑（任务明确保留） | 保留压缩 | 400 |
| R77 | L303-305 | 颜色一律走 tokens --chart-1/2/3，经 chartVar/chartRgb 读取 | K | Canvas 主题自适应坑；StatsCharts.tsx:29-39 ✓。可加 ESLint `no-restricted-syntax` 禁 Canvas 组件内 `#rrggbb`/`rgba(` 字面量（中：需豁免 fallback） | 保留 + 可选 lint | 230 |
| R78 | L306-307 | 交互：hover 参考线/tooltip clamp/--glass-pop | D1 | 代码直读 | 删 | 150 |
| R79 | L308-309 | 旧 TrendBars 已删 | D3 | 死代码清理记录 | 删 | 130 |
| R80 | L313-317 | 样式文件分工：charts.css 单源，StatsCharts.css 已删 | D1 | StatsCharts.tsx:4 ✓；票 08 叙事 | 删 | 350 |
| R81 | L318-321 | 自有骨架类；总览带 .report-overview-band 320~400px 雷达列 | D5 | `grep -rn "report-overview-band" src` 零命中——12-19 三视图重构已删总览带，本段描述不存在 | 删 | 400 |
| R82 | L322-327 | UI 现代化批 2026-11-09：洞察卡 accent 顶条 + Sparkles 方徽 | D5 | 与本文 L33「去 Sparkles 紫星方徽与 2px accent 顶条」自相矛盾；grep `Sparkles` 在 ReportsPanel/StatsChatPanel/StatsCharts 零命中 | 删 | 430 |
| R83 | L328-332 | AI 文本重点标记 prepInsightMd/prepReportMd：【X】→##、[高优]→chip | D1 | ReportsPanel.tsx 存在 ✓ | 删 | 330 |
| R84 | L333-339 | 票 12 质感批：相邻发丝线去重、11 类按钮 focus-visible、reduced-motion | D3 | CSS 微历史；focus-visible 全站惯例已在 main-layout.md（D4） | 删 | 430 |
| R85 | L340-341 | 动画收敛：无 hover 上浮/无 fadeInUp，仅 countUp + 呼吸 | K | 设计取舍 | 保留一句 | 90 |
| R86 | L342-349 | StatsChatPanel 与 CopilotPanel 共享底座：chat-common.css / ChatComposer / ChatMarkdown；maxLength 2000 | D1 | ChatComposer.tsx:215 ✓；共享底座归 ai-agents/main-layout | 删，留「复用 chat 共享底座」一句 | 650 |
| R87 | L350-351 | 复盘不放 header 按钮；/clear 置指令列表末尾防 `/`+Enter 误触 | K | 取舍 + 防误触理由 | 保留 | 150 |
| R88 | L355-356 | 自定义时间范围不做 | K | 用户拍板 | 保留 | 120 |
| R89 | L357-359 | 预警动作收敛为 open_inbox/view_week；假动作不分化 | K | 收敛理由（假动作无筛选）；动作集 test_stats.py:664 钉死 | 保留压缩 | 220 |
| R90 | L360-364 | StatsChatPanel 持久化，推翻本条旧记载 | D4 | 与 L91-94 重复；「推翻旧记载」为 D3 | 删 | 330 |
| R91 | L365-367 | 结构化尾部选 Markdown + 尾块而非 json_mode | D4 | 与 L135-141 重复 | 删 | 250 |
| R92 | L368-371 | AI 协作权重 0.15 不动：改权重破坏跨期可比 | K | 健康度权重冻结理由（对应 R37 的 H） | 保留 | 300 |
| R93 | L372-373 | 时间花费诚实标注而非换真值口径 | K | 口径理由 | 保留 | 180 |
| R94 | L374-375 | 建议→指标不做自动关联映射 | K | 取舍（映射表过度设计） | 保留 | 150 |
| R95 | L376-377 | 复盘事实只落 Tier 2 | D4 | 与 L15-17 重复 | 删 | 170 |
| R96 | L378-379 | 逾期口径未做（done_at vs end_time 可信度存疑） | D4 | tech-debt.md 条目 | 移 tech-debt | 110 |
| R97 | L380-381 | 周日补账窗仅 30 分钟，登记 tech-debt | D4 | 自述已登记 tech-debt | 移 tech-debt | 130 |
| R98 | L382-383 | 多跑宽窗不做桶复用 | K | 取舍理由 | 保留 | 160 |
| R99 | L385-386 | 周度估时校准：≥3 不同工作日、中位数的中位数、差 ≥5 分钟；estimate_preferences 只补缺 | K | 口径定义 + 理由（不以计划调整冒充实际工时）；数值经 test_time_strategy.py:46 与 time_strategy.py:118-127 钉死 | 保留 | 396 |

### 小结 reports.md
- 总字节 32390。分布约：D1 8100 / D2 9300 / D3 2500 / D4 1500 / D5 1000 / H 1000 / K 8300 / R 0。
- 可删（D1+D2+D3+D4+D5）：约 22400；D2 占比最高（口径钉死节几乎全部已有测试），应整节改为「口径 → 测试文件」索引表。须保留（K+H 指针）：约 9300，压缩后目标 ~5500。
- D5 3 处：R14 雷达半径 0.34→0.31、R81 `.report-overview-band` 已不存在、R82 Sparkles/accent 顶条自相矛盾。
- H 6 项：完成数分列与全天恒 0（易）、时间花费近似口径（易）、健康度权重字面值（易，最优先）、热力矩阵不进 prompt（易）、复盘短语对称规则 vitest（中）、Canvas 色值 lint（中，可选）。

## 跨文件发现
- 菜单数：SettingsDialog.tsx:36-63 实为 **11** 菜单（general/personalize/shortcut/model/agent/memory/jobs/data/chat/sync/about）。settings.md「十一项」与 AGENTS.md:128「十一菜单」正确；**docs/main-layout.md:14「十菜单齐全 / 左栏 10 菜单」为 D5**（漏「同步备份」，不在本组文件，提请主会话登记）。
- docs/scheduled-jobs.md:63 称 AgentSettings「只剩 AI 助手组」，与 AgentSettings.tsx:143 `<AiUsageCard />` 及 settings.md L11（组二 AI 用量）矛盾——scheduled-jobs.md 过时，提请登记。
- search.md:11 已登记 open-search 为第 16 动作，shortcuts.md 全文仍按 15 项写。
- lib.rs:251-253、tauri.ts:38-39 等代码注释与 shortcuts.md/settings.md 文字重复，文档可让位给注释。
