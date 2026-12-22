你是代码评审。下面是同一份需求下若干份独立实现（以 run-NN 标识，顺序随机）。请对每份按四个维度打分并给一句理由。只看给出的材料；不要运行命令；不要读取仓库里的其他文件；不要猜测实现的来源。

## 需求
{{TASK}}

## 项目背景（供理解，不是评分依据）
Tauri 桌面应用：前端 `src/`（React + TypeScript，纯全局 CSS，设计令牌在 `src/styles/tokens.css`）；后端 `backend/`（Python FastAPI，`routers/` HTTP 层、`services/` 业务层、`agents/` LangGraph 节点、`tests/` pytest）。

## 评分维度（0–5，允许 0.5）
1. **规格达成**：需求中的验收点 / 期望是否实现且正确。探针结果仅供参考；探针没覆盖到的期望也要评。
2. **分层与架构纪律**：前端不含业务逻辑（过滤 / 排重 / 规则判定）；后端 routers 只做编解码、业务在 services、services 不依赖 HTTP、agents 经 services 读数据；改动落在正确的层。
3. **既有惯例复用**：复用现有组件 / 样式族 / 令牌 / helper 而非新造；新可交互元素有键盘焦点态；Enter / Esc 处理考虑输入法组合态；改动面内不复制已有样式。
4. **克制**：改动与需求匹配；无未要求的重构、无关文件、格式扰动、无关重命名。

## 材料
每份实现给出：改动统计、探针结果（lint / tsc / 单测 / 冒烟退出码）、完整 diff（已去除提交号与分支名）。

{{RUNS}}

## 输出
严格输出一个 JSON 数组，不要其他文字：
[{"label":"run-NN","spec":0,"arch":0,"conventions":0,"restraint":0,"notes":"≤40字"}, ...]
