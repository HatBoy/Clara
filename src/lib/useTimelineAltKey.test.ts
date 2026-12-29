import { describe, expect, it, vi } from "vitest";
import { bindTimelineAltKey } from "./useTimelineAltKey";

type KeyEventLike = { key: string; repeat?: boolean };
type KeyListener = (e: KeyEventLike) => void;

function createFakeKeyTarget() {
  const listeners = new Map<string, Set<KeyListener>>();
  return {
    addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      if (typeof fn !== "function") return;
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn as unknown as KeyListener);
    },
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      if (typeof fn !== "function") return;
      listeners.get(type)?.delete(fn as unknown as KeyListener);
    },
    dispatch(type: "keydown" | "keyup", event: KeyEventLike) {
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
    listenerCount(type: "keydown" | "keyup") {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

describe("bindTimelineAltKey", () => {
  it("激活态下 Alt keydown / keyup 分别回调 true / false", () => {
    const target = createFakeKeyTarget();
    const onAltChange = vi.fn();

    const unbind = bindTimelineAltKey(target, onAltChange);
    target.dispatch("keydown", { key: "Alt", repeat: false });
    target.dispatch("keyup", { key: "Alt" });

    expect(onAltChange).toHaveBeenCalledTimes(2);
    expect(onAltChange).toHaveBeenNthCalledWith(1, true);
    expect(onAltChange).toHaveBeenNthCalledWith(2, false);

    unbind();
  });

  it("过滤 repeat: true 的重复 keydown 与非 Alt 按键", () => {
    const target = createFakeKeyTarget();
    const onAltChange = vi.fn();

    const unbind = bindTimelineAltKey(target, onAltChange);
    target.dispatch("keydown", { key: "Alt", repeat: true });
    target.dispatch("keydown", { key: "Shift", repeat: false });
    target.dispatch("keydown", { key: "Control", repeat: false });
    target.dispatch("keydown", { key: "a", repeat: false });
    target.dispatch("keyup", { key: "Shift" });
    target.dispatch("keyup", { key: "Escape" });

    expect(onAltChange).not.toHaveBeenCalled();

    unbind();
  });

  it("解绑后（非激活态或卸载后）不再响应 Alt 事件且无残留监听", () => {
    const target = createFakeKeyTarget();
    const onAltChange = vi.fn();

    const unbind = bindTimelineAltKey(target, onAltChange);
    expect(target.listenerCount("keydown")).toBe(1);
    expect(target.listenerCount("keyup")).toBe(1);

    unbind();
    expect(target.listenerCount("keydown")).toBe(0);
    expect(target.listenerCount("keyup")).toBe(0);

    target.dispatch("keydown", { key: "Alt", repeat: false });
    target.dispatch("keyup", { key: "Alt" });
    expect(onAltChange).not.toHaveBeenCalled();
  });
});
