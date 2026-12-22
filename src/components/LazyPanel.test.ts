import { describe, expect, it, vi } from "vitest";
import { lazyModule } from "./LazyPanel";

const Comp = () => null;

describe("lazyModule", () => {
  it("get 同步命中已加载组件，未加载为 null", async () => {
    let resolve!: (m: { default: typeof Comp }) => void;
    const load = vi.fn(() => new Promise<{ default: typeof Comp }>((r) => (resolve = r)));
    const m = lazyModule(load);
    expect(m.get()).toBeNull();
    const p = m.ensure();
    expect(m.get()).toBeNull();
    resolve({ default: Comp });
    await p;
    expect(m.get()).toBe(Comp);
  });

  it("ensure 幂等：并发与重复调用共享同一次加载", async () => {
    const load = vi.fn(async () => ({ default: Comp }));
    const m = lazyModule(load);
    await Promise.all([m.ensure(), m.ensure()]);
    await m.ensure();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
