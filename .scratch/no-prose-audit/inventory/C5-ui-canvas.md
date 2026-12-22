# C5-ui-canvas 盘点

范围：docs/main-layout.md / docs/calendar-views.md / docs/inbox-tasks.md / docs/quick-add.md / docs/search.md。
行号以 Read 输出为准；字节为估算（按行字节按句群比例拆分，各行之和 ≈ 文件总字节）。
D1 抽查（已对照 src）：玻璃 token 值、DETAIL_W=300、AGENDA_DAYS=14、MONTH_* 常量、HOUR_HEIGHT=80、tauri 窗口值、SettingsDialog 菜单数、memo 面板 8 个、`.schedule-load-bar` 120×6、`dayLoadTone` 分档、search 上限常量、`TRIGGER_SPECS`、lunar-typescript 1.8.6——除下表 D5 登记者外均仍准确。

## docs/main-layout.md（26863）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 由 CLAUDE.md 拆分 + 范围 + 交叉引用 | D3 | 拆分来源与日期 | 删；范围由 AGENTS 索引行承担 | 300 |
| 2 | L3 | 主页面/毛玻璃 09-13、09-17 定稿叙述 | D3 | 日期演进 | 删 | 250 |
| 3 | L3 | 定稿后除明确要求外不再改动样式与交互 | K | 策略守卫 | 保留（一句） | 120 |
| 4 | L5 | 三栏 1440×900 / Sidebar 200 / Copilot 540 | D1 | App.tsx style prop | 删 | 250 |
| 5 | L5 | 品牌盒 2026-11-05 撤除 + padding 22px | D3 | 日期叙事 | 删 | 200 |
| 6 | L5 | Copilot 标题 09-20 改名、组件名不变 | D3 | 日期叙事 | 删 | 80 |
| 7 | L5 | 栏宽 160–320/420–720、中栏≥480、未用第三方库 | D1 | App.tsx | 删 | 220 |
| 8 | L5 | 栏宽持久化见 windows-widget.md | D4 | docs/windows-widget.md | 删 | 90 |
| 9 | L5 | 右栏折叠形态=完全隐藏（定稿守卫） | K | 形态取舍 | 保留一句 | 120 |
| 10 | L5 | 折叠钮 PanelRightClose 18px/盒 28×28/圆角 8 | D1 | CopilotPanel.css | 删 | 150 |
| 11 | L5 | copilotCollapsed→rightCollapsed 改名 09-12 | D3 | 改名史 | 删 | 60 |
| 12 | L5 | 折叠态行为：右栏与拖拽条不渲染、展开钮位置、expandIcon 按页、rightWidth 记忆 | D1 | App.tsx:1502 expandIcon useMemo | 删（代码可读） | 530 |
| 13 | L5 | 页面切换已接线 09-12 / activeView 三值 / nav button 化 | D3 | 日期叙事 | 删 | 200 |
| 14 | L5 | CopilotPanel 常驻渲染：卸载掐 SSE 丢面板态、assistant 回复丢弃 | K | 从代码看不出的原因 | 保留 | 300 |
| 15 | L5 | reports 全宽特例结构（display:none 保画布、右栏不渲染、.report-page） | D1 | App.tsx / ScheduleCanvas | 删，指向 docs/reports.md | 300 |
| 16 | L5 | 搜索跳转 App 层兜底 | D4 | 与 docs/search.md:38 重复 | 删（留 search.md） | 100 |
| 17 | L5 | 启动恢复视图不得为 reports（display:none 下 scrollTop 初始化失效） | K | 坑 | 保留 | 110 |
| 18 | L6 | 8 外壳面板 memo + props 稳定化（useMemo/useCallback） | D1 | 8 文件均含 memo( | 删 | 350 |
| 19 | L6 | 新增 memo 面板 props 须引用稳定（无护栏，review 项） | H | 建议：eslint-plugin-react 的 `react/jsx-no-bind` 限定 8 组件，或自写规则禁内联对象/箭头 props；中 | 转 lint | 150 |
| 20 | L6 | 瞬态弹层 handler 刻意未恒等化（无收益不引灰区） | K | 取舍 | 保留一句 | 90 |
| 21 | L6 | 票 15/16 浮动提示条收编 tokens、焦点态补齐 | D3 | 票号叙事 | 删 | 400 |
| 22 | L7 | 纯全局 CSS、tokens.css :root + data-theme=dark、Inter Variable | D1 | src/styles/tokens.css | 删 | 230 |
| 23 | L7 | 暗色适配 09-15；亮色值逐位相等像素等价红线 | K | 约束（日期部分删） | 保留一句 | 120 |
| 24 | L7 | 滚动条 4px 复刻 .schedule-scroll；thumb scrim-soft/hover 加深 scrim | D5 | 实测 ScheduleCanvas.css:420-425 thumb=`--scrollbar-thumb`(tokens.css:34) 且 hover 不加深；仅 QuickAdd.css:118-122、Sidebar.css:54-58 仍 scrim 方案 | 改写为「照 tokens --scrollbar-thumb」 | 350 |
| 25 | L7 | 滚动条已落地实例清单 + 票 16 补齐 | D3 | 实例清单即日期叙事 | 删 | 260 |
| 26 | L8 | 毛玻璃 09-17 落地定稿守卫 | K | 策略守卫 | 保留一句 | 150 |
| 27 | L8 | --app-bg 光斑规格、玻璃 fill 族值、filter 三档、rim、阴影四档 | D1 | tokens.css:97-114 已核验 | 删 | 750 |
| 28 | L8 | backdrop-filter 包含块红线（filter 元素成 fixed 后代包含块） | K | 坑 | 保留 | 180 |
| 29 | L8 | 禁挂 surface 清单（.schedule/.inbox/.sidebar/.settings-dialog…）+ ::before 垫层 frost | K+H | 建议：脚本扫 CSS，清单选择器本体禁声明 backdrop-filter/filter；易 | K 保留 + 脚本 | 450 |
| 30 | L8 | 已挂 blur 安全面清单 | D1 | 可从 CSS grep | 删 | 300 |
| 31 | L8 | 明确不动的实底清单（logo/实底按钮/开关圆点/ReminderToast） | K | 定稿策略 | 保留 | 130 |
| 32 | L8 | .quick-add-input 透明文字镜像技巧碰不得 | K | 坑 | 保留 | 50 |
| 33 | L9 | 输入控件族 12-08 落地、tokens.css 单源、后续一律挂本族 | H | 建议：ESLint/脚本限制 `<input>`/`<textarea>` 只能用 SetInput/SetTextarea 等族组件或族类名（允许清单）；中 | 规则转 lint，日期删 | 250 |
| 34 | L9 | 表单分支 9 类名 + 28px/10px/8 圆角/12.5px 规格 | D1 | tokens.css | 删 | 350 |
| 35 | L9 | 多行分支 / 胶囊壳分支规格 | D1 | tokens.css | 删 | 250 |
| 36 | L9 | 红线：quick-add-input 不入族选择器；mcp-input 特异度覆盖 | K | 取舍 | 保留 | 200 |
| 37 | L9 | 文字按钮族扩员、onb-btn 桥接、empty-state-btn 先例、孤儿变量清零 | D3 | 日期叙事 | 删 | 450 |
| 38 | L10 | 共享骨架 settings-skeleton.css / data-skeleton.css 与消费方 | D1 | src/styles/ | 删 | 450 |
| 39 | L10 | 页面自有样式归属（品牌色/set-lunch-group 留页面） | D1 | 可读 | 删 | 150 |
| 40 | L10 | 级联红线：骨架先于页面 css import 序；覆写走高特异度后代 | K+H | 建议：脚本校验 TSX/入口 css 中 skeleton import 位于页面 css 之前；易 | 保留 + 脚本 | 300 |
| 41 | L11 | 焦点态规格 :focus-visible 2px accent-border offset 2；新增可交互元素照此补 | H | 建议：脚本扫 CSS，含 :hover 的 button/a/[role] 选择器须有 :focus-visible 规则（或类名属 tokens 族）；中 | 转 lint，规格留 tokens.css | 250 |
| 42 | L11 | 票 09–15 落地面清单（设置 26 条/聊天/数据源/日历 19 类…） | D3 | 票号叙事 | 删 | 450 |
| 43 | L11 | 登记不做的例外（原生 checkbox / sidebar-project-rename / 自有 focus 输入） | K | 例外清单 | 保留 | 200 |
| 44 | L11 | 规则副本散落 20+ 文件待收编 tokens | D3 | 待办叙述 | 移 tech-debt | 120 |
| 45 | L12 | IME 守卫规则：合成事件首行 nativeEvent.isComposing return | H+K | 建议：ESLint 自定义规则 no-synthetic-isComposing（禁 `X.isComposing` 且 X≠nativeEvent，.tsx 内）易；「Enter/Esc 处理器必须含守卫」需 AST，中 | 规则转 lint，原因留 K | 400 |
| 46 | L12 | capture 级监听先于输入框，输入框守卫拦不住 | K | 坑 | 保留 | 150 |
| 47 | L12 | 合成事件上 e.isComposing 不存在（tsc 放行运行时 undefined） | K | 坑 | 保留 | 250 |
| 48 | L12 | 不加 keyCode 229 | K | 取舍 | 保留一句 | 80 |
| 49 | L12 | 登记不做的例外（修饰键组合/role=button/form 隐式提交/ShortcutSettings） | K | 例外清单 | 保留 | 250 |
| 50 | L12 | 12-16 落地面：输入 10 处 + Esc 监听 8 处 | D3 | 日期叙事 | 删 | 500 |
| 51 | L13 | lucide 统一 size + strokeWidth={2} | H | 建议：ESLint 自定义/脚本：lucide-react 元素缺 strokeWidth={2} 报错；易 | 转 lint | 90 |
| 52 | L14 | 组件清单 + ConfirmPopover 09-14 增、三处共用 | D1+D3 | 可读 | 删 | 300 |
| 53 | L14 | ConfirmPopover 关闭路径（取消/点外/Esc/滚动/缩放） | D1 | ConfirmPopover.tsx | 删 | 150 |
| 54 | L14 | actions 纵向动作列（09-14 重设计）+ 实底/描边/取消语义 | D1+K | 语义取舍保留一句 | 压缩 | 400 |
| 55 | L14 | 气泡 fixed 定位、上弹优先、z-index 40、capture Esc stopPropagation | D1 | ConfirmPopover.css:11 | 删 | 450 |
| 56 | L14 | 包裹层 display:contents（触发按钮仍是父 flex 直接子项）+ :has 联动常显 | K | 结构原因 | 保留 | 200 |
| 57 | L14 | SettingsDialog 09-15 增、三次调整、9 菜单骨架 | D3 | 日期叙事 | 删 | 200 |
| 58 | L14 | 通用偏好/模型接入/数据接入「已定稿」叙述 | D4 | 与 docs/settings.md、model-providers.md、data-composio.md 重复 | 删 | 500 |
| 59 | L14 | 十菜单齐全 + AboutSettings 内容（更新检查/备份恢复/后端契约） | D5+D4 | SettingsDialog.tsx:33-63 实为 11 菜单四分组（漏同步备份）；About 细节属 docs/settings.md | 删，菜单数不再复述 | 700 |
| 60 | L14 | 入口 footer 按钮化、09-15 缩短文案 | D3 | 日期叙事 | 删 | 100 |
| 61 | L14 | 遮罩 rgba + 尺寸 min(1160,100vw-64) + z-index 50 + 边框圆角 | D1 | SettingsDialog.css:8,26-27 | 删 | 300 |
| 62 | L14 | 左栏 10 菜单与 lucide 图标列表 | D5 | SettingsDialog.tsx:33-63 为 11 菜单 | 删 | 250 |
| 63 | L14 | 右内容区按菜单渲染 + 「见 docs/*」 | D4 | 指向文档重复 | 删 | 250 |
| 64 | L14 | 关闭三路口径同 ConfirmPopover | D1 | 可读 | 删 | 100 |
| 65 | L14 | 项目新建：十色板随机（09-13 改随机）、Esc 守卫、同名忽略、maxLength 20 | D1+D3 | tasks.ts:197 | 删 | 350 |
| 66 | L14 | 项目项四项完善 09-13 | D3 | 日期叙事 | 删 | 60 |
| 67 | L14 | 两层结构原因：button 内不能嵌套交互元素故拆容器 | K | 结构原因 | 保留 | 300 |
| 68 | L14 | 星标/删除按钮显隐规则（删除恒 hover 浮现防误删） | K | 取舍 | 保留一句 | 150 |
| 69 | L14 | 双击重命名 + skipRenameBlur 防二次提交 + 三处联动 | D1 | Sidebar.tsx | 删 | 400 |
| 70 | L14 | 删除项目语义（任务回收件箱、切页）+ 星标排序 | D1 | App.tsx | 删 | 320 |
| 71 | L14 | 计数徽标口径：分子待排期/分母全貌 | D1+K | 口径理由留一句 | 压缩 | 500 |
| 72 | L14 | 尾部两格布局 + actions 容器须 align-items:center（flex stretch 坑） | K | 坑 | 保留 | 400 |
| 73 | L16 | tauri.conf title/1440×900/center 兜底 | D1 | tauri.conf.json:15-19 | 删 | 200 |
| 74 | L16 | minWidth 1220 推导 | D1 | tauri.conf.json:18 | 删 | 100 |
| 75 | L16 | dragDropEnabled:false 原因（tauri#4885 拦截 HTML5 DnD） | K | 坑 | 保留 | 250 |

### main-layout 小结
D1 ≈ 6.3KB、D2 0、D3 ≈ 3.6KB、D4 ≈ 1.9KB、D5 ≈ 1.6KB、H ≈ 1.4KB、K ≈ 4.6KB、R 0。可删（D1+D3+D4+D5）≈ 13.4KB；须保留（H+K）≈ 6.0KB（其中 ≈1.4KB 转 lint 后可删文字）。

## docs/calendar-views.md（55661）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 拆分来源 + 范围 + 三视图定稿日期链 | D3 | 日期叙事 | 删 | 500 |
| 2 | L3 | 定稿后除明确要求外不再改动 | K | 策略守卫 | 保留一句 | 150 |
| 3 | L5 | 时间轴 80px/小时、区间设置驱动默认 08–22 | D1 | ScheduleCanvas.tsx:84,526-527 | 删 | 200 |
| 4 | L5 | 旧模块常量已删 | D3 | 演进 | 删 | 90 |
| 5 | L5 | y 公式、刻度整数钟点、overflow-x hidden | D1 | ScheduleCanvas.tsx:534-544 | 删 | 200 |
| 6 | L5 | 越界日程几何 clamp 收边 | D5 | ScheduleCanvas.tsx:706-724 轴外日程已分流顶/底折叠提示条（F12） | 改写 | 100 |
| 7 | L5 | 滚动条 5px 细条 | D5 | 实测 4px（ScheduleCanvas.css:420） | 改 4px 或删 | 90 |
| 8 | L6 | 泳道并排 assignLanes 扫掠、2px 缝、calc 双锚定 | D1 | assignLanes | 删 | 500 |
| 9 | L6 | ≥3 列 .narrow 降级隐藏 pill | D1 | 可读 | 删 | 150 |
| 10 | L6 | mock 中昨天/今天/明天演示分布 | D5 | mock 已不存在；2026-11-15 起零灌入（AGENTS.md 日常开发调试节） | 删 | 150 |
| 11 | L6 | 原型卡转正、统一任务数据源 | D3 | 演进 | 删 | 220 |
| 12 | L7 | 卡片中性基调、内容结构、优先级色条 4px ::before | D1 | ScheduleCanvas.css | 删 | 600 |
| 13 | L7 | AI 建议按钮 09-20 移除 | D3 | 日期叙事 | 删 | 120 |
| 14 | L7 | end ?? start+1 一小时默认 | D1 | 可读 | 删 | 100 |
| 15 | L7 | 设计约束：中栏日程卡只允许一种盒子，新类型只以线型/配色区分 | K+H | 建议：vitest/脚本读 ScheduleCanvas.css，声明盒属性（border/padding/background/border-radius）的 `.timeline-event*` 规则必须出现在 `.card, .suggestion` 共享选择器或已登记变体（.allday/.suggestion）内；中 | K 保留 + 脚本 | 350 |
| 16 | L8 | 统一任务数据源 09-12 重构、09-13 接后端 | D3 | 日期叙事 | 删 | 120 |
| 17 | L8 | Task 类型字段清单、recurrence 判别联合、until 语义 | D1 | src/data/tasks.ts | 删 | 500 |
| 18 | L8 | 真展开 occursOn 规则、weekly/monthly/until | D1+D2 | src/lib/rrule.test.ts 钉住解析；occursOn 可读 | 删 | 300 |
| 19 | L8 | 删除三分支（this 墓碑/following 截断/all 整删） | D1+D2 | backend/tests/test_tasks.py（cancelled_dates） | 删 | 200 |
| 20 | L8 | cancelledDates 墓碑/例外行聚合、09-14 审查修复调序 | D3 | 审查修复叙事 | 删 | 500 |
| 21 | L8 | isException 禁用重复设置入口防 422 | K | 坑（422 原因） | 保留一句 | 200 |
| 22 | L8 | 「写操作仅存内存、刷新还原为后端数据」 | D5 | App.tsx:958,978 taskStore.updateTaskFields 已持久化 PATCH | 删 | 60 |
| 23 | L8 | tasks/projects 为 App state、Promise.all 拉取、onScheduleChange 共用 | D1 | App.tsx | 删 | 300 |
| 24 | L8 | seed 数据分布 117 条、7 系列演示 | D5 | 零灌入（AGENTS.md）；仅 gen_test_data.py | 删 | 450 |
| 25 | L8 | 周视图派生与渲染必须共用一次计算（Map 以引用为 key） | K | 坑 | 保留 | 150 |
| 26 | L8 | 同系列多实例 id+实例日双匹配防串扰 | K | 坑 | 保留 | 150 |
| 27 | L8 | 写回公式：跨天重锚定系列起点、纯调时刻保原基准 | K | 语义取舍（防 weekly 丢早期实例） | 保留 | 150 |
| 28 | L9 | 拖动 Pointer Events、15 分钟吸附、clamp 8:00–22:00 | D5 | ScheduleCanvas.tsx:1924,1945 clamp 到设置 START/END | 改「吸附 15 分钟、clamp 到时间轴区间」 | 400 |
| 29 | L9 | 拖动中仅被拖卡移动、.dragging z-index、松手写回重排 | D1 | 可读 | 删 | 250 |
| 30 | L9 | 下边框拉伸把手、最短 15 分钟、无 end 拉伸即写入 | D1 | 可读 | 删 | 320 |
| 31 | L10 | .past 降淡 0.6、色条保留；仅 card 不含午休 | D1 | CSS | 删 | 350 |
| 32 | L10 | 已完成态 10-22 增、.done 绿对号、与 .past 叠加 | D1+D3 | 可读 | 删 | 500 |
| 33 | L10 | 午休建议块共用卡片盒子（同圆角/线宽，虚线浅绿） | D1 | CSS | 删 | 250 |
| 34 | L10 | 历史教训：样式变更贴合明确要求（c2a549f 回滚） | K | 教训 | 保留一句 | 200 |
| 35 | L10 | 降淡不得用 grayscale（洗灰色条） | K | 原因 | 保留 | 100 |
| 36 | L11 | NowLine memo 自持 60s 时钟、tick 只重渲染红线 | D1 | NowLine | 删 | 400 |
| 37 | L11 | todayAnchor 日界锚点、常驻不发热取舍 | K | 性能取舍 | 保留一句 | 250 |
| 38 | L11 | 打开时滚到红线居中、切日不重定位 | D1 | 可读 | 删 | 170 |
| 39 | L12 | 负载指示器 09-15 增并定稿、margin-left 13px 对齐推导 | D3+D1 | 日期叙事 + 可读 | 删 | 500 |
| 40 | L12 | 今天按钮 14px/500、height 26 替代 padding（撑破翻页器） | K | 取舍原因 | 保留一句 | 300 |
| 41 | L12 | 三段式结构、进度条 120×6、色变量 | D1 | ScheduleCanvas.css:156-157 | 删 | 300 |
| 42 | L12 | 分母 max(总耗时,工时)、loadDenom 09-15 修正 | D1+D3 | ScheduleCanvas.tsx:909 | 删 | 300 |
| 43 | L12 | 耗时占比文本 "4h/7h/8h"、分档着色 | D5 | ScheduleCanvas.tsx:3074-3077 现为「高优 Xh · 共 Yh/Zh」 | 改写或删 | 300 |
| 44 | L13 | 日期切换 viewedDate state、shiftDay 步长 | D1 | ScheduleCanvas.tsx:1949 | 删 | 350 |
| 45 | L14 | 农历头部 09-11、休/班标记、min-width 150 防翻页器晃动 | D1+K | 固定宽原因留一句 | 压缩 | 700 |
| 46 | L16 | 周视图定稿 09-11、用户确认取舍清单 | K | 取舍（支持跨天/不渲染午休/窄卡） | 保留 | 430 |
| 47 | L18 | viewMode 三值分段器、列表选项移除 | D1+D3 | 可读 | 删 | 312 |
| 48 | L19 | 周一为首列、sticky 周头 z-index 20、列头两行、lunarDayMeta 复用 | D1 | 可读 | 删 | 600 |
| 49 | L19 | 负载指示灯 09-15 增、dayLoadTone 分档 | D1 | ScheduleCanvas.tsx:109-117（含 idle） | 删 | 350 |
| 50 | L19 | 今天列仅文字 accent 不着底色 | K | 视觉取舍 | 保留一句 | 100 |
| 51 | L19 | 列头列体 64px/20px 对齐、去 padding-top 防露缝 | D1 | CSS | 删 | 150 |
| 52 | L20 | .week-columns 结构、每列 assignLanes 不含午休、hourMarks 共享 | D1 | 可读 | 删 | 459 |
| 53 | L21 | renderEventCard 刻意非组件（内嵌组件体换类型导致重挂丢 pointer capture） | K | 坑 | 保留 | 250 |
| 54 | L21 | 窄列密度走上下文覆盖不改盒规则（盒子唯一） | K | 原则 | 保留一句 | 210 |
| 55 | L22 | 跨天拖动 dayShift 吸附、DOM 留源列、禁止优化成换列渲染 | D1+K | 保 pointer capture 原因保留 | 压缩 | 528 |
| 56 | L23 | 周视图降淡与红线口径 | D1 | 可读 | 删 | 200 |
| 57 | L25 | 月视图定稿 09-11、用户确认取舍（周一首列/紧凑单行/跨格拖动/今天格圆圈） | K | 取舍（截断项见 #58） | 保留 | 460 |
| 58 | L25 | 溢出直接截断不做「+N」 | D5 | ScheduleCanvas.tsx:2626-2644 已有 .month-more-pill；与 L88 自相矛盾 | 删 | 60 |
| 59 | L27 | 月网格 monthCells 派生、42 格、翻页 clamp 月末 | D1 | ScheduleCanvas.tsx:1955-1965 | 删 | 752 |
| 60 | L28 | 月日期行农历 09-11 增、负载灯 09-15 增 | D3 | 日期叙事 | 删 | 200 |
| 61 | L28 | lunar-typescript 1.8.6、标签优先级链、休/班角标规则 | D1 | package.json:27；lunarDayMeta | 删 | 1000 |
| 62 | L28 | 法定假日内置至 2026，之后退化纯周末 | R | 库数据边界 | 保留一句 | 150 |
| 63 | L29 | compact 单行卡、MONTH_* 常量、上下文覆盖 | D1 | ScheduleCanvas.tsx:132-134 | 删 | 728 |
| 64 | L30 | 跨格拖动 colWidth/cellHeight、月分支置首、.drag-source 放行平移 | D1+K | 副作用（源格被截断卡露出）保留一句 | 压缩 | 700 |
| 65 | L31 | 月格降淡、今天格 18px 圆圈、点击格跳日视图 | D1+K | 「纯文字变色不够醒目」取舍 | 压缩 | 713 |
| 66 | L33 | 详情浮层 09-13 实现、除明确要求外不改 | D3+K | 定稿守卫 | 压缩 | 250 |
| 67 | L35 | 点击判定 <4px 阈值、pointercancel 不算 | D1+K | 与 15 分钟吸附 20px 粒度互斥的原因 | 压缩 | 300 |
| 68 | L35 | 浮层定位：宽卡居中 / 窄卡右侧 / 视口 clamp；09-11 三修定稿 | D1+D3 | ScheduleCanvas.tsx:147 DETAIL_W | 删 | 700 |
| 69 | L36 | 标题双击内联编辑、skipTitleBlur、maxLength 30、IME 守卫 | D1+D3 | 可读 | 删 | 400 |
| 70 | L36 | 编辑中 Esc stopPropagation 只取消编辑（root 截不住 document 监听） | K | 坑 | 保留 | 150 |
| 71 | L36 | 时间行只读、及属性两行 11-11 四处统一批复用 inbox 类族 | D1+D3 | 可读 | 删 | 600 |
| 72 | L36 | 「改期确认钮 CalendarSync 挪 footer」 | D5 | ScheduleCanvas.tsx:4001 用 WhenPicker onConfirm 面板内「应用改期」；lucide 导入无 CalendarSync | 删 | 150 |
| 73 | L36 | 全天日程无钟点语义不渲染耗时/药丸/确认钮 | D1 | 可读 | 删 | 100 |
| 74 | L36 | 会后纪要入口挪 footer、isDetailEnded 11-12 放宽 | D1+D3 | 可读 | 删 | 400 |
| 75 | L36 | 重复摘要条 weekly 收起态只显「每周」（列周几溢出） | K | 原因 | 保留一句 | 200 |
| 76 | L36 | 项目信息并入时间行、备注 textarea onBlur/500/计数 | D1+D3 | 可读 | 删 | 500 |
| 77 | L36 | 重复设置行 09-13 增/同日重设计、10-26 微调换图标 | D3 | 日期叙事 | 删 | 500 |
| 78 | L36 | 「不重复」对已排期系列走 mode=following（all 直发会让被点实例消失） | K | 坑（用户视角「日程没了」） | 保留 | 350 |
| 79 | L36 | 优先级变更守卫 p !== priority 才 queueEdit（09-14 审查修复） | K | 坑（零变更例外行） | 保留一句 | 200 |
| 80 | L36 | 顶栏完成钮/删除钮 10-22 二次修订布局 | D3 | 日期叙事 | 删 | 250 |
| 81 | L36 | 标记完成即时 PATCH 不走三问；未完成系列实例 mode=this | D1 | 可读 | 删 | 300 |
| 82 | L36 | 「已过≠已完成」铁律；done_at 用于夜间复盘 | K | 语义 | 保留一句 | 200 |
| 83 | L36 | 删除钮 footer 右端 + ConfirmPopover 三选动作列语义 | D1 | ScheduleCanvas.tsx:4341 | 删 | 500 |
| 84 | L36 | 重复系列编辑三问（Clone & Override）queueEdit 缓冲、四钮分流 | D1+K | 语义（例外实体直发、规则编辑 all 直发） | 压缩 | 700 |
| 85 | L36 | 依赖设置行 10-22 撤除（价值不达预期） | D3 | 撤除史 | 删 | 200 |
| 86 | L37 | closeDetail 五路关闭（Esc/点外/X/滚动/切视图） | D1 | 可读 | 删 | 500 |
| 87 | L37 | 提交路径显式落盘（textarea 卸载不走 blur） | K | 坑 | 保留 | 250 |
| 88 | L37 | 未决编辑拦截关闭（点外收起是保存肌肉记忆，静默丢弃=丢稿） | K | 取舍原因 | 保留 | 400 |
| 89 | L37 | 三监听并进 useEffect 依赖闭包新鲜 | D1 | 可读 | 删 | 250 |
| 90 | L38 | 数据流 props 与已删守卫、样式前缀自治 | D1 | 可读 | 删 | 409 |
| 91 | L40 | 全天/跨天 11-06 批 B 标题 | D3 | 票号 | 删 | 80 |
| 92 | L42 | 后端 all_day 数据口径：[start,end) 半开、duration 豁免、_task_dur 恒 0 | D1+D2 | backend/tests/test_tasks.py（all_day） | 删，归 backend-core | 671 |
| 93 | L43 | 全天渲染三视图位置、跨列横条未做 | D1 | 可读 | 删 | 600 |
| 94 | L43 | 渲染遵循卡片唯一盒子约束（.allday 变体） | K | 原则 | 并入 #15 | 55 |
| 95 | L44 | 全天条不参与小时拉伸、天级平移拖拽、负载排除 | D1 | 可读 | 删 | 462 |
| 96 | L45 | 浮层全天态只读、checkbox 只发 {all_day}、起止输入已移除 | D1+K | 「不加日期选择器」守则 | 压缩 | 300 |
| 97 | L46 | 快录 @全天 文法 | D4 | 与 quick-add.md:7 重复 | 删 | 200 |
| 98 | L47 | widget 一期不同步（0 点全天卡 clamp 成整轴大块） | K | 原因 | 保留一句 | 200 |
| 99 | L49 | 真机批修订 11-06 标题 | D3 | 票号 | 删 | 60 |
| 100 | L51 | 对齐铁律：几何链逐层同式，flex/margin「数学等价」不可靠 | K | 两轮错位教训 | 保留 | 450 |
| 101 | L51 | 日视图条 left:64/right:20、周视图层级结构 | D1 | CSS | 删 | 264 |
| 102 | L52 | 三次视觉批（用户拍板终态）：ALLDAY_ROW_H=30/条高 26 | D5 | ScheduleCanvas.tsx:139-141 ALLDAY_ROW_H=40、条高 36（四次视觉批） | 删数值 | 300 |
| 103 | L52 | 视觉回归普通卡语言，不用 accent tint/紫描边；全高方案已否决 | K | 取舍原因 | 保留 | 450 |
| 104 | L53 | 快录宽容「@后天 全天」、@ 面板补引导项 | D4 | dup quick-add.md:7 | 删 | 150 |
| 105 | L54-55 | 浮层清单编辑 all 直发；文案「清单」→「子任务」 | D1+D3 | 可读 / 改名史 | 删 | 200 |
| 106 | L57 | 议程视图 11-06 批 C、改名史、11-09 重排 | D3 | 日期叙事 | 删 | 250 |
| 107 | L59 | viewMode "agenda"、14 天窗口 AGENDA_DAYS、翻页按天步进 | D1 | ScheduleCanvas.tsx:137 | 删 | 250 |
| 108 | L60 | 自适应日卡网格 minmax(320px)、今天卡横跨、空日轻量 | D1 | CSS/TSX | 删 | 700 |
| 109 | L60 | 项目标签常显 11-10；11-12 点击对齐 + 拖拽批改 | D1+D3 | 可读 | 删 | 900 |
| 110 | L61 | 数据复用三视图、defaultView 枚举不扩（避免动 5 处设置链） | D1+K | 取舍 | 压缩 | 300 |
| 111 | L63 | 子任务清单 11-06 批 C 标题 | D3 | 票号 | 删 | 50 |
| 112 | L65 | subtasks 表独立（不可复用 parent_id）、全量替换语义、_attach_subtasks | D1+D2 | backend/tests/test_tasks.py（subtasks） | 删，归 backend-core | 520 |
| 113 | L66 | SubtaskList 共享组件、浮层 queueEdit / 收件箱直发 | D1 | 可读 | 删 | 396 |
| 114 | L68 | 项目筛选 11-10 标题 | D3 | 日期 | 删 | 40 |
| 115 | L70 | 触发与状态机 calendarFilter、受控开关、✕ 后本次不再自动、不持久化 | D1+K | 语义推断（进项目页且开已排期=专注）保留一句 | 压缩 | 673 |
| 116 | L71 | 渲染层过滤红线「显示过滤、计算全量」 | K+H | 建议：vitest 对 occurrencesOn/allOccurrencesOn/dayLoadTone 在 filter 下分别断言；中（需导出纯函数） | K 保留 + 测试 | 500 |
| 117 | L71 | 已知取舍：E2 冲突提示在过滤态不预警 | K | 已知取舍 | 保留一句 | 200 |
| 118 | L71 | 11-10 修订叙事（负载是容量信号） | D3 | 修订史 | 删 | 80 |
| 119 | L72 | 筛选 chip 结构 | D1 | CSS | 删 | 500 |
| 120 | L73 | QuickAdd 不受过滤；过滤态浮层/拖拽正常 | D1 | 可读 | 删 | 120 |
| 121 | L75 | 拖拽冲突提示 E2 标题 | D3 | 票号 | 删 | 40 |
| 122 | L77 | 冲突判定半开区间、.dragging.conflict、提示性不阻止 | D1+K | 「保持拖拽自由」语义保留一句 | 压缩 | 400 |
| 123 | L77 | 收件箱拖入无冲突预览（HTML5 DnD 无预览控制权） | K | 原因 | 保留一句 | 150 |
| 124 | L79 | 实例语义修复 11-12 三问批 标题 | D3 | 日期 | 删 | 60 |
| 125 | L81 | 根源：events 是物理行数组，detailTask 命中主行污染实例判定 | K | 坑 | 保留 | 250 |
| 126 | L82 | 实例日纠偏清单（detailEnded/whenDraft 用 detail.offset） | D1+D3 | 修复史 | 删 | 300 |
| 127 | L84 | 中栏四批精修 12-19 标题 | D3 | 票号 | 删 | 80 |
| 128 | L86 | 批 1：hourFromY 括号修复、dropPreview、缓冲虚拟块对齐、专注预览文案 | D3 | 实施史 | 删 | 450 |
| 129 | L86 | <=30m 短卡 .short 单行档；轴外越界折叠提示条 | D1 | ScheduleCanvas.css .short | 删 | 320 |
| 130 | L87 | 批 2：WhenPicker onConfirm 面板内应用改期（移除底栏 CalendarSync） | D1+D3 | ScheduleCanvas.tsx:4001 | 删 | 250 |
| 131 | L87 | 低频动作收「更多」菜单、SeriesScopeAsk 高亮安全项、未决编辑拦截滚轮 | D1 | ScheduleCanvas.tsx:4220 | 删 | 356 |
| 132 | L88 | 批 3：dayLoadTone idle、+N 尾标、负载文本、语义色 token、tabular-nums | D1+D3 | 可读 | 删 | 650 |
| 133 | L88 | 分段器定名「议程」且翻页改 ±7 天 | D5 | ScheduleCanvas.tsx:2994-3035 议程落 else 分支 shiftDay(±1) | 删 | 120 |
| 134 | L88 | 周视图幽灵块并入泳道、点幽灵胶囊切回日程 | D1 | 可读 | 删 | 150 |
| 135 | L89 | 批 4：卡片 role=button/tabIndex/aria-label/Enter+Space；翻页钮 aria；dialog 焦点归还 | D1+H | 建议：Playwright（verify-clara recipe）Tab 到日程卡断言 role=button 且 Enter 开浮层；中 | 删文字 + 旅程断言 | 502 |
| 136 | L90 | 精力时段开关与自定义区间（设置项） | D4 | 属 docs/settings.md | 删，指向 settings.md | 457 |
| 137 | L91 | 拖拽/拉伸三问（Google/Apple/Outlook 共识，绝不静默改全系列） | K | 原则 | 保留一句 | 250 |
| 138 | L91 | SeriesScopeAsk 组件、松手保留预览 12-07 修复、applyScopePick 分流 | D1+D3 | 可读 | 删 | 600 |
| 139 | L91 | move 双语义 newOffset/allOffset | D1+K | 保主行基准原因 | 压缩 | 205 |
| 140 | L92 | agenda 拖动同款三问、浮层改时走 SeriesScopeAsk | D1 | 可读 | 删 | 200 |
| 141 | L93 | 后端 BYDAY 跟随修复（基准周五规则周三脏状态） | D3+K | 坑（重锚不动 BYDAY 致「拖不动」）；测试见 test_tasks.py byday | 保留一句 | 454 |
| 142 | L94 | 明确不动：收件箱/项目列表重复行禁拖、dragConflict 跳同系列 | K | 策略 | 保留 | 150 |
| 143 | L96-100 | 已知取舍：相邻缓冲块堆叠不修 | K | 已知取舍 | 保留（移 tech-debt） | 300 |
| 144 | L102-103 | 改期前后对照：/api/strategy/focus 空档提示 | D1 | 可读 | 删 | 318 |
| 145 | L105 | 质感微调批 12-09 票 14 标题 | D3 | 票号 | 删 | 120 |
| 146 | L107 | 键盘焦点态 19 类收口清单 | D4 | dup main-layout.md:11 规则 | 删 | 543 |
| 147 | L108 | 悬停过渡 0.15s ×16 类；卡片 hover 中性边框加深（accent 是 detailing 专属） | D1+K | 取舍原因保留一句 | 压缩 | 347 |
| 148 | L109 | 分段器防跳动：非 active 段 1px 透明边框占位 | K | 原因 | 保留一句 | 344 |
| 149 | L110 | 令牌收编四处 | D3 | 实施史 | 删 | 400 |
| 150 | L111 | 验证：smoke-14 43 断言、A/B 零差、批报告路径 | D3 | 验证史 | 删 | 250 |
| 151 | L113 | 幽灵对照 12-11 标题 | D3 | 日期 | 删 | 80 |
| 152 | L115 | 全视图幽灵 weekGhosts、.ghost-replacing 对照、定位胶囊 | D1 | 可读 | 删 | 373 |
| 153 | L116 | 项目切换下拉、退回收件箱钮、纪要 130s 超时 + AbortController | D1 | 可读 | 删 | 350 |
| 154 | L116 | 月视图溢出继续维持截断不做 +N | D5 | ScheduleCanvas.tsx:2626-2644 month-more-pill | 删 | 100 |
| 155 | L116 | 全天不加日期选择器红线 | K | 守则 | 并入 #96 | 57 |
| 156 | L117 | 精力轨道 3px、记忆避让窗底纹、.schedule-peak-lens | D1 | ScheduleCanvas.css:2661-2664 | 删 | 395 |
| 157 | L118 | 专注熔断 8s 胶囊；过载检测 ≥3 场 <30m / ≥3.5h 下沉后端 | D1+D2 | services/time_strategy.py:155-157 | 删 | 541 |
| 158 | L119 | 滞留 reschedule_count>=3 ⚡×N、破冰端点 | D1 | 可读 | 删 | 309 |

### calendar-views 小结
D1 ≈ 20.5KB、D2 ≈ 1.8KB、D3 ≈ 6.5KB、D4 ≈ 1.5KB、D5 ≈ 2.6KB、H ≈ 1.3KB、K ≈ 8.0KB、R 0.2KB。可删（D1+D2+D3+D4+D5）≈ 32.9KB；须保留（H+K+R）≈ 9.5KB。「四批精修 / 质感微调 / 幽灵对照」三章（L84–L119，约 9.3KB）中约 70% 为实施史（D3）与代码复述（D1），有效约束仅 #137/141/142/148/155 五条（≈1.3KB）。

## docs/inbox-tasks.md（34757）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 拆分来源 + 范围 + 09-12/09-13 落地定稿 | D3+K | 定稿守卫留一句 | 压缩 | 377 |
| 2 | L5 | 右栏 UI 落地 09-12、按 index.pen 还原、二次调整 | D3 | 日期叙事 | 删 | 318 |
| 3 | L7 | InboxPanel 540px 三段、折叠钮规格、共享 rightCollapsed | D1 | 可读 | 删 | 350 |
| 4 | L7 | 双模式复用 09-12、header 图标/项目色块 | D1+D3 | 可读 | 删 | 300 |
| 5 | L7 | 排序按钮 09-13 增、ArrowUpDown 16px | D1+D3 | 可读 | 删 | 250 |
| 6 | L7 | 开关 .inbox-toggle 32×18、off #e2e2e7/on --accent | D5 | InboxPanel.css:66-72 底色为 var(--toggle-track)，无 #e2e2e7 | 删 | 250 |
| 7 | L7 | 筛选语义：inbox「所有待办」/ project「已排期」仅今天及以后 | D1+K | 列表长度有界的原因留一句 | 压缩 | 500 |
| 8 | L7 | seriesAlive 09-14 增（死系列不放行） | D1+D3 | tasks.ts seriesAlive | 删 | 200 |
| 9 | L7 | 11-10 开关受控化（项目筛选联动） | D4 | dup calendar-views.md:70 | 删 | 250 |
| 10 | L7 | 列表排序规则（未排期前/已排期按时间/优先级排序切换） | D1 | InboxPanel byPriority | 删 | 450 |
| 11 | L7 | 已排期卡 meta 排期文本；11-10 单次行放开拖拽与手柄 | D1+D3 | 可读 | 删 | 350 |
| 12 | L7 | Ellipsis 更多按钮已删除 | D3 | 删除史 | 删 | 60 |
| 13 | L7 | 主区白底、快速添加条删除（录入统一走中栏） | D1+K | 不做两处输入栏的取舍 | 压缩 | 250 |
| 14 | L7 | 待办卡规格：圆角 12/padding 16/4px 色条/GripVertical/字号 | D1 | InboxPanel.css | 删 | 500 |
| 15 | L7 | 空列表 .inbox-empty、.inbox-list 独立滚动、开关默认关与复位语义 | D1 | 可读 | 删 | 300 |
| 16 | L7 | 数据流 09-12 统一：徽标口径初始 11、开=20、项目页 3/2/4 | D5 | 零灌入（AGENTS.md），seed 数字已无意义 | 删 | 250 |
| 17 | L7 | 底部提示条 42px、#f7f8fa 底 #f0f0f3 边 | D5 | InboxPanel.css 已无这些 hex | 删 | 150 |
| 18 | L7 | 一次性灰阶 #b0b7c3/#c4c7ce/#1f2329 直写 hex；Clock 替代 Material | D5 | InboxPanel.css 零命中；与 main-layout.md:7「硬编码色已全部收编 token」矛盾 | 删 | 200 |
| 19 | L9 | 任务流转 09-12/09-13 重构叙事、数据流总述 | D3+D1 | 日期叙事 | 删 | 500 |
| 20 | L9 | 排期=onScheduleChange 写排期字段；归组=onTodoToProject 写 project | D1 | App.tsx | 删 | 404 |
| 21 | L11 | 拖拽源 draggable、MIME application/x-clara-todo、载荷 {id,title,minutes} | D1 | src/lib/dnd.ts | 删 | 454 |
| 22 | L12 | 放置目标三视图容器 + 侧栏项目项；isTodoDrag 才 preventDefault | D1 | 可读 | 删 | 500 |
| 23 | L12 | parseTodoDrag 容错解析失败 null 静默 | D1 | dnd.ts | 删 | 208 |
| 24 | L13 | 落点换算 closest 反查、hourFromY、15 分钟吸附 | D1 | 可读 | 删 | 400 |
| 25 | L13 | monthDropHour 智能放置规则 | D1 | 可读 | 删 | 357 |
| 26 | L14 | scheduleTodo 写回 end=start+minutes/60 | D1 | 可读 | 删 | 266 |
| 27 | L15 | HTML5 DnD 与 Pointer Events 双错开；原生 drag 抑制 pointer 事件 | K | 机制原因 | 保留一句 | 300 |
| 28 | L17 | 待办编辑 09-13 落地按设计稿 | D3 | 日期叙事 | 删 | 204 |
| 29 | L19 | 悬停按钮组右下角 right/bottom 10、弃右上角方案、FolderPlus 删除 | D1+D3 | InboxPanel.css:429-430 | 删 | 400 |
| 30 | L19 | 删除二次确认 09-14；重复系列卡 message 不提供「仅删本次」 | D1+K | 原因（列表是系列语义） | 压缩 | 400 |
| 31 | L19 | 显隐规则 hover/focus-within/expanded、过渡 0.15s、22×22 圆角 6 | D1 | InboxPanel.css:453-454 | 删 | 314 |
| 32 | L20 | 编辑区单开 expandedId、点外自动收起 | D1 | 可读 | 删 | 250 |
| 33 | L20 | 09-14 修正：卸载 textarea 不触发 blur，收起路径前置 finishNote | K | 坑 | 保留 | 400 |
| 34 | L20 | 09-14 审查修复：键盘路径只 click 无 pointerdown，换目标先 finishNote | K | 坑 | 保留 | 300 |
| 35 | L20 | 备注 textarea 规格 maxLength 500 NOTE_MAX_LEN、计数、onBlur 变更守卫 | D1 | tasks.ts:80 | 删 | 500 |
| 36 | L20 | 耗时快捷胶囊 DURATION_PRESETS、点击同写 minutes+duration | D1 | TaskEditControls.tsx | 删 | 400 |
| 37 | L20 | 已排期卡 11-10 起渲染耗时档直发 onScheduleChange（不走 flushDraft 防陈旧回写） | D1+K | 原因留一句 | 压缩 | 300 |
| 38 | L20 | 重复设置行摘要+展开面板、RECURRENCE_FREQ_OPTIONS、最后一个不可取消 | D1 | 可读 | 删 | 500 |
| 39 | L20 | 药丸收起态 weekly 只显「每周」（10-26 六次修订） | D4 | dup calendar-views.md:36 | 删 | 200 |
| 40 | L20 | 两面板点外即收（10-26 七次修订）；折叠后统一保存原则 | K | 交互原则 | 保留一句 | 450 |
| 41 | L20 | 优先级三圆点 PRIORITY_COLORS 同源 | D1 | tasks.ts | 删 | 300 |
| 42 | L20 | 「安排时间」行 10-24 增：label + datetime-local | D5 | 本文件 L23 ⑥ 已弃用 datetime-local 改自绘月历 WhenPicker；内部矛盾 | 删 | 300 |
| 43 | L20 | manualPickToRelative 本地时区解析（防 UTC 偏移） | K | 坑 | 保留 | 250 |
| 44 | L20 | 已排期卡改期药丸 scheduledPickValue / applyReschedule 保时长 | D1 | 可读 | 删 | 350 |
| 45 | L20 | 重复系列 WhenTimePicker / applySeriesTime 全系列生效；重锚定刻意不做 | D1+K | 取舍 | 压缩 | 400 |
| 46 | L20 | WhenSubmit 面板底部提交钮 11-11 退役；「面板只负责选，确认一个入口」 | K | 用户定稿原则 | 保留一句 | 350 |
| 47 | L20 | WhenTimePicker 点时/分即提交即闭 | D1 | 可读 | 删 | 200 |
| 48 | L21 | 双击标题内联编辑、editingId 单开、maxLength 30、skipTitleBlur、IME 守卫 | D1+D3 | 可读 | 删 | 568 |
| 49 | L22 | 去表单化 10-25 d27b03e（Smart Pills / Control Bar） | K | 设计原则 | 保留一句 | 300 |
| 50 | L22 | 图标替文字 Label、弃 emoji（跨平台一致） | K | 取舍原因 | 保留一句 | 200 |
| 51 | L22 | 沉浸式输入；备注 11-11 退役对齐日历卡 | D1+D3 | 可读 | 删 | 400 |
| 52 | L22 | 参数分组两行、药丸去边框柔和底 | D1 | CSS | 删 | 344 |
| 53 | L22 | 文字 Label 三规则保留仅供 WidgetWindow，勿删 | K | 守卫 | 保留 | 200 |
| 54 | L23 | 八批迭代标题（布局收口→…→滚动条定制） | D3 | 迭代史 | 删 | 200 |
| 55 | L23 | ①备注自适应高度 rows=2 | D1 | 可读 | 删 | 200 |
| 56 | L23 | ②③④ 两行两列 1fr 1fr Grid（flex:1 受内容/wrap 干扰漂移） | D1+K | 原因留一句 | 压缩 | 700 |
| 57 | L23 | ⑤两面板移顶层轨道 grid-column:1/-1（嵌列内溢出+圆钮压椭圆） | D1+K | 原因留一句；flex-shrink:0 | 压缩 | 500 |
| 58 | L23 | ⑥弃 datetime-local（shadow DOM 无法美化）改自绘月历 | K | 取舍原因 | 保留一句 | 400 |
| 59 | L23 | ⑥时分双列滚动列表；select/自由键入/15 分钟胶囊被否决原因 | K | 取舍原因 | 保留一句 | 500 |
| 60 | L23 | ⑥滚动条 5px 细条 | D5 | 实测 4px（InboxPanel.css:213） | 改或删 | 120 |
| 61 | L23 | ⑥项高 28 与滚动定位乘数 CSS/TSX 互指，改高须同步 | K | 坑 | 保留 | 150 |
| 62 | L23 | ⑥whenDraft 格式同 datetime-local，链路零改动 | D1+D3 | 可读 | 删 | 200 |
| 63 | L23 | ⑦–⑪ 控件高 24/药丸 30/标题 15px/title 提示/入场动画 reduced-motion/16px 占位 | D1 | CSS | 删 | 500 |
| 64 | L23 | ⑫展开卡操作行内化：四钮手动排期/智能安排/删除/展开 | D5 | InboxPanel.tsx:635-703 现为确认排期/确认改期/改时间/智能安排/删除多钮（L49 ② 已改显式确认） | 删 | 300 |
| 65 | L23 | ⑫悬浮组叠压行尾根治（renderActions 单源） | K | 原因 | 保留一句 | 200 |
| 66 | L23 | ⑬属性草稿态统一提交 flushDraft；动机：优先级实时 PATCH 触发重排跳位 | K | 原因 | 保留 | 450 |
| 67 | L23 | ⑭三处细节 + 共享面清单 + 退役项 | D3 | 迭代史 | 删 | 600 |
| 68 | L24 | 编辑态临时禁拖 draggable={!scheduled && !editActive}；align-items flex-start | D1+K | 原因（选文本误触拖拽） | 压缩 | 376 |
| 69 | L25 | App handleUpdateTask/handleDeleteTask 数据流 | D1 | App.tsx | 删 | 280 |
| 70 | L27 | 完成态 10-22 批 1；完成≠删除 | K | 语义原则 | 保留一句 | 150 |
| 71 | L29 | 勾选完成 .inbox-todo-check 16px、乐观标 done、已排期保留带 done 视觉可撤销 | D1 | InboxPanel.css:301-305 | 删 | 500 |
| 72 | L29 | 系列任务行隐藏完成入口（后端整系列 done 422 双保险） | K | 原因 | 保留一句 | 250 |
| 73 | L29 | 已排期系列实例在日历浮层 mode=this | D4 | dup calendar-views.md:36 | 删 | 200 |
| 74 | L30 | 4 秒撤销 .inbox-notice | D1 | 可读 | 删 | 237 |
| 75 | L31 | 过滤口径：隐藏未排期 done；已排期 done 保留（防双订） | K | 原因 | 保留一句 | 400 |
| 76 | L31 | .inbox-todo.done 0.6 降淡 + 绿勾（删除线形态废弃） | D1+D3 | 可读 | 删 | 241 |
| 77 | L32 | reschedule_count 写点（实际挪动 +1） | D1+D2 | backend/tests（test_review_fixes_backend.py） | 删，归 backend-core | 212 |
| 78 | L34 | 一键智能安排 10-20 落地；批量按钮退役 | D3 | 日期叙事 | 删 | 250 |
| 79 | L36 | 入口 CalendarClock 14px、单卡纯规则直落 use_ai=False（用户决策） | D1+K | 取舍原因留一句 | 压缩 | 400 |
| 80 | L36 | .inbox-notice 4 秒清除；422/409 文案 | D1 | 可读 | 删 | 221 |
| 81 | L37 | 批量排期全走对话（草案卡唯一确认形态） | K | 用户决策 | 保留一句 | 300 |
| 82 | L37 | auto-schedule-batch 端点/前端全链删除 | D3 | 删除史 | 删 | 219 |
| 83 | L38 | 后端端点 auto-schedule、auto_schedule_run 签名 | D4 | 属 docs/ai-agents.md §2.3b / backend-core | 删 | 384 |
| 84 | L39 | 每日工时预算 work_minutes_per_day 消费 | D4 | 属 docs/ai-agents.md | 删 | 351 |
| 85 | L40 | 不满意怎么改（既有能力） | R | 参考 | 删 | 200 |
| 86 | L41 | AI 未激活影响 | R | 参考 | 删 | 100 |
| 87 | L42 | request() 非 2xx 挂 err.detail | D4 | 属 docs/api-link.md | 删 | 150 |
| 88 | L44 | 子任务清单嵌 SubtaskList | D4 | dup calendar-views.md:65-66 | 删 | 309 |
| 89 | L45 | 历史耗时参考 Estimate Hint 11-06/12-21 重构 | D1+D3 | backend/tests/test_tasks.py（estimate-hint） | 压缩 | 600 |
| 90 | L45 | title 编辑中不重拉 | D1 | 可读 | 删 | 229 |
| 91 | L47 | 质感打磨批票 13：焦点态 21 类、悬停 15 类、验证 | D3+D4 | 票号叙事；焦点规格 dup main-layout.md:11 | 删 | 1100 |
| 92 | L47 | ④ when-time-col 自有 scrollbar-color（FF 无 .inbox-list 祖先露粗条） | K | 坑 | 保留一句 | 120 |
| 93 | L48 | 12-11 体验精修：openCard 原子装载、快筛胶囊、WhenPicker 整刻钟、runCardAction 在途锁 | D1 | 可读 | 删 | 450 |
| 94 | L48 | 键盘流 ↑/↓/j/k/Enter/F2/x/s/Delete | D1+H | 建议：Playwright 断言 j/k 移焦点、x 完成、Delete 弹确认；中 | 删文字 + 旅程断言 | 258 |
| 95 | L49 | 12-19 收口：TaskEditControls 抽取、DURATION_PRESETS 透传 | D1+D3 | 可读 | 删 | 350 |
| 96 | L49 | 取消 flushWhenDraft 静默排期：仅显式点击「确认排期/改期」落库 | K | 用户决策 | 保留一句 | 250 |
| 97 | L49 | Delete 触发 ConfirmPopover、Esc 分层关闭、hasMeta、单一反馈槽、视觉对齐 | D1+D3 | 可读 | 删 | 702 |
| 98 | L50 | 长任务拆解闭环 12-18 ADR-0002 | D4 | 属 ADR-0002 / docs（ai-agents）；AGENTS 已述 | 删，指向 ADR | 1252 |

### inbox-tasks 小结
D1 ≈ 12.5KB、D2 0.2KB、D3 ≈ 3.5KB、D4 ≈ 4.3KB、D5 ≈ 2.1KB、H 0.3KB、K ≈ 6.0KB、R 0.3KB。可删（D1+D2+D3+D4+D5+R）≈ 22.9KB；须保留（H+K）≈ 6.3KB。

## docs/quick-add.md（6452）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 拆分来源 + 范围 + 09-14 定稿 | D3+K | 定稿守卫留一句 | 压缩 | 337 |
| 2 | L5 | 已实现并定稿 09-14 | D3 | 日期叙事 | 删 | 200 |
| 3 | L5 | 方针：抛弃自然语言匹配，三符号确定性文法，不引 chrono/date-fns | K | 设计方针 | 保留 | 250 |
| 4 | L5 | 原则「不猜时间」：无 @ 落收件箱未排期 | K | 核心原则 | 保留 | 156 |
| 5 | L7 | syntax.ts 三类 token，符号仅串首或空白后触发 | D1+D2 | src/lib/syntax.test.ts（11 例） | 删 | 300 |
| 6 | L7 | parseInput 返回形状 | D1 | syntax.ts | 删 | 200 |
| 7 | L7 | # 最长前缀匹配、未命中 1..20 字 newProject、>20 留标题 | D1+D2 | syntax.test.ts | 删 | 250 |
| 8 | L7 | ~ 文法 1..1440；@ 周期/日期/钟点规则 | D1+D2 | syntax.test.ts | 删 | 500 |
| 9 | L7 | 钟点有效区间 [8:00,22:00) 固定 | D5 | syntax.ts:15,229 DEFAULT_BOUNDS 设置驱动 hours 参数 | 改「时间轴区间（设置驱动）」 | 100 |
| 10 | L7 | 收口：缺省 9 点、endHour 截断 22、同类后者胜 | D1+D2 | syntax.test.ts | 删 | 250 |
| 11 | L7 | 取舍：@明天 9:00 空格不合并；不支持转义 | K | 取舍 | 保留一句 | 120 |
| 12 | L7 | @全天 文法 + 面板引导项 | D4 | dup calendar-views.md:46,53 | 删 | 176 |
| 13 | L8 | QuickAdd 外壳、镜像高亮层（input 透明 + 镜像 div） | D1 | QuickAdd.tsx | 删 | 300 |
| 14 | L8 | 镜像层规避 contentEditable 中文 IME 坑；span 不加 padding 防错位 | K | 坑 | 保留 | 250 |
| 15 | L8 | # 项目气泡 substring 过滤；@ 面板过滤保留 timeSuffix | D1 | QuickAdd.tsx | 删 | 300 |
| 16 | L8 | @ 时间面板固定七选项 | D5 | QuickAdd.tsx:27-39 现为 10 项（含三项全天引导） | 删 | 80 |
| 17 | L8 | 键盘流 ↑↓/Tab 补全/Enter 规则/Esc stopPropagation | D1 | 可读 | 删 | 300 |
| 18 | L8 | 提交：title 空忽略、超长红闪、成功清空并 dispatchCanvasJump 定位 | D1+D3 | 可读 + BUG-2 修复史 | 删 | 450 |
| 19 | L8 | onJumpDate prop 保留给小部件 | D1 | 可读 | 删 | 100 |
| 20 | L8 | submittingRef 在途短路（async 双发建重复任务） | K | 坑 | 保留 | 186 |
| 21 | L9 | 三决策 ①②：无钟点默认 09:00；未知 # 顺手建项目 | K | 用户确认决策 | 保留 | 250 |
| 22 | L9 | 决策 ③ 创建后自动跳转到该日 | D4 | dup L8 #18 | 删 | 192 |
| 23 | L10 | durationText 统一，收编三处硬编码 | D1+D3 | tasks.ts | 删 | 277 |
| 24 | L11 | 12-11 四符号扩展 !优先级、~ 快捷联想、TRIGGER_SPECS 单源 | D1+D3 | QuickAdd.tsx:61 | 删 | 350 |
| 25 | L11 | 标题 ≥24 字显示字数微提示；新建后触发 focus 熔断检查 | D1 | 可读 | 删 | 124 |

### quick-add 小结
D1 ≈ 3.6KB、D2（含于 D1 行）≈ 1.3KB、D3 ≈ 0.5KB、D4 ≈ 0.55KB、D5 ≈ 0.3KB、K ≈ 1.4KB、H 0。可删 ≈ 4.9KB；须保留 ≈ 1.4KB。

## docs/search.md（5208）

| # | 位置 | 原文摘要 | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L1 | 标题「四档全量，2026-11-06」 | D3 | 分档脚手架（用户记忆：分档不留） | 改为「统一搜索」 | 60 |
| 2 | L3 | 60→80→100→120 四批落地、pytest 1270 | D3 | 历史计数（现 1888） | 删 | 261 |
| 3 | L9-11 | 三入口表：侧栏搜索框 / Ctrl+K / Ctrl+Alt+F open-search | D1 | SearchModal.tsx / Rust SHORTCUT_DEFAULTS | 删 | 450 |
| 4 | L15 | tasks 匹配：LIKE 子串 ∪ 拼音；include_done 默认隐藏 | D1+D2 | services/search.py；backend/tests/test_search.py | 删，归 backend-core | 351 |
| 5 | L16 | 系列实例 [-90d,+60d] 窗口、单系列 8 例 | D1+D2 | services/search.py:47-49 | 删 | 215 |
| 6 | L17-18 | projects 上限 5 / proposal_items 上限 10 | D1 | services/search.py:50-51 | 删 | 250 |
| 7 | L19-20 | parsed_range 契约；任务 50 无分页 | D1 | services/search.py:45 | 删 | 150 |
| 8 | L22 | 「120 分档」标题 | D3 | 分档脚手架 | 删 | 40 |
| 9 | L24 | 词集清单 | D1 | _TIME_WORD_RE | 删 | 250 |
| 10 | L24 | 组合词必须排在纯周词前（regex alternance 有序） | K | 坑 | 保留 | 150 |
| 11 | L24 | 语义：时间词从关键词剥离；未排期待办不参与时间过滤 | K | 语义取舍 | 保留 | 120 |
| 12 | L28 | 弹层复用 data-modal / data-skeleton；票 07/11 日期 | D3 | 票号叙事 | 删 | 300 |
| 13 | L28 | .search-results 遵循 5px 细滚动条 | D5 | 实测 4px（SearchModal.css:110） | 改或删 | 60 |
| 14 | L28 | 焦点环 / reduced-motion 已补 | D4 | dup main-layout.md:11 规则 | 删 | 160 |
| 15 | L29 | 分组渲染序、包含已完成 checkbox、过滤标签 | D1 | SearchModal.tsx | 删 | 210 |
| 16 | L30 | 命中高亮、±16 字摘录、相对日期、优先级圆点 | D1 | 可读 | 删 | 238 |
| 17 | L31 | 快速创建行 | D1 | 可读 | 删 | 143 |
| 18 | L32 | 键盘 ↑↓/Enter/Esc + isComposing；12-16 同补 window capture | D4+D3 | dup main-layout.md:12 | 删 | 247 |
| 19 | L38 | 日程行 dispatchCanvasJump 事件对 + App 层切回 schedule | D4 | dup main-layout.md:5 | 保留此处，删 main-layout 侧 | 301 |
| 20 | L39 | 待办行 props 驱动 searchFocus（面板条件挂载，sync-now 回归教训） | K | 竞态取舍原因 | 保留 | 212 |
| 21 | L40 | 项目/建议行 setActiveView | D1 | 可读 | 删 | 106 |
| 22 | L42 | 已完成未排期行灰显不可定位 | D1 | 可读 | 删 | 114 |
| 23 | L46 | 已知取舍：无历史/无聊天记录搜索/无 FTS/无分页 | K | 取舍原因 | 保留 | 296 |
| 24 | L47 | 拼音惰性无索引、窗口固定、只取首个时间词 | K | 取舍 | 保留一句 | 196 |
| 25 | L48 | InboxPanel 定位被过滤时静默无操作 | K | 已知缝隙 | 保留一句 | 112 |

### search 小结
D1 ≈ 2.4KB（其中 D2 钉住 ≈ 0.6KB）、D3 ≈ 0.6KB、D4 ≈ 0.9KB、D5 0.06KB、K ≈ 1.3KB、H 0。可删 ≈ 3.9KB；须保留 ≈ 1.3KB。

## 全组合计
| 文件 | 总字节 | D1 | D2 | D3 | D4 | D5 | H | K | R | 可删 | 须保留 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| main-layout.md | 26863 | 6.3K | 0 | 3.6K | 1.9K | 1.6K | 1.4K | 4.6K | 0 | 13.4K | 6.0K |
| calendar-views.md | 55661 | 20.5K | 1.8K | 6.5K | 1.5K | 2.6K | 1.3K | 8.0K | 0.2K | 32.9K | 9.5K |
| inbox-tasks.md | 34757 | 12.5K | 0.2K | 3.5K | 4.3K | 2.1K | 0.3K | 6.0K | 0.3K | 22.9K | 6.3K |
| quick-add.md | 6452 | 3.6K | (1.3K 含于 D1) | 0.5K | 0.55K | 0.3K | 0 | 1.4K | 0 | 4.9K | 1.4K |
| search.md | 5208 | 2.4K | (0.6K 含于 D1) | 0.6K | 0.9K | 0.06K | 0 | 1.3K | 0 | 3.9K | 1.3K |

全组 128941B：可删 ≈ 78KB（60%），须保留文字 ≈ 24KB（19%），可转机器护栏 ≈ 3KB 文字（H 项转出后删除）。

## D5 矛盾清单（汇总）
1. 滚动条「5px」：calendar-views.md:5、inbox-tasks.md:23、search.md:28（AGENTS.md 同错，组外）——实测 4px ×21 处（ScheduleCanvas.css:420、InboxPanel.css:213、SearchModal.css:110）；main-layout.md:7 的 4px 正确。
2. main-layout.md:7 滚动条 thumb「--scrim-soft 显 / hover 加深 --scrim」——.schedule-scroll 系现用 `--scrollbar-thumb`（tokens.css:34）且 hover 不加深（ScheduleCanvas.css:417-425）；仅 QuickAdd.css:118-122、Sidebar.css:54-58 仍 scrim 方案，规格本身已分裂。
3. main-layout.md:14「左栏 10 菜单」「十菜单齐全」——SettingsDialog.tsx:33-63 为 11 菜单四分组（漏「同步备份」）。
4. main-layout.md:14 / calendar-views.md:8「刷新还原为后端数据 / 写操作仅存内存」——App.tsx:958,978 taskStore.updateTaskFields 已 PATCH 持久化。
5. calendar-views.md:5「越界日程几何 clamp 收边」——ScheduleCanvas.tsx:706-724 轴外日程分流顶/底折叠提示条。
6. calendar-views.md:9「clamp 在 8:00–22:00」——ScheduleCanvas.tsx:1924,1945 clamp 到设置 START/END；同文 L5 已说区间设置驱动。
7. calendar-views.md:6 / :8 mock 与 seed 数据（117 条、演示分布）——2026-11-15 起零灌入（AGENTS.md 日常开发调试节）。
8. calendar-views.md:12 负载文本 "4h/7h/8h"——ScheduleCanvas.tsx:3074-3077 现为「高优 Xh · 共 Yh/Zh」。
9. calendar-views.md:25 / :116「月视图溢出截断不做 +N」——ScheduleCanvas.tsx:2626-2644 已有 .month-more-pill，且与 L88 自相矛盾。
10. calendar-views.md:36「改期确认钮 CalendarSync 挪 footer 操作行」——ScheduleCanvas.tsx:4001 WhenPicker onConfirm 面板内「应用改期」，lucide 导入无 CalendarSync；L87 已述移除。
11. calendar-views.md:51-52「ALLDAY_ROW_H=30 / 条高 26px」——ScheduleCanvas.tsx:139-141 ALLDAY_ROW_H=40、条高 36（四次视觉批）。
12. calendar-views.md:88「议程翻页改 ±7 天」——ScheduleCanvas.tsx:2994-3035 议程落 else 分支 shiftDay(±1)，与 L59 矛盾。
13. calendar-views.md:19「50–80% 橙」——ScheduleCanvas.tsx:117 rate>0.5 才橙，50% 为绿（L12「51–80%」正确）。
14. inbox-tasks.md:7 开关 `#e2e2e7`、「一次性灰阶直写 hex」、底部条 `#f7f8fa/#f0f0f3`——InboxPanel.css 零命中，开关底为 var(--toggle-track)（InboxPanel.css:72）；与 main-layout.md:7「硬编码色已全部收编 token」矛盾。
15. inbox-tasks.md:7「初始 11 / 开=20 / 项目页 3/2/4」seed 计数——零灌入。
16. inbox-tasks.md:20/22/24 `padding-right:56px` 悬浮让位——InboxPanel.css:376,382 现为 100px/96px（L49 ⑥ 已述）。
17. inbox-tasks.md:20「安排时间」行 `datetime-local`——L23 ⑥ 已弃用改自绘月历 WhenPicker，内部矛盾。
18. inbox-tasks.md:23 ⑫ 操作行「手动排期/智能安排/删除/展开」四钮——InboxPanel.tsx:635-703 现为确认排期/确认改期/改时间/智能安排/删除（L49 ② 显式确认）。
19. quick-add.md:8「@ 时间面板固定七选项」——QuickAdd.tsx:27-39 现为 10 项。
20. quick-add.md:7「钟点有效区间 [8:00,22:00)」——syntax.ts:15,229 DEFAULT_BOUNDS 设置驱动。

## H 候选（汇总）
| 规则 | 检查形态 | 难度 | 值得 |
|---|---|---|---|
| memo 面板 props 引用稳定 | eslint-plugin-react `react/jsx-no-bind` 限定 8 个 memo 组件（overrides），或自写规则禁内联对象/箭头 props | 中 | 是（main-layout.md:6 自述「无机器护栏」） |
| 合成事件 isComposing 必须经 nativeEvent | ESLint 自定义规则：.tsx 内 `X.isComposing` 且 X≠`nativeEvent` 报错 | 易 | 是（运行时静默失效，tsc 不报） |
| Enter/Esc 处理器必须带 IME 守卫 | ESLint 规则（AST）：JSX onKeyDown/keyup 及 addEventListener("keydown") 回调含 `key === "Enter"/"Escape"` 判定须含 isComposing | 中 | 是，但例外多（main-layout.md:12 四类例外）需 allowlist 注释 |
| 新可交互元素补 :focus-visible | 脚本扫 CSS：含 :hover 的 button/a/input/[role] 选择器须有同选择器 :focus-visible（或类名属 tokens 族允许清单） | 中 | 是（规则副本 20+ 文件，纯文字易漏） |
| 新滚动容器照 4px 细滚动条 | 脚本扫 CSS：声明 overflow(-y):auto/scroll 的选择器须有 ::-webkit-scrollbar + scrollbar-width:thin 对 | 中 | 是（先统一 4/5px 口径） |
| 文本输入/按钮挂 tokens.css 全局族 | ESLint 限制 `<input>`/`<textarea>`/`<button>` 只能经 SetInput/SetTextarea 等族组件或族类名（允许清单文件） | 中（组件 CSS 复制盒视觉抓不到） | 是；CSS 盒视觉重复扫描（难，误报高）不值得 |
| 卡片唯一盒子约束 | vitest 读 ScheduleCanvas.css：声明盒属性（border/padding/background/border-radius）的 `.timeline-event*` 规则须在 `.card, .suggestion` 共享选择器或登记变体（.suggestion/.allday）内 | 中 | 是（用户明确要求的设计约束） |
| backdrop-filter 禁挂面清单 | 脚本扫 CSS：.schedule/.schedule-detail/.inbox/.inbox-todo/.sidebar/.settings-dialog/.settings-card/.model-card 本体禁声明 backdrop-filter/filter（::before 允许） | 易 | 是（功能破坏级） |
| 骨架 CSS 先于页面 css import | 脚本校验 TSX/CSS 入口 import 顺序（settings-skeleton/data-skeleton 在页面 css 前） | 易 | 是 |
| lucide 图标 strokeWidth={2} | ESLint 自定义规则 / 脚本：lucide-react 元素缺 strokeWidth={2} | 易 | 边际（纯视觉一致性），可做 |
| 议程/日历键盘可达（role=button、Enter 开浮层、j/k 列表流） | Playwright（verify-clara recipe）Tab/按键断言 | 中 | 是（a11y 回归） |
| 「显示过滤、计算全量」 | vitest：occurrencesOn/allOccurrencesOn/dayLoadTone 在 calendarFilter 下分别断言 | 中（需导出纯函数） | 是（用户修订的语义红线） |
