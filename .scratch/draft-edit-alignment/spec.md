Status: ready-for-agent

# 日程助手草案与全站日程参数编辑区布局统一

## Problem Statement

在日程助手对话框中点击「编辑」修改待确认草案时，参数编辑区的视觉与交互存在多处割裂与不一致，远不如收件箱/数据源页待办展开态的 2×2 等宽网格整齐直观：

1. **控件顺序倒置且未对齐**：草案编辑区把时间选择器放在第一行，把耗时与优先级放在第二行并使用自由流式布局（随内容宽度伸缩），导致同一卡片内上下行、多条目之间列边界全部错位。
2. **「入收件箱」按钮时有时无且与心智冲突**：任务拆解（`split`）草案在时间选择器旁多出一颗外露的「入收件箱」按钮，而排期草案（`schedule`）没有该按钮，导致同处对话流中的草案外观割裂；用户预期对不需要排期的条目直接删除即可，无需在编辑行内再额外悬挂一颗独立按钮。
3. **缺少重复规则与存在静默回退坑**：排期草案（`schedule`）编辑态缺少重复规则控件（尽管数据源页与后端结算接口均已支持），同时其时间选择器面板内保留了「清除」按钮——用户点「清除」后界面显示为未选时间，但确认采纳时却静默回退到原时间，造成误导。
4. **全站日程编辑入口存在残留视觉差异**：日历视图的日程详情浮层虽采用 2×2 网格，但左下「重复」按钮采用独立透明描边样式且高度偏矮，与同行时间药丸不齐平；此外，日历与桌面小部件中的全天日程在隐藏耗时与时间后，剩余的「优先级」与「重复」各占半栏、右半栏悬空。

## Solution

以收件箱与数据源页待办展开态的 2×2 等宽网格参数区为全站唯一视觉标准，统一日程助手对话框草案编辑区及全站日程详情编辑区的控件复用、对齐规范与交互语义：

- **移除外露「入收件箱」按钮**：所有草案编辑行不再渲染外露「入收件箱」按钮。任务拆解（`split`）的「保留该拆解任务块但暂不排期、落入收件箱」能力收口至时间选择器面板内的「清除」按钮，并在时间留空时通过占位文案明确提示去向。
- **统一等宽网格与控件顺序**：
  - 所有含属性编辑的草案统一将 `耗时 | 优先级` 置于首行等宽两列；
  - 排期草案（`schedule`）次行采用等宽两列 `重复 | 时间`，与收件箱/数据源页形成完全一致的 2×2 网格，且隐藏时间面板内无意义的「清除」按钮；
  - 任务拆解（`split`）草案次行仅放时间选择器并通栏占满整行，与首行左右外边缘严格齐平，留空时展示「暂入收件箱 · 选择时间」；
  - 收件箱清单（`inbox`）与会后纪要（`minutes`）草案保持单行等宽两列 `耗时 | 优先级`；高难任务（`hardtask`）保持纯标题行。
- **全站日程详情编辑区收口一致**：日历详情浮层左下「重复」按钮改为复用共享重复触发药丸，消除高度与边框差异；日历详情浮层与桌面小部件详情弹层中的全天日程自动切换为单列铺满，消除半栏悬空。

## User Stories

1. As a user reviewing a schedule draft in the AI assistant chat, I want the duration, priority, recurrence, and time controls arranged in the same aligned 2×2 grid as the inbox task editor, so that editing feels consistent and visually clean across the app.
2. As a user editing a schedule draft with multiple items, I want every item's duration, priority, recurrence, and time pills to share identical column boundaries, so that I can scan and compare items effortlessly.
3. As a user editing a schedule draft in the AI assistant chat, I want to set or change a recurrence rule directly inside the draft editor, so that I do not have to accept the schedule first and re-edit it on the calendar.
4. As a user editing a schedule draft that references an existing inbox task, I want leaving its recurrence untouched to preserve the original task's recurrence field, so that editing other attributes never accidentally wipes existing recurrence metadata.
5. As a user editing a schedule draft, I want the time picker panel to hide the "clear" button, so that I am never misled into thinking I cleared a required schedule time only to have it silently revert on confirmation.
6. As a user editing a task split draft in the AI assistant chat, I want the extra inline "move to inbox" button next to the time picker to be removed, so that split drafts look clean and visually consistent with schedule drafts.
7. As a user editing a task split draft, I want the time picker to span the full width below the duration and priority row, so that there is no awkward half-row gap when recurrence is not applicable to one-off split tasks.
8. As a user editing a task split draft, I want to still be able to clear a split task's scheduled time from inside the time picker panel, so that I can keep the split task and send it to the inbox unscheduled when no suitable slot exists.
9. As a user viewing an unscheduled split task inside the split draft editor, I want the empty time picker pill to display "暂入收件箱 · 选择时间", so that the consequence of leaving the time empty is self-explanatory without needing an extra button.
10. As a user editing a task split draft, I want clicking the trash icon on a split task row to mark that split task for removal (with undo/restore before confirmation), so that discarding an unwanted split block remains distinct from sending a kept block to the inbox.
11. As a user editing an inbox list draft or meeting minutes draft in the AI assistant chat, I want the duration and priority controls to render in the same equal-width two-column row, so that all editable proposal cards share one visual grammar.
12. As a user editing an inbox list draft or meeting minutes draft, I want the editor to stay compact with only duration and priority controls (no forced time or recurrence row), so that unscheduled todo proposals remain lightweight.
13. As a user editing a legacy hardtask steps draft, I want it to remain a simple title-only list with per-row delete/restore, so that simple step checklists are not cluttered with irrelevant fields.
14. As a user interacting with multiple items in a draft editor, I want opening one item's recurrence panel or time picker to automatically close any other open recurrence panel or time picker, so that inline panels never stack or collide.
15. As a user navigating a draft editor by keyboard, I want pressing Escape while a recurrence or time panel is open to close only that panel first, and pressing Escape again to exit edit mode (guarded against IME composition), so that keyboard editing never discards my edits unexpectedly.
16. As a user clicking Cancel in a draft editor, I want both the edit mode and any open recurrence or time panels to reset cleanly, so that reopening edit mode starts from a clean state.
17. As a user editing a draft in the AI assistant chat, I want the editor to remain lightweight without adding note textareas or subtask lists, so that the chat card stays scannable within the narrow assistant pane.
18. As a user inspecting a scheduled event in the calendar detail popover, I want the recurrence pill to match the exact height, background fill, and borderless pill style of the adjacent time picker and inbox controls, so that the 2×2 parameter grid looks seamless.
19. As a user inspecting an all-day event in either the calendar detail popover or the desktop widget detail view, I want the remaining priority and recurrence pills to span the full width of the parameter area, so that hiding duration and time does not leave an empty right column.

## Implementation Decisions

- **共享编辑控件单源复用**：日程助手草案编辑区与日历详情浮层统一复用共享任务编辑控件模块中的属性行（耗时 4 档 + 优先级三圆点）、重复触发药丸与重复展开面板，以及共享时间选择器与单源等宽双列网格样式族，不再各自维护手写药丸或流式布局副本。
- **时间选择器扩展接口**：为共享时间选择器增加两个向后兼容的可选属性：
  - `allowClear`（布尔，默认开启）：控制面板内「清除」按钮是否渲染。排期草案（`schedule`）显式关闭以杜绝清除后静默回退原时间的误导；任务拆解（`split`）及收件箱、数据源、日历详情等其他消费方维持默认开启。
  - `placeholder`（字符串，默认「选择时间」）：允许任务拆解草案在时间为空时显示「暂入收件箱 · 选择时间」，清晰传达留空即落收件箱的语义。
- **草案类型到参数行的确定性映射**：
  - `schedule`（排期草案）：上行等宽两列 `耗时 | 优先级`，下行等宽两列 `重复 | 时间`；仅当用户在编辑态实际修改了重复规则（相对条目原始值发生变化）时，才在结算载荷中透传序列化后的 `recurrence_rule`，避免覆盖已有收件箱任务的原始字段。
  - `split`（任务拆解，遵循既有替换式任务拆解模型 ADR）：移除外露「入收件箱」按钮；上行等宽两列 `耗时 | 优先级`，下行时间选择器通过跨两列轨道规则通栏占满整行；允许清空时间并在提交时传空 `start` 以落入收件箱。
  - `inbox` / `minutes`：仅渲染上行等宽两列 `耗时 | 优先级`。
  - `hardtask`：仅渲染标题与逐条删除/恢复行。
- **单开互斥与键盘交互守卫**：同一草案编辑区内，时间面板下标与重复面板下标全局互斥（打开任一面板自动关闭另一面板及同卡其他行面板）；编辑区 `Escape` 退出监听必须同时满足非输入法合成态（`!isComposing`）且时间面板与重复面板均处于关闭态。
- **全站日程详情对齐收口**：
  - 日历详情浮层用共享重复触发药丸替换历史遗留的独立描边重复条，移除其私有高度与样式定义，保留重复例外行（单次例外）只读禁用态与提示文案。
  - 日历详情浮层与桌面小部件详情弹层的属性容器在全天日程态挂载全天修饰类，将属性行与时间行网格切换为单列铺满，消除隐藏耗时与时间后的半栏悬空。
- **无后端与协议破坏性改动**：后端建议结算服务与前端草案存储已原生支持 `recurrence_rule` 写入与 `split` 空开始时间落收件箱，本次不修改数据库结构、HTTP 路由或 SSE 帧契约。

## Testing Decisions

- **好测试的标准**：只验证外部可观察的渲染布局、用户交互行为与持久化结果（视觉对齐、按钮可见性、占位文案、面板互斥、键盘快捷键、确认后后端任务字段），不断言内部 React 状态名、钩子顺序或私有 CSS 类实现细节。
- **单一高层主测试 Seam**：复用本仓库现有的隔离库 Playwright 端到端冒烟测试机制（独立临时数据目录 `CLARA_DATA_DIR` 启动后端 + 前端开发服务 + 真实浏览器驱动，遵循既有长任务拆解与统计模块冒烟脚本的先例）：
  - 覆盖 `schedule` 草案编辑态：验证 2×2 等宽网格列对齐、无「入收件箱」按钮、时间面板无「清除」按钮、修改重复规则并确认后写入任务；
  - 覆盖 `split` 草案编辑态：验证无外露「入收件箱」按钮、时间药丸通栏与上行左右齐平、点面板内「清除」后呈现「暂入收件箱 · 选择时间」且确认后该拆解任务块落入收件箱；
  - 覆盖 `inbox` / `minutes` 草案编辑态：验证单行等宽两列 `耗时 | 优先级`；
  - 覆盖日历详情浮层（常规日程与全天日程）：验证重复药丸与时间药丸等高同风格对齐、全天日程单列铺满；
  - 覆盖互斥面板与 `Escape` 键盘交互。
- **既有静态与数据层基线**：继续沿用前端 Lint（零警告门禁）、TypeScript 静态类型检查与 Vitest 既有单测套件（覆盖草案与幽灵块存储、重复规则序列化等纯逻辑），不额外引入 React DOM 单元测试框架。

## Out of Scope

- 不在日程助手草案编辑区新增备注输入框、清单子项列表或底部多图标工具栏。
- 不改动非编辑态 `schedule` 草案卡片底栏的整卡级「转收件箱」操作按钮（属于整卡采纳去向，非编辑态参数区）。
- 不改动批量排期确认弹窗的勾选清单形态（该弹窗不承载单条参数编辑）。
- 不调整任务拆解替换式模型（原任务退场、原子撤销、统计免惩罚）与收件箱/数据源页既有交互行为。
- 不修改后端数据库 Schema、API 路由或同步域行编解码契约。

## Further Notes

- 符合既有**展示层冻结线**原则：保持对外 props 契约、SSE 消费逻辑与后端结算协议兼容，仅收口展示层网格复用与交互边界（时间选择器 `allowClear` / `placeholder` 为纯增量可选属性）。
- 遵循既有任务拆解 ADR 与领域词汇表（**任务拆解**、**拆解任务块**、**清单子项**、**草案与幽灵块 store**），未引入新领域术语，无需新增 ADR 或修改 `GLOSSARY.md`。
