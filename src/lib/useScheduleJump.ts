/**
 * 日程定位链（2026-12-29 抽取）：主窗画布（ScheduleCanvas）与桌面小部件今日页共用同一份
 * 「平滑滚到时刻 + 新卡 2.5s 脉冲高亮（split-highlight）」——快捷录入 / 搜索跳转 / 拆解首块 /
 * 草案回执 / 月视图切回日视图的待滚动 / 小部件两页录入都走这里，不再出现「主窗有定位、
 * 小部件没有」的漂移。画布保留自己的切视图、设日期、待滚动小时与幽灵块高亮。
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { HOUR_HEIGHT } from "./scheduleTime";

/** 定位落点：目标时刻行落在滚动容器视口 ratio 高度处（默认 35%，主窗定位链口径）；早段钟点为负钳到 0（时间轴顶）。
 *  「现在」线跟随传 0.3（用户定：红线恒在视口 30% 高度处）——两个比例刻意不同，互不牵动。 */
export function jumpScrollTop(
  hour: number,
  startHour: number,
  viewportHeight: number,
  ratio = 0.35,
): number {
  return Math.max(0, (hour - startHour) * HOUR_HEIGHT - viewportHeight * ratio);
}

/**
 * @param scrollRef 时间轴滚动容器
 * @param startHour 时间轴起始钟点（设置驱动）
 * @param onPulseEnd 脉冲节拍到点时的附加收尾（主窗幽灵块脉冲与任务卡共用同一节拍，在此一并清除）
 */
export function useScheduleJump(
  scrollRef: RefObject<HTMLElement | null>,
  startHour: number,
  onPulseEnd?: () => void,
) {
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    },
    [],
  );

  // rAF 后滚动：等本轮渲染把新卡 / 切日后的时间轴挂上再量视口高
  const scrollToHour = useCallback(
    (targetHour: number, behavior: ScrollBehavior = "smooth") => {
      requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        el.scrollTo({
          top: jumpScrollTop(targetHour, startHour, el.clientHeight),
          behavior,
        });
      });
    },
    [scrollRef, startHour],
  );

  /** 置脉冲高亮并重开 2.5s 节拍（重复调用先清旧定时器）；taskId 为 null = 只重置节拍 */
  const highlightTask = useCallback(
    (taskId: string | null) => {
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      setHighlightedTaskId(taskId);
      pulseTimerRef.current = window.setTimeout(() => {
        setHighlightedTaskId(null);
        onPulseEnd?.();
      }, 2500);
    },
    [onPulseEnd],
  );

  /** 定位链：滚到 hour；给了 taskId 则同时置脉冲高亮（卡容器按 id 匹配挂 split-highlight——全天条等无脉冲
   *  渲染面的任务传入无害，主窗 / 小部件对全天录入同样传 id） */
  const jumpTo = useCallback(
    (hour: number, taskId?: string) => {
      scrollToHour(hour);
      if (taskId) highlightTask(taskId);
    },
    [scrollToHour, highlightTask],
  );

  return { scrollToHour, jumpTo, highlightTask, highlightedTaskId };
}
