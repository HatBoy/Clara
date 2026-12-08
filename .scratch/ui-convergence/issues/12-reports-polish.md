# 12: 统计报告页美化

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 统计报告三栏页的质感打磨：AI 洞察卡、总览带与 KPI 格、时间去向、执行与协作三卡、周期复盘、精力曲线卡，以及 AI 文本重点标记的渲染层观感（【X】段头/引言块/chip/加粗——渲染层约定不改后端契约）。图表类规则已由 08 归位。紧凑密度基调。

**Blocked by:** 06, 07, 08（批 2 验收关）

**Status:** done（自动侧闭环 2026-12-08，style 一笔；**人工侧待用户真机验收**。批报告见下方）

- [ ] 用户真机验收通过（含暗色与图表卡观感）——**待用户**（验收点：复盘区头行/打卡清单单线分界观感、键盘 Tab 焦点描边（页头三钮/打卡三钮/星期 Tab/文字链）、范围钮与图标钮悬停过渡、暗色模式整体、估时校准卡「按 N 分钟预留」描边小钮（有校准卡时））
- [x] 手工测试清单中统计域对应条目通过（行为零回归；PNG 导出路径可用）——自动侧依据：CSS 两文件 + JSX 一行 className（git diff 证实），SA 系列（打卡三钮/转待办/PNG 导出/趋势线）与 NB-10/12 的行为链路零接触；冒烟含行为守卫（范围切换重拉、打卡四态结构、历史留档展开收起、星期 Tab 联动、捕获态动画全关、图表 tooltip frost 保持）；**真机清单实际执行归人工侧验收**（票 09-11 同口径）
- [x] 02 同法复测渲染计数无劣化——React 计数稳定面（4 指标 × 2 run × 10 窗口，剔除 S4 高频窗）**79 项逐值零差**；S4 高频窗发现**负载双形态**（详见批报告·性能复测节：同代码含 HEAD 可整体落于 60↔95+ 两形态，同窗背靠背 HEAD 98/94 vs diff 95/61 分布重叠）判定无劣化；对照件 baseline.pre-12.{md,json} 留档
- [x] 静态门全绿；灰区登记；commit（style）——lint（--max-warnings 0）+ tsc --noEmit 过闸；style 提交（见 git log）

## 批报告（2026-12-08）

### 改了什么（style 一笔三文件：ReportsPanel.css + EnergyCurve.css + WeeklyCalibration.tsx 一行）

| 主题 | 内容 |
| --- | --- |
| 复盘区双发丝线去重 | 两处相邻平行线合并为单线分界（探针几何实证：最新期头行底线与打卡清单顶线相距 **10px**、历史条目头底线与展开正文顶线相距 **8px**——两条同色 hairline 平行夹空白）。修法：`.report-latest-head + .report-advice` / `.report-item-head + .report-md` 相邻兄弟选择器 `border-top: none`——只在「紧跟头行」时消线，无建议/未展开时各自单线分界不受影响（历史展开区 advice 跟正文非相邻，顶线保持——冒烟断言） |
| 焦点态补齐（票 09 规格单源） | `outline: 2px solid var(--accent-border); outline-offset: 2px` 共 **11 类**：页头三钮（范围切换 / 导出图片 / 问助手）、洞察刷新钮、生成周/月报钮、历史留档折叠、历史条目折叠、复制/导出图标钮、打卡三钮（.report-advice-ops button）、星期 Tab（.energy-tab）、「去记忆画像管理」文字链（.energy-memory-link——基础规则自带 5px 圆角，描边自然柔化，无需票 09 裸链的 4px 补角）。探针实证批前全页按钮零焦点态（Tab 聚焦走浏览器默认 auto 1px 灰）；只影响键盘 Tab 导航视觉，鼠标点击零变化 |
| 悬停微过渡补齐 | 七类钮补 transition（范围钮/生成钮/图标钮/条目折叠/留档折叠/打卡三钮/文字链——各自原有 :hover 无过渡，对齐应用微反馈惯例）；`.report-range-btn` 补 `:hover:not(.active)` 微底（glass-track + 字色提一档——票 09 分段项同款，:not(.active) 保护选中块 surface 底） |
| reduced-motion | `.report-loading`（加载呼吸）与 `.report-insight-refresh .spinning`（洞察刷新旋转）两**无限循环**动画 reduce 关（域内先例对齐——ds-refresh .spin / search-spinning 同口径；KPI countUp 一次性进场动画不动） |
| 裸钮收编 | WeeklyCalibration「按 N 分钟预留」按钮原为**无类名裸钮**（浏览器默认灰底——页上唯一未收编按钮）：挂 `.report-gen-btn`（描边小钮同款，低频确认动作语义一致）。JSX 一行 className，灰区登记 |

### 验证结果

- **勘察留档**：shots-12.mjs 截 7 图（亮/暗 × 顶部/KPI/图表/复盘/历史展开）+ VLM 评审。采纳两处实证缺陷（双发丝线、裸钮——均有探针/代码佐证）；其余建议按定稿语言裁决不采纳（灰区 2）
- **探针实证**（probe-12.mjs）：双线几何（10px/8px 相邻平行）、全页按钮 computed outline 全 none、七类钮 transition 缺失、分段钮无 hover 规则——四缺口逐项坐实后才动 CSS
- **冒烟**（smoke-12-reports.mjs，可复跑；tdd 红→绿先行——首跑 13 红即目标缺口清单，改后 **21/21 全绿**零页面错误）：红转绿 13 项（双线去重 2 + 顶线保持 1、Tab 焦点描边 computed 实证 3（键盘模态建立后脚本聚焦，描边色经 var(--accent-border) 探针对照）、规则扫描 11 类（accent-border + outline-offset 两要素）、文字链圆角 1、过渡 7/7、分段 hover 1、reduced-motion 双关 2）+ 行为守卫 8 项（呼吸常态在位防假绿、范围切换重拉、打卡四态结构（4 行 + 4 chip + 3 胶囊 + 划线）、历史留档展开收起、星期 Tab 联动 + 切回全部柱渲染、图表 tooltip frost 保持、捕获态/常态 countUp 双态、）——断言修正 2 处（历史种子补 advice_items；energy 单日无样本属正常空态，拆两步断言）
- **静态门**：npm run lint（--max-warnings 0）+ npx tsc --noEmit 全绿（重建后复跑双绿）
- **性能复测**（对照件 baseline.pre-12.{md,json}）：React 计数稳定面（提交/组件/峰值/宿主节点 × 2 run × 10 窗口，剔除 S4 高频窗）**79 项逐值零差**；CDP 耗时类（taskTotalMs 等）当日整体上浮 60-80%——基线报告自述的负载敏感面，以计数类为准。**S4 高频窗提交数发现负载双形态**：提交数≈流时长/帧间隔，机器负载把 5ms 假流 tick 拖长→流拉伸→帧数变多（CDP paint/layout 同比例放大、per-commit 工作量恒定 14 组件为判别特征）。同日同代码（含纯 HEAD）整体落于 60↔95+ 两形态（HEAD-full 今晨 62/61 → 同代码傍晚 98/94；diff-full 最后一轮 95/61 两 run 分落两形态）。**归因采用同窗背靠背仲裁**：HEAD-full 98/94 与紧随的 diff-full 95/61 分布完全重叠 → 判定本批无劣化（纯 CSS + 一行 className 理论上也碰不到 React 提交数）。此形态已登记 perf 复跑坑记忆（第四坑：S4 高频对照必须同窗交错 A/B）
- **中途波折**（登记备查）：双形态曾骗出三轮假二分（diff-full 恒高而 HEAD-full 恰逢低形态窗口），经交错复跑 + HEAD 傍晚复现抬高才定性为环境；期间一次 stash pop 后的还原脚本因备份目录未建成覆盖过工作树，全部改动已从 HEAD 用 node 精确重建并经冒烟 21/21 + lint/tsc 双绿验证等价

### 灰区登记

1. **JSX 触及一行**：WeeklyCalibration.tsx 裸钮补 `className="report-gen-btn"`——DOM 属性属冻结线自由面，交互结构零变化（票 09 批 5 aria-label 同款先例）
2. **VLM 建议不采纳清单**（勘察视觉模型提出，登记防复审重提）：执行协作三卡 2+1 孤悬右空槽（auto-fit minmax(280px) 栅格在问答面板开启宽度的设计行为，改栅格属布局结构变化超「细节质感」伞）；advice-hint 字小灰（10.5px muted 为全站 hint 规格）；洞察卡底部留白（卡片 padding 14/16 全页统一）；报告正文 strong 不着色（有意区分——洞察短文用 accent-deep 抓重点、报告长文靠引言块/h2 竖条分层，SA-14 验收对象是洞察卡）；md h2 竖条与引言块竖条同色（引言块有 softer 底已区分主次）；KPI 数字与 delta chip 贴近（紧凑密度本体）；页头三控件间距不均（gap 恒 12px，光学误判）
3. **reduced-motion 单点对齐**：两无限循环动画关属域内先例对齐（票 11 灰区 6 同口径），countUp 一次性进场不动；「全站统一 reduce 策略另立决定」口径不变
4. **focus-visible 规则副本**：本批 +2 文件各一组（全仓累计 22+ 处）——票 09 已登记「收编 tokens.css 单源」为后续批项，照登记不单方收编
5. **`.report-advice-ops button.on` 的 `color: #fff`** 保留：main-layout「明确不动的实底」红线清单内（实底按钮白字）
6. **图表卡观感零触碰**：charts.css（票 08 单源）与本批零交集，tooltip frost 冒烟守卫；图表 hover 手感归真机验收
7. **格式化钩子噪音**：本批新增规则内 transition 被 hook 拆多行（新内容随笔形态）；三处**既有规则**的拆行（ask-toggle/export-image/insight-refresh/energy-tab）已用 node 字符串替换还原 HEAD 单行形态，diff 纯语义

## 双轴审查与处置

（待 code-review 后回填）
