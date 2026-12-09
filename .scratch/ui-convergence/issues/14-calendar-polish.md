# 14: 日历视图微调

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 日历是定稿最成熟的表面，本票只做**最小质感微调**（对齐细节、悬停/选中态质感），不做结构性改动。卡片唯一盒子约束、毛玻璃禁挂面清单、月视图性能闸门三条红线不可破。

**Blocked by:** 06, 07, 08（批 2 验收关）

**Status:** done（自动侧闭环 2026-12-09，style 一笔；**人工侧待用户真机验收**。批报告见下方）

- [ ] 用户真机验收通过（日/周/月/议程四视图）——**待用户**（验收点：四视图 Tab 键盘描边观感（翻页/今天/分段器四钮/筛选 chip ✕/助手展开钮/周列头/议程日头与行/浮层顶栏两钮/重复条/频率档/星期圆钮/删除钮/两气泡族/虚拟块关闭钮）；悬停过渡手感（原硬切变 0.15s 渐变的全套小钮 + 分段器非 active 段新 hover 微底）；卡片悬停边框中性加深（三视图 + 全天条同盒继承，detailing 选中态仍 accent 独占）；分段器切换 active 零文字位移；暗色模式整体（冲突徽标自动换浅红/虚拟块文字随主题两处此前为死值）；议程「班」角标变橙与三视图一致）
- [x] 手工测试清单中日历域对应条目通过（行为零回归）——自动侧依据：纯 CSS 一文件零 JSX（git diff 证实），日历域行为链路（四视图切换关键元素、翻页与今天复位、点卡开浮层结构 + Esc 关闭、标记完成/取消绿勾往返、周列头点击跳日、月格日期点击跳日、议程行点击开浮层、卡片拖拽静态属性 grab/touch-action/absolute）由冒烟 43/43 行为守卫覆盖；R 系拖拽三问/幽灵方块等 LLM 链路项不在纯 CSS 波及面（零 JSX 无通路）；**真机清单实际执行归人工侧验收**（票 09-13 同口径）
- [x] 02 同法复测渲染计数无劣化——同日 HEAD/本批背靠背 A/B（12-09 09:28 vs 12-09 09:52，工作树 stash 零依赖：HEAD 腿先行跑毕后 CSS 才落盘）：React 计数稳定面（提交/组件/宿主/峰值 + byName 全键，× 2 run × 9 窗（10 窗剔 S4 高频 1 窗），比对键 140/腿 × 2 腿）**280 项全键逐值零差**；对照件 baseline.pre-14.{md,json} 留档；纯 CSS 不动渲染通路（hover/焦点伪类不进 React 树）
- [x] 静态门全绿；灰区登记；commit（style）——lint（--max-warnings 0）+ tsc --noEmit 过闸；style 提交 f3ab522（见 git log）

## 批报告（2026-12-09）

### 改了什么（style 一笔一文件：ScheduleCanvas.css，纯 CSS 零 JSX，+106/-7）

| 主题 | 内容 |
| --- | --- |
| 焦点态补齐（票 09/13 规格单源） | `outline: 2px solid var(--accent-border); outline-offset: 2px` 共 **19 类**：头部五钮（翻页 `<`/`>`、今天、分段器四钮、筛选 chip ✕、助手展开）+ 视图面两类（周列头、议程日头/行）+ 浮层族十二类（顶栏完成/关闭两钮、重复摘要条、频率档、星期圆钮、纪要勾选钮、删除钮、应用范围气泡两钮、三问气泡两钮、虚拟块关闭钮）。探针实证批前全域零自定义焦点态（键盘模态下 UA 默认 1px auto 黑环，10 类实测）。卡片为 div 无 tabindex 不涉；浮层输入类（标题/备注/纪要）自有 :focus 描边；ConfirmPopover 气泡钮已由票 13 覆盖；纪要双钮走 tokens.css 全局文字按钮族——四类显式排除 |
| 悬停过渡补齐 | 16 类原有 :hover 硬切的小钮补 0.15s 过渡：头部五钮（含 chip ✕ 圆钮）、周列头、议程日头/行、浮层族（顶栏两钮/重复条/频率档/星期圆钮含边框色/删除钮）、两气泡取消钮（字色）、虚拟块关闭钮（底色）。对齐应用既有微反馈惯例（票 13 同手法） |
| 卡片 hover 中性边框加深 | `.timeline-event.card:hover:not(.detailing)` → `border-color: var(--scrim-soft)`（中性一档、亮暗自适应）+ 卡盒 `transition: border-color 0.15s`。**accent 描边是 .detailing 选中态专属语言，悬停用中性色不抢占选中信号**；唯一盒子约束内周/月/全天条全视图同盒继承；border 补间零合成层开销，月视图性能闸门（backdrop-filter: none）不涉；拖动中 .dragging 的投影/红描边走 box-shadow 通道与 border 无冲突 |
| 分段器防跳动 + hover 微底 | 非 active 段补 `border: 1px solid transparent` 占位——active 段自带 1px 边框，切换 active 时段内文字零位移（同 `.schedule-load-bar` 透明描边防跳动先例）；容器高度本由带边框的 active 段撑起，总高不变零布局影响。非 active 段补 `:hover` 微底 `--grid-line`（原零悬停反馈，同翻页钮/今天钮语言） |
| 令牌收编四处 | ① 议程「班」角标 `.agenda-day-mark.work` --danger→--orange（四视图休班角标口径统一——红是危险信号语义，调休补班非危险，且为四视图唯一异类）；② 冲突数徽标硬编码 #d64545→var(--danger)（亮暗两态死值收编令牌，暗色自动换浅红 #f87171）；③ 虚拟块 `var(--text-3, #8a8a92)`→var(--text-muted)（**孤儿变量回退**——--text-3 全仓未定义，暗色下死灰不随主题；spec 用户故事 25 点名项）；④ 改期提示 `var(--text)`→var(--text-primary)（未定义变量）+ `var(--surface, white)` 去冗余回退（--surface 本有定义） |

### 验证结果

- **冒烟**（smoke-14-calendar.mjs，可复跑；tdd 红→绿先行——首跑录得 **27 红 17 绿**（红 = 目标缺口全集：焦点 computed 10 + 规则扫描 19 类缺 + 过渡 computed 5+3+2 与注入 7 处 0s + 分段器 border/hover + 卡片边框常态与 hover + 令牌 ×3；绿 = 中断前行为守卫 17 项），脚本断言工程修正三轮后（分段器「日/日程」子串 strict 冲突→正则整串匹配；tokenValue 探针 style 属性覆盖 bug→带 prop 参数；hover 后读值撞 0.15s 补间中间态→等 250ms；daily 卡面板无星期圆钮组（weekly 档才渲染，文档口径）断言改频率档 + 圆钮注入；daily 系列种子占满 42 月格→改点日期数字；助手展开钮仅右栏折叠态渲染→改注入；focus-note computed 无法区分显式 token 与同值继承→改规则扫描），改 CSS 后 **43/43 全绿**零页面错误：红转绿 26 项 + 行为守卫 17 项（四视图关键元素（日 4 卡+全天条/周 7 列头/月 42 格/议程今天横跨+行数）、翻页 `<` 标题变化+今天复位、议程行点击开浮层+Esc 关闭、周列头点击跳周一（日期串实证）、月格日期点击跳日视图、点卡开浮层七件结构、标记完成绿勾+取消往返、拖拽静态属性（grab/touch-action none/absolute））。均为断言工程问题非应用缺陷
- **静态门**：npm run lint（--max-warnings 0）+ npx tsc --noEmit 全绿
- **性能复测**：同日 HEAD/本批背靠背 A/B——HEAD 基线（12-09 09:28，干净树先跑）vs 本批基线（12-09 09:52）：React 计数稳定面 **280 项全键逐值零差**（4 指标 + byName 全键 × 2 run × 9 窗（10 窗剔 S4 高频 1 窗），比对键 140/腿 × 2 腿）；对照件 baseline.pre-14.{md,json} 留档；纯 CSS 不动渲染通路（hover/:focus-visible 伪类不进 React 树、无 DOM/类名变化——透明边框与过渡均为 CSS 层）
- **格式化钩子噪音**：Edit 后钩子两次展开带行内注释的 var() 与 conflict 徽标 box-shadow 单行（`var(\n --x\n)` 形态，语法合法但风格差）——node 字符串写入绕开 + 还原单行形态，diff 纯语义（票 08/13 同款处置）；一处 `transition: a, b, c` 单行被拆多行与新增多行 transition 风格一致，保留

### 灰区登记

1. **月格/月日期行 hover 不做**：月视图定稿敏感区（calendar-views.md「定稿后除明确要求外不再改动」）+ 拖动中卡片滑过格子 hover 高亮会沿路径闪烁伤手感；格可点性已有 cursor:pointer 与今天圈视觉锚，不缺发现性。登记不做
2. **虚拟块边框/底硬编码灰蓝保留**（rgba(127,127,127,.45) / rgba(127,140,160,.12)）：「非交互灰调」刻意语言无对应令牌，收编进 --grid-line/--border 会改观感（灰→主题灰阶），仅文字色孤儿变量收编（已做），边框底色保留原值
3. **浮层输入类（标题内联编辑/备注/纪要 textarea）不入全局输入族**：票 06 桥接定稿不含日历浮层自造类（规格复制自 inbox-todo-* 惯例，padding/字号与全局族不同）；收编属跨域规格统一非「最小微调」，且各自已有 :focus accent 描边反馈——不动
4. **焦点态规则副本又 +1 文件**（全仓累计 26+ 处）——票 09 已登记「收编 tokens.css 单源」为后续批项，照登记不单方收编
5. **`.schedule-detail-allday-toggle` checkbox 不补焦点态**：原生 checkbox + accent-color 的 UA 聚焦环够用（label 包裹不可聚焦，input 本体 Tab 可达），不强加 outline
6. **勘察/一次性脚本不入库**：perf-cmp-14.mjs / smoke-14-red.log / smoke-14-green.log 留 .scratch 未跟踪（票 11/12/13 同口径）；smoke-14-calendar.mjs 随 test 提交入库（可复跑验收辅助，先例 smoke-09~13）
7. **拖拽动效零改动**：票面「悬停/选中态质感」不含拖拽中动效（.dragging 投影/conflict 红描边/三问气泡既有视觉全部保留）；hover 边框加深与 .dragging 并存无害（投影通道不同）
