# 01: ESLint 护栏落地

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 为整个工程建立机器护栏。项目此前零 ESLint：落地 flat config（typescript-eslint + react-hooks 插件）与 lint 脚本；存量告警逐条处置——修复或登记豁免理由；29 处现存 disable 孤儿注释转为真实抑制。lint 从第一天起就是可全绿运行的门。本票零运行行为变化。

**Blocked by:** None（可立即开工）

**Status:** resolved

- [x] `npm run lint` 一条命令可重复运行且全绿
- [x] 存量告警处置完毕：修复项列出、豁免项逐条附理由（进批报告）
- [x] `tsc` 纯类型检查（noEmit）保持绿
- [x] 真机冒烟：应用启动与主流程无异常（零行为变化的旁证）
- [x] 独立 commit（chore）

## Comments

### 批 0 批报告（2026-12-07）

**落地物**：`eslint.config.js`（flat config：@eslint/js recommended + typescript-eslint recommended + react-hooks v7 recommended）、`package.json` 新增 `lint` 脚本（`eslint . --max-warnings 0`）、四个 devDependencies（eslint 10.16 / @eslint/js 10.0.1 / typescript-eslint 8.74 / eslint-plugin-react-hooks 7.1.1，均支持项目 TS ~6.0.3 与 Node 25）。

**摸底基线**：完整 recommended 预设下 48 条告警（15 文件），全部逐条定性后处置。

**修复项（6 项）**：
1. 5 处失效孤儿 disable 删除（App 快捷键订阅 effect / ScheduleCanvas 1259 / ChatCommSettings 203 / WidgetWindow 229、290）——代码演化后 deps 已合规，注释变死注释，`--report-unused-disable-directives` 生效后为告警源
2. App.tsx 死初始化器：`let last: string | null = null` → 去掉 `= null`（no-useless-assignment；catch-return 控制流下初始化器不可达，tsc 确定赋值分析验证通过，零行为）
3. JSX 属性位置的 disable 注释语法修正（ScheduleCanvas 周视图全天卡 onPointerDown——表达式容器内注释，合法 JS 位置）

**豁免项（逐条理由）**：
- 规则级（config 内登记）2 项：
  - `react-hooks/set-state-in-effect: off`——23 处命中全是全应用标准惯用法：异步加载 reset-then-fetch（`setError(null)` 后 fetch）与外部值→本地草稿同步（受控输入回填/视图对齐/序号复位）。修复须重排 state 流，违反展示层冻结线；引入 React Compiler 时再评估启用
  - `@typescript-eslint/no-unused-vars: [error, ignoreRestSiblings]`——解构剔除字段惯用法（`const { name: _n, ...rest }`）的官方正解，5 处命中零代码改动
- inline disable（新命中逐条注释理由）14 处：
  - exhaustive-deps × 8：App AI 流 effect（SSE 挂载一次 + reloadTasks 为 store 稳定引用）/ InboxPanel 收起监听（依赖为刻意子集）与估时提示（展开时刻快照）/ ScheduleCanvas 挂载定位红线（nowTop 后续变化不重定位）与滚动容器 cleanup（常驻节点）/ McpServerForm JSON 预填（用户手改后不覆盖）/ SyncSettings 轮询 useCallback（reload 恒稳定）/ WidgetWindow 滚动容器 cleanup（同 ScheduleCanvas）
  - react-hooks/refs × 4：App settingsRef / ChatCommSettings onSavedRef、onCloseRef（latest-ref 模式，渲染期写引用供挂载一次闭包读实时值——代码注释已明确的既有模式）；ScheduleCanvas 全天卡 onPointerDown（事件包装箭头让 v7 规则无法识别为事件句柄的保守误报，仅用户按下时触达 ref）
  - react-hooks/immutability × 2：App reloadTasks 前向引用（store 稳定引用，异步回调触发时已初始化）/ SyncSettings pollRunDone（useCallback 递归自引用）
- 既有 24 处 disable 注释原位激活（从「零 ESLint 时代的休眠注释」变为真实抑制，含 2 处原有理由注释，其余多为挂载一次 effect 家族——理由模式同上）

**灰区登记**：App.tsx / InboxPanel.tsx / WidgetWindow.tsx / ScheduleCanvas.tsx / ChatCommSettings.tsx / McpServerForm.tsx / SyncSettings.tsx 七文件随本批带入用户侧编辑器的格式化重排（import 折行、长类型注解拆行等，纯格式零行为），非本票施工内容，已由三道验证门背书。

**验证结果**：
- `npm run lint` 两跑全绿（幂等复跑 ✓）
- `npx tsc --noEmit` 通过（含死初始化器删除后的 CFA 验证）
- 真机冒烟（自起后端 + vite dev + Playwright）：主窗零控制台错误；Ctrl+K 搜索弹层正常（输入「发布演练」返回结果 + 快速创建行）；设置中心 11 菜单全渲染；聊天通讯页微信扫码路径正常（fetchQr effect 验证）；数据接入页 MCP 列表正常；widget 窗口正常渲染（唯一 error 为 favicon 404，历来如此）
- 后端不波及（spec 约定），1817 例不运行
