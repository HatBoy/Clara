import { describe, expect, it, vi } from "vitest";
import {
  annotateDayDividers,
  createChatStreamBuffer,
  findRetryUserContent,
} from "./chatStreamController";

function createFakeRaf() {
  let seq = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  const raf = vi.fn((cb: FrameRequestCallback) => {
    const id = seq++;
    callbacks.set(id, cb);
    return id;
  });
  const cancelRaf = vi.fn((id: number) => {
    callbacks.delete(id);
  });
  const flush = () => {
    const batch = [...callbacks.entries()];
    callbacks.clear();
    for (const [, cb] of batch) cb(performance.now());
  };
  return { raf, cancelRaf, flush, pendingCount: () => callbacks.size };
}

describe("chatStreamController", () => {
  it("coalesces multiple delta chunks into a single animation frame flush", () => {
    const fakeRaf = createFakeRaf();
    const flushed: string[] = [];
    const buf = createChatStreamBuffer((text) => flushed.push(text), fakeRaf);

    buf.append("你");
    buf.append("好");
    buf.append("世界");

    expect(fakeRaf.raf).toHaveBeenCalledTimes(1);
    expect(flushed).toEqual([]);

    fakeRaf.flush();
    expect(flushed).toEqual(["你好世界"]);
    expect(buf.getText()).toBe("你好世界");

    buf.append("！");
    fakeRaf.flush();
    expect(flushed).toEqual(["你好世界", "你好世界！"]);
  });

  it("keeps accumulated text on stop, cancels pending frame, aborts signal, and blocks late deltas", () => {
    const fakeRaf = createFakeRaf();
    const flushed: string[] = [];
    const buf = createChatStreamBuffer((text) => flushed.push(text), fakeRaf);

    buf.append("第一段");
    buf.append("第二段");
    expect(fakeRaf.pendingCount()).toBe(1);

    const partial = buf.stop();
    expect(partial).toBe("第一段第二段");
    expect(buf.isStopped()).toBe(true);
    expect(buf.signal.aborted).toBe(true);
    expect(fakeRaf.cancelRaf).toHaveBeenCalledTimes(1);
    expect(fakeRaf.pendingCount()).toBe(0);

    // Late chunks and flushes must be ignored
    buf.append("滞后文本");
    fakeRaf.flush();
    expect(flushed).toEqual([]);
    expect(buf.getText()).toBe("第一段第二段");
  });

  it("cancels pending frame when authoritative text replaces buffer", () => {
    const fakeRaf = createFakeRaf();
    const flushed: string[] = [];
    const buf = createChatStreamBuffer((text) => flushed.push(text), fakeRaf);

    buf.append("草稿");
    buf.replace("权威回复");
    fakeRaf.flush();

    expect(flushed).toEqual([]);
    expect(buf.getText()).toBe("权威回复");
  });

  it("annotates day dividers in a single linear pass across missing timestamps", () => {
    const now = new Date(2026, 11, 21, 15, 0, 0);
    const meta = annotateDayDividers(
      [
        { createdAt: "2026-12-19T10:00:00" },
        { createdAt: undefined },
        { createdAt: "2026-12-19T18:00:00" },
        { createdAt: "2026-12-20T09:00:00" },
        { createdAt: "2026-12-21T08:00:00" },
        { createdAt: "2026-12-21T14:00:00" },
      ],
      now,
    );

    expect(meta).toEqual([
      { dayKey: "2026-12-19", showDivider: true, label: "12月19日" },
      { dayKey: "", showDivider: false, label: "" },
      { dayKey: "2026-12-19", showDivider: false, label: "" },
      { dayKey: "2026-12-20", showDivider: true, label: "昨天" },
      { dayKey: "2026-12-21", showDivider: true, label: "今天" },
      { dayKey: "2026-12-21", showDivider: false, label: "" },
    ]);
  });

  it("finds the nearest preceding user message for retry", () => {
    const msgs = [
      { role: "user" as const, content: "问题 1" },
      { role: "assistant" as const, content: "回答 1" },
      { role: "user" as const, content: "问题 2" },
      { role: "assistant" as const, content: "出错了" },
    ];
    expect(findRetryUserContent(msgs, 3)).toBe("问题 2");
    expect(findRetryUserContent(msgs, 0)).toBeNull();
  });

  it("skips history reload after an error turn without touching buffer or signal", () => {
    const fakeRaf = createFakeRaf();
    const flushed: string[] = [];
    const buf = createChatStreamBuffer((text) => flushed.push(text), fakeRaf);

    buf.append("半截");
    buf.markErrored();
    expect(buf.shouldReloadHistory()).toBe(false);
    // 错误轮不是主动停止：信号未中止，流照常走到 done 正常 resolve
    expect(buf.isStopped()).toBe(false);
    expect(buf.signal.aborted).toBe(false);

    // 权威覆盖语义不变（error 帧文案整段替换半截增量）
    buf.replace("未激活任何模型");
    fakeRaf.flush();
    expect(flushed).toEqual([]);
    expect(buf.getText()).toBe("未激活任何模型");
  });

  it("reloads history on normal completion but not after stop", () => {
    const buf = createChatStreamBuffer(() => {}, createFakeRaf());
    expect(buf.shouldReloadHistory()).toBe(true);
    buf.stop();
    expect(buf.shouldReloadHistory()).toBe(false);
  });

  it("keeps the no-reload decision when stop follows an error", () => {
    const buf = createChatStreamBuffer(() => {}, createFakeRaf());
    buf.markErrored();
    buf.stop();
    expect(buf.isStopped()).toBe(true);
    expect(buf.shouldReloadHistory()).toBe(false);
  });
});
