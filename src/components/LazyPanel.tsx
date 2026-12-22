// 懒面板（启动优化，2026-12-22）：条件挂载的重面板经 lazyModule 缓存 + LazyPanel 渲染，入口
// chunk 不再静态携带设置页（含二维码）、统计图表、数据源、收件箱、搜索等非首屏代码。
// 不用 React.lazy + Suspense：lazy 首次渲染必挂起，而 React 19.2 对 Suspense 兜底→内容的揭示
// 按 300 ms 节流——即使 chunk 已预载，每个面板每次会话首开也要白占 300 ms（2026-12-22 实测）。
// 这里模块命中即同步渲染（与静态 import 零差别）；未命中渲染 fallback、加载完以普通 setState 提交。
// 开发期与 React.lazy 同款限制：改懒面板源码后 Vite 可能整页刷新而非热更新
import { useEffect, useReducer, useState, type ComponentProps, type ElementType, type ReactNode } from "react";

export type LazyModule<T extends ElementType> = {
  /** 同步取已加载组件；未加载为 null */
  get: () => T | null;
  /** 触发加载（幂等：并发与重复调用共享同一次加载；失败时释放占位允许重试） */
  ensure: () => Promise<void>;
};

export function lazyModule<T extends ElementType>(
  load: () => Promise<{ default: T }>,
): LazyModule<T> {
  let mod: T | null = null;
  let pending: Promise<void> | null = null;
  return {
    get: () => mod,
    ensure: () =>
      pending ??
      (pending = load().then(
        (m) => {
          mod = m.default;
        },
        (err) => {
          pending = null;
          throw err;
        },
      )),
  };
}

// 组件类型经 prop 传入而非渲染期取值当 JSX 标签（react-hooks/static-components：标签不能是
// 渲染期创建的值；多态 as-prop 同款形态）
function ResolvedPanel<T extends ElementType>({ Comp, props }: { Comp: T; props: ComponentProps<T> }) {
  return <Comp {...props} />;
}

/** 用法：<LazyPanel load={xPanel} fallback={<占位/>} {...原面板 props} />——外层条件挂载照旧 */
export function LazyPanel<T extends ElementType>({
  load,
  fallback = null,
  ...props
}: { load: LazyModule<T>; fallback?: ReactNode } & ComponentProps<T>) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [failed, setFailed] = useState<{ load: LazyModule<T>; error: Error } | null>(null);
  const Comp = load.get();
  useEffect(() => {
    if (Comp) return;
    let cancelled = false;
    load.ensure().then(
      () => {
        if (!cancelled) bump();
      },
      (err: unknown) => {
        if (!cancelled) {
          setFailed({ load, error: err instanceof Error ? err : new Error(String(err)) });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load, Comp]);
  if (failed && failed.load === load) throw failed.error;
  return Comp ? <ResolvedPanel Comp={Comp} props={props} /> : fallback;
}
