# UI 与样式体系侦察快照（2026-12-07）

> UI 收敛工程开工前的样式盘点，来源：开工前全量扫描。**施工时重验**——行号与
> 计数会随后续批次落地而漂移，本文件是起点坐标不是永恒事实。票据刻意不含文件
> 路径，路径坐标只住本 notes。

## 1. src/ 目录结构总览

**总量**：99 个文件 = 47 个 .tsx（21,623 行）+ 18 个 .ts（3,818 行，lib/ 15 个 +
data/tasks.ts + settings/mcpTemplates.ts + vite-env.d.ts）+ 34 个 .css（11,931
行）。3 个 HTML 入口：index.html（主窗）、reminder.html（提醒窗）、widget.html
（桌面小部件）。

- src/：App.tsx（外壳+视图路由，`ViewId = "schedule" | "inbox" | "datasource" |
  "reports" | "project"` 五视图）、main.tsx、App.css
- src/components/：26 组组件（大部分 tsx+同名 css 成对）
- src/components/settings/：17 个文件（15 tsx + mcpTemplates.ts + 13 css）
- src/lib/：15 个逻辑模块（无 UI）
- src/styles/tokens.css：全局设计令牌
- src/reminder/：独立提醒窗；src/widget/：独立桌面小部件窗

**Top 15 大文件（TS/TSX）**：

| # | 文件 | 行数 |
|---|------|------|
| 1 | components/ScheduleCanvas.tsx | 2707 |
| 2 | components/settings/DataSettings.tsx | 2391 |
| 3 | widget/WidgetWindow.tsx | 1629 |
| 4 | lib/api.ts | 1474 |
| 5 | App.tsx | 1413 |
| 6 | components/CopilotPanel.tsx | 1322 |
| 7 | components/InboxPanel.tsx | 1169 |
| 8 | components/ReportsPanel.tsx | 1060 |
| 9 | components/DataSourcePanel.tsx | 833 |
| 10 | components/settings/SyncSettings.tsx | 762 |
| 11 | components/settings/ChatCommSettings.tsx | 595 |
| 12 | components/settings/McpServerForm.tsx | 569 |
| 13 | components/settings/JobsSettings.tsx | 554 |
| 14 | components/settings/ModelSettings.tsx | 506 |
| 15 | components/settings/MemorySettings.tsx | 439 |

**Top 6 CSS**：ScheduleCanvas.css（2108）、ReportsPanel.css（1273）、
InboxPanel.css（1249）、CopilotPanel.css（867）、DataSettings.css（738）、
StatsChatPanel.css（496）。

## 2. 样式方案

- **纯全局 CSS**：无 Tailwind、无 CSS Modules。组件 tsx 直接 import 同名 css，
  类名全局命名空间（BEM 风格前缀分区：schedule-*、inbox-*、set-*、data-*、
  copilot-*、report-*）。
- **Design token**：全部在 src/styles/tokens.css（345 行），**115 个变量定义
  行**：:root 亮色套 59 个 + html[data-theme="dark"] 暗色覆盖 55 个（blur 三档
  亮暗同值只在 :root 定义）。分四组：原设计稿 16 基础变量、收编硬编码色（阴影
  四档/scrim/文字灰阶/弱交互件等）、图表三线色、毛玻璃套（--app-bg 光斑底 +
  11 个 --glass-* fill 分档 + 3 档 blur + --glass-rim）。
- tokens.css 后半部（193-346 行）承载**全局文字按钮族单源**（见 §4）。
- **暗色模式**：html[data-theme="dark"] 同名覆盖整套变量；lib/settings.ts:122
  的 applyTheme(mode) 三态驱动（light/dark/system——后者经 matchMedia）。三个
  窗口入口都引 tokens.css；widget.css 与 reminder.css 各自把 html/body 压成
  透明（透明窗口需要）。

## 3. 毛玻璃体系

**Token**：--app-bg 复合 radial-gradient 光斑底（亮色四斑 α≤0.14 / 暗色三斑）；
fill 分档 --glass-rail / canvas / panel / card / card-compact / pop / input /
track / widget / lunch-glass / ghost-glass（11 个）；filter 三档
--glass-blur-card: blur(12px) saturate(1.35) / --glass-blur-pop: blur(20px)
saturate(1.5) / --glass-blur-modal: blur(28px) saturate(1.35)；--glass-rim
inset 顶缘高光；阴影四档 --shadow-detail/pop/float/modal。

**挂了 backdrop-filter 的位置**（grep 44 处命中，实际声明约 20 处）：

- App.css:14（.sync-boot-hint，**唯一一处硬编码 blur(14px) 未走 token**）
- ScheduleCanvas.css:666（.timeline-event.card）、860、1257；**1150-1157 行月视图
  性能闸门将小卡 backdrop-filter: none**
- ConfirmPopover.css:15、QuickAdd.css:72、CopilotPanel.css:80/667、
  ReportsPanel.css:1100/1231（119-120 行另有一处 none !important 覆写）、
  StatsChatPanel.css:462、SettingsControls.css:148、ChatCommSettings.css:156、
  DataSettings.css:608、SettingsDialog.css:13/42

**docs/main-layout.md 红线摘要**：

- **backdrop-filter 包含块红线**：filter 非 none 的元素成为其 absolute/fixed 后
  代的包含块——本项目嵌套 fixed 弹层坐标全按视口 inline px 计算，祖先挂 filter
  即坐标漂移 = 功能破坏。
- **禁挂 surface**（内含 fixed 后代，只做半透明 tint）：.schedule、
  .schedule-detail（本体，frost 走 ::before 垫层 z-index:-1 + isolation:isolate）、
  .inbox/.inbox-todo、.sidebar、.settings-dialog 本体（同走垫层）、.settings-card、
  .model-card。
- **安全面**（已挂 blur）：.timeline-event.card（月视图 override 关闭——性能闸
  门，最重视图 blur 面 = 0）、.week-header（sticky 招牌 frost）、.confirm-pop/
  .quick-add-pop/.set-select-pop（fixed 叶子）、.settings-overlay。
- **明确不动的实底**：logo #1f2328、实底按钮 #fff 文字、开关白圆点、radio 圆环
  内底、ReminderToast 整卡；.quick-add-input 透明文字镜像技巧碰不得。
- **定稿声明**：主页面 UI 2026-09-13 定稿、毛玻璃体系 2026-09-17 全站落地定稿。
- **widget.css 独有红线**（13-17 行）：.widget-shell 绝不挂 backdrop-filter——
  Chromium 安全模型禁止采样窗口外桌面，且 filter 会成为 fixed 后代（QuickAdd
  弹层）包含块。

## 4. 现有 UI 一致性约定的代码证据

- **日程卡片盒子（唯一盒子约束）**：ScheduleCanvas.css:442-443 注释明确「全天/
  跨天条复用 .timeline-event.card 盒子（唯一盒子约束），条内布局复刻普通卡两行
  结构」。通用规则在 663-671 行（glass-card 底 + blur-card + rim，白玻璃底/
  优先级左色条/圆角线宽全继承）。
- **滚动条惯例**：.schedule-scroll 5px 细条——透明轨道、thumb 默认隐藏悬停容器
  显 --scrim-soft、hover 加深 --scrim、圆角 999px、Firefox scrollbar-width: thin
  兜底。grep 显示 schedule-scroll 字样出现在 9 个文件（ScheduleCanvas、
  WidgetWindow、ReportsPanel、InboxPanel、CopilotPanel、WhenPicker、
  SettingsControls、GeneralSettings）。
- **按钮族**：tokens.css 193-346 行「全局文字按钮族（2026-11-12 三次定稿 · 扁平
  现代单源）」——6 个既有类名桥接同一套视觉（类名不动、JSX 零改）：
  .copilot-prop-btn（primary/secondary/danger/ghost）、.model-btn（primary/ghost/
  ghost-accent）、.data-btn、.schedule-detail-minutes-cancel/-submit、
  .empty-state-btn。设计语言：零渐变/零内高光/零 text-shadow/零多层投影，
  primary = accent 浅淡底深字。共 133 处引用（12 文件），其中 tokens.css 定义
  48 处、DataSettings.tsx 41 处、CopilotPanel.tsx 16 处、ChatCommSettings.tsx
  12 处。
- **输入控件族：无全局统一**。set-input（SettingsControls 的 SetInput，前缀
  set-）、copilot-* 输入、model-input、mcp-input、data-input、quick-add-input
  各自定义，27 处、11 文件。settings 域内有集中控件
  src/components/settings/SettingsControls.tsx（395 行 + css 357 行）：
  SetToggle/SetSegmented/SetSelect/SetSlider/SetTimeRangeSelect/SetInput 六个
  基础控件，类前缀 set-，规格复刻 .inbox-toggle 与 .quick-add-pop 惯例——但仅
  设置域内复用。

## 5. 主要 UI 表面与组件文件对应表

| UI 表面 | 组件文件（行数） | 样式位置 | 集中/分散 |
|---|---|---|---|
| 日历（日/周/月/议程四视图） | ScheduleCanvas.tsx（2707） | ScheduleCanvas.css（2108） | 单文件集中 |
| 收件箱与项目右栏 | InboxPanel.tsx（1169，mode/project props 复用为项目清单） | InboxPanel.css（1249） | 集中；DataSourcePanel 也 import 它 |
| 快捷录入 | QuickAdd.tsx（287） | QuickAdd.css（111） | 集中；widget 窗 100% 复用 |
| 统计报告页 | ReportsPanel.tsx（1060）+ EnergyCurve（295）+ StatsCharts + HabitHeatmap（162）+ HealthRadar + MultiLineTrend（225）+ WeeklyCalibration | ReportsPanel.css（1273，**收编全部图表类**）+ EnergyCurve.css（207）+ StatsCharts.css（59） | 图表组件无专属 css，类样式全在 ReportsPanel.css |
| 统计页右栏聊天 | StatsChatPanel.tsx（360） | StatsChatPanel.css（496）；头注释声明「UI 与日程助手同规格统一」 | 集中但与 CopilotPanel.css 平行维护两份 |
| 设置中心（11 菜单） | SettingsDialog.tsx（154）壳 + settings/ 15 个分页组件 | SettingsDialog.css（166）+ 13 个分页 css；**页面骨架 .settings-body/.settings-page-* 在 GeneralSettings.css 跨页复用**（Agent/Jobs/Personalize/Memory/Sync/Shortcut/ChatComm 均 import）；ChatCommSettings 与 SearchModal 跨页 import DataSettings.css（data-card/data-modal/data-btn 体系） | 分散 + 显式跨页 import 复用 |
| 数据源页 | DataSourcePanel.tsx（833） | DataSourcePanel.css（260）+ InboxPanel.css（复用待办卡盒子） | 两份 css |
| 统一搜索 | SearchModal.tsx（416） | SearchModal.css（252）+ DataSettings.css（弹层骨架复用 .data-modal-overlay/.data-modal） | 两份 css |
| 聊天面板（日程助手） | CopilotPanel.tsx（1322） | CopilotPanel.css（867） | 集中 |
| 桌面小部件 | widget/WidgetWindow.tsx（1629） | widget.css（239）；widget/main.tsx 直接 import ScheduleCanvas.css + InboxPanel.css + ConfirmPopover.css | 复用主窗组件与类名（渲染层 100% 复用） |
| 提醒窗 | reminder/ReminderWindow.tsx + components/ReminderToast.tsx（151） | ReminderToast.css（159）+ reminder.css（10，仅压透明底） | 集中；独立透明窗整卡实底（毛玻璃红线豁免） |
| 入职访谈 | OnboardingWizard.tsx（265） | OnboardingWizard.css（175） | 集中 |
| 无专属 CSS 的组件 | WhenPicker（复用 inbox-todo-when 类）、SeriesScopeAsk（类在 ScheduleCanvas.css）、ErrorBoundary（纯内联 style） | — | 类样式寄居宿主 css |

## 6. 内联 style={{...}} 使用密度

全 src 共 **62 处、16 个文件**。Top 5：ScheduleCanvas.tsx 22 处、App.tsx 11 处
（栏宽注入等）、widget/WidgetWindow.tsx 11 处、ErrorBoundary.tsx 4 处（无 CSS
文件，全内联）、StatsCharts.tsx / InboxPanel.tsx 各 2 处。其余 10 文件各 1 处。
绝大多数是动态定位/尺寸（绝对坐标、条高、拖拽宽度），非静态装饰样式。

## 7. UI 组件库

**无任何第三方 UI 组件库**。deps 里仅 lucide-react（图标，全站统一 size +
strokeWidth={2}）、react-markdown+remark-gfm、html2canvas、qrcode.react、
lunar-typescript、@fontsource-variable/inter、@tauri-apps/*（6 插件）。**全部
控件手写**。

## 一致性现状概述

UI 统一程度总体较高且有明确成文体系：token 高度集中（tokens.css 单文件 115 个
变量、亮暗双套、毛玻璃三档 blur 全走变量），文字按钮族已收敛为单源（6 个类名
桥接一套视觉），滚动条与日程卡盒子均有文档化红线惯例，暗色模式完整覆盖。最大
的不一致点有三处：一是**输入控件族无全局统一**——set-input/copilot/model/mcp/
data/quick-add-input 六套输入各页面各写各的；二是**样式复用靠跨页 import 而非
抽取**——DataSettings.css 的 data-* 体系被 SearchModal/ChatCommSettings 跨页引
入、GeneralSettings.css 的页面骨架被 7 个设置分页引入、ReportsPanel.css 寄居了
4 个无专属 css 的图表组件的类，依赖关系是隐式的；三是**两套聊天面板
（CopilotPanel 867 行 vs StatsChatPanel 496 行 css）「同规格统一」靠手工平行维
护**，且 App.css 的 sync-boot-hint 仍残留一处未走 token 的硬编码 blur(14px)
与 --text-dim 未定义变量回退。
