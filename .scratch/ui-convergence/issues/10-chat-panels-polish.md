# 10: 聊天双面板美化

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 日程助手与统计问答两个聊天面板的质感统一打磨（公共规格已由 08 单源化，本票做面板各自的细节：消息气泡层级、输入区、工具条、流式光标等）。紧凑密度基调，不改交互结构与 SSE 消费逻辑。

**Blocked by:** 06, 07, 08（批 2 验收关）

**Status:** done（自动侧闭环 2026-12-08，style 一笔 7462f31；**人工侧待用户真机验收**。批报告见下方）

- [ ] 用户真机验收通过（视觉与手感，含流式输出中的观感）——**待用户**（验收点：两面板 / 指令联想弹层输入 / 触发对比、问号语句弹层、键盘 Tab 焦点描边、建议卡头元信息小字、stats 复盘条/确认条按钮、暗色模式整体）
- [x] 手工测试清单中聊天域对应条目通过（行为零回归）——自动侧：纯 CSS 零 JSX 零 SSE 接触（git diff 证实 3 文件全 .css），S-1/S-6（打字机/md 切换/指令系统）、S-4（切页不断流）等条目无波及面，真机按需抽查
- [x] 02 同法复测渲染计数无劣化（含流式场景）——React 计数类 80 项（含 S4 流式双口径 34/477/1536 + 60/841/2706）与批前基线**逐值零差**；CDP 侧 Paint/Layout ±1 与 GC 波动均在 pre-10 自身 run1/run2 内方差同形态（已登记噪声带）；对照件 baseline.pre-10.{md,json} 留档
- [x] 静态门全绿；灰区登记；commit（style）——lint（--max-warnings 0）+ tsc --noEmit 过闸；一笔 style 提交（7462f31）

## 批报告（2026-12-08）

### 改了什么（一笔 style，三个 CSS 文件）

| 主题 | 内容 |
| --- | --- |
| cmd-pop 族收编单源（票 08 灰区 2 裁决） | 两份平行 CSS 合入 chat-common.css 分组选择器；**宽度裁决**：左右 18px 精确对齐胶囊壳外缘（= footer 侧向内距；旧 copilot 左缩 14 / stats 贴边 0 各自漂移）；**底色裁决**：0.55 局部透 + blur-pop（同 copilot 问号弹层用户定稿语言；stats 旧 --glass-pop 0.78 观感近实色弃用）；item 统一 6px 10px / 圆角 8 / 12.5px baseline；name 13px·600 accent-deep；desc 12px 灰；`.active`（copilot ↑↓ 键盘高亮）与 `:hover` 对称双面板生效（stats 无键盘导航，`.active` 规则无害预置） |
| md 差集升公共（票 08 残则清理） | GFM 任务列表去符号 + pre 代码块 5px 细滚动条惯例入 chat-common.css——stats 侧此前缺规格：任务列表出双重符号、代码块走浏览器默认粗条（违反滚动条全局约定红线） |
| header-actions gap 统一（票 08 灰区 3 裁决） | copilot 6 / stats 8 → 统一 6 入公共文件 |
| 焦点态补齐（票 09 规格单源） | `outline: 2px solid var(--accent-border)`；弹层选项与小钮内缩 -2px 防裁剪（同 set-select-option 先例）。新增 11 类：发送钮（两面板）/折叠钮（两面板）/指令项（两面板）/语句项/编辑区删除钮/溯源展开钮/复盘退出链/facts 双钮 |
| 悬停微过渡 | 折叠钮/发送钮/语句项/复盘退出链/facts 双钮补 0.15s（背景/字色/边色），对齐应用微反馈惯例 |
| 建议卡头元信息 | `.copilot-proposal-head` 补 gap 8 防挤压；`<small>`（workflow_label / 待处理计数）此前**无任何样式**（字号色值随浏览器默认）→ 11px·400 灰，层级让位 kind 徽标 |

### 验证结果

- **冒烟**（.scratch/ui-convergence/smoke-10-chat.mjs，可复跑）：隔离环境 → 25/25 全绿零页面错误——cmd-pop 两面板逐面断言（对齐 Δ=0 / 18px / 0.55+frost / 圆角边框 / item 规格四件套 / active 底色探针对照）+ 镜像相等 5 对 + md 差集 stats live（播种 GFM 任务列表与代码块）+ 发送钮 Tab 焦点描边 computed 实证（两面板）+ 焦点态规则 9 类样式表扫描 + header-actions gap 双面板 6px + `<small>` 注入断言 + 问号弹层 frost 回归守卫 + 暗色 cmd-pop 底色级联
- **静态门**：npm run lint（--max-warnings 0）+ npx tsc --noEmit 全绿
- **性能复测**：npm run perf:baseline 复跑，React 计数类（提交数/组件数/峰值/宿主节点）**80 项逐值零差**，S4 流式双口径含内；CDP 侧 S1 Paint 12→13 / Layout 4→5 与 pre-10 自身 run1↔run2 内方差完全同形态（该文件 S1 行 run1/run2 本就是 12/13、4/5）——噪声带内判定无劣化

### 灰区登记

1. **cmd-pop 视觉裁决三处**（宽度 14/0→18 对齐、stats 底色 --glass-pop→0.55 局部透、item 7px→6px）：全部落在展示层自由面且正是票面「工具条/输入区质感统一」本体；08 灰区 2「统一与否留票 10 裁决」的落地裁决，前后值全列
2. **stats cmd-pop 增益**：`.active` 规则预置（stats TSX 无键盘导航，规则暂无命中面——分组选择器对称写法是共享文件既有惯例，非死代码搬运）
3. **格式化钩子噪音**：CopilotPanel.css 两处既有 transition 单行被 prettier 拆多行（trace-toggle / edit-del——均在同批追加焦点态的规则块内，随笔入册）
4. **JSX 零触碰**：与票 06/07 不同，本批零 .tsx 改动（08 灰区 5 的 ChatCommSettings aria-label 类改动不涉及）
5. **不动项**：气泡三态/流式光标/胶囊壳/发送钮尺寸（08 已定稿规格零动）、stats 空流式气泡+「思考中…」并存形态（现状即打字等待反馈，非缺陷）、facts 双钮 26px 高与实底 accent 主钮（在 accent-softer 确认条上家族 primary 会失去对比度，保留本地规格只补焦点态）、`prefers-reduced-motion`（同票 09 裁决——全站统一策略另立决定）
