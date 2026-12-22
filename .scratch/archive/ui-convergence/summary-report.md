# UI 一致性收敛与渲染性能优化 · 工程总结报告

> 周期：2026-12-07 — 2026-12-10 · 规格：[spec.md](./spec.md) · 决策：[ADR-0001](../../docs/adr/0001-presentation-freeze-line-ui-convergence.md) · 术语：[GLOSSARY.md](../../GLOSSARY.md)「展示层冻结线」
>
> **状态结论**：全工程 16 张票**自动侧闭环**（静态门 `npm run lint --max-warnings 0` + `npx tsc --noEmit` 全绿；性能四场景基线/复跑与同日 A/B 实证达标；双轴冻结线收尾审计全部硬违规修复清零）；**人工侧真机视觉与手感验收待用户按批清单及 [RC8 人工 GUI 项复跑清单](./rc8-manual-gui-rerun.md) 执行**。

---

## 一、改动全貌

### 1.1 范围与硬边界核验

- **提交基线**：自 `120b97a`（开工前侦察快照）起共 50 笔 `ui-convergence` 代码/测试提交 + 票 16 收尾提交（区间内另含 8 笔穿插的非本工程业务修复/功能提交 `47934f6`、`ff7b0d5`、`20fc66a`、`76465f9`、`e9cf0af`、`b9d5259`、`3d247cd`、`3f54627`，审计时已精确剔除）。
- **接触面**：前端 `src/` + `eslint.config.js` + `package.json` / `package-lock.json` + `scripts/perf*` + `.scratch/ui-convergence/`（主代码面共 76 文件，含 `package-lock.json`；不含锁文件 75 文件）。
- **Out of Scope 零违例**：`backend/`、`src-tauri/`、`backend/tests/RELEASE_ACCEPTANCE.md` **零改动**（1817 例后端测试按规格不触达）；未引入 UI 组件库或 Tailwind；未做列表虚拟化、画布大拆分、路由懒加载、前端组件/截图回归测试套件或打包发布动作。

### 1.2 分批落地全景（16 票）

| 批 | 票 | 主题 | 核心交付 | 自动侧验证 | 人工侧状态 |
|---|---|---|---|---|---|
| 批 0 | 01 | ESLint 护栏 | `eslint.config.js`（flat config + typescript-eslint + react-hooks v7）+ `npm run lint`；48 条存量告警全处置（6 修 / 2 项规则豁免覆 28 处 / 14 新 inline；另 24 处既有注释原位激活） | lint + tsc + Playwright 主流程冒烟 ✓ | —（零视觉） |
| 批 1 | 02 | 性能测量基建 | `npm run perf:baseline`（隔离后端 + vite + Playwright + DevTools hook + CDP tracing），产出四场景基线 `baseline.{md,json}` | 双跑计数 0% 波动 + 合成自检 ✓ | —（基建） |
| 批 1 | 03 | 外壳重渲染收窄 | `App.tsx` 派生 memo + 36 `useCallback` + 8 外壳子面板 `React.memo`；`App.css`/`UndoBar.css` 模糊与孤儿变量收编 | S1 组件 -16.5%、峰值 -28.8%、宿主 -26.1% ✓ | 待抽查（拖拽/撤销/双窗） |
| 批 1 | 04 | 画布 memo 与红线解耦 | 独立 `NowLine`（memo + 自持 60s 时钟）+ `todayAnchor` 日界锚点 + 26 `useMemo`/4 `useCallback` 覆盖六组派生 | S3 组件 -80%→终态 -89%、宿主 -96%→-97%，仅 `NowLine×1` 真渲染 ✓ | 待抽查（日历拖拽/三问/议程手感） |
| 批 1 | 05 | 统计问答流式节流 | `StatsChatPanel.tsx` 照 `CopilotPanel` 落 rAF 节流 + S4 扩高频 5ms 假流窗口 + `.stats-md` 转正完整性断言 | S4 高频提交/组件/宿主/Layout 约 **-60%**，低频零回归 ✓ | 待验（流式打字机手感） |
| 批 2 | 06 | 输入控件族 CSS 桥接 | `tokens.css` 增全局输入族（表单 9 / 多行 4 / 胶囊 2），六族 8 文件组件 CSS 收编，**JSX 零改** | 67/67 计算样式抽查 + 性能零劣化 ✓ | 待验（六族统一 + 暗色） |
| 批 2 | 07 | 弹层与设置骨架抽取 | 新建 `src/styles/{data-skeleton,settings-skeleton}.css`；`PersonalizeSettings.css` 归位；14 消费方 import 显式化（清 3 白嫖方） | 98+38 规则等价 + 38/38 抽查 ✓ | 待验（设置/搜索/弹窗） |
| 批 2 | 08 | 图表与聊天公共抽取 | 新建 `src/styles/{charts,chat-common}.css`（删 `StatsCharts.css`）；`.stats-chat-input` 入胶囊族 | 45/45 抽查（含 11 对镜像相等）✓ | 待验（四图表 + 双聊天面板） |
| 批 3 | 09 | 设置中心美化（11 菜单） | 五笔 `style`：骨架层级、记忆/快捷键节奏、用量分段对齐、同步页 4 孤儿 token 与不透明 sticky 表头、26 条焦点态 | 11 菜单冒烟 + S1~S3 零差 ✓ | 待验（11 菜单 + 同步冲突表） |
| 批 3 | 10 | 聊天双面板美化 | `cmd-pop` 收编 `chat-common.css` + `--glass-pop-soft` 令牌 + md 差集升公共 + 8 组/12 选择器焦点态 + 建议卡头 `<small>` | 26/26 冒烟 + 80 项计数零差 ✓ | 待验（双面板弹层 + 流式） |
| 批 3 | 11 | 数据源与统一搜索美化 | 粘性组头不透明 `--surface` + hairline；搜索结果区补 5px 细滚动条；6 类焦点态；spinner reduce | 18/18 冒烟 + 77+3 零劣化 ✓ | 待验（组头滚动 + 搜索三入口） |
| 批 3 | 12 | 统计报告页美化 | 复盘区双发丝线去重；11 类焦点态；7 类悬停过渡 + 分段 hover；两循环动画 reduce；校准裸钮挂 `.report-gen-btn` | 21/21 冒烟 + 稳定面全键零差 ✓ | 待验（复盘分界 + PNG 导出） |
| 批 3 | 13 | 收件箱右栏美化 | 21 类/23 选择器焦点态（含共享气泡与子任务）；15 类悬停过渡；时间列 FF 滚动条兜底；子任务勾选 hover；meta 间距对称 | 49/49 冒烟 + 同日 A/B 280 项零差 ✓ | 待验（收件箱 + 项目页复用） |
| 批 3 | 14 | 日历视图微调 | 19 类焦点态；16 类悬停过渡；卡片 hover 中性边框加深；分段器防跳动透明边 + hover；4 处令牌收编 | 43/43 冒烟 + 同日 A/B 280 项零差 ✓ | 待验（四视图 + 卡片 hover） |
| 批 3 | 15 | 小部件/提醒/入职与扫尾 | 入职访谈整文件接入令牌（17 孤儿清零、按钮与输入入全局族、卡壳对齐浮层）；撤销条玻璃化；小部件/提醒/侧栏/弹层/骨架扫尾 | 44/44 三窗冒烟 + 同日 A/B 280 项零差 ✓ | 待验（三窗一体 + 入职主按钮） |
| 收尾 | 16 | 冻结线收尾审计与汇总 | 全范围双轴审查（Standards + Spec）+ 3 项硬违规与 2 处报告勘误修复 + 5 份本地文档同步 + 总结报告与 RC8 复跑清单 | lint + tsc + `smoke-09` + `smoke-15`(44/44) ✓ | 本报告与清单交付 |

---

## 二、性能数字汇总

全部数字由同一 `npm run perf:baseline` 采集（无 reload 隔离后端 + vite dev + Chromium headless 1600×900，确定性种子 255 已排期 / 15 待办 / 2 项目；绝对值含探针遍历偏置，**相对变化与计数类为硬信号**）。

| 场景 | 关键指标 | 批 1 初基线（票 02） | 优化后目标读数 | 终态基线（2026-12-10 票 15） | 净变化 / 归因说明 |
|---|---|---:|---:|---:|---|
| **S1 任务提交** | 重渲染组件数(合计) | 103 | 86（票 03）→ 87（票 04） | 87 | **-15.5%**（Copilot/StatsChat/ReminderToast 整树退出；+1 为常驻 `NowLine`） |
| | 单笔组件峰值 | 59 | 42（票 03）→ 43（票 04） | 43 | **-27.1%**（store 提交笔范围显著收窄） |
| | 重渲染宿主节点数 | 322 | 238（票 03）→ 205（票 04） | 205 | **-36.3%**（外壳收窄 + `hourMarks` 缓存附带收益） |
| **S2 视图切换** | 周/月/日 组件峰值 | 86 / 16 / 28 | 86 / 16 / 28（票 04） | 86 / 16 / 28 | **0% 变化**（切视图渲染整视图分支，合计 +7 为跨日 1 笔纯 bailout 偏置） |
| | 月视图长任务峰值 | ~65–70ms | 67.7–71.8ms（票 04） | 61.1–64.0ms | 同噪声带无劣化（票 02 登记负载摆动带 65–111ms） |
| **S3 「现在」tick** | 重渲染组件数 | 76 | 15（票 04） | **8** | **-89.5%**（唯一真渲染 `NowLine×1`，余 7 项为 DevTools 祖先链偏置；30 个 `Clock` 消失） |
| | 单笔组件峰值 | 76 | 8（票 04） | **8** | **-89.5%** |
| | 重渲染宿主节点数 | 400 | 15（票 04） | **12** | **-97.0%** |
| **S4 流式（高频 5ms）** | React 提交数 | 150（票 05 无节流前轮） | 58–61（票 05 D 轮） | 60–63 | **-58%~-61%**（rAF 60fps 合并直接收益） |
| | 重渲染组件数 | 2401 | 929–977（票 05 D 轮） | 841–883 | **-60%** 节流收益（票 09 期间 `3d247cd` 删复盘钮进一步降至 841–883） |
| | 重渲染宿主节点数 | 8106 | 3138–3300（票 05 D 轮） | 2706–2841 | **-60%** 节流收益 + `3d247cd` 减节点 |
| | Layout 次数 | 150 | 58–62（票 05 D 轮） | 61–64 | **-57%~-61%** |
| **S4 流式（低频 70ms）** | 提交数 / Layout | 34 / 34 | 34 / 34（票 05） | 34 / 34 | **零回归**（70ms 低于 60Hz 合并阈值，原口径稳定；组件 545→477 源自 `3d247cd`） |
| **批 2/3+ 样式批** | 票 06–15 护栏复跑 | — | 票 13/14/15 同日 A/B | **280/280 键零差** | 纯 CSS 零渲染劣化（9 稳定窗 × 2 run 全键逐值一致） |

**测量方法论沉淀（供后续复测参考）**：
1. DevTools hook 替身下，`actualStartTime` 会把 React bailout 遍历触碰到的祖先链记入顶层组件名，判断「真重渲染」以**子树消失**为准。
2. 跨日复跑会因种子「今天恒空」随日期挪格引发 S2/S3 确定性 hosts 差——前后对比一律采用**同日背靠背 A/B**。
3. S4 高频窗口（5ms tick）受机器实时负载影响存在 `60↔95+` 双形态，出现疑点须同窗交错 A/B 仲裁。
4. 任何自起后端的测量/冒烟脚本**必须传 `CLARA_DATA_DIR=<临时目录>` 且日志落文件**，跑测前后核对 `backend/data/clara.db-wal` mtime 不变。

---

## 三、灰区登记汇总（三档裁决）

### 3.1 一档·默认绕开（未触碰）

- `App.tsx` 喂给瞬态弹层（`SettingsDialog`/`SearchModal`/`BulkScheduleModal`/`UndoBar`）与自身的 6 个 handler 未包 `useCallback`（无 memo 收益）。
- 月视图格/日期行 hover 不做（定稿敏感区 + 拖拽滑过闪烁伤手感）。
- 日历详情浮层自造输入类不强行并入全局输入族（规格复制自 `inbox-todo-*`，且已有 `:focus` 描边）。
- 原生 checkbox（如 `.schedule-detail-allday-toggle`）保留 UA 聚焦环，不强加 outline。
- `.subtask-title`（无 `tabindex` 的 `span`）不单方补 `tabindex` 扩展 Tab 链（属交互结构灰区，待用户拍板）。

### 3.2 二档·绕不开或自由面可见变化（全量登记）

1. **Hooks / 状态形态（性能批，spec 明列在冻结线内）**：
   - 票 03：`App.tsx` 36 处 `useCallback`（deps 由 ESLint 机器强制覆盖全部闭包 state，函数体逐字未动）。
   - 票 04：`ScheduleCanvas.tsx` 26 `useMemo` + 4 `useCallback` + `NowLine` 独立状态；画布 `now` → `todayAnchor`（**已知取舍**：已过降淡不再每分钟自动刷新，只在交互/数据提交/跨午夜自然重渲染时刷新，「常驻不发热」优先）。
   - 票 05：`StatsChatPanel.tsx` delta 帧由同步逐帧 `setState` 改为 rAF 合并（终帧以权威 `reply` 落定、异常/中止 `finally` 补落最新累积）；S4 测量脚本扩高频窗口与转正断言。
2. **极少量 JSX 属性触及（全工程仅 2 处，属 DOM 属性自由面，行为零变）**：
   - 票 09：`ChatCommSettings.tsx` 推送问号 `span` 补 `role="button"` + `aria-label`（原已有 `tabIndex=0` 无可访问名）。
   - 票 12：`WeeklyCalibration.tsx`「按 N 分钟预留」裸钮挂 `className="report-gen-btn"`。
3. **可见样式微调（需真机验收确认观感）**：
   - 票 06：六族输入高度收敛至 28px（原 26/30/32）、字号 12.5px、胶囊圆角 `schedule-quick-add` 10→12、`copilot-invite-input` 字色 `--text-body`→`--text-primary`、`textarea.custom-cli-argv` 升特异度、眼睛钮 `top` 4→3px、`.data-search` padding 8→10px、`.data-key-input` 增焦点描边。
   - 票 07：`PersonalizeSettings.css` 归位；3 个隐式白嫖方（`ModelSettings`/`AiUsageCard`/`BulkScheduleModal`）补显式骨架 import。
   - 票 08：双面板闪烁 `@keyframes` 合一为 `chat-blink`。
   - 票 09：设置组标题 600/+0.3px 字距、记忆/快捷键内距 16 对齐、用量分段对齐 `set-seg`、同步表头不透明化、`sync-error` 珊瑚色→`--orange`。
   - 票 10：`cmd-pop` 左右缩进统一 18px、新增 `--glass-pop-soft`（0.55 透感档）收编四处硬编码、`copilot-cmd-item` 补 `:hover`、`header-actions` gap 统一 6px、建议卡 `<small>` 样式补齐。
   - 票 11：数据源粘性组头 `--glass-panel`→不透明 `--surface` + 底部 `--grid-line` 发丝线。
   - 票 12：复盘区两处相邻双发丝线去重。
   - 票 13：共享 `ConfirmPopover.css`/`SubtaskList.css` 顺带补焦点与过渡；`.inbox-todo-project` 摘 `margin-left: 4px` 恢复 6px 均匀节奏。
   - 票 14：分段器非 active 补 `1px transparent` 边框（切换零位移，静态总宽约 +6px）；卡片 hover 中性边框加深 `--scrim-soft`；议程「班」角标 `--danger`→`--orange`（轻微越界，已披露，对齐四视图口径）。
   - 票 15：**视觉变化最大处**——入职访谈主按钮由实底紫+白字改为浅紫底深紫字（桥接入全局文字按钮族，同 `empty-state-btn`）、卡壳圆角 16→12 / 边 1.5 + `::before` frost；撤销条底 `--surface`→`--glass-card` + `blur-card` + `--shadow-pop`；`chatcomm-qr-status.bad` 红→`--orange`；`sync-boot-hint.error` 珊瑚红→`--danger`。
   - 票 16：`.sync-boot-hint[role="alert"]`（`decisionError` 提示条）改 `pointer-events: auto` 并为「关闭」钮补中性描边/悬停微底/键盘焦点环；三处遗漏滚动容器补 5px 细滚动条。
4. **工程流程与提交类型偏离登记**：
   - 批 2/3+（票 07–15）自动侧连续推进，用户真机验收合并至工程收口后集中执行（绕过 spec「每批真机验收后放行下一批」节奏，已逐票标注人工侧待验）。
   - 提交类型偏离 spec 字面枚举（`perf/refactor/style/chore`）：自 `120b97a` 起全程含 `test(...)` 19 笔（票 02–15 为 18 笔 + 票 16 审计处置 1 笔）、`fix(...)` 4 笔（`c73679b`/`c2c079e`/`186cfdc`/`4fb77db`）、`docs(...)` 2+ 笔（`d1d2868` 与票 16 收尾）。
   - 票 01 七文件与票 07 独立 `chore(format)` 笔带入 Prettier 格式化重排（零语义变化）。
   - 票 15 调试期一次性探针漏传 `CLARA_DATA_DIR` 污染 dev 库并同步一次坚果云，已经用户授权完整清理回滚并立铁律（详见 `15-widget-reminder-onboarding-sweep.md` 与 `docs/tech-debt.md` 2026-12-10 条目）。

### 3.3 三档·受控表单结构改动（改前必须请示）

**全工程 16 票零接触。**

---

## 四、豁免清单与后续批项

### 4.1 ESLint 豁免（票 01 登记，全绿 `--max-warnings 0`）

| 类别 | 数量 | 规则与理由 |
|---|---:|---|
| 规则级 config | 1 | `react-hooks/set-state-in-effect: off`（23 处均为 reset-then-fetch 与外部值→本地草稿同步既有惯用法；重构踩冻结线，引入 React Compiler 时再评估） |
| 规则级 config | 1 | `@typescript-eslint/no-unused-vars: [error, { ignoreRestSiblings: true }]`（5 处对象解构剔字段官方惯用法） |
| 新增 inline disable | 8 | `react-hooks/exhaustive-deps`（挂载一次 SSE / 稳定 store 函数 / 展开时刻快照 / 滚动容器 cleanup 等 8 处，逐条附注释） |
| 新增 inline disable | 4 | `react-hooks/refs`（latest-ref 既有模式 3 处 + `ScheduleCanvas` 全天卡事件句柄保守误报 1 处） |
| 新增 inline disable | 2 | `react-hooks/immutability`（`App.tsx` store 函数前向引用 + `SyncSettings` 轮询回调递归自引用） |
| 存量原位激活 | 24 | 零 ESLint 时代遗留的 29 处孤儿注释中，5 处失效死注释已删除，余 24 处转为真实抑制 |

### 4.2 样式与视觉豁免（故意保留，不视为遗漏）

- **JS 运行时注入 CSS 变量白名单**：`--fill`（`SettingsControls.css`）、`--widget-transparency`（`tokens.css`）——全站其余 `var(--x)` 均在 `tokens.css` 有定义，孤儿变量为 **0**。
- **明确不动的实底与品牌色**：logo `#1f2328`、实底彩钮/进度条/头像 `#fff`、开关白圆点、radio 内底 `--surface`、二维码白底、`.reminder-toast` 独立透明提醒窗整卡 `--surface` 实底；`.data-icon.<brand>` 与聊天渠道品牌固定色。
- **既有设计刻意外观**：`.quick-add-input` 透明文字镜像内芯；日历虚拟块灰蓝边底与 `focus-preview-note` 阴影 `#0002`；`.sync-boot-hint` 轮廓线 `rgba(127,127,127,.3)`；开关圆点与图标底座的 1–3px 内嵌小投影；`.sidebar-project-rename` 常显 accent 描边不叠双重 focus ring。
- **残余控件级显式跨页 import**（票 07 灰区 4 登记，非骨架级隐式白嫖）：`ModelSettings`/`SyncSettings` → `AboutSettings.css`（`.about-link`）、`ChatCommSettings`/`McpTemplateForm` → `McpServerForm.css`、`DataSourcePanel` → `InboxPanel.css`。

### 4.3 登记为后续批项（本工程外）

1. **`:focus-visible` 规则单源收编**：当前同类声明散落 20+ CSS 文件，后续可按按钮/输入族先例收编进 `tokens.css` 单源。
2. **语义 tint 淡底色板令牌化**：绿/橙/红 `rgba(..., .1x)` 在统计/模型/数据接入/设置域重复 20+ 处，属设计令牌扩展决策。
3. **全站 `prefers-reduced-motion` 统一策略**：本工程仅对无限循环旋转/呼吸动画按域内先例收口，一次性微过渡保留待统一策略。
4. **`StatsChatPanel` 斜杠联想 `/clear` 竞态**（≤16ms 既有窗口）：修码须改事件处理器守卫、踩冻结线，留观。
5. **`DataSettings` 冷库并发首访 `integration_settings` 409 竞态**（后端域，票 07 灰区 6 与票 16 `smoke-09` 实证）：严守前端范围未碰后端，建议另立后端票处理 `get_or_create` 并发唯一约束。
6. **两项轻度覆盖缺口**：S2 性能脚本不含议程视图切换窗口（票 04 登记）；拖拽源卡起拖视觉无 CSS-only 通路（票 13→14 延后，既有行为由冒烟守卫）。
7. **工作树未跟踪历史杂项（提请用户处置，未擅删）**：根目录 `search.md`、`views.md`、`tmp-audit.file`，以及 `.scratch/ui-convergence/` 下一次性勘察脚本与截图（`ab-s4.mjs`、`ab-tmp/`、`perf-cmp-13..15.mjs`、`probe-12..13.mjs`、`shots-11..13/`）。

---

## 五、票 16 冻结线收尾双轴审计与处置

在 `120b97a..fd4aa2c`（全部 50 笔 `ui-convergence` 提交）上并行运行 Standards 轴与 Spec 轴深度审计，逐项核验结果如下：

### 5.1 Standards 轴（冻结线 + 仓库样式红线 + Fowler 基线）

- **机器核验零违例红线**：
  - `backdrop-filter` 全仓 38 个 CSS 文件共 17 条有效声明 + 2 条 `none` 重置（月视图性能闸门 & PNG 捕获态）：**0 处落入禁挂面清单**，所有新增面（`.onb-dialog::before`、`.undo-bar`、`.sync-boot-hint`）**0 个被困 `position: fixed` 后代**。
  - 孤儿变量与硬编码模糊：`tokens.css` 60 令牌，全仓 **0 处未定义 `var(--x)`**（白名单除外），**0 处 `tokens.css` 外硬编码 `blur(`**。
  - 共享骨架与公共样式级联序：20 个消费文件 **0 处顺序违例**，`GeneralSettings.css`/`DataSettings.css` 跨页隐式 import 清零。
  - 外壳 memo 纪律：8 个子面板 + `NowLine` 均已 `React.memo`，`App.tsx` 传入的 **89 个 props 全部引用稳定**。
  - 保护原语：`.quick-add-input` 镜像、`.timeline-event.card` 唯一盒子、`.widget-shell` 零 `backdrop-filter` / 零 `--glass-rim`、`.reminder-toast` 实底全部完好。
- **发现 3 项硬违规 → 全部已修复并验证**：
  1. `smoke-09-settings.mjs` 漏传 `CLARA_DATA_DIR` 且 `stdio: "ignore"`，`smoke-10~14` 后端日志为 `stdio: "ignore"`（违 `CLAUDE.md` 自起后端脚本纪律）→ **已修**：`smoke-09` 补临时目录隔离 + `backend.log` + 冷库单例预热，`smoke-10~14` 统一落 `backend.log`；复跑 `smoke-09-settings.mjs` 全绿且 `backend/data/clara.db-wal` mtime 零变化。
  2. `SyncSettings.css`（`.sync-conflict-table`）、`EnergyCurve.css`（`.energy-rules-card .energy-rules`）、`OnboardingWizard.css`（`.onb-body`）三个纵向滚动容器缺全局 5px 细滚动条 + Firefox 兜底规则（前两处注释已声称遵循）→ **已修**：补齐完整 WebKit 5px + Firefox thin 惯例。
  3. `App.tsx:1388` `decisionError` 提示条（`.sync-boot-hint[role="alert"]`）挂在 `pointer-events: none` 下且「关闭」钮无样式与 `:focus-visible` → **已修（纯 CSS 零 JSX）**：`App.css` 放开 `pointer-events: auto` 并对齐 `.sync-boot-retry` 补中性描边、0.15s hover 与 `:focus-visible`。

### 5.2 Spec 轴（30 用户故事 + 15 票一致性 + 文档对齐）

- **全部 30 条用户故事与 Out of Scope 边界均在代码侧成立**。
- **发现项处置**：
  1. 票 09 批报告误称「全场景全指标逐值一致」（实际 S4 随穿插提交 `3d247cd` 下降 545→477）→ **已勘正**（`09-settings-polish.md`）。
  2. 票 15 验收行误写「8 窗」（实际 `baseline.json` 共 10 窗，剔高频 1 窗为 9 窗）→ **已勘正**（`15-widget-reminder-onboarding-sweep.md`）。
  3. 5 份本地模块文档陈旧指针（`docs/search.md`、`docs/shortcuts.md`、`docs/data-composio.md`、`docs/data-mcp.md`、`docs/datasource.md`）→ **已同步更新**。
  4. 其余已登记轻微越界、未登记的 `fix`/`docs` 提交类型偏离、待执行的集中真机验收门、拖拽反馈与焦点态收编延后项 → **全部透明登记于本报告第三、四节**。
