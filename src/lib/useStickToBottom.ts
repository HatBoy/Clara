// 双聊天面板共享的智能吸底滚动 Hook（CopilotPanel / StatsChatPanel 共用）：
// 仅当用户原本处于底部 <90px 内时跟随新消息滚底；上翻阅览历史时冻结位置并给出 hasNewBelow 提示。
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

export function useStickToBottom(
  containerRef: RefObject<HTMLElement | null>,
  depKey: number | string,
  smooth = false,
) {
  const stickRef = useRef(true);
  const prevDepRef = useRef<number | string>(depKey);
  const [hasNewBelow, setHasNewBelow] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onScroll = () => {
      const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
      stickRef.current = near;
      if (near) setHasNewBelow(false);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [containerRef]);

  const scrollToBottom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    stickRef.current = true;
    setHasNewBelow(false);
    if (smooth) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, [containerRef, smooth]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (stickRef.current) {
      if (smooth) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      setHasNewBelow(false);
    } else if (prevDepRef.current !== depKey) {
      setHasNewBelow(true);
    }
    prevDepRef.current = depKey;
  }, [containerRef, depKey, smooth]);

  return { stickRef, hasNewBelow, scrollToBottom };
}
