---
name: Clara
description: 本地优先 AI 日程助手的桌面界面——幕僚案头：分层玻璃、浅印主色、案头文具控件
colors:
  # 主色：幕僚印
  aide-indigo: "#6366f1"
  aide-indigo-deep: "#4f46e5"
  aide-indigo-soft: "#e0e7ff"
  aide-indigo-line: "#c7d2fe"
  # 语义色
  vermilion: "#ef4444"
  vermilion-deep: "#dc2626"
  amber: "#f59e0b"
  pine: "#22c55e"
  # 中性：案头纸色与墨阶
  desk: "#f7f7f8"
  surface: "#ffffff"
  ink-strong: "#111827"
  ink-body: "#4b5563"
  ink: "#6b7280"
  ink-muted: "#9ca3af"
  line: "#e5e7eb"
  grid-line: "#f3f4f6"
  toggle-track: "#e2e2e7"
  # 玻璃层 fill（亮色）
  glass-rail: "rgba(243, 244, 247, 0.6)"
  glass-canvas: "rgba(255, 255, 255, 0.55)"
  glass-panel: "rgba(255, 255, 255, 0.62)"
  glass-card: "rgba(255, 255, 255, 0.72)"
  glass-pop: "rgba(255, 255, 255, 0.78)"
  glass-input: "rgba(255, 255, 255, 0.5)"
  glass-track: "rgba(17, 24, 39, 0.06)"
  # 暗色套：夜案（同名 token 的 dark 覆盖值）
  night-desk: "#1c1d21"
  night-surface: "#25262b"
  night-aide-indigo: "#818cf8"
  night-aide-indigo-deep: "#a5b4fc"
  night-vermilion: "#f87171"
  night-amber: "#fbbf24"
  night-pine: "#4ade80"
  night-ink-strong: "#f3f4f6"
  night-ink: "#9ca3af"
  night-ink-muted: "#6b7280"
  night-line: "#3a3b42"
  night-grid-line: "#2e2f35"
typography:
  display:
    fontFamily: "Inter Variable, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
  headline:
    fontSize: "14.5px"
    fontWeight: 600
    lineHeight: 1.5
  title:
    fontSize: "13.5px"
    fontWeight: 500
    lineHeight: 1.5
  body:
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontSize: "12.5px"
    fontWeight: 500
  label:
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.5
  micro:
    fontSize: "10.5px"
    fontWeight: 600
    letterSpacing: "0.3px"
  mono:
    fontFamily: "ui-monospace, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  pill: "999px"
spacing:
  "2xs": "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  "2xl": "16px"
  "3xl": "22px"
components:
  button-primary:
    backgroundColor: "{colors.aide-indigo-soft}"
    textColor: "{colors.aide-indigo-deep}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: "30px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.aide-indigo-line}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink-body}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: "30px"
    padding: "0 14px"
  button-ghost:
    backgroundColor: "{colors.glass-track}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: "30px"
    padding: "0 10px"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.vermilion-deep}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: "30px"
    padding: "0 14px"
  button-icon:
    rounded: "{rounded.sm}"
    size: "22px"
  button-icon-md:
    rounded: "{rounded.md}"
    size: "28px"
  input:
    backgroundColor: "{colors.glass-input}"
    textColor: "{colors.ink-strong}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: "28px"
    padding: "0 10px"
  input-capsule:
    backgroundColor: "{colors.glass-input}"
    rounded: "{rounded.xl}"
    height: "44px"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  nav-item-active:
    backgroundColor: "{colors.glass-card}"
    textColor: "{colors.ink-strong}"
  card:
    backgroundColor: "{colors.glass-card}"
    rounded: "{rounded.lg}"
    padding: "14px 16px"
  card-event:
    backgroundColor: "{colors.glass-card}"
    rounded: "{rounded.xl}"
    padding: "12px"
  pill:
    backgroundColor: "{colors.glass-track}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "1px 7px"
  pill-active:
    backgroundColor: "{colors.aide-indigo-soft}"
    textColor: "{colors.aide-indigo-deep}"
  popover:
    backgroundColor: "{colors.glass-pop}"
    rounded: "{rounded.lg}"
    padding: "6px"
  toggle:
    backgroundColor: "{colors.toggle-track}"
    rounded: "{rounded.pill}"
    width: "32px"
    height: "18px"
  toggle-on:
    backgroundColor: "{colors.aide-indigo}"
  segmented:
    backgroundColor: "{colors.glass-track}"
    rounded: "{rounded.md}"
    padding: "3px"
  segmented-active:
    backgroundColor: "{colors.glass-card}"
  send-button:
    backgroundColor: "{colors.aide-indigo}"
    rounded: "{rounded.md}"
    width: "32px"
    height: "32px"
---

# Design System: Clara

## Overview

**Creative North Star: "幕僚案头"**

Clara 的界面是一张磨砂玻璃案头：应用底层是柔和的天光光斑（靛紫压左上、天蓝压右上、暖粉沉下中、紫罗兰收右下，基色 #f7f7f8），三栏像摊开的案头文件分列其上——左侧导航是索引页签，中栏时间轴是当日主卷，右栏是幕僚（Clara）的进言席。Clara 是幕僚，用户是做决定的人：界面的一切都为"让决策者一眼看清、一键落定"服务，自己从不出声。

气质是四词并存：克制低调（细线框、浅淡印色、零渐变零内高光）、轻盈通透（玻璃分层、光斑透底）、精密紧凑（12.5px 控件字阶、1px 刻度线、2–12px 间距节奏）、温润柔和（8px 小圆角、弥散阴影、中文回退字体）。桌面应用形态是前提：紧凑信息密度、键盘优先、类原生质感；不存在网页式的留白与营销节奏。

已确认的视觉反参照（绝不长成这样）：Material 式大投影卡片、营销落地页式大留白与大标题、霓虹 / 高饱和渐变的赛博感、木纹纸纹皮革等拟物材质。

**Key Characteristics:**
- 分层玻璃：结构面板只做半透明 tint，blur 与投影只落在悬浮叶子（弹层 / 浮层 / 模态 / 拖动卡）
- 浅印主色：主操作是浅靛底 + 深靛字，实心靛只属于发送钮与开关轨道
- 案头文具控件：细线框、8px 圆角、28–30px 紧凑高度；内部对齐与等宽数字保持仪器级严格
- 像素等价：既有灰阶不合并近似色，亮色 token 值逐位不变
- 5px 细滚动条、2px 靛描边焦点环、0.15s 统一过渡——三条全站惯例

## Colors

调色板是一套"幕僚印色"：靛色是幕僚的印，红色是决策者的朱批，琥珀与松绿是两种低声提醒，其余是从案头白到墨阶的中性纸色；暗色套"夜案"同名覆盖，不另造色相。

### Primary
- **幕僚靛** `#6366f1`（暗 `#818cf8`）：`--accent`。只做实色锚点——发送钮底、开关轨道、流式光标、今日日期、"今天"文字、图表主填充；不用于大面积底色。
- **幕僚靛·深** `#4f46e5`（暗 `#a5b4fc`）：`--accent-deep`。靛色的文字形态：主按钮字、链接、选中项文字、Markdown 强调。暗色套里反而更浅——深底上提对比。
- **幕僚靛·淡** `#e0e7ff`（暗 `rgba(99,102,241,0.18)`）：`--accent-softer`。主按钮底、用户气泡、选中胶囊底、模型卡激活底。
- **幕僚靛·线** `#c7d2fe`（暗 `rgba(129,140,248,0.4)`）：`--accent-border`。焦点环（2px）、选中描边、用户气泡边、输入聚焦边、accent 描边按钮。

### 语义
- **朱批红** `#ef4444`（暗 `#f87171`）：`--danger`。需要立刻决断之处：删除确认实底、冲突徽标、当前时刻线、错误提示、拖拽冲突外圈。**朱批·深** `#dc2626`（暗 `#b91c1c`）是其文字形态 `--danger-deep`；**朱批·淡** `#fef2f2`（暗 `rgba(248,113,113,0.12)`）是悬停底 `--danger-softer`；`--danger-tint` `rgba(239,68,68,0.06)` 是边界透镜斜纹。
- **琥珀** `#f59e0b`（暗 `#fbbf24`）：`--orange`。提醒与中等优先级：中优先级色条、精力峰段、待办滞留徽标、校验失败徽标、项目星标。族内 `--warn-tint` `rgba(245,158,11,0.08)` / `--warn-border` `rgba(245,158,11,0.35)` / `--warn-badge-bg` `rgba(245,158,11,0.14)`。
- **松绿** `#22c55e`（暗 `#4ade80`）：`--green`。完成与低优先级：完成勾、低优先级色条、校验通过、休息日标记。午休建议块是独立浅绿族 `--lunch-bg #f0faf5` / `--lunch-border #a7e3c2` / `--lunch-icon #58c08c` / `--lunch-text #3aa377`（暗 `#12291d` / `#2f6b4a` / `#4ca877` / `#6fc796`）。

### Neutral
从案头白到墨阶，各灰阶独立成立（像素等价红线，不合并）：
- **案头白** `#f7f7f8`（暗 **夜案** `#1c1d21`）：`--bg-app`，也是 `--app-bg` 光斑的基色。
- **纸面** `#ffffff`（暗 `#25262b`）：`--surface`，只用于实底例外（开关圆点、radio 内底、提醒窗卡）。
- **墨阶**：`--text-primary #111827`（暗 `#f3f4f6`）→ `--text-emphasis #1f2329`（卡标题）→ `--text-strong #1f2937`（浮层标题）→ `--text-active #374151`（菜单选中）→ `--text-body #4b5563`（正文 / 次按钮字）→ `--text-secondary #6b7280`（次要文字）→ `--text-tertiary #52525b`（侧栏分组标题）→ `--text-muted #9ca3af`（占位、刻度、计数）。暗色套按同序提亮。
- **线**：`--border #e5e7eb`（暗 `#3a3b42`）1px 常规、1.5px 卡与对话框；`--grid-line #f3f4f6`（暗 `#2e2f35`）时间网格、行分隔、悬停微底；`--footer-line #f0f0f3`（暗 `#33343a`）面板头尾线。
- **轨道与徽标底**：`--toggle-track` / `--badge-bg` `#e2e2e7`（暗 `#3f4046`）；`--footer-bg #f7f8fa`（暗 `#1f2024`）。
- **弱交互件**：`--tick-muted #b3b8c0` 时间刻度、`--handle-idle #c4c7ce` 拖拽手柄、`--handle-resizer #c7cbd4` 分栏拖拽条（暗 `#565962` / `#4b4e57` / `#52555e`）。
- **遮罩**：`--scrim rgba(17,24,39,0.28)`（暗 `rgba(0,0,0,0.5)`）模态遮罩；`--scrim-soft rgba(17,24,39,0.12)`（暗 `rgba(255,255,255,0.14)`）滚动条 thumb、追踪列表底。

### 玻璃层（fill）
半透明 fill 按用途分档，亮色以白为基、暗色以烟色为基：
- `--glass-rail rgba(243,244,247,0.6)`（暗 `rgba(23,24,28,0.55)`）侧栏 / 设置菜单列
- `--glass-canvas rgba(255,255,255,0.55)`（暗 `rgba(30,31,36,0.45)`）中栏画布 / 报告全宽页——月视图日期数字对比度的下限约束
- `--glass-panel rgba(255,255,255,0.62)`（暗 `rgba(32,33,38,0.52)`）右栏 / 对话框本体
- `--glass-card rgba(255,255,255,0.72)`（暗 `rgba(41,42,48,0.62)`）卡片 / 导航选中 / 助手气泡 / 浮动提示条
- `--glass-card-compact rgba(255,255,255,0.8)`（暗 `rgba(44,45,52,0.72)`）月视图紧凑卡（无 blur 补偿档）
- `--glass-pop rgba(255,255,255,0.78)`（暗 `rgba(41,42,48,0.78)`）弹层 / 详情浮层 / 周头
- `--glass-pop-soft rgba(255,255,255,0.55)`（暗 `rgba(32,33,38,0.55)`）聊天指令 / 语句联想弹层（用户定更透）
- `--glass-input rgba(255,255,255,0.5)`（暗 `rgba(255,255,255,0.05)`）输入内嵌底；`--glass-track rgba(17,24,39,0.06)`（暗 `rgba(255,255,255,0.07)`）分段轨道 / 小件底 / 行内代码底
- 有色玻璃：`--lunch-glass rgba(240,250,245,0.68)`（暗 `rgba(18,41,29,0.6)`）午休幽灵卡；`--ghost-glass rgba(224,231,255,0.62)`（暗 `rgba(46,46,80,0.62)`）AI 草案幽灵块
- `--glass-widget rgba(255,255,255,calc(0.93 - var(--widget-transparency,0.2)))`（暗 `rgba(30,31,36,calc(1 - t))`）桌面小部件壳——由"小部件透明度"设置驱动，暗色恒比亮色浓 0.07 保白壁纸对比度

### 图表与项目色
- 图表三线：`--chart-1 #3b82f6`（完成待办·蓝）/ `--chart-2 #a855f7`（日程发生·紫）/ `--chart-3 #f97316`（时间花费·橙）；暗 `#60a5fa` / `#c084fc` / `#fb923c`。
- 项目色点十色（`PROJECT_COLORS`，Tailwind 500 系，JS 内联）：`#6366f1 #3b82f6 #06b6d4 #22c55e #84cc16 #f59e0b #f97316 #ef4444 #ec4899 #8b5cf6`，7px 圆点落在侧栏与项目标签。
- 固定低透明叠加（无 token 惯例，亮暗同值）：蓝胶囊 `#3b82f6` on `rgba(59,130,246,0.12)`、绿胶囊 `#16a34a` on `rgba(22,163,74,0.12)`、成功徽标底 `rgba(34,197,94,0.12)`、警示徽标底 `rgba(245,158,11,0.12)`。

### Named Rules
**The 朱批 Rule.** 红色只出现在需要用户立刻决断的位置——删除、冲突、超载、当前时刻、错误。强调、装饰、进度、品牌一律不用红；需要"提醒但不决断"时用琥珀。

**The 浅印 Rule.** 主操作永远是浅靛底 + 深靛字（`--accent-softer` / `--accent-deep`），hover 才加深一档到 `--accent-border`；实心 `--accent` 面只属于发送钮、开关轨道与图表填充——按钮永远比内容低一头。

**The 像素等价 Rule.** 不合并近似灰阶，不改既有 token 的亮色值；新增颜色先问"是否已有同义 token"，确无才新增并同时给出亮暗两值。

## Typography

**Display / Body / Label 字体**：`"Inter Variable", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`——Inter Variable 本地打包（`@fontsource-variable/inter`）承担拉丁与数字，中文回退苹方 / 微软雅黑；全站单一字族，等宽只在路径、命令、代码处用 `ui-monospace, Consolas, monospace`。字阶紧凑：最大 16px，主体 12–12.5px，标签 10.5–11.5px；字重以 500 与 600 两档为主，700 仅限 9.5px 标签胶囊、10.5px 分组标题与统计雷达数值；没有细字也没有粗黑标题。数字一律 `tabular-nums`（计数、时间、版本）。

### Hierarchy
- **Display**（600 · 16px · 1.5）：面板标题、设置页标题、画布日期（行高 26px、字距 −0.1px）。全站最大字号，到此为止。
- **Headline**（600 · 14.5px · 1.5）：日程卡标题（14px）、详情浮层标题、聊天 Markdown h1（15px）/ h2（14.5px）、引导卡标题（13.5px）——卡内与浮层内的第一层级。
- **Title**（500 · 13.5px · 1.5）：待办标题（15px/500）、卡片名称、设置行名、气泡正文（13.5px/1.65）、Markdown h4。
- **Body**（400 · 12.5px · 1.5）：控件文字、元信息、设置行说明、正文、表格；**Control**（500 · 12.5px）是按钮与输入的字重态。
- **Label**（500 · 11px · 1.5）：胶囊、状态徽标、次级元信息、时间副标。
- **Micro**（600 · 10.5px · 字距 0.3–1.4px）：分组标题（侧栏分组 700 / 1.4px、搜索分组 700 / 1.2px、设置组 600 / 0.3px）、计数徽标、时间刻度（10.5px/400 `--tick-muted`）、农历与节假日角标（9px/400）。
- **Mono**（400 · 12px）：本地路径、CLI 参数、Model ID、代码块。

### Named Rules
**The 两档字重 Rule.** 标题 600、正文与控件 500、说明 400，三档之外只有微标签允许 700；不引入 300 细字，不做粗黑大标题。

## Layout

桌面三栏外壳，默认 1440×900、最小 1220（= 左 200 + 中 ≥480 + 右 540）：
- **左栏 Sidebar** 200px（可拖 160–320），`--glass-rail` tint、右 1px `--border`，内距 `22px 14px 20px`；导航项 `8px 10px`、圆角 8、gap 10、图标 15px；顶部组间距 14，项目组 margin-top 12。
- **中栏 ScheduleCanvas** flex:1，`--glass-canvas` tint、右 1px `--border`；头部 `.schedule-console` 内距 `22px 24px 14px`、gap 16；分段控件右侧动作组 gap 10。
- **右栏 Copilot / Inbox** 540px（可拖 420–720，可整体折叠），`--glass-panel` tint；头部内距 `18px 24px`（收件箱 `16px 20px`）、底线 1px `--footer-line`（收件箱 `--grid-line`）；聊天 feed 内距 18、gap 14；收件箱主体 `14px 20px 16px`、列表 gap 12。
- **分栏拖拽条** 7px 绝对定位贴分界线，hover 显 1px `--handle-resizer` 竖线，z 10。
- **统计报告页**全宽特例：`.report-page` 占满中 + 右，`--glass-canvas` tint 不挂 blur；仅在 ≤1000px（`report-duo` 单列）与 ≤860px（总览带单列）两处容器收窄——全站唯二的媒体查询，无其他断点（桌面固定内核）。

时间轴网格：
- 日 / 周视图每小时 80px，30 分钟粒度；时间刻度左 14px、宽 38px 右对齐（10.5px `--tick-muted`），网格与卡片锚定 `left:64px / right:20px`；网格线 1px `--grid-line`。
- 周视图七列 flex 等分、列间 1px `--grid-line`，卡内距收到 `8px 7px`；周头 sticky（内距 `9px 0 7px`、`--glass-pop` + blur-pop、底线 `--grid-line`），今日列文字 `--accent`。
- 月视图 7×6 等分网格，格间 1px `--grid-line`，板内距 `10px 8px 12px`；紧凑卡定高 22px、步进 25px（日期行 22 + 卡 22 + 缝 3）；非当月卡 0.5 / 已过 0.3 透明。
- 议程视图 `repeat(auto-fill, minmax(min(320px,100%),1fr))` gap 10，日卡 10px 圆角。

设置与弹层：
- 设置对话框 `min(1160px, 100vw−64) × min(760px, 100vh−64)`，左菜单列 200px `--glass-rail`、右内容 `--glass-panel`；分页体 `22px 28px 32px` gap 22，行 `13px 16px` 行间 1px `--grid-line`；数据卡三列 grid gap 12。
- 配置模态 `min(520px, 100vw−64)` 宽、`min(640px, 100vh−64)` 高；搜索弹层 `min(560px, 100vw−64) × min(560px, 100vh−96)`；确认气泡 200 / 240（`.wide`）；详情浮层 300 宽、`100vh−24` 高内滚；首启访谈 `min(480px, 92vw)` 宽、86vh 高。

密度与节奏：间距只用 2 / 4 / 6 / 8 / 10 / 12（gap 众数 8px），卡内距 12–16，面板内距 18–24；控件高度 22（图标钮）/ 24（胶囊）/ 26（分页钮）/ 28（输入、下拉触发、卡内动作钮）/ 30（全局文字按钮）/ 32（发送钮）/ 42（快捷录入壳）/ 44（聊天壳）。

层级梯（z-index）：−1 垫层 → 1 透镜 → 2 精力轨道 → 10 拖动卡 / 拖拽条 / 图表 tooltip → 12 项目菜单 → 20 周头 → 30 详情浮层 / 联想弹层 → 40 确认气泡 / 快捷录入弹层 → 45 熔断条 → 50 设置 → 60 配置模态 / 下拉弹层 → 80 提醒（居中）→ 1200 撤销条 → 1250 长任务提醒 → 1400 首启访谈 → 2600 顶部首拉提示条。

### Named Rules
**The 既有档位 Rule.** 控件高度只取 22 / 24 / 26 / 28 / 30 / 32 / 42 / 44，字号只取 9 / 10 / 10.5 / 11 / 11.5 / 12 / 12.5 / 13 / 13.5 / 14 / 14.5 / 15 / 16；不新增中间值，不以放大留白换"呼吸感"。

## Elevation & Depth

**分层玻璃**（用户确认）：深度靠"透"不靠"浮"。结构面板（侧栏 / 画布 / 右栏 / 卡片 / 设置菜单列）只做半透明 tint，背后是平滑光斑，blur 等于恒等所以不挂；真 frost 留给背后有内容的表面——悬浮叶子才挂 `backdrop-filter`、弥散投影与顶缘 rim。应用底 `--app-bg` 是径向光斑（亮：靛紫 `rgba(99,102,241,0.14)` 左上、天蓝 `rgba(56,189,248,0.12)` 右上、暖粉 `rgba(244,114,182,0.1)` 下中、紫罗兰 `rgba(167,139,250,0.08)` 右下；暗色三斑 α≤0.11）。

**Shadow Vocabulary**（亮 / 暗）：
- `--shadow-detail` `0 8px 28px rgba(17,24,39,0.1)` / `rgba(0,0,0,0.36)`——最轻一档：应用气泡、项目菜单、"新消息"胶囊。
- `--shadow-pop` `0 12px 32px rgba(17,24,39,0.12)` / `rgba(0,0,0,0.42)`——弹层标配，常与 rim 逗号组合：确认气泡、快捷录入弹层、联想弹层、下拉弹层、拖动中的卡、图表 tooltip、撤销条。
- `--shadow-float` `0 18px 48px rgba(17,24,39,0.14)` / `rgba(0,0,0,0.46)`——详情浮层、独立提醒窗卡。
- `--shadow-modal` `0 28px 80px rgba(17,24,39,0.18)` / `rgba(0,0,0,0.5)`——设置对话框、配置模态、首启访谈。
- `--glass-rim` `inset 0 1px 0 rgba(255,255,255,0.55)` / `rgba(255,255,255,0.08)`——玻璃厚度感的唯一来源，单段 inset 高光，可与上述任一投影组合。
- 微投影（无 token，固定三处）：开关圆点 / 滑块 `0 1px 2px rgba(0,0,0,0.15)`；分段选中 `0 1px 3px rgba(0,0,0,0.12)`；能源页签 `0 1px 2px rgba(0,0,0,0.06)`。

**Blur 三档**（亮暗同值）：`--glass-blur-card blur(12px) saturate(1.35)` 日程卡 / 浮动提示条；`--glass-blur-pop blur(20px) saturate(1.5)` 弹层族与 sticky 周头；`--glass-blur-modal blur(28px) saturate(1.35)` 对话框与设置遮罩。

### Named Rules
**The 悬浮叶子 Rule.** `backdrop-filter` 与投影只挂在悬浮叶子：fixed 弹层（确认气泡 / 快捷录入 / 联想 / 下拉 / 详情浮层 / 模态遮罩）、拖动中的卡、浮动提示条、sticky 周头、日程卡本体。结构面板与含 fixed 后代的表面（`.schedule` / `.schedule-detail` 本体 / `.inbox` / `.sidebar` / `.settings-dialog` 本体 / `.settings-card` / `.model-card`）一律只 tint——filter 非 none 的元素会成为其 fixed 后代的包含块，坐标即漂移。审计测试：给任一表面加 blur 前，先数它里面有没有 `position: fixed`。

**The 垫层 Rule.** 需要整体 frost 又含 fixed 后代的容器（对话框 / 详情浮层 / 配置模态 / 首启访谈）用 `::before` 垫层：`position:absolute; inset:0; z-index:-1; border-radius:inherit; backdrop-filter`，本体 `isolation:isolate` 只留 tint。

**The 实底例外 Rule.** 三处不进玻璃体系：独立提醒窗 `.reminder-toast` 用 `--surface` 实底 + `--shadow-float`（透明窗口上无内容可透）；桌面小部件壳直透壁纸只靠 `--glass-widget` tint（Chromium 采不到窗口外像素）；logo、实底按钮白字、开关白圆点、radio 内底维持 `--surface`。

## Shapes

圆角策略按"纸的厚薄"分档：4px（气泡尾角、行内代码、标签高亮）/ 6px（22px 图标钮、菜单选项、紧凑卡、确认气泡内按钮）/ 7px（项目行与内联编辑框：侧栏项目项、新建与重命名输入、详情标题编辑）/ 8px（控件、导航项、28px 图标钮、分段项）/ 9–10px（设置 / 数据 / 模型卡、确认气泡、下拉弹层、应用气泡、议程日卡、透镜框、浮动提示条）/ 12px（对话框、详情浮层、日程卡、待办卡、聊天胶囊壳、两种气泡、联想弹层、长任务提醒）/ 999px（胶囊、徽标、开关、滚动条、提醒动作钮）。同族内不新增中间值。

边框语言：
- 1px `--border` 是默认线；1.5px `--border` 只给卡片与对话框——"纸更厚一级"。
- 1px `transparent` 底线垫在按钮与分段项下，防状态切换时跳动。
- `--accent-border` 1px = 焦点环（`outline: 2px; outline-offset: 2px`）、选中描边、用户气泡边、输入聚焦边；弹层选项内缩 `outline-offset: -2px` 防裁剪。
- 虚线是"非实占位"的语法：`1.5px dashed --accent-border` + `--ghost-glass` = AI 草案幽灵块；`1px dashed --lunch-border` + `--lunch-glass` = 午休建议块；`1px dashed rgba(127,127,127,0.45)` + `rgba(127,140,160,0.12)` = 会议缓冲虚拟块；`1px dashed --warn-border` + `--warn-tint` = 拖拽期黄金专注区透镜；`1px dashed --danger` + 45° 斜纹 `--danger-tint` = 边界红线透镜。
- 优先级色条：日程卡与待办卡 `::before` 左侧 4px 宽、圆角 2px、上下内缩 10px（高 `--danger` / 中 `--orange` / 低 `--green`）；今日日期 18px 圆环 1.5px `--accent`。

## Components

**案头文具，刻度为骨**：控件细线框、浅淡印色底、8px 小圆角、28–30px 紧凑高度，用时不抢眼；内部对齐、等宽数字与 1px 刻度保持仪器级严格。

**Buttons（全局文字按钮族，tokens.css 单源）**：高 30px、内距 `0 14px`、圆角 8、12.5px/500、gap 5、过渡 0.15s；无渐变、无内高光、无 text-shadow、无多层投影。primary = `--accent-softer` 底 + `--accent-deep` 字，hover `--accent-border`，active `color-mix(accent-border 80%, accent)`；secondary = 透明底 1px `--border` + `--text-body`，hover `--grid-line`，active `brightness(0.96)`；danger = 透明底 + `--danger-deep` 字，hover 红淡底 + 45% 红描边；ghost = 无边 `--glass-track` 底 + `--text-secondary`、内距 `0 10px`；ghost-accent = 1px `--accent-border` + `--accent-deep`，hover `--accent-softer`。disabled 0.45 透明度 + not-allowed；focus 2px `--accent-border` 外偏移 2。新按钮一律挂族类名，不在组件 CSS 复制盒视觉。

**Icon buttons**：22×22 圆角 6（关闭 / 卡内删除星标 / 折叠小钮）与 28×28 圆角 8（面板折叠 / 发送基准）两档，透明底、`--text-muted`，hover `--grid-line` + `--text-secondary`；图标 `lucide-react`，`strokeWidth 2`，尺寸 14–18px。分页钮 26×26 圆角 6，"今天"文字钮 26 高 14px/500。

**Inputs（全局输入控件族）**：表单分支高 28px、内距 `0 10px`、1px `--border`、圆角 8、`--glass-input` 底、12.5px；聚焦只换描边为 `--accent-border`，不加投影；placeholder `--text-muted`。多行分支同盒 + `resize: vertical`。胶囊壳分支圆角 12：快捷录入壳 42px、聊天壳 44px（内芯透明，盒视觉全由壳承担）。无效态 1px `--danger`。

**Toggle**：轨道 32×18 圆角 999，`--toggle-track` → on `--accent`；圆点 14×14 `#ffffff`、微投影、`translateX(14px)` 0.15s；disabled 0.45；focus 同焦点环。

**Select**：触发器 28px、圆角 8、`--glass-input`、12.5px、chevron `--text-muted` 翻转 0.15s，open 描边 `--accent-border`；弹层 fixed、圆角 10、`--glass-pop` + blur-pop、`rim + shadow-pop`、内距 5px、z 60；选项 `6px 10px` 圆角 6、12.5px，hover `--grid-line`，选中 `--accent-deep`/500，disabled 0.55。

**Segmented**：轨道 `--glass-track` 圆角 8–9、内距 2–3px、gap 2；分段项圆角 6、12.5px `--text-secondary`（视图切换 `4px 13px`，设置段 `4px 10px` 带 5px 图标）；active = `--glass-card` 底 + 1px `--border` + 600 `--text-active`（视图切换）或 `--surface` + 微投影（能源页签）。

**Chips & pills**：胶囊 999 圆角、`1px 7px`、11px/500、行高 1.5——状态徽标 ok / bad / idle = 松绿 / 琥珀 / `--text-muted` 字 + 对应 12% 透明底或 `--grid-line`；通道胶囊 blue / purple / green；时长快捷档与快筛胶囊高 24、`0 9px`、11.5–12px，active = `--accent-softer` 底 + `--accent-border` 边 + `--accent-deep` 字；项目标签胶囊 `--glass-track` 底 9.5px/700 字距 0.8px；滞留徽标 `--warn-badge-bg` 底 + `--warn-border` 边 + `--orange` 字 10.5px/600。

**Navigation**：侧栏导航项 `8px 10px` 圆角 8 gap 10、13.5px `--text-secondary`，hover `--grid-line`，active `--glass-card` 底 + 1px `--border` + `--text-primary`/500，图标 15px；设置菜单项同规格；计数徽标 10.5px/600 `--text-tertiary` on `--badge-bg`；项目项圆角 7、色点 7px、悬停浮出 22px 星标 / 删除钮（删除 hover `--danger`，星标常显 `--orange` 实心）、计数「x/y」10.5px/600 tabular；放置目标 `--accent-softer` 底 + `--accent-border` 边。

**Cards**：设置 / 数据 / 模型卡 = 1.5px `--border`、圆角 10、`--glass-card`、rim 高光、内距 12–16px，hover / active 描边 `--accent-border`（激活卡再叠 `--accent-softer` 底）；日程卡与待办卡 = 圆角 12、1.5px `--border`、`--glass-card`、rim、内距 12（周视图 `8px 7px`）/ 16；月视图紧凑卡 = 圆角 6、`--glass-card-compact`、无 blur 无 rim，行高 1。

**Schedule card family（日程卡单盒规则）**：`.timeline-event.card` 一盒到底——圆角 12、1.5px 边、`--glass-card` + blur-card + rim、`cursor: grab`，标题 14px/600 `--text-strong`、元信息 12px `--text-secondary`、标签胶囊。种类差异只允许在线型与配色：普通日程与待办 = 实线 `--border`；午休建议 = 虚线 `--lunch-border` + `--lunch-glass`（无 blur 无 rim）；AI 草案幽灵 = 独立盒 `1.5px dashed --accent-border` + `--ghost-glass`、12.5px/500 `--accent-deep` 标题；会议缓冲虚拟块 = 独立扁盒 6px 圆角、虚线灰边、11px `--text-muted`。状态只叠透明度与描边：done / past 0.6，非当月 0.5，选中 `--accent-border` 描边，hover `--scrim-soft` 描边，拖动中 `shadow-pop + rim` + 0.92 透明，冲突加 `0 0 0 2px --danger` 外圈，待替换 0.45 + 虚线。

**Detail overlay（详情浮层）**：fixed 300px 宽、圆角 12、1.5px `--border`、`--glass-pop` tint + `::before` blur-pop 垫层、`rim + shadow-float`、z 30；标题 14.5px/600 `--text-emphasis`，元信息 12.5px `--text-muted`，备注 / 纪要框 = 输入族盒视觉，底部动作右对齐 gap 6；顶部 22px 圆角 6 小钮组（完成 on 态 `--green`）。

**Popovers**：确认气泡 200 / 240 宽、圆角 10、`--glass-pop` + blur-pop、`rim + shadow-pop`、z 40、0.12s 淡入——取消 = 1px `--border` + `--glass-card`，确认 = `--danger` 实底白字 hover `--danger-deep`；纵向动作列模式全宽按钮。快捷录入弹层圆角 10 内距 5px、选项 `7px 10px` 圆角 7、13px，hover `--grid-line` + `--accent-deep`。聊天联想 / 语句弹层圆角 12、`--glass-pop-soft` + blur-pop、内距 6–8px，指令名 13px/600 `--accent-deep`。

**Dialogs**：设置 / 配置模态 / 首启访谈统一 = 1.5px `--border`、圆角 12、`--glass-panel` tint + `::before` blur-modal 垫层、`--shadow-modal`；遮罩 `--scrim`（设置遮罩额外 blur-modal）；标题 13.5–16px/600；底部按钮走全局族；关闭三路（Esc capture / 遮罩 / 22px X）。

**Feedback bars**：撤销条底部居中 `bottom:26px`、圆角 10、`--glass-card` + blur-card、1px `--grid-line`、`--shadow-pop`、z 1200、160ms 上升 6px；长任务提醒同位圆角 12、`--accent-border` 边、z 1250，与撤销条并存时自动上移到 `bottom:76px`；首拉提示条顶部居中胶囊 999、`--glass-card` + blur-card、12px、z 2600、`pointer-events: none` 直到出错；专注熔断条 fixed 顶部 14px、圆角 10、1px `--orange`、z 45。底部反馈条 6 秒自隐、与 `Ctrl+Z` 解耦。

**Chat**：用户气泡 = `--accent-softer` 底 + `--accent-border` 边 + `--accent-deep` 字、右下角 4px；助手气泡 = `--glass-card` + `--border` + rim、左下角 4px；均 13.5px/1.65、最大宽 86%、内距 `9px 13px`、圆角 12；流式光标 `▍` `--accent` 1s steps(2) 闪烁；Markdown strong 着 `--accent-deep`；日分隔线 11px `--text-muted` 两侧 1px `--border`；"↓ 新消息"胶囊 = primary 按钮色 + `--shadow-detail`；发送钮 32×32 圆角 8 `--accent` 底白箭头，disabled `--badge-bg`，流式中变 `--danger` 停止钮。

**Reminder toast（独立提醒窗）**：300–380px 宽、圆角 12、1.5px `--border`、`--surface` 实底、`--shadow-float`、无 blur；图标块 32×32 圆角 8 `--accent-softer`/`--accent-deep`；动作钮 999 胶囊 1px `--border` 11.5px，hover `--accent-softer` + `--accent-border` + `--accent-deep`；0.45s 上升 14px 入场、延迟 0.3s。

**Empty state**：居中纵排 gap 6、内距 `32px 18px`、无底无圆角——图标 `--text-muted`、标题 13px `--text-body`、说明 11px/1.6 ≤320px、按钮走全局族；失败态标题 `--danger`。

**Charts**：画布自绘（Canvas / SVG），三线色 `--chart-1/2/3`；横条轨道 8px 圆角 999 `--glass-track`、填充 `--accent` 0.85；tooltip = `--glass-pop` + blur-pop、圆角 8、1px `--border`、`--shadow-pop`；图例点 10px、11px 字；雷达数值 26px/700 `--accent-deep`；精力曲线网格 1px 虚线 `--border`、柱 `--chart-1` 0.8、轴字 9px `--text-muted`；热力图例条 80×8 渐变 `--accent-softer→--accent` / `--danger-softer→--danger`。

**Signature Components**
- **精力轨道**：时间轴左缘 `left:58px` 3px 圆角 999 竖轨（周视图 2px），峰段 `--orange` 0.62、谷段 `--text-muted` 0.3，hover 展宽 5px / 0.92，策略→颜色映射在 `lib/scheduleStrategy.ts`。
- **当前时刻线**：1.6px `--danger` 横线 + 8px 圆点 + 10.5px/600 红色时刻标签，60 秒走针。
- **拖拽透镜**：黄金专注区 = 10px 圆角虚线 `--warn-border` 框 + `--warn-tint` 底 + 11px `--orange` 标签；边界红线 = 同几何 `--danger` 虚线框 + 45° `--danger-tint` 斜纹。
- **冲突徽标**：卡右上 16px 高 `--danger` 实底白字 10px/600，最小宽 16px。
- **日负载条**：120×6 圆角 3 分段条，高 / 中 / 低 / 空闲 = `--danger` / `--orange` / `--green` / `--border`，超载 1px `rgba(239,68,68,0.4)` 边。

## Do's and Don'ts

### Do:
- **Do** 新增文字按钮与文本输入直接挂 tokens.css 全局族类名（`.copilot-prop-btn` / `.model-btn` / `.data-btn` / `.set-input` / `.mcp-input`…），不在组件 CSS 复制盒视觉。
- **Do** 每个可交互元素补 `:focus-visible { outline: 2px solid var(--accent-border); outline-offset: 2px }`；弹层选项内缩 −2px，纯文字链加 4px 圆角。
- **Do** 每个新滚动容器照 5px 细条规格：透明轨道、thumb 默认隐藏、容器 hover 显 `--scrim-soft`、thumb hover `--scrim`、圆角 999；Firefox `scrollbar-width: thin` 兜底。
- **Do** Enter 提交与 Esc 关闭处理器首行加 `if (e.nativeEvent.isComposing) return;`，document / window 级监听同样要加。
- **Do** 悬停与状态过渡统一 0.15s（`background` / `color` / `border-color` / `transform` / `opacity`）；入场用 160ms ease-out 上升 6px。
- **Do** 颜色、阴影、玻璃 fill、模糊一律走 token；亮暗两套同时在 `tokens.css` 给出。
- **Do** 控件高度取 22 / 26 / 28 / 30 / 32 既有档位，字号取 10.5 / 11 / 12.5 / 13.5 / 14.5 / 16 既有字阶。
- **Do** 日程卡种类差异只改线型与配色，盒几何不动。
- **Do** 数字用 `tabular-nums`；分组小标用 600 字重 + 0.3px 字距。

### Don't:
- **Don't** 不要网页式留白、营销大标题、居中 hero 节奏——这是常驻桌面工具，密度与键盘效率优先。
- **Don't** 不要 Material 式大投影、多层投影、渐变按钮、内高光、text-shadow；投影只用四档 token 且只落在悬浮叶子。
- **Don't** 不要给结构面板或含 fixed 后代的表面挂 `backdrop-filter`（包含块红线）；需要整体 frost 用 `::before` 垫层。
- **Don't** 不要合并近似灰阶或改既有 token 亮色值（像素等价红线）；不要在组件 CSS 硬编码颜色。
- **Don't** 不要在 React 合成事件上读 `e.isComposing`（恒 `undefined`），必须经 `nativeEvent`。
- **Don't** 不要用 `--danger` 做强调、进度或装饰；红色只给需要决断的时刻。
- **Don't** 不要让实心 `--accent` 出现在按钮上（除发送钮）——主操作永远是浅靛底深靛字。
- **Don't** 不要新增 700 字重做大标题（仅限 9.5–10.5px 微标签与雷达数值）；不要新增 16px 以上的字号。
- **Don't** 不要高饱和霓虹、赛博发光、拟物材质。
