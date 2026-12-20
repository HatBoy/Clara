import os
import sys
import json
import time
import subprocess
import platform
import shutil
import tempfile
from pathlib import Path

def get_target_triple():
    system = platform.system().lower()
    machine = platform.machine().lower()
    
    if system == "windows":
        return "x86_64-pc-windows-msvc" if machine in ["amd64", "x86_64"] else "i686-pc-windows-msvc"
    elif system == "darwin": # macOS
        return "aarch64-apple-darwin" if machine == "arm64" else "x86_64-apple-darwin"
    elif system == "linux":
        return "x86_64-unknown-linux-gnu" if machine == "x86_64" else "aarch64-unknown-linux-gnu"
    else:
        raise Exception(f"Unsupported platform: {system} {machine}")


# —— litellm 打包裁剪（2026-11-11 用户拍板，方案探查全部实测验证）——
#
# 已验事实：
# - litellm 1.101 惰性加载：import litellm 实测急切拉入 ~950 个模块（llms 下
#   ~45 个顶层目录 + proxy 下 db/spend_tracking/common_utils 三子包 +
#   rust_bridge 的 .py 桥接层），这些是启动硬依赖（__init__.py 模块级
#   from .llms.X import XConfig 引用，含 ai21/watsonx 等小众）——exclude 即
#   启动崩溃，不裁；其余 llms 目录（~90 家小众适配器）与 proxy 子包（49/51，
#   含独占 20.9MB 的 _experimental）纯惰性——仅用户配置该前缀模型实际调用时
#   经 PEP 562 __getattr__ → importlib 动态 import，可直接 exclude 零风险
# - 当前 SDK 启动时从 bindings 直接导入 _native；不得固定裁剪急切依赖。
# - dashscope 实测不在急切集合，但它是 qwen 前缀的宿主目录（qwencloud.py/
#   qwen_ai_platform.py）——漏登保留清单即 qwen/ 前缀被裁，教训级条目
# - 代理管理网页数据由专用 hook 排除；与客户端的 Python 模块裁剪分开。
# - 排除项同时用于静态清单与依赖图；不要用全树 collect 先导入已排除包。
#
# 安全性方向论证：急切探测在 dev 环境（依赖齐全）执行，dev 急切集 ⊇ 冻结态
# 急切集——探测只用于决定「不裁谁」，偏差方向只会多保留，不会误裁。

_LITELLM_KEEP_LAZY_PROVIDERS = frozenset({
    # 惰性但保留的供应商适配器（急切集合天然在包，不在此列）：
    # 国内：moonshot（Kimi）/ zai（智谱 GLM）/ minimax / volcengine（火山豆包）
    #       / dashscope（qwen 前缀宿主，实测惰性，2026-11-11 教训补登）
    # 聚合商：openrouter / modelscope（魔搭）
    # 本地部署工具栈（用户要求常用工具全覆盖）：lm_studio / xinference /
    #       llamafile / docker_model_runner / infinity（ollama、vllm 在急切集）
    "moonshot", "zai", "minimax", "volcengine", "dashscope",
    "openrouter", "modelscope",
    "lm_studio", "xinference", "llamafile", "docker_model_runner", "infinity",
    # litellm_proxy：非供应商——get_llm_provider 对每个请求最先经
    # litellm.LiteLLMProxyChatConfig 判断「是否默认走 LiteLLM Proxy 网关」
    # （公共路由层动态引用，2026-11-11 首次打包冒烟实证：误裁致全部
    # completion 被 GetLLMProvider Exception 包装成 400）
    "litellm_proxy",
})


def detect_litellm_import_profile() -> tuple[set[str], Path]:
    """子进程测量 SDK 启动与本地模型调用路径 → (须保留模块集, 包目录)。

    急/惰集合随 litellm 版本浮动（__init__ 模块级 import 清单与 PEP 562 登记
    表每版都变），写死目录清单必漂移——build 时实测探测是唯一自适配口径。
    子进程单行 JSON 回传（litellm.__file__ + 全部 litellm.* 模块名），构建
    进程自身不 import litellm，包目录与急切集单一真源：
    - -I 隔离：去 cwd 进 sys.path（backend/ 的 config.py/models.py 会遮蔽
      三方顶层 import）
    - -X utf8：防 import 期非 ASCII 输出在 Windows 控制台编码崩
    - 必传 LITELLM_LOCAL_MODEL_COST_MAP=True：否则顶层先试拉 GitHub 价格表
      （国内网络三次重试白等 ~30 秒）
    - check=True：探测失败 fail-fast，不带病静默回退全量打包
    - 取 stdout 末行解析：litellm import 期可能有噪声输出，只认 JSON 行
    """
    # 模拟一次真实 HTTP 成功响应及鉴权失败，覆盖 completion 延迟加载的公共路径。
    # 只监听回环、固定假密钥；不调用配置的云模型。
    code = r"""
import json, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import litellm
class LocalModel(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_POST(self):
        self.rfile.read(int(self.headers['Content-Length']))
        status = 401 if self.path.startswith('/fail/') else 200
        body = ({'error': {'message': 'invalid key'}} if status == 401 else
                {'id':'chatcmpl-test','object':'chat.completion','created':1,'model':'test',
                 'choices':[{'index':0,'message':{'role':'assistant','content':'pong'},'finish_reason':'stop'}]})
        data = json.dumps(body).encode()
        self.send_response(status); self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
with ThreadingHTTPServer(('127.0.0.1', 0), LocalModel) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for model in ('openai/test', 'deepseek/deepseek-chat'):
        for path in ('/v1', '/fail/v1'):
            try:
                result = litellm.completion(model=model, api_key='build-test', timeout=5, num_retries=0,
                    base_url=f'http://127.0.0.1:{server.server_port}{path}', messages=[{'role':'user','content':'ping'}])
                assert path == '/v1' and result.choices[0].message.content == 'pong'
            except litellm.AuthenticationError:
                if path != '/fail/v1': raise
    server.shutdown()
print(json.dumps([litellm.__file__]+[m for m in sys.modules if m=='litellm' or m.startswith('litellm.')]))
"""
    proc = subprocess.run(
        [sys.executable, "-I", "-X", "utf8", "-c", code],
        capture_output=True, text=True, check=True,
        env={**os.environ, "LITELLM_LOCAL_MODEL_COST_MAP": "True", "NO_PROXY": "127.0.0.1", "no_proxy": "127.0.0.1"})
    payload = json.loads(proc.stdout.strip().splitlines()[-1])
    return set(payload[1:]), Path(payload[0]).parent


# proxy 侧惰性但保留的子包（非急切但被核心层运行时引用）：
# - openai_files_endpoints：litellm_logging / prompt_templates 等核心层
#   函数内按需 import 其 common_utils（completion 链路可触达，2026-11-11
#   首次打包冒烟实证）
_LITELLM_KEEP_LAZY_PROXY = frozenset({
    "openai_files_endpoints",
})

# litellm 非必要静态数据排除清单（代理管理网页/Swagger/OpenAPI 快照/logo/HF 元数据）
_LITELLM_EXCLUDED_DATA = [
    "proxy/_experimental/out",
    "proxy/swagger",
    "proxy/_lazy_openapi_snapshot.json",
    "proxy/logo.jpg",
    "proxy/logo_dark.png",
    "proxy/cached_logo.jpg",
    "llms/huggingface/huggingface_llms_metadata",
]

# 明确排除的冗余/重型模块（均经隔离进程兼容性实测；严禁排除 tokenizers / rich）
_EXTRA_EXCLUDES = [
    # 历史遗留 / 已替换重依赖
    "langchain_openai",
    "lark_oapi",
    "Crypto",
    "markitdown",
    "magika",
    "onnxruntime",
    "numpy",
    "pandas",
    # 文档库非必要子模块与超大图像扩展
    "pypdfium2",
    "pypdfium2_raw",
    "pdfplumber",
    "PIL._avif",
    "PIL.AvifImagePlugin",
    "PIL._imagingtk",
    "PIL.ImageTk",
    "xlsxwriter",
    "fsspec",
    # 开发/测试/打包工具链与标准库冗余
    "pytest",
    "_pytest",
    "pygments",
    "setuptools",
    "pkg_resources",
    "tkinter",
    "pydoc_data",
    # 原有排除
    "sympy",
    "boto3",
    "botocore",
    "s3transfer",
    "mcp.cli",
]


def build_litellm_excludes(eager_modules: set[str], pkg_dir: Path) -> list[str]:
    """急切集 + 保留清单 → --exclude-module 参数列表。三段：

    ① llms 一级子项（文件系统枚举目录 + 顶层 .py）− 急切 − 保留清单。
       陷阱（实测）：不能用 pkgutil.iter_modules 枚举——provider 目录多为无
       __init__.py 的 namespace 目录，iter_modules 漏报（只报 48/135）；必须
       文件系统扫描（急切集来自 sys.modules 实测，namespace 目录照样入
       sys.modules）。急切基建文件（base.py/custom_llm.py/__init__.py）由
       急切判定天然保留；惰性单文件供应商（maritalk.py）一并裁
    ② proxy 一级子项同口径 − _LITELLM_KEEP_LAZY_PROXY（急切实测仅
       db/common_utils/spend_tracking 三子包与 _types.py/types_utils.py/
       proxy_cli.py 三文件；惰性大文件 proxy_server.py 800KB / utils.py
       345KB 等一并裁）
    ③ 原生扩展仅在实际启动未加载时排除

    「惰性 ≠ 无人引用」教训（2026-11-11 首次打包冒烟）：核心层会在运行时
    按需 import 惰性目录（get_llm_provider 每请求先查 litellm.llms.
    litellm_proxy 的 LiteLLMProxyChatConfig；completion 链路触达 litellm.
    proxy.openai_files_endpoints）——纯惰性目录也可能被公共路径引用，
    新增裁剪后必须跑「frozen 模拟」+ exe 冒烟两道验证（见 docs/
    model-providers.md 打包裁剪节）
    """
    def lazy_subpackages(sub: str, keep: frozenset[str]) -> list[str]:
        out = []
        for child in sorted((pkg_dir / sub).iterdir()):
            if child.is_dir():
                if child.name == "__pycache__":
                    continue
                name = child.name
            elif child.suffix == ".py" and child.name != "__init__.py":
                name = child.stem
            else:
                continue
            prefix = f"litellm.{sub}.{name}"
            is_eager = any(m == prefix or m.startswith(prefix + ".")
                           for m in eager_modules)
            if not is_eager and name not in keep:
                out.append(prefix)
        return out

    return (lazy_subpackages("llms", _LITELLM_KEEP_LAZY_PROVIDERS)
            + lazy_subpackages("proxy", _LITELLM_KEEP_LAZY_PROXY)
            + ([] if "litellm.rust_bridge._native" in eager_modules else ["litellm.rust_bridge._native"]))


def litellm_hidden_imports(pkg_dir: Path, eager: set[str], excludes: list[str]) -> list[str]:
    """静态枚举 SDK 的 Python 模块（含命名空间包），不导入可选代理服务。"""
    blocked = set(excludes)
    modules = set(eager)
    for source in pkg_dir.rglob("*.py"):
        parts = source.relative_to(pkg_dir).with_suffix("").parts
        if parts[-1] == "__init__":
            parts = parts[:-1]
        if all(part.isidentifier() for part in parts):
            modules.add(".".join(("litellm", *parts)))
    return sorted(name for name in modules if not any(
        ".".join(name.split(".")[:i]) in blocked for i in range(1, name.count(".") + 2)))


def smoke_test(exe_path: Path, log_path: Path) -> None:
    """打包产物自动冒烟探活（2026-11-05 打包关卡的脚本化收口）。

    背景：2026-10-11 litellm 引入起打包版启动即崩，存量 4 层窟窿拖到
    2026-11-05 首次冒烟才暴露——「不冒烟的打包 = 未完成」。此前冒烟是手动
    步骤（exe --port + curl 探活），2026-11-11 的 icalendar/tzdata collect-all
    就登记了「exe 冒烟未跑」。本函数把关卡焊进打包链：每次 build 自动探活，
    失败 fail-fast（打包产物已就位，不回滚——排查修完重跑即可）。

    探活口径：GET /api/health 200 = main.py 顶层 import 链全通（routers 全量
    在顶层装配，model_providers/litellm/icalendar 等重依赖链一荣俱荣——
    /api/jobs 再加一层「读库 + job_rules 注册表」运行时探针）。
    TZID+VTIMEZONE 运行时深链不在本关卡（数据面探针，见 tech-debt 登记）。

    进程清理用 taskkill /T /F：onefile exe 的 Popen.pid 是 bootloader 父进程，
    p.kill() 杀不掉解压后的真子进程（会残留占端口）——/T 杀树才干净（Git Bash
    「$! 是 MSYS PID」坑与本题无关，Python Popen 拿的就是 Windows PID）。
    """
    import httpx

    port = 8099  # tech-debt 冒烟先例端口
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="clara-smoke-") as data_dir:
        smoke_env = {**os.environ, "CLARA_DATA_DIR": data_dir}
        with log_path.open("wb") as err_log:
            proc = subprocess.Popen(
                [str(exe_path), "--port", str(port)],
                stdout=subprocess.DEVNULL, stderr=err_log, env=smoke_env)
            ok, detail = False, ""
            try:
                deadline = time.time() + 90
                base = f"http://127.0.0.1:{port}"
                while time.time() < deadline:
                    if proc.poll() is not None:  # 进程先于探活退出 = 启动即崩
                        break
                    try:
                        r = httpx.get(f"{base}/api/health", timeout=2)
                        if r.status_code == 200:
                            jobs = httpx.get(f"{base}/api/jobs", timeout=5)
                            ok = jobs.status_code == 200
                            detail = f"/api/health 200 + /api/jobs {jobs.status_code}"
                            break
                    except httpx.HTTPError:
                        time.sleep(0.5)
                if not ok:
                    err_log.flush()
                    tail = log_path.read_text(encoding="utf-8", errors="replace")[-1500:]
                    raise RuntimeError(
                        f"冒烟探活失败（health 未在 90s 内就绪或 /api/jobs 非 200；{detail}）\n"
                        f"——崩溃 traceback 见日志：{log_path}\n---- 日志尾部 ----\n{tail}")
                print(f"🩺 冒烟探活通过（{detail}，隔离目录 {data_dir}）")
            finally:
                if platform.system().lower() == "windows":
                    subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                                   capture_output=True)
                else:
                    proc.terminate()
                proc.wait(timeout=15)


def build_and_move():
    print("🚀 开始使用 PyInstaller 编译 Python 后端...")
    
    # 动态获取绝对路径，避免由于执行目录不同导致路径错乱
    backend_dir = Path(__file__).parent.resolve()
    project_root = backend_dir.parent
    main_py = backend_dir / "main.py"
    
    # 1. 运行 PyInstaller，并指定工作目录 cwd
    #    经 sys.executable -m 调用而非裸 pyinstaller 命令——绑定当前 Python 环境
    #    （conda 未 activate 时 PATH 里的 pyinstaller 可能来自别的环境，打进残缺依赖）
    #
    #    依赖减肥与数据文件修复（2026-11-05 实测结论，152MB → ~127MB）：
    #    - exclude sympy：onnxruntime 声明的依赖（源码态 73MB），magika 判文件
    #      类型运行时不用（onnxruntime 官方 hook 只收动态库，不强制 sympy）
    #    - exclude boto3/botocore/s3transfer：litellm 的 AWS Bedrock 适配拖进来的
    #      （源码态 27MB+），不用 AWS；将来要接 Bedrock 时删掉这三行即可
    #    - litellm 根级 *.json 必须 add-data：PyInstaller 不自动收包内数据文件，
    #      litellm/__init__ 顶层读 model_prices_and_context_window_backup.json，
    #      缺了启动即崩——2026-10-11 litellm 引入起就存在的存量打包 bug（此前
    #      打包版从未冒烟过 AI import 链），2026-11-05 减肥冒烟首次暴露
    #    - 飞书 SDK 根包显式导入的 API 由 Analysis 正常追踪；只额外扫描消息与长连接，
    #      不执行 SDK 未导入的灰度测试包（部分版本缺少其生成的 department_id）。
    #    - litellm.llms 厂商适配器：2026-11-05 曾有意全保留（模型选择空间），
    #      2026-11-11 用户拍板裁剪——只留国内外常见供应商/聚合商/本地部署
    #      工具栈 + openai/ 前缀 Base URL 通用通道，惰性小众目录动态排除
    #      （探测与计算见下方 _LITELLM_KEEP_LAZY_PROVIDERS 及两个函数）
    #
    #    --collect-submodules=composio/composio_client/mcp/langchain_mcp_adapters/
    #    markitdown：均为运行时动态 import 子模块（延迟 import + 动态发现），
    #    PyInstaller 静态分析收不全会打包残缺；--collect-data=magika 收 ONNX
    #    识别模型数据文件（markitdown 依赖 magika 判文件类型，模型缺失即崩）
    #    langgraph/langchain_openai（阶段二 AI）：graph 编译与 chat model 装载
    #    同为运行时动态发现，静态分析收不全；langchain_litellm（ChatLiteLLM 引擎，
    #    services/llm.py 的 init_llm）与 langchain_core 同理（消息 coercion 惰性加载）
    args = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm",
        "--onedir",
        "--optimize=1",
        "--name", "clara-backend",
        "--collect-submodules=composio",
        "--collect-submodules=composio_client",
        # 只遍历 SDK 运行时包；扫描整个 mcp 会导入可选 cli，未装 typer 时直接退出。
        "--collect-submodules=mcp.client",
        "--collect-submodules=mcp.server",
        "--collect-submodules=mcp.shared",
        "--collect-submodules=mcp.os",
        "--collect-submodules=langchain_mcp_adapters",
        "--collect-submodules=langgraph",
        "--collect-submodules=langchain_litellm",
        # litellm 三件套（import 链散布动态引用与数据文件读取，漏一样启动即崩）：
        # ① 保留模块从包目录静态枚举（下方写入专用 hook，避免 Windows 命令行超长）。
        # ② 同一 hook 收集 SDK 数据，排除代理管理网页/Swagger/OpenAPI 快照等非必要数据。
        # ③ tiktoken_ext 命名空间插件（openai_public 编码注册表）动态发现须全收
        "--collect-all=tiktoken_ext",
        "--collect-submodules=dingtalk_stream",
        "--collect-submodules=aibot",
        "--collect-submodules=langchain_core",
        # ics 导入：icalendar 的时区后端运行时动态选择，tzdata 为 Windows 唯一 IANA 库
        "--collect-all=icalendar",
        "--collect-all=tzdata",
        *[f"--exclude-module={m}" for m in _EXTRA_EXCLUDES],
        str(main_py)
    ]
    # PyInstaller 输出（workpath/distpath）挪到 backend/ 之外：uvicorn --reload
    # 递归监视 backend/ 整树，打包产物几千个文件的写入会触发 reload 风暴直接
    # 打死开发后端（2026-11-05 实证：连续打包期间 dev 后端进程死亡，前端一切
    # 写操作失效）——产物隔离到项目根 .pybuild/ 后打包与 dev 服务彻底解耦，
    # uvicorn 启动命令零改动
    pybuild_dir = project_root / ".pybuild"
    args += [
        "--workpath", str(pybuild_dir / "work"),
        "--distpath", str(pybuild_dir / "dist"),
    ]
    # litellm 裁剪（2026-11-11）：动态探测急切集合 → 只排除「确定惰性且不在
    # 保留清单」的目录（llms 小众适配器 + proxy 惰性子包 + rust_bridge 本体），
    # 机制与教训见文件头注释块
    eager_modules, litellm_pkg_dir = detect_litellm_import_profile()
    litellm_excludes = build_litellm_excludes(eager_modules, litellm_pkg_dir)
    print(f"✂️ litellm 裁剪：启动与客户端调用保留 {len(eager_modules)} 模块，"
          f"exclude {len(litellm_excludes)} 项")
    hidden = litellm_hidden_imports(litellm_pkg_dir, eager_modules, litellm_excludes)
    hook_dir = pybuild_dir / "hooks"
    hook_dir.mkdir(parents=True, exist_ok=True)
    (hook_dir / "hook-litellm.py").write_text(
        "from PyInstaller.utils.hooks import collect_data_files\n"
        f"datas = collect_data_files('litellm', excludes={json.dumps(_LITELLM_EXCLUDED_DATA)})\n"
        "hiddenimports = " + json.dumps(hidden, indent=2) + chr(10), encoding="utf-8")
    args += ["--additional-hooks-dir", str(hook_dir)]
    args += [f"--exclude-module={m}" for m in litellm_excludes]
    # LITELLM_LOCAL_MODEL_COST_MAP=True：collect_submodules 枚举子模块须 import
    # litellm，其顶层会先试拉 GitHub 最新模型价格表（国内网络不通，三次重试
    # 白等 ~30 秒后回落本地 backup）——此开关强制直接走本地，打包提速且日志干净
    # （仅影响打包进程；exe 运行时实测启动 2-3s 无此拖累，无需处理；探测子进程
    # 同款环境变量在 detect_litellm_import_profile 内自带）
    env = {**os.environ, "LITELLM_LOCAL_MODEL_COST_MAP": "True"}
    subprocess.run(args, check=True, cwd=str(backend_dir), env=env)

    # 2. 确定源目录与目标资源目录（onedir 布局 → src-tauri/resources/backend/）
    exe_extension = ".exe" if platform.system().lower() == "windows" else ""

    source_dir = pybuild_dir / "dist/clara-backend"
    target_dir = project_root / "src-tauri/resources/backend"
    target_dir.mkdir(parents=True, exist_ok=True)

    # 3. 清空旧产物（保留 .gitkeep）并镜像复制 onedir 目录
    print(f"📦 同步 onedir 产物至: {target_dir}")
    for child in target_dir.iterdir():
        if child.name == ".gitkeep":
            continue
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()
    shutil.copytree(source_dir, target_dir, dirs_exist_ok=True)

    target_bin = target_dir / f"clara-backend{exe_extension}"
    total_bytes = sum(p.stat().st_size for p in target_dir.rglob("*") if p.is_file())
    size_mb = total_bytes / (1024 * 1024)
    print(f"📐 展开产物体积: {size_mb:.1f} MB（将由 NSIS LZMA Solid 统一压缩进安装包）")

    # 4. 打包关卡：自动冒烟探活（见 smoke_test docstring；--no-smoke 跳过——
    #    仅限明确知道自己在做什么的重复打包场景）
    if "--no-smoke" in sys.argv:
        print("⏭️ 跳过冒烟探活（--no-smoke）——产物未经验证，发布前务必手动冒烟！")
    else:
        smoke_log = pybuild_dir / "smoke-last.log"
        smoke_test(target_bin, smoke_log)

    print("✅ Python 后端边车打包完成！")

if __name__ == "__main__":
    build_and_move()