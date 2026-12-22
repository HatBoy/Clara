# 16: 冻结线收尾审计与批报告汇总

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 工程收口。跑双轴代码审查：Standards 轴 = 展示层冻结线与仓库样式红线（毛玻璃禁挂面、卡片唯一盒子、滚动条惯例等），Spec 轴 = 各票面要求。产出工程总结报告（改动全貌、性能数字汇总、灰区登记汇总、豁免清单）与 RC8 人工 GUI 项复跑清单（手感细测项、启动时间口径）。

**Blocked by:** 15

**Status:** done（自动侧收口闭环 2026-12-10；**人工侧集中真机验收与 RC8 GUI 复跑待用户按交付清单执行**）

- [x] 双轴审查发现项处置完毕（修复或登记）
- [x] 工程总结报告落档（docs 惯例条目 + .scratch）
- [x] RC8 人工 GUI 项复跑清单交付
- [x] commit（docs + 审计修复 style/test 独立成笔）

## 批报告（2026-12-10）

### 一、交付物

- **工程总结报告**：[../summary-report.md](../summary-report.md)（16 票改动全貌、性能数字汇总与方法论、三档灰区登记汇总、ESLint/样式豁免与后续批项、票 16 审计结论）
- **RC8 人工 GUI 项复跑清单**：[../rc8-manual-gui-rerun.md](../rc8-manual-gui-rerun.md)（重打安装包前置条件、冷/暖 GUI 启动时间与源码边车基线双口径、6 大域真机手感细测项、实测回填表）
- **docs 惯例条目与同步**（本地 gitignored 文档，按仓库既有惯例落盘）：`docs/main-layout.md`（滚动条实例与 `decisionError` 焦点态补齐）、`docs/tech-debt.md`（2026-12-10 全量收口条目）、`CLAUDE.md`（总览与下一步更新）、5 份陈旧指针模块文档同步（`docs/search.md` / `docs/shortcuts.md` / `docs/data-composio.md` / `docs/data-mcp.md` / `docs/datasource.md`）

### 二、全工程双轴冻结线审查（`120b97a..fd4aa2c`，50 笔 `ui-convergence` 提交；剔除 8 笔穿插非本工程提交）

#### Standards 轴（冻结线 + 仓库样式红线 + Fowler 基线）

- **机器核验零违例红线**：
  - `backdrop-filter`：38 个 CSS 文件共 17 条有效声明 + 2 条 `none` 重置，**0 处落入禁挂面**，新增面（`.onb-dialog::before` / `.undo-bar` / `.sync-boot-hint`）**0 个被困 `position: fixed` 后代**
  - 令牌与模糊：`tokens.css` 60 令牌，全仓 **0 处未定义 `var(--x)`**（JS 注入白名单 `--fill` / `--widget-transparency` 除外），**0 处 `tokens.css` 外硬编码 `blur(`**
  - 共享样式级联序：20 个消费文件 **0 处顺序违例**，`GeneralSettings.css` / `DataSettings.css` 跨页隐式 import 清零
  - 外壳 memo 纪律：8 外壳面板 + `NowLine` 均 `React.memo`，`App.tsx` 传入 **89 个 props 全部引用稳定**
  - 保护原语：`.quick-add-input` 镜像、`.timeline-event.card` 唯一盒子、`.widget-shell` 零 `backdrop-filter` / 零 `--glass-rim`、`.reminder-toast` 实底全部完好
- **硬违规 3 项 → 全部修复**：
  1. `smoke-09-settings.mjs` 漏传 `CLARA_DATA_DIR` 且 `stdio: "ignore"`，`smoke-10~14` 后端 `stdio: "ignore"`（违 `CLAUDE.md` 自起后端纪律）→ `smoke-09` 补临时隔离库 + `backend.log` + 冷库 `integration_settings` 单例预热，`smoke-10~14` 后端日志统一落 `backend.log`
  2. `SyncSettings.css`（`.sync-conflict-table`）、`EnergyCurve.css`（`.energy-rules-card .energy-rules`）、`OnboardingWizard.css`（`.onb-body`）漏全局 5px 细滚动条与 Firefox 兜底 → 三处补齐（纯 CSS）
  3. `App.tsx:1388` `decisionError` 提示条（`.sync-boot-hint[role="alert"]`）挂在 `pointer-events: none` 容器且「关闭」钮无样式与焦点态 → `App.css` 放开 `pointer-events: auto` 并对齐 `.sync-boot-retry` 补中性边、0.15s hover 与 `:focus-visible`（纯 CSS 零 JSX）
- **判断性意见 → 登记**：根目录 3 个未跟踪杂散文件（`search.md`/`views.md`/`tmp-audit.file`）与 `.scratch/` 一次性勘察脚本/截图留待用户处置；rAF 节流复制与冒烟脚本样板、残余控件级跨页 import、焦点态/语义 tint 延后项全部入册 [summary-report.md](../summary-report.md)

#### Spec 轴（30 用户故事 + 票 01–15 一致性 + 文档）

- **30 条用户故事与 Out of Scope 边界（零后端/零宿主/零库迁移/零发版文档触碰）全部核验成立**
- **发现项处置**：
  1. 票 09 批报告误称「全场景全指标逐值一致」（实际 S4 随穿插提交 `3d247cd` 下降 545→477）→ 已勘正 `09-settings-polish.md`
  2. 票 15 验收行误写「8 窗」（实际 `baseline.json` 10 窗剔高频 1 窗为 9 窗）→ 已勘正 `15-widget-reminder-onboarding-sweep.md`
  3. 5 份本地模块文档陈旧指针 → 已同步更新
  4. 集中真机验收门延后、拖拽视觉反馈跨票延后、`fix`/`docs`/`test` 提交类型偏离 spec 字面枚举 → 全部透明登记入 [summary-report.md](../summary-report.md)

### 三、验证结果

- `npm run lint`（`eslint . --max-warnings 0`）全绿 ✓
- `npx tsc --noEmit` 全绿 ✓
- `node .scratch/ui-convergence/smoke-09-settings.mjs`（隔离库 + 日志落盘）：11/11 菜单 + 焦点 + sync 令牌 + 暗色全部通过 ✓；跑测前后 `backend/data/clara.db-wal` mtime 零变化 ✓
- `node .scratch/ui-convergence/smoke-15-sweep.mjs`（修复 CSS 后回归）：44/44 全绿零页面错误 ✓；`backend/data/clara.db-wal` mtime 零变化 ✓
- 静态门复跑（最终文件落盘后）：全绿 ✓

### 四、票 16 提交后双轴审查与处置（`fd4aa2c..6596cc4`）

- **Standards 轴**：0 硬违规（冻结线零 `.tsx`、三处滚动条与 `.sync-boot-hint[role="alert"]` 焦点态合规、`smoke-09~14` 隔离与日志落盘合规）；判断性意见（`smoke-10~14` 未在 `finally` 显式关 `logFd`、`.sync-boot-hint[role="alert"] button` 轻度依赖 ARIA 属性）登记留观，不增复杂度。
- **Spec 轴**：0 缺失、0 scope creep、12 条相对链接全通；4 处口径/计数勘误全部修正于顶层 `docs` 勘误提交——① `backdrop-filter` 实测 17 条有效 + 2 条 `none`（原写 16）；② `summary-report.md` 提交数/文件数（76 含锁文件、ESLint 48=6+28+14 与 24 既有注释拆清、19 笔 `test` 统一口径）；③ `09-settings-polish.md` S1~S3 零差口径收窄为 React 计数指标（CDP ±1 落噪声带）；④ `docs/tech-debt.md` 范围锚点 `120b97a..fd4aa2c` 与 `CLAUDE.md` 事故条目日期指针（2026-12-10）勘正。
