// 时间轴日程卡的内容（冲突徽标 / 标题行 + 右侧组 / 元信息）——主窗画布与桌面小部件
// 今日页共用：此前两处各写一份，完成对号位置、滞留徽标、冲突徽标、短卡档、可访问名
// 全部漂移过（小部件的完成对号与冲突徽标甚至是无 CSS 的裸节点）。几何 / 拖拽 / 拉伸
// 把手仍由各表面的卡片容器负责，这里只管「卡里画什么」
import { Check, Clock, Repeat, Zap } from "lucide-react";
import { recurrenceText, type ScheduledTask } from "../data/tasks";
import { fmtTime } from "../lib/scheduleTime";

const PRIORITY_LABELS = { high: "高", medium: "中", low: "低" } as const;

/** 拖拽冲突时卡片 title：冲突数 + 前三个冲突日程名（无冲突 undefined） */
export const eventConflictTip = (conflicts: ScheduledTask[]) =>
  conflicts.length
    ? `与 ${conflicts.length} 项日程冲突：${conflicts
        .slice(0, 3)
        .map((t) => t.title)
        .join("、")}`
    : undefined;

/** 卡片可访问名：标题，起至止（或全天），优先级，已完成 */
export const eventCardLabel = (
  event: ScheduledTask,
  start: number,
  end: number,
) =>
  `${event.title}，${event.allDay ? "全天" : `${fmtTime(start)}${event.end ? `至${fmtTime(end)}` : ""}`}，${PRIORITY_LABELS[event.priority]}优先级${event.done ? "，已完成" : ""}`;

export function TimelineEventCardBody({
  event,
  start,
  end,
  resizing,
  conflictCount,
  replacing,
  compact,
}: {
  event: ScheduledTask;
  start: number; // 显示用起点（拖动中为预览值）
  end: number; // 显示用终点
  resizing: boolean; // 拉伸中：元信息显示起止区间
  conflictCount: number; // 拖动落点冲突数（>0 渲染徽标）
  replacing: boolean; // 拆解草案预览期间原卡「待替换」徽标
  compact?: boolean; // 月视图紧凑变体（单行内容）
}) {
  return (
    <>
      {conflictCount > 0 && (
        <span className="schedule-conflict-badge">{conflictCount}</span>
      )}
      {compact ? (
        <span className="timeline-event-compact">
          <span className="timeline-event-compact-time">
            {event.allDay ? "全天" : fmtTime(start)}
          </span>
          <span className="timeline-event-compact-title">{event.title}</span>
          {event.done && (
            <Check
              size={12}
              strokeWidth={2.5}
              className="timeline-event-done-mark"
            />
          )}
        </span>
      ) : (
        <>
          <div className="timeline-event-title-row">
            <span className="timeline-event-title">{event.title}</span>
            {/* 右侧组：完成绿对号 + 项目 pill——绿勾与项目名同组并排不重叠；
                窄卡 pill 隐藏但绿勾保留（完成态信号不受降级） */}
            <span className="timeline-event-title-right">
              {replacing && (
                <span className="timeline-replacing-badge">待替换</span>
              )}
              {!event.done && (event.rescheduleCount ?? 0) >= 3 && (
                <span
                  className="timeline-stalled-badge"
                  title={`已顺延 ${event.rescheduleCount} 次 · 点击打开详情可排 15 分钟`}
                >
                  <Zap size={10} strokeWidth={2} />×{event.rescheduleCount}
                </span>
              )}
              {event.done && (
                <Check
                  size={13}
                  strokeWidth={2.5}
                  className="timeline-event-done-mark"
                />
              )}
              {event.project && (
                <span className="timeline-event-tag">{event.project}</span>
              )}
            </span>
          </div>
          <span className="timeline-event-meta">
            <Clock size={12} strokeWidth={2} />
            {event.end || resizing
              ? `${fmtTime(start)} – ${fmtTime(end)}`
              : fmtTime(start)}
            {event.recurrence && (
              <>
                <Repeat size={12} strokeWidth={2} />
                {recurrenceText(event.recurrence, event.dateOffset)}
              </>
            )}
          </span>
        </>
      )}
    </>
  );
}

export default TimelineEventCardBody;
