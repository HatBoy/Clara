import { describe, expect, it } from "vitest";
import type { SearchTaskRow } from "../lib/api";
import { resolveSearchTaskAction } from "./SearchModal";

function makeRow(overrides: Partial<SearchTaskRow> = {}): SearchTaskRow {
  return {
    id: "t-1",
    title: "测试任务",
    notes: null,
    start_time: null,
    end_time: null,
    recurrence_rule: null,
    project_id: null,
    project_name: null,
    priority: "medium",
    done_at: null,
    ...overrides,
  };
}

describe("SearchModal resolveSearchTaskAction", () => {
  it("未排期已完成待办不再禁用，返回 todo 定位动作供跳入已完成视图", () => {
    const doneTodo = makeRow({
      id: "done-todo-1",
      project_id: "p-1",
      project_name: "研发",
      done_at: "2026-12-20T14:30:00",
    });

    expect(resolveSearchTaskAction(doneTodo)).toEqual({
      kind: "todo",
      row: doneTodo,
    });
  });

  it("未排期未完成待办返回 todo 定位动作", () => {
    const activeTodo = makeRow({ id: "active-1" });
    expect(resolveSearchTaskAction(activeTodo)).toEqual({
      kind: "todo",
      row: activeTodo,
    });
  });

  it("已排期日程（含已完成）返回 event 画布跳转动作", () => {
    const doneEvent = makeRow({
      id: "evt-1",
      start_time: "2026-12-25T10:00:00",
      done_at: "2026-12-25T11:00:00",
    });
    expect(resolveSearchTaskAction(doneEvent)).toEqual({
      kind: "event",
      startTime: "2026-12-25T10:00:00",
    });
  });
});
