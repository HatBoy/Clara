"""后端优雅关闭与流式中间件韧性测试（覆盖 BaseHTTPMiddleware 取消挂起、SSE 流退出感知与 daemon 线程隔离）。"""

import asyncio
import threading
import time
from contextlib import asynccontextmanager

from starlette.middleware.base import BaseHTTPMiddleware

import main as main_mod
from services import sse_kit, sync_engine


def test_activity_middleware_avoids_base_http_middleware_and_tracks_activity(client, monkeypatch):
    """活动信号中间件不得使用 BaseHTTPMiddleware（避免为 SSE/流式请求套嵌套 task group 与内存流），
    同时普通 HTTP 请求仍须触发 note_activity()。"""
    middleware_classes = [m.cls for m in main_mod.app.user_middleware]
    assert BaseHTTPMiddleware not in middleware_classes

    called = 0

    def _record():
        nonlocal called
        called += 1

    monkeypatch.setattr(main_mod, "note_activity", _record)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert called == 1


def test_stream_response_releases_on_shutdown_and_preserves_frames():
    """一次性 SSE 响应（chat/stats）须感知服务端退出信号，且原样透传已格式化帧。"""
    from sse_starlette.sse import AppStatus

    async def _run():
        async def gen():
            yield ": connected\n\n"
            yield sse_kit.sse_frame({"type": "delta", "text": "hi"})
            await asyncio.sleep(10)

        resp = sse_kit.stream_response(gen())
        received: list[bytes] = []

        async def send(msg):
            if msg["type"] == "http.response.body":
                received.append(msg.get("body", b""))

        async def receive():
            await asyncio.sleep(10)
            return {"type": "http.disconnect"}

        AppStatus.should_exit = False
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "POST",
            "path": "/api/ai/chat",
            "headers": [],
        }
        task = asyncio.create_task(resp(scope, receive, send))
        await asyncio.sleep(0.05)
        joined = b"".join(received)
        assert b": connected\n\n" in joined
        assert b'data: {"type": "delta", "text": "hi"}\n\n' in joined

        AppStatus.should_exit = True
        try:
            await asyncio.wait_for(task, timeout=2.0)
        finally:
            AppStatus.should_exit = False

    asyncio.run(_run())


def test_stream_worker_runs_in_daemon_thread_and_cancel_all_cancels_pool():
    """stream_worker 须跑在 daemon 线程（不阻塞 asyncio.run 的 default executor 关闭），
    且 sse_kit.cancel_all() 须取消强引用池中的活跃任务。"""
    async def _run():
        seen_daemon: list[bool] = []

        def work(deliver):
            seen_daemon.append(threading.current_thread().daemon)
            deliver({"type": "delta", "text": "ok"})
            return "done"

        q = sse_kit.stream_worker(work)
        first = await asyncio.wait_for(q.get(), timeout=2.0)
        second = await asyncio.wait_for(q.get(), timeout=2.0)
        assert first == {"type": "delta", "text": "ok"}
        assert isinstance(second, sse_kit.StreamDone) and second.payload == "done"
        assert seen_daemon == [True]

        blocker = sse_kit.spawn(asyncio.create_task(asyncio.sleep(60)))
        cancelled = sse_kit.cancel_all()
        assert blocker in cancelled
        await asyncio.gather(*cancelled, return_exceptions=True)
        assert blocker.cancelled()

    asyncio.run(_run())


def test_lifespan_shutdown_does_not_block_executor_when_flush_hangs(monkeypatch):
    """flush_on_exit 超时卡死时，lifespan 退出与 asyncio.run() 的 default executor 关闭
    均不得被永久阻塞；同时强引用池后台任务被取消、sync_engine 唤醒事件被触发。"""
    unblock = threading.Event()

    def _hanging_flush():
        unblock.wait(5)
        return {}

    @asynccontextmanager
    async def _noop_session_mgr():
        yield

    async def _noop_loop():
        await asyncio.sleep(60)

    async def _noop_start():
        return None

    monkeypatch.setattr(main_mod, "apply_pending_restore", lambda: False)
    monkeypatch.setattr(main_mod, "init_db", lambda: None)
    monkeypatch.setattr(main_mod, "maybe_restore_and_snapshot", lambda *a, **kw: None)
    monkeypatch.setattr(main_mod, "seed_memory_rules_if_empty", lambda *a, **kw: None)
    monkeypatch.setattr(main_mod, "purge_expired_soft_deletes", lambda *a, **kw: None)
    monkeypatch.setattr(main_mod, "_purge_loop", _noop_loop)
    monkeypatch.setattr(main_mod, "reminder_loop", _noop_loop)
    monkeypatch.setattr(main_mod, "agent_loop", _noop_loop)
    monkeypatch.setattr(main_mod, "sync_loop", _noop_loop)
    monkeypatch.setattr(main_mod.chat_channel_workers, "start_all", _noop_start)
    monkeypatch.setattr(main_mod.chat_channel_workers, "shutdown", lambda: None)
    monkeypatch.setattr(main_mod.local_folder.mcp.session_manager, "run", _noop_session_mgr)
    monkeypatch.setattr(sync_engine, "flush_on_exit", _hanging_flush)
    monkeypatch.setattr(main_mod, "_EXIT_FLUSH_TIMEOUT_S", 0.15, raising=False)

    bg_holder: list[asyncio.Task] = []

    async def _run():
        async with main_mod.lifespan(main_mod.app):
            bg_holder.append(sse_kit.spawn(asyncio.create_task(asyncio.sleep(60))))

    sync_engine._wake.clear()
    t0 = time.monotonic()
    try:
        asyncio.run(_run())
        elapsed = time.monotonic() - t0
    finally:
        unblock.set()

    assert elapsed < 3.0, f"lifespan + asyncio.run() 退出耗时过长（{elapsed:.2f}s），疑似默认线程池被卡住"
    assert bg_holder[0].cancelled()
    assert sync_engine._wake.is_set()


def test_hanging_stream_worker_does_not_block_asyncio_run_exit():
    """阻塞中的 stream_worker 线程在事件循环退出时不得阻塞 asyncio.run() 的 default executor 关闭。"""
    unblock = threading.Event()
    started = threading.Event()

    async def _run():
        def _hanging_work(_deliver):
            started.set()
            unblock.wait(5)
            return "late"

        sse_kit.stream_worker(_hanging_work)
        await asyncio.sleep(0.05)

    t0 = time.monotonic()
    try:
        asyncio.run(_run())
        elapsed = time.monotonic() - t0
    finally:
        unblock.set()

    assert started.is_set()
    assert elapsed < 2.0, f"阻塞中的 stream_worker 拖住了 asyncio.run() 退出（{elapsed:.2f}s）"


def test_full_asgi_stack_sse_exits_cleanly_on_shutdown():
    """SSE 订阅穿过完整 app ASGI 中间件栈（含 _ActivityMiddleware + CORSMiddleware），
    在收到服务端退出信号时须干净结束且不抛出 CancelledError。"""
    from sse_starlette.sse import AppStatus

    async def _run():
        received: list[bytes] = []

        async def send(msg):
            if msg["type"] == "http.response.body":
                received.append(msg.get("body", b""))

        async def receive():
            await asyncio.sleep(10)
            return {"type": "http.disconnect"}

        AppStatus.should_exit = False
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": "/api/reminders/stream",
            "raw_path": b"/api/reminders/stream",
            "query_string": b"",
            "headers": [],
            "client": ("127.0.0.1", 0),
            "server": ("127.0.0.1", 8000),
        }
        task = asyncio.create_task(main_mod.app(scope, receive, send))
        await asyncio.sleep(0.1)
        assert b": connected" in b"".join(received)

        AppStatus.should_exit = True
        try:
            await asyncio.wait_for(task, timeout=2.0)
        finally:
            AppStatus.should_exit = False

    asyncio.run(_run())
