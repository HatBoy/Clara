// 时间轴拖拽/拉伸期 Alt 修饰键监听（主窗画布与桌面小部件今日页共用）：
// 仅在时间轴拖拽/拉伸激活态挂载 window keydown/keyup，按下/松开 Alt 原地即时回调，
// 拖拽结束、取消或卸载时自动解绑，零常驻监听开销。
import { useEffect, useRef } from "react";

type KeyEventTarget = Pick<Window, "addEventListener" | "removeEventListener">;

export function bindTimelineAltKey(
  target: KeyEventTarget,
  onAltChange: (fine: boolean) => void,
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Alt" && !e.repeat) {
      onAltChange(true);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === "Alt") {
      onAltChange(false);
    }
  };
  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  return () => {
    target.removeEventListener("keydown", onKeyDown);
    target.removeEventListener("keyup", onKeyUp);
  };
}

export function useTimelineAltKey(
  active: boolean,
  onAltChange: (fine: boolean) => void,
): void {
  const callbackRef = useRef(onAltChange);
  useEffect(() => {
    callbackRef.current = onAltChange;
  }, [onAltChange]);

  useEffect(() => {
    if (!active) return;
    return bindTimelineAltKey(window, (fine) => callbackRef.current(fine));
  }, [active]);
}
