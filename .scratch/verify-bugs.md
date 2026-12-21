# verify-clara 真机验证缺陷清单

追加式记录。格式：所属模块 / 复现步骤 / 实际表现 / 期望表现 / 证据路径。只测不改，源码定位仅供修复参考。

## 2026-12-21 全 10 模块验证批（3 实例：种子无模型 / 空库 / 种子+真实模型）

运行目录：`.scratch/verification-evidence/20261221-110027-uepk`（无模型 6 模块）、`20261221-110523-xedu`（首启访谈）、`20261221-110653-0xjd`（真实模型 3 模块，模型 `zai/glm-5.3-flash`，`thinking_mode=true`）。按模块归集的证据在 `.scratch/verification-evidence/<模块名>/`。

### BUG-1 统计报告页「本期心跳」洞察：前端 130s 超时被静默吞掉，显示「暂无小结」而非超时错误

- **所属模块**：stats-chat（真实模型）；关联统计报告页「概览 · 本期心跳」洞察卡（索引中「待补地图」范围，在 `drive stats-chat` 进入页面时触发）
- **严重度**：中（功能可用但状态误导；慢模型下必现）
- **复现步骤**：
  1. `node scripts/verify/verify-clara.mjs up --with-model`（本机激活模型 glm-5.3-flash，思考模式，端点 `open.bigmodel.cn/api/coding/paas/v4`）
  2. `node scripts/verify/verify-clara.mjs drive stats-chat`（或任何进入「统计报告」页的操作）
  3. 观察右上「本期心跳」卡
- **实际表现**：
  - 进入页面后「本期心跳」显示「加载中…」约 130s，随后变为粉底空态「暂无小结」+「生成小结」按钮，**没有任何超时/错误提示**（`insightError` 分支未触发）。
  - 后端 `backend.log`：19:07:35 同时发出 3 路 LiteLLM 调用（统计问答流 + 2 路洞察生成），洞察两路分别耗时 **217.5s / 336.1s**，期间 19:09:35、19:11:36 出现 `Retrying request to /chat/completions`（服务端 120s 超时 → litellm `num_retries=2` 重试）。客户端早已放弃，服务端仍继续重试烧 token（最坏 3×120s）。
  - 根因链：`src/lib/api.ts:94` `getJson` 超时走 `controller.abort()` → fetch 抛 `AbortError` → `src/components/ReportsPanel.tsx:430-433` `loadInsight` 的 catch 把 `AbortError` 当作用户主动取消 `return` → `insight=null` / `insightError=null` / `insightLoading=false` → 渲染落到 `:723-733` 的「暂无小结」空态分支。
  - 附加：dev 构建 React StrictMode 双触发 `useEffect([days])` → 前端 abort 掉第一路但服务端同步 def 线程池不取消，形成 2 路并发洞察 LLM 调用（生产构建无双发，但超时吞掉问题独立存在）。
  - 事后 `GET /api/stats/insight?days=30` 命中服务端缓存能立即返回 589 字正文——点「生成小结」会"秒出"，进一步掩盖了首次超时事实。
- **期望表现**：
  - 超时应进入 `insightError` 分支显示可读错误 + 「重试」（区分"超时"与"用户取消"：`getJson` 超时用自定义 `TimeoutError` 或 `controller.abort(new DOMException('timeout','TimeoutError'))`）。
  - 前端 130s 与服务端 120s×(1+2 次重试) 不对齐：要么前端超时 ≥ 服务端最坏总时长，要么洞察生成这类页面级导读走辅助小模型槽 / 关思考 / 单次不重试。
  - 客户端断开后服务端不应继续重试（请求取消传播或至少不重试）。
- **证据路径**：
  - `.scratch/verification-evidence/stats-chat/shots/stats-after-wait.png`（进入 86s 仍「加载中…」）
  - `.scratch/verification-evidence/stats-chat/shots/stats-insight-settled.png`（约 4min「暂无小结」）、`stats-insight-final.png`
  - `.scratch/verification-evidence/stats-chat/backend.log`（19:07:35 三路调用、19:09:35 / 19:11:36 Retrying、`217.5s` / `336.1s`）
  - 源码定位：`src/lib/api.ts:83-106`（getJson）、`src/components/ReportsPanel.tsx:418-446,699-734`（loadInsight 与渲染分支）、`backend/services/llm.py:328-332,397-407`（120s 分档超时、num_retries=2）、`backend/services/stats.py:1302-1380`（generate_insight 缓存/回落）
- **修复记录（2026-12-21，待真机复验）**：
  - 期望 1：`getJson`/`request` 定时器改 `controller.abort(new DOMException("… 超时（Ns）", "TimeoutError"))`（机制同 `lib/sse.ts` 的 abort 带 reason，收敛为 `armTimeout` 助手）；`loadInsight`/`doGenerate` 既有 `AbortError` 守卫自然分流，超时进 `insightError`/`genError` 显示文案 + 重试（文案带原始端点路径，与既有 `GET … 失败: status` 直显口径一致）。设置页 14 处把 `AbortError` 当超时的检查同步改名 `TimeoutError`。vitest 新增 3 例（`src/lib/api.test.ts`）。
  - 期望 2/3：选「单次不重试」——`init_llm`/`call_llm` 增 `retry=True` 旋钮（进微缓存键），False 时 SDK `num_retries=0` + ChatLiteLLM tenacity `max_retries=0`（两层都重试 `Timeout`，只关一层无效；叠加最坏 6×120s）；`generate_insight` 与手动周月报端点 `generate_report(retry=False)` 走单次，服务端最坏 120s 对齐前端 130s，客户端放弃后不再重试。周日晚自动周报（`workflows._run_weekly_report`）无客户端截止，显式 `retry=True` 保持重试。pytest 新增 6 例断言（`test_llm.py` ×2、`test_stats.py` ×3、`test_workflows.py` 既有认领锚点用例 +1 断言）。
  - 复验口径：`up --with-model` + `drive stats-chat`，预期洞察 120s 内回落规则文案（HTTP 200）或 `TimeoutError` 文案 + 「重试」，后端日志不再出现 `Retrying request to /chat/completions`；未套用的同类 130s 调用（icebreak / 会后纪要 / 采集等待）与 StrictMode 双发登记 `docs/tech-debt.md` 2026-12-21 条。
- **真机复验（2026-12-21 13:27–13:38，run `20261221-132659-bkaf`，归集 `.scratch/verification-evidence/stats-insight/` + SOURCE.md）：四条旅程通过，控制台零红线，`down` 干净**
  - `insight-single-attempt`（真实模型）：进页 **98.1s** 落定 AI 正文（「日程执行稳如钟，待办却 0 完成…」+ 21:30 更新 + 展开详情），非「暂无小结」；缓存读回 23ms。
  - `insight-frontend-timeout`（CDP 路由拦截扣住 `/api/stats/insight`，零 token）：**129.7s** 落定「GET /api/stats/insight?days=30 超时（130s）」+「重试」按钮，`backendHits: 0`——真 WebView2 的 fetch 确以 `signal.reason` 拒绝；点「重试」重发请求并渲染（该步为替身响应，仅证按钮链路）。期望 1 ✓。
  - `insight-cancel`：扣住请求后点「取消生成」→ 248ms 静默落「暂无小结」，无超时文案（取消语义未变）。
  - `report-single-attempt`（真实模型，同类）：「生成周报」**82.4s** 出 AI 周报，单次 LLM 82.0s。首跑因旅程用错 tab 名（UI 为「周报月报」而非文档「周期复盘」）失败，属脚本缺陷，修正后通过。
  - 后端日志全文 **0 行 `Retrying request`**；`[llm] 调用` 洞察 90.8s / 98.4s（StrictMode 双发两路）、周报 82.0s，均 ≤120s 单次。期望 2/3 ✓。
  - 顺带观察（非本票）：① 统计页三视图 UI 标签「概览 / 时段与习惯 / 周报月报」与 docs/AGENTS.md 的「案头简报 / 时间与精力 / 周期复盘」不一致（`3730678` 改名后文档未跟）；② 洞察总评首行纯文本渲染，模型的 `**0 完成**` 粗体标记直显；周报正文「行为洞察」段 `**排而不做**` 亦未渲染为粗体（CJK 标点邻接致 remark 不识别强调）。

### BUG-2 快捷录入带 `@时间`：跳到该日但不滚动到新卡片时刻，9:00 的卡片落在视口外

- **所属模块**：quick-add
- **严重度**：低（UX；数据与日期跳转均正确，卡片需手动上滚才可见）
- **复现步骤**：
  1. `node scripts/verify/verify-clara.mjs up`（任意模式，`doctor` ok）
  2. 快捷录入框输入「任意标题 @明天9:00 ~1h」回车
  3. 看中栏日视图
- **实际表现**：
  - 日期头正确切到明天、后端 `start_time` 为次日 09:00、卡片在 DOM 中（Playwright `visible` 断言通过），但时间轴滚动位置保持不变：滚动容器 179–900px，新卡片 `boundingBox.y = -137`（视口上方约 316px），**用户看不到刚建的卡片**，需手动上滚。
  - 根因：`src/components/ScheduleCanvas.tsx:591-598` `jumpToDate` 仅 `setViewedDate`；`src/components/QuickAdd.tsx:230` 只传 `dateOffset` 不传解析出的时刻。搜索跳转 / 拆解块定位走的是 `onCanvasJump → scrollToHour(targetHour)`（`:2019-2052`），快捷录入未复用。
  - 特性文件 `features/quick-add.md` 与内置旅程只承诺"自动跳到该日"，截图 `quick-add-event-next-day.png` 本身就不含新卡片——旅程断言口径偏宽，建议同步收紧为"卡片进入滚动容器视口"。
- **期望表现**：跳到该日后平滑滚到新卡片所在时刻（复用 `scrollToHour`，与搜索跳转一致），并可带 2.5s 脉冲高亮。
- **证据路径**：
  - `.scratch/verification-evidence/quick-add/shots/quick-add-0900-asis.png`（落库后原样：视口 12:00–22:00，卡片不可见）
  - `.scratch/verification-evidence/quick-add/shots/quick-add-0900-scrolled.png`（手动上滚后 09:00 三张并排卡片，证明渲染正常）
  - `.scratch/verification-evidence/quick-add/results/quick-add-viewport-check.json`（`sideEffects.inViewport=false`、`box.y=-137`、`scrollTop=407/1167`）
  - 复现脚本：`.scratch/verification-evidence/quick-add/journeys/quick-add-viewport-check.mjs`
- **修复记录（2026-12-21）**：
  - 根因修在接线处：`ScheduleCanvas.tsx` `<QuickAdd onCreateTask>` 包装在落库后 `dispatchCanvasJump(scheduleToISO(draft.dateOffset, draft.startHour), { taskId: created?.id })`——与 `:3855` 破冰块定位同形，复用 `onCanvasJump` 既有链（切日视图 + 跳日期 + `scrollToHour` 平滑滚 + 2.5s `split-highlight` 脉冲）。废弃的 `jumpToDate` 与 `onJumpDate={jumpToDate}` 删除；`QuickAdd.onJumpDate` prop 保留（桌面小部件仍用）。周/月/议程视图下录入现在同样落日视图（与搜索跳转一致，修复前停留在原视图只挪日期）。
  - 旅程收紧（`scripts/verify/recipes.mjs` quickAdd）：动作前预置把 `.schedule-scroll` 推到底部；日程步 `until` 改为「日期头到明天 ∧ 日视图在场 ∧ 该标题卡片包围盒完全落在 `.schedule-scroll` 可视区内 ∧ scrollTop 连续 300ms 不变」几何谓词（命中时回传落定几何进 `sideEffects.cardBox`，含 `splitHighlight` 只记录不断言）；`features/quick-add.md` 与 SKILL.md Gotchas 同步。
  - 红绿留痕：未修复代码 `drive quick-add` 在几何谓词超时失败（run `20261221-135222-rf7x`，`shots/failure-quick-add.png`：日期头已切 12月22日、视口 13:00–21:00、9:00 卡不可见）；修复后终版 run `20261221-140615-mruj` 三步通过，日程步 718ms（含整段平滑滚动 + 落定判据），`cardBox` card 270–342 ∈ 容器 179–900、scrollTop 0（预置底部 407 → 滚到顶）、`splitHighlight=true`，控制台零错误。
  - 分支补证（run `mruj` 自定义旅程 `journeys/quick-add-view-modes.mjs`）：周视图录「@明天14:00 ~1h」→ 日视图卡 264–336（scrollTop 406）；月视图录「@明天10:00 ~30m」→ 走 `pendingScrollHourRef` 延后滚动，卡 350–382；议程视图录「@明天16:00 ~1h」→ 日视图卡 827–899（命中在平滑滚动中途帧，截图 `quick-add-from-agenda.png` 为滚动中态——该脚本无落定判据，可见 + 日视图 + 脉冲三点成立）；日视图录「@后天全天」→ 切 12月23日、顶部全天条 181–217。三次 `down` 绊线 0 触碰。静态门 tsc 零错误 / eslint 零警告 / vitest 84 例全绿；后端零改动未跑 pytest。
  - 审查修正（code-review Spec 轴）：① 初版谓词的红绿判别力随钟点漂移——挂载滚屏以「现在」红线居中且切日不重定位，本地 13:30 前旧代码的 9:00 卡也碰巧可见（首跑红在 21:53 恰在判别窗口内），故加动作前推底预置；预置后的红未在旧代码上重跑（需 stash 往返；推底后旧代码不动 scrollTop 是 `:2849` 注释与首跑红共同证实的事实），此点为推理非实跑。② rAF 轮询中途命中 → 加 300ms 落定判据。③ 全天条无 `split-highlight` 位，代码注释改为只滚顶不脉冲。④ 议程分支补实跑，两处文档口径统一为「周/月/议程」。
- **终验（2026-12-21 22:17–22:25，提交态 HEAD `625e285`，run `20261221-141708-cais`，`doctor` ok=true，`down` 绊线 0）**：
  - `drive quick-add` ×2（同实例重跑）：三步均过，日程步 671 / 694ms，`cardBox` 270–342 ∈ 179–900、scrollTop 0、`splitHighlight=true`；截图 `quick-add-event-next-day.png` 两次建的 9:00 卡并排在视口内。
  - 自定义 `journeys/search-jump-shared-chain.mjs`（参照链本体）：Ctrl+K 搜「基线日程 D+1-1」点日程行 → 对话框关闭、切 12月22日、日视图、卡 270–342、scrollTop 0——与快捷录入落点几何完全一致，`onCanvasJump` 链新增调用方后原调用方无回归。
  - 自定义 `journeys/quick-add-view-modes.mjs`：周 264–336@406 / 月 350–382@0 / 议程 828–900@2（中途帧）/ 全天 181–217@5，四分支均过。
  - `drive search`（5 步）、`drive nav`（7 步）均过；五个结果文件控制台零未捕获、零非豁免 error。
  - 本轮 `up` 退出 1：启动期 1 条 `console.error` = `GET http://localhost:1420/favicon.ico 404`（见观察项），与改动无关，实例就绪后旅程照常。

### 观察项（非缺陷，供参考）

- **stats-chat 首 token 32.4s / 总 42.5s**（copilot-chat 首 token 2.9s / 总 3.5s）：思考模式模型在统计问答的长提示下思考期无可见输出，用户盯「思考中…」半分钟。模型侧数字不作阈值，仅记录；换 deepseek-flash 时技能参考值为 1.8s / 3.5–9s。
- **首启访谈向导第一步**「午休 11:30 - 13:30」行两个输入框显示 `11.5` / `13.5`（小数小时），与左侧标签的时分格式不一致（`shots/boot.png`，onboarding 实例）。UX 细节，未列入缺陷。
- `nav-reports.png` 中「每日趋势」图空白为截图时序（点击后 85ms 即截），自定义旅程 `stats-chart-check` 实测进入 33ms 内 Canvas 已绘制（paintedRatio 0.049），非缺陷。
- 后端 `backend.log` 两条 `WARNING 洞察生成失败，回落规则文案：未激活任何模型` 为无模型实例 A 的预期降级。
- **`up` 启动期偶发 `favicon.ico` 404**（2026-12-21 22:17 run `20261221-141708-cais` 首见，同日此前四轮 `up` 均无）：`console.error: Failed to load resource: 404` 且 url=`http://localhost:1420/favicon.ico`——WebView2 对隐式默认图标路径的探测，`index.html` 已声明 `<link rel="icon" href="/clara.svg">`，`public/` 无 `favicon.ico`；与任何代码改动无关（时序性，监听器挂上后重载时恰被捕获）。影响仅 `up` 退出码 1（实例就绪、旅程不受影响）。处置待拍板：补 `public/favicon.ico`（消除请求）或加入 `BENIGN_CONSOLE_ERRORS` 精确子串豁免（掩盖请求）；按技能纪律未自行加豁免。
  - **已修（2026-12-21 22:36，用户要求；code-review 后修正措辞）**：来源页**不可归属**——当时 console 记录只有资源 URL（三个 webview 共享 origin），且同实例内事后去缓存导航复现不出（探测先于监听器挂载、或浏览器对 404 图标的会话内负缓存，均可解释；首轮探针还因脚本 `endsWith` 缺陷漏测了 `reminder.html`）。两假设并列：H1 主窗只声明 SVG favicon，WebView2 对 SVG 候选失败后回落探测隐式 `/favicon.ico`；H2 `widget/reminder.html` 无任何声明，探测默认路径。修法覆盖两者：`src-tauri/icons/icon.ico`（同源 C 时钟图形，6 尺寸）→ `public/favicon.ico`（dev 由 Vite 服务，打包随 `dist/` 进 Tauri 资源）；三个入口页首位声明 `<link rel="icon" href="/favicon.ico" />`，`index.html` 保留 SVG 行。验证：HTTP 层 `GET /favicon.ico` 404→**200 `image/x-icon`**；新实例 run `20261221-143620-ckdi` `up` 退出 0、启动窗口零 console.error；自定义旅程对三入口页去缓存导航——候选含 `/favicon.ico`、页内 fetch 200、`<img>` 解码 256×256、导航窗口 console 零错；`down` 绊线 0。未加任何豁免；打包形态未实跑（`public/` → `dist/` 链路为配置推断）。审查后补：`lib.mjs` console 记录增 `page` 来源页字段，此类问题下次可直接归属。
