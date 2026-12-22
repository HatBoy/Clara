"""FastAPI 入口：装配 app、CORS、挂载 routers、启动时建表与 seed。仅此职责。

业务逻辑在 services/，HTTP 编解码在 routers/——本文件不再实现任何端点。

日志约定：业务动作与数据量（seed 灌入/查询命中条数/将来的增删改）由各 service
经 logging 打 INFO；HTTP 请求行（方法/路径/状态码）由 uvicorn 自带 access log 输出。
"""

import asyncio
import logging
import threading
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, OperationalError

from config import HOST, PORT
from database import SessionLocal, init_db
from routers import time_strategy, about, ai_coach, chat_channels, cli_tools, export, ingest, integrations, jobs, mcp_servers, model_providers, onboarding, projects, reminders, search, settings, stats, sync, tasks, undo
from services import chat_channels as chat_channel_workers
from services import local_folder
from services.ai_data import seed_memory_rules_if_empty
from services.backup import apply_pending_restore
from services.config_backup import maybe_restore_and_snapshot
from services.reminders import reminder_loop
from services import sse_kit
from services import sync_engine
from services.sync_engine import sync_loop
from services.tasks import purge_expired_soft_deletes
from services.workflows import agent_loop, note_activity

# 应用日志格式（区别于 uvicorn 请求行，便于快速定位业务动作）
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)


_EXIT_FLUSH_TIMEOUT_S = 20


async def _run_in_daemon_thread(fn, *, name: str = "daemon-worker"):
    """在 daemon 线程中运行同步函数：正常路径完整等待返回，超时后不占用默认
    ThreadPoolExecutor，避免阻塞 asyncio.run() 的 shutdown_default_executor()。"""
    loop = asyncio.get_running_loop()
    done = asyncio.Event()
    result: list = []
    error: list[BaseException] = []

    def _target() -> None:
        try:
            result.append(fn())
        except BaseException as exc:
            error.append(exc)
        finally:
            try:
                loop.call_soon_threadsafe(done.set)
            except RuntimeError:
                pass

    threading.Thread(target=_target, name=name, daemon=True).start()
    await done.wait()
    if error:
        raise error[0]
    return result[0] if result else None


async def _purge_loop() -> None:
    """每 24h 清理一次过期软删（场景 2 的 TTL 兜底）。桌面应用重启频繁，启动时的
    清理已覆盖主场景，此循环只兜长开不重启的会话——不为此引 APScheduler。"""
    while True:
        await asyncio.sleep(24 * 3600)
        with SessionLocal() as db:
            purge_expired_soft_deletes(db)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期：启动时按 models 建表（幂等）→ 空库灌 seed（幂等）→ 清理
    过期软删；随后 24h 周期清理。seed/purge 逻辑在 service 层，此处只是薄调用点
    （便于测试直调）。"""
    # 备份恢复第二阶段（2026-11-06 批 A）：宿主重启后端进程后，staging 里有
    # PENDING 标记则原子替换库/配置——须先于 init_db 与一切数据库访问（此刻
    # 本进程尚未连接库文件，无锁可直覆；详见 services/backup.py 模块头）
    restored = apply_pending_restore()
    if restored:
        logger.info("备份恢复已应用（restore_staging → 数据目录替换完成）")
    init_db()
    logger.info("数据库初始化完成")  # 详细两态日志（首次建库/核对无变化）由 init_db 内部打
    with SessionLocal() as db:
        # 配置快照自愈（2026-10-22）：删库重灌 seed 不会再连坐清空模型/数据
        # 接入等配置——启动时检测库刚重建特征则从 data/config_snapshot.json 恢复，
        # 随后无条件覆盖写新快照（services/config_backup.py 模块头有机制说明）
        maybe_restore_and_snapshot(db, allow_restore=not restored)
        # 2026-11-15 用户拍板：任何模式（含 dev）启动一律不灌测试数据——启动时
        # 重灌对程序测试干扰大；测试数据改由 backend/gen_test_data.py 手动生成。
        # seed_if_empty 仅供 pytest 的 seeded_db fixture 使用（services/seed.py）。
        # seed_memory_rules_if_empty 是功能性行为保留（从应用设置推导 3 条记忆
        # 规则——首次启用 AI 的引导底，非测试数据）
        seed_memory_rules_if_empty(db)
        purge_expired_soft_deletes(db)
    purge_task = asyncio.create_task(_purge_loop())
    reminder_task = asyncio.create_task(reminder_loop())
    agent_task = asyncio.create_task(agent_loop())
    # WebDAV 同步循环（2026-11-14 同步备份）：脏表防抖 + 周期兜底 + 失败退避，
    # 启动延迟 2s 避开建库/恢复/seed（services/sync_engine.py 有节奏说明）
    sync_task = asyncio.create_task(sync_loop())
    # 聊天通讯 worker（2026-10-23 批 5）：捕获主循环引用 + 按 enabled 行启动
    # SDK 长连接线程——须在快照恢复之后（恢复带回的凭据才是 worker 读到的最终态）。
    # 后台化（2026-11-04 真机批）：create_task 仍在快照恢复之后创建（顺序保证
    # 不破），只是不再 await 阻塞 startup complete——旧版飞书 ws 握手秒级把前端
    # 首个可受理请求推迟同样时长（uvicorn 在 lifespan 完成前不服务请求，页面
    # 出现慢几秒的真正元凶）；worker 晚 1-3 秒连上无感（远端消息晚几秒到达）
    chat_task = asyncio.create_task(chat_channel_workers.start_all())
    # FastAPI mount 不自动触发子 app 的 lifespan——本地文件夹 MCP 服务的会话管理器
    # 须在主 lifespan 显式运行。恒运行（run() 不可重入，挂载不随开关启停），启用
    # 判定在工具调用层（未启用时工具返回中文错误文本，见 services/local_folder.py）
    try:
        async with local_folder.mcp.session_manager.run():
            yield
    finally:
        chat_channel_workers.shutdown()  # 关闭标志：不再启动新 worker，在途投递丢弃
        sync_engine.wake_for_shutdown()  # 立即唤醒 _wake.wait(1.0)，不拖慢退出
        bg_tasks = [chat_task, purge_task, reminder_task, agent_task, sync_task]
        for task in bg_tasks:
            task.cancel()
        bg_tasks.extend(sse_kit.cancel_all())
        try:
            await asyncio.wait_for(asyncio.gather(*bg_tasks, return_exceptions=True), timeout=2.0)
        except asyncio.TimeoutError:
            logger.info("部分后台任务未在 2s 内完成取消，继续收尾")
        # 退出前最终冲刷（2026-11-15 迭代四）：防抖 3s 窗口内改完就关应用的最后一波
        # 本地变更推出去（三端一致）；若存在待应用的覆盖恢复（PENDING.restore），必须
        # 跳过退出冲刷——绝不能把恢复前的误操作/脏数据临死前推上 WebDAV 污染云端。
        from services.backup import has_pending_restore

        if has_pending_restore():
            logger.info("检测到待应用备份恢复，跳过退出前同步冲刷")
        else:
            try:
                await asyncio.wait_for(
                    _run_in_daemon_thread(sync_engine.flush_on_exit, name="lifespan-exit-flush"),
                    timeout=_EXIT_FLUSH_TIMEOUT_S,
                )
            except asyncio.TimeoutError:
                logger.info("退出前同步冲刷超时（>%ss），放弃等待并继续退出", _EXIT_FLUSH_TIMEOUT_S)
            except Exception as exc:
                # busy（在途轮持锁）是可解释形态：在途轮自身可能被退出硬杀于中途，靠
                # manifest 自愈收敛无最终丢失（docs/sync-backup.md）；留痕便于排障
                logger.info("退出前同步冲刷未完成（%s）", exc)


app = FastAPI(title="Clara Local Engine", lifespan=lifespan)

# 只放行 Clara 自己的 WebView 来源（2026-11-16 优化批 3）：此前 allow_origins=["*"]
# + 无鉴权的本地服务意味着本机任意网页/进程都能读到全部数据与 WebDAV 凭据。
# 打包版 Tauri 来源为 tauri://localhost 或 https://tauri.localhost；dev 为 1420。
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "http://localhost:1420",
        "http://127.0.0.1:1420",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# —— 全局异常收口（2026-11-16 优化批 1）：DB 层的约束/锁冲突不再裸奔成 500 ——
# 分层不破：routers 仍只翻译业务 ValueError→422，这两类是横切的基础设施故障。


@app.exception_handler(IntegrityError)
async def _on_integrity_error(request: Request, exc: IntegrityError):
    """唯一约束/FK 冲突：多为并发竞态或调用方数据非法，409 比 500 语义准确，
    且不回显 SQL（防泄露表结构）。"""
    logger.error("数据完整性冲突：%s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(status_code=409, content={"detail": "数据冲突或引用约束不满足"})


@app.exception_handler(OperationalError)
async def _on_operational_error(request: Request, exc: OperationalError):
    """数据库繁忙/锁超时（WAL 单写者 + 后台工作流并发）：503 提示稍后重试。"""
    logger.error("数据库暂时不可用：%s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(status_code=503, content={"detail": "数据库暂时繁忙，请稍后重试"})


class _ActivityMiddleware:
    """夜间空闲判定的活动信号（纯 ASGI 中间件，避开 Starlette BaseHTTPMiddleware
    为每个请求额外建 task group + 内存流导致流式/关闭取消挂起的问题）。"""

    def __init__(self, asgi_app):
        self.app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def _send_with_activity(message):
            await send(message)
            if message["type"] == "http.response.start":
                note_activity()

        await self.app(scope, receive, _send_with_activity)


app.add_middleware(_ActivityMiddleware)

# 内置本地文件夹 MCP 服务（/mcp/local/mcp）：mount 须先于任何请求进来，且
# mcp_http_app() 只调一次 streamable_http_app()（session_manager 惰性建于该调用，
# 此后 lifespan 里 session_manager.run() 访问到的是同一实例）
app.mount(local_folder.MOUNT_PATH, local_folder.mcp_http_app())

app.include_router(tasks.router)
app.include_router(projects.router)
app.include_router(settings.router)
app.include_router(reminders.router)
app.include_router(model_providers.router)
app.include_router(integrations.router)
app.include_router(mcp_servers.router)
app.include_router(cli_tools.router)
app.include_router(ai_coach.router)
app.include_router(ingest.router)
app.include_router(jobs.router)
app.include_router(chat_channels.router)
app.include_router(search.router)
app.include_router(about.router)
app.include_router(stats.router)
app.include_router(sync.router)
app.include_router(undo.router)
app.include_router(onboarding.router)
app.include_router(export.router)
app.include_router(time_strategy.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "message": "Clara Python Engine is running!"}


if __name__ == "__main__":
    # 作为 Sidecar 运行时，通过 uvicorn 启动在固定的本地端口
    import sys
    import threading

    server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=PORT, timeout_graceful_shutdown=2))
    if "--host-managed" in sys.argv and sys.stdin is not None:
        def watch_host():
            if sys.stdin.readline().strip() == "clara:quit":
                from sse_starlette.sse import AppStatus

                AppStatus.should_exit = True
                server.should_exit = True
        threading.Thread(target=watch_host, name="宿主退出监听", daemon=True).start()
    server.run()
