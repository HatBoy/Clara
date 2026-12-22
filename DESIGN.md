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
- 4px 细滚动条、2px 靛描边焦点环、0.15s 统一过渡——三条全站惯例

## Colors

调色板是一套"幕僚印色"：靛色是幕僚的印，红色是决策者的朱批，琥珀与松绿是两种低声提醒，其余是从案头白到墨阶的中性纸色；暗色套"夜案"同名覆盖，不另造色相。

### Primary
- **幕僚靛** `--accent`：只做实色锚点——发送钮底、开关轨道、流式光标、今日日期、"今天"文字、图表主填充；不用于大面积底色。
- **幕僚靛·深** `--accent-deep`：靛色的文字形态——主按钮字、链接、选中项文字、Markdown 强调。暗色套里反而更浅——深底上提对比。
- **幕僚靛·淡** `--accent-softer`：主按钮底、用户气泡、选中胶囊底、模型卡激活底。
- **幕僚靛·线** `--accent-border`：焦点环（2px）、选中描边、用户气泡边、输入聚焦边、accent 描边按钮。

### 语义
- **朱批红** `--danger`：需要立刻决断之处：删除确认实底、冲突徽标、当前时刻线、错误提示、拖拽冲突外圈。**朱批·深** `--danger-deep` 是其文字形态；**朱批·淡** `--danger-softer` 是悬停底；`--danger-tint` 是边界透镜斜纹。
- **琥珀** `--orange`：提醒与中等优先级：中优先级色条、精力峰段、待办滞留徽标、校验失败徽标、项目星标。族内 `--warn-tint` / `--warn-border` / `--warn-badge-bg`。
- **松绿** `--green`：完成与低优先级：完成勾、低优先级色条、校验通过、休息日标记。午休建议块是独立浅绿族 `--lunch-bg` / `--lunch-border` / `--lunch-icon` / `--lunch-text`。

### Neutral
从案头白到墨阶，各灰阶独立成立（像素等价红线，不合并）：
- **案头白** `--bg-app`，也是 `--app-bg` 光斑的基色。
- **纸面** `--surface`，只用于实底例外（开关圆点、radio 内底、提醒窗卡）。
- **墨阶**：`--text-primary` → `--text-emphasis`（卡标题）→ `--text-strong`（浮层标题）→ `--text-active`（菜单选中）→ `--text-body`（正文 / 次按钮字）→ `--text-secondary`（次要文字）→ `--text-tertiary`（侧栏分组标题）→ `--text-muted`（占位、刻度、计数）。暗色套按同序提亮。
- **线**：`--border` 常规线（卡片与对话框加粗一档）；`--grid-line` 时间网格、行分隔、悬停微底；`--footer-line` 面板头尾线。
- **轨道与徽标底**：`--toggle-track` / `--badge-bg`；`--footer-bg`。
- **弱交互件**：`--tick-muted` 时间刻度、`--handle-idle` 拖拽手柄、`--handle-resizer` 分栏拖拽条。
- **遮罩**：`--scrim` 模态遮罩；`--scrim-soft` 滚动条 thumb、追踪列表底。

### 玻璃层（fill）
半透明 fill 按用途分档，亮色以白为基、暗色以烟色为基：
- `--glass-rail` 侧栏 / 设置菜单列
- `--glass-canvas` 中栏画布 / 报告全宽页——月视图日期数字对比度的下限约束
- `--glass-panel` 右栏 / 对话框本体
- `--glass-card` 卡片 / 导航选中 / 助手气泡 / 浮动提示条
- `--glass-card-compact` 月视图紧凑卡（无 blur 补偿档）
- `--glass-pop` 弹层 / 详情浮层 / 周头
- `--glass-pop-soft` 聊天指令 / 语句联想弹层（用户定更透）
- `--glass-input` 输入内嵌底；`--glass-track` 分段轨道 / 小件底 / 行内代码底
- 有色玻璃：`--lunch-glass` 午休幽灵卡；`--ghost-glass` AI 草案幽灵块
- `--glass-widget` 桌面小部件壳——由"小部件透明度"设置驱动，暗色恒比亮色浓 0.07 保白壁纸对比度

### 图表与项目色
- 图表三线：`--chart-1`（完成待办）/ `--chart-2`（日程发生）/ `--chart-3`（时间花费）。
- 项目色点十色（`PROJECT_COLORS`，JS 内联）落在侧栏与项目标签。
- 固定低透明叠加（无 token 惯例，亮暗同值）：蓝胶囊、绿胶囊、成功徽标底、警示徽标底。

### Named Rules
**The 朱批 Rule.** 红色只出现在需要用户立刻决断的位置——删除、冲突、超载、当前时刻、错误。强调、装饰、进度、品牌一律不用红；需要"提醒但不决断"时用琥珀。

**The 浅印 Rule.** 主操作永远是浅靛底 + 深靛字（`--accent-softer` / `--accent-deep`），hover 才加深一档到 `--accent-border`；实心 `--accent` 面只属于发送钮、开关轨道与图表填充——按钮永远比内容低一头。

**The 像素等价 Rule.** 不合并近似灰阶，不改既有 token 的亮色值；新增颜色先问"是否已有同义 token"，确无才新增并同时给出亮暗两值。

## Typography

**Display / Body / Label 字体**：Inter Variable 本地打包（`@fontsource-variable/inter`）承担拉丁与数字，中文回退苹方 / 微软雅黑；全站单一字族，等宽只在路径、命令、代码处用。字阶紧凑；字重以 500 与 600 两档为主，700 仅限微标签；没有细字也没有粗黑标题。数字一律 `tabular-nums`（计数、时间、版本）。

### Named Rules
**The 两档字重 Rule.** 标题 600、正文与控件 500、说明 400，三档之外只有微标签允许 700；不引入 300 细字，不做粗黑大标题。

## Layout

- **统计报告页**全宽特例：`.report-page` 占满中 + 右，`--glass-canvas` tint 不挂 blur；仅在 `@container report (max-width: 820px)`（`report-duo` 单列）与 `@container report (max-width: 680px)`（总览带单列）两处容器收窄——全站唯二的容器查询，无其他断点（桌面固定内核）。

### Named Rules
**The 既有档位 Rule.** 控件高度只取 22 / 24 / 26 / 28 / 30 / 32 / 42 / 44，字号只取 9 / 10 / 10.5 / 11 / 11.5 / 12 / 12.5 / 13 / 13.5 / 14 / 14.5 / 15 / 16；不新增中间值，不以放大留白换"呼吸感"。

## Elevation & Depth

**分层玻璃**（用户确认）：深度靠"透"不靠"浮"。结构面板（侧栏 / 画布 / 右栏 / 卡片 / 设置菜单列）只做半透明 tint，背后是平滑光斑，blur 等于恒等所以不挂；真 frost 留给背后有内容的表面——悬浮叶子才挂 `backdrop-filter`、弥散投影与顶缘 rim。应用底 `--app-bg` 是径向光斑（亮：靛紫 `rgba(99,102,241,0.14)` 左上、天蓝 `rgba(56,189,248,0.12)` 右上、暖粉 `rgba(244,114,182,0.1)` 下中、紫罗兰 `rgba(167,139,250,0.08)` 右下；暗色三斑 α≤0.11）。

**Shadow Vocabulary**：`--shadow-detail` / `--shadow-pop` / `--shadow-float` / `--shadow-modal` 四档由轻到重（应用气泡 / 项目菜单 → 弹层族与拖动中的卡 → 详情浮层 / 独立提醒窗卡 → 对话框 / 模态 / 首启访谈）；`--glass-rim` 是玻璃厚度感的唯一来源，单段 inset 高光，可与上述任一投影组合。微投影（无 token，固定三处）：开关圆点 / 滑块、分段选中、能源页签。

### Named Rules
**The 悬浮叶子 Rule.** `backdrop-filter` 与投影只挂在悬浮叶子：fixed 弹层（确认气泡 / 快捷录入 / 联想 / 下拉 / 详情浮层 / 模态遮罩）、拖动中的卡、浮动提示条、sticky 周头、日程卡本体。结构面板与含 fixed 后代的表面一律只 tint——filter 非 none 的元素会成为其 fixed 后代的包含块，坐标即漂移。审计测试：给任一表面加 blur 前，先数它里面有没有 `position: fixed`。

**The 垫层 Rule.** 需要整体 frost 又含 fixed 后代的容器（对话框 / 详情浮层 / 配置模态 / 首启访谈）用 `::before` 垫层：`position:absolute; inset:0; z-index:-1; border-radius:inherit; backdrop-filter`，本体 `isolation:isolate` 只留 tint。

**The 实底例外 Rule.** 三处不进玻璃体系：独立提醒窗 `.reminder-toast` 用 `--surface` 实底 + `--shadow-float`（透明窗口上无内容可透）；桌面小部件壳直透壁纸只靠 `--glass-widget` tint（Chromium 采不到窗口外像素）；logo、实底按钮白字、开关白圆点、radio 内底维持 `--surface`。

## Shapes

边框语言：
- 虚线是"非实占位"的语法：`1.5px dashed --accent-border` + `--ghost-glass` = AI 草案幽灵块；`1px dashed --lunch-border` + `--lunch-glass` = 午休建议块；`1px dashed rgba(127,127,127,0.45)` + `rgba(127,140,160,0.12)` = 会议缓冲虚拟块；`1px dashed --warn-border` + `--warn-tint` = 拖拽期黄金专注区透镜；`1px dashed --danger` + 45° 斜纹 `--danger-tint` = 边界红线透镜。

## Components

**案头文具，刻度为骨**：控件细线框、浅淡印色底、8px 小圆角、28–30px 紧凑高度，用时不抢眼；内部对齐、等宽数字与 1px 刻度保持仪器级严格。

**Schedule card family（日程卡单盒规则）**：`.timeline-event.card` 一盒到底；种类差异只允许在线型与配色：普通日程与待办 = 实线 `--border`；午休建议 = 虚线 `--lunch-border` + `--lunch-glass`（无 blur 无 rim）；AI 草案幽灵 = 独立盒 `1.5px dashed --accent-border` + `--ghost-glass`；会议缓冲虚拟块 = 独立扁盒虚线灰边。状态只叠透明度与描边。

## Do's and Don'ts

### Do:
- **Do** 新增文字按钮与文本输入直接挂 tokens.css 全局族类名（`.copilot-prop-btn` / `.model-btn` / `.data-btn` / `.set-input` / `.mcp-input`…），不在组件 CSS 复制盒视觉。
- **Do** 每个可交互元素补 `:focus-visible { outline: 2px solid var(--accent-border); outline-offset: 2px }`；弹层选项内缩 −2px，纯文字链加 4px 圆角。
- **Do** 悬停与状态过渡统一 0.15s（`background` / `color` / `border-color` / `transform` / `opacity`）；入场用 160ms ease-out 上升 6px。
- **Do** 颜色、阴影、玻璃 fill、模糊一律走 token；亮暗两套同时在 `tokens.css` 给出。
- **Do** 控件高度取 22 / 26 / 28 / 30 / 32 既有档位，字号取 10.5 / 11 / 12.5 / 13.5 / 14.5 / 16 既有字阶。
- **Do** 日程卡种类差异只改线型与配色，盒几何不动。
- **Do** 数字用 `tabular-nums`；分组小标用 600 字重 + 0.3px 字距。

### Don't:
- **Don't** 不要网页式留白、营销大标题、居中 hero 节奏——这是常驻桌面工具，密度与键盘效率优先。
- **Don't** 不要 Material 式大投影、多层投影、渐变按钮、内高光、text-shadow；投影只用四档 token 且只落在悬浮叶子。
- **Don't** 不要在 React 合成事件上读 `e.isComposing`（恒 `undefined`），必须经 `nativeEvent`。
- **Don't** 不要用 `--danger` 做强调、进度或装饰；红色只给需要决断的时刻。
