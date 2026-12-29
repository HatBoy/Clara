/**
 * 「现在」线跟随（2026-12-29，主窗日视图今天 / 桌面小部件今日页共用）：激活瞬间把红线放到视口 30% 高度处
 * （复用定位链落点公式 jumpScrollTop、比例 0.3——中间偏上，接下来的日程直接可见；上午早段 / 下午后段落点钳在轴顶 / 轴底），
 * 之后每分钟对齐一次、
 * 容器尺寸变化时按当前视口重新对齐（两窗尺寸用户可调）——任何时刻、任何窗口大小打开「今日」视图都不用手动翻时间轴。
 * 用户手动滚离红线附近（scrollTop 偏离落点 > 8px，含定位链 jumpTo 的平滑滚动）即暂停，滚回附近恢复；
 * active 变 true 或 recenterKey 变化（主窗点「今天」/ 小部件跨日）重新跟随；滚离后 30 分钟自动平滑归位
 * （用户定，2026-12-29：期间再滚重新计时）。
 * 激活对齐走 useLayoutEffect：先于同次提交后任何 rAF / 平滑滚动（月 → 日待滚动、收件箱页待定位项），
 * 后者从对齐后的位置起滚、不会被即时对齐打断。全部经 scrollTop 直写，不触发重渲染（画布「常驻不发热」）。
 */
import { useLayoutEffect, type RefObject } from "react";
import { jumpScrollTop } from "./useScheduleJump";

// 判定「用户还在看现在」的容差：分钟漂移 80/60 ≈ 1.3px，滚轮一格 ≈ 100px
const NEAR_PX = 8;
// 红线落点 = 视口 30% 高度处（用户定，2026-12-29）；定位链 jumpTo 的落点仍是 35%，两者互不牵动
const NOW_LINE_RATIO = 0.3;
// 滚离后多久自动归位（用户定：30 分钟）；每次滚离事件重新计时
const PAUSE_RETURN_MS = 30 * 60_000;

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
    // 每次都按容器当前 clientHeight 重算：主窗 / 小部件窗口尺寸用户可调，拖动边缘时 ResizeObserver 逐帧对齐
    const target = () => jumpScrollTop(nowHourOf(), startHour, el.clientHeight, NOW_LINE_RATIO);
    // 落点钳在可滚范围内：上午早段 jumpScrollTop 已钳 0（轴顶），下午后段落点超出可滚上限时钳在轴底——
    // 钳位值就是落点，否则自家 align 写出的 scrollTop 会被 scroll 监听判成「滚离」而进暂停态
    const landing = () => Math.min(target(), el.scrollHeight - el.clientHeight);
    let following = true;
    const align = () => {
      el.scrollTop = landing();
    };
    align(); // 激活 / 重新激活即定位
    // 滚离后的自动归位计时：滚离事件重新计时，滚回附近 / 重新激活时清掉；到点平滑滚回「现在」并恢复跟随
    //（归位途中的 scroll 事件会短暂再判为滚离并重新计时，落定后滚回附近即清除——无害）
    let pauseTimer: number | null = null;
    const clearPauseTimer = () => {
      if (pauseTimer !== null) {
        window.clearTimeout(pauseTimer);
        pauseTimer = null;
      }
    };
    const armPauseTimer = () => {
      clearPauseTimer();
      pauseTimer = window.setTimeout(() => {
        pauseTimer = null;
        following = true;
        el.scrollTo({ top: landing(), behavior: "smooth" });
      }, PAUSE_RETURN_MS);
    };
    // 自家对齐也会派发 scroll，但此刻 scrollTop === 落点 → 仍判为跟随；只有真正滚离才翻成暂停
    const onScroll = () => {
      following = Math.abs(el.scrollTop - landing()) <= NEAR_PX;
      if (following) clearPauseTimer();
      else armPauseTimer();
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const tick = window.setInterval(() => {
      if (following) align();
    }, 60_000);
    // 只对真正的尺寸变化对齐：observe() 的首次通知只报初始尺寸，而它会落在同次提交后定位链 jumpTo 的
    // rAF 平滑滚动起步之后、首个 scroll 事件之前（following 还是 true），即时 align 会把平滑滚动打断
    //（小部件收件箱页路径真机实证）。按尺寸是否变了判、不按"第几次通知"判——激活后同一帧内就缩窗，
    // 那次变化会并进首次通知里，按次数跳过会把它吞掉（2026-12-29 探针实证）
    let lastSize = `${el.clientWidth}x${el.clientHeight}`;
    const observer = new ResizeObserver(() => {
      const size = `${el.clientWidth}x${el.clientHeight}`;
      if (size === lastSize) return;
      lastSize = size;
      if (following) align();
    });
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      clearPauseTimer();
      window.clearInterval(tick);
      observer.disconnect();
    };
  }, [scrollRef, startHour, active, recenterKey]);
}
