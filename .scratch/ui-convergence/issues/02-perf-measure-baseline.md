# 02: 性能测量基建与基线

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 交付可复测的性能测量基建：自动拉起无 reload 后端实例与前端 dev server，Playwright 驱动典型交互，Chrome tracing 采集渲染次数与长任务毫秒，产出**基线报告**。这是后续所有性能票「前后数字」的「前」，也是每个后续批次的渲染计数护栏。

**Blocked by:** None（可立即开工，与 01 并行）

**Status:** done（2026-12-07）

- [x] 一条命令完成：起环境 → 跑交互 → 出数字 → 关环境
- [x] 基线报告至少覆盖四类场景：任务数据提交后的重渲染范围、日历视图切换、「现在」红线 60s tick、统计问答流式输出
- [x] 同一代码重复运行两次数字稳定（口径可信，波动可接受需注明）
- [x] 测量脚本入库可复用
- [x] commit（test）

## 批报告（2026-12-07）

**交付物**：

- `npm run perf:baseline`（`scripts/perf-baseline.mjs` + `scripts/perf/{react-probe.js,scenarios.mjs,seed.mjs,trace.mjs}`，playwright 1.65 devDep，浏览器用本机 chromium-1255 缓存零下载）
- 基线报告：`.scratch/ui-convergence/perf/baseline.md`（覆盖式，git diff 即前后对比）+ `baseline.json`（全量数据 + 组件名直方图）

**口径核心**（报告「口径」节有完整版）：

- 环境：无 reload uvicorn @8000（`CLARA_DATA_DIR` 隔离临时库——QA 套件既有机制，**零后端改动**）+ vite dev @1420（CORS 红线锁定）+ Chromium headless 1600×900 无节流；每跑全新库+全新浏览器，确定性种子 255 已排期/15 待办/2 项目（**今天恒空**杜绝测量中提醒触发；日/周/月落窗日期与星期几无关）
- React 侧探针：注入 `__REACT_DEVTOOLS_GLOBAL_HOOK__` 替身（renderers 必须 Map——@vitejs/plugin-react 要读 forEach），按「actualStartTime > 上笔 commit」计每笔提交的重渲染组件数/宿主节点数（React 19 DEV 整树 ProfileMode，已对 react-dom 源码核实）；每场景全新页面加载（tick 相位重置，交互窗口恒在 60s tick 前完成）
- Chrome 侧：CDP Tracing（ReportEvents）主线程 Paint/Layout/UpdateLayoutTree/RunTask(>50ms)+临界任务(40-50ms)；两源经 performance.mark 同时间轴，mark 即切片边界（无时钟换算）
- S4 统计问答为页内拦截 `/api/stats/ask` 的**固定 32 帧假流**（70ms 间隔）——渲染测量与 LLM 不确定性解耦（run 间数字才能逐帧一致）；灰区说明：测的是渲染管线对稳定输入流的响应，非生成速度
- 每场景窗口含 5-10 分钟总时长；`--runs N` 可调（正式基线双跑）

**基线关键数字**（详见报告，双跑计数类全部 0% 波动）：

| 场景 | 关键读数 |
|---|---|
| S1 任务提交 | 5 笔提交/103 组件/322 宿主（输入 2+回车 1+落库 1+收尾 1，落库笔 59 组件整外壳） |
| S2 视图切换 | 周 86 组件/444 宿主、月 16 组件/**1070 宿主/354 Paint + 66-111ms 长任务**、日 28 组件 |
| S3 现在 tick | 恰 1 笔提交/76 组件/400 宿主/30 个 Clock 图标——整画布陪跑被量化 |
| S4 统计问答流 | 34 笔提交（=32 帧逐帧 setState+收尾 2）/545 组件/1842 宿主/100 Paint——无节流实证 |

**稳定性**：最终正式跑全部指标双跑一致（含长任务耗时类）——口径可信。此前两轮试跑仅长任务耗时类偶发跨 50ms 阈值（40-56ms 一带 0↔1 条）与月视图耗时受机器负载摆动，报告「稳定性判定」节带自动分类结论（仅耗时类波动 → 口径仍可信；计数类波动才算口径问题）。

**灰区登记**：无冻结线触碰——探针/假流/种子全部在测量进程与临时库内，应用源码零改动。

**验证**：trace 解析器合成事件自检（`node scripts/perf/trace.mjs`）✓；lint 全绿 ✓；tsc 通过 ✓；全流程真机跑通 3 轮双跑（首轮暴露并修复：种子 promise 池假并发/负数取模/probe renderers 对象炸 plugin-react/:has-text 进浏览器 querySelector 四问题）。

**下一步钩子**：03/04/05 优化票完成后同命令复跑，对照 baseline.md 的对应场景行——计数类是硬信号（应显著下降），耗时类看趋势。
