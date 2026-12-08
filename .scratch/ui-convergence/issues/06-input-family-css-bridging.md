# 06: 输入控件族 CSS 桥接

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 六套输入控件（设置域、日程助手、模型接入、MCP、数据接入、快捷录入）桥接到同一套统一视觉：照按钮族先例在全局样式单源处定义输入族规则，六套既有类名全部桥接，**JSX 零改**。全站任何文本输入同高度、同边框、同圆角、同焦点态，亮暗双态同步。

**Blocked by:** 03, 04, 05（批 1 验收关：性能批完成并经用户验收）

**Status:** done（2026-12-08）

- [x] 六族输入真机视觉统一（含焦点态、暗色模式抽查）——自动侧 42 项计算样式抽查全过（六族规格逐类断言 + 暗色级联四项 + 焦点态两项）；**真机观感归人工验收**（spec：视觉正确性唯一判据是人工，批 2 验收范围 = 手工清单对应条目 + 设置中心/日程助手/快捷录入页）
- [x] JSX 零改动（纯 CSS 收编）——git diff 证实 9 文件全 .css 零 .tsx；快捷录入的透明文字镜像技巧零破坏（既有红线）——QuickAdd.css 零触碰，抽查实证 `.quick-add-input` color 透明 + caret 可见
- [x] 02 同法复测渲染计数无劣化——React 计数类与票 05 D 轮入库基线逐项一致（S1 5/87/205、S2 周 2/93/447·月 2/23/1053·日 2/35/135、S3 1/8/12、S4 低频 34/545/1842/100/34 全零变化；S4 高频 60/62 带内相位抖动）；CDP 侧在票 02/05 已登记噪声带内（S3 Paint 1→4/4 双跑内一致、S1 Layout run2 +1，判定栏全 ✓，稳定性判定「计数类双跑完全一致——口径可信」）
- [x] 静态门全绿；commit（style）

## 批报告（2026-12-08）

**交付物**（双 commit：`style` 本体 + `test(perf)` 复跑证据，照票 04 先例）：

- **输入族单源**（`src/styles/tokens.css` 按钮族之后追加 107 行）：三分支——
  1. **表单分支**（9 类名）：高 28px / padding 0 10px / 边框 1px `--border` / 圆角 8px / 底 `--glass-input` / 字 12.5px / `--text-primary` / 聚焦只换描边 `--accent-border` / placeholder `--text-muted`——`.set-input`、`.set-port-input`、`.mem-input`、`.model-input`、`.mcp-input`、`.data-key-input`、`.data-search`（筛选小舱壳）、`.copilot-reject-input`、`.copilot-edit-title`
  2. **多行分支**（4 类名）：同盒视觉 + `resize: vertical`，高度各自 min-height——`.set-textarea`、`.copilot-invite-input`、`.mcp-args-textarea`、`.mcp-json-textarea`
  3. **胶囊壳分支**（2 类名）：边框/圆角 12/玻璃底/焦点同源，高度随内嵌组合件——`.copilot-input`（44px 含发送钮）、`.schedule-quick-add`（42px，快捷录入壳）
- **六族组件侧收编**（8 文件删基础声明留上下文覆盖，QuickAdd.css 零触碰）：SettingsControls / GeneralSettings / MemorySettings / ModelSettings / McpServerForm / DataSettings / CopilotPanel / ScheduleCanvas——保留项全为布局占位（flex/定宽/计数让位 padding/眼睛钮让位 padding）与状态特例（port hover/disabled、quick-add invalid 红边、mono 等宽变体）

**统一规格前后对照**（六族此前高 26/28/30/32、字 12/12.5/13、圆角 7/8/10 各写各的）：

| 成员 | 前→后 高 | 前→后 字号 | 前→后 圆角 |
|---|---|---|---|
| set-input / set-port-input（基准，零改） | 28 | 12.5 | 8（port padding 0 11→基座 10） |
| model-input / mcp-input / data-key-input / copilot-reject-input | 30→28 | 13→12.5 | 8 |
| mem-input | 32→28 | 12.5 | 8 |
| copilot-edit-title | 28 | 12→12.5 | 7→8（padding 0 8→基座 10） |
| data-search 壳（内芯 data-search-input） | 26→28 | 12→12.5 | 8 |
| set-textarea / copilot-invite / mcp-args / mcp-json（多行） | 各自 min-height | 12.5 | 8 |
| copilot-input / schedule-quick-add 壳（胶囊） | 44 / 42（组合件自定） | — | 12 / **10→12** |

高度取 28 的裁决依据：设置域生态同标尺（`.set-select-trigger`/开关/分段全 28 高 12.5px，票面六族中设置域是与「非输入姊妹件」混排最密的面，选 30 会造成同行混高）；28/12.5 亦即 `set-input` 原规格，紧凑工具密度基调下基准成员零改、漂移成员向其收敛。

**灰区登记（三档裁决）**：

1. **二档·视觉尺寸收敛**：上表逐项前后值——全部落在展示层自由面（className 与样式），且正是票面要求的统一本体；非悄悄改，前后值全列。
2. **二档·`.copilot-invite-input` 文字色 `--text-body`→`--text-primary`**：多行输入并入族 base 后用户输入文字从正文灰提升为输入全强度（与其余全部输入一致）；登记前后值。
3. **二档·`.custom-cli-argv` 选择器升特异度**（→ `textarea.custom-cli-argv`）：`.mcp-input` 唯一 textarea 落点（DataSettings 自定义只读命令参数框），族基座高 28 落在 textarea 上须调用侧覆盖恒胜——升特异度摆脱对「tokens 先于组件 css」级联顺序的依赖（该约定本就不可破，双保险登记）。
4. **二档·眼睛钮 `top: 4px→3px`**（`.mcp-key-eye` / `.data-key-eye`）：30→28 高度收敛后 22px 眼睛钮垂直居中的伴生重校（4+22=26 距底 2px → 3px 两边对称）。
5. **三档（受控表单结构）零接触**。

**冻结面核查**：JSX 零改（9 文件全 .css，零 .tsx / 零 hooks / 零 state / 零事件语义）；`.quick-add-input` 与 QuickAdd.css 零触碰（透明文字镜像红线——视觉全部由壳承担，`.schedule-quick-add` 入胶囊分支）；`.schedule-quick-add.invalid` 红边保留（同特异度 (0,2,0) 后源恒胜 tokens 焦点描边，行为不变）；上下文覆盖特异度恒胜族基座（`.mcp-key-wrap .mcp-input`、`.chatcomm-form .mcp-input` 等全 (0,2,0)>(0,1,0)，零级联顺序依赖）；`box-sizing: border-box` 冗余声明随块收敛移除（全局 `*` 规则兜底，行为零变化）；月视图性能闸门、backdrop-filter 红线面零接触（本票输入件全为无 blur 半透明 tint 面）。

**验证**：静态门 lint --max-warnings 0 + tsc --noEmit 全绿 ✓；perf 复跑数字见勾选第 3 条 ✓；**42/42 计算样式抽查**（`input-family-csscheck.mjs`，与票文件同 commit 入库：六族成员高/圆角/字号/边框/placeholder 逐类 + 焦点描边两项 + 胶囊壳 r12 + 镜像红线两项 + 暗色套级联四项[焦点描边/静息边框/底色/placeholder 全翻暗值]）零页面错误 ✓。

**观察登记（非本票缺陷，留后续票据裁决）**：抽查脚本导航序列「模型接入→数据接入→记忆画像→模型接入」时**第二访模型接入页空白**（`.model-input` 不在 DOM，`models === null` 取数挂起 5s+）；**HEAD 对照实验**（stash 本票 CSS 改动复跑同序列）复现同形态 = 既有怪癖与本票无关（纯 CSS 逻辑上不可能移除 DOM 节点）；涉 ModelSettings 取数链 = 冻结面，本票不追查，登记给后续票据（若复现另立观察票）。

**TDD 不适用注记**：同票 05——spec 测试决策唯一动态接缝 = 运行中的应用，不新建组件测试基建；本票验收证据 = harness 复跑数字 + 计算样式抽查断言，未走 tdd skill。
