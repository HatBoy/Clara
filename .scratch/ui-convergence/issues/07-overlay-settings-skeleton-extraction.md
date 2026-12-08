# 07: 弹层与设置页骨架共享抽取

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 把靠跨页隐式 import 复用的两套骨架抽取为显式共享样式：数据接入弹窗骨架体系（被统一搜索弹层、聊天通讯设置跨页引入）与设置分页页面骨架（被七个设置分页引入）。消费方 import 链显式化，依赖关系可查。类名与视觉零变化，仅 CSS 文件组织变化；级联顺序等价（消费入口引入顺序保持等价）。

**Blocked by:** 06

**Status:** done（自动侧与审查处置闭环 2026-12-08；**人工侧待用户真机验收后放行批 3+ 依赖页序**。批报告见下方）

- [x] 涉及页面（统一搜索、数据接入弹窗、聊天通讯设置、各设置分页）视觉零变化——自动侧：98+38 条规则逐选择器等价比对 + HEAD/工作树弹窗 computed 探针逐字节一致 + 38 项运行态断言全绿；**人工侧：待用户真机验收（验收点：设置中心各分页、Ctrl+K 统一搜索、数据接入配置模态、聊天通讯卡）**
- [x] 跨页 import 隐式依赖清零（共享关系显式可查）——GeneralSettings.css / DataSettings.css 仅剩自身 import；另清三个未登记白嫖方（ModelSettings / AiUsageCard / BulkScheduleModal）
- [x] 静态门全绿；commit（refactor + chore(format) + test 三笔，照票 06 先例 + 审查修复拆分）

## 批报告（2026-12-08）

### 改了什么

**两个新共享骨架文件 + 一个归位页面文件（规则逐字迁移，类名与声明零变化）：**

| 新文件 | 迁自 | 内容 |
|---|---|---|
| `src/styles/data-skeleton.css` | DataSettings.css | data-grid / data-card 体系（含 .disabled、card-col、row-actions、> .data-btn 钉底）/ data-icon 基座 / data-pill 三色 / data-key-badge 全家 / data-modal 弹窗族（overlay / 本体 / frost ::before / head / title / close / body + 滚动条） |
| `src/styles/settings-skeleton.css` | GeneralSettings.css | settings-body + 滚动条 / settings-page-head/-title/-sub / settings-group(-title) / settings-card / settings-row 全家 / settings-action-btn / settings-action-hint(.ok/.bad) |
| `src/components/settings/PersonalizeSettings.css` | GeneralSettings.css | personalize-custom-* / personalize-philo-* / philo-*（个性化页寄居类归位自有文件） |

**消费方 import 显式化（14 个文件）：**
- 跨页 import 替换：SearchModal（DataSettings.css→data-skeleton）、ChatCommSettings（双骨架）、About/Agent/Jobs/Memory/Shortcut/Sync/Personalize 七分页（GeneralSettings.css→settings-skeleton）
- 白嫖方补显式 import（此前靠兄弟页面恰好加载，未在任何票面登记）：**ModelSettings**（整页 settings-* 骨架零 import 白嫖）、**AiUsageCard**（settings-card/row-name 经父页 AgentSettings 白嫖）、**BulkScheduleModal**（data-modal 骨架经 FormModal 模块链白嫖）
- 宿主自持：GeneralSettings / DataSettings 各加骨架 import
- 头注释勘正 9 处（含 McpServerForm.css 陈旧指针——.data-btn 实在 tokens.css 按钮族，非 DataSettings.css）

### 级联顺序等价论证（票面硬约束）

1. **唯一同特异度同元素覆写对**：`.data-modal`（骨架）↔ `.search-modal`（SearchModal.css，width/max-height/padding）——SearchModal.tsx 原位替换 import（第 20 行），骨架仍先于 SearchModal.css 注册，抽查断言「宽 560px 胜出」实证
2. **页面覆写全部高特异度后代选择器**（顺序无关）：.about-backup-row .settings-row-control / .model-form-adv .settings-row / .sync-hint-row .settings-action-hint / .data-card-col .chatcomm-desc-one / .data-icon.chatcomm-*——抽查断言 sync-hint 放宽限宽仍生效
3. **tokens.css 属性面零重叠**：按钮族 .data-btn 不设 flex/width/white-space，与骨架子选择器规则（.data-row-actions .data-btn 等）无冲突面
4. 全局唯一位置变化：DataSettings.css（残部）注册点从「SearchModal 首引」后移到「FormModal 模块链首评估」——残部选择器与 SearchModal.css / BulkScheduleModal.css 零交集（grep 实证）

### 验证结果

- **规则等价比对**：旧两文件 vs 新文件并集，逐选择器声明比对——DataSettings 体系 98/98、GeneralSettings 体系 38/38 全等价（含空白归一）
- **HEAD/工作树 computed 探针**：搜索弹层与 FormModal 的 width/border/radius/bg/shadow/isolation 及通用偏好卡壳逐字节一致（headless DPR1 下 1.5px 边框 computed 报 1px，两侧同值非回归）
- **运行态抽查** `skeleton-csscheck.mjs`：38/38 全绿零页面错误——11 个设置分页逐页断骨架节奏、FormModal 弹窗族、Ctrl+K 搜索双入口、聊天通讯卡片骨架、个性化寄居类归位、暗色双样本、覆写胜出证据
- **静态门**：tsc --noEmit 零错、eslint --max-warnings 0 全绿

### 灰区与登记（第六条起新增）

1. **票面「七个设置分页」实为八个消费方**（About/Agent/Jobs/Memory/Personalize/Shortcut/Sync/ChatComm）+ 两个白嫖方（Model/AiUsageCard）——盘点口径以实际 import 链为准，全部显式化
2. **`.data-btn` 不属本票抽取**：已在 tokens.css 按钮族单源（票 06 前状态），仅勘正陈旧指针注释
3. **品牌色留在 DataSettings.css**：.data-icon.notion 等仅数据接入页消费，非跨页共享件
4. **其余跨页 import 非本票范围**（控件级显式复用，注释齐全）：ModelSettings/SyncSettings→AboutSettings.css（.about-link/行内清除）、ChatCommSettings→McpServerForm.css（mcp-input）、DataSourcePanel→InboxPanel.css（待办卡盒）、McpTemplateForm→McpServerForm.css——留待后续票（图表类归票 08；其余若要收编另立票）
5. **BulkScheduleModal 抽查不可达**：AI 工作流触发（无 LLM 隔离环境不可达），不进断言清单；其骨架与 FormModal 同源，等价性由 98 条规则比对覆盖——不称「逐面断言」
6. **既有后端怪癖确诊（非本批回归，HEAD 复现）**：访问数据接入页后，`/api/integrations/key`（StrictMode 双发的那份）与 `/api/mcp/local-folder` 在后端挂起不归 → 浏览器 HTTP/1.1 每源 6 连接上限被吃满（2 条 SSE + 挂死请求）→ 其后所有 fetch 排队饿死（切聊天通讯页渲染 null、页面内 fetch /api/health 5s 超时）。与票 06 登记的「二访 /api/models 二次挂起」同族。**影响真机用户的可能性存疑**（需多个标签页/异常并发），建议另立后端票排查 uvicorn 请求挂起根因；本批脚本以页序规避开（聊天通讯先于数据接入）

## 双轴审查与处置（2026-12-08，review 于 4fb77db..HEAD 双提交版）

- **Standards 轴**：① 模块文档未更新【修】——docs/settings.md 个性化段「复用 GeneralSettings.css」指针勘正 + 共享骨架登记，main-layout.md 样式体系节登记两共享文件；② 抽查假绿通道指控【复核为误报】——bottomHint 兜底分支恒渲染 hint（首轮全绿 detail="none" 实证断言已执行），但暴露写法留 null 豁免口，**已收紧为 null 即红**（票 06 封堵先例对齐）；③ 格式化混入 refactor 笔【修】——auto-format 钩子（项目无本地 prettier，走 npx）对每次 Write/Edit 的 tsx/css 自动规范化，首笔 1709+/938− 中约六成是格式化噪音；**重组提交**：语义重放（node 字符串替换绕开钩子，27 处替换逐处命中断言）+ 终审（重放文件经 prettier 格式化后与原提交逐字节相等 24/25，唯一差异为 data-skeleton.css 手工单行 repeat 注释形态）→ 现为 refactor 618+/572−（纯语义）+ chore(format) 1091+/366−（纯规范化，逐文件校验 工作树=prettier(HEAD)）两笔，重组后静态门 + 38 项断言全绿复跑。审查中「AiUsageCard 补 key」指控经查不实（key 一直在，Prettier 移位误读）。
- **Spec 轴**：判定忠实实现（98/38 等价复算一致、import 原位实证、token 级比对证 tsx 零逻辑变化、38 项宣称属实）。① checkbox 勾选与「待人工验收」自述矛盾【修】——状态行改两段式（自动侧闭环 / 人工侧待验收并列验收点）；② PersonalizeSettings.css 归位与三白嫖方补 import 判定合理非 creep；③ ModelSettings.css 一处 `var( --accent-border )` 空白变化系 Prettier 副作用——现随格式化笔归位（语义等价）。
- **审查后提交序列**：4a2100f refactor（纯语义）→ 6dce7bd chore(format)（纯规范化）→ test 笔（脚本断言收紧 + 本报告）。

