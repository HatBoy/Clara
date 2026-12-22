# C0-AGENTS 盘点（常驻文件，24,026 字节，git 跟踪）

> 由主会话逐条盘点。字节按行区间实测（node 脚本）。分类码同总表：D1 复述代码 / D2 已有机器强制 / D3 历史叙事 / D4 重复模板 / D5 过时矛盾 / H 可转硬约束 / K 须保留为文字。

| # | 位置(行) | 原文摘要(≤25字) | 分类 | 依据/证据 | 建议动作 | 字节 |
|---|---|---|---|---|---|---|
| 1 | L3 | 唯一规则源自述；模块细节在 docs；历史在 tech-debt | K+D3 | 「历史批次归档在 tech-debt.md」是指针；其余是文件自述 | 压成 1 句 | 461→150 |
| 2 | L5–10 | 项目概述：双进程 + 技术栈清单 | D1+D4 | 技术栈可读自 package.json / src-tauri/Cargo.toml / backend 依赖；职责分派与 L16–19 重复 | 删，仅留 1 句定位 | 473→80 |
| 3 | L12–14 | 物理边界原则 + IPC 开销理由 | K | 设计理由不可从代码推出 | 保留 1 句 | ~250 |
| 4 | L16–19 | 各层职责红线（React 无业务逻辑 / Rust 不读写 SQLite / Python 收敛） | K+H | Rust↔SQLite：H（Cargo.toml/Cargo.lock 扫描 rusqlite/sqlx/diesel）；前端不做业务逻辑：K（不可机械判定） | 精简保留 + 新增测试 | ~420 |
| 5 | L21–24 | REST + SSE 不用 WebSocket + 理由 | K+H | H：backend 依赖无 websocket、无 `@app.websocket`；理由 K | 1 句 + 测试 | 216→120 |
| 6 | L28 | routers 只做编解码，业务下沉 services | H | AST：routers 禁 `db.commit/add/delete/flush/execute/query`、禁 sqlalchemy 查询构造；**现状违规 backend/routers/sync.py:92（db.commit）** | 转测试（顺带修 sync.py）后删 | ~110 |
| 7 | L29 | ORM 与契约分离，禁 router 直接返回 ORM | H | AST：router 函数 `return <Name>` 须装饰器带 `response_model`（现 6 处均带：ai_coach:255/333、mcp_servers:100、projects:47、tasks:116/135） | 转测试后删 | ~90 |
| 8 | L30 | agents 节点经 services 读数据，禁重写查询 | H(棘轮) | AST：agents/ 禁 import routers、禁 sqlalchemy 查询构造；**现状违规 agents/arbiter.py:33,78、graph.py:265,347、reflection.py:288–474、scheduler/profiler.py:688**——纯文字规则既未强制也未被遵守 | 转测试（允许清单棘轮）后删 | ~120 |
| 9 | L31 | SQLite 路径落用户数据目录 + onefile 原因 | K + D2? | 「onefile」已过时（build_backend.py:329 为 --onedir）；路径约束是否已有测试待核（test_config*/test_database*） | 核实后：路径→测试，原因→1 句 | ~200 |
| 10 | L32 | 技术选型 SQLAlchemy 2.0 + Pydantic v2，不用 SQLModel | D1+H | 依赖可读自 requirements；「不用 SQLModel」3 行测试 | 并入架构测试后删 | ~100 |
| 11 | L34–57 | 后端目录架构树（services/routers/agents 清单） | D1+D5 | `ls backend` 即得；子图节点名单易过时；L56「1888 例基线」过时——实测 `pytest --collect-only` 2027 例 | 删除 | 1808 |
| 12 | L61–69 | 两终端启动命令 | K | 运维必需 | 保留 | ~330 |
| 13 | L71 | dev 库路径 / 零灌入（用户拍板）/ gen_test_data.py / 勿删 config_snapshot | K | 运维 + 策略守卫；日期前缀是叙事 | 压缩保留 | 668→340 |
| 14 | L75–79 | 验证命令清单 | K | 必需；**缺 vitest（src/lib/*.test.ts 91 例，package.json 无 test 脚本）** | 保留 + 补 `npm run test` | ~400 |
| 15 | L80 | verify-clara 技能 up/doctor/drive/down 说明 | K 指针 | 机制细节在 SKILL.md（按需加载） | 压成 1 句 | 646→100 |
| 16 | L81 | 禁止主动运行 build / build:all | K | 策略守卫 | 保留 | ~90 |
| 17 | L83–87 | 打包命令 build:all | K | 仅人工触发时需要 | 保留 | ~200 |
| 18 | L86 注释 | 「PyInstaller 编 sidecar → src-tauri/bin/」 | D5 | 实际 --onedir → src-tauri/resources/backend/（build_backend.py:390–398） | 修正 | — |
| 19 | L89 | 产物路径 / 版本单源 / 红线 build:backend 顺序 | D1+D2 | 路径可读自 tauri.conf.json；顺序由 `build:all` 脚本串联结构强制 | 删 | ~300 |
| 20 | L93–94 | Git：禁擅自 push；status 检查；Conventional Commits | K | 策略（跨工具文件，不可只依赖用户全局规则） | 压缩保留 | 299→200 |
| 21 | L98 | perf:baseline 四场景/产物/假流口径/跨日漂移 | D1+D3→K(运维) | 命令在 package.json；口径应落 scripts/perf 脚本头；跨日漂移是跑测坑 | 根文件删除；核对脚本头是否已有 | 626 |
| 22 | L99 前半 | ui-convergence 状态（16/16 闭环、人工侧待验收） | D3 | 状态叙事；「待用户集中执行」属下一步事项 | 删（事项移 .scratch/tech-debt） | ~500 |
| 23 | L99 硬纪律① | lint + tsc 双静态门 | D2 | 命令已在验证清单；是否跑是行为而非可 lint 的规则 | 删 | ~60 |
| 24 | L99 硬纪律② | 新按钮/输入挂 tokens.css 全局族 | K | 设计选择，不可机械判定 | 保留 1 句 | ~90 |
| 25 | L99 硬纪律③ | 新可交互元素补 :focus-visible | H(运行时探针)/K | 静态不可判定；Playwright 探针可判「焦点元素 computed outline-style 是否为 UA 默认 auto」 | 探针落地前保留 | ~80 |
| 26 | L99 硬纪律④ | Enter/Esc 处理器补 isComposing 守卫（经 nativeEvent） | H | ESLint 自定义规则可判：合成处理器须含 `nativeEvent.isComposing` 且禁 `e.isComposing`；原生监听须含 `isComposing` | 转 ESLint 规则后删 | ~130 |
| 27 | L99 硬纪律⑤ | 纵向滚动容器 5px 细滚动条 + Firefox 兜底 | H(运行时探针)/K | 探针可判「可滚动元素 ::-webkit-scrollbar 宽 >5px」；**注意 main-layout.md 写 4px**（C5 核实） | 探针落地前保留 | ~90 |
| 28 | L99 末 | 「纯全局 CSS 无 mixin，规则副本散落是常态」 | K | 架构常态说明（防止误判为债） | 保留半句 | ~60 |
| 29 | L99 末 | Windows npm 脚本 conda PATH 须 POSIX 形式 | K | 环境特定坑，不可从代码推出 | 保留 1 句 | ~150 |
| 30 | L100 | 自起后端必传 CLARA_DATA_DIR + 2026-12-09 事故 | K+H | H：扫描 scripts/**.mjs 的 uvicorn spawn 须带 CLARA_DATA_DIR 且禁 stdio:ignore；事故原因 K | 测试 + 保留 1 句 | 776→250 |
| 31 | L100 后半 | `_ensure_updated_at_triggers` 覆盖 22 张表 + WHEN 守卫 | D1 | 复述 database.py | 删 | ~250 |
| 32 | L101 | 发版验收指针 | K 指针 | — | 1 句 | 176→80 |
| 33 | L102 | 开发关停：SSE 订阅在 Uvicorn 关闭时主动结束 | D1+D4 | 复述代码行为；docs/development.md L7 重复 | 删 | 198 |
| 34 | L103–108 | 打包裁剪红线（LiteLLM/飞书/文档解析/MCP/字节码） | D1+H+D3 | 复述 build_backend.py 的 excludes（代码注释已在编辑点 L134）；「严禁排除 tokenizers/rich」「严禁 --optimize=2」→ H（解析 build 脚本）；「已切换为自研」→ D3 | 转测试后删 | 1258 |
| 35 | L109 | Sidecar 机制（onedir/镜像/lib.rs spawn/Job Object/.gitkeep/端口） | D1 | 复述 build_backend.py 与 lib.rs；「.gitkeep 保障」应作该文件旁注释；dev 8000 不自动拉起 → 已在开发命令 | 删（dev 端口一句并入开发节） | 805 |
| 36 | L110 | 宿主依赖钉线 + lock 恢复法 + 单实例插件第一个注册 | K+H | H：lib.rs 首个 `.plugin(` 须为 single_instance；Cargo.toml `~X.Y` ↔ package-lock `@tauri-apps/api` major.minor 匹配；lock 恢复法为 K（指针→shortcuts.md） | 测试 + 保留 2 句 | 537→250 |
| 37 | L111 | README 是开源发布 README；蓝图已移 | D1/K | 低价值 | 删 | 186 |
| 38 | L113–118 | 状态总览：当前实现 + 近期核心演进 3 条（日期） | D3 | 演进叙事 = git log；违反本文件 L178 自订的「状态流水账只进 tech-debt」 | 删 | 1255 |
| 39 | L120 | 验收口径数字（1888 例 / 零警告） | D5+D1 | 过时（2027 例）；数字由跑测得出 | 删 | 245 |
| 40 | L122–134 | 功能域 × 现状 × 文档 表 | D1+D3 | 「现状」列 = 功能清单（代码可得、易过时）；「文档」列与 L138 索引重复 | 删 | 3155 |
| 41 | L136 | 下一步主任务（真实层复跑 / RC8 人工验收…） | K-运营 | 有效但属议题跟踪内容，非常驻规则 | 移至 .scratch 或 tech-debt「下一步」 | 489→0(移出) |
| 42 | L138–171 | 模块文档索引（文档 / 范围 / 状态） | K 指针 / D3 / D4 | 保留「文档｜何时读」两列；删「状态」列（日期 = 叙事）；与 docs/README.md 导航表重复（二选一，保留 git 跟踪的 AGENTS.md 版） | 精简 | 5764→~3500 |
| 43 | L173–178 | 文档维护规则 4 条 | K | 流程策略；第 2 条「同步索引行状态」随状态列删除 | 压缩为 3 句 | 644→350 |
| 44 | L180–192 | Agent skills 指针（issue tracker / triage / domain） | D4+K | 指向外部技能包模板文档（C1 核实其模板比例） | 压成 2 句 | 374→200 |

## 汇总

| 类别 | 字节 | 占比 |
|---|---|---|
| D1 复述代码（#2,11,19,31,33,34 部分,35,37,40 部分） | ≈ 7,900 | 33% |
| D3 历史叙事（#22,34 部分,38,42 状态列,1 部分,13 日期,21 部分） | ≈ 3,300 | 14% |
| D5 过时矛盾（#18,39,#11 的 1888,#9 onefile） | ≈ 500（含于上行） | — |
| D4 重复（#2 部分,33,42 部分,44） | ≈ 1,200 | 5% |
| H 可转硬约束（#4 部分,5,6,7,8,10,25,26,27,30,34 部分,36） | ≈ 3,600 | 15% |
| K 须保留（压缩后） | ≈ 7,300 → 目标 ≈ 4,500 | — |

**预估**：24,026 → ≈ 8,000 字节（−67%），其中索引 ≈ 3,500。硬约束落地后 #6/7/8/10/26/34 文字全部删除。
