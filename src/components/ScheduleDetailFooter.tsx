// 日程详情浮层底栏（主窗 / 小部件共享，ADR-0003）：四钮两组——左组低频 [拆解][退回]、
// 右组高频 [纪要][删除]，中间弹性空隙，删除恒为最右锚点；全部沿用同一规格
// （.schedule-detail-action：无框透明底、高 26px、图标 13px + 两字 12.5px、hover 浅灰底），
// 仅删除 hover 变红（.danger）。不适用的钮不渲染（而非禁用变灰）；显隐由日程状态决定、
// 两处同一规则（detailFooterVisibility）。纯展示：进行态 / 报错文案由父级传入
import { Inbox, ListTree, NotebookPen, Trash2 } from "lucide-react";
import { dateKeyOfOffset, type ScheduledTask } from "../data/tasks";
import ConfirmPopover from "./ConfirmPopover";

export type DetailFooterVisibility = {
  minutes: boolean; // 会后纪要：被点实例日 ≤ 今天 ∧ 非全天 ∧ canMinutes（仅主页面）
  back: boolean; // 退回收件箱：非重复系列实例（单次行或例外实体）
  split: boolean; // 拆解：非重复 ∧ 未完成 ∧ 非例外行
};

/** 底栏显隐规则（两处同一规则）。offset = 被点实例日（相对今天），不用主行 dateOffset */
export const detailFooterVisibility = (
  task: Pick<ScheduledTask, "recurrence" | "done" | "isException" | "allDay">,
  offset: number,
  canMinutes: boolean,
): DetailFooterVisibility => ({
  minutes: canMinutes && offset <= 0 && !task.allDay,
  back: !task.recurrence,
  split: !task.recurrence && !task.done && !task.isException,
});

const ACTION_ICON = { size: 13, strokeWidth: 2 } as const;

export function ScheduleDetailFooter({
  task,
  offset,
  canMinutes,
  splitting,
  splitError,
  onMinutes,
  onBack,
  onSplit,
  onDelete,
}: {
  task: ScheduledTask;
  offset: number;
  canMinutes: boolean;
  splitting: boolean;
  splitError: string | null;
  onMinutes: () => void;
  onBack: () => void;
  /** 缺省 = 表面无拆解能力（画布 onSplitTask 可选），拆解钮不渲染 */
  onSplit?: () => void;
  onDelete: (opts?: { mode: "this" | "following" | "all"; date: string }) => void;
}) {
  const v = detailFooterVisibility(task, offset, canMinutes);
  const instanceDate = dateKeyOfOffset(offset);
  return (
    <>
      {/* 拆解失败提示独占一行置于按钮行上方（不挤压钮） */}
      {splitError && (
        <p className="schedule-detail-split-err" role="alert">
          {splitError}
        </p>
      )}
      <div className="schedule-detail-footer">
        <div className="schedule-detail-footer-left">
          {v.split && onSplit && (
            <button
              type="button"
              className="schedule-detail-action"
              title="拆解任务"
              aria-label="拆解任务"
              disabled={splitting}
              onClick={onSplit}
            >
              <ListTree
                size={ACTION_ICON.size}
                strokeWidth={ACTION_ICON.strokeWidth}
                className={splitting ? "inbox-spin" : undefined}
              />
              <span>拆解</span>
            </button>
          )}
          {v.back && (
            <button
              type="button"
              className="schedule-detail-action"
              title="退回收件箱"
              aria-label="退回收件箱"
              onClick={onBack}
            >
              <Inbox size={ACTION_ICON.size} strokeWidth={ACTION_ICON.strokeWidth} />
              <span>退回</span>
            </button>
          )}
        </div>
        <div className="schedule-detail-footer-right">
          {v.minutes && (
            <button
              type="button"
              className="schedule-detail-action"
              title="会后纪要"
              aria-label="会后纪要"
              onClick={onMinutes}
            >
              <NotebookPen size={ACTION_ICON.size} strokeWidth={ACTION_ICON.strokeWidth} />
              <span>纪要</span>
            </button>
          )}
          {/* 删除：二次确认气泡（任务已删草稿无意义，确认后不走关闭提交路径）；
              重复系列纵向三选——仅本次 = 后端墓碑挖空该日实例（系列行保留）、本次及后续 =
              UNTIL 截断到被删日前一天、全部日程 = 整任务删（后端按生命周期判定物理删/软删）；
              非重复维持两钮直接删。措辞与拖拽三问（SeriesScopeAsk）同一套 */}
          <ConfirmPopover
            message={task.recurrence ? "重复日程，删除范围：" : "删除这个日程？"}
            actions={
              task.recurrence
                ? [
                    {
                      text: "仅本次",
                      tone: "danger-outline",
                      onClick: () => onDelete({ mode: "this", date: instanceDate }),
                    },
                    {
                      text: "本次及后续",
                      tone: "danger-outline",
                      onClick: () => onDelete({ mode: "following", date: instanceDate }),
                    },
                    {
                      text: "全部日程",
                      onClick: () => onDelete(),
                    },
                  ]
                : undefined
            }
            onConfirm={() => onDelete()}
            buttonClass="schedule-detail-action danger"
            buttonTitle="删除"
            icon={<Trash2 size={ACTION_ICON.size} strokeWidth={ACTION_ICON.strokeWidth} />}
            label="删除"
          />
        </div>
      </div>
    </>
  );
}

export default ScheduleDetailFooter;
