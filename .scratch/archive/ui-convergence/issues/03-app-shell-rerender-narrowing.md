# 03: 应用外壳重渲染收窄

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 任务数据单源的任何提交（乐观写、SSE 工作流刷新、双窗同步）不再让应用外壳整树陪跑重渲染：外壳 render body 内的派生数据（已排程日程、收件箱计数等过滤链）memo 化；传给子面板的 props 引用稳定化（handler 引用恒等化属灰区——按三档裁决：能绕则绕，绕不开批报告登记）。顺手收编应用外壳处残留的硬编码模糊值与未定义变量回退进设计令牌。交付前后渲染数字对比。

**Blocked by:** 01（静态门）、02（基线数字）

**Status:** done（2026-12-07）

- [x] 02 同法复测：任务提交触发的重渲染范围显著收窄（数字进批报告）
- [x] 灰区改动按三档裁决执行并登记（高危灰区改前请示）
- [x] 静态门全绿；真机主流程冒烟（任务增删改/撤销/搜索/双窗同步照旧）——自动侧：perf 四场景 + 针对性冒烟（快录建任务/搜索定位/视图切换，零页面错误零 console.error）；拖拽/撤销/双窗同步留人工真机验收（spec：人工验收归用户）
- [x] 每项一 commit（perf / refactor）

## 批报告（2026-12-07）

**交付物**：

- `src/App.tsx`：外壳 render body 派生数据 memo 化（scheduledEvents / inboxCount 过滤链、ghosts 幽灵方块、六处面板 style 对象、expandIcon JSX、REPORTS_STYLE 模块级单例）+ handler 引用恒等化（见灰区登记）
- 8 个外壳子面板 `React.memo` 包装：Sidebar / ScheduleCanvas / CopilotPanel / StatsChatPanel / ReminderToast / InboxPanel / DataSourcePanel / ReportsPanel（每文件 2-4 行，对外契约零变化；ReminderWindow 消费 ReminderToast 兼容）
- `src/App.css` + `src/components/UndoBar.css`：令牌收编（见下节，独立 style commit）

**前后数字**（同法双跑复测，`git diff baseline.md` 可溯；run 间 0% 波动）：

| S1 任务提交 | 前（批 1 基线） | 后 | Δ |
|---|---|---|---|
| 重渲染组件数(合计) | 103 | 86 | **-16.5%** |
| 单笔提交组件峰值（store 提交笔） | 59 | 42 | **-28.8%** |
| 重渲染宿主节点数 | 322 | 238 | **-26.1%** |
| Paint 次数 | 13/12 | 12 | ≈ |

- 落库笔（59→42）即本票靶心：CopilotPanel / StatsChatPanel / ReminderToast 三面板 props 全稳定，随其内部子树（Markdown、PanelRightClose、NotebookPen、MessageCircle、ArrowUp 等图标与气泡组件）整树退出——重渲染 Top 名录中 CopilotPanel 内部件全部消失
- S2 视图切换 / S3 现在 tick / S4 统计问答流三场景数字零变化（分别归票 04 / 04 / 05 域，无回归）
- 口径注记（批 1 已知偏置的重申）：QuickAdd 内部提交（输入/清空笔 ≈12 组件）在探针下仍计入外壳顶层组件名——React 的 bailout 遍历会克隆并触碰祖先链 fiber（actualStartTime 口径），其 render 函数并未运行；前后同为偏置，对比有效。真正退出渲染的面板在探针下表现为子树消失而非顶层条目消失

**灰区登记（三档裁决）**：

1. **二档·handler 引用恒等化（useCallback）**：绕不开（memo 子面板的 props 引用稳定化必然牵涉 handler），全部登记如下——写链 handler 15 个（handleVisibleRangeChange / recoverFromWriteError / refreshUndo / handleScheduleChange / handleTodoToProject / handleUpdateTask / handleDeleteTask / handleAutoSchedule / handleAddProject / handleCreateTask / handleDecide / handleSuggestDrop / handleDraftEvent / handleAppliedEvent / handleOpenSettings）+ 项目三操作（handleRenameProject / handleDeleteProject / handleToggleProjectStar / handleSelectProject）+ 内联 handler 收口 17 个（collapseRight / expandCopilot / openSearchFromSidebar / openSettingsPlain / discardDraft / ingestDone / clearProjectFilter / openDataSettings / openMemorySettings / toggleChatPanel / openDatasourceView / navigateFromSidebar / handleBulkEvent / quickAddFromInbox / closeToast / handleToastAction / retryBoot；其中 handleToastAction 含写库请求，其余为纯 setState）。**行为等价性依据**：闭包内被读的 state/ref 全量入 deps（eslint exhaustive-deps 机器强制，lint 零豁免零告警），函数体逐字未动（仅缩进随包裹变化）；`reloadTasks`/`upsertTasks` 为 store 模块函数的每渲染重绑定（引用恒定），入 deps 不产生身份抖动
2. **一档·绕开（不引灰区）**：handleUpdateSettings / handleLocateTodo / handleCreateFromSearch / handleBulkConfirm / handleUndo / startResize 六个不包——仅喂未 memo 的瞬态弹层（SettingsDialog / SearchModal / BulkScheduleModal / UndoBar）与 App 自身 JSX，恒等化无收益
3. **三档（受控表单结构）零接触**

**令牌收编（style commit）**：

- `App.css` .sync-boot-hint：①`var(--glass-card, …)` 死回退摘除（变量恒已定义，零视觉变化）；②硬编码 `blur(14px)` → `var(--glass-blur-card)`（12px+saturate(1.35)，对齐三档模糊令牌，2px 视觉微调属展示层自由面）；③未定义变量 `var(--text-dim, #9a9a9a)` → `var(--text-secondary)`（亮色 #9a9a9a→#6b7280 略深、暗色 #9ca3af≈不变）
- `UndoBar.css`（App 直渲染的全局撤销条）：未定义变量 5 处收编（--surface-2→--surface、--border-1→--grid-line、--text-2→--text-secondary、--text-3→--text-muted、--hover→--accent-softer）+ 死回退 1 处（--accent）。视觉影响集中在暗色模式：白底硬编码→主题 surface 深底（对齐「暗色无破绽」用户故事）；亮色近似不变
- **遗留登记**（超出本票「应用外壳」范围，归后续批）：EmptyState.css（4）/ OnboardingWizard.css（17）/ SettingsControls.css（4，--fill 为 JS 注入运行时变量非缺陷）/ SyncSettings.css（4）/ ScheduleCanvas.css（1）尚存未定义变量回退——分别归票 13·15·09·04 域处理；tokens.css 的 --widget-transparency 回退为文档明示的运行时注入缺省，非缺陷

**验证**：lint 全绿（--max-warnings 0）✓；tsc --noEmit ✓；perf 双跑数字如上（口径可信）✓；针对性冒烟（快录建任务徽标递增 / Ctrl+K 搜索定位切收件箱 / 视图切换存活，零页面错误零 console.error）✓；拖拽排期 / 撤销条 / 双窗同步留人工真机验收。

**施工备注**：①Edit 工具对本仓未格式化文件有整文件 prettier 副作用——Sidebar/CopilotPanel/StatsChatPanel/ReminderToast/DataSourcePanel/ReportsPanel 六文件最终以 HEAD+精确字符串替换重建，diff 收敛为每文件 4-8 行；②perf 跑测期间勿改 src/（vite HMR 会污染测量，本轮曾因重建中途缺默认导出打崩一次 run，重跑解决）。
