# 性能与工程质量侦察快照（2026-12-07）

> UI 收敛工程开工前的性能盘点，来源：开工前全量扫描。**施工时重验**——行号与计数
> 会随后续批次落地而漂移，本文件是起点坐标不是永恒事实。票据刻意不含文件路径，
> 路径坐标只住本 notes。

## 1. package.json、Lint 与 TS 配置

**依赖（15 个）**：react/react-dom ^19.1.0、@tauri-apps/api ^2、plugin-autostart
^2.5.1 / dialog ^2.7.3 / notification ^2.4.0 / opener ^2 / shell ^2.3.6、html2canvas
^1.4.1、lucide-react ^1.43.0、lunar-typescript ^1.8.6、qrcode.react ^4.2.0、
react-markdown/remark-gfm ^10.1.0/^4.0.1、@fontsource-variable/inter ^5.3.0。

**devDependencies（6 个）**：@tauri-apps/cli ^2、@types/react ^19.1.8、
@types/react-dom ^19.1.6、@vitejs/plugin-react ^6.0.2、typescript ~6.0.3、
vite ^8.0.16。**无任何 lint/test 依赖。**

**scripts（6 条）**：dev、build（tsc && vite build）、preview、tauri、build:backend、
build:all。**无 lint、无 test 脚本。**

**ESLint**：根目录无任何配置文件；src/ 残留 29 处
`// eslint-disable-next-line react-hooks/exhaustive-deps`（12 文件）——注释存在但
ESLint 从未安装。无 prettier/editorconfig/lint-staged。

**tsconfig**：strict: true、noUnusedLocals、noUnusedParameters、
noFallthroughCasesInSwitch、isolatedModules、noEmit、target ES2020、jsx react-jsx、
bundler 模式。

## 2. React 性能 API 使用量化（src/ 全量 grep）

| API | 次数 | 位置 |
|---|---|---|
| React.memo | **1** | components/CopilotPanel.tsx:81（CopilotMarkdown，为流式 rAF 高频刷新保护） |
| useMemo | **26 处 / 8 文件** | SearchModal 6、DataSettings 4、QuickAdd 4、App 3、WidgetWindow 2、EnergyCurve 2、ScheduleCanvas 2、McpServerForm 3 |
| useCallback | **8 处 / 3 文件** | 全在 settings/（SyncSettings 3、ShortcutSettings 3、JobsSettings 2）——业务主界面 0 处 |
| React.lazy / Suspense | **0** | — |
| 列表虚拟化 | **无**（无相关库也无手写） | — |

## 3. 状态与数据流

- **顶层组件**：App.tsx（1413 行），29 个 useState + 16 个 useEffect。src/ 全局
  useState 370 处/39 文件、useEffect 137 处/34 文件。main.tsx 包 StrictMode。
- **状态管理**：无 Zustand/Redux/Jotai/MobX，**无任何 createContext**。唯一全局态
  是 lib/taskStore.ts（205 行）——模块级单例（tasks/projects/loadedFromDay）+
  useSyncExternalStore（导出 useTaskStore）。任何 commit()（upsertTasks/mapTask/
  mapTasks/reloadPruned 等 11 个写原语）通知所有订阅者 → **App 整体重渲染**，
  Sidebar/ScheduleCanvas/CopilotPanel/InboxPanel 全部陪跑。
- **SSE 数据流（4 条）**：
  - 2 条 EventSource 长连接挂 App.tsx：:293 `/api/reminders/stream`（提醒 →
    setReminderToasts/playSound）；:373 `/api/ai/stream`（工作流事件 →
    reloadTasks() 全量重拉、setAiRefreshKey、setAiUnread）。
  - 2 条 POST SSE（lib/sse.ts 的 streamSsePost）：聊天 streamChat 进
    CopilotPanel.tsx:980（消息入本组件 useState，打字机有 rAF 节流 + memo 化
    气泡）；统计问答 askStats 进 StatsChatPanel.tsx:130（delta 帧每帧直接
    updateLast setState，**无 rAF 节流**）。
  - CopilotPanel 与 StatsChatPanel 均**常驻渲染**（display:none 切页，保 SSE 流
    不断）。
- **重渲染范围**：SSE 工作流事件触发 reloadTasks（taskStore.reloadPruned，3 个
  请求后 commit）→ App 树整体重算；App.tsx:679 `scheduledEvents =
  tasks.filter(isScheduled)`、:682 `inboxCount = tasks.filter(...)` **在 render
  body 每次重建**（未 useMemo）。

## 4. 定时器/轮询

| 位置 | 频率 | 效果 |
|---|---|---|
| components/ScheduleCanvas.tsx:374 | setInterval **60s** | setNow(new Date()) → 2707 行画布整体重渲染（驱动「现在」红线） |
| widget/WidgetWindow.tsx:254 | setInterval **60s**（+visibilitychange 立即校正） | setNow → 1629 行小部件窗口重渲染 |

无其他周期轮询。setTimeout 共 29 处，几乎全是一次性 UI 提示自动消失（2-8s）；
例外：settings/DataSettings.tsx:515 OAuth 状态轮询（5s×最多 60 次，条件触发）、
settings/SyncSettings.tsx:162 同步完成轮询、lib/api.ts:37 启动重试 1.2s（上限
60s，仅打包版后端未就绪时）。

## 5. vite.config.ts 与代码分割

vite.config.ts（43 行）：react 插件、Tauri dev server（端口 1420/HMR/忽略
src-tauri）、**多页面入口** rollupOptions.input（main=index.html、reminder、
widget 三窗）。**无 manualChunks、无其他构建优化配置。**

dynamic import 仅 1 处：components/ReportsPanel.tsx:468 `await import(
"html2canvas")`（PNG 导出，已懒加载）。

dist 实测产物（11-24 构建）：main-*.js 462KB、ScheduleCanvas-*.js 388KB（多入口
共享 chunk 自动拆分）、contextMenu-*.js 238KB、html2canvas-*.js 199KB（独立
chunk）、CSS 95KB+48KB，合计 2.1MB。

## 6. 重资产与日期库

- html2canvas（199KB）：仅 ReportsPanel PNG 导出一处，已动态 import。
- **图表零三方库**：StatsCharts.tsx 头注释明言「纯 div/flex 自绘 + Canvas 组件
  共用取色工具，零图表库依赖」；EnergyCurve（SVG path）、MultiLineTrend（SVG+
  ResizeObserver）、HabitHeatmap（Canvas）、HealthRadar（Canvas）全自绘。
- lunar-typescript：仅 ScheduleCanvas.tsx:19（HolidayUtil/Solar，农历与休班角
  标）；月视图 42 格每格调 lunarDayMeta。
- 无 dayjs/moment/date-fns；日期全用原生 Date；lib/rrule.ts 是自写模块（toRrule
  字符串构造），不是 rrule npm 包。
- react-markdown+remark-gfm 被 CopilotPanel/StatsChatPanel/ReportsPanel 三个面板
  静态引入（进主 chunk）。lucide-react 按需具名 import。

## 7. 前端测试

**零前端测试**。无 vitest/playwright/@testing-library/jest 依赖，src 下无
*.test.*/*.spec.* 文件。现有验收手段：tsc（随 build）+ 后端 pytest 1817 例 +
docs/manual-tests.md（94KB 手工清单）+ docs/qa-bug-checklist.md。根目录有
.playwright-cli/ 目录（工具残留，非测试工程）。

## 8. 性能反模式证据（事实清单）

**大列表全量 DOM 渲染（无虚拟化）**：

- 周视图日程卡：ScheduleCanvas.tsx:1500 `weekDayEvents[i].map`（7 列全量内联
  渲染）；月视图 :1568 `monthCells.map`（42 格）；日视图 :2142
  `dayTimeline.map`——均为内联 map，无子组件拆分、无 memo。
- 聊天消息列表：CopilotPanel（messages 全量渲染，memo 仅护 md 气泡）、
  StatsChatPanel（全量渲染，流式无节流）。
- 收件箱/项目列表：InboxPanel.tsx:462-493 render body 内 `tasks.filter(...)+
  sort(...)` 链（全量 tasks，每次渲染重建，无 useMemo）。
- 搜索结果：SearchModal 有 300ms 防抖 + GROUP_LIMIT=25 截断 + useMemo 分组
  （:127-153），是唯一有界列表。

**每次渲染重建的大对象/数组（sort/filter 链）**：

- App.tsx:679/682：tasks.filter ×2，每次 App render 执行。
- ScheduleCanvas.tsx：:495-499 dayEvents/dayTimeline/lanes、:571-575
  weekDayEvents（7× collectOn）+weekLanes、:622-644 monthCells（42 格，每格
  allDayOn+occurrencesOn+**sort**）、:458-462 computeVirtualBlocks（每次
  sort）——全部 render body 内派生，仅 hiddenBufferKeys（:432）一个 useMemo。
  13 处 `.sort()` 分布在 8 文件（ScheduleCanvas 4 处）。
- StatsChatPanel.tsx:88-94 updateLast 每次 delta 帧浅拷贝整个 messages 数组。
- docs/improvement-backlog.md §五登记「微优化四项」已被裁定「边际收益不值」
  （2026-11-17 复审不修）；tech-debt.md 记录过两处已修性能项（缓冲块隐藏集
  useMemo、pick_important_meetings 60s tick 全表扫描）。

## 性能现状概述

最可能的热点集中在任务数据链：taskStore 每次 commit（乐观写、SSE 工作流触发的
reloadTasks、peer 同步）都会让 1413 行的 App 整树重渲染，叠加 App 与 2707 行
ScheduleCanvas render body 内的全量 filter/sort/42 格月视图派生（二者几乎不用
useMemo），以及 60 秒一次的 setNow 时钟 tick 对画布的整体重渲染。流式输出方面
CopilotPanel 已有 rAF 节流 + 唯一一处 memo，但 StatsChatPanel 的 delta 帧仍逐帧
setState 无节流；全部列表无任何虚拟化。工程验收手段方面，前端处于零测试、零
ESLint、零 lint 脚本状态，回归完全依赖 tsc、后端 pytest 与 94KB 手工清单，
React 渲染性能没有任何量化护栏与基线数据。
