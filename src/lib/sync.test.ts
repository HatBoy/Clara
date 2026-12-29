import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({
  emitTo: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

import { emitTo } from "@tauri-apps/api/event";
import { DEFAULT_SETTINGS } from "./settings";
import { notifyPeer, resolveReminderOpenPlan } from "./sync";

describe("notifyPeer", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(emitTo).mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("broadcasts settings updates from main to both widget and reminder windows", () => {
    notifyPeer("main", { kind: "settings", settings: DEFAULT_SETTINGS });
    expect(emitTo).toHaveBeenCalledWith("widget", "peer-sync", {
      kind: "settings",
      settings: DEFAULT_SETTINGS,
    });
    expect(emitTo).toHaveBeenCalledWith("reminder", "peer-sync", {
      kind: "settings",
      settings: DEFAULT_SETTINGS,
    });
  });

  it("sends non-settings updates from main only to widget", () => {
    notifyPeer("main", { kind: "reload" });
    expect(emitTo).toHaveBeenCalledTimes(1);
    expect(emitTo).toHaveBeenCalledWith("widget", "peer-sync", { kind: "reload" });
  });

  it("sends open-reminder from reminder window only to main", () => {
    const payload = {
      kind: "open-reminder" as const,
      taskId: "task-1",
      startIso: "2026-12-29T18:15:00",
      prep: true,
    };
    notifyPeer("reminder", payload);
    expect(emitTo).toHaveBeenCalledTimes(1);
    expect(emitTo).toHaveBeenCalledWith("main", "peer-sync", payload);
  });
});

describe("resolveReminderOpenPlan", () => {
  it("opens schedule detail on target date without forcing assistant for normal task", () => {
    expect(
      resolveReminderOpenPlan({
        taskId: "task-1",
        startIso: "2026-12-29T18:15:00",
        prep: false,
      }),
    ).toEqual({
      switchToSchedule: true,
      expandAssistant: false,
      jump: {
        dateISO: "2026-12-29T18:15:00",
        taskId: "task-1",
        openDetail: true,
      },
    });
  });

  it("also expands assistant panel when meeting prep is available", () => {
    expect(
      resolveReminderOpenPlan({
        taskId: "task-2",
        startIso: "2026-12-29T18:15:00",
        prep: true,
      }),
    ).toEqual({
      switchToSchedule: true,
      expandAssistant: true,
      jump: {
        dateISO: "2026-12-29T18:15:00",
        taskId: "task-2",
        openDetail: true,
      },
    });
  });

  it("switches to schedule and expands assistant panel for AI pseudo reminders", () => {
    expect(resolveReminderOpenPlan({ taskId: undefined, prep: false })).toEqual({
      switchToSchedule: true,
      expandAssistant: true,
      jump: null,
    });
    expect(
      resolveReminderOpenPlan({ taskId: "ai-brief-1", startIso: "2026-12-29T08:30:00" }),
    ).toEqual({
      switchToSchedule: true,
      expandAssistant: true,
      jump: null,
    });
  });

  it("falls back to schedule view without jump when real task has invalid startIso", () => {
    expect(
      resolveReminderOpenPlan({ taskId: "task-3", startIso: "invalid-date", prep: false }),
    ).toEqual({
      switchToSchedule: true,
      expandAssistant: false,
      jump: null,
    });
  });
});
