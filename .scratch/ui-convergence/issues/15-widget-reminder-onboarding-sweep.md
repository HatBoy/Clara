# 15: 小部件/提醒窗/入职与全站扫尾

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 三个次级表面收尾：桌面小部件与提醒窗因复用主窗样式而自动受益——核对并修补遗漏处；入职访谈、空态/失败态引导、撤销条等零散表面统一收编。随后做全站一致性巡查：各表面对照令牌标尺逐面检查，补漏或登记豁免。

**Blocked by:** 09, 10, 11, 12, 13, 14（全部页面族完成）

**Status:** done（自动侧闭环 2026-12-10，四笔 style；**人工侧待用户真机验收**。批报告见下方）

- [ ] 三窗（主窗/小部件/提醒窗）观感一体，用户真机验收通过——**待用户**（验收点见批报告末「真机验收点」）
- [x] 小部件窗安全模型红线（不挂 backdrop-filter）零违反——`.widget-shell` computed `none`（冒烟直查）+ widget.css 声明 0 处（grep 命中的 1 行是文件头红线注释原文）；本票新增 backdrop-filter 仅两面且均为安全面（见灰区 9）
- [x] 全站巡查清单问题清零或登记豁免理由——令牌护栏动态差集为空（全部样式表「被引用的 var(--x)」⊆「已定义的 --x:」，JS 运行时注入白名单除外）；孤儿变量 21 处、硬编码色 6 处、焦点态缺口 19 类清零；其余登记豁免 12 条（见灰区）
- [x] 02 同法复测渲染计数无劣化——同日 HEAD/本批背靠背 A/B（12-10 09:32 vs 09:36，工作树 stash 隔离）：React 计数稳定面 **280 项全键逐值零差**（4 指标 + byName 全键 × 2 run × 8 窗，剔 S4 高频窗）；对照件 baseline.pre-15.{md,json} 留档入库；纯 CSS 不动渲染通路
- [x] 静态门全绿；commit（style）——`npm run lint`（--max-warnings 0）+ `npx tsc --noEmit` 全绿；四笔 style 提交（95b5742 / 54912f7 / ffe1a4b / 851345f）

## 批报告（2026-12-10）

### 三窗一体核对结论

小部件与提醒窗的**渲染层 100% 复用主窗组件与类名**（widget/main.tsx 直接 import ScheduleCanvas / InboxPanel / ConfirmPopover 样式），票 09–14 的收编对它们自动生效——冒烟直证：widget 页 QuickAdd 壳底 = `--glass-input`、真实渲染的日历卡底 = `--glass-card`（与主窗同盒同令牌）。两窗**自有样式**的缺口只有小件焦点态与过渡：widget 头部 2 类、提醒卡 2 类，本票补齐。提醒窗整卡 `--surface` 实底是定稿红线（独立透明窗），保留不动。

入职访谈是三个次级表面里**唯一整文件自造视觉**的：17 处 `--surface-1 / --text-1 / --border-1` 等孤儿变量回退（全仓从未定义）+ 3 处 `--accent #6c63ff` 紫色回退——亮色靠回退色撑着、暗色下死白死紫不随主题，是「同一个应用像两三个应用」的典型，本票整文件接入令牌。

### 改了什么（四笔 style，12 个 CSS 文件，+247/−79，零 JSX）

| 笔 | commit | 范围 | 内容 |
| --- | --- | --- | --- |
| 1 | 95b5742 | OnboardingWizard.css + tokens.css | **孤儿变量 17 处清零**；`.onb-btn`（primary / 无修饰=描边次操作）与数字输入 / 原生下拉选择器**桥接进 tokens.css 全局按钮族与输入控件族**（9 + 2 个分组各加一行，JSX 零改，组件 CSS 不再复制盒视觉——同 empty-state-btn 在 11-17 被桥接的先例）；遮罩 `rgba(15,16,24,.45)` → `--scrim`；卡壳对齐 `.data-modal` / `.settings-dialog`（1.5 边 / 圆角 12 / `--shadow-modal` / `--glass-panel` + `::before` 垫层 frost）；分隔线 `--grid-line`；链接钮对齐 `.about-link`（accent-deep 字 + 悬停下划线）；当前步 accent-deep；关闭钮对齐 `.data-modal-close`；错误文案 `--danger`；checkbox `accent-color`；焦点态 4 类 + 过渡 |
| 2 | 54912f7 | ReminderToast.css + UndoBar.css | 提醒卡操作钮 / 关闭钮补焦点态与 0.15s 过渡；撤销条底 `--surface` → `--glass-card` + `blur-card`（同 `.sync-boot-hint` 浮动提示条语言）、阴影 `--shadow-pop`、关闭钮 hover 由 accent 底改中性微底、双钮焦点态与过渡 |
| 3 | ffe1a4b | widget.css | tab / 三 icon 钮 `:focus-visible`（规格同全局按钮族）、icon 钮补 0.15s 过渡；`.widget-shell` 仍不挂 backdrop-filter |
| 4 | 851345f | Sidebar / QuickAdd / EmptyState / ChatCommSettings / EnergyCurve / data-skeleton / App.css | Sidebar 六类交互件焦点态与过渡；QuickAdd 弹层选项、**共享骨架 `.data-modal-close`**（三处弹窗消费，此前仅 UA 默认焦点环）焦点态；EmptyState 孤儿变量 4 处与失败态 `#c04545` → 令牌；`chatcomm-qr-status.bad` `#e5484d` → `--orange`（设置域行内失败态口径，同 sync-error / model-test-result.bad）；`sync-boot-hint.error` 珊瑚色 `#e3a5a5` → `--danger` 并补重试钮 hover / 焦点态；EnergyCurve `var(--chart-1, #6366f1)` 冗余回退摘除 |

### 验证结果

- **冒烟**（smoke-15-sweep.mjs，可复跑；tdd 红→绿）：起隔离环境（`CLARA_DATA_DIR` 临时库 + 后端日志落临时目录）→ 主窗 / `reminder.html` / `widget.html` 三页面断言 **44/44 全绿**。首跑录得 **11/29**（红 = 目标缺口全集；其间 2 条 `reminder pageerror` 经甄别为非样式噪音，见灰区 1）。桥接用**指纹直证**：`onb-btn` 与 `model-btn.ghost`、`onb-btn.primary` 与 `empty-state-btn.primary`、数字输入与原生下拉与 `set-input` 的盒视觉 computed 逐值相等（不写死数值，与族内既有成员比）。断言工程修正三轮：`0s` 被误判为「0.15s 过渡」的假绿（判据收紧为每段恰为 0.15s）、`.onb-input` 这个不存在的类（改按真实后代选择器结构注入）、令牌口径三处（EmptyState 标题取与原值最接近的 `--text-body`、qr-status 取设置域橙、误列的 `.quick-add-hint` 移除）；另一条在收件箱 tab 找日历卡的时序错误断言删除（今日 tab 后的同款断言保留）。均为断言问题非应用缺陷
- **静态门**：`npm run lint`（--max-warnings 0）+ `npx tsc --noEmit` 全绿
- **性能复测**：同日 HEAD / 本批背靠背 A/B，React 计数稳定面 280 项全键逐值零差；两份 md 报告的差异仅为两 run 间个位数 paint / layout 抖动（脚本自判 ✓）与 0.3% 长任务噪声
- **红线核验**：ScheduleCanvas.css 零改动（月视图性能闸门未动）；widget.css backdrop-filter 声明 0 处；新增 backdrop-filter 仅 `.onb-dialog::before` 垫层（独立盒子无后代）与 `.undo-bar`（fixed 叶子，无定位后代）两面；提醒卡整卡实底保留（冒烟断言）
- **dev 库零触碰**：每次隔离跑测前后核对 `clara.db-wal` mtime 不变

### 灰区登记

1. **纯浏览器直开 `reminder.html` 有 2 条既有未捕获异常**：`ReminderWindow.tsx:111` 的 `getCurrentWebviewWindow().hide()` 在非 Tauri 环境同步读 `__TAURI_INTERNALS__.metadata` 抛错（`.catch` 挂不上，StrictMode 双跑 = 2 条）。该页唯一入口是 Tauri 窗口，纯浏览器直开非受支持场景；修它要动 JSX 行为面，不在本票——冒烟按消息精确豁免并登记，其余异常照常计入
2. **`.sidebar-project-rename` 不叠 focus ring**：内联重命名框常显 accent 描边即编辑态，再叠描边是双重强调——冒烟断言其聚焦时描边 = accent-border 且 outline none
3. **`.sync-boot-hint` 边框 `rgba(127,127,127,.3)` 保留**：浮动提示条的轮廓线刻意比 `--border` 深一档才在光斑底上有轮廓，无对应令牌，收编会改观感（票 14 灰区 2 同口径）
4. **语义 tint 色板无令牌**：`rgba(34,197,94,.1x)` / `rgba(245,158,11,.1x)` / `rgba(239,68,68,.1)` 在统计 / 模型 / 数据接入 / 设置域重复 20+ 处，是事实上的惯例色板；收编需新增语义 tint 令牌并改动票 09–12 已验收的多个表面，属设计决策——**登记为后续批项**，本扫尾票不引入新令牌面
5. **品牌色与实底白字不动**：`.data-icon.<brand>` 各产品品牌色、聊天渠道品牌色为品牌固有；`#fff` / `#ffffff` 均为实底彩底上的白字（主按钮 / 进度条 / 头像）与「明确不动的实底」清单成员（开关白圆点、二维码白底）
6. **小件内嵌投影无对应令牌**：开关圆点 / 图标底座的 `0 1px 2px|3px rgba(0,0,0,.06–.15)`，最轻档 `--shadow-detail` 是 8px 28px 弥散，收编改观感——保留
7. **日历域两处硬编码保留**：`focus-preview-note` 阴影 `#0002` 与虚拟块灰蓝边底——票 14 刚定稿的敏感区，不越界（票 14 灰区 2）
8. **焦点态规则副本继续散落**（本票 +5 文件：OnboardingWizard / ReminderToast / UndoBar / widget / Sidebar + QuickAdd + data-skeleton）——票 09 已登记「收编 tokens.css 单源」为后续批项，照登记不单方收编
9. **新增 backdrop-filter 两面**：`.onb-dialog::before` 垫层（同两处弹层先例）与 `.undo-bar`（fixed 叶子）——均为安全面；撤销条半透明底若无 frost 会透出底下日历线条反而比原实底难看，故与 `.sync-boot-hint` 同构挂 `blur-card`
10. **视觉变化最大的一处需真机确认**：入职向导主按钮由「实底紫 + 白字」改为 accent 浅淡底深字（与 empty-state-btn 11-17 桥接同款扁平语言）；卡壳圆角 16 → 12、边框 1 → 1.5（浮层族规格）；`sync-boot-hint.error` 与 `chatcomm-qr-status.bad` 为语义色对齐（红→danger 自适应 / 红→橙）
11. **暂存方式偏离全局规范**：按文件精确 `git add` 而非 `git add .`——工作树有非本票的未跟踪草稿（ab / probe / shots 脚本与根目录 search.md / views.md / tmp-audit.file，票 14 审查已提请处置），不代人入库
12. **`test` 提交类型偏离 spec 字面枚举**（perf / refactor / style / chore 不含 test）——票 09–14 惯例（票 14 灰区 9 同），冒烟脚本 / 对照件 / 批报告随批入库

### 过程事故与处置（如实留痕）

调试冒烟时手写的几个**一次性探针起后端漏传 `CLARA_DATA_DIR`**，跑在了 dev 库上并读到了真实同步配置：写入 8 条测试任务、覆盖 `app_settings.onboarded_at`、对用户坚果云 WebDAV 完成一次真实同步（7 条测试任务上云）、认领当日 `morning` / `ingest@2` / `autobackup@3` 槽位（morning 补账轮被 kill 中断，可能消耗过一次模型额度）。处置（经用户授权）：以当日自动备份 zip 为干净基线全表只读 diff 定污染面 → 后端停止状态下裸 SQL 硬删 8 条、还原 `onboarded_at` 原值（显式盖 `updated_at` 使其在同步 LWW 中胜出）、删两条认领行恢复名额 → 起一次 dev 后端触发同步（日志留档：推送 77 KB、零工作流认领、零 LLM 调用），删除按「本地删除传播」清掉云端。未清的不可逆项：可能已发出的一次晨间简报 LLM 请求（本地无用量记录，无法证实或排除）。冒烟脚本本体一直是隔离的；此后所有自起后端的脚本统一「隔离行在位核对 + 跑测前后 dev 库 WAL mtime 核对」，教训已入项目记忆。

### 真机验收点（待用户）

- **入职访谈**（需未访谈状态才弹）：亮暗两态——磨砂卡壳、主按钮浅紫底深紫字、数字框与下拉的玻璃底与聚焦描边、跳过 / 上一步 / 下一步基线对齐、「去配置模型」悬停下划线、当前步深紫字
- **小部件**：点入后 Tab 的描边；三 icon 钮悬停渐变
- **提醒窗**：完成 / 10 分钟后 / 1 小时后 / 关闭钮的悬停渐变
- **撤销条**：半透明磨砂底、浮层阴影、关闭钮中性 hover
- **侧栏**：搜索框 / 导航项 / 项目行 / 星标与删除 / 设置入口的 Tab 描边与悬停渐变
- **快捷录入弹层**：选项 Tab 描边
- **空态 / 失败态**：收件箱空态文字、加载失败红字，暗色下随主题
- **设置**：聊天通讯二维码过期文案（橙）；配置模态 / 批量排期确认的关闭钮 Tab 描边
- 首拉同步失败提示条的红字可读性与重试钮悬停（低频，可不强求）
