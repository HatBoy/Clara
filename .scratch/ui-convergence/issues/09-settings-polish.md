# 09: 设置中心美化（11 菜单）

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 设置中心十一个菜单按 web-design-guidelines 打磨细节质感：层级、间距节奏、对齐、字重对比、焦点/悬停态——以毛玻璃令牌体系为标尺、紧凑密度基调，不新增功能、不改交互结构。这是七个页面族中体量最大的一票，执行时若超出单窗口体量，可按菜单组分半推进、各自 commit。

**Blocked by:** 06, 07, 08（批 2 验收关）

**Status:** done（自动侧闭环 2026-12-08，五笔 style 提交；**人工侧待用户真机验收**。批报告见下方）

- [ ] 用户真机验收通过（视觉与手感）——**待用户**（验收点：设置中心 11 菜单视觉、键盘 Tab 焦点描边、同步备份冲突明细表字色、用量卡时段分段、暗色模式整体）
- [x] 手工测试清单中设置域对应条目通过（行为零回归）——自动侧：11 菜单逐页渲染冒烟全绿（标题+内容+零 console error/pageerror）；行为链路纯 CSS 零接触（R-5~R-8 / S-9 / S-11 / J-1 / D-10 等条目无波及面，真机按需抽查）
- [x] 02 同法复测渲染计数无劣化——复跑 `npm run perf:baseline`：S1 / S2 / S3 全部 React 计数指标（提交/组件/峰值/宿主）与批前基线（对照件 baseline.pre-09.{md,json}）**逐值零差**（CDP Paint/Layout ±1 与月长任务 66.9→66ms 落既有噪声带）；S4 两窗口组件/宿主数下降（低频 545→477 组件 / 1842→1536 宿主，高频 961→841 组件 / 3246→2706 宿主）系批 06 与批 09 间穿插的非本工程提交 `3d247cd` 移除统计问答复盘按钮所致，非本批样式变化、亦非劣化（2026-12-10 票 16 审计勘正，原稿误写「全场景全指标逐值一致」）
- [x] 静态门全绿；灰区改动登记；每项一 commit（style）——lint（--max-warnings 0）+ tsc --noEmit 每笔过闸；五笔 style 提交（9b8e741 / 9d82cf1 / e1e5a96 / 91c09fd / 01d7e8b）

## 批报告（2026-12-08）

### 改了什么（五笔，按菜单组）

| 笔  | commit  | 范围                           | 内容                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 9b8e741 | 骨架 + 共享控件（11 菜单基座） | 组标题 +600 字重 +0.3px 字距（对齐记忆页分组标题语言）；页头左缩进 1→2px 对齐组标题链；七个基础控件焦点态（菜单项/关闭钮/动作钮/开关/分段/下拉 trigger/弹层选项）；分段项 hover 补 glass-track 微底                                                                                                                                                                              |
| 2   | 9d82cf1 | 记忆/定时任务/快捷键           | mem 表单/规则行/槽位标题/冲突条横向内距 14→16 对齐 settings-row 节奏（定时任务简报行经 .mem-row 同步受益）；快捷键网格对齐 philo-grid 口径、格子统一嵌套单元 12×14；页脚 wrap 兜底；三组控件焦点态                                                                                                                                                                               |
| 3   | e1e5a96 | 模型/智能体用量/关于           | 用量卡时段分段对齐 set-seg 令牌语言（radius 8/6、选中块 glass-card、投影同款）+ hover 字色 + 焦点态；模型卡操作钮与接入入口焦点态；版本号 tabular-nums；文字链接（关于/同步共用）焦点态                                                                                                                                                                                          |
| 4   | 91c09fd | 同步备份                       | **四个未定义 token 收编**（--text-dim/--text-main/--bad/--mono-font 全项目从未定义、一直靠 fallback：行字 #d6d6d6 亮色白底上近乎不可见 → --text-body、错误文案 → --orange 同全站 hint.bad、等宽栈补 Consolas）；三处恒不生效 fallback（--accent/--grid-line）摘除；**sticky 表头半透明 glass-card → 不透明 surface**（滚动透字修复）；冲突表时间列 tabular-nums；hint 行内距对齐 |
| 5   | 01d7e8b | 数据接入/聊天通讯              | 密钥眼睛/搜索清除/目录移除添加/页脚 geek 链接钮/MCP 表单五小件焦点态；推送问号（可聚焦 span）补 role+aria-label                                                                                                                                                                                                                                                                  |

### 焦点态规格单源说明

全部 `:focus-visible` 统一 `outline: 2px solid var(--accent-border); outline-offset: 2px`（同全局按钮族 tokens.css 既有规格）；弹层选项内缩 -2px 防裁剪；纯文字链补 `border-radius: 4px` 柔化方角描边。只影响键盘 Tab 导航视觉，鼠标点击零变化。设置域 focus-visible 规则从 2 条 → **26 条**（基线 2 + 本批新增 24；审查勘正：原稿误计 28——浏览器全页扫描混入全局按钮族分组与 .subtask-del 两条非设置域规则）。

### 验证结果

- **冒烟**（.scratch/ui-convergence/smoke-09-settings.mjs，可复跑）：起隔离环境 → 11 菜单逐页切换标题+内容断言 11/11；Tab 链焦点描边 computed solid 2px rgb(199,210,254) ✓；focus-visible 规则抽查（.shortcut-key-btn 键位钮规则浏览器内存在）✓；sync 行字色收编 `var(--text-body)` ✓；暗色组标题字重 600 ✓；全程零 console error / pageerror。审查勘正：26 条总数为审查轴独立 grep 计数，脚本本身无全量统计断言
- **静态门**：每笔 commit 前 `npm run lint`（--max-warnings 0）+ `npx tsc --noEmit` 全绿
- **性能复测**：02 同法复跑，S1 / S2 / S3 全部 React 计数指标与批前基线（baseline.pre-09.{md,json}，摄于票 06）**逐值零差**（CDP 侧 Paint/Layout ±1 与月长任务 66.9→66ms 落噪声带）；S4 低频 545→477 组件（1842→1536 宿主、Paint 100→102）与高频 961→841 组件（3246→2706 宿主）的下降系期间穿插的非本工程提交 `3d247cd` 撤除统计问答面板复盘按钮所致，非本批样式引起、无劣化（2026-12-10 票 16 审计勘正原稿「全场景全指标逐值零差」失实表述）

### 灰区登记

1. **JSX 触及一笔**（批 5）：ChatCommSettings.tsx 推送问号 span 补 `role="button"` + `aria-label`——该元素本有 tabIndex=0 + focus-visible 但无可访问名（web-design-guidelines「Icon-only buttons need aria-label」）；DOM 属性属冻结线自由面，交互结构零变化
2. **格式化钩子噪音**（批 5）：DataSettings.css 三处行尾注释被 auto-format 展开为独立行（语义零差异，钩子既定行为，随笔入册）
3. **视觉微调面**（真机验收覆盖）：组标题字重字距、mem/shortcut 内距 16 对齐、用量分段对齐 set-seg、sync 表头不透明化、sync-error 珊瑚色→橙——均为令牌体系内对齐，无新色值
4. **不动项**：data-skeleton.css / tokens.css 输入族与按钮族 / SettingsControls 弹层结构 / backdrop-filter 全部声明 / 滚动条规格——共享件与红线零触碰（data-skeleton 属票 11 范围）
5. **prefers-reduced-motion 未加**：设置域动画均为 0.12-0.15s 微反馈（非装饰循环），全站统一 reduce 策略应另立决定，不在本票单方引入

## 双轴审查与处置（2026-12-08，review 于 626c436..b3f2db7 六笔版）

- **Standards 轴**：无硬违规（backdrop-filter 零接触、tokens.css/data-skeleton.css 零触碰、滚动条规格未动、冻结线核验通过）。三条判断性意见处置：① 焦点态规则以逐类复制散落 10 文件 15+ 处——按按钮族/输入族桥接先例宜收编 tokens.css 单源，本批受自设「零接触 tokens.css」约束未动，**登记为后续批项**（焦点态规格若变，单源改一处即可）；② SyncSettings nth-child(3/4) 脆弱选择器【修——font-variant-numeric 为继承属性，改容器级声明删 4 条 nth-child，列序调整不再静默失效】；③ DataSettings.css 格式化副作用——灰区 2 已登记，不另动作。
- **Spec 轴**：无缺失、无 scope creep（JSX 一笔与格式化噪音均已登记）。一处失实自述【修】：批报告「2 条→28 条」误计——浏览器全页扫描混入全局按钮族分组与 .subtask-del 两条非设置域规则，实为 **26 条**（基线 2 + 本批 24）；冒烟脚本并无全量统计断言（仅键位钮规则抽查），验证结果行措辞同步勘正。其余声称（四 token 收编零残留、data-skeleton/tokens 零接触、sync-error 与 hint.bad 同源、用量分段与 set-seg 同规格、nth-child 确为时间列）经独立 grep/比对全部成立。
- **审查后提交**：style 一笔（nth-child 容器化）+ 本票据勘正。
