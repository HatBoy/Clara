# 08: 图表样式归位与聊天公共样式抽取

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 统计页里寄居在报表样式中的四个图表组件类规则归位到图表共享样式；日程助手与统计问答两聊天面板的公共样式抽出为共享单源——「同规格统一」从手工平行维护两份 CSS 变为由构造保证。类名与视觉零变化。

**Blocked by:** 07

**Status:** done（自动侧闭环 2026-12-08；**人工侧待用户真机验收后放行批 3+ 依赖页序**。批报告见下方）

- [x] 图表卡与两聊天面板真机视觉零变化——自动侧：HEAD 基线 43 断言先跑绿 → 迁移后复跑 45/45 全绿零页面错误（含 msg gap 双证两条新增），逐计算值一致；图表规则体逐字比对（hbars 50 行 / 三族 164 行仅段注释改写）；**人工侧：待用户真机验收（验收点：统计报告页四图表卡 + 图表 hover tooltip、日程助手面板、统计问答面板、暗色模式）**
- [x] 两面板公共规格由共享单源构造性保证（改一处两边同步）——styles/chat-common.css 分组选择器（.copilot-X, .stats-X）单源 + tokens.css 胶囊壳桥接双侧类名；抽查 11 对镜像相等断言
- [x] 静态门全绿；commit（refactor 一笔纯语义——格式化噪音已在工作树还原，无 chore(format) 笔）

## 批报告（2026-12-08）

### 改了什么

**两个新共享样式文件 + 两面板摘除 + 桥接补位（规则逐字迁移，类名与声明零变化）：**

| 动作   | 文件                             | 内容                                                                                                                                                                                                            |
| ------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 新建   | `src/styles/charts.css`          | 四图表组件类规则单源：.hbars 族（迁自 StatsCharts.css，**该文件删除**）+ .multi-line-* / .health-radar / .habit-heatmap-* 三族（迁自 ReportsPanel.css 尾部 192 行）                                             |
| 新建   | `src/styles/chat-common.css`     | 两聊天面板同规格公共规则：面板底 / header / title / 折叠钮 / feed+滚动条七连 / 气泡三态 / 流式光标 + @keyframes / md 族 / typing / footer / 输入内芯公共核 / 发送钮五连——全部分组选择器（.copilot-X, .stats-X） |
| 摘除   | CopilotPanel.css（823→531 行）   | 迁出公共规则；残则：.copilot-msg gap 8px（stats 无堆叠子元素）、md 差集（li.task-list-item、pre 滚动条）；独有件（hints/建议卡系/编辑区/cmd-pop）原地不动                                                       |
| 摘除   | StatsChatPanel.css（498→196 行） | 迁出公共规则；残则：面板左缝+限高、textarea 自增高内芯；独有件（复盘条/facts 确认条/cmd-pop）原地不动                                                                                                           |
| 桥接   | tokens.css 输入族胶囊壳          | 选择器组补 `.stats-chat-input`（基础+focus-within 两处）——stats 胶囊盒视觉从本地声明（逐字相同）转为家族单源                                                                                                    |
| import | 四图表 tsx + 两面板 tsx          | 显式 import 共享样式（依赖显式化——本票核心目的）；StatsCharts.tsx 改引并删旧 css                                                                                                                                |

### 级联顺序等价论证（票面硬约束）

1. **迁移选择器全局唯一**：图表四族与聊天公共族的选择器迁移后各只存在于一个文件，无同特异度竞争 → 顺序无关；static 比对 + 45 断言实证
2. **报表侧覆写全为高特异度**：`.report-duo > section:first-child .multi-line-trend`（0,3,0）恒胜 charts.css 基座（0,1,0）；`.report-capturing .report-body-inner *` backdrop:none !important 恒胜——抽查两条断言专门实证
3. **共享/残则无冲突面**：残则只留差集声明（gap/左缝/textarea 高度），与共享规则零同属性重叠；tokens 胶囊壳与面板布局残则属性正交
4. **keyframes 统一**：copilot-blink / stats-blink 行为全同（50% opacity 0），合并为 chat-blink——CSS 内部动画名非 DOM 类名，视觉零变化（引用面 grep 实证仅各自 css 两处）

### 验证结果

- **HEAD 基线先行**：脚本先在未改动 HEAD 跑绿取基线（43/43），迁移后复跑 45/45（补 msg gap 双证两条）全绿零页面错误——**同口径同值 = 前后计算样式等价的构造性证据**
- **覆盖面**：copilot 逐面 15 断言（面板底/头/流/舱/胶囊/内芯/发送钮 disabled+enabled/气泡三态/md 六要素/流式光标/消息容器 gap）；图表 8 断言（四族 + duo 覆写胜出 + tooltip frost + 捕获态覆盖 + HBars inline 色路径）；stats 播种消息（POST /api/stats/messages）live 断言 6 条；**镜像相等 11 对**（票面验收 2 的直接证据）；暗色级联 3 条
- **不可达面用 DOM 注入测真实级联**：copilot 气泡/md/流式光标（无 LLM 隔离环境消息不可达）、热力图阈值空态、HBars 裸行默认填充色
- **规则体逐字比对**：hbars 50 行全等；三族 164 行仅 3 处段注释改写（「图表容器：X」→「X（组件名）」——归位后语义勘正）
- **静态门**：tsc --noEmit 零错、eslint --max-warnings 0 全绿

### 灰区与登记

1. **「四个图表组件」口径落地**：MultiLineTrend / HealthRadar / HabitHeatmap 类规则自 ReportsPanel.css 迁出 + HBars 自 StatsCharts.css 迁入同源（旧文件删除）；WeeklyCalibration 无专属图表类（仅消费 .report-card）无物可迁；EnergyCurve 自有 EnergyCurve.css 不属「寄居」不动
2. **cmd-pop 族真差异不借机统一**：copilot 版左缩 14px / 局部 0.55 透底 / item 6px 12.5px，stats 版贴边全宽 / --glass-pop / name 13px——现状差异登记，统一与否留票 10 聊天面板美化批裁决（视觉零变化红线内不动）
3. **header-actions gap 真差异**（copilot 6px / stats 8px）同理留本地
4. **stats-md pre 无滚动条规格**为原状（copilot 差集留本地），非遗漏
5. **tech-debt 陈旧条目**：tech-debt.md 死代码清账段提及的 ReportsPanel.css 死样式 / StatsChatPanel 死动画（fadeInUp）在当前 HEAD 已不存在（早前批次已清），本批顺带核实——条目本身待 tech-debt 例行更新时勘正，不属本票动作
6. **格式化噪音处置**：auto-format 钩子对 Edit 触及文件产生的 transition 拆行（CopilotPanel ×2、ReportsPanel ×3）与 tokens.css 整文件重排已用 node 字符串替换还原为 HEAD 形态——本笔 refactor 纯语义，无 chore(format) 笔（与票 07 两笔制差异的原因：噪音未混入提交）

## 双轴审查与处置（2026-12-08，review 于 fc458cf^..626c436 两笔版）

- **Standards 轴**：无硬违规。等价性独立核验通过（规则级程序化比对：图表域 38 条规则零缺失零差异；聊天域 51 条分组规则逐段核验两前缀段旧体相同；残则与共享基座属性正交；两 tooltip 原样迁移未踩毛玻璃红线；脚本无假绿通道含负向断言）。三条判断性意见处置：① main-layout.md §9 胶囊壳分支漏补 stats-chat-input【修】；② tech-debt 无当日条目——与票 05-07 同惯例（批报告留 .scratch），不改；③ 抽查脚本 cs 帮助函数死代码【修——删除后 45/45 复跑全绿】。
- **Spec 轴**：无缺失、无 scope creep、无可疑实现（冻结线核验：6 tsx 仅 import 行；keyframes 合一属灰区「批报告显式登记」档合规；镜像规则无漏网——cmd-pop/header-actions gap 为真差异留本地与灰区一致）。一处失实自述【修】：批报告行数 CopilotPanel 824→492 / StatsChatPanel 496→159 系心算错，勘正为实测 823→531 / 498→196。
- **审查后提交**：docs(main-layout) 本地不入库；处置笔 test(ui) 收脚本死代码清理与票据勘正。
