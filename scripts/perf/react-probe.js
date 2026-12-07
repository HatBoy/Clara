/**
 * Clara 前端渲染性能探针（scripts/perf-baseline.mjs 经 Playwright addInitScript 注入，
 * 在应用任何模块加载前执行）。三件事，全部只活在测量进程内，不触碰应用代码：
 *
 * 1. React DevTools hook 替身：拦截 onCommitFiberRoot，统计每笔 commit 的重渲染
 *    范围。判定依据（已对 react-dom 19 DEV 源码核实）：createFiberRoot 给整树挂
 *    ProfileMode；createWorkInProgress 克隆 fiber 时重置 actualStartTime=-1.1，
 *    startProfilerTimer 在 performUnitOfWork 进入时写入当刻 performance.now()。
 *    因此「actualStartTime > 上一笔 commit 时刻」= 本 render pass 真正参与渲染的
 *    fiber——被 memo 挡掉的子树不进 performUnitOfWork，计数天然反映重渲染范围。
 * 2. 窗口记账：startWindow/endWindow 切场景窗口，React 侧按窗口聚合（含组件名
 *    直方图），并打 performance.mark——Chrome tracing 侧据此 mark 切片，两源
 *    共享同一时间轴，无需做时钟换算。
 * 3. 统计问答 SSE 假流：拦截 POST /api/stats/ask 返回固定帧率合成流（帧内容/
 *    数量/间隔恒定），把「流式输出的渲染成本」从真实 LLM 的不确定性里解耦。
 */
/* global window, performance, fetch, Response, ReadableStream, TextEncoder, setTimeout */

(() => {
  if (window.__claraPerf) return;

  const state = {
    commits: [], // {t, components, hosts, others}——全量 commit 廉价日志（节奏可查）
    windows: [], // 已关闭窗口（含窗口内聚合）
    active: null, // 进行中窗口
    lastCommitT: 0,
    mock: false, // 统计问答假流开关
    mockProfile: "lo", // 假流口径（票 05 起：lo 低频原口径 / hifreq 高频窗口）
  };

  /** 组件显示名：函数组件直取；memo/forwardRef 等包装对象向内探一层。 */
  function compName(t) {
    if (typeof t === "function") return t.displayName || t.name || "Anonymous";
    if (t && typeof t === "object") {
      if (typeof t.displayName === "string") return t.displayName;
      const inner = t.type ?? t.render;
      if (typeof inner === "function")
        return inner.displayName || inner.name || "Anonymous";
    }
    return null;
  }

  function onCommit(root) {
    const t = performance.now();
    const since = state.lastCommitT;
    state.lastCommitT = t;
    let components = 0;
    let hosts = 0;
    let others = 0;
    const names = state.active ? {} : null;
    // 迭代遍历防深树爆栈（月视图整树数千 fiber）
    const stack = root && root.current ? [root.current] : [];
    while (stack.length) {
      const f = stack.pop();
      if (typeof f.actualStartTime === "number" && f.actualStartTime > since) {
        const ty = f.type;
        if (typeof ty === "string") hosts++;
        else if (typeof ty === "function" || (ty && typeof ty === "object")) {
          components++;
          if (names) {
            const n = compName(ty) || "Anonymous";
            names[n] = (names[n] || 0) + 1;
          }
        } else others++;
      }
      if (f.child) stack.push(f.child);
      if (f.sibling) stack.push(f.sibling);
    }
    state.commits.push({ t, components, hosts, others });
    const w = state.active;
    if (w && t >= w.startT) {
      w.commits++;
      w.components += components;
      w.hosts += hosts;
      w.perCommit.push(components);
      if (names)
        for (const k in names) w.byName[k] = (w.byName[k] || 0) + names[k];
    }
  }

  window.__claraPerf = {
    startWindow(label) {
      if (state.active) this.endWindow();
      state.active = {
        label,
        startT: performance.now(),
        endT: 0,
        commits: 0,
        components: 0,
        hosts: 0,
        perCommit: [],
        byName: {},
      };
      performance.mark("claraPerf:" + label + ":start");
    },
    endWindow() {
      const w = state.active;
      if (!w) return null;
      w.endT = performance.now();
      state.active = null;
      performance.mark("claraPerf:" + w.label + ":end");
      state.windows.push(w);
      return w;
    },
    windows() {
      return state.windows;
    },
    commitLog() {
      return state.commits;
    },
    setStatsSseMock(on, profile) {
      state.mock = !!on;
      if (profile) state.mockProfile = profile;
    },
  };

  // React DevTools hook 替身——react-dom injectInternals 要求的最低面（supportsFiber
  // + inject + onCommitFiberRoot），其余方法 react-dom 一律 typeof 守卫，缺省即跳过。
  // renderers 必须是 Map（真 DevTools 的形态）：@vitejs/plugin-react 的 Fast Refresh
  // 前导检查会读 hook.renderers.forEach，普通对象会直接炸掉整个页面加载
  const hook = {
    isDisabled: false,
    supportsFiber: true,
    renderers: new Map(),
    inject(internals) {
      hook.renderers.set(1, internals);
      return 1;
    },
    onCommitFiberRoot(_rendererId, root) {
      onCommit(root);
    },
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;

  // —— 统计问答假流（帧协议镜像后端 sse_kit：data: 单行 JSON、\n\n 分帧）——
  const ANSWER =
    "从近 7 天的数据看，你的日程完成率为 **82%**，比上一周期提升 6 个百分点。\n\n" +
    "- 高效时段：**上午 9-11 点**，完成了约六成的核心任务\n" +
    "- 待改进：**下午 14-16 点**，完成率仅 41%，任务多为会议打断\n\n" +
    "建议：把重要任务尽量安排在上午，下午留给协作沟通类事项。";
  // 假流双口径（票 05）：lo = 基线原口径（5 字/帧 × 70ms——低频流逐帧 setState 的
  //   完整路径）；hifreq = 高频代表（1 字/帧 × 5ms ≈ 200 chunk/s，后端逐 LLM chunk
  //   直转 delta 的真实高频区间）——rAF 节流的「同帧合并」收益只有高频口径可测
  //   （70ms 间隔低于合并阈值，rAF 后每帧 delta 到达时上一帧早已落定）
  const STREAM_PROFILES = {
    lo: { frameMs: 70, chunk: 5 },
    hifreq: { frameMs: 5, chunk: 1 },
  };
  const mockProfile = () =>
    STREAM_PROFILES[state.mockProfile] || STREAM_PROFILES.lo;

  function mockStream() {
    const enc = new TextEncoder();
    const p = mockProfile();
    const FRAMES = [];
    for (let i = 0; i < ANSWER.length; i += p.chunk) {
      FRAMES.push({ type: "delta", text: ANSWER.slice(i, i + p.chunk) });
    }
    FRAMES.push({ type: "reply", content: ANSWER }, { type: "done" });
    let i = 0;
    let closed = false;
    const stream = new ReadableStream({
      start(controller) {
        const tick = () => {
          if (closed) return;
          try {
            if (i >= FRAMES.length) {
              closed = true;
              controller.close();
              return;
            }
            controller.enqueue(
              enc.encode("data: " + JSON.stringify(FRAMES[i]) + "\n\n"),
            );
            i++;
            setTimeout(tick, p.frameMs);
          } catch {
            closed = true; // 读端取消等异常：静默停发
          }
        };
        setTimeout(tick, 60);
      },
      cancel() {
        closed = true;
      },
    });
    return Promise.resolve(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
  }

  const origFetch = fetch.bind(globalThis);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    if (state.mock && url.endsWith("/api/stats/ask")) return mockStream();
    return origFetch(input, init);
  };
})();
