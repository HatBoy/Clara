# 04: 日历画布 memo 化与「现在」红线解耦

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 日历画布 render body 内六组派生数据（日/周视图事件分组与泳道、月视图 42 格派生、跨天/全天条、虚拟缓冲块）memo 化；60 秒「现在」红线的时钟 tick 影响面收窄到红线自身，不再让整个画布重渲染。交付前后数字对比。

**Blocked by:** 03（测量归因一次一变量 + props 稳定化先行）

**Status:** done（2026-12-07）

- [x] 02 同法复测：时钟 tick 时的重渲染范围收窄到红线区域（数字进批报告）
- [x] 日/周/月/议程四视图切换手感不劣化，渲染数字对比入报告（周/月/日三视图有 harness 数字；**议程无 S2 测量窗口**——harness 既有场景不含议程切换，代码路径等价保证见批报告「议程覆盖注记」，手感归人工真机验收）
- [x] 冻结面零接触：排期、拖拽、冲突预览、重复展开行为照旧（自动侧：静态门 + perf 四场景跑通零页面错误；拖拽/冲突预览/重复三问等手工清单日历条目留人工真机验收——spec：人工验收归用户）
- [x] 静态门全绿；commit（perf）

## 批报告（2026-12-07）

**交付物**（单 commit `8d25044`，`src/components/ScheduleCanvas.tsx`）：

- **红线解耦**：新增模块级 `NowLine` 组件（memo 包装，自持 `now` state + 60s interval，渲染 label/线/圆点三节点）——日/周视图两调用点由 `renderNowLine()` 渲染函数换成 `<NowLine startHour={START}/>`，显隐仍由父级日精度判定（`isToday` / `weekContainsToday`）；画布原 `now` state 改为 `todayAnchor` 日界锚点——同日 tick 返回原引用走 React eager bailout（零渲染零提交的「渲染周期」除外，见 S3 口径注记），跨午夜换新引用触发一次重渲染（今天高亮/红线显隐/降淡基准随日界更新，保住既有跨午夜行为）；已过降淡（`isPastEvent`/`isPastOnDay`）改读渲染时刻钟 `nowMs`；挂载滚动 effect 自算红线坐标（不再依赖渲染期派生）
- **派生 memo 化**：`collectOn`/`collectAllDayOn` 纯函数体上提模块级（消除 exhaustive-deps 身份抖动），取数回调 `allOccurrencesOn`/`occurrencesOn`/`allDayOn`/`computeVirtualBlocks` useCallback 恒等化（`bufferHidden` 内联为 `hiddenBufferKeys.has`）；六组派生 useMemo：日视图（dayEvents/dayTimeline/dayGhosts/lanes）、全天条（dayBars/weekDayBars）、周视图（weekStart/weekOffsets/weekDayEvents/weekLanes）、月视图（monthFirst/monthGridStart/monthCells 42 格）、虚拟块（dayVirtualBlocks/weekVirtualBlocks）、负载统计（loadDayEvents/loadTimeline/loadStats）；附带 `viewEvents`/`lunch`/`hours`/`hourMarks`（刻度 JSX 元素引用恒定，React 跳过子树 diff）与周头/月格/议程日卡的农历+负载灯（`weekHeads`/`monthCells.loadTone`/`agendaDays{label,mark,rows,loadTone}`——原渲染体逐帧 ×7/×42/×14 次农历换算与全量收集入缓存）；议程条目行（bars+timeline 排序）折入 agendaDays

**前后数字**（基线 = 入库 HEAD 的 baseline.md；复跑 2026-12-07 23:14 双跑，计数类双跑零波动）：

| S3 现在 tick | 前（基线） | 后 | Δ |
|---|---|---|---|
| 重渲染组件数 | 76 | 15 | **-80%** |
| 单笔提交组件峰值 | 76 | 8 | **-89%** |
| 重渲染宿主节点数 | 400 | 15 | **-96%** |
| 重渲染组件 Top | Anonymous×34、Clock×30、QuickAdd… | **NowLine×1**（唯一真渲染）+ 偏置祖先链 | 靶心命中 |

- 提交数 1→2：一笔是 NowLine tick（真渲染），另一笔是 `todayAnchor` 同日 bailout 的渲染周期（组件函数未运行——QuickAdd/Clock/Anonymous 全部从名录消失，仅剩票 03 登记的探针偏置祖先链 App/Sidebar/…）；Paint 4→35（headless 光栅口径，两笔小提交共 3 个 DOM 变更，无 Layout 无长任务，26s 窗口 layerize/tasks/taskTotal 与旧基线同噪声底）——如实登记不粉饰
- S1 任务提交：组件 86→87（+NowLine 1 个，日视图红线常驻）；**宿主 238→205（-14%）**——hourMarks 缓存让每笔渲染少触碰 ~30 个刻度宿主（memo 化附带收益）
- S2 视图切换：React 计数全部不变（周 86/444、月 16/1070、日 28/132，Paint 77/354/39 持平）——视图切换本就渲染整视图分支（卡片为渲染函数非组件，票面「手感不劣化」达标）；耗时类：首测一轮月长任务 98-110ms 疑似回归，专项排查（无探针 CPU profile 实测新代码 active 35ms ≤ 旧 40ms；单步/序列/S1 前奏三种诊断脚本复刻均 68-77ms 不复现）后**完整 harness 复跑不重现**（月长任务峰值 71.8/67.7ms，与基线 67-75ms 同带）——判定为票 02 已登记的「月视图绝对耗时受机器负载摆动（65-111ms）」Session 级漂移，非代码回归
- S4 统计问答流：545/1842/100 零变化（归票 05 域，无回归）

**灰区登记（三档裁决）**：

1. **二档·hooks 增删（useMemo×26 / useCallback×4 / NowLine 自持 useState+useEffect）**：spec 性能批清单明列项（「全部在冻结线内」），一并登记——全部无条件顺序调用，React Compiler lint 规则（preserve-manual-memoization）验证全过；`monthFirst` 链式 memo 是该规则的硬要求（组件内外同表达式 `new Date(y,m,1)` 编译器无法保留手工 memo，改为 monthFirst→monthGridStart 两级链）
2. **二档·state 形状（`now` → `todayAnchor`）与分钟级降淡取舍**：红线解耦必然产物。取舍——已过降淡不再每分钟自动刷新，只在自然重渲染（交互/数据提交/跨午夜）时新鲜（渲染时刻钟 `nowMs`）；用户故事 10 拍板「常驻不发热不耗电」优先。降淡滞后窗口 = 上次渲染到下次自然渲染，任何指针/键盘交互即刷新
3. **三档（受控表单结构）零接触**

**冻结面核查**：排期/拖拽/冲突预览/重复展开的数据链零改动（`onScheduleChange`/`renderEventCard`/dragConflicts/occursOn 展开全原样）；assignLanes 按对象引用 key 的红线（calendar-views.md）反而更稳——memo 保证派生与渲染必然同一实例；WidgetWindow 不渲染 ScheduleCanvas（仅 import 常量）无影响；手工清单日历条目（拖拽/三问/冲突预览）留人工真机验收（spec：人工验收归用户）。

**验证**：lint 全绿（--max-warnings 0）✓；tsc --noEmit ✓；perf 双跑数字如上（S3 计数 -80%/-96%、S2 不劣化、S1 附带改善）✓；耗时类疑点专项排查闭环（profile + 三种诊断复刻 + 复跑证伪）。

**议程覆盖注记**（双轴审查发现补登记）：harness S2 场景自批 1 起只含周/月/日交替切换，无议程窗口——本票对议程视图的保证走代码路径等价：agendaDays（含 rows 排序/农历/负载灯）memo 化与其它三视图同链同 deps（viewedDate/todayStart/取数回调），渲染体零派生残留；切换行为=渲染函数换分支（与其余视图同构）。议程切换数字若需入册，须先扩 S2 场景（改动测量基建属票 02 域资产，不在本票顺手扩）——登记为已知覆盖缺口，手感归人工验收。

**双轴代码审查（收尾审计）**：Standards 轴无硬违规（三条冻结面触碰均已二档登记；memo deps 链核查无打穿；两条轻度气味「lunarDayMeta+dayLoadTone 三处组合重复」「三套日元数据形状」按仓库极简优先标准压制不改）；Spec 轴两发现（议程测量缺口、勾选时机）已按上述修复，疑点核查（跨午夜等价/降淡披露/assignLanes 实例同一性/虚拟块隐藏键）全过。
