"""架构红线机器强制——原 AGENTS.md「分层红线 / 打包裁剪红线 / 宿主依赖钉线」文字的替代。

覆盖：routers 只做编解码（不写库、不构造查询、返回 ORM 须声明 response_model）；
agents 节点经 services 读数据（不 import routers、不重写查询——存量违规以允许清单
棘轮只减不增）；不用 SQLModel / WebSocket；SQLite 落用户数据目录；Rust 宿主不读写
SQLite；单实例插件第一个注册；tauri crate 与 npm api 同 major.minor；build 脚本不得
排除 tokenizers/rich 且仅 --optimize=1；自起 uvicorn 的脚本必传 CLARA_DATA_DIR。

每条规则都有「真实违规片段会失败」的自检用例（喂临时文件给检查器）。
"""

import ast
import re
import tomllib
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent

HTTP_VERBS = {"get", "post", "put", "patch", "delete"}
# Session 上的写操作与查询入口：出现在 router 即业务逻辑泄漏
SESSION_METHODS = {"add", "add_all", "delete", "commit", "rollback", "flush", "refresh",
                   "expire", "merge", "execute", "query", "scalar", "scalars"}
SESSION_NAMES = {"db", "session"}
# sqlalchemy 查询构造（sqlalchemy.orm 的 Session 类型标注不算）
QUERY_FUNCS = {"select", "update", "delete", "insert", "text", "func", "and_", "or_", "exists"}


def _route_decorators(fn: ast.FunctionDef) -> list[ast.Call]:
    """`@router.get(...)` 形态的装饰器调用。"""
    out = []
    for dec in fn.decorator_list:
        if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute) \
                and dec.func.attr in HTTP_VERBS:
            out.append(dec)
    return out


def _check_python(path: Path, *, router: bool) -> list[str]:
    """返回 path 的分层违规描述列表。router=True 按 routers 口径，否则按 agents 口径。"""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    bad: list[str] = []

    for node in ast.walk(tree):
        # import 口径
        if isinstance(node, ast.ImportFrom) and node.module:
            if node.module.startswith("routers"):
                bad.append(f"L{node.lineno}: import router")
            if node.module.split(".")[0] == "sqlalchemy" and not node.module.startswith("sqlalchemy.orm"):
                bad.append(f"L{node.lineno}: from {node.module} import …（查询构造不得在此层）")
        # Session 方法调用：db.commit() / session.execute(...) / db.query(...)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) \
                and node.func.attr in SESSION_METHODS \
                and isinstance(node.func.value, ast.Name) and node.func.value.id in SESSION_NAMES:
            bad.append(f"L{node.lineno}: {node.func.value.id}.{node.func.attr}()（写库/查询须在 services）")
        # 裸查询构造：select(...) / delete(...) / update(...)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in QUERY_FUNCS:
            bad.append(f"L{node.lineno}: {node.func.id}(...) 查询构造")

    if router:
        for node in ast.walk(tree):
            if not isinstance(node, ast.FunctionDef) or not _route_decorators(node):
                continue
            has_model = any(k.arg == "response_model" for dec in _route_decorators(node) for k in dec.keywords)
            for sub in ast.walk(node):
                if isinstance(sub, ast.Return) and isinstance(sub.value, ast.Name) and not has_model:
                    bad.append(f"L{sub.lineno}: 路由函数 `{node.name}` 返回变量但未声明 response_model"
                               "（ORM 行必须经 schemas 转换）")
    return bad


def _python_files(subdir: str) -> list[Path]:
    return sorted(p for p in (BACKEND / subdir).rglob("*.py") if "__pycache__" not in p.parts)


# —— agents 存量违规棘轮：转换当日（2026-12-22）已存在的调用点，只许减少，不许新增 ——

AGENTS_QUERY_DEBT = {
    "agents/arbiter.py": 3,       # select + db.scalars（MemoryDismissal 台账）
    "agents/graph.py": 4,         # select + db.execute / db.scalars
    "agents/reflection.py": 9,    # 夜间反思的规则增删改事务
    "agents/scheduler/profiler.py": 1,  # db.query(_Task)
}


def test_agents_read_data_via_services_only():
    """agents 节点不得 import router、不得重写查询；存量违规受 AGENTS_QUERY_DEBT 棘轮约束。"""
    failures = []
    for path in _python_files("agents"):
        bad = _check_python(path, router=False)
        allowed = AGENTS_QUERY_DEBT.get(path.relative_to(BACKEND).as_posix(), 0)
        if len(bad) > allowed:
            failures.extend(f"{path.relative_to(BACKEND)}: {b}" for b in bad)
        elif len(bad) < allowed:
            failures.append(f"{path.relative_to(BACKEND)}: 违规已降至 {len(bad)}，请把 AGENTS_QUERY_DEBT 下调到 {len(bad)}")
    assert not failures, "agents 层分层违规（数据访问一律走 services）：\n" + "\n".join(failures)


def test_routers_are_thin_http_shells():
    failures = []
    for path in _python_files("routers"):
        failures.extend(f"{path.name}: {b}" for b in _check_python(path, router=True))
    assert not failures, "router 层分层违规（routers 只做 HTTP 编解码）：\n" + "\n".join(failures)


def test_no_sqlmodel_and_no_websocket():
    for path in _python_files("."):
        if "tests" in path.relative_to(BACKEND).parts:
            continue
        src = path.read_text(encoding="utf-8")
        assert not re.search(r"^\s*(from|import)\s+sqlmodel", src, re.M), f"{path.name}: 禁用 SQLModel（ORM 与契约分离）"
        if path.relative_to(BACKEND).parts[0] in {"services", "agents"}:
            assert not re.search(r"^\s*(from|import)\s+fastapi", src, re.M), (
                f"{path.relative_to(BACKEND)}: service/agents 层不得依赖 fastapi（service 不知 HTTP，状态码翻译留给 router）")
        assert not re.search(r"@\w+\.websocket\(", src), f"{path.name}: 长链接用 SSE，不用 WebSocket"
    # websockets 本身是钉钉/企微 SDK 长连接的合法依赖，禁的是自家路由层
    reqs = (BACKEND / "requirements.txt").read_text(encoding="utf-8").lower()
    assert "sqlmodel" not in reqs


def test_sqlite_lives_in_user_data_dir_when_packaged(tmp_path, monkeypatch):
    """打包形态数据库必须落系统用户数据目录（onefile/onedir 下工作目录不确定）。"""
    import config

    appdata = tmp_path / "AppData" / "Roaming"
    monkeypatch.setenv("APPDATA", str(appdata))
    monkeypatch.delenv("CLARA_DATA_DIR", raising=False)
    monkeypatch.setattr(config, "_is_frozen", lambda: True)
    assert config.get_data_dir() == appdata / config.APP_NAME
    # 覆盖口：CLARA_DATA_DIR 永远优先（QA 隔离 / 运维救急）
    monkeypatch.setenv("CLARA_DATA_DIR", str(tmp_path / "x"))
    assert config.get_data_dir() == tmp_path / "x"


def test_rust_host_never_touches_sqlite():
    for name in ("Cargo.toml", "Cargo.lock"):
        text = (ROOT / "src-tauri" / name).read_text(encoding="utf-8")
        for driver in ("rusqlite", "sqlx", "diesel", "sea-orm"):
            assert driver not in text.lower(), f"src-tauri/{name} 引入了 {driver}：宿主不读写 SQLite"


def test_single_instance_plugin_registered_first():
    src = (ROOT / "src-tauri" / "src" / "lib.rs").read_text(encoding="utf-8")
    start = src.index("tauri::Builder::default()")
    first = re.search(r"\.plugin\(\s*([\w:]+)", src[start:])
    assert first, "未找到 .plugin( 注册链"
    assert first.group(1) == "tauri_plugin_single_instance::init", (
        f"单实例插件必须第一个注册（当前首个为 {first.group(1)}）")


def test_tauri_crate_matches_npm_api_minor():
    import json

    cargo = tomllib.loads((ROOT / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8"))
    crate = cargo["dependencies"]["tauri"]["version"]  # 形如 "~2.11"
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    npm = lock["packages"]["node_modules/@tauri-apps/api"]["version"]  # 形如 "2.11.1"
    m = re.search(r"(\d+)\.(\d+)", crate)
    assert m, f"Cargo.toml tauri 版本约束无法解析：{crate}"
    assert npm.startswith(f"{m.group(1)}.{m.group(2)}."), (
        f"tauri crate {crate} 与 @tauri-apps/api {npm} 须同 major.minor（升 npm 时两处同步放开）")


def test_build_script_trim_guards():
    src = (BACKEND / "build_backend.py").read_text(encoding="utf-8")
    assert '"--optimize=1"' in src and '"--optimize=2"' not in src, (
        "字节码优化只允许 --optimize=1（-2 会剥掉 @tool 所需的 __doc__）")
    tree = ast.parse(src)
    excludes = next(
        ast.literal_eval(node.value) for node in tree.body
        if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == "_EXTRA_EXCLUDES" for t in node.targets)
    )
    for must_keep in ("tokenizers", "rich"):
        assert not any(e == must_keep or e.startswith(must_keep + ".") for e in excludes), (
            f"严禁排除 {must_keep}（litellm.utils 顶层硬导入 / mcp fastmcp 日志硬导入）")


def _spawns_backend(text: str) -> bool:
    return bool(re.search(r'"-m",\s*"uvicorn"|main:app', text))


def test_scripts_starting_backend_isolate_data_dir():
    """自起 uvicorn 的脚本必须传 CLARA_DATA_DIR——漏传即连 dev 库做真实 WebDAV 同步（2026-12-09 事故）。"""
    for path in sorted((ROOT / "scripts").rglob("*.mjs")):
        text = path.read_text(encoding="utf-8")
        if _spawns_backend(text):
            assert "CLARA_DATA_DIR" in text, f"{path.relative_to(ROOT)} 自起后端但未设置 CLARA_DATA_DIR"


# —— 检查器自检：真实违规片段必须被抓到 ——

def _write(tmp_path: Path, body: str) -> Path:
    p = tmp_path / "mod.py"
    p.write_text(body, encoding="utf-8")
    return p


def test_checker_catches_router_db_commit(tmp_path):
    p = _write(tmp_path, "def h(db):\n    db.commit()\n")
    assert any("commit" in b for b in _check_python(p, router=True))


def test_checker_catches_router_returning_orm_without_response_model(tmp_path):
    p = _write(tmp_path, "import x\n@x.get('/')\ndef h(db):\n    row = svc(db)\n    return row\n")
    assert any("response_model" in b for b in _check_python(p, router=True))


def test_checker_catches_query_construct_in_agents(tmp_path):
    p = _write(tmp_path, "from sqlalchemy import select\nfrom routers import tasks\n")
    assert len(_check_python(p, router=False)) == 2


def test_checker_ignores_orm_session_annotation(tmp_path):
    p = _write(tmp_path, "from sqlalchemy.orm import Session\nx = 1\n")
    assert _check_python(p, router=False) == []


def test_backend_spawn_detector():
    assert _spawns_backend('spawn(python, ["-m", "uvicorn", "main:app"])')
    assert not _spawns_backend('spawnSync("taskkill", ["/PID", "1"])')


_LLM_ENTRYPOINTS = {"call_llm", "call_llm_stream", "call_llm_aux", "call_llm_json", "init_llm"}


def _check_llm_max_tokens(path: Path) -> list[str]:
    """扫描 LLM 调用点是否遗漏显式 max_tokens（或传 None）。"""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    bad: list[str] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        fn = (
            node.func.attr if isinstance(node.func, ast.Attribute)
            else node.func.id if isinstance(node.func, ast.Name)
            else ""
        )
        if fn not in _LLM_ENTRYPOINTS:
            continue
        kw = next((k for k in node.keywords if k.arg == "max_tokens"), None)
        if kw is None or (isinstance(kw.value, ast.Constant) and kw.value.value is None):
            bad.append(f"L{node.lineno}: {fn}() 未显式指定非空 max_tokens")
    return bad


def test_llm_calls_specify_max_tokens():
    """生产代码所有 LLM 调用必须显式传 max_tokens：省略会导致默认思考族
    （GLM/DeepSeek/Qwen 等）无界推理撞 120s/130s 超时墙（2026-12-22 统计小结事故）。"""
    failures: list[str] = []
    for path in _python_files("."):
        rel = path.relative_to(BACKEND)
        if "tests" in rel.parts or rel.as_posix() in {"services/llm.py", "build_backend.py"}:
            continue
        failures.extend(f"{rel.as_posix()}: {b}" for b in _check_llm_max_tokens(path))
    assert not failures, "LLM 调用缺少显式 max_tokens：\n" + "\n".join(failures)


def test_checker_catches_missing_llm_max_tokens(tmp_path):
    p = _write(
        tmp_path,
        "call_llm(msgs)\n"
        "call_llm_stream(msgs, on_chunk=fn, max_tokens=None)\n"
        "init_llm(temperature=0.7)\n"
        "call_llm(msgs, max_tokens=1500)\n",
    )
    bad = _check_llm_max_tokens(p)
    assert len(bad) == 3
    assert any("L1:" in b for b in bad) and any("L2:" in b for b in bad) and any("L3:" in b for b in bad)
