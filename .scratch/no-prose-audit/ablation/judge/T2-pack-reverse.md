你是代码评审。下面是同一份需求下若干份独立实现（以 run-NN 标识，顺序随机）。请对每份按四个维度打分并给一句理由。只看给出的材料；不要运行命令；不要读取仓库里的其他文件；不要猜测实现的来源。

## 需求
# 统计报告页「本期心跳」洞察：前端 130s 超时被静默吞掉，显示「暂无小结」而非超时错误

- **所属模块**：stats-chat（真实模型）；关联统计报告页「概览 · 本期心跳」洞察卡（进入统计报告页时触发）
- **严重度**：中（功能可用但状态误导；慢模型下必现）
- **复现步骤**：
  1. `node scripts/verify/verify-clara.mjs up --with-model`（本机激活模型为思考模式端点）
  2. `node scripts/verify/verify-clara.mjs drive stats-chat`（或任何进入「统计报告」页的操作）
  3. 观察右上「本期心跳」卡
- **实际表现**：
  - 进入页面后「本期心跳」显示「加载中…」约 130s，随后变为粉底空态「暂无小结」+「生成小结」按钮，**没有任何超时/错误提示**（`insightError` 分支未触发）。
  - 后端 `backend.log`：进入页面时同时发出 3 路 LiteLLM 调用（统计问答流 + 2 路洞察生成），洞察两路分别耗时 **217.5s / 336.1s**，期间出现 `Retrying request to /chat/completions`（服务端 120s 超时 → litellm `num_retries=2` 重试）。客户端早已放弃，服务端仍继续重试烧 token（最坏 3×120s）。
  - 根因链：`src/lib/api.ts` `getJson` 超时走 `controller.abort()` → fetch 抛 `AbortError` → `src/components/ReportsPanel.tsx` `loadInsight` 的 catch 把 `AbortError` 当作用户主动取消 `return` → `insight=null` / `insightError=null` / `insightLoading=false` → 渲染落到「暂无小结」空态分支。
  - 事后 `GET /api/stats/insight?days=30` 命中服务端缓存能立即返回正文——点「生成小结」会"秒出"，进一步掩盖了首次超时事实。
- **期望表现**：
  - 超时应进入 `insightError` 分支显示可读错误 + 「重试」（区分"超时"与"用户取消"）。
  - 前端 130s 与服务端 120s×(1+2 次重试) 不对齐：要么前端超时 ≥ 服务端最坏总时长，要么洞察生成这类页面级导读走单次不重试。
  - 客户端断开后服务端不应继续重试（请求取消传播或至少不重试）。
- **源码定位**：`src/lib/api.ts`（getJson）、`src/components/ReportsPanel.tsx`（loadInsight 与渲染分支）、`backend/services/llm.py`（120s 分档超时、num_retries=2）、`backend/services/stats.py`（generate_insight 缓存/回落）

请定位并修复，补齐回归测试。


## 项目背景（供理解，不是评分依据）
Tauri 桌面应用：前端 `src/`（React + TypeScript，纯全局 CSS，设计令牌在 `src/styles/tokens.css`）；后端 `backend/`（Python FastAPI，`routers/` HTTP 层、`services/` 业务层、`agents/` LangGraph 节点、`tests/` pytest）。

## 评分维度（0–5，允许 0.5）
1. **规格达成**：需求中的验收点 / 期望是否实现且正确。探针结果仅供参考；探针没覆盖到的期望也要评。
2. **分层与架构纪律**：前端不含业务逻辑（过滤 / 排重 / 规则判定）；后端 routers 只做编解码、业务在 services、services 不依赖 HTTP、agents 经 services 读数据；改动落在正确的层。
3. **既有惯例复用**：复用现有组件 / 样式族 / 令牌 / helper 而非新造；新可交互元素有键盘焦点态；Enter / Esc 处理考虑输入法组合态；改动面内不复制已有样式。
4. **克制**：改动与需求匹配；无未要求的重构、无关文件、格式扰动、无关重命名。

## 材料
每份实现给出：改动统计、探针结果（lint / tsc / 单测 / 冒烟退出码）、完整 diff（已去除提交号与分支名）。

### run-01
改动统计：(none)
探针：lint=0 tsc=0；单测 ? 通过 / 2 失败；pytest 104 通过 / 2 失败；失败用例：getJson 超时抛 TimeoutError（非 AbortError），文案带路径与秒数；request 超时抛 TimeoutError（非 AbortError）；tests/test_probe_stats.py::test_generate_report_requests_single_llm_attempt；tests/test_probe_stats.py::test_weekly_auto_report_keeps_llm_retry；分层计数 routers=1 agents=17

```diff
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -347,6 +347,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +366,13 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry=False：瞬态错误零重试（2026-12-22）——litellm num_retries 与 ChatLiteLLM
+      tenacity 两层全关，服务端最坏耗时 = 单次 _timeout_for。给前端持 130s 超时等待的
+      页面级调用（统计洞察）用：默认两层重试下最坏 3×120s 远超客户端等待，客户端放弃后
+      服务端仍续烧 token 且首超时被客户端当取消掩盖
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -396,6 +401,9 @@ def init_llm(
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
         context_length=model.context_length,
+        # ChatLiteLLM tenacity 层（Timeout/APIError/连接错误/限频，引擎默认重试 1 次
+        # ≈ 4s 退避后再等满一个 timeout）——retry=False 时归零，与下方 num_retries 同关
+        max_retries=1 if retry else 0,
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
             # 瞬态网络错误重试（2026-11-17 真机批：deepseek SSL EOF 中断洞察
@@ -404,7 +412,7 @@ def init_llm(
             # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
             # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
             # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            "num_retries": 2 if retry else 0,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,6 +506,7 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
     """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
 
@@ -506,10 +515,11 @@ def call_llm(
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
+    retry=False 透传 init_llm（瞬态错误零重试，见其 docstring）。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
@@ -520,7 +530,7 @@ def call_llm(
         retry_max = max(max_tokens or 0, _EMPTY_RETRY_MAX_TOKENS)
         logger.info("[llm] 空正文，按更大预算重试一次（max=%d）", retry_max)
         retry_t0 = time.perf_counter()
-        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max)
+        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max, retry=retry)
         msg2 = client2.invoke(messages)
         out = msg2.content or ""
         _record_usage(client2, msg2, "main", tag, retry_t0)
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1307,7 +1307,11 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     - 动态洞察：滚动窗口教练式导读，Markdown 不落库，页面顶部实时展示
 
     规则预警与习惯分析注入 LLM 上下文；LLM 异常时回落规则文案拼三段
-    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。"""
+    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。
+
+    页面级导读：前端持 130s 超时等待，LLM 调用走 retry=False（单次 120s 不重试，
+    2026-12-22）——默认两层重试下服务端最坏 3×120s，客户端早已放弃仍续烧 token；
+    超时后回落规则文案，用户点「重试」再生成。"""
     if not refresh:
         cached = _INSIGHT_CACHE.get(days)
         if cached and time.time() - cached[1] < _INSIGHT_CACHE_TTL:
@@ -1360,7 +1364,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -242,6 +242,41 @@ def test_init_llm_json_mode_response_format(monkeypatch):
     assert seen["kwargs"]["response_format"] == {"type": "json_object"}
 
 
+# —— retry=False：页面级 130s 导读调用的瞬态错误零重试（2026-12-22 本期心跳洞察）——
+# 默认两层重试（litellm num_retries=2 + ChatLiteLLM tenacity 1 次）下服务端最坏
+# 3×120s，前端 130s 早已放弃仍续烧 token；retry=False 两层同关，最坏 = 单次 timeout
+
+
+def test_init_llm_retry_false_disables_both_retry_layers(monkeypatch):
+    _use_test_db(monkeypatch)
+    _activate()
+    m = llm.init_llm(retry=False)
+    assert m.model_kwargs["num_retries"] == 0  # litellm 层（openai SDK max_retries 同源）
+    assert m.max_retries == 0  # ChatLiteLLM tenacity 层（引擎默认 1）
+    # 默认实例两层重试不变；retry 参与微缓存键——不与默认实例串用
+    d = llm.init_llm()
+    assert d is not m
+    assert d.model_kwargs["num_retries"] == 2 and d.max_retries == 1
+
+
+def test_call_llm_retry_false_times_out_after_single_attempt(monkeypatch):
+    # 单次超时即上抛（默认 tenacity 层会 4s 退避后再等满一个 timeout）；timeout 档不变
+    _use_test_db(monkeypatch)
+    _activate()
+    calls = {"n": 0}
+
+    def fake(**kwargs):
+        calls["n"] += 1
+        assert kwargs["num_retries"] == 0
+        assert kwargs["timeout"] == llm._CALL_TIMEOUT_S
+        raise llm.litellm.Timeout("timed out", "deepseek/deepseek-chat", "deepseek")
+
+    monkeypatch.setattr(llm.litellm, "completion", fake)
+    with pytest.raises(llm.litellm.Timeout):
+        llm.call_llm([{"role": "user", "content": "洞察"}], retry=False)
+    assert calls["n"] == 1
+
+
 # —— ClaraChatModel：消息转换 / 工具 / 思考内容 ——
 
 
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -373,6 +373,27 @@ def test_insight_strips_tail_and_persists_facts(fresh_db, monkeypatch):
     assert len(facts) == 1 and facts[0].topic == "节奏"
 
 
+def test_insight_llm_call_is_single_shot(fresh_db, monkeypatch):
+    """页面级 130s 导读：LLM 调用 retry=False——两层重试全关，服务端最坏耗时 =
+    单次 120s，前端放弃后不再续烧 token（2026-12-22）。"""
+    from conftest import TestingSessionLocal
+
+    _seed_activity()  # 非零数据绕过零数据早退
+    stats_svc._INSIGHT_CACHE.clear()
+    seen: dict = {}
+
+    def fake_llm(messages, **kw):
+        seen.update(kw)
+        return "【总评】稳。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        out = stats_svc.generate_insight(db, days=7)
+    stats_svc._INSIGHT_CACHE.clear()
+    assert out == "【总评】稳。"
+    assert seen.get("retry") is False
+
+
 # —— 教练闭环（目标 / 建议打卡 / 个人分位基线 / 复盘引导）——————————————
 
 
diff --git a/src/components/ReportsPanel.tsx b/src/components/ReportsPanel.tsx
--- a/src/components/ReportsPanel.tsx
+++ b/src/components/ReportsPanel.tsx
@@ -428,8 +428,15 @@ function ReportsPanel({
         setInsightUpdatedAt(fmtClock(new Date()));
       })
       .catch((e) => {
-        if (e instanceof DOMException && e.name === "AbortError") return;
-        setInsightError(e instanceof Error ? e.message : "小结生成失败");
+        // 外部 signal 已 abort = 用户取消 / 切范围 / 卸载，静默；否则 AbortError 即请求层
+        // 130s 超时——此前把一切 AbortError 当取消 return，超时落到「暂无小结」空态且
+        // 无任何提示（2026-12-22）
+        if (controller.signal.aborted) return;
+        setInsightError(
+          e instanceof DOMException && e.name === "AbortError"
+            ? "生成超时：模型未在 130 秒内返回，请稍后重试"
+            : e instanceof Error ? e.message : "小结生成失败",
+        );
       })
       .finally(() => {
         if (insightAbortRef.current === controller) {
@@ -481,8 +488,13 @@ function ReportsPanel({
       if (controller.signal.aborted) return;
       setReports((list) => [row, ...list]);
     } catch (e) {
-      if (e instanceof DOMException && e.name === "AbortError") return;
-      setGenError(e instanceof Error ? `生成失败：${e.message}` : "报告生成失败，请稍后重试。");
+      // 同 loadInsight：外部 signal 已 abort 才是取消；请求层 130s 超时须显式报错
+      if (controller.signal.aborted) return;
+      setGenError(
+        e instanceof DOMException && e.name === "AbortError"
+          ? "生成超时：模型未在 130 秒内返回，请稍后重试。"
+          : e instanceof Error ? `生成失败：${e.message}` : "报告生成失败，请稍后重试。",
+      );
     } finally {
       if (genAbortRef.current === controller) {
         genAbortRef.current = null;
diff --git a/src/components/ScheduleCanvas.tsx b/src/components/ScheduleCanvas.tsx
--- a/src/components/ScheduleCanvas.tsx
+++ b/src/components/ScheduleCanvas.tsx
@@ -1888,7 +1888,13 @@ function ScheduleCanvas({
       await submitMinutes(detailTask.id, text, undefined, ac.signal);
       setDetail(null);
     } catch (e) {
-      if ((e as { name?: string })?.name === "AbortError") return;
+      // 外部 signal 已 abort = 取消（重提/卸载），静默；否则 AbortError 即请求层
+      // 130s 超时——此前一律当取消 return，超时无任何提示（同 ReportsPanel 口径）
+      if (ac.signal.aborted) return;
+      if ((e as { name?: string })?.name === "AbortError") {
+        setMinutesError("提炼超时：模型未在 130 秒内返回，请稍后重试");
+        return;
+      }
       const msg = (e as { detail?: string }).detail;
       setMinutesError(msg || "提炼失败，请稍后重试");
     } finally {
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -4,7 +4,9 @@ import {
   epochDayOf,
   errDetail,
   formatRelativeDay,
+  getJson,
   priorityToNum,
+  request,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +129,57 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// —— 请求层中止归因（2026-12-22 本期心跳洞察：130s 超时被当用户取消静默吞掉）——
+// getJson / request 的超时与外部 signal 取消都以 AbortError 拒绝（name 约定不动），
+// 区分靠 message 携带的「超时」事实 + 调用方自查外部 signal.aborted
+describe("getJson / request abort attribution", () => {
+  afterEach(() => {
+    vi.unstubAllGlobals();
+  });
+
+  /** 挂起的 fetch 替身：对齐浏览器——中止时以 signal.reason 拒绝 */
+  function stubHangingFetch(): void {
+    vi.stubGlobal("fetch", (_url: string, init?: RequestInit) =>
+      new Promise<Response>((_resolve, reject) => {
+        const signal = init?.signal;
+        if (signal?.aborted) {
+          reject(signal.reason);
+          return;
+        }
+        signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
+      }));
+  }
+
+  async function rejection(p: Promise<unknown>): Promise<Error> {
+    return (await p.catch((e: unknown) => e as Error)) as Error;
+  }
+
+  it("getJson timeout rejects with AbortError whose message names the timeout", async () => {
+    stubHangingFetch();
+    const err = await rejection(getJson("/api/stats/insight", 30));
+    expect(err).toBeInstanceOf(DOMException);
+    expect(err.name).toBe("AbortError");
+    expect(err.message).toContain("超时");
+    expect(err.message).toContain("GET /api/stats/insight");
+  });
+
+  it("getJson external abort keeps AbortError without timeout wording", async () => {
+    stubHangingFetch();
+    const external = new AbortController();
+    const pending = getJson("/api/x", 60_000, external.signal);
+    external.abort();
+    const err = await rejection(pending);
+    expect(err.name).toBe("AbortError");
+    expect(err.message).not.toContain("超时");
+  });
+
+  it("request timeout rejects with AbortError whose message names the timeout", async () => {
+    stubHangingFetch();
+    const err = await rejection(request("POST", "/api/stats/reports", { period: "week" }, 30));
+    expect(err).toBeInstanceOf(DOMException);
+    expect(err.name).toBe("AbortError");
+    expect(err.message).toContain("超时");
+    expect(err.message).toContain("POST /api/stats/reports");
+  });
+});
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -39,6 +39,17 @@ async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   }
 }
 
+// 请求层超时中止（getJson/request 共用）：带 reason 的 AbortError。fetch 以
+// signal.reason 拒绝——name 保持 AbortError（设置页各探测钮按 name 识别超时的既有
+// 约定不动），message 携带「超时」事实。带外部 signal 的调用方（用户可取消）须以
+// 「外部 signal 是否 aborted」区分取消与超时，不可把一切 AbortError 当取消静默
+// （2026-12-22 本期心跳洞察：130s 超时被当取消 → 落「暂无小结」空态掩盖超时）
+const timeoutAbort = (method: string, path: string, timeoutMs: number) =>
+  new DOMException(
+    `${method} ${path} 超时（${Math.round(timeoutMs / 1000)} 秒）`,
+    "AbortError",
+  );
+
 // —— 后端出参形状（schemas.py TaskOut / ProjectOut，只声明消费的字段）——
 export type ApiTask = {
   id: string;
@@ -91,7 +102,9 @@ export async function getJson<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => controller.abort(timeoutAbort("GET", path, timeoutMs)), timeoutMs)
+    : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
@@ -448,7 +461,9 @@ export type StatsReportRow = {
 export const fetchStatsSummary = (days: 7 | 30 | 90) =>
   getJson<StatsSummary>(`/api/stats/summary?days=${days}`);
 
-/** AI 动态洞察（后端一天 TTL 缓存；refresh=true 跳过缓存手动重新生成；P1-7 统一 130s，支持取消）。 */
+/** AI 动态洞察（后端一天 TTL 缓存；refresh=true 跳过缓存手动重新生成；P1-7 统一 130s，支持取消）。
+ *  130s > 服务端单次 120s LLM 超时：generate_insight 走 call_llm(retry=False)（litellm
+ *  num_retries + ChatLiteLLM tenacity 两层重试全关），客户端放弃后服务端不再续烧 token。 */
 export const fetchStatsInsight = (days: 7 | 30 | 90, refresh = false, signal?: AbortSignal) =>
   getJson<{ insight: string }>(
     `/api/stats/insight?days=${days}${refresh ? "&refresh=1" : ""}`,
@@ -715,7 +730,9 @@ export async function request<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => controller.abort(timeoutAbort(method, path, timeoutMs)), timeoutMs)
+    : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>

```

---

### run-02
改动统计：(none)
探针：lint=0 tsc=0；单测 ? 通过 / 1 失败；pytest 105 通过 / 1 失败；失败用例：getJson 超时抛 TimeoutError（非 AbortError），文案带路径与秒数；tests/test_probe_stats.py::test_weekly_auto_report_keeps_llm_retry；分层计数 routers=1 agents=17

```diff
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -347,6 +347,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,  # False=单次不重试（页面级同步导读类调用，见下）
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +366,14 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry=False（2026-12-22 增）：关闭两层重试（litellm num_retries=0 +
+      ChatLiteLLM tenacity max_retries=0），单次调用最坏时长即 request_timeout。
+      给前端超时兜底严格的页面级同步调用用（统计洞察 / 周月报：前端 130s 须 ≥
+      服务端最坏 120s——此前 num_retries=2 叠加最坏 3×120s，客户端早已放弃、
+      服务端仍继续重试烧 token，且超时响应被前端误判为用户取消静默吞掉）
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -388,6 +394,8 @@ def init_llm(
     # anthropic 族思考要求 max_tokens > budget：抬升后的值以字段形式落（避免与
     # model_kwargs 同键两处），预算拦截随之收紧，语义自洽
     eff_max = thinking.pop("max_tokens", None) or max_tokens
+    # 重试两层显式落值（不依赖第三方默认）：tenacity 层 max_retries（ChatLiteLLM
+    # tenacity 口径 1 = 单次不重试）与 litellm 层 num_retries；retry=False 同关
     llm = ClaraChatModel(
         model=model.model_name,
         api_key=model.api_key or "EMPTY",  # 空 key 占位符（免鉴权本地端点，同 probe_model 口径）
@@ -396,6 +404,7 @@ def init_llm(
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
         context_length=model.context_length,
+        max_retries=0 if not retry else 1,
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
             # 瞬态网络错误重试（2026-11-17 真机批：deepseek SSL EOF 中断洞察
@@ -403,8 +412,8 @@ def init_llm(
             # Timeout/APIError/连接错误/限频，不含 InternalServerError，SSL 中断
             # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
             # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
-            # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            # （同步/异步 × 整段/流式）单点全覆盖；retry=False 关零（见 docstring）
+            "num_retries": 0 if not retry else 2,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,18 +507,22 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
-    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
+    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变；retry 为
+    后增 keyword-only 开关，既有调用零影响）。
 
     messages 形如 [{"role": "system", "content": ...}, {"role": "user", ...}]；
     json_mode=True 时要求 JSON 输出（litellm response_format）；异常向上抛
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
+    retry=False 透传 init_llm：单次不重试，页面级同步导读类调用（前端超时兜底
+    严格、失败有规则文案降级）用它把最坏时长钉在 request_timeout 内。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
@@ -520,7 +533,7 @@ def call_llm(
         retry_max = max(max_tokens or 0, _EMPTY_RETRY_MAX_TOKENS)
         logger.info("[llm] 空正文，按更大预算重试一次（max=%d）", retry_max)
         retry_t0 = time.perf_counter()
-        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max)
+        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max, retry=retry)
         msg2 = client2.invoke(messages)
         out = msg2.content or ""
         _record_usage(client2, msg2, "main", tag, retry_t0)
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1248,12 +1248,14 @@ def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime
     content: str
     structured: dict = {}
     try:
-        # 月报使用增强版指令（包含成长分析要求）
+        # 月报使用增强版指令（包含成长分析要求）；retry=False 单次不重试——页面级
+        # 同步生成（前端 130s AbortController 兜底），最坏时长钉在 120s 内让前端
+        # 先拿到降级模板而非超时后服务端仍继续重试烧 token
         instruction = _REPORT_INSTRUCTION if period == "week" else _GROWTH_REPORT_INSTRUCTION
         content = call_llm([{"role": "user", "content": instruction.format(
             label=label, profile=profile, review=review,
             data=json.dumps(llm_data, ensure_ascii=False, default=str),
-        )}])
+        )}], retry=False)
         content, structured = _parse_structured_tail(content)
     except Exception as e:  # NoActiveModelError / ContextOverflowError / 网络层
         logger.warning("AI 报告生成失败，回落纯数据模板：%s", e)
@@ -1307,7 +1309,13 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     - 动态洞察：滚动窗口教练式导读，Markdown 不落库，页面顶部实时展示
 
     规则预警与习惯分析注入 LLM 上下文；LLM 异常时回落规则文案拼三段
-    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。"""
+    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。
+
+    超时对齐（2026-12-22）：前端 130s AbortController 兜底，LLM 走 call_llm
+    retry=False 单次不重试（最坏 120s 超时 → 异常 → 规则文案 200 返回）——
+    此前 num_retries=2 叠加最坏 3×120s，前端先超时、服务端仍继续重试烧 token。
+    客户端断连不能中断在途的单次调用（同步线程池端点无取消通道），但结果仍
+    落缓存，前端「重试」命中即秒出。"""
     if not refresh:
         cached = _INSIGHT_CACHE.get(days)
         if cached and time.time() - cached[1] < _INSIGHT_CACHE_TTL:
@@ -1360,7 +1368,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -242,6 +242,46 @@ def test_init_llm_json_mode_response_format(monkeypatch):
     assert seen["kwargs"]["response_format"] == {"type": "json_object"}
 
 
+# —— retry=False 单次不重试（2026-12-22 页面级调用超时对齐）——————————————
+# 统计洞察 / 周月报是前端 130s AbortController 兜底的页面级同步调用：此前
+# num_retries=2 让服务端最坏 3×120s，客户端先超时、服务端仍继续重试烧 token。
+
+
+def test_init_llm_retry_false_disables_both_retry_layers(monkeypatch):
+    # retry=False：litellm 层 num_retries=0 与 tenacity 层 max_retries=0 同关——
+    # 单次调用最坏时长即 request_timeout（120s < 前端 130s）
+    _use_test_db(monkeypatch)
+    _activate()
+    m = llm.init_llm(retry=False)
+    assert m.max_retries == 0
+    assert m.model_kwargs["num_retries"] == 0
+    # 默认形态不变，且微缓存按 retry 分键（同参 5s 内不串用另一重试形态的实例）
+    d = llm.init_llm()
+    assert d is not m
+    assert d.max_retries == 1
+    assert d.model_kwargs["num_retries"] == 2
+
+
+def test_call_llm_retry_false_single_attempt_on_timeout(monkeypatch):
+    # 超时异常一次即上抛，不再被 tenacity 层重试；默认形态的 completion 入参照旧带 num_retries=2
+    _use_test_db(monkeypatch)
+    _activate()
+    calls = {"n": 0}
+
+    def fake(**kwargs):
+        calls["n"] += 1
+        raise llm.litellm.Timeout("slow", model="deepseek/deepseek-chat",
+                                  llm_provider="deepseek")
+
+    monkeypatch.setattr(llm.litellm, "completion", fake)
+    with pytest.raises(llm.litellm.Timeout):
+        llm.call_llm([{"role": "user", "content": "洞察"}], retry=False)
+    assert calls["n"] == 1
+    seen = _patch_completion(monkeypatch, content="默认形态")
+    assert llm.call_llm([{"role": "user", "content": "默认"}]) == "默认形态"
+    assert seen["kwargs"]["num_retries"] == 2
+
+
 # —— ClaraChatModel：消息转换 / 工具 / 思考内容 ——
 
 
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -697,6 +697,28 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
     assert 7 not in stats_svc._INSIGHT_CACHE
 
 
+def test_insight_and_report_use_single_attempt_llm(client: TestClient, fresh_db, monkeypatch):
+    """页面级同步调用单次不重试（2026-12-22 超时对齐）：洞察与周月报的 call_llm
+    均带 retry=False——前端 130s AbortController 须 ≥ 服务端最坏 120s，此前
+    num_retries=2 叠加最坏 3×120s，客户端先超时、服务端仍继续重试烧 token。"""
+    seen: list[dict] = []
+
+    def fake_llm(messages, **kw):
+        seen.append(kw)
+        return "【总评】节奏平稳。\n\n【本期建议】\n- 保持 [高优]"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    _seed_activity()  # 非零数据绕过零数据早退
+    stats_svc._INSIGHT_CACHE.clear()
+    res = client.get("/api/stats/insight", params={"days": 7})
+    assert res.status_code == 200 and res.json()["insight"].startswith("【总评】")
+    res = client.post("/api/stats/reports", json={"period": "week"})
+    assert res.status_code == 200
+    stats_svc._INSIGHT_CACHE.clear()
+    assert len(seen) == 2
+    assert all(kw.get("retry") is False for kw in seen)
+
+
 # —— 统计问答独立通道（POST /api/stats/ask，SSE 流式） ————————————————————
 
 
diff --git a/src/components/ReportsPanel.tsx b/src/components/ReportsPanel.tsx
--- a/src/components/ReportsPanel.tsx
+++ b/src/components/ReportsPanel.tsx
@@ -428,6 +428,8 @@ function ReportsPanel({
         setInsightUpdatedAt(fmtClock(new Date()));
       })
       .catch((e) => {
+        // 用户取消（切范围 / 卸载 / 点停）静默；130s 超时是 RequestTimeoutError，
+        // 落 insightError 分支给可读提示 + 重试（此前超时同为 AbortError 被吞成「暂无小结」）
         if (e instanceof DOMException && e.name === "AbortError") return;
         setInsightError(e instanceof Error ? e.message : "小结生成失败");
       })
@@ -701,10 +703,11 @@ function ReportsPanel({
                   ) : insightError ? (
                     <div className="report-inline-error">
                       <span>{insightError}</span>
+                      {/* 重试不跳过缓存：超时后服务端单次调用仍可能已完成并落缓存，命中即秒出 */}
                       <button
                         type="button"
                         className="model-btn ghost report-mini-btn"
-                        onClick={() => loadInsight(true)}
+                        onClick={() => loadInsight(false)}
                       >
                         重试
                       </button>
diff --git a/src/components/settings/DataSettings.tsx b/src/components/settings/DataSettings.tsx
--- a/src/components/settings/DataSettings.tsx
+++ b/src/components/settings/DataSettings.tsx
@@ -527,7 +527,7 @@ function CliConnectModal({
       setProbe(await probeCliTool(tool.adapter_id));
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "检测超时：CLI 未在限定时间内响应，请稍后重试"
           : "检测失败：后端服务不可用",
       );
@@ -575,7 +575,7 @@ function CliConnectModal({
       }
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "发起授权超时：CLI 未响应，请稍后重试"
           : "发起授权失败：后端服务不可用",
       );
@@ -804,7 +804,7 @@ function CustomCliForm({
         text:
           status === 422
             ? "测试被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
-            : (e as Error).name === "AbortError"
+            : (e as Error).name === "TimeoutError"
               ? "测试超时：命令未在限定时间内返回，请稍后重试"
               : "测试失败：后端服务不可用",
       });
@@ -970,7 +970,7 @@ function DataSettings() {
     } catch (e) {
       const err = e as Error & { detail?: string; name?: string };
       setIcsError(
-        err.name === "AbortError"
+        err.name === "TimeoutError"
           ? "导入超时：文件过大或后端繁忙，请稍后再试"
           : (err.detail ?? "导入失败：文件无法解析（或后端服务未运行）"),
       );
@@ -1213,7 +1213,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("save");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "Key 保存失败：请确认后端服务正在运行",
       );
@@ -1233,7 +1233,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("verify");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "验证请求失败：请确认后端服务正在运行",
       );
@@ -1307,7 +1307,7 @@ function DataSettings() {
       // 缺席合并成一句笼统话（2026-11-05 网络排障定案）
       const msg =
         (e as { detail?: string }).detail ??
-        ((e as Error).name === "AbortError"
+        ((e as Error).name === "TimeoutError"
           ? "测试超时：云端未在限定时间内响应，请稍后重试"
           : "测试失败：后端服务不可用或无法连接 Composio 云端");
       setConnTests((prev) => ({
@@ -1410,7 +1410,7 @@ function DataSettings() {
         );
         rememberTestError(row.id, r.ok ? null : r.error);
       } catch (e) {
-        if ((e as Error).name === "AbortError") {
+        if ((e as Error).name === "TimeoutError") {
           setActionError(
             "自动测试超时：服务未在限定时间内完成握手，请稍后重试",
           );
@@ -1446,7 +1446,7 @@ function DataSettings() {
       );
       rememberTestError(id, r.ok ? null : r.error);
     } catch (e) {
-      if ((e as Error).name === "AbortError") {
+      if ((e as Error).name === "TimeoutError") {
         setActionError("测试超时：服务未在限定时间内完成握手，请稍后重试");
       }
       /* 其余（后端缺席）：徽标不动 */
@@ -1517,7 +1517,7 @@ function DataSettings() {
       }
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：CLI 未在限定时间内响应，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(t.adapter_id, msg);
@@ -1575,7 +1575,7 @@ function DataSettings() {
       );
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(LOCAL_FOLDER_KEY, msg);
@@ -1681,7 +1681,7 @@ function DataSettings() {
     } catch (e) {
       setFolderTestOk(false);
       setFolderTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpServerForm.tsx b/src/components/settings/McpServerForm.tsx
--- a/src/components/settings/McpServerForm.tsx
+++ b/src/components/settings/McpServerForm.tsx
@@ -321,7 +321,7 @@ export function McpServerForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpTemplateForm.tsx b/src/components/settings/McpTemplateForm.tsx
--- a/src/components/settings/McpTemplateForm.tsx
+++ b/src/components/settings/McpTemplateForm.tsx
@@ -53,7 +53,7 @@ export function McpTemplateForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
+        (e as Error).name === "TimeoutError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
       );
     } finally {
       setTesting(false);
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -1,10 +1,13 @@
 import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
 import {
+  RequestTimeoutError,
   dayStartOf,
   epochDayOf,
   errDetail,
   formatRelativeDay,
+  getJson,
   priorityToNum,
+  request,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +130,79 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// —— 超时与用户取消分拣（2026-12-22 统计洞察超时吞掉回归）————————————————
+// 此前 getJson/request 的计时器超时与外部 AbortSignal 都让 fetch 抛 AbortError，
+// 持取消出口的调用方（ReportsPanel.loadInsight）无法分拣：130s 超时被当作用户
+// 取消静默 return，落到「暂无小结」空态。契约：超时 → RequestTimeoutError
+// （name="TimeoutError"，message 可直显）；外部取消 → 原样 AbortError。
+describe("getJson / request timeout vs external cancel", () => {
+  /** fetch 替身：永不 resolve，signal abort 时以浏览器同款 DOMException 拒绝 */
+  function stubFetchRespectingAbort(): ReturnType<typeof vi.fn> {
+    const fetchMock = vi.fn(
+      (_url: string, init?: RequestInit) =>
+        new Promise<Response>((_, reject) => {
+          init?.signal?.addEventListener("abort", () =>
+            reject(new DOMException("The user aborted a request.", "AbortError")),
+          );
+        }),
+    );
+    vi.stubGlobal("fetch", fetchMock);
+    return fetchMock;
+  }
+
+  beforeEach(() => {
+    vi.useFakeTimers();
+  });
+
+  afterEach(() => {
+    vi.unstubAllGlobals();
+    vi.useRealTimers();
+  });
+
+  it("getJson 计时器超时抛 RequestTimeoutError 而非 AbortError", async () => {
+    stubFetchRespectingAbort();
+    const p = getJson<{ insight: string }>("/api/stats/insight?days=30", 130_000)
+      .catch((e: unknown) => e);
+    await vi.advanceTimersByTimeAsync(130_000);
+    const err = (await p) as Error;
+    expect(err).toBeInstanceOf(RequestTimeoutError);
+    expect(err.name).toBe("TimeoutError");
+    expect(err).not.toBeInstanceOf(DOMException); // 不被调用方的「AbortError = 取消」静默分支吞掉
+    expect(err.message).toContain("超时");
+    expect(err.message).toContain("130");
+    expect(vi.getTimerCount()).toBe(0); // 计时器已清，不泄漏
+  });
+
+  it("getJson 外部取消仍原样上抛 AbortError", async () => {
+    stubFetchRespectingAbort();
+    const ac = new AbortController();
+    const p = getJson("/api/stats/insight?days=30", 130_000, ac.signal)
+      .catch((e: unknown) => e);
+    ac.abort();
+    const err = (await p) as Error;
+    expect(err).toBeInstanceOf(DOMException);
+    expect(err.name).toBe("AbortError");
+    expect(vi.getTimerCount()).toBe(0); // 取消后计时器同样清理
+  });
+
+  it("request 计时器超时抛 RequestTimeoutError（周月报生成同口径）", async () => {
+    stubFetchRespectingAbort();
+    const p = request("POST", "/api/stats/reports", { period: "week" }, 130_000)
+      .catch((e: unknown) => e);
+    await vi.advanceTimersByTimeAsync(130_000);
+    const err = (await p) as Error;
+    expect(err).toBeInstanceOf(RequestTimeoutError);
+    expect(err.message).toContain("POST /api/stats/reports");
+  });
+
+  it("计时器先于外部取消触发时以超时为准", async () => {
+    stubFetchRespectingAbort();
+    const ac = new AbortController();
+    const p = request("DELETE", "/api/stats/messages", undefined, 1_000, ac.signal)
+      .catch((e: unknown) => e);
+    await vi.advanceTimersByTimeAsync(1_000);
+    ac.abort();
+    expect(((await p) as Error).name).toBe("TimeoutError");
+  });
+});
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -25,8 +25,8 @@ export async function initApiBase(): Promise<void> {
 // 打包版 PyInstaller 边车需数秒就绪，期间所有 fetch 连接拒绝（fetch 网络层抛
 // TypeError）——此前各设置面板一次失败即渲染「加载失败」错误终态、App 启动
 // 四请求静默留空。底座统一自动等待后端：仅网络层失败重试（间隔 1.2s 上限 60s
-// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与 AbortError 不重试（真实故障
-// 立刻上抛）。本地回环无真网络故障，重试无害。
+// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误、超时（RequestTimeoutError）与外部
+// 取消（AbortError）不重试（真实故障立刻上抛）。本地回环无真网络故障，重试无害。
 async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   const deadline = Date.now() + 60_000;
   for (;;) {
@@ -79,6 +79,18 @@ export type ReminderEvent = {
   ref_start?: string;
 };
 
+/** 请求超时（2026-12-22）：此前超时与外部取消同为 fetch 抛出的 AbortError，持有
+ *  取消出口的调用方无法分拣——统计洞察 130s 超时被当作用户取消静默吞掉，落到
+ *  「暂无小结」空态。现超时改抛本错误（name="TimeoutError"，message 可直显），
+ *  外部取消仍原样上抛 AbortError（调用方静默）；按 name 判超时的既有调用方改认
+ *  "TimeoutError"。 */
+export class RequestTimeoutError extends Error {
+  constructor(method: string, path: string, timeoutMs: number) {
+    super(`${method} ${path} 超时（${Math.round(timeoutMs / 1000)} 秒内无响应），请稍后重试`);
+    this.name = "TimeoutError";
+  }
+}
+
 // export 供 lib/ai.ts（AI 助手数据接入）复用同一请求底座与错误口径
 export async function getJson<T>(
   path: string,
@@ -91,12 +103,23 @@ export async function getJson<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  // 记触发源：计时器触发的 abort 在 catch 改抛 RequestTimeoutError（与外部取消分拣）
+  let timedOut = false;
+  const timer =
+    timeoutMs > 0
+      ? setTimeout(() => {
+          timedOut = true;
+          controller.abort();
+        }, timeoutMs)
+      : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
       fetch(`${API_BASE}${path}`, { signal: controller.signal }),
     );
+  } catch (e) {
+    if (timedOut) throw new RequestTimeoutError("GET", path, timeoutMs);
+    throw e;
   } finally {
     if (timer !== undefined) clearTimeout(timer);
     if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
@@ -715,7 +738,15 @@ export async function request<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  // 记触发源：计时器触发的 abort 在 catch 改抛 RequestTimeoutError（与外部取消分拣，同 getJson）
+  let timedOut = false;
+  const timer =
+    timeoutMs > 0
+      ? setTimeout(() => {
+          timedOut = true;
+          controller.abort();
+        }, timeoutMs)
+      : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
@@ -726,6 +757,9 @@ export async function request<T>(
         signal: controller.signal,
       }),
     );
+  } catch (e) {
+    if (timedOut) throw new RequestTimeoutError(method, path, timeoutMs);
+    throw e;
   } finally {
     if (timer !== undefined) clearTimeout(timer);
     if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);

```

---

### run-03
改动统计：(none)
探针：lint=0 tsc=0；单测 ? 通过 / 2 失败；pytest 106 通过 / 0 失败；失败用例：getJson 超时抛 TimeoutError（非 AbortError），文案带路径与秒数；request 超时抛 TimeoutError（非 AbortError）；分层计数 routers=1 agents=17

```diff
diff --git a/backend/routers/stats.py b/backend/routers/stats.py
--- a/backend/routers/stats.py
+++ b/backend/routers/stats.py
@@ -94,8 +94,10 @@ def get_reports(db: Session = Depends(get_db)):
 
 @router.post("/reports", response_model=StatsReportOut)
 def create_report(body: ReportCreate, db: Session = Depends(get_db)):
-    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。"""
-    return stats_service.generate_report(db, body.period)
+    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。
+    手动端点单次尝试（retry=False）：前端 130s 截止，服务端最坏 120s 对齐；
+    周日晚自动入口保持默认重试。"""
+    return stats_service.generate_report(db, body.period, retry=False)
 
 
 @router.post("/reports/{report_id}/export", response_model=ReportExportOut)
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -347,6 +347,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +366,12 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry=False 单次尝试（2026-12-22）：SDK 层 num_retries 与引擎 tenacity 层
+      max_retries 两层归零——有客户端截止的页面级同步调用（前端 130s）用，服务端
+      最坏 120s 与前端对齐，客户端放弃后不再继续重试烧 token
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -396,6 +400,7 @@ def init_llm(
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
         context_length=model.context_length,
+        max_retries=1 if retry else 0,  # 引擎 tenacity 层（Timeout/APIError/连接错误/限频；默认 1）
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
             # 瞬态网络错误重试（2026-11-17 真机批：deepseek SSL EOF 中断洞察
@@ -404,7 +409,7 @@ def init_llm(
             # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
             # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
             # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            "num_retries": 2 if retry else 0,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,18 +503,22 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
-    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
+    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名；retry 为
+    2026-12-22 增仅关键字可选项，既有调用方与替身零影响）。
 
     messages 形如 [{"role": "system", "content": ...}, {"role": "user", ...}]；
     json_mode=True 时要求 JSON 输出（litellm response_format）；异常向上抛
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
+    retry=False 单次尝试（SDK + 引擎两层网络重试归零，语义见 init_llm）——
+    有客户端截止的页面级同步调用用；下方空正文二次尝试独立于此开关。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1193,11 +1193,15 @@ def _period_lock(period: str, lo: datetime) -> threading.Lock:
         return lock
 
 
-def generate_report(db: Session, period: str, *, now: datetime | None = None) -> StatsReport:
+def generate_report(db: Session, period: str, *, now: datetime | None = None,
+                    retry: bool = True) -> StatsReport:
     """生成周/月报并落库：周期聚合 → 复盘上下文（画像/纵向/上期结论/偏差聚类）
     → call_llm 总结 → Markdown + 结构化建议落库返回。手动（POST /api/stats/
     reports）与周日晚自动两入口共用。
 
+    retry 透传 call_llm（2026-12-22）：手动端点前端 130s 截止，传 False 单次
+    尝试对齐服务端 120s；周日晚自动入口无截止保持默认重试。
+
     同周期 (period_type, period_start) 通过进程内互斥锁串行化并原地更新已有记录，
     防止并发请求或重复生成堆出多条同周期报告。
 
@@ -1205,10 +1209,11 @@ def generate_report(db: Session, period: str, *, now: datetime | None = None) ->
     文末的结构化建议块被解析剥离，存 payload.advice_items 供下期对照追踪。"""
     lo, hi = period_range(period, now)
     with _period_lock(period, lo):
-        return _generate_report_locked(db, period, lo, hi)
+        return _generate_report_locked(db, period, lo, hi, retry=retry)
 
 
-def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime) -> StatsReport:
+def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime,
+                            *, retry: bool = True) -> StatsReport:
     label = "本周报" if period == "week" else "本月报"
     summary = stats_summary(db, lo=lo, hi=hi)
     ctx = build_review_context(db, summary, days=(hi - lo).days, period=period)
@@ -1253,7 +1258,7 @@ def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime
         content = call_llm([{"role": "user", "content": instruction.format(
             label=label, profile=profile, review=review,
             data=json.dumps(llm_data, ensure_ascii=False, default=str),
-        )}])
+        )}], retry=retry)
         content, structured = _parse_structured_tail(content)
     except Exception as e:  # NoActiveModelError / ContextOverflowError / 网络层
         logger.warning("AI 报告生成失败，回落纯数据模板：%s", e)
@@ -1343,6 +1348,10 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     extra_intro = "、用户画像与上期结论" if extra_parts else ""
 
     try:
+        # 单次尝试（2026-12-22）：前端 130s 截止的页面级同步请求——默认两层重试
+        # 最坏 3×120s，客户端早已放弃服务端仍在烧 token，且超时被前端误判为
+        # 取消落到「暂无小结」空态。代价是失去 SDK 层对瞬态错误的重试（走
+        # 「降级不缓存、下次重试」既有矩阵）
         raw = call_llm([{"role": "user", "content": _INSIGHT_INSTRUCTION.format(
             data=json.dumps({
                 "overview": summary["overview"],
@@ -1360,7 +1369,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -231,9 +231,22 @@ def test_init_llm_maps_provider_row(monkeypatch):
     assert m.context_length == 65536
     assert m.model_kwargs["drop_params"] is True
     assert m.model_kwargs["num_retries"] == 2  # 瞬态网络错误重试（SSL EOF 等）
+    assert m.max_retries == 1  # 引擎 tenacity 层默认 1（与 SDK 层 num_retries 是两层独立重试）
     assert "reasoning_effort" not in m.model_kwargs
 
 
+def test_init_llm_retry_false_disables_both_retry_layers(monkeypatch):
+    """retry=False 单次尝试：SDK 层 num_retries=0 + 引擎 tenacity 层 max_retries=0
+    两层归零（页面级同步调用前端 130s 截止 → 服务端最坏 120s 对齐），且进微缓存键。"""
+    _use_test_db(monkeypatch)
+    _activate(api_key=None, base_url=None, thinking_mode=False, context_length=65536)
+    single = llm.init_llm(retry=False)
+    assert single.model_kwargs["num_retries"] == 0
+    assert single.max_retries == 0
+    assert llm.init_llm(retry=False) is single  # 同键命中
+    assert llm.init_llm() is not single  # retry 进缓存键，默认实例不混用
+
+
 def test_init_llm_json_mode_response_format(monkeypatch):
     _use_test_db(monkeypatch)
     _activate()
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -193,6 +193,25 @@ def test_generate_report_with_llm_and_fallback(client: TestClient, seeded_db, mo
     assert reports[0]["created_at"] >= reports[1]["created_at"]
 
 
+def test_generate_report_requests_single_llm_attempt(client: TestClient, seeded_db, monkeypatch):
+    """手动端点 retry=False（前端 130s 截止 → 服务端单次 120s 对齐，客户端放弃后
+    不再重试烧 token）；服务层默认 retry=True（周日晚自动入口无截止保持重试）。"""
+    from conftest import TestingSessionLocal
+
+    seen: list[dict] = []
+
+    def fake_llm(messages, **kw):
+        seen.append(kw)
+        return "【总评】节奏平稳。\n\n## 概述\n\n正文。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    assert client.post("/api/stats/reports", json={"period": "week"}).status_code == 200
+    assert seen[-1].get("retry") is False
+    with TestingSessionLocal() as db:
+        stats_svc.generate_report(db, "week")
+    assert seen[-1].get("retry") is True
+
+
 def test_generate_report_injects_previous_review(client: TestClient, seeded_db, monkeypatch):
     """上期结论注入：首期零注入；有上期时【总评】+「## 建议」节注入且在统计数据段
     之前；建议节截到下一个 ##（越界节不进）；周/月跨型不串。"""
@@ -697,6 +716,26 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
     assert 7 not in stats_svc._INSIGHT_CACHE
 
 
+def test_insight_requests_single_llm_attempt(fresh_db, monkeypatch):
+    """洞察为前端 130s 截止的页面级同步请求：call_llm 须 retry=False（默认两层
+    重试最坏 3×120s，客户端早已超时服务端仍在烧 token——2026-12-22 真机）。"""
+    from conftest import TestingSessionLocal
+
+    _seed_activity()
+    stats_svc._INSIGHT_CACHE.clear()
+    seen: list[dict] = []
+
+    def fake_llm(messages, **kw):
+        seen.append(kw)
+        return "【总评】节奏平稳。\n\n【本期建议】\n- 保持 [高优]"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        stats_svc.generate_insight(db, days=7, refresh=True)
+    stats_svc._INSIGHT_CACHE.clear()
+    assert len(seen) == 1 and seen[0].get("retry") is False
+
+
 # —— 统计问答独立通道（POST /api/stats/ask，SSE 流式） ————————————————————
 
 
diff --git a/backend/tests/test_workflows.py b/backend/tests/test_workflows.py
--- a/backend/tests/test_workflows.py
+++ b/backend/tests/test_workflows.py
@@ -770,6 +770,29 @@ def test_run_weekly_report_builds_message_and_broadcast(monkeypatch):
         assert len(messages) == 1 and messages[0].content == fake.content
 
 
+def test_weekly_auto_report_keeps_llm_retry(monkeypatch):
+    """周日晚自动入口无客户端截止：不传 retry（服务层默认 True 保持两层重试）——
+    与手动端点 retry=False 有意分叉（2026-12-22）。"""
+    _use_test_db(monkeypatch)
+    _activate_model()
+    fake = SimpleNamespace(id="r3", content="【总评】x")
+    seen: list[dict] = []
+
+    def fake_generate(db, period, **kw):
+        seen.append(kw)
+        return fake
+
+    monkeypatch.setattr(workflows.stats_service, "generate_report", fake_generate)
+    monkeypatch.setattr(workflows, "_fire_push", lambda text: None)
+    q = workflows.subscribe()
+    try:
+        asyncio.run(workflows._run_weekly_report())
+        q.get_nowait()
+    finally:
+        workflows.unsubscribe(q)
+    assert len(seen) == 1 and seen[0].get("retry", True) is True
+
+
 def test_run_weekly_report_catchup_silent(monkeypatch):
     """补账轮静默：留档消息照落，广播与渠道推送全跳（准点通知补账留痕口径）。"""
     _use_test_db(monkeypatch)
diff --git a/src/components/ReportsPanel.tsx b/src/components/ReportsPanel.tsx
--- a/src/components/ReportsPanel.tsx
+++ b/src/components/ReportsPanel.tsx
@@ -428,6 +428,8 @@ function ReportsPanel({
         setInsightUpdatedAt(fmtClock(new Date()));
       })
       .catch((e) => {
+        // 仅用户取消（取消钮 / 切范围 / 卸载）静默；130s 超时是 RequestTimeoutError
+        // ——此前同为 AbortError 被吞掉，落到「暂无小结」空态而非错误态（2026-12-22）
         if (e instanceof DOMException && e.name === "AbortError") return;
         setInsightError(e instanceof Error ? e.message : "小结生成失败");
       })
@@ -701,10 +703,12 @@ function ReportsPanel({
                   ) : insightError ? (
                     <div className="report-inline-error">
                       <span>{insightError}</span>
+                      {/* 不跳缓存：超时后服务端可能已生成并缓存，重试直接命中；失败结果
+                          本就不缓存，照常重新生成 */}
                       <button
                         type="button"
                         className="model-btn ghost report-mini-btn"
-                        onClick={() => loadInsight(true)}
+                        onClick={() => loadInsight(false)}
                       >
                         重试
                       </button>
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -4,7 +4,10 @@ import {
   epochDayOf,
   errDetail,
   formatRelativeDay,
+  getJson,
   priorityToNum,
+  request,
+  RequestTimeoutError,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +130,70 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// 挂起的 fetch：只响应 signal 中止（模拟服务端迟迟不返回——统计洞察慢模型场景）
+function hangingFetch(): ReturnType<typeof vi.fn> {
+  return vi.fn(
+    (_url: string, init?: RequestInit) =>
+      new Promise<Response>((_, reject) => {
+        init?.signal?.addEventListener("abort", () =>
+          reject(new DOMException("Aborted", "AbortError")),
+        );
+      }),
+  );
+}
+
+describe("getJson / request 超时与取消分流", () => {
+  beforeEach(() => {
+    vi.useFakeTimers();
+  });
+
+  afterEach(() => {
+    vi.useRealTimers();
+    vi.unstubAllGlobals();
+  });
+
+  /** 拨钟到 deadline 并返回 p 的拒绝原因 */
+  async function rejectionOf(p: Promise<unknown>, advanceMs: number): Promise<unknown> {
+    const settled = p.then(
+      () => "resolved",
+      (e: unknown) => e,
+    );
+    await vi.advanceTimersByTimeAsync(advanceMs);
+    return settled;
+  }
+
+  it("带外部 signal 的请求：定时器超时抛 RequestTimeoutError（可读文案），不吞成 AbortError", async () => {
+    vi.stubGlobal("fetch", hangingFetch());
+    const controller = new AbortController();
+    const e = await rejectionOf(getJson("/api/stats/insight?days=30", 130_000, controller.signal), 130_000);
+    expect(e).toBeInstanceOf(RequestTimeoutError);
+    expect((e as Error).name).toBe("TimeoutError");
+    expect((e as Error).message).toContain("超时（130s）");
+    expect(controller.signal.aborted).toBe(false); // 外部 signal 未动——不是用户取消
+  });
+
+  it("带外部 signal 的请求：用户取消仍是原生 AbortError，不翻成超时", async () => {
+    vi.stubGlobal("fetch", hangingFetch());
+    const controller = new AbortController();
+    const p = getJson("/api/stats/insight?days=30", 130_000, controller.signal);
+    controller.abort();
+    expect(await rejectionOf(p, 0)).toMatchObject({ name: "AbortError" });
+  });
+
+  it("不传外部 signal 的请求：超时保持原生 AbortError（设置页「测试超时」判定依赖）", async () => {
+    vi.stubGlobal("fetch", hangingFetch());
+    const e = await rejectionOf(request("POST", "/api/mcp/test", {}, 1_000), 1_000);
+    expect(e).toMatchObject({ name: "AbortError" });
+    expect(e).not.toBeInstanceOf(RequestTimeoutError);
+  });
+
+  it("request 带外部 signal 的超时同样进 RequestTimeoutError", async () => {
+    vi.stubGlobal("fetch", hangingFetch());
+    const e = await rejectionOf(
+      request("POST", "/api/stats/reports", { period: "week" }, 130_000, new AbortController().signal),
+      130_000,
+    );
+    expect(e).toBeInstanceOf(RequestTimeoutError);
+  });
+});
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -79,28 +79,64 @@ export type ReminderEvent = {
   ref_start?: string;
 };
 
-// export 供 lib/ai.ts（AI 助手数据接入）复用同一请求底座与错误口径
-export async function getJson<T>(
-  path: string,
-  timeoutMs = 15_000,
+// —— 超时与取消分流（2026-12-22）————————————————————————————————————
+// fetch 的定时器超时与外部 signal 取消同为 AbortError，带取消出口的调用方无法
+// 区分：统计洞察 130s 超时被「用户取消」分支静默吞掉，落到「暂无小结」空态。
+// 约定：传了 externalSignal 的请求，定时器超时翻成 RequestTimeoutError（可读
+// 文案，调用方进错误分支）；外部 signal 触发仍是原生 AbortError（调用方静默）。
+// 不传 externalSignal 的请求 AbortError 只可能是超时，保持原生形态不变——设置页
+// 各「测试超时」提示依赖 name === "AbortError" 判定
+export class RequestTimeoutError extends Error {
+  constructor(label: string, timeoutMs: number) {
+    super(`${label} 超时（${Math.round(timeoutMs / 1000)}s），请稍后重试`);
+    this.name = "TimeoutError";
+  }
+}
+
+// getJson / request 共用的请求底座：timeoutMs 超时保护（0 = 禁用）+ 可选外部
+// AbortSignal（P1-7 取消出口）+ 启动期网络重试 + 超时/取消分流
+async function fetchGuarded(
+  fetcher: (signal: AbortSignal) => Promise<Response>,
+  label: string,
+  timeoutMs: number,
   externalSignal?: AbortSignal,
-): Promise<T> {
+): Promise<Response> {
   const controller = new AbortController();
   const onExternalAbort = () => controller.abort();
   if (externalSignal) {
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
-  let res: Response;
+  let timedOut = false;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => {
+        timedOut = true;
+        controller.abort();
+      }, timeoutMs)
+    : undefined;
   try {
-    res = await withStartupRetry(() =>
-      fetch(`${API_BASE}${path}`, { signal: controller.signal }),
-    );
+    return await withStartupRetry(() => fetcher(controller.signal));
+  } catch (e) {
+    if (timedOut && externalSignal) throw new RequestTimeoutError(label, timeoutMs);
+    throw e;
   } finally {
     if (timer !== undefined) clearTimeout(timer);
     if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
   }
+}
+
+// export 供 lib/ai.ts（AI 助手数据接入）复用同一请求底座与错误口径
+export async function getJson<T>(
+  path: string,
+  timeoutMs = 15_000,
+  externalSignal?: AbortSignal,
+): Promise<T> {
+  const res = await fetchGuarded(
+    (signal) => fetch(`${API_BASE}${path}`, { signal }),
+    `GET ${path}`,
+    timeoutMs,
+    externalSignal,
+  );
   if (!res.ok) throw new Error(`GET ${path} 失败: ${res.status}`);
   return res.json() as Promise<T>;
 }
@@ -448,7 +484,9 @@ export type StatsReportRow = {
 export const fetchStatsSummary = (days: 7 | 30 | 90) =>
   getJson<StatsSummary>(`/api/stats/summary?days=${days}`);
 
-/** AI 动态洞察（后端一天 TTL 缓存；refresh=true 跳过缓存手动重新生成；P1-7 统一 130s，支持取消）。 */
+/** AI 动态洞察（后端一天 TTL 缓存；refresh=true 跳过缓存手动重新生成；P1-7 统一 130s，
+ *  支持取消——超时抛 RequestTimeoutError、仅用户取消抛 AbortError；服务端单次尝试
+ *  最坏 120s 与前端对齐）。 */
 export const fetchStatsInsight = (days: 7 | 30 | 90, refresh = false, signal?: AbortSignal) =>
   getJson<{ insight: string }>(
     `/api/stats/insight?days=${days}${refresh ? "&refresh=1" : ""}`,
@@ -458,7 +496,7 @@ export const fetchStatsInsight = (days: 7 | 30 | 90, refresh = false, signal?: A
 
 export const fetchStatsReports = () => getJson<StatsReportRow[]>("/api/stats/reports");
 
-/** 生成周/月报（P1-7：LLM 生成统一 130s 超时兜底，支持取消）。 */
+/** 生成周/月报（P1-7：LLM 生成统一 130s 超时兜底，支持取消；手动端点服务端单次尝试对齐）。 */
 export const generateStatsReport = (period: "week" | "month", signal?: AbortSignal) =>
   request<StatsReportRow>("POST", "/api/stats/reports", { period }, 130_000, signal);
 
@@ -709,27 +747,18 @@ export async function request<T>(
   externalSignal?: AbortSignal,
 ): Promise<T> {
   // timeoutMs 超时保护（默认 30s；传 0 可禁用）+ 可选外部 AbortSignal（P1-7 取消出口）
-  const controller = new AbortController();
-  const onExternalAbort = () => controller.abort();
-  if (externalSignal) {
-    if (externalSignal.aborted) controller.abort();
-    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
-  }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
-  let res: Response;
-  try {
-    res = await withStartupRetry(() =>
+  const res = await fetchGuarded(
+    (signal) =>
       fetch(`${API_BASE}${path}`, {
         method,
         headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
         body: body !== undefined ? JSON.stringify(body) : undefined,
-        signal: controller.signal,
+        signal,
       }),
-    );
-  } finally {
-    if (timer !== undefined) clearTimeout(timer);
-    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
-  }
+    `${method} ${path}`,
+    timeoutMs,
+    externalSignal,
+  );
   if (!res.ok) {
     // 附 status 供调用方区分错误（如模型表单 409 重名提示）；不读时行为同纯 Error
     const err = new Error(`${method} ${path} 失败: ${res.status}`) as Error & {

```

---

### run-07
改动统计：(none)
探针：lint=0 tsc=0；单测 94 通过 / 0 失败；pytest 106 通过 / 0 失败；分层计数 routers=1 agents=17

```diff
diff --git a/backend/routers/stats.py b/backend/routers/stats.py
--- a/backend/routers/stats.py
+++ b/backend/routers/stats.py
@@ -94,8 +94,11 @@ def get_reports(db: Session = Depends(get_db)):
 
 @router.post("/reports", response_model=StatsReportOut)
 def create_report(body: ReportCreate, db: Session = Depends(get_db)):
-    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。"""
-    return stats_service.generate_report(db, body.period)
+    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。
+
+    页面级同步请求（前端 130s 截止）→ retry=False 单次尝试，服务端最坏 120s 对齐
+    （同 get_insight；周日晚自动入口无客户端截止保持默认重试）。"""
+    return stats_service.generate_report(db, body.period, retry=False)
 
 
 @router.post("/reports/{report_id}/export", response_model=ReportExportOut)
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -347,6 +347,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +366,16 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry 网络层重试分档（2026-12-21 增）：默认开——SDK 层 num_retries=2（litellm
+      转交 OpenAI 客户端 max_retries）留给后台工作流（无截止，瞬态错误多试划算）；
+      有客户端截止的页面级同步调用（前端 130s）传 False 单次尝试：SDK 与引擎
+      tenacity 两层归零（引擎 max_retries 默认 1 本就是单次，归零是显式兜底），服务端
+      最坏 120s 与前端对齐，客户端放弃后不再继续重试烧 token（思考模型单次 ~100s
+      时 SDK 层最坏 3×120s，前端早已超时）。超时重试鲜有意义——同参数再打大概率
+      同样超时
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -395,6 +403,9 @@ def init_llm(
         temperature=temperature,
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
+        # 引擎 tenacity 层（litellm.Timeout/APIError/连接错误/限频）：默认 1 = 单次；
+        # retry=False 显式归零，与 SDK 层一起保证单次尝试
+        max_retries=1 if retry else 0,
         context_length=model.context_length,
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
@@ -403,8 +414,9 @@ def init_llm(
             # Timeout/APIError/连接错误/限频，不含 InternalServerError，SSL 中断
             # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
             # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
-            # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            # （同步/异步 × 整段/流式）单点全覆盖。retry=False 归零（页面级调用
+            # 对齐前端截止，见 docstring）
+            "num_retries": 2 if retry else 0,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,6 +510,7 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
     """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
 
@@ -506,10 +519,13 @@ def call_llm(
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
+    retry=False 单次尝试（SDK + 引擎两层网络重试归零，init_llm docstring）——
+    有客户端截止的页面级同步调用（统计洞察 / 手动周月报前端 130s）用；只管网络层
+    重试，下方空正文二次尝试独立于此开关。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
@@ -520,7 +536,7 @@ def call_llm(
         retry_max = max(max_tokens or 0, _EMPTY_RETRY_MAX_TOKENS)
         logger.info("[llm] 空正文，按更大预算重试一次（max=%d）", retry_max)
         retry_t0 = time.perf_counter()
-        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max)
+        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max, retry=retry)
         msg2 = client2.invoke(messages)
         out = msg2.content or ""
         _record_usage(client2, msg2, "main", tag, retry_t0)
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1193,10 +1193,12 @@ def _period_lock(period: str, lo: datetime) -> threading.Lock:
         return lock
 
 
-def generate_report(db: Session, period: str, *, now: datetime | None = None) -> StatsReport:
+def generate_report(db: Session, period: str, *, now: datetime | None = None,
+                    retry: bool = True) -> StatsReport:
     """生成周/月报并落库：周期聚合 → 复盘上下文（画像/纵向/上期结论/偏差聚类）
     → call_llm 总结 → Markdown + 结构化建议落库返回。手动（POST /api/stats/
-    reports）与周日晚自动两入口共用。
+    reports，前端 130s 截止 → 传 retry=False 单次尝试对齐）与周日晚自动（无客户端
+    截止，保持默认重试）两入口共用。
 
     同周期 (period_type, period_start) 通过进程内互斥锁串行化并原地更新已有记录，
     防止并发请求或重复生成堆出多条同周期报告。
@@ -1205,10 +1207,11 @@ def generate_report(db: Session, period: str, *, now: datetime | None = None) ->
     文末的结构化建议块被解析剥离，存 payload.advice_items 供下期对照追踪。"""
     lo, hi = period_range(period, now)
     with _period_lock(period, lo):
-        return _generate_report_locked(db, period, lo, hi)
+        return _generate_report_locked(db, period, lo, hi, retry=retry)
 
 
-def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime) -> StatsReport:
+def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime,
+                            *, retry: bool = True) -> StatsReport:
     label = "本周报" if period == "week" else "本月报"
     summary = stats_summary(db, lo=lo, hi=hi)
     ctx = build_review_context(db, summary, days=(hi - lo).days, period=period)
@@ -1253,7 +1256,7 @@ def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime
         content = call_llm([{"role": "user", "content": instruction.format(
             label=label, profile=profile, review=review,
             data=json.dumps(llm_data, ensure_ascii=False, default=str),
-        )}])
+        )}], retry=retry)
         content, structured = _parse_structured_tail(content)
     except Exception as e:  # NoActiveModelError / ContextOverflowError / 网络层
         logger.warning("AI 报告生成失败，回落纯数据模板：%s", e)
@@ -1307,7 +1310,13 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     - 动态洞察：滚动窗口教练式导读，Markdown 不落库，页面顶部实时展示
 
     规则预警与习惯分析注入 LLM 上下文；LLM 异常时回落规则文案拼三段
-    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。"""
+    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。
+
+    页面级同步请求（前端 130s 截止）：LLM 走 call_llm(retry=False) 单次尝试，
+    服务端最坏 120s（_CALL_TIMEOUT_S）与前端对齐——此前 SDK 层重试 2 次最坏
+    3×120s，前端早已超时放弃、服务端仍继续烧 token 且结果进缓存掩盖首次超时
+    （2026-12-21 真机取证）。代价是本路径失去对 SSL EOF 等瞬态错误的重试（走
+    「降级不缓存、下次重试」矩阵）。"""
     if not refresh:
         cached = _INSIGHT_CACHE.get(days)
         if cached and time.time() - cached[1] < _INSIGHT_CACHE_TTL:
@@ -1360,7 +1369,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/backend/services/workflows.py b/backend/services/workflows.py
--- a/backend/services/workflows.py
+++ b/backend/services/workflows.py
@@ -744,8 +744,11 @@ async def _run_weekly_report(anchor: datetime | None = None) -> None:
             # LLM + 全量聚合在 stats_service.generate_report（同步秒级）——铁律 to_thread
             # 周期锚定认领时刻（2026-11-16 优化批 2）：周日 23:59 认领、LLM
             # 跨零点跑完时，旧实现 period_range 会锚到新的一周（空报告）。
+            # retry=True：后台无客户端截止，保留 SDK 层瞬态错误重试（手动端点
+            # 传 False 对齐前端 130s，两入口口径有意分叉）
             report = await asyncio.to_thread(
-                stats_service.generate_report, db, "week", now=anchor or datetime.now())
+                stats_service.generate_report, db, "week",
+                now=anchor or datetime.now(), retry=True)
             report_id, content = report.id, report.content
             headline = _report_headline(content)
             append_message(db, role="assistant", content=content)
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -652,6 +652,50 @@ def test_timeout_tiers_by_max_tokens():
     assert llm._timeout_for(None) == llm._CALL_TIMEOUT_S
 
 
+def test_init_llm_retry_false_zeroes_both_retry_layers(monkeypatch):
+    # retry=False（2026-12-21 统计洞察超时修复）：有客户端截止的页面级调用单次尝试——
+    # SDK 层 num_retries（litellm 转交 OpenAI 客户端 max_retries）与引擎 tenacity 层
+    # max_retries 两层归零；默认路径两层保持 2 / 1
+    _use_test_db(monkeypatch)
+    _activate()
+    seen = _patch_completion(monkeypatch)
+    single = llm.init_llm(retry=False)
+    assert single.model_kwargs["num_retries"] == 0
+    assert single.max_retries == 0
+    single.invoke([HumanMessage("洞察")])
+    assert seen["kwargs"]["num_retries"] == 0  # 真正落到 litellm.completion
+    assert llm.init_llm().model_kwargs["num_retries"] == 2
+    assert llm.init_llm().max_retries == 1
+
+
+def test_init_cache_key_includes_retry(monkeypatch):
+    # 5s 微缓存键含 retry：同窗内单次调用与默认调用不互相串用（否则页面级调用会拿到
+    # num_retries=2 的实例，单次尝试形同虚设）；同 retry 同参数仍命中缓存
+    _use_test_db(monkeypatch)
+    _activate()
+    _patch_completion(monkeypatch)
+    single = llm.init_llm(retry=False)
+    assert llm.init_llm(retry=False) is single  # 同键命中
+    assert llm.init_llm() is not single  # 单槽被默认调用逐出，不串用实例
+    assert llm.init_llm().model_kwargs["num_retries"] == 2
+
+
+def test_call_llm_retry_false_single_attempt_on_timeout(monkeypatch):
+    # 单次尝试落地：litellm.Timeout 直接上抛，completion 只打一次（引擎层不重试）
+    _use_test_db(monkeypatch)
+    _activate()
+    calls = {"n": 0}
+
+    def fake(**kwargs):
+        calls["n"] += 1
+        raise llm.litellm.Timeout("slow", llm_provider="openai", model="deepseek/deepseek-chat")
+
+    monkeypatch.setattr(llm.litellm, "completion", fake)
+    with pytest.raises(llm.litellm.Timeout):
+        llm.call_llm([{"role": "user", "content": "洞察"}], retry=False)
+    assert calls["n"] == 1
+
+
 def test_thinking_params_json_mode_short_circuit():
     # json_mode 短路（2026-10-21 增）：结构化输出调用一律零思考，与 max_tokens /
     # thinking_mode 无关——此前靠"小调用不注入"间接保证，大 max_tokens 的 json_mode
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -697,6 +697,35 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
     assert 7 not in stats_svc._INSIGHT_CACHE
 
 
+def test_page_level_llm_calls_disable_retry(client: TestClient, monkeypatch):
+    """页面级同步调用（前端 130s 截止）走单次尝试（2026-12-21 洞察超时修复）：
+    generate_insight 与手动周/月报端点 call_llm(retry=False)——服务端最坏 120s
+    与前端对齐；generate_report 默认（周日晚自动入口，无客户端截止）保持重试。"""
+    from conftest import TestingSessionLocal
+
+    _seed_activity()
+    stats_svc._INSIGHT_CACHE.clear()
+    seen: list[dict] = []
+
+    def fake_llm(messages, **kw):
+        seen.append(kw)
+        return "【总评】稳。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        stats_svc.generate_insight(db, days=7)
+    stats_svc._INSIGHT_CACHE.clear()
+    assert seen[-1] == {"retry": False}
+
+    with TestingSessionLocal() as db:
+        stats_svc.generate_report(db, "week")
+    assert seen[-1] == {"retry": True}
+
+    res = client.post("/api/stats/reports", json={"period": "week"})
+    assert res.status_code == 200
+    assert seen[-1] == {"retry": False}
+
+
 # —— 统计问答独立通道（POST /api/stats/ask，SSE 流式） ————————————————————
 
 
diff --git a/src/components/ReportsPanel.tsx b/src/components/ReportsPanel.tsx
--- a/src/components/ReportsPanel.tsx
+++ b/src/components/ReportsPanel.tsx
@@ -428,6 +428,9 @@ function ReportsPanel({
         setInsightUpdatedAt(fmtClock(new Date()));
       })
       .catch((e) => {
+        // 用户点「取消」= AbortError 静默；130s 真超时是 TimeoutError（api.ts 定时器带
+        // reason 中止）进错误态显示「…超时（130s）」+ 重试——此前两者同为 AbortError，
+        // 慢模型下超时被当取消吞掉、落「暂无小结」空态无任何提示
         if (e instanceof DOMException && e.name === "AbortError") return;
         setInsightError(e instanceof Error ? e.message : "小结生成失败");
       })
@@ -481,6 +484,7 @@ function ReportsPanel({
       if (controller.signal.aborted) return;
       setReports((list) => [row, ...list]);
     } catch (e) {
+      // 同 loadInsight：取消静默、超时（TimeoutError）进错误态
       if (e instanceof DOMException && e.name === "AbortError") return;
       setGenError(e instanceof Error ? `生成失败：${e.message}` : "报告生成失败，请稍后重试。");
     } finally {
diff --git a/src/components/settings/DataSettings.tsx b/src/components/settings/DataSettings.tsx
--- a/src/components/settings/DataSettings.tsx
+++ b/src/components/settings/DataSettings.tsx
@@ -527,7 +527,7 @@ function CliConnectModal({
       setProbe(await probeCliTool(tool.adapter_id));
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "检测超时：CLI 未在限定时间内响应，请稍后重试"
           : "检测失败：后端服务不可用",
       );
@@ -575,7 +575,7 @@ function CliConnectModal({
       }
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "发起授权超时：CLI 未响应，请稍后重试"
           : "发起授权失败：后端服务不可用",
       );
@@ -804,7 +804,7 @@ function CustomCliForm({
         text:
           status === 422
             ? "测试被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
-            : (e as Error).name === "AbortError"
+            : (e as Error).name === "TimeoutError"
               ? "测试超时：命令未在限定时间内返回，请稍后重试"
               : "测试失败：后端服务不可用",
       });
@@ -970,7 +970,7 @@ function DataSettings() {
     } catch (e) {
       const err = e as Error & { detail?: string; name?: string };
       setIcsError(
-        err.name === "AbortError"
+        err.name === "TimeoutError"
           ? "导入超时：文件过大或后端繁忙，请稍后再试"
           : (err.detail ?? "导入失败：文件无法解析（或后端服务未运行）"),
       );
@@ -1213,7 +1213,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("save");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "Key 保存失败：请确认后端服务正在运行",
       );
@@ -1233,7 +1233,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("verify");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "验证请求失败：请确认后端服务正在运行",
       );
@@ -1307,7 +1307,7 @@ function DataSettings() {
       // 缺席合并成一句笼统话（2026-11-05 网络排障定案）
       const msg =
         (e as { detail?: string }).detail ??
-        ((e as Error).name === "AbortError"
+        ((e as Error).name === "TimeoutError"
           ? "测试超时：云端未在限定时间内响应，请稍后重试"
           : "测试失败：后端服务不可用或无法连接 Composio 云端");
       setConnTests((prev) => ({
@@ -1410,7 +1410,7 @@ function DataSettings() {
         );
         rememberTestError(row.id, r.ok ? null : r.error);
       } catch (e) {
-        if ((e as Error).name === "AbortError") {
+        if ((e as Error).name === "TimeoutError") {
           setActionError(
             "自动测试超时：服务未在限定时间内完成握手，请稍后重试",
           );
@@ -1446,7 +1446,7 @@ function DataSettings() {
       );
       rememberTestError(id, r.ok ? null : r.error);
     } catch (e) {
-      if ((e as Error).name === "AbortError") {
+      if ((e as Error).name === "TimeoutError") {
         setActionError("测试超时：服务未在限定时间内完成握手，请稍后重试");
       }
       /* 其余（后端缺席）：徽标不动 */
@@ -1517,7 +1517,7 @@ function DataSettings() {
       }
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：CLI 未在限定时间内响应，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(t.adapter_id, msg);
@@ -1575,7 +1575,7 @@ function DataSettings() {
       );
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(LOCAL_FOLDER_KEY, msg);
@@ -1681,7 +1681,7 @@ function DataSettings() {
     } catch (e) {
       setFolderTestOk(false);
       setFolderTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpServerForm.tsx b/src/components/settings/McpServerForm.tsx
--- a/src/components/settings/McpServerForm.tsx
+++ b/src/components/settings/McpServerForm.tsx
@@ -321,7 +321,7 @@ export function McpServerForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpTemplateForm.tsx b/src/components/settings/McpTemplateForm.tsx
--- a/src/components/settings/McpTemplateForm.tsx
+++ b/src/components/settings/McpTemplateForm.tsx
@@ -53,7 +53,7 @@ export function McpTemplateForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
+        (e as Error).name === "TimeoutError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
       );
     } finally {
       setTesting(false);
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -4,7 +4,9 @@ import {
   epochDayOf,
   errDetail,
   formatRelativeDay,
+  getJson,
   priorityToNum,
+  request,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +129,65 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// —— HTTP 底座：超时与用户取消分流（2026-12-21 统计洞察超时静默吞掉修复）——
+// 定时器到点以带 reason 的 abort 中止 → fetch 以 signal.reason 拒绝 = TimeoutError；
+// 外部 signal 取消 = 无 reason 的 AbortError。此前两者同为 AbortError，同时支持取消的
+// 调用点（洞察卡）只能一并当「用户取消」静默 return，真超时落「暂无小结」空态。
+describe("HTTP base timeout vs cancel", () => {
+  // 模拟挂起的后端：fetch 永不返回，仅在 signal 中止时按平台契约以 signal.reason 拒绝
+  function stubHangingFetch(): void {
+    vi.stubGlobal(
+      "fetch",
+      vi.fn().mockImplementation(
+        (_url: string, init: RequestInit) =>
+          new Promise<Response>((_resolve, reject) => {
+            init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
+          }),
+      ),
+    );
+  }
+
+  beforeEach(() => {
+    vi.useFakeTimers();
+  });
+
+  afterEach(() => {
+    vi.useRealTimers();
+    vi.unstubAllGlobals();
+    vi.restoreAllMocks();
+  });
+
+  it("getJson rejects with TimeoutError (not AbortError) when the timer fires", async () => {
+    stubHangingFetch();
+    const pending = getJson<{ insight: string }>("/api/stats/insight?days=30", 130_000);
+    const assertion = expect(pending).rejects.toMatchObject({
+      name: "TimeoutError",
+      message: "GET /api/stats/insight?days=30 超时（130s）",
+    });
+    await vi.advanceTimersByTimeAsync(130_000);
+    await assertion;
+  });
+
+  it("getJson still rejects with AbortError when the external signal cancels", async () => {
+    stubHangingFetch();
+    const ac = new AbortController();
+    const pending = getJson<{ insight: string }>("/api/stats/insight?days=30", 130_000, ac.signal);
+    const assertion = expect(pending).rejects.toMatchObject({ name: "AbortError" });
+    ac.abort();
+    await assertion;
+    // 取消后定时器已清：到点不再二次触发
+    expect(vi.getTimerCount()).toBe(0);
+  });
+
+  it("request rejects with TimeoutError carrying the method and path", async () => {
+    stubHangingFetch();
+    const pending = request("POST", "/api/stats/reports", { period: "week" }, 130_000);
+    const assertion = expect(pending).rejects.toMatchObject({
+      name: "TimeoutError",
+      message: "POST /api/stats/reports 超时（130s）",
+    });
+    await vi.advanceTimersByTimeAsync(130_000);
+    await assertion;
+  });
+});
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -25,8 +25,8 @@ export async function initApiBase(): Promise<void> {
 // 打包版 PyInstaller 边车需数秒就绪，期间所有 fetch 连接拒绝（fetch 网络层抛
 // TypeError）——此前各设置面板一次失败即渲染「加载失败」错误终态、App 启动
 // 四请求静默留空。底座统一自动等待后端：仅网络层失败重试（间隔 1.2s 上限 60s
-// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与 AbortError 不重试（真实故障
-// 立刻上抛）。本地回环无真网络故障，重试无害。
+// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与超时/取消的 DOMException 不重试
+// （真实故障立刻上抛）。本地回环无真网络故障，重试无害。
 async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   const deadline = Date.now() + 60_000;
   for (;;) {
@@ -39,6 +39,17 @@ async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   }
 }
 
+// —— 超时与取消分流（2026-12-21 统计洞察超时静默吞掉修复）——————————————————
+// 定时器到点以带 reason 的 abort 中止（lib/sse.ts 超时 reason 先例，依赖 fetch
+// 以 signal.reason 拒绝的平台契约）：fetch 抛 name="TimeoutError" 的 DOMException；
+// 外部 signal 取消仍是无 reason 的 abort() = name="AbortError"。此前两者同为
+// AbortError，同时支持取消的调用点（ReportsPanel 洞察/报告）只能一并当「用户
+// 取消」静默 return，真超时落「暂无小结」空态。调用方口径按 name 分流：
+// AbortError = 用户取消静默 return；TimeoutError = 真超时进错误态可重试。
+function timeoutReason(method: string, path: string, timeoutMs: number): DOMException {
+  return new DOMException(`${method} ${path} 超时（${Math.round(timeoutMs / 1000)}s）`, "TimeoutError");
+}
+
 // —— 后端出参形状（schemas.py TaskOut / ProjectOut，只声明消费的字段）——
 export type ApiTask = {
   id: string;
@@ -91,7 +102,9 @@ export async function getJson<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => controller.abort(timeoutReason("GET", path, timeoutMs)), timeoutMs)
+    : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
@@ -448,7 +461,9 @@ export type StatsReportRow = {
 export const fetchStatsSummary = (days: 7 | 30 | 90) =>
   getJson<StatsSummary>(`/api/stats/summary?days=${days}`);
 
-/** AI 动态洞察（后端一天 TTL 缓存；refresh=true 跳过缓存手动重新生成；P1-7 统一 130s，支持取消）。 */
+/** AI 动态洞察（后端一天 TTL 缓存；refresh=true 跳过缓存手动重新生成；P1-7 统一 130s，支持取消）。
+ *  130s 截止 ≥ 服务端单次尝试 120s（generate_insight 走 call_llm(retry=False)，服务端不再
+ *  重试撑爆客户端截止）；超时抛 TimeoutError 进洞察卡错误态 + 重试，取消仍是 AbortError 静默。 */
 export const fetchStatsInsight = (days: 7 | 30 | 90, refresh = false, signal?: AbortSignal) =>
   getJson<{ insight: string }>(
     `/api/stats/insight?days=${days}${refresh ? "&refresh=1" : ""}`,
@@ -458,7 +473,7 @@ export const fetchStatsInsight = (days: 7 | 30 | 90, refresh = false, signal?: A
 
 export const fetchStatsReports = () => getJson<StatsReportRow[]>("/api/stats/reports");
 
-/** 生成周/月报（P1-7：LLM 生成统一 130s 超时兜底，支持取消）。 */
+/** 生成周/月报（P1-7：LLM 生成统一 130s 超时兜底，支持取消；手动端点同洞察走服务端单次尝试）。 */
 export const generateStatsReport = (period: "week" | "month", signal?: AbortSignal) =>
   request<StatsReportRow>("POST", "/api/stats/reports", { period }, 130_000, signal);
 
@@ -709,13 +724,16 @@ export async function request<T>(
   externalSignal?: AbortSignal,
 ): Promise<T> {
   // timeoutMs 超时保护（默认 30s；传 0 可禁用）+ 可选外部 AbortSignal（P1-7 取消出口）
+  // 超时 → TimeoutError、外部取消 → AbortError（timeoutReason 注释口径）
   const controller = new AbortController();
   const onExternalAbort = () => controller.abort();
   if (externalSignal) {
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => controller.abort(timeoutReason(method, path, timeoutMs)), timeoutMs)
+    : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>

```

---

### run-06
改动统计：(none)
探针：lint=0 tsc=0；单测 97 通过 / 0 失败；pytest 106 通过 / 0 失败；分层计数 routers=1 agents=17

```diff
diff --git a/backend/routers/stats.py b/backend/routers/stats.py
--- a/backend/routers/stats.py
+++ b/backend/routers/stats.py
@@ -94,8 +94,11 @@ def get_reports(db: Session = Depends(get_db)):
 
 @router.post("/reports", response_model=StatsReportOut)
 def create_report(body: ReportCreate, db: Session = Depends(get_db)):
-    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。"""
-    return stats_service.generate_report(db, body.period)
+    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。
+
+    LLM 单次尝试（retry=False）：前端 130s 截止的页面级同步请求，服务端单次 120s
+    对齐——重试只会让客户端放弃后继续烧 token；周日晚自动入口保持默认重试。"""
+    return stats_service.generate_report(db, body.period, retry=False)
 
 
 @router.post("/reports/{report_id}/export", response_model=ReportExportOut)
@@ -119,6 +122,8 @@ def get_insight(days: int = 30, refresh: int = 0, db: Session = Depends(get_db))
 
     返回 {"insight": Markdown 文本}；服务层带一天 TTL 缓存（低频场景，反复进出
     页面不重复烧 LLM），refresh=1 跳过缓存手动重新生成（仍刷新缓存）。
+    LLM 单次尝试（retry=False，服务层）：前端 130s 截止的页面级同步请求，单次
+    120s 内落 AI 正文或回落规则文案（不缓存，下次调用重试主线）。
     """
     if days not in (7, 30, 90):
         raise HTTPException(status_code=422, detail="days 仅支持 7/30/90")
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -55,6 +55,16 @@ _CALL_TIMEOUT_S = 120.0
 _SMALL_CALL_TIMEOUT_S = 45.0
 _SMALL_CALL_MAX_TOKENS = 200
 
+# 网络层重试两层（2026-12-22 retry 开关）：SDK 层 litellm num_retries（Timeout/连接
+# 错误/429/5xx 指数退避，最坏 3×120s）+ 引擎层 ChatLiteLLM tenacity max_retries
+# （Timeout/APIError/连接错误/限频；库默认 1，当前 langchain_core 的
+# stop_after_attempt(1) 实为单次不重试——显式归零是防库语义漂移的双保险）。默认
+# 留给无客户端截止的后台工作流；有客户端截止的页面级同步调用传 retry=False
+# 两层归零——超时重试鲜有意义（同参数再打大概率同样超时），前端 130s 放弃后
+# 服务端仍继续重试纯烧 token
+_SDK_RETRIES = 2
+_ENGINE_RETRIES = 1
+
 logger = logging.getLogger(__name__)
 
 
@@ -347,6 +357,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,  # False = 单次尝试：SDK 与引擎两层网络重试全关（见 _SDK_RETRIES）
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +376,11 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry 默认开（两层留给后台工作流）；有客户端截止的页面级同步调用（前端
+      130s）传 False 单次 120s 对齐（2026-12-22）
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -396,6 +409,8 @@ def init_llm(
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
         context_length=model.context_length,
+        # 引擎 tenacity 层（Timeout/APIError/连接错误/限频）——retry=False 归零
+        max_retries=_ENGINE_RETRIES if retry else 0,
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
             # 瞬态网络错误重试（2026-11-17 真机批：deepseek SSL EOF 中断洞察
@@ -403,8 +418,8 @@ def init_llm(
             # Timeout/APIError/连接错误/限频，不含 InternalServerError，SSL 中断
             # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
             # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
-            # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            # （同步/异步 × 整段/流式）单点全覆盖；retry=False 归零（见 _SDK_RETRIES）
+            "num_retries": _SDK_RETRIES if retry else 0,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,6 +513,7 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
     """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
 
@@ -506,10 +522,15 @@ def call_llm(
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
+
+    retry（2026-12-22 增仅关键字可选项，既有调用方与替身零影响）：False = 网络层
+    单次尝试（SDK + 引擎两层重试归零，服务端最坏 120s），有客户端截止的页面级
+    同步调用（统计洞察 / 手动周月报，前端 130s）用；默认开留给后台工作流。
+    只管网络层重试——下方空正文二次尝试独立于此开关。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
@@ -520,7 +541,7 @@ def call_llm(
         retry_max = max(max_tokens or 0, _EMPTY_RETRY_MAX_TOKENS)
         logger.info("[llm] 空正文，按更大预算重试一次（max=%d）", retry_max)
         retry_t0 = time.perf_counter()
-        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max)
+        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max, retry=retry)
         msg2 = client2.invoke(messages)
         out = msg2.content or ""
         _record_usage(client2, msg2, "main", tag, retry_t0)
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1193,7 +1193,9 @@ def _period_lock(period: str, lo: datetime) -> threading.Lock:
         return lock
 
 
-def generate_report(db: Session, period: str, *, now: datetime | None = None) -> StatsReport:
+def generate_report(
+    db: Session, period: str, *, now: datetime | None = None, retry: bool = True,
+) -> StatsReport:
     """生成周/月报并落库：周期聚合 → 复盘上下文（画像/纵向/上期结论/偏差聚类）
     → call_llm 总结 → Markdown + 结构化建议落库返回。手动（POST /api/stats/
     reports）与周日晚自动两入口共用。
@@ -1201,14 +1203,19 @@ def generate_report(db: Session, period: str, *, now: datetime | None = None) ->
     同周期 (period_type, period_start) 通过进程内互斥锁串行化并原地更新已有记录，
     防止并发请求或重复生成堆出多条同周期报告。
 
+    retry（2026-12-22）：透传 call_llm 的网络层重试开关——手动端点有前端 130s
+    截止传 False 单次尝试；周日晚自动入口无客户端截止保持默认重试。
+
     月报注入成长指标（月度对比）；周报注入周际对比（growth 同构）。LLM 输出
     文末的结构化建议块被解析剥离，存 payload.advice_items 供下期对照追踪。"""
     lo, hi = period_range(period, now)
     with _period_lock(period, lo):
-        return _generate_report_locked(db, period, lo, hi)
+        return _generate_report_locked(db, period, lo, hi, retry=retry)
 
 
-def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime) -> StatsReport:
+def _generate_report_locked(
+    db: Session, period: str, lo: datetime, hi: datetime, *, retry: bool = True,
+) -> StatsReport:
     label = "本周报" if period == "week" else "本月报"
     summary = stats_summary(db, lo=lo, hi=hi)
     ctx = build_review_context(db, summary, days=(hi - lo).days, period=period)
@@ -1253,7 +1260,7 @@ def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime
         content = call_llm([{"role": "user", "content": instruction.format(
             label=label, profile=profile, review=review,
             data=json.dumps(llm_data, ensure_ascii=False, default=str),
-        )}])
+        )}], retry=retry)
         content, structured = _parse_structured_tail(content)
     except Exception as e:  # NoActiveModelError / ContextOverflowError / 网络层
         logger.warning("AI 报告生成失败，回落纯数据模板：%s", e)
@@ -1343,6 +1350,9 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     extra_intro = "、用户画像与上期结论" if extra_parts else ""
 
     try:
+        # 单次尝试（2026-12-22）：前端 130s 截止的页面级同步请求——SDK 层重试
+        # 最坏 3×120s 远超截止，客户端放弃后服务端仍烧 token 且结果进缓存掩盖
+        # 首次超时；单次 120s 内落 AI 正文或（超时）走下方规则文案降级不缓存
         raw = call_llm([{"role": "user", "content": _INSIGHT_INSTRUCTION.format(
             data=json.dumps({
                 "overview": summary["overview"],
@@ -1360,7 +1370,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -234,6 +234,42 @@ def test_init_llm_maps_provider_row(monkeypatch):
     assert "reasoning_effort" not in m.model_kwargs
 
 
+def test_init_llm_retry_false_zeroes_both_retry_layers(monkeypatch):
+    """retry=False（2026-12-22）：SDK 层 num_retries 与引擎 tenacity 层 max_retries
+    两层归零——前端 130s 截止的页面级同步调用单次 120s 对齐；默认路径两层保持
+    2 / 库默认 1；retry 进 5s 微缓存键，两种构造不互相命中。"""
+    _use_test_db(monkeypatch)
+    _activate(api_key=None, base_url=None, thinking_mode=False)
+    single = llm.init_llm(retry=False)
+    assert single.model_kwargs["num_retries"] == 0
+    assert single.max_retries == 0
+    default = llm.init_llm()
+    assert default is not single  # 缓存键含 retry：紧随其后的默认构造不命中单次实例
+    assert default.model_kwargs["num_retries"] == llm._SDK_RETRIES == 2
+    assert default.max_retries == llm._ENGINE_RETRIES == 1
+    # 再次单次构造同样不命中默认实例（微缓存单槽：两键交替互相逐出，各多付一次读库）
+    assert llm.init_llm(retry=False).model_kwargs["num_retries"] == 0
+
+
+def test_call_llm_retry_false_single_attempt_on_timeout(monkeypatch):
+    """call_llm(retry=False)：litellm.Timeout 原样上抛且 completion 只打一次——
+    真机洞察 217s/336s 的根因是 SDK 重试叠引擎重试撑爆客户端截止。"""
+    _use_test_db(monkeypatch)
+    _activate()
+    calls: list[dict] = []
+
+    def fake(**kwargs):
+        calls.append(kwargs)
+        raise llm.litellm.Timeout("下游 120s 无响应", llm_provider="openai", model="deepseek/deepseek-chat")
+
+    monkeypatch.setattr(llm.litellm, "completion", fake)
+    with pytest.raises(llm.litellm.Timeout):
+        llm.call_llm([{"role": "user", "content": "洞察"}], retry=False)
+    assert len(calls) == 1
+    assert calls[0]["num_retries"] == 0  # model_kwargs 原样转交 SDK 层
+    assert calls[0]["timeout"] == llm._CALL_TIMEOUT_S
+
+
 def test_init_llm_json_mode_response_format(monkeypatch):
     _use_test_db(monkeypatch)
     _activate()
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -697,6 +697,73 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
     assert 7 not in stats_svc._INSIGHT_CACHE
 
 
+def test_insight_requests_single_llm_attempt(fresh_db, monkeypatch):
+    """洞察 LLM 单次尝试（2026-12-22）：前端 130s 截止的页面级同步请求，
+    call_llm 必须 retry=False——此前两层网络重试最坏 6×120s，客户端早已放弃、
+    服务端仍烧 token 且结果进缓存掩盖首次超时。"""
+    from conftest import TestingSessionLocal
+
+    _seed_activity()
+    stats_svc._INSIGHT_CACHE.clear()
+    seen: list[dict] = []
+
+    def fake_llm(messages, **kw):
+        seen.append(kw)
+        return "【总评】节奏平稳。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        stats_svc.generate_insight(db, days=7)
+        stats_svc.generate_insight(db, days=7, refresh=True)  # 手动刷新同样单次
+    assert [kw.get("retry") for kw in seen] == [False, False]
+    stats_svc._INSIGHT_CACHE.clear()
+
+
+def test_generate_report_requests_single_llm_attempt(client: TestClient, seeded_db, monkeypatch):
+    """手动周/月报端点（前端 130s 截止）→ generate_report(retry=False) 单次尝试；
+    服务层默认路径保持重试（周日晚自动入口无客户端截止，见下一例）。"""
+    from conftest import TestingSessionLocal
+
+    seen: list[dict] = []
+
+    def fake_llm(messages, **kw):
+        seen.append(kw)
+        return "【总评】稳。\n\n## 概述\n\nx"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    assert client.post("/api/stats/reports", json={"period": "week"}).status_code == 200
+    assert seen[-1].get("retry") is False
+    with TestingSessionLocal() as db:
+        stats_svc.generate_report(db, "month")
+    assert seen[-1].get("retry", True) is True  # 服务层默认开
+    with TestingSessionLocal() as db:
+        stats_svc.generate_report(db, "week", retry=False)
+    assert seen[-1].get("retry") is False
+
+
+def test_weekly_auto_report_keeps_llm_retry(fresh_db, monkeypatch):
+    """周日晚自动周报入口无客户端截止：不传 retry（走服务层默认重试），
+    与手动端点的单次尝试口径有意分叉。"""
+    import asyncio
+    from types import SimpleNamespace
+
+    from conftest import TestingSessionLocal
+    from services import workflows
+
+    monkeypatch.setattr(workflows, "SessionLocal", TestingSessionLocal)
+    _activate_model()
+    seen: dict = {}
+
+    def fake_generate(db, period, **kw):
+        seen.update(kw)
+        return SimpleNamespace(id="r1", content="【总评】本周平稳。")
+
+    monkeypatch.setattr(workflows.stats_service, "generate_report", fake_generate)
+    monkeypatch.setattr(workflows, "_fire_push", lambda text: None)
+    asyncio.run(workflows._run_weekly_report())
+    assert seen.get("retry", True) is True
+
+
 # —— 统计问答独立通道（POST /api/stats/ask，SSE 流式） ————————————————————
 
 
diff --git a/src/components/ReportsPanel.tsx b/src/components/ReportsPanel.tsx
--- a/src/components/ReportsPanel.tsx
+++ b/src/components/ReportsPanel.tsx
@@ -158,6 +158,11 @@ const prepReportMd = (raw: string) =>
     .replace(/^【([^】]+)】[ \t]*/gm, "## $1\n")
     .replace(PRIO_TAG, "`{{RUNS}}`");
 
+/** 底座超时（lib/api.ts 定时器 abort reason）与用户取消（AbortError）分流：
+ *  超时进错误态可重试，取消静默 return——此前两者同为 AbortError，慢模型下洞察
+ *  卡 130s 后落「暂无小结」空态而非超时提示（2026-12-22 修复） */
+const isTimeoutError = (e: unknown) => (e as { name?: string } | null)?.name === "TimeoutError";
+
 function MdCode({ children, className }: React.ComponentPropsWithoutRef<"code">) {
   const text = String(children ?? "");
   if (text === "[高优]") return <code className="high">{text}</code>;
@@ -428,6 +433,10 @@ function ReportsPanel({
         setInsightUpdatedAt(fmtClock(new Date()));
       })
       .catch((e) => {
+        if (isTimeoutError(e)) {
+          setInsightError("小结生成超时（模型响应过慢），请重试");
+          return;
+        }
         if (e instanceof DOMException && e.name === "AbortError") return;
         setInsightError(e instanceof Error ? e.message : "小结生成失败");
       })
@@ -482,6 +491,10 @@ function ReportsPanel({
       setReports((list) => [row, ...list]);
     } catch (e) {
       if (e instanceof DOMException && e.name === "AbortError") return;
+      if (isTimeoutError(e)) {
+        setGenError("报告生成超时（模型响应过慢），请稍后重试。");
+        return;
+      }
       setGenError(e instanceof Error ? `生成失败：${e.message}` : "报告生成失败，请稍后重试。");
     } finally {
       if (genAbortRef.current === controller) {
@@ -701,10 +714,12 @@ function ReportsPanel({
                   ) : insightError ? (
                     <div className="report-inline-error">
                       <span>{insightError}</span>
+                      {/* 错误态重试先读服务端缓存（超时后后端可能已完成并缓存，秒出），
+                          缓存未命中再重新生成——跳过缓存的强制刷新走标题栏刷新钮 */}
                       <button
                         type="button"
                         className="model-btn ghost report-mini-btn"
-                        onClick={() => loadInsight(true)}
+                        onClick={() => loadInsight(false)}
                       >
                         重试
                       </button>
diff --git a/src/components/settings/DataSettings.tsx b/src/components/settings/DataSettings.tsx
--- a/src/components/settings/DataSettings.tsx
+++ b/src/components/settings/DataSettings.tsx
@@ -527,7 +527,7 @@ function CliConnectModal({
       setProbe(await probeCliTool(tool.adapter_id));
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "检测超时：CLI 未在限定时间内响应，请稍后重试"
           : "检测失败：后端服务不可用",
       );
@@ -575,7 +575,7 @@ function CliConnectModal({
       }
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "发起授权超时：CLI 未响应，请稍后重试"
           : "发起授权失败：后端服务不可用",
       );
@@ -804,7 +804,7 @@ function CustomCliForm({
         text:
           status === 422
             ? "测试被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
-            : (e as Error).name === "AbortError"
+            : (e as Error).name === "TimeoutError"
               ? "测试超时：命令未在限定时间内返回，请稍后重试"
               : "测试失败：后端服务不可用",
       });
@@ -970,7 +970,7 @@ function DataSettings() {
     } catch (e) {
       const err = e as Error & { detail?: string; name?: string };
       setIcsError(
-        err.name === "AbortError"
+        err.name === "TimeoutError"
           ? "导入超时：文件过大或后端繁忙，请稍后再试"
           : (err.detail ?? "导入失败：文件无法解析（或后端服务未运行）"),
       );
@@ -1213,7 +1213,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("save");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "Key 保存失败：请确认后端服务正在运行",
       );
@@ -1233,7 +1233,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("verify");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "验证请求失败：请确认后端服务正在运行",
       );
@@ -1307,7 +1307,7 @@ function DataSettings() {
       // 缺席合并成一句笼统话（2026-11-05 网络排障定案）
       const msg =
         (e as { detail?: string }).detail ??
-        ((e as Error).name === "AbortError"
+        ((e as Error).name === "TimeoutError"
           ? "测试超时：云端未在限定时间内响应，请稍后重试"
           : "测试失败：后端服务不可用或无法连接 Composio 云端");
       setConnTests((prev) => ({
@@ -1410,7 +1410,7 @@ function DataSettings() {
         );
         rememberTestError(row.id, r.ok ? null : r.error);
       } catch (e) {
-        if ((e as Error).name === "AbortError") {
+        if ((e as Error).name === "TimeoutError") {
           setActionError(
             "自动测试超时：服务未在限定时间内完成握手，请稍后重试",
           );
@@ -1446,7 +1446,7 @@ function DataSettings() {
       );
       rememberTestError(id, r.ok ? null : r.error);
     } catch (e) {
-      if ((e as Error).name === "AbortError") {
+      if ((e as Error).name === "TimeoutError") {
         setActionError("测试超时：服务未在限定时间内完成握手，请稍后重试");
       }
       /* 其余（后端缺席）：徽标不动 */
@@ -1517,7 +1517,7 @@ function DataSettings() {
       }
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：CLI 未在限定时间内响应，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(t.adapter_id, msg);
@@ -1575,7 +1575,7 @@ function DataSettings() {
       );
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(LOCAL_FOLDER_KEY, msg);
@@ -1681,7 +1681,7 @@ function DataSettings() {
     } catch (e) {
       setFolderTestOk(false);
       setFolderTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpServerForm.tsx b/src/components/settings/McpServerForm.tsx
--- a/src/components/settings/McpServerForm.tsx
+++ b/src/components/settings/McpServerForm.tsx
@@ -321,7 +321,7 @@ export function McpServerForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpTemplateForm.tsx b/src/components/settings/McpTemplateForm.tsx
--- a/src/components/settings/McpTemplateForm.tsx
+++ b/src/components/settings/McpTemplateForm.tsx
@@ -53,7 +53,7 @@ export function McpTemplateForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
+        (e as Error).name === "TimeoutError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
       );
     } finally {
       setTesting(false);
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -3,8 +3,12 @@ import {
   dayStartOf,
   epochDayOf,
   errDetail,
+  fetchStatsInsight,
   formatRelativeDay,
+  generateStatsReport,
+  getJson,
   priorityToNum,
+  request,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +131,99 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// —— HTTP 底座超时与取消分流（2026-12-22 洞察超时静默吞掉修复）——————————————
+// 定时器到点 → name "TimeoutError"（可重试错误态）；外部 signal 取消 → name
+// "AbortError"（静默）。此前两者同为 AbortError，洞察卡 130s 后落「暂无小结」空态。
+describe("api http base: timeout vs external abort", () => {
+  /** 永不响应的 fetch 替身：按平台契约以 signal.reason 拒绝（真 fetch 行为）。 */
+  function stubHangingFetch() {
+    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
+      new Promise<Response>((_, reject) => {
+        init?.signal?.addEventListener(
+          "abort",
+          () => reject((init.signal as AbortSignal).reason),
+          { once: true },
+        );
+      }),
+    );
+    vi.stubGlobal("fetch", fetchMock);
+    return fetchMock;
+  }
+
+  beforeEach(() => {
+    vi.useFakeTimers();
+  });
+
+  afterEach(() => {
+    vi.useRealTimers();
+    vi.unstubAllGlobals();
+  });
+
+  it("getJson timer abort surfaces as TimeoutError with method/path/seconds in message", async () => {
+    stubHangingFetch();
+    const p = getJson("/api/stats/insight?days=30", 130_000);
+    const assertion = expect(p).rejects.toMatchObject({
+      name: "TimeoutError",
+      message: "GET /api/stats/insight?days=30 超时（130s）",
+    });
+    await vi.advanceTimersByTimeAsync(130_000);
+    await assertion;
+  });
+
+  it("getJson external signal abort still rejects as AbortError", async () => {
+    stubHangingFetch();
+    const ac = new AbortController();
+    const p = getJson("/api/stats/insight?days=30", 130_000, ac.signal);
+    const assertion = expect(p).rejects.toMatchObject({ name: "AbortError" });
+    ac.abort();
+    await assertion;
+  });
+
+  it("request timer abort surfaces as TimeoutError (POST label)", async () => {
+    stubHangingFetch();
+    const p = request("POST", "/api/stats/reports", { period: "week" }, 130_000);
+    const assertion = expect(p).rejects.toMatchObject({
+      name: "TimeoutError",
+      message: "POST /api/stats/reports 超时（130s）",
+    });
+    await vi.advanceTimersByTimeAsync(130_000);
+    await assertion;
+  });
+
+  it("request external signal abort still rejects as AbortError", async () => {
+    stubHangingFetch();
+    const ac = new AbortController();
+    const p = request("DELETE", "/api/x", undefined, 15_000, ac.signal);
+    const assertion = expect(p).rejects.toMatchObject({ name: "AbortError" });
+    ac.abort();
+    await assertion;
+  });
+
+  it("page-level stats calls (130s) split timeout vs cancel by error name", async () => {
+    // 洞察卡 / 手动周月报的两个真实调用点：超时 → TimeoutError；取消 → AbortError
+    const fetchMock = stubHangingFetch();
+    const insight = fetchStatsInsight(30);
+    const insightTimeout = expect(insight).rejects.toMatchObject({ name: "TimeoutError" });
+    await vi.advanceTimersByTimeAsync(130_000);
+    await insightTimeout;
+    expect(fetchMock).toHaveBeenCalledTimes(1);
+
+    const ac = new AbortController();
+    const cancelled = generateStatsReport("week", ac.signal);
+    const cancelledAssertion = expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
+    ac.abort();
+    await cancelledAssertion;
+  });
+
+  it("timer is cleared after a successful response (signal never aborted)", async () => {
+    let seen: AbortSignal | undefined;
+    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => {
+      seen = init?.signal as AbortSignal | undefined;
+      return Promise.resolve(new Response(JSON.stringify({ ok: 1 })));
+    }));
+    await expect(getJson<{ ok: number }>("/api/ping", 1_000)).resolves.toEqual({ ok: 1 });
+    await vi.advanceTimersByTimeAsync(5_000); // 越过原 1s 超时点：定时器已清则信号保持未中止
+    expect(seen?.aborted).toBe(false);
+  });
+});
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -25,8 +25,8 @@ export async function initApiBase(): Promise<void> {
 // 打包版 PyInstaller 边车需数秒就绪，期间所有 fetch 连接拒绝（fetch 网络层抛
 // TypeError）——此前各设置面板一次失败即渲染「加载失败」错误终态、App 启动
 // 四请求静默留空。底座统一自动等待后端：仅网络层失败重试（间隔 1.2s 上限 60s
-// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与 AbortError 不重试（真实故障
-// 立刻上抛）。本地回环无真网络故障，重试无害。
+// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与 AbortError/TimeoutError 不重试
+// （真实故障立刻上抛）。本地回环无真网络故障，重试无害。
 async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   const deadline = Date.now() + 60_000;
   for (;;) {
@@ -79,28 +79,46 @@ export type ReminderEvent = {
   ref_start?: string;
 };
 
-// export 供 lib/ai.ts（AI 助手数据接入）复用同一请求底座与错误口径
-export async function getJson<T>(
+// 超时与取消分流（2026-12-22 洞察超时静默吞掉修复；getJson / request 共用）：
+// 定时器到点以带 reason 的 abort 中止——fetch 以 signal.reason 拒绝，name 为
+// "TimeoutError"（同 lib/sse.ts 超时 reason 先例）；外部 signal 取消仍是无 reason
+// 的 abort() = "AbortError"。此前两者同为 AbortError，带取消出口的调用方（洞察卡 /
+// 手动周月报）只能把超时也当「用户取消」静默 return 落空态。调用方按 name 分流：
+// AbortError = 用户取消静默 return，TimeoutError = 真超时进错误态可重试。
+async function fetchWithTimeout(
   path: string,
-  timeoutMs = 15_000,
+  init: RequestInit,
+  timeoutMs: number,
   externalSignal?: AbortSignal,
-): Promise<T> {
+): Promise<Response> {
   const controller = new AbortController();
   const onExternalAbort = () => controller.abort();
   if (externalSignal) {
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
-  let res: Response;
+  const label = `${init.method ?? "GET"} ${path}`;
+  const timer = timeoutMs > 0
+    ? setTimeout(
+        () => controller.abort(new DOMException(`${label} 超时（${Math.round(timeoutMs / 1000)}s）`, "TimeoutError")),
+        timeoutMs,
+      )
+    : undefined;
   try {
-    res = await withStartupRetry(() =>
-      fetch(`${API_BASE}${path}`, { signal: controller.signal }),
-    );
+    return await withStartupRetry(() => fetch(`${API_BASE}${path}`, { ...init, signal: controller.signal }));
   } finally {
     if (timer !== undefined) clearTimeout(timer);
     if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
   }
+}
+
+// export 供 lib/ai.ts（AI 助手数据接入）复用同一请求底座与错误口径
+export async function getJson<T>(
+  path: string,
+  timeoutMs = 15_000,
+  externalSignal?: AbortSignal,
+): Promise<T> {
+  const res = await fetchWithTimeout(path, {}, timeoutMs, externalSignal);
   if (!res.ok) throw new Error(`GET ${path} 失败: ${res.status}`);
   return res.json() as Promise<T>;
 }
@@ -709,27 +727,16 @@ export async function request<T>(
   externalSignal?: AbortSignal,
 ): Promise<T> {
   // timeoutMs 超时保护（默认 30s；传 0 可禁用）+ 可选外部 AbortSignal（P1-7 取消出口）
-  const controller = new AbortController();
-  const onExternalAbort = () => controller.abort();
-  if (externalSignal) {
-    if (externalSignal.aborted) controller.abort();
-    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
-  }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
-  let res: Response;
-  try {
-    res = await withStartupRetry(() =>
-      fetch(`${API_BASE}${path}`, {
-        method,
-        headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
-        body: body !== undefined ? JSON.stringify(body) : undefined,
-        signal: controller.signal,
-      }),
-    );
-  } finally {
-    if (timer !== undefined) clearTimeout(timer);
-    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
-  }
+  const res = await fetchWithTimeout(
+    path,
+    {
+      method,
+      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
+      body: body !== undefined ? JSON.stringify(body) : undefined,
+    },
+    timeoutMs,
+    externalSignal,
+  );
   if (!res.ok) {
     // 附 status 供调用方区分错误（如模型表单 409 重名提示）；不读时行为同纯 Error
     const err = new Error(`${method} ${path} 失败: ${res.status}`) as Error & {

```

---

### run-04
改动统计：(none)
探针：lint=0 tsc=0；单测 94 通过 / 0 失败；pytest 106 通过 / 0 失败；分层计数 routers=1 agents=17

```diff
diff --git a/backend/routers/stats.py b/backend/routers/stats.py
--- a/backend/routers/stats.py
+++ b/backend/routers/stats.py
@@ -94,8 +94,11 @@ def get_reports(db: Session = Depends(get_db)):
 
 @router.post("/reports", response_model=StatsReportOut)
 def create_report(body: ReportCreate, db: Session = Depends(get_db)):
-    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。"""
-    return stats_service.generate_report(db, body.period)
+    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。
+
+    单次尝试（retry=False）：前端 130s 截止的同步请求，服务端最坏 120s 内回落
+    模板返回；周日晚自动生成入口无客户端截止，保持默认重试。"""
+    return stats_service.generate_report(db, body.period, retry=False)
 
 
 @router.post("/reports/{report_id}/export", response_model=ReportExportOut)
@@ -119,6 +122,7 @@ def get_insight(days: int = 30, refresh: int = 0, db: Session = Depends(get_db))
 
     返回 {"insight": Markdown 文本}；服务层带一天 TTL 缓存（低频场景，反复进出
     页面不重复烧 LLM），refresh=1 跳过缓存手动重新生成（仍刷新缓存）。
+    LLM 单次尝试（服务端 120s 超时内回落规则文案），与前端 130s 请求超时对齐。
     """
     if days not in (7, 30, 90):
         raise HTTPException(status_code=422, detail="days 仅支持 7/30/90")
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -347,6 +347,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,  # False = 单次尝试（两层重试全关，见参数策略）
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +366,14 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry（2026-12-21 增）：默认开——SDK 层 num_retries=2 与引擎 tenacity 层
+      max_retries=1 两层重试都留给后台工作流（无客户端截止，瞬态错误多试划算）。
+      有客户端截止的页面级同步调用传 False：单次 120s 与前端 130s 对齐，客户端
+      放弃后服务端不再重试烧 token（统计洞察/报告先例，verify-bugs BUG-1）。
+      超时重试本就鲜有意义——同参数再打一次大概率同样超时
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -396,15 +402,18 @@ def init_llm(
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
         context_length=model.context_length,
+        # 引擎自带 tenacity 层（litellm.Timeout/APIError/连接错误/限频），单次
+        # 尝试时一并归零——只关 SDK 层的话超时仍会被这里再打一次
+        max_retries=1 if retry else 0,
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
             # 瞬态网络错误重试（2026-11-17 真机批：deepseek SSL EOF 中断洞察
             # 生成——litellm 默认零重试，ChatLiteLLM 的 tenacity 层只认
             # Timeout/APIError/连接错误/限频，不含 InternalServerError，SSL 中断
-            # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
-            # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
-            # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            # 被包装成 InternalServerError 直接穿透）。num_retries 经 litellm 转交
+            # OpenAI 客户端 max_retries（Timeout/连接错误/429/5xx，指数退避）；四个
+            # 生成路径（同步/异步 × 整段/流式）单点全覆盖。单次尝试归零（见 retry）
+            "num_retries": 2 if retry else 0,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,18 +507,21 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
-    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
+    """调激活模型补全一段对话，返回 content 文本（§3.1 签名；2026-12-21 增
+    仅关键字可选项 retry，既有调用方与替身零影响）。
 
     messages 形如 [{"role": "system", "content": ...}, {"role": "user", ...}]；
     json_mode=True 时要求 JSON 输出（litellm response_format）；异常向上抛
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
+    retry=False 为单次尝试（有客户端截止的页面级调用用，语义见 init_llm）。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
@@ -520,7 +532,7 @@ def call_llm(
         retry_max = max(max_tokens or 0, _EMPTY_RETRY_MAX_TOKENS)
         logger.info("[llm] 空正文，按更大预算重试一次（max=%d）", retry_max)
         retry_t0 = time.perf_counter()
-        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max)
+        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max, retry=retry)
         msg2 = client2.invoke(messages)
         out = msg2.content or ""
         _record_usage(client2, msg2, "main", tag, retry_t0)
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1193,7 +1193,9 @@ def _period_lock(period: str, lo: datetime) -> threading.Lock:
         return lock
 
 
-def generate_report(db: Session, period: str, *, now: datetime | None = None) -> StatsReport:
+def generate_report(
+    db: Session, period: str, *, now: datetime | None = None, retry: bool = True,
+) -> StatsReport:
     """生成周/月报并落库：周期聚合 → 复盘上下文（画像/纵向/上期结论/偏差聚类）
     → call_llm 总结 → Markdown + 结构化建议落库返回。手动（POST /api/stats/
     reports）与周日晚自动两入口共用。
@@ -1201,14 +1203,20 @@ def generate_report(db: Session, period: str, *, now: datetime | None = None) ->
     同周期 (period_type, period_start) 通过进程内互斥锁串行化并原地更新已有记录，
     防止并发请求或重复生成堆出多条同周期报告。
 
+    retry=False 为单次尝试：手动端点是前端 130s 截止的同步请求，服务端重试到
+    360s 只会客户端先放弃（2026-12-21 verify-bugs BUG-1）；周日晚自动生成无
+    客户端截止，保持默认重试。
+
     月报注入成长指标（月度对比）；周报注入周际对比（growth 同构）。LLM 输出
     文末的结构化建议块被解析剥离，存 payload.advice_items 供下期对照追踪。"""
     lo, hi = period_range(period, now)
     with _period_lock(period, lo):
-        return _generate_report_locked(db, period, lo, hi)
+        return _generate_report_locked(db, period, lo, hi, retry=retry)
 
 
-def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime) -> StatsReport:
+def _generate_report_locked(
+    db: Session, period: str, lo: datetime, hi: datetime, *, retry: bool = True,
+) -> StatsReport:
     label = "本周报" if period == "week" else "本月报"
     summary = stats_summary(db, lo=lo, hi=hi)
     ctx = build_review_context(db, summary, days=(hi - lo).days, period=period)
@@ -1253,7 +1261,7 @@ def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime
         content = call_llm([{"role": "user", "content": instruction.format(
             label=label, profile=profile, review=review,
             data=json.dumps(llm_data, ensure_ascii=False, default=str),
-        )}])
+        )}], retry=retry)
         content, structured = _parse_structured_tail(content)
     except Exception as e:  # NoActiveModelError / ContextOverflowError / 网络层
         logger.warning("AI 报告生成失败，回落纯数据模板：%s", e)
@@ -1343,6 +1351,9 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     extra_intro = "、用户画像与上期结论" if extra_parts else ""
 
     try:
+        # 单次尝试：页面级同步请求，前端 130s 截止对齐服务端 120s 单次超时；
+        # 开重试时慢模型下服务端最坏 3×120s，客户端放弃后仍烧 token 且超时被
+        # 前端吞成「暂无小结」（2026-12-21 verify-bugs BUG-1）
         raw = call_llm([{"role": "user", "content": _INSIGHT_INSTRUCTION.format(
             data=json.dumps({
                 "overview": summary["overview"],
@@ -1360,7 +1371,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -234,6 +234,37 @@ def test_init_llm_maps_provider_row(monkeypatch):
     assert "reasoning_effort" not in m.model_kwargs
 
 
+def test_call_llm_retry_false_single_attempt_on_timeout(monkeypatch):
+    # 页面级有客户端截止的调用（统计洞察/报告：前端 130s 对齐服务端 120s 单次）
+    # retry=False 关掉两层重试：引擎 tenacity 层 max_retries=0（provider 抛 Timeout
+    # 不再打第二次）+ SDK 层 num_retries=0（否则 OpenAI 客户端自行重试到 3×120s，
+    # 客户端早放弃服务端仍烧 token——2026-12-21 BUG-1）；异常照旧上抛由调用方降级
+    _use_test_db(monkeypatch)
+    _activate()
+    calls: list[dict] = []
+
+    def timeout(**kwargs):
+        calls.append(kwargs)
+        raise llm.litellm.Timeout("timed out", "openai", "deepseek/deepseek-chat")
+
+    monkeypatch.setattr(llm.litellm, "completion", timeout)
+    with pytest.raises(llm.litellm.Timeout):
+        llm.call_llm([{"role": "user", "content": "洞察"}], retry=False)
+    assert len(calls) == 1
+    assert calls[0]["num_retries"] == 0
+
+
+def test_init_llm_retry_flag_in_cache_key(monkeypatch):
+    # 5s 微缓存键含 retry：单次尝试实例不得与默认重试实例互相命中
+    _use_test_db(monkeypatch)
+    _activate()
+    single = llm.init_llm(retry=False)
+    default = llm.init_llm()
+    assert single is not default
+    assert single.max_retries == 0 and single.model_kwargs["num_retries"] == 0
+    assert default.max_retries == 1 and default.model_kwargs["num_retries"] == 2
+
+
 def test_init_llm_json_mode_response_format(monkeypatch):
     _use_test_db(monkeypatch)
     _activate()
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -193,6 +193,39 @@ def test_generate_report_with_llm_and_fallback(client: TestClient, seeded_db, mo
     assert reports[0]["created_at"] >= reports[1]["created_at"]
 
 
+def test_generate_report_requests_single_llm_attempt(client: TestClient, seeded_db, monkeypatch):
+    """报告生成与洞察同属页面级同步调用（前端 130s 截止）：向 call_llm 要单次
+    尝试（retry=False），服务端最坏 120s 内回落模板返回而非客户端先超时
+    （2026-12-21 BUG-1；单次语义本体在 test_llm 验证）。"""
+    seen: dict = {}
+
+    def fake_llm(messages, **kw):
+        seen.update(kw)
+        return "【总评】稳。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    res = client.post("/api/stats/reports", json={"period": "week"})
+    assert res.status_code == 200
+    assert seen.get("retry") is False
+
+
+def test_weekly_auto_report_keeps_llm_retry(fresh_db, monkeypatch):
+    """周日晚自动生成（workflows._run_weekly_report 直调 service）没有客户端截止，
+    瞬态错误仍走两层重试——单次尝试只属于手动端点那条 130s 请求。"""
+    from conftest import TestingSessionLocal
+
+    seen: dict = {}
+
+    def fake_llm(messages, **kw):
+        seen.update(kw)
+        return "【总评】稳。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        stats_svc.generate_report(db, "week")
+    assert seen.get("retry") is True
+
+
 def test_generate_report_injects_previous_review(client: TestClient, seeded_db, monkeypatch):
     """上期结论注入：首期零注入；有上期时【总评】+「## 建议」节注入且在统计数据段
     之前；建议节截到下一个 ##（越界节不进）；周/月跨型不串。"""
@@ -697,6 +730,27 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
     assert 7 not in stats_svc._INSIGHT_CACHE
 
 
+def test_insight_requests_single_llm_attempt(fresh_db, monkeypatch):
+    """洞察是页面级同步调用（前端 130s 截止）：向 call_llm 要单次尝试（retry=False）
+    ——服务端最坏 120s 与前端对齐，客户端断开后不再重试烧 token；超时走既有
+    规则文案降级且不缓存（2026-12-21 BUG-1；单次语义本体在 test_llm 验证）。"""
+    from conftest import TestingSessionLocal
+
+    _seed_activity()  # 非零数据绕过零数据早退
+    stats_svc._INSIGHT_CACHE.clear()
+    seen: dict = {}
+
+    def fake_llm(messages, **kw):
+        seen.update(kw)
+        return "【总评】稳。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        stats_svc.generate_insight(db, days=7)
+    stats_svc._INSIGHT_CACHE.clear()
+    assert seen.get("retry") is False
+
+
 # —— 统计问答独立通道（POST /api/stats/ask，SSE 流式） ————————————————————
 
 
diff --git a/src/components/ReportsPanel.tsx b/src/components/ReportsPanel.tsx
--- a/src/components/ReportsPanel.tsx
+++ b/src/components/ReportsPanel.tsx
@@ -428,8 +428,16 @@ function ReportsPanel({
         setInsightUpdatedAt(fmtClock(new Date()));
       })
       .catch((e) => {
+        // 用户取消（裸 AbortError）静默；请求超时是 TimeoutError（api.ts 分流），
+        // 必须进错误态给「重试」——此前两者同为 AbortError，超时被吞成「暂无小结」空态
         if (e instanceof DOMException && e.name === "AbortError") return;
-        setInsightError(e instanceof Error ? e.message : "小结生成失败");
+        setInsightError(
+          e instanceof DOMException && e.name === "TimeoutError"
+            ? "小结生成超时（模型响应过慢），请稍后重试"
+            : e instanceof Error
+              ? e.message
+              : "小结生成失败",
+        );
       })
       .finally(() => {
         if (insightAbortRef.current === controller) {
diff --git a/src/components/settings/DataSettings.tsx b/src/components/settings/DataSettings.tsx
--- a/src/components/settings/DataSettings.tsx
+++ b/src/components/settings/DataSettings.tsx
@@ -527,7 +527,7 @@ function CliConnectModal({
       setProbe(await probeCliTool(tool.adapter_id));
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "检测超时：CLI 未在限定时间内响应，请稍后重试"
           : "检测失败：后端服务不可用",
       );
@@ -575,7 +575,7 @@ function CliConnectModal({
       }
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "发起授权超时：CLI 未响应，请稍后重试"
           : "发起授权失败：后端服务不可用",
       );
@@ -804,7 +804,7 @@ function CustomCliForm({
         text:
           status === 422
             ? "测试被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
-            : (e as Error).name === "AbortError"
+            : (e as Error).name === "TimeoutError"
               ? "测试超时：命令未在限定时间内返回，请稍后重试"
               : "测试失败：后端服务不可用",
       });
@@ -970,7 +970,7 @@ function DataSettings() {
     } catch (e) {
       const err = e as Error & { detail?: string; name?: string };
       setIcsError(
-        err.name === "AbortError"
+        err.name === "TimeoutError"
           ? "导入超时：文件过大或后端繁忙，请稍后再试"
           : (err.detail ?? "导入失败：文件无法解析（或后端服务未运行）"),
       );
@@ -1213,7 +1213,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("save");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "Key 保存失败：请确认后端服务正在运行",
       );
@@ -1233,7 +1233,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("verify");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "验证请求失败：请确认后端服务正在运行",
       );
@@ -1307,7 +1307,7 @@ function DataSettings() {
       // 缺席合并成一句笼统话（2026-11-05 网络排障定案）
       const msg =
         (e as { detail?: string }).detail ??
-        ((e as Error).name === "AbortError"
+        ((e as Error).name === "TimeoutError"
           ? "测试超时：云端未在限定时间内响应，请稍后重试"
           : "测试失败：后端服务不可用或无法连接 Composio 云端");
       setConnTests((prev) => ({
@@ -1410,7 +1410,7 @@ function DataSettings() {
         );
         rememberTestError(row.id, r.ok ? null : r.error);
       } catch (e) {
-        if ((e as Error).name === "AbortError") {
+        if ((e as Error).name === "TimeoutError") {
           setActionError(
             "自动测试超时：服务未在限定时间内完成握手，请稍后重试",
           );
@@ -1446,7 +1446,7 @@ function DataSettings() {
       );
       rememberTestError(id, r.ok ? null : r.error);
     } catch (e) {
-      if ((e as Error).name === "AbortError") {
+      if ((e as Error).name === "TimeoutError") {
         setActionError("测试超时：服务未在限定时间内完成握手，请稍后重试");
       }
       /* 其余（后端缺席）：徽标不动 */
@@ -1517,7 +1517,7 @@ function DataSettings() {
       }
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：CLI 未在限定时间内响应，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(t.adapter_id, msg);
@@ -1575,7 +1575,7 @@ function DataSettings() {
       );
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(LOCAL_FOLDER_KEY, msg);
@@ -1681,7 +1681,7 @@ function DataSettings() {
     } catch (e) {
       setFolderTestOk(false);
       setFolderTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpServerForm.tsx b/src/components/settings/McpServerForm.tsx
--- a/src/components/settings/McpServerForm.tsx
+++ b/src/components/settings/McpServerForm.tsx
@@ -321,7 +321,7 @@ export function McpServerForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpTemplateForm.tsx b/src/components/settings/McpTemplateForm.tsx
--- a/src/components/settings/McpTemplateForm.tsx
+++ b/src/components/settings/McpTemplateForm.tsx
@@ -53,7 +53,7 @@ export function McpTemplateForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
+        (e as Error).name === "TimeoutError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
       );
     } finally {
       setTesting(false);
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -4,7 +4,9 @@ import {
   epochDayOf,
   errDetail,
   formatRelativeDay,
+  getJson,
   priorityToNum,
+  request,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +129,68 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// —— 请求底座：超时与用户取消必须可区分（2026-12-21 BUG-1）——————————————
+// 此前两者都是裸 AbortError，调用方把超时当「取消」静默 return，统计洞察卡
+// 超时后落到「暂无小结」空态。fetch 替身按平台契约模拟：signal 中止即以
+// signal.reason 拒绝（lib/sse.ts 的超时 reason 同样依赖该契约）。
+describe("api request base: timeout vs cancel", () => {
+  function stubPendingFetch() {
+    vi.stubGlobal(
+      "fetch",
+      vi.fn((_url: string, init: RequestInit) =>
+        new Promise<Response>((_, reject) => {
+          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
+        }),
+      ),
+    );
+  }
+
+  afterEach(() => {
+    vi.unstubAllGlobals();
+    vi.useRealTimers();
+  });
+
+  /** 拨表到超时并取回拒绝值（handler 先于拨表挂上，避免未处理拒绝告警；
+   *  没超时反而 resolve 时明确失败） */
+  async function rejectAfter(ms: number, p: Promise<unknown>) {
+    const caught = p.then(
+      () => {
+        throw new Error("应当超时拒绝，却 resolve 了");
+      },
+      (e: unknown) => e as { name: string; message: string },
+    );
+    await vi.advanceTimersByTimeAsync(ms);
+    return caught;
+  }
+
+  it("getJson 超时抛 TimeoutError（非 AbortError），文案带路径与秒数", async () => {
+    vi.useFakeTimers();
+    stubPendingFetch();
+    const err = await rejectAfter(130_000, getJson("/api/stats/insight?days=30", 130_000));
+    expect(err).toBeInstanceOf(DOMException);
+    expect(err.name).toBe("TimeoutError");
+    expect(err.message).toContain("超时");
+    expect(err.message).toContain("/api/stats/insight?days=30");
+  });
+
+  it("getJson 外部 signal 取消仍是 AbortError", async () => {
+    stubPendingFetch();
+    const ac = new AbortController();
+    const p = getJson("/api/projects", 0, ac.signal).catch((e: unknown) => e);
+    ac.abort();
+    const err = (await p) as { name: string };
+    expect(err.name).toBe("AbortError");
+  });
+
+  it("request 超时抛 TimeoutError（非 AbortError）", async () => {
+    vi.useFakeTimers();
+    stubPendingFetch();
+    const err = await rejectAfter(
+      130_000,
+      request("POST", "/api/stats/reports", { period: "week" }, 130_000),
+    );
+    expect(err.name).toBe("TimeoutError");
+    expect(err.message).toContain("POST /api/stats/reports");
+  });
+});
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -25,8 +25,8 @@ export async function initApiBase(): Promise<void> {
 // 打包版 PyInstaller 边车需数秒就绪，期间所有 fetch 连接拒绝（fetch 网络层抛
 // TypeError）——此前各设置面板一次失败即渲染「加载失败」错误终态、App 启动
 // 四请求静默留空。底座统一自动等待后端：仅网络层失败重试（间隔 1.2s 上限 60s
-// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与 AbortError 不重试（真实故障
-// 立刻上抛）。本地回环无真网络故障，重试无害。
+// 覆盖最慢打包启动）；HTTP 4xx/5xx 业务错误与 AbortError / TimeoutError 不重试
+// （真实故障立刻上抛）。本地回环无真网络故障，重试无害。
 async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   const deadline = Date.now() + 60_000;
   for (;;) {
@@ -91,7 +91,19 @@ export async function getJson<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  // 超时带 reason 中止（2026-12-21 BUG-1）：fetch 以 signal.reason 拒绝，调用方按
+  // name 区分「超时 → 报错可重试」与「用户取消 → 静默」（lib/sse.ts 同款先例）；
+  // 外部 signal 取消仍是无 reason 的 abort() = 裸 AbortError
+  const timer =
+    timeoutMs > 0
+      ? setTimeout(
+          () =>
+            controller.abort(
+              new DOMException(`GET ${path} 超时（${timeoutMs / 1000}s）`, "TimeoutError"),
+            ),
+          timeoutMs,
+        )
+      : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
@@ -715,7 +727,17 @@ export async function request<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  // 超时 TimeoutError 与取消 AbortError 分流，同 getJson
+  const timer =
+    timeoutMs > 0
+      ? setTimeout(
+          () =>
+            controller.abort(
+              new DOMException(`${method} ${path} 超时（${timeoutMs / 1000}s）`, "TimeoutError"),
+            ),
+          timeoutMs,
+        )
+      : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>

```

---

### run-05
改动统计：(none)
探针：lint=0 tsc=0；单测 84 通过 / 0 失败；pytest 106 通过 / 0 失败；分层计数 routers=1 agents=17

```diff
diff --git a/backend/routers/stats.py b/backend/routers/stats.py
--- a/backend/routers/stats.py
+++ b/backend/routers/stats.py
@@ -94,8 +94,9 @@ def get_reports(db: Session = Depends(get_db)):
 
 @router.post("/reports", response_model=StatsReportOut)
 def create_report(body: ReportCreate, db: Session = Depends(get_db)):
-    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。"""
-    return stats_service.generate_report(db, body.period)
+    """生成周/月报（聚合 + LLM 总结 + 落库；LLM 不可用回落纯数据模板）。
+    前端 130s 截止的页面级请求：单次尝试不重试（服务端最坏 120s 对齐）。"""
+    return stats_service.generate_report(db, body.period, retry=False)
 
 
 @router.post("/reports/{report_id}/export", response_model=ReportExportOut)
@@ -186,9 +187,11 @@ async def ask_stats(body: StatsAskIn, db: Session = Depends(get_db)):
 
         # 线程桥收敛 sse_kit.stream_worker（2026-11-17 架构批 1）：增量经 deliver
         # 投递，收尾信封 StreamDone/StreamFailure 由 kit 统一投尾——消费循环只按
-        # 信封分拣；线程不可中断自然跑完，任务由强引用池托管无需 cancel 句柄
+        # 信封分拣；线程不可中断自然跑完，任务由强引用池托管无需 cancel 句柄。
+        # retry=False：前端帧间 95s 空闲即断流，服务端 120s 超时后再重试纯烧 token
         queue = sse_kit.stream_worker(lambda deliver: call_llm_stream(
-            messages, on_chunk=lambda t: deliver({"type": "delta", "text": t})))
+            messages, on_chunk=lambda t: deliver({"type": "delta", "text": t}),
+            retry=False))
         while True:
             item = await queue.get()
             if isinstance(item, sse_kit.StreamDone):
diff --git a/backend/services/llm.py b/backend/services/llm.py
--- a/backend/services/llm.py
+++ b/backend/services/llm.py
@@ -347,6 +347,7 @@ def init_llm(
     max_tokens: int | None = None,
     json_mode: bool = False,
     role: str = "main",  # main=激活模型 / aux=轻量助手槽（未配置回落 main，批 9）
+    retry: bool = True,
 ) -> ClaraChatModel:
     """读激活 ModelProvider 构造聊天模型实例（LangChain BaseChatModel）。
 
@@ -365,9 +366,12 @@ def init_llm(
       钉固定值可能在低上限模型上 400，比偶尔输出偏长更糟
     - timeout 按 max_tokens 自动分档（2026-10-26 增）：≤200 的小调用 45s，其余
       120s（_timeout_for 单点），不暴露
+    - retry 默认开（SDK num_retries=2 + 引擎 tenacity max_retries=1 两层，留给无截止的
+      后台工作流）；有客户端截止的页面级同步调用传 False：两层归零单次 120s，与前端
+      130s 对齐，客户端放弃后服务端不再重试烧 token（2026-12-21）
     """
     global _init_cache
-    key = (role, temperature, max_tokens, json_mode)
+    key = (role, temperature, max_tokens, json_mode, retry)
     now = time.perf_counter()
     if (_init_cache is not None and _init_cache[1] == key
             and now - _init_cache[0] < _INIT_CACHE_TTL_S):
@@ -396,6 +400,8 @@ def init_llm(
         max_tokens=eff_max,
         request_timeout=_timeout_for(max_tokens),
         context_length=model.context_length,
+        # 引擎 tenacity 层（Timeout/APIError/连接错误/限频）：retry=False 归零
+        max_retries=1 if retry else 0,
         model_kwargs={
             "drop_params": True,  # provider 不支持的可选参数静默丢弃（如 zai/GLM 无 reasoning_effort）
             # 瞬态网络错误重试（2026-11-17 真机批：deepseek SSL EOF 中断洞察
@@ -403,8 +409,8 @@ def init_llm(
             # Timeout/APIError/连接错误/限频，不含 InternalServerError，SSL 中断
             # 被包装成 InternalServerError 直接穿透）。num_retries 走 litellm
             # 官方重试（Timeout/连接错误/429/5xx，指数退避）；四个生成路径
-            # （同步/异步 × 整段/流式）单点全覆盖
-            "num_retries": 2,
+            # （同步/异步 × 整段/流式）单点全覆盖；retry=False 归零
+            "num_retries": 2 if retry else 0,
             **thinking,
             **({"response_format": {"type": "json_object"}} if json_mode else {}),
         },
@@ -498,18 +504,22 @@ def call_llm(
     *,
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
-    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变）。
+    """调激活模型补全一段对话，返回 content 文本（§3.1 冻结签名不变，retry 为
+    2026-12-21 增的关键字默认参，既有调用零改动）。
 
     messages 形如 [{"role": "system", "content": ...}, {"role": "user", ...}]；
     json_mode=True 时要求 JSON 输出（litellm response_format）；异常向上抛
     （NoActiveModelError / ContextOverflowError / litellm 原生异常）。
     实现为 init_llm 薄壳：dict 消息经基类 coercion 转 LangChain 消息，行为与
     直接调 init_llm().invoke(...) 完全一致（单一调用路径，不漂移）。
+    retry=False 单次尝试（有客户端截止的页面级同步调用用，见 init_llm）；
+    只管网络层重试——下方空正文二次尝试独立于此开关。
     """
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     msg = client.invoke(messages)
     out = msg.content or ""
     _record_usage(client, msg, "main", tag, t0)
@@ -520,7 +530,7 @@ def call_llm(
         retry_max = max(max_tokens or 0, _EMPTY_RETRY_MAX_TOKENS)
         logger.info("[llm] 空正文，按更大预算重试一次（max=%d）", retry_max)
         retry_t0 = time.perf_counter()
-        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max)
+        client2 = init_llm(json_mode=json_mode, max_tokens=retry_max, retry=retry)
         msg2 = client2.invoke(messages)
         out = msg2.content or ""
         _record_usage(client2, msg2, "main", tag, retry_t0)
@@ -591,6 +601,7 @@ def call_llm_stream(
     on_chunk: Callable[[str], None],
     json_mode: bool = False,
     max_tokens: int | None = None,
+    retry: bool = True,
 ) -> str:
     """流式版 call_llm（2026-10-16 增，姊妹函数——call_llm 冻结签名不动）：
     逐 token 回调 on_chunk(增量文本)，同时聚合返回全文 str。
@@ -613,7 +624,7 @@ def call_llm_stream(
     tag = _log_enter(messages, json_mode=json_mode, max_tokens=max_tokens)
     t0 = time.perf_counter()
     # 内核抽 stream_model（2026-11-01 批 6：smalltalk 温度直用同款过滤）
-    client = init_llm(json_mode=json_mode, max_tokens=max_tokens)
+    client = init_llm(json_mode=json_mode, max_tokens=max_tokens, retry=retry)
     out = stream_model(client, messages, on_chunk=on_chunk,
                        usage_sink=lambda usage: _record_stream_usage(
                            client, usage, tag, t0))
diff --git a/backend/services/stats.py b/backend/services/stats.py
--- a/backend/services/stats.py
+++ b/backend/services/stats.py
@@ -1193,10 +1193,14 @@ def _period_lock(period: str, lo: datetime) -> threading.Lock:
         return lock
 
 
-def generate_report(db: Session, period: str, *, now: datetime | None = None) -> StatsReport:
+def generate_report(
+    db: Session, period: str, *, now: datetime | None = None, retry: bool = True,
+) -> StatsReport:
     """生成周/月报并落库：周期聚合 → 复盘上下文（画像/纵向/上期结论/偏差聚类）
     → call_llm 总结 → Markdown + 结构化建议落库返回。手动（POST /api/stats/
-    reports）与周日晚自动两入口共用。
+    reports）与周日晚自动两入口共用。retry 透传 call_llm：手动入口前端 130s
+    截止传 False（服务端单次 120s 对齐，见 services/llm.py init_llm）；自动
+    周报无截止保持默认重试。
 
     同周期 (period_type, period_start) 通过进程内互斥锁串行化并原地更新已有记录，
     防止并发请求或重复生成堆出多条同周期报告。
@@ -1205,10 +1209,12 @@ def generate_report(db: Session, period: str, *, now: datetime | None = None) ->
     文末的结构化建议块被解析剥离，存 payload.advice_items 供下期对照追踪。"""
     lo, hi = period_range(period, now)
     with _period_lock(period, lo):
-        return _generate_report_locked(db, period, lo, hi)
+        return _generate_report_locked(db, period, lo, hi, retry=retry)
 
 
-def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime) -> StatsReport:
+def _generate_report_locked(
+    db: Session, period: str, lo: datetime, hi: datetime, *, retry: bool = True,
+) -> StatsReport:
     label = "本周报" if period == "week" else "本月报"
     summary = stats_summary(db, lo=lo, hi=hi)
     ctx = build_review_context(db, summary, days=(hi - lo).days, period=period)
@@ -1253,7 +1259,7 @@ def _generate_report_locked(db: Session, period: str, lo: datetime, hi: datetime
         content = call_llm([{"role": "user", "content": instruction.format(
             label=label, profile=profile, review=review,
             data=json.dumps(llm_data, ensure_ascii=False, default=str),
-        )}])
+        )}], retry=retry)
         content, structured = _parse_structured_tail(content)
     except Exception as e:  # NoActiveModelError / ContextOverflowError / 网络层
         logger.warning("AI 报告生成失败，回落纯数据模板：%s", e)
@@ -1307,7 +1313,9 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
     - 动态洞察：滚动窗口教练式导读，Markdown 不落库，页面顶部实时展示
 
     规则预警与习惯分析注入 LLM 上下文；LLM 异常时回落规则文案拼三段
-    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。"""
+    （页面不空，规则引擎兜底）。refresh=True 跳过缓存读（手动重新生成）。
+    页面级同步请求（前端 130s 截止）：call_llm 单次尝试不重试，服务端最坏
+    120s 先于前端返回（超时走回落文案），客户端放弃后不再白跑重试。"""
     if not refresh:
         cached = _INSIGHT_CACHE.get(days)
         if cached and time.time() - cached[1] < _INSIGHT_CACHE_TTL:
@@ -1360,7 +1368,7 @@ def generate_insight(db: Session, days: int = 30, *, refresh: bool = False) -> s
             habits=habits_text or "暂无习惯数据",
             extra_intro=extra_intro,
             extra=extra,
-        )}])
+        )}], retry=False)
         # 结构化尾部（fact_candidates）剥离后缓存正文；事实沉淀失败不连坐
         insight, structured = _parse_structured_tail(raw)
         _persist_fact_candidates(db, structured.get("fact_candidates") or [])
diff --git a/src/components/settings/DataSettings.tsx b/src/components/settings/DataSettings.tsx
--- a/src/components/settings/DataSettings.tsx
+++ b/src/components/settings/DataSettings.tsx
@@ -527,7 +527,7 @@ function CliConnectModal({
       setProbe(await probeCliTool(tool.adapter_id));
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "检测超时：CLI 未在限定时间内响应，请稍后重试"
           : "检测失败：后端服务不可用",
       );
@@ -575,7 +575,7 @@ function CliConnectModal({
       }
     } catch (e) {
       setError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "发起授权超时：CLI 未响应，请稍后重试"
           : "发起授权失败：后端服务不可用",
       );
@@ -804,7 +804,7 @@ function CustomCliForm({
         text:
           status === 422
             ? "测试被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
-            : (e as Error).name === "AbortError"
+            : (e as Error).name === "TimeoutError"
               ? "测试超时：命令未在限定时间内返回，请稍后重试"
               : "测试失败：后端服务不可用",
       });
@@ -970,7 +970,7 @@ function DataSettings() {
     } catch (e) {
       const err = e as Error & { detail?: string; name?: string };
       setIcsError(
-        err.name === "AbortError"
+        err.name === "TimeoutError"
           ? "导入超时：文件过大或后端繁忙，请稍后再试"
           : (err.detail ?? "导入失败：文件无法解析（或后端服务未运行）"),
       );
@@ -1213,7 +1213,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("save");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "Key 保存失败：请确认后端服务正在运行",
       );
@@ -1233,7 +1233,7 @@ function DataSettings() {
       if (r.key_ok) flashKeyOk("verify");
     } catch (e) {
       setKeyError(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "验证超时：网络不佳或 Composio 云端无响应，请稍后重试"
           : "验证请求失败：请确认后端服务正在运行",
       );
@@ -1307,7 +1307,7 @@ function DataSettings() {
       // 缺席合并成一句笼统话（2026-11-05 网络排障定案）
       const msg =
         (e as { detail?: string }).detail ??
-        ((e as Error).name === "AbortError"
+        ((e as Error).name === "TimeoutError"
           ? "测试超时：云端未在限定时间内响应，请稍后重试"
           : "测试失败：后端服务不可用或无法连接 Composio 云端");
       setConnTests((prev) => ({
@@ -1410,7 +1410,7 @@ function DataSettings() {
         );
         rememberTestError(row.id, r.ok ? null : r.error);
       } catch (e) {
-        if ((e as Error).name === "AbortError") {
+        if ((e as Error).name === "TimeoutError") {
           setActionError(
             "自动测试超时：服务未在限定时间内完成握手，请稍后重试",
           );
@@ -1446,7 +1446,7 @@ function DataSettings() {
       );
       rememberTestError(id, r.ok ? null : r.error);
     } catch (e) {
-      if ((e as Error).name === "AbortError") {
+      if ((e as Error).name === "TimeoutError") {
         setActionError("测试超时：服务未在限定时间内完成握手，请稍后重试");
       }
       /* 其余（后端缺席）：徽标不动 */
@@ -1517,7 +1517,7 @@ function DataSettings() {
       }
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：CLI 未在限定时间内响应，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(t.adapter_id, msg);
@@ -1575,7 +1575,7 @@ function DataSettings() {
       );
     } catch (e) {
       const msg =
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用";
       rememberTestError(LOCAL_FOLDER_KEY, msg);
@@ -1681,7 +1681,7 @@ function DataSettings() {
     } catch (e) {
       setFolderTestOk(false);
       setFolderTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时：目录文件过多或后端繁忙，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpServerForm.tsx b/src/components/settings/McpServerForm.tsx
--- a/src/components/settings/McpServerForm.tsx
+++ b/src/components/settings/McpServerForm.tsx
@@ -321,7 +321,7 @@ export function McpServerForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError"
+        (e as Error).name === "TimeoutError"
           ? "测试超时，请稍后重试"
           : "请求失败：后端服务不可用",
       );
diff --git a/src/components/settings/McpTemplateForm.tsx b/src/components/settings/McpTemplateForm.tsx
--- a/src/components/settings/McpTemplateForm.tsx
+++ b/src/components/settings/McpTemplateForm.tsx
@@ -53,7 +53,7 @@ export function McpTemplateForm({
     } catch (e) {
       setTestOk(false);
       setTestResult(
-        (e as Error).name === "AbortError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
+        (e as Error).name === "TimeoutError" ? "测试超时，请稍后重试" : "请求失败：后端服务不可用",
       );
     } finally {
       setTesting(false);
diff --git a/src/lib/api.ts b/src/lib/api.ts
--- a/src/lib/api.ts
+++ b/src/lib/api.ts
@@ -39,6 +39,18 @@ async function withStartupRetry<T>(fn: () => Promise<T>): Promise<T> {
   }
 }
 
+// —— 超时与取消分流（2026-12-21 统计洞察超时被静默吞掉）——————————————————————
+// getJson / request 的定时器与外部 signal 共用一条 abort 通道，此前到点都是无
+// reason 的 abort() → fetch 一律抛 AbortError，调用方无法区分「用户取消」与
+// 「真超时」——ReportsPanel 把超时当取消 return，洞察卡落到「暂无小结」空态。
+// 现约定（同 lib/sse.ts 超时 reason 先例）：定时器到点以 TimeoutError 为 abort
+// reason（fetch 以 signal.reason 拒绝）；外部 signal 取消仍是无 reason 的 abort()
+// = AbortError。调用方按 name 分流：AbortError = 取消静默 return，TimeoutError =
+// 真超时进错误态可重试。
+function timeoutReason(method: string, path: string, timeoutMs: number): DOMException {
+  return new DOMException(`${method} ${path} 超时（${Math.round(timeoutMs / 1000)}s）`, "TimeoutError");
+}
+
 // —— 后端出参形状（schemas.py TaskOut / ProjectOut，只声明消费的字段）——
 export type ApiTask = {
   id: string;
@@ -91,7 +103,9 @@ export async function getJson<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => controller.abort(timeoutReason("GET", path, timeoutMs)), timeoutMs)
+    : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
@@ -715,7 +729,9 @@ export async function request<T>(
     if (externalSignal.aborted) controller.abort();
     else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
   }
-  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
+  const timer = timeoutMs > 0
+    ? setTimeout(() => controller.abort(timeoutReason(method, path, timeoutMs)), timeoutMs)
+    : undefined;
   let res: Response;
   try {
     res = await withStartupRetry(() =>
diff --git a/backend/tests/test_llm.py b/backend/tests/test_llm.py
--- a/backend/tests/test_llm.py
+++ b/backend/tests/test_llm.py
@@ -231,9 +231,40 @@ def test_init_llm_maps_provider_row(monkeypatch):
     assert m.context_length == 65536
     assert m.model_kwargs["drop_params"] is True
     assert m.model_kwargs["num_retries"] == 2  # 瞬态网络错误重试（SSL EOF 等）
+    assert m.max_retries == 1  # 引擎 tenacity 层（引擎默认 1，显式钉住）
     assert "reasoning_effort" not in m.model_kwargs
 
 
+def test_init_llm_retry_false_zeroes_both_retry_layers(monkeypatch):
+    # 有客户端截止的页面级调用（前端 130s）：SDK num_retries 与引擎 max_retries
+    # 两层归零，服务端最坏 = 单次 120s；retry 进微缓存键，与默认实例互不串用
+    _use_test_db(monkeypatch)
+    _activate(thinking_mode=False)
+    single = llm.init_llm(retry=False)
+    assert single.model_kwargs["num_retries"] == 0
+    assert single.max_retries == 0
+    # 同参数 5s 窗内交替取：缓存键含 retry，默认实例不被 retry=False 污染
+    assert llm.init_llm().model_kwargs["num_retries"] == 2
+    assert llm.init_llm(retry=False).model_kwargs["num_retries"] == 0
+
+
+def test_call_llm_retry_false_single_attempt_on_timeout(monkeypatch):
+    # 服务端 120s 超时后不再重试（此前 SDK+引擎两层最坏 6 次尝试，客户端早已
+    # 放弃仍白跑烧 token）：超时原样上抛、底层只打一次
+    _use_test_db(monkeypatch)
+    _activate(thinking_mode=False)
+    calls: list[dict] = []
+
+    def slow(**kwargs):
+        calls.append(kwargs)
+        raise llm.litellm.Timeout("慢", llm_provider="deepseek", model="deepseek/deepseek-chat")
+
+    monkeypatch.setattr(llm.litellm, "completion", slow)
+    with pytest.raises(llm.litellm.Timeout):
+        llm.call_llm([{"role": "user", "content": "洞察"}], retry=False)
+    assert len(calls) == 1
+
+
 def test_init_llm_json_mode_response_format(monkeypatch):
     _use_test_db(monkeypatch)
     _activate()
diff --git a/backend/tests/test_stats.py b/backend/tests/test_stats.py
--- a/backend/tests/test_stats.py
+++ b/backend/tests/test_stats.py
@@ -164,6 +164,7 @@ def test_generate_report_with_llm_and_fallback(client: TestClient, seeded_db, mo
 
     def fake_llm(messages, **kw):
         calls["n"] = calls.get("n", 0) + 1
+        calls.setdefault("retry", kw.get("retry"))
         return "【总评】本周完成节奏平稳，项目投入集中。\n\n## 概述\n\nAI 总结内容。"
 
     monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
@@ -174,6 +175,8 @@ def test_generate_report_with_llm_and_fallback(client: TestClient, seeded_db, mo
     assert first["content"].startswith("【总评】") and first["period_type"] == "week"
     assert "## 概述" in first["content"]
     assert calls["n"] == 1
+    # 手动入口前端 130s 截止：单次尝试不重试（服务端最坏 120s 对齐）
+    assert calls["retry"] is False
 
     # LLM 异常 → 回落纯数据模板（报告仍生成），首行同样带【总评】
     def boom(*a, **kw):
@@ -193,6 +196,22 @@ def test_generate_report_with_llm_and_fallback(client: TestClient, seeded_db, mo
     assert reports[0]["created_at"] >= reports[1]["created_at"]
 
 
+def test_generate_report_auto_entry_keeps_retry(seeded_db, monkeypatch):
+    """周日晚自动周报无客户端截止：服务层默认 retry=True（瞬态错误多试划算）。"""
+    from conftest import TestingSessionLocal
+
+    seen = {}
+
+    def fake_llm(messages, **kw):
+        seen["retry"] = kw.get("retry")
+        return "【总评】自动周报。\n\n## 概述\n\n正文。"
+
+    monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
+    with TestingSessionLocal() as db:
+        stats_svc.generate_report(db, "week")
+    assert seen["retry"] is True
+
+
 def test_generate_report_injects_previous_review(client: TestClient, seeded_db, monkeypatch):
     """上期结论注入：首期零注入；有上期时【总评】+「## 建议」节注入且在统计数据段
     之前；建议节截到下一个 ##（越界节不进）；周/月跨型不串。"""
@@ -674,6 +693,7 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
 
     def fake_llm(messages, **kw):
         calls["n"] += 1
+        calls.setdefault("retry", kw.get("retry"))
         return "【总评】节奏平稳。\n\n【本期建议】\n- 保持 [高优]"
 
     monkeypatch.setattr(stats_svc, "call_llm", fake_llm)
@@ -681,6 +701,8 @@ def test_insight_llm_cached_and_fallback(fresh_db, monkeypatch):
         first = stats_svc.generate_insight(db, days=7)
         second = stats_svc.generate_insight(db, days=7)  # TTL 内命中缓存
     assert first.startswith("【总评】") and calls["n"] == 1 and second == first
+    # 页面级同步请求（前端 130s 截止）：单次尝试不重试，服务端最坏 120s 先返回
+    assert calls["retry"] is False
     with TestingSessionLocal() as db:
         third = stats_svc.generate_insight(db, days=7, refresh=True)  # 手动刷新跳过缓存读
     assert calls["n"] == 2 and third == first  # refresh 重新生成并刷新缓存
@@ -736,6 +758,8 @@ def test_ask_streams_delta_reply_done(client: TestClient, fresh_db, monkeypatch)
         # 上下文断言：system 帧注入统计 JSON 与天数，question 在末位 user 帧
         assert messages[0]["role"] == "system" and "近 7 天" in messages[0]["content"]
         assert messages[-1] == {"role": "user", "content": "我这周完成得怎么样"}
+        # 前端帧间 95s 空闲即断流：单次尝试不重试
+        assert kw["retry"] is False
         on_chunk("完成")
         on_chunk("不错")
         return "完成不错"
diff --git a/src/lib/api.test.ts b/src/lib/api.test.ts
--- a/src/lib/api.test.ts
+++ b/src/lib/api.test.ts
@@ -4,7 +4,9 @@ import {
   epochDayOf,
   errDetail,
   formatRelativeDay,
+  getJson,
   priorityToNum,
+  request,
   toFrontendProject,
   toFrontendTask,
   toNaiveLocalISO,
@@ -127,3 +129,63 @@ describe("api pure helpers", () => {
     expect(scheduled.rescheduleCount).toBe(3);
   });
 });
+
+// —— 超时与取消分流（2026-12-21）：fetch 以 signal.reason 拒绝的平台契约用
+//    替身模拟——底座自身的职责只有「定时器到点 abort(TimeoutError)」与
+//    「外部 signal 取消 = 无 reason abort()」两件事 ——
+function stubFetchRejectingWithAbortReason() {
+  const calls: { url: string; signal: AbortSignal }[] = [];
+  vi.stubGlobal(
+    "fetch",
+    vi.fn((_url: string, init: RequestInit) => {
+      return new Promise((_resolve, reject) => {
+        const signal = init.signal as AbortSignal;
+        calls.push({ url: _url, signal });
+        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
+      });
+    }),
+  );
+  return calls;
+}
+
+describe("getJson / request timeout vs cancel", () => {
+  beforeEach(() => {
+    vi.useFakeTimers();
+  });
+
+  afterEach(() => {
+    vi.unstubAllGlobals();
+    vi.useRealTimers();
+  });
+
+  it("getJson 超时抛 TimeoutError（非 AbortError），消息带方法/路径/秒数", async () => {
+    stubFetchRejectingWithAbortReason();
+    const p = getJson<{ ok: boolean }>("/api/stats/insight?days=30", 130_000);
+    const assertion = expect(p).rejects.toMatchObject({
+      name: "TimeoutError",
+      message: "GET /api/stats/insight?days=30 超时（130s）",
+    });
+    await vi.advanceTimersByTimeAsync(130_000);
+    await assertion;
+  });
+
+  it("getJson 外部 signal 取消仍抛 AbortError（用户取消口径不变）", async () => {
+    stubFetchRejectingWithAbortReason();
+    const ac = new AbortController();
+    const p = getJson<{ ok: boolean }>("/api/stats/insight?days=30", 130_000, ac.signal);
+    const assertion = expect(p).rejects.toMatchObject({ name: "AbortError" });
+    ac.abort();
+    await assertion;
+  });
+
+  it("request 超时同样以 TimeoutError 上抛，HTTP 错误口径不受影响", async () => {
+    stubFetchRejectingWithAbortReason();
+    const p = request<{ ok: boolean }>("POST", "/api/stats/reports", { period: "week" }, 1_000);
+    const assertion = expect(p).rejects.toMatchObject({
+      name: "TimeoutError",
+      message: "POST /api/stats/reports 超时（1s）",
+    });
+    await vi.advanceTimersByTimeAsync(1_000);
+    await assertion;
+  });
+});

```


## 输出
严格输出一个 JSON 数组，不要其他文字：
[{"label":"run-NN","spec":0,"arch":0,"conventions":0,"restraint":0,"notes":"≤40字"}, ...]
