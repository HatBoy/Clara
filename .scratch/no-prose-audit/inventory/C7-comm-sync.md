# C7-comm-sync 盘点

范围：docs/windows-widget.md（19451B）、docs/chat-comm.md（25385B）、docs/sync-backup.md（24004B），合计 68840B。
验证基线：backend pytest 100 文件（test_*.py）；src-tauri 仅 `shortcut_tests` 两个用例（lib.rs:1040-1065），窗口状态/栏宽/widget 零 Rust 测试；scripts/verify/recipes.mjs 无 widget 配方；前端 `src/lib/taskStore.test.ts` 仅断言 reload 载荷。
D1 抽查对照：lib.rs:19/440-470/839-840、tauri.conf.json:40-55、capabilities/default.json:8-20、sync.ts:15-22、tokens.css:106/188、App.tsx:100-141/1371、sync_engine.py:55-75、database.py:572-660、chat_channels.py:44/280-530、channel_adapters/{feishu,wecom,wechat}.py——多数准确，过时项记 D5。

## docs/windows-widget.md（19451）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| W1 | L3 头注 | 由 CLAUDE.md 拆分（2026-09-20）范围 | D3 | 拆分来源与日期叙事 | 删日期，保留一句范围 | 150 |
| W2 | L3 头注 | 定稿后除明确要求外不再改动样式交互 | K | 产品冻结决策，不可机械编码 | 保留一句 | 150 |
| W3 | L5 加粗导语 | 2026-09-17 实现/09-20 双重落盘/10-09 审查 | D3 | 演进叙事与「用户曾报不生效系误判」 | 删 | 500 |
| W4 | L5 末 | 右栏折叠态与 activeView 不持久化 | K | 用户确认决策 | 保留 | 100 |
| W5 | L7 | window-state 插件行为：ready 恢复/Exit 落盘 | D1 | lib.rs:839 `with_state_flags`；插件行为 | 删 | 500 |
| W6 | L7 ① | StateFlags 剔除 VISIBLE：托盘退出后不 show | K | 隐藏到托盘→restore 不 show→启动无窗口，设计理由 | 保留理由，机制归代码注释 | 300 |
| W7 | L7 ② | denylist reminder/widget，JS 定位零影响 | K | 两窗由 JS 定位，denylist 防插件接管，理由 | 保留理由 | 350 |
| W8 | L7 ② 末 | 前端零改动/npm 不装/capabilities 零改动 | D1 | 实施清单复述 | 删 | 150 |
| W9 | L7 ② | CloseRequested 手动 save 仅 gate main | K | 包进 main 分支会让 reminder Alt+F4 hide 拦截回归（lib.rs:883） | 保留理由 | 400 |
| W10 | L7 ② | debounce 800ms AtomicU64 代号+tokio sleep | D1 | lib.rs:450-470 | 删 | 500 |
| W11 | L7 末 | WINDOW_STATE_FLAGS bitflags union/遍历 cache | D1 | lib.rs:19 | 删 | 250 |
| W12 | L8 | layout.json 不进 SQLite，后端缺席可用 | K | 存储位置设计理由 | 保留 | 200 |
| W13 | L8 | PanelLayout/get_layout/set_layout 1..=4096 | D1 | lib.rs 命令 | 删 | 250 |
| W14 | L8 | tauri.ts panelWidths live binding/load/save | D1 | tauri.ts:94-110 | 删 | 300 |
| W15 | L8 | lazy 初值+clampPanelWidth 公式+默认 200/540 | H | App.tsx:104 `clampPanelWidth` 未导出无测试 → vitest：静态范围+动态上限（innerWidth−对侧−CENTER_MIN）边界用例；需先导出。难度：中 | 抽函数+单测，删文 | 300 |
| W16 | L8 | 300ms 防抖 useEffect，挂载首跑幂等 | D1 | App.tsx:1371 | 删 | 300 |
| W17 | L9 取舍登记 | 残余缺口/共享 config dir/拔显示器/纯浏览器 | K | 取舍理由（800ms 窗口内强杀丢最后一次等） | 保留，去「此前…已消解」 | 700 |
| W18 | L11 导语 | 2026-09-17 定稿/09-20 增显隐/主界面零改动 | D3 | 演进叙事；「定稿后不再改动」已在 W2 | 删（冻结句并入 W2） | 450 |
| W19 | L13 | tauri.conf widget 窗口字段清单+focus/shadow 理由 | D1 | tauri.conf.json:40-55 完全一致；两条理由宜入 conf 注释/代码 | 删，理由迁代码注释 | 600 |
| W20 | L13 | 纯透明直透+CSS tint；窗口级合成三路证伪 | K | acrylic 失敏退化/accent4 非激活不渲染/accent3 灰板（bug.png）；Chromium 禁采样桌面 | 保留（压缩至 ~600B） | 1200 |
| W21 | L13 | DWM 圆角 DwmSetWindowAttribute/hwnd .0/features | D1 | 实现复述 | 删 | 300 |
| W22 | L13 | window-state denylist 含 widget | D4 | 重复 L7 ② | 删 | 60 |
| W23 | L13 | toggle_widget/CloseRequested 拦截写 widget.json | D1 | lib.rs:162-214/482 | 删 | 250 |
| W24 | L13 | capabilities widget+六权限+default 不含操作命令 | D1 | default.json:8-20 一致 | 删（「老坑」一句入 capabilities 注释） | 400 |
| W25 | L14 | widget.html/Vite 多页/import 顺序 | D1 | 入口清单复述 | 删 | 400 |
| W26 | L15 | emitTo "peer-sync" 零后端 | D1 | sync.ts:22 | 删 | 150 |
| W27 | L15 | 只在写处发、接收纯读不回发→无回环 | K | 协议设计理由（双窗同步协议坑） | 保留 | 200 |
| W28 | L15 | SyncPayload 四种 upsert/delete/settings/reload | D5 | src/lib/sync.ts:20 新增 `{kind:"split"}`，sync.ts:5/26 新增第三来源 reminder；文档缺 | 更新或删（类型即契约） | 250 |
| W29 | L15 | 事件矩阵（QuickAdd/拖动/归项目→upsert…） | D1 | 现由 taskStore.ts:371-653 统一 notifyPeer，「App.tsx 12 处」已过时 | 删 | 700 |
| W30 | L15 | this/following 编辑、项目重命名→reload 理由 | K | 只 upsert 新行会让 widget 系列主行副本缺 cancelledDates 双渲染 | 保留 | 250 |
| W31 | L15 | 2026-09-17 起 reload 双向/此前隐藏 bug | D3 | 演进叙事 | 删 | 150 |
| W32 | L15 | handleToggleProjectStar 跳过 YAGNI | K | 范围决策 | 保留一句 | 80 |
| W33 | L16 | WidgetWindow 收件箱页结构（QuickAdd/快筛/键盘/slim） | D1 | 组件复述；2026-12-19 对齐叙事 | 删 | 900 |
| W34 | L16 | 今日页结构（日期锚/负载条/时间线/SeriesScopeAsk） | D1 | 组件复述 | 删 | 700 |
| W35 | L16 | 详情浮层/死类名修复/taskStore source widget | D1 | 组件复述+修复史 | 删 | 800 |
| W36 | L17 | localStorage key/逻辑值换算/旧格式容错/显示器相交 | D1 | WidgetWindow.tsx:85 | 删 | 500 |
| W37 | L17 | onMoved/onResized 300ms 防抖读窗口现值 | D1 | 实现复述 | 删 | 250 |
| W38 | L17 | 显隐真源 widget.json 理由 | K | 三写入口两在 Rust，localStorage 够不着（双窗协议坑） | 保留 | 400 |
| W39 | L17 | 启动恢复时序 finally invoke/几何就绪后 show/StrictMode 幂等 | K | 防默认位置闪现；finally 覆盖 null/catch 路径 | 保留 | 400 |
| W40 | L17 | 置顶 localStorage 理由 | K | 纯 JS 读写域，Rust 不碰 | 保留 | 250 |
| W41 | L17 | now 60s tick+visibilitychange | K | WebView2 隐藏态计时器节流；emitTo 不滞后 | 保留 | 200 |
| W42 | L17 末 | 主题跟随 applyTheme+matchMedia | D1 | 实现复述 | 删 | 100 |
| W43 | L18 | 透明压制三选择器 | D1 | CSS 复述 | 删 | 100 |
| W44 | L18 | --glass-widget calc 公式/对比度数值/默认 20% | D1 | tokens.css:106/188 一致；对比度数值可留注释 | 删（数值迁 tokens.css 注释） | 600 |
| W45 | L18 | 红线：绝不往 .widget-shell 挂 backdrop-filter | H | 无 ESLint/stylelint 规则（eslint.config 无 backdrop）→ node 脚本或 stylelint `declaration-property-value-disallowed-list`：`.widget-shell` 块禁 `backdrop-filter`；理由（采不到桌面+fixed 包含块炸 QuickAdd）留注释。难度：易 | 加检查，文改一句 | 250 |
| W46 | L18 | 不挂 --glass-rim 顶缘高光，勿抄回 | K | 用户反馈决策 | 保留一句 | 200 |
| W47 | L18 | QuickAdd/负载条上下文覆盖，29.5px 对齐推导 | D1 | widget.css 复述+二次修正史 | 删（推导入 CSS 注释） | 500 |
| W48 | L18 | 编辑功能窄窗覆盖 wrap/min() | D1 | widget.css 复述 | 删 | 400 |
| W49 | L18 | 边缘热区 .widget-resize | D1 | CSS 复述 | 删 | 200 |
| W50 | L18 | tab/三钮 focus-visible（2026-12-10 票 15） | D1 | CSS 复述；末句重复 W45 | 删 | 400 |
| W51 | L19 已知取舍 | 无窗口级模糊/DWM 圆角 DPI/Win10 方角/热区叠滚动条 | K | 取舍理由 | 保留 | 700 |
| W52 | L19 已知取舍 | 双窗并发写乱序/widget.json 写失败自愈/竞态收敛 | K | 取舍理由（双窗协议坑） | 保留 | 500 |

### 小结 windows-widget.md
- 字节分布：D1 ≈ 9,250 / D2 0 / D3 ≈ 1,250 / D4 60 / D5 250 / H 550 / K ≈ 7,300 / R 0（估算合计 ≈ 18,660，余为表格与标点）。
- 可删字节估计（D1+D3+D4，扣除迁入代码注释约 800B）：≈ 9,750B。
- 须保留字节估计（K+H+D5 修正）：≈ 8,100B，可压缩至约 5,000B（W20 三路证伪压缩、W51/52 合并）。
- 机器护栏缺口：Rust 侧零测试（lib.rs 仅 shortcut_tests）、Playwright 零 widget 配方；双窗事件矩阵仅 taskStore.test.ts 覆盖 reload 载荷。

## docs/sync-backup.md（24004）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| S1 | L3 | 2026-11-14 落地，三件套 | D3 | 落地日期叙事 | 删日期 | 60 |
| S2 | L3 | 后端 sync_*.py/backup.py、前端 SyncSettings、/api/sync | D1 | 目录索引（AGENTS.md 已有） | 删 | 250 |
| S3 | L5 | 响应返回 webdav_password_set 不返回密码；无地址立即返回 | D1 | routers/sync.py | 删 | 200 |
| S4 | L5 | 平局/自然键重编号须双端收敛，不放松整表清空保护 | K | 设计原则 | 保留 | 150 |
| S5 | L9 | sync_settings 单行宽表字段清单 | D1 | models.py | 删 | 350 |
| S6 | L10 | SYNC_TABLES = sorted_tables 减排除表 | D1 | sync_engine.py:60-62 | 删 | 150 |
| S7 | L10 | 排除清单：sync_settings/workflow_runs/FTS | D5 | sync_engine.py:55-59 `SYNC_EXCLUDED_TABLES` 含 `ai_usage_events`（2026-11-17 批 3），文档缺 | 更新（或整条删，以代码为准） | 200 |
| S8 | L10 | 排除理由：凭证绝不上服务器/执行账本抑制对端槽位 | K | 设计理由 | 保留 | 250 |
| S9 | L11 | Tauri 偏好不参与同步不进 zip（用户拍板） | K | 产品决策 | 保留 | 200 |
| S10 | L11 | 使用说明.txt put_readme | D1 | sync_engine.py:91-105 `_README` | 删 | 200 |
| S11 | L12 | config_backup._CONFIG_TABLES 含 sync_settings | D1 | config_backup.py | 删 | 200 |
| S12 | L16 | 10 张表原缺 updated_at，_migrate 补列+backfill | D5 | database.py:572-576 `_NEEDS_UPDATED_AT` 现为 12 项（增 stats_messages/estimate_preferences） | 删（代码即清单） | 300 |
| S13 | L18 ①② | 新增同步表三件套：模型列+_NEEDS_UPDATED_AT | D2 | `database._assert_sync_tables_updated_at`（database.py:643）+ tests/test_sync_engine.py::test_sync_tables_all_have_updated_at_column / test_assert_sync_tables_updated_at_removes_bad_table | 压缩为一句指向断言 | 700 |
| S14 | L18 ③ | 评估 NATURAL_KEYS 是否需自然键 | K | 判断依据（有唯一业务键才登记） | 保留 | 200 |
| S15 | L20-26 | WHEN 守卫触发器 SQL 原文 | D1 | database.py:637-640 | 删 | 250 |
| S16 | L28 | 两向语义：业务写触发、同步写不触发 | D2 | test_sync_engine.py::test_updated_at_trigger_stamps_and_when_guard；test_module03_sync_backup_recovery.py::test_all_sync_tables_have_updated_at_trigger_and_guard_raw_sql | 压缩为一句 | 700 |
| S17 | L28 | 模型只 default 不 onupdate；chat_state/custom_briefs 例外 | K | database.py:569-571 注释同款；删 onupdate 会更新不盖章 | 保留（或仅留代码注释） | 250 |
| S18 | L28 末 | conftest fresh_db 补挂触发器 | D1 | conftest | 删 | 150 |
| S19 | L32 | 三参考系 Local/Snapshot/Remote | R | 术语定义 | 保留 | 200 |
| S20 | L34 | row_codec 函数清单与薄委托锚点 | D1 | services/row_codec.py | 删 | 700 |
| S21 | L34 | 契约测试 test_row_codec.py 三载体/round-trip/黄金 sha1 | D2 | tests/test_row_codec.py（8 例） | 删 | 200 |
| S22 | L34 | hash_rows 冻结，改它=全部快照与 manifest 失配 | K | 设计红线 | 保留一句 | 150 |
| S23 | L36-44 | 行级三路合并真值表五态 | D2 | test_sync_engine.py::test_merge_remote_add / test_merge_local_add / test_merge_local_delete_propagates / test_merge_remote_delete_lands_locally / test_merge_both_changed_lww / test_merge_tie_converges_deterministically / test_merge_ts_missing_falls_back_to_created / test_missing_timestamps_tie_is_symmetric | 删表，留「真值表见 test_merge_*」 | 900 |
| S24 | L46 | 19 张业务表主键 String(36) | D5 | 实跑 `len(SYNC_TABLES)` = 23；与 L138「22 张」自相矛盾 | 删数字 | 150 |
| S25 | L46 | 8 处自然键撞约束→定位 LWW；actual 作 Base 与推送 | D2 | test_sync_engine.py::test_natural_key_collision_lww_fallback / test_natural_key_collision_pk_convergence；NATURAL_KEYS 8 项与 sync_engine.py:66-75 一致 | 删 | 600 |
| S26 | L48 | 写锁后复核哈希，变化整轮中止 | D2 | test_sync_engine.py::test_interleaved_user_write_is_not_overwritten / test_equal_time_winner_lands_and_next_round_has_no_put | 删 | 300 |
| S27 | L52 | manifest 双向 sha1 比对，双未变跳过 | D2 | test_sync_engine.py::test_incremental_skip_when_both_unchanged | 删 | 350 |
| S28 | L53 | manifest.hash 仅跳过判据，合并以实际内容为准 | D2 | test_sync_engine.py::test_manifest_self_heals_after_previous_push_failure | 删 | 250 |
| S29 | L54 | 推序铁律：先表后 manifest | D2 | test_sync_engine.py::test_sync_write_committed_before_network_push | 删 | 150 |
| S30 | L55 | 行序规范化按主键排序（2026-11-14 踩坑） | D2 | test_row_codec.py::test_canonical_rows_orders_by_pk_and_filters_columns / test_hash_rows_frozen_payload | 删 | 400 |
| S31 | L57 | 冷启动分支「全自动——2026-11-15 迭代四」 | D3 | 迭代叙事 | 删日期 | 100 |
| S32 | L59 | Force Push If-None-Match:* / 412 转 union | D2 | test_sync_engine.py::test_cold_force_push / test_force_push_race_412_auto_union | 删 | 400 |
| S33 | L60 | union+同键取新；不再人工确认（用户拍板） | K | 设计理由：个人多设备 union+LWW 几乎总正确；覆盖式迁移由恢复功能承担 | 保留 | 300 |
| S34 | L60 | 冷启动 union 测试锚 | D2 | test_sync_engine.py::test_cold_both_sides_auto_union / test_cold_pull_local_empty / test_snapshot_missing_auto_union（并断言 `needs_confirm` 不在输出，:188-236） | 删 | 250 |
| S35 | L64 | 守卫 a 拉方向三条件 | D2 | test_sync_engine.py::test_guard_a_remote_manifest_vanished / test_guard_table_missing_from_manifest；test_sync_webdav.py::test_fetch_manifest_corrupt_raises / test_fetch_table_corrupt_raises | 删 | 400 |
| S36 | L65 | 守卫 b 推方向阈值 max(100,50%) | D2 | test_sync_engine.py::test_guard_b_blocks_mass_delete_propagation / test_clear_exemption_bypasses_guard_b | 删 | 300 |
| S37 | L66 | 守卫 c 清空式拦截 + cleared_from 例外 | D2 | test_sync_engine.py::test_guard_c_blocks_total_wipe / test_guard_c_protects_small_table_clear / test_clear_proof_is_bound_to_receivers_base；test_sync.py::test_cleared_marker_is_versioned | 删 | 600 |
| S38 | L66 末 | cleared_from 防误操作非防恶意服务器签名 | K | 安全边界声明 | 保留一句 | 100 |
| S39 | L68 | last_sync_error 中文提示 + reset-base | D1 | routers/sync.py | 删 | 200 |
| S40 | L72 | 快照原子写；保存失败=整轮失败（TabDav 教训） | D2 | test_sync_engine.py::test_snapshot_write_failure_fails_round | 删（教训一句可留代码注释） | 300 |
| S41 | L73 | 覆盖恢复后清空快照 | D1 | sync_merge.apply_pending_restore | 删 | 150 |
| S42 | L73 | 恢复后 episodic FTS 行数核对 rebuild 自愈 | H | test_sync*.py 无 FTS rebuild 用例（grep `fts.*rebuild` 零命中）→ pytest：整库替换含 episodic_facts 行后 `MATCH` 非零。难度：中 | 补测试，文删 | 250 |
| S43 | L73 | external-content 对触发器前旧行不建索引 | K | 坑的根因说明 | 保留一句（可并入测试注释） | 150 |
| S44 | L74 | 恢复 sync_settings 对账三态 | D2 | test_sync.py::test_restore_keeps_local_device_id_and_backup_credentials / test_restore_sync_format_keeps_local_sync_row / test_restore_to_new_device_regenerates_device_id | 删 | 600 |
| S45 | L75 | 脏表防抖 3s；after_flush 挂 Session 类；与 SYNC_TABLES 求交集 | D2 | test_sync_engine.py::test_dirty_tables_intersect_sync_tables | 删 | 400 |
| S46 | L75 | 30s 远端轻探测 | D2 | test_sync_engine.py::test_probe_remote_changed | 删 | 250 |
| S47 | L75 | 周期 300s 指数退避 _backoff_period（2026-11-24 提取） | D2 | test_qa_d7_sync_local.py::test_sync_backoff_period_curve | 删 | 350 |
| S48 | L75 | 429/503 fail_streak 跳升 3 | D2 | test_qa_d7_sync_local.py::test_sync_backoff_period_curve（`_backoff_period(3)==1800`） | 删 | 250 |
| S49 | L75 | 启动 2s/手动无视开关/PATCH 即调度/退出冲刷 20s | D1 | sync_engine.py:78-81、main.py:109 | 删（「手动无视开关」用户决策留一句） | 400 |
| S50 | L76 | 请求量纪律三则 + 探测记忆基准取 manifest 现状 | K | 坚果云限频治理理由（纯拉取轮若记实际 hash 则 30s 误判白跑）；部分由 test_equal_time_winner_lands_and_next_round_has_no_put 覆盖 | 保留（压缩） | 900 |
| S51 | L77 | 写库顺序铁律 + writing() 上下文管理器 | D2 | test_sync_engine.py::test_sync_write_committed_before_network_push / test_cross_table_deletion_children_first | 删 | 600 |
| S52 | L78 | SSE broadcast + call_soon_threadsafe + 前端白名单 | D1 | sync_engine.py:657 `_broadcast_sync` | 删 | 350 |
| S53 | L82 | httpx trust_env=False 铁律（weather.py 先例） | H | tests 无 trust_env 断言 → pytest：`WebDavClient(...)._client.trust_env is False`。难度：易 | 补测试，文删 | 150 |
| S54 | L82 | 远端布局 clara-sync/{manifest,tables}；URL 可含子目录 | D1 | sync_webdav.py | 删 | 200 |
| S55 | L86 | Basic 头手工 base64(utf-8) | D2 | test_sync_webdav.py::test_basic_auth_header_is_utf8 | 删 | 200 |
| S56 | L87 | PROPFIND 207 local-name；href 相对/绝对 | D2 | test_sync_webdav.py::test_parse_propfind_hrefs_namespaces_and_absolute | 删 | 250 |
| S57 | L88 | MKCOL 405 放行/403 无权限；test_connection | D2 | test_sync_webdav.py::test_connection_mkdcol_405_already_exists_passes / test_connection_readonly / test_connection_ok_with_mkdir | 删 | 300 |
| S58 | L89 | 60s 超时；响应体 200MB 上限 | D2 | test_sync_webdav.py::test_fetch_table_oversize_rejected | 删 | 200 |
| S59 | L90 | 412 __PRECONDITION_412__ 内部信号 | D2 | test_sync_webdav.py::test_push_manifest_if_none_match_412_signal | 删 | 200 |
| S60 | L94-97 | 双 zip 格式表（备份/同步） | D2 | test_sync_merge.py::test_load_backup_format_zip / test_load_sync_format_zip / test_apply_backup_format_zip；test_sync.py::test_backup_includes_config_snapshot | 删表 | 800 |
| S61 | L99 | 手压 zip 前缀兼容 _normalize_members | D2 | test_sync.py::test_restore_accepts_sync_zip_with_extra_dir_prefix | 删 | 450 |
| S62 | L101 | 覆盖恢复 vs 合并导入 UI 文案写死 | D1 | SyncSettings.tsx | 删 | 150 |
| S63 | L102 | merge-analyze dry-run 计数/前 50/自然键预检 | D2 | test_sync_merge.py::test_analyze_counts_and_conflicts / test_analyze_natural_key_collision_counts_as_conflict | 删 | 500 |
| S64 | L102 | 无冲突直通 updated_count==0 | D1 | SyncSettings.tsx | 删 | 200 |
| S65 | L102 | 撞自然键视同本地已有行过 strategy+LWW | D2 | test_sync_merge.py::test_apply_skip_keeps_newer_local_on_collision / test_apply_overwrite_backup_newer_lands_on_local_pk | 删 | 400 |
| S66 | L102 | 不删除本地行 | D2 | test_sync_merge.py::test_apply_never_deletes_local | 删 | 250 |
| S67 | L102 | 写入行 updated_at 盖当前时刻 | K | 理由：合并数据视为本地最新修改，否则被远端新行覆盖 | 保留一句 | 250 |
| S68 | L102 | 排除表成员放行 + 256MB 解压预查 | D2 | test_sync_merge.py::test_load_allows_excluded_table_members / test_oversized_zip_member_rejected | 删 | 400 |
| S69 | L102 末 | 完成后 mark_dirty + schedule_now | D1 | sync_merge.py | 删 | 100 |
| S70 | L104-106 | 任务数据导出 CSV/ICS 字段与规则 | D2 | tests/test_export.py（4 例：BOM/路径/RRULE-EXDATE-全天/端点校验） | 删；另修 L104-105 代码段内断行（"成 ` 换行 `"）格式缺陷 | 900 |
| S71 | L110 | 三槽 _AUTOBACKUP_SLOT_MIN/认领键/补领截止 2h | D2 | test_sync.py::test_claim_autobackup_three_slots | 删 | 600 |
| S72 | L111 | auto_backup 文件名/effective_backup_dir | D2 | test_sync.py::test_auto_backup_names_and_manifest / test_create_backup_atomic_and_no_temp_leftovers | 删 | 300 |
| S73 | L112 | prune 7 天；pattern 红线不波及 pre-restore | D2 | test_sync.py::test_prune_keeps_week_and_spares_others | 文删，红线留 backup.py 注释 | 350 |
| S74 | L113 | 不进 jobs.py 注册表（避免两页口径分叉） | K | 产品取舍 | 保留一句 | 100 |
| S75 | L117 | 「立即同步」POST /run→needs_confirm 弹确认条 | D5 | needs_confirm 已退役（sync_engine.py 无该符号；test_sync_engine.py:188-236 断言不含）；SyncSettings.tsx:175 run 流程仅 polling，`confirm` 态属 backup（:521/:699） | 删 | 350 |
| S76 | L117 | 自管理面板/三组卡片/冲突明细表/2s 轮询 5min | D1 | SyncSettings.tsx | 删 | 400 |
| S77 | L117 末 | SetInput maxLength/type 可选 prop | D1 | 组件 prop 复述 | 删 | 100 |
| S78 | L119 | 2026-11-14/15 布局定稿精修（账号密码合行等） | D3 | 日期叙事 | 删 | 600 |
| S79 | L119 | 按钮不再禁用；测试结果不持久化（用户拍板） | K | 产品决策 | 保留 | 300 |
| S80 | L123 | 安全注记：DPAPI/密文不迁移/明文边界/不内嵌秘密 | K | 凭据安全注记 | 保留 | 700 |
| S81 | L127 | 测试文件清单 | D1 | 四文件仍准确 | 删 | 200 |
| S82 | L127 | 「全量 1445 passed」 | D5 | 现为 100 文件（pytest 收集数见主会话 2027 例） | 删 | 100 |
| S83 | L128 | 真机用例 SB 系列 → manual-tests.md | R | 指针 | 保留 | 100 |
| S84 | L128 | B 机先清 seed；dev 形态 seed 灌测试数据 | D5 | services/seed.py:1「2026-11-15 起 lifespan 不再调用——任何模式启动一律零灌入」；AGENTS.md 同述 | 删 | 250 |
| S85 | L132 补充 11-17 | 换址清基线与在途轮互斥 exclusive() 409 | D2 | test_sync.py::test_config_server_change_conflicts_with_running_sync / test_config_server_change_resets_sync_baseline | 删 | 500 |
| S86 | L133 补充 11-17 | manifest 自清理排除表条目 | D2 | test_sync_engine.py::test_manifest_prunes_excluded_table_entries | 删 | 450 |
| S87 | L134 补充 11-17 | httpx.Client 随轮复用；429/503 文案 | D1 | sync_webdav.py；test_module03::test_webdav_faults_fail_gracefully_and_recover 部分覆盖 | 删 | 400 |
| S88 | L138 补充 12-11 | 全 22 张同步表守卫触发器 + get_or_create_singleton | D5 | 实跑 `len(SYNC_TABLES)`=23；database.py:605 `_EXTRA_SYNC_UA_TABLES` 12 张文档未提。已有 D2：test_module03::test_all_sync_tables_have_updated_at_trigger_and_guard_raw_sql | 删（以测试为准） | 500 |
| S89 | L139 补充 12-11 | 覆盖恢复防僵尸/跳过 flush/凭据回填/resolve-restore 三选 | D2 | test_module03::test_backup_two_phase_restore_and_resolve_modes / test_lifespan_skips_exit_flush_when_pending_restore_exists | 压缩为一句 | 900 |
| S90 | L140 补充 12-11 | apply_merge 保护锁定记忆规则 + ai_reflect>120 裁剪 | H | test_sync_merge.py/test_module03 无 locked/120 断言（grep 零命中；module03:764 仅构造 ai_reflect 行）→ pytest：overwrite 策略下 `user_manual`/`chat` 锁定规则不被覆写；ai_reflect 低置信 >120 条裁剪至 120。难度：中 | 补测试，文删 | 300 |
| S91 | L140 补充 12-11 | 阶段 2.5 纯拉取表快照前推 | H | test_qa_sync_wal.py / test_sync_engine.py 无「纯拉取表即时落盘 Base」断言 → pytest：对端变更拉取后未推表 `_base_path` 已更新且下轮无 PUT。难度：中 | 补测试，文删 | 200 |
| S92 | L141 补充 12-18 | 任务拆解新列纳入 row_codec 与三路合并 | D2 | tests/test_task_split.py:26-85（迁移补列、无自引用外键、round-trip） | 删 | 500 |

### 小结 sync-backup.md
- 字节分布：D1 ≈ 6,550 / D2 ≈ 13,100 / D3 ≈ 760 / D4 0 / D5 ≈ 1,550 / H 600 / K ≈ 3,900 / R 300。
- 可删字节估计（D1+D2+D3+D5）：≈ 21,900B，其中 D2 删除前提是测试名已登记于代码（建议在 sync_engine.py 模块头保留一行「守卫/真值表/冷启动见 test_sync_engine.py」）。
- 须保留字节估计（K+H+R+D5 需更新项中仍有效的排除理由）：≈ 4,800B。
- 两个「补充（日期）」段判定：L130-134 三条中两条为 D2（行为已被测试锁定）、一条 D1，整体属实施史，可删；L136-141 中 S88 D5、S89/S92 D2、S90/S91 H——保留价值在于两条未测行为（S90/S91），文字本身可删。

## docs/chat-comm.md（25385）
| # | 位置(行号/章节) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| C1 | L3-5 | 2026-10-23 落地，同日增企微+微信 | D3 | 落地叙事 | 删 | 200 |
| C2 | L5 | agents 对话逻辑零改动，远程轮复用桌面轮管道 | K | 架构原则 | 保留一句 | 100 |
| C3 | L9-13 | 决策 1 统一上下文 + 理由（单秘书心智/pending 跨渠道） | K | 产品取舍理由 | 保留 | 700 |
| C4 | L14-16 | 决策 2 微信纯 httpx 自实现，不装 OpenClaw 防 hook 封号 | K | 产品/安全取舍理由 | 保留 | 400 |
| C5 | L14 | 飞书/钉钉/企微走官方 SDK 长连接 | D5 | 飞书已改自研：services/channel_adapters/feishu.py:1「零 lark_oapi 依赖」、requirements.txt:26、AGENTS.md「飞书已切换为轻量自研 feishu_client」 | 改为「钉钉/企微 SDK，飞书自研 WS」 | 200 |
| C6 | L18-19 | 仅单聊：四渠道判定字段 | D2 | test_chat_channels.py::test_feishu_extract_filters / test_dingtalk_extract_filters / test_wecom_extract_filters / test_wechat_extract_filters | 删 | 450 |
| C7 | L20 | 群聊不响应，无 @ 唤醒计划 | K | 范围决策（与 L275 重复） | 保留一处 | 80 |
| C8 | L24-31 | 2026-12-21 #03 重构：adapters/ChannelCoordinator/dispatch_inbound | D1 | channel_adapters/{base,feishu,dingtalk,wecom,wechat}.py、chat_channels.py:280-530 一致 | 删（日期叙事），或压成 3 行索引 | 700 |
| C9 | L34-36 | 飞书 lark-oapi ws / 企微 aibot WSClient / 微信长轮询 | D5 | lark_oapi 已移除（build_backend.py:138 显式 excludes）；钉钉/企微部分仍准确（requirements.txt:28-29） | 更新飞书半句 | 300 |
| C10 | L37-41 | 回调过滤链→InboundEvent→dispatch_inbound 去重→deliver | D1 | chat_channels.py:424-440 | 删 | 500 |
| C11 | L43-46 | 快查三连/TURN_LOCK 串行 | D1 | chat_turn.py:372 `get_turn_lock`；test_handle_incoming_disabled_hint / no_model_hint / not_ready_hint | 删 | 300 |
| C12 | L47-48 | 段 1 append 即 broadcast chat_sync，不等整轮 | K | 时序契约（桌面端轮次开始即显示远程消息），真机反馈定案 | 保留一句 | 200 |
| C13 | L49-52 | 段 2 build_initial_state→invoke→finalize_turn | D1 | chat_channels.py:211 `_run_turn_sync` | 删 | 400 |
| C14 | L53-59 | reply/chat_sync tasks_changed/schedule_compaction | D1 | chat_channels.py、chat_turn.py:358 | 删 | 500 |
| C15 | L62-63 | 死锁三禁 | K | 设计红线，不可机械编码 | 保留 | 300 |
| C16 | L64-66 | 非流式 invoke + render_channel_markdown 4000 截断/脚注 | D2 | test_chat_channels.py::test_render_channel_markdown；chat_channels.py:44/56 | 删（「json_mode 半截 JSON 无法消费」理由可留代码注释） | 400 |
| C17 | L72-79 表 飞书列 | lark-oapi ws.Client.start()/sender_type/卡片/tenant_access_token | D5 | feishu_client.py:271 `send_message` httpx 自研，无 ws.Client / CreateMessageRequestBuilder；过滤字段仍由 test_feishu_extract_filters 锁定 | 删 SDK 细节，判定字段以测试为准 | 400 |
| C18 | L72-79 表 钉钉/企微列 | SDK 名/单聊字段/回帖/探测 | D2 | test_dingtalk_extract_filters / test_wecom_extract_filters / test_wecom_push_reuses_live_client | 删（探测字段保留为 R 协议参考可选） | 600 |
| C19 | L81-84 | 企微坑①同 bot 单连接互踢；保存/测试后全量重启收敛 | K | 外部平台约束 + 取舍（秒级窗至多丢一条） | 保留 | 500 |
| C20 | L85 | 「模块级 `_wecom_prev` 引用」 | D5 | wecom.py:107 `self._prev` 实例属性；文档 L177 自身已写 `WecomAdapter._prev` | 改名或删 | 80 |
| C21 | L85-87 | 企微坑②认证失败只 emit error 不断连 | K | SDK 行为坑 | 保留 | 350 |
| C22 | L87-89 | 企微坑③disconnect 跨线程 call_soon_threadsafe | K | SDK 行为坑（wecom.py:128） | 保留 | 350 |
| C23 | L90-91 | 企微坑④loop 线程内 .result() 死锁 | K | 死锁三禁①同源 | 保留 | 300 |
| C24 | L95-99 | iLink 基址/公共头/鉴权头 | R | 协议参考（wechat.py 常量） | 保留或迁代码注释 | 500 |
| C25 | L101-108 | 扫码登录链/hold 长轮询 40s/状态机 | D2 | test_wechat_login_roundtrip_and_persist / test_wechat_login_states / test_wechat_login_hold_timeout_is_wait / test_wechat_login_error_422 | 删 | 900 |
| C26 | L109-111 | app_id=bot_token/app_secret=baseurl；PUT wechat 恒 422 | D2 | test_upsert_rejects_wechat_and_unknown；test_wechat_login_roundtrip_and_persist | 删 | 350 |
| C27 | L112-117 | getupdates 字段/context_token 刷新/client_id 排重 | D2 | test_wechat_worker_loop_and_expired / test_wechat_extract_filters | 删 | 600 |
| C28 | L118-120 | sendmessage 带 context_token；_strip_markdown | D2 | test_strip_markdown_samples | 删 | 350 |
| C29 | L121-123 | 会话过期 -14 → conn_ok=False 退出 | D2 | test_wechat_worker_loop_and_expired / test_wechat_state_roundtrip_and_expiry | 删 | 350 |
| C30 | L124-125 | 探测 4s ReadTimeout=有效 | D2 | test_wechat_probe_three_forms | 删 | 250 |
| C31 | L127-129 | 钉钉 snake_case 属性映射；飞书 data.event 链 | D2 | test_dingtalk_extract_filters / test_feishu_extract_filters | 删 | 350 |
| C32 | L129-133 | 飞书 CreateMessageRequestBuilder 单参调用坑 | D5 | feishu_client.py:271-289 自研 httpx `send_message(receive_id_type="open_id")`，无 RequestBuilder | 删 | 400 |
| C33 | L133-143 | 飞书模块级 loop 坑/_drain_stopped_loop/SDK 升级复查 | D5 | lark_oapi 已移除；`_drain_stopped_loop` 在 services/ 零命中（grep） | 删 | 900 |
| C34 | L143-147 | 已读回执/进入单聊事件注册空处理器 | D1 | feishu_client.py:64-65 仍列两事件为忽略项；机制已非 SDK handler | 压成一句「新事件类型加入忽略清单」 | 400 |
| C35 | L151-154 | chat_channels 表字段清单 | D1 | models.py:554 | 删 | 250 |
| C36 | L152 | app_secret「明文，ModelProvider 单用户先例」 | D5 | models.py:572 `app_secret: SecretText`「本机引用」；与本文件 L222「设备凭据库，不回显」矛盾 | 删 | 200 |
| C37 | L154-155 | 已入 config_backup 快照 | D2 | test_snapshot_roundtrip_includes_chat_channels | 删 | 200 |
| C38 | L156-161 | 端点清单 CRUD/test/enabled/push/delete | D1 | routers/chat_channels.py | 删 | 300 |
| C39 | L156-158 | app_id/app_secret 原样回显（编辑回填+眼睛） | D5 | chat_channels.py:327-343 `row_to_out` 无 app_secret；test_channel_list_omits_secrets；本文件 L222 自述不回显 | 删 | 250 |
| C40 | L158-159 | 保存即探测；留空保旧 | D2 | test_upsert_feishu_probe_ok_persists / test_upsert_edit_empty_secret_keeps_old / test_probe_refreshes_on_demand | 删 | 150 |
| C41 | L162-165 | 微信扫码两端点/票据 TTL 300s | D1 | chat_channels.py:638-663；`_wechat_logins` 已为 adapter 实例 `self._logins`（wechat.py:183） | 删 | 350 |
| C42 | L166-167 | messages.source 列语义 | D1 | models.py | 删 | 200 |
| C43 | L171 | start_all 于 lifespan 快照恢复后 | D1 | chat_channels.py:512 | 删 | 150 |
| C44 | L172-175 | epoch 代际守卫 + 挂点 | D2 | test_deliver_epoch_guard / test_handle_incoming_stale_epoch_dropped / test_restart_workers_launches_enabled_rows / test_notify_config_changed_noop_without_loop / test_coordinator_with_fake_adapter_handshake_and_epoch | 删 | 500 |
| C45 | L172-173 | 守卫理由：残活线程回调闭包捕获旧代即失活 | K | worker epoch 守卫理由 | 保留一句 | 150 |
| C46 | L176-177 | 企微互踢防线 WecomAdapter._prev + 1s 退避 | D4 | 重复 §3.1 坑①（C19） | 删 | 200 |
| C47 | L178-179 | 微信过期退出不自动重连 | D2 | test_wechat_worker_loop_and_expired | 删 | 250 |
| C48 | L180 | shutdown 置 _closing | D2 | test_shutdown_blocks_restart | 删 | 100 |
| C49 | L184-187 | 前端卡体系复用 data-card/四钮/ghost 按钮 | D1 | ChatCommSettings.tsx；2026-10-23 对齐叙事 | 删 | 700 |
| C50 | L187-193 | 凭据模态 FormModal/mcp-field/密码态眼睛 | D1 | 组件复述 + 三轮真机叙事 | 删 | 600 |
| C51 | L193-198 | 测试按钮闪变/徽标/conn-error 分类 | D1 | lib/conn-error.ts classifyConnError | 删 | 300 |
| C52 | L196-198 | 后端探测文案协议：固定中文不含 httpx 类型名 | D2 | test_upsert_network_error_returns_summary；chat_channels.py:163 `_write_probe_result` | 删（协议一句可留 conn-error.ts 注释） | 200 |
| C53 | L199-203 | 微信扫码形态 ScanLoginModal 轮询/配对码/回落 | D1 | 组件复述 | 删 | 600 |
| C54 | L204-205 | CopilotPanel 渠道徽标 | D1 | 组件复述 | 删 | 150 |
| C55 | L206 | App.tsx chat_sync 白名单早退 + tasks_changed→reloadTasks | H | 前端无 chat_sync 载荷测试（taskStore.test.ts 仅 reload）→ vitest：模拟 EventSource chat_sync 载荷，断言 setAiRefreshKey 早退不触发提示音、tasks_changed 时调用 reloadTasks。难度：中 | 补测试，文删 | 350 |
| C56 | L206 | _channel_cards_text draft/split/delete + confirm_shortcut | D2 | test_channel_cards_text_forms / test_handle_incoming_delete_card_guide | 删 | 250 |
| C57 | L208-218 §七 | 凭据申请指引（四平台步骤+链接） | R | 面向用户的运维参考；设置页模态同款 | 保留（或迁前端 setup_url/模态文案，文档留链接） | 900 |
| C58 | L220-223 §八 | 安全注记：凭据库/不回显/最小权限 | K | 凭据安全注记（本节为正确版本） | 保留 | 450 |
| C59 | L227-233 §九 | 测试清单 | D1 | 与 test_chat_channels.py 44 例一致 | 删 | 800 |
| C60 | L234-238 §九 | 打包：lark-oapi collect-submodules ×4 | D5 | build_backend.py 无 lark_oapi collect（:138 为 excludes）；requirements.txt:26 已去 lark-oapi；dingtalk_stream/aibot 仍在 | 删 | 500 |
| C61 | L238-239 | 「打包产物启动冒烟为待验证项」 | D5 | 已发版多轮（AGENTS.md 发版验收节），待验证表述过时 | 删 | 100 |
| C62 | L241-247 §十 | 推送开关与 enabled 正交（用户决策） | K | 产品决策（有效运维知识，非实施史） | 保留 | 500 |
| C63 | L249-252 | 目标缓存 push_target 比对短路 | D2 | test_save_push_target_cache_and_skip | 删 | 350 |
| C64 | L253-255 | push_to_channels 入口 _MAX_TEXT/不落库 | D2 | test_push_to_channels_dispatch / test_coordinator_with_fake_adapter_push_dispatch_and_isolation | 删 | 350 |
| C65 | L256-261 | _fire_push 七挂点 + 周报；夜间碎片/采集卡不推 | D2 | test_fire_push_background；workflows.py 七处 `_fire_push` 与文档一致 | 删挂点清单，「不推」取舍留一句 | 450 |
| C66 | L262 | 飞书复用 `_feishu_send` | D5 | feishu.py:60 `send_feishu_message`，无 `_feishu_send` | 删 | 80 |
| C67 | L263-264 | 钉钉 oToMessages/batchSend，staffId 无 unionId | D2 | test_dingtalk_push_request_shape | 删 | 300 |
| C68 | L264-265 | 企微复用在线 worker，`_wecom_prev` 跨线程 | D5 | 名称过时（wecom.py `self._prev`）；行为由 test_wecom_push_reuses_live_client / test_wecom_push_short_connect 锁定 | 删 | 300 |
| C69 | L266-268 | 微信模块级 `_wechat_ctx_tokens` 共享；24h 过期跳过 | D5 | wechat.py:184 `self._ctx_tokens` 实例属性（本文件 L30 自述已封装 adapter 内） | 改名；「24h 令牌过期尽力而为」保留一句 | 300 |
| C70 | L268 | PushHelpTip 三段气泡规格 | D1 | 组件复述（2026-10-23 用户定案叙事） | 删 | 400 |
| C71 | L269-271 | 推送开关行 176px 定高/PUT 即时生效不重启 | D1 | ChatCommSettings.tsx | 删 | 300 |
| C72 | L273-282 §十一 | 已知取舍清单 | K | 取舍理由（TURN_LOCK 无看门狗/invalidate 丢消息可接受/md 不白名单等） | 保留（与 tech-debt 去重，留一份） | 1000 |
| C73 | L284-288 | 已知局限：远程渠道无法确认 bulk 草案 | K | 仍开放：chat_channels.py grep `bulk` 零命中；属未修复局限非实施史 | 保留（并入 §十一） | 250 |

### 小结 chat-comm.md
- 字节分布：D1 ≈ 8,450 / D2 ≈ 8,600 / D3 ≈ 200 / D4 200 / D5 ≈ 3,300 / H 350 / K ≈ 7,400 / R 1,400。
- 可删字节估计（D1+D2+D3+D4+D5）：≈ 20,750B。
- 须保留字节估计（K+H+R）：≈ 9,150B，压缩后约 6,000B。
- §七凭据申请指引：R（有效运维参考，非实施史）；§十定时任务推送：用户决策段 K、其余 D2/D5；文末「已知局限」：K（仍开放）；sync-backup.md 两个「补充」段：见 S85-S92。
- 最严重的过时面：飞书 lark-oapi 整条链（C5/C9/C17/C32/C33/C60/C66）共约 2,800B 全部失效；凭据回显两处（C36/C39）与 §八安全注记直接矛盾。
