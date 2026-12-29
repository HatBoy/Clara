/**
 * 「现在」线跟随（2026-12-29，主窗日视图今天 / 桌面小部件今日页共用）：激活瞬间把红线放到视口 35% 高度处
 * （与定位链同一落点公式 jumpScrollTop——中间偏上，接下来两个多小时的日程直接可见），之后每分钟对齐一次、
 * 容器尺寸变化时对齐——任何时刻打开「今日」视图都不用手动翻时间轴。
 * 用户手动滚离红线附近（scrollTop 偏离落点 > 8px，含定位链 jumpTo 的平滑滚动）即暂停，滚回附近恢复；
 * active 变 true 或 recenterKey 变化（主窗点「今天」/ 小部件跨日）重新跟随。
 * 激活对齐走 useLayoutEffect：先于同次提交后任何 rAF / 平滑滚动（月 → 日待滚动、收件箱页待定位项），
 * 后者从对齐后的位置起滚、不会被即时对齐打断。全部经 scrollTop 直写，不触发重渲染（画布「常驻不发热」）。
 */
import { useLayoutEffect, type RefObject } from "react";
import { jumpScrollTop } from "./useScheduleJump";

// 判定「用户还在看现在」的容差：分钟漂移 80/60 ≈ 1.3px，滚轮一格 ≈ 100px
const NEAR_PX = 8;

const nowHourOf = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

export function useNowFollow(
  scrollRef: RefObject<HTMLElement | null>,
  startHour: number,
  active: boolean,
  recenterKey: string | number,
): void {
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!active || !el) return;
    const target = () => jumpScrollTop(nowHourOf(), startHour, el.clientHeight);
    let following = true;
    const align = () => {
      el.scrollTop = target();
    };
    align(); // 激活 / 重新激活即定位
    // 自家对齐也会派发 scroll，但此刻 scrollTop === 落点 → 仍判为跟随；只有真正滚离才翻成暂停
    const onScroll = () => {
      following = Math.abs(el.scrollTop - target()) <= NEAR_PX;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const tick = window.setInterval(() => {
      if (following) align();
    }, 60_000);
    // observe() 的首次通知只报初始尺寸：跳过——它会落在同次提交后定位链 jumpTo 的 rAF 平滑滚动起步之后、
    // 首个 scroll 事件之前（following 还是 true），即时 align 会把平滑滚动打断（小部件收件箱页路径真机实证）
    let observed = false;
    const observer = new ResizeObserver(() => {
      if (!observed) {
        observed = true;
        return;
      }
      if (following) align();
    });
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.clearInterval(tick);
      observer.disconnect();
    };
  }, [scrollRef, startHour, active, recenterKey]);
}
