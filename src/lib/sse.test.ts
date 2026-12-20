import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { streamSsePost } from "./sse";

function makeStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let idx = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(chunks[idx++]);
      } else {
        controller.close();
      }
    },
  });
}

describe("streamSsePost", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("decodes split UTF-8 multi-byte chars, multiple coalesced events, skips comments and bad JSON", async () => {
    const enc = new TextEncoder();
    const payload = [
      ": connected",
      "",
      ": ping",
      "",
      'data: {"type":"delta","text":"你好世界"}',
      "",
      "data: {bad-json",
      "",
      'data: {"type":"done"}',
      "",
      "",
    ].join("\n");
    const fullBytes = enc.encode(payload);
    // 在“你”字 UTF-8 3 字节中间劈开 chunk，验证流式解码不乱码
    const chineseIdx = payload.indexOf("你");
    const splitByteIdx = enc.encode(payload.slice(0, chineseIdx)).length + 1;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        body: makeStream([fullBytes.slice(0, splitByteIdx), fullBytes.slice(splitByteIdx)]),
      }),
    );

    const events: { type: string; text?: string }[] = [];
    await streamSsePost("http://127.0.0.1:8000/api/ai/chat", { q: "hi" }, "对话", (ev) => {
      events.push(ev as { type: string; text?: string });
    });

    expect(events).toEqual([
      { type: "delta", text: "你好世界" },
      { type: "done" },
    ]);
  });

  it("throws descriptive error when HTTP response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        body: null,
      }),
    );

    await expect(
      streamSsePost("http://127.0.0.1:8000/api/stats/ask", {}, "统计问答", () => {}),
    ).rejects.toThrow("统计问答请求失败: 503");
  });

  it("stops reading promptly when external AbortSignal fires", async () => {
    const ac = new AbortController();
    const enc = new TextEncoder();
    const cancel = vi.fn();
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;

    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
        controller.enqueue(enc.encode('data: {"n":1}\n\n'));
      },
      pull() {
        return new Promise<void>(() => {
          // 模拟长连接等待下一帧
        });
      },
      cancel,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((_url: string, init: RequestInit) => {
        init.signal?.addEventListener("abort", () => {
          cancel();
          streamController?.error(new DOMException("Aborted", "AbortError"));
        });
        return Promise.resolve({ ok: true, status: 200, body });
      }),
    );

    const seen: { n: number }[] = [];
    const run = streamSsePost<{ n: number }>(
      "http://127.0.0.1:8000/api/ai/chat",
      {},
      "对话",
      (ev) => {
        seen.push(ev);
        if (ev.n === 1) ac.abort();
      },
      ac.signal,
      0,
    );

    await expect(run).rejects.toThrow("Aborted");
    expect(seen).toEqual([{ n: 1 }]);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
