import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 开机自启三函数是 OS 注册表的薄包装：替身化后只测 syncAutostart 的差异同步决策
vi.mock("@tauri-apps/plugin-autostart", () => ({
  isEnabled: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  emitTo: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: {
    getByLabel: vi.fn(),
  },
}));

import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { fetchServerPortConflict, forwardReminderEvent, syncAutostart } from "./tauri";

describe("syncAutostart", () => {
  beforeEach(() => {
    // isTauri() === true：仅 syncAutostart 走插件，其余 @tauri-apps 导入不触碰 window
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(isEnabled).mockReset();
    vi.mocked(enable).mockReset();
    vi.mocked(disable).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does nothing on boot when the preference is off and the Run value is absent", async () => {
    // 2026-12-21 前的缺陷形态：默认 auto_start=false 无条件 disable() → Windows os error 2
    vi.mocked(isEnabled).mockResolvedValue(false);
    await syncAutostart(false);
    expect(isEnabled).toHaveBeenCalledTimes(1);
    expect(enable).not.toHaveBeenCalled();
    expect(disable).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("disables only when the Run value exists", async () => {
    vi.mocked(isEnabled).mockResolvedValue(true);
    await syncAutostart(false);
    expect(disable).toHaveBeenCalledTimes(1);
    expect(enable).not.toHaveBeenCalled();
  });

  it("enables only when the Run value is absent", async () => {
    vi.mocked(isEnabled).mockResolvedValue(false);
    await syncAutostart(true);
    expect(enable).toHaveBeenCalledTimes(1);
    expect(disable).not.toHaveBeenCalled();
  });

  it("is a no-op when preference and OS state already agree on enabled", async () => {
    vi.mocked(isEnabled).mockResolvedValue(true);
    await syncAutostart(true);
    expect(enable).not.toHaveBeenCalled();
    expect(disable).not.toHaveBeenCalled();
  });

  it("reaches the OS on each step of an enable → disable toggle in one session", async () => {
    vi.mocked(isEnabled).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await syncAutostart(true);
    await syncAutostart(false);
    expect(enable).toHaveBeenCalledTimes(1);
    expect(disable).toHaveBeenCalledTimes(1);
  });

  it("logs once and never throws when the plugin rejects", async () => {
    vi.mocked(isEnabled).mockRejectedValue(new Error("boom"));
    await expect(syncAutostart(false)).resolves.toBeUndefined();
    expect(enable).not.toHaveBeenCalled();
    expect(disable).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("同步开机自启失败", expect.any(Error));
  });

  it("skips the plugin with a warning outside Tauri", async () => {
    // isTauri() === false（不能 unstub：`in window` 对 undefined 抛 ReferenceError）
    vi.stubGlobal("window", {});
    await syncAutostart(true);
    expect(isEnabled).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("fetchServerPortConflict", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(invoke).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns conflicted port from Tauri command", async () => {
    vi.mocked(invoke).mockResolvedValue(8086);
    await expect(fetchServerPortConflict()).resolves.toBe(8086);
    expect(invoke).toHaveBeenCalledWith("get_server_port_conflict");
  });

  it("returns null outside Tauri or when invoke fails", async () => {
    vi.mocked(invoke).mockRejectedValue(new Error("boom"));
    await expect(fetchServerPortConflict()).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledTimes(1);

    vi.stubGlobal("window", {});
    await expect(fetchServerPortConflict()).resolves.toBeNull();
  });
});

describe("forwardReminderEvent", () => {
  const sampleEvent = {
    task_id: "t1",
    title: "测试提醒",
    start_at: "2026-12-29T17:30:00",
    end_at: "2026-12-29T18:00:00",
    lead_min: 5,
    recurrence: false,
    project_name: null,
  };

  beforeEach(() => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.mocked(emitTo).mockReset().mockResolvedValue(undefined);
    vi.mocked(WebviewWindow.getByLabel).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("emits reminder-event before showing the always-on-top reminder window", async () => {
    const order: string[] = [];
    vi.mocked(emitTo).mockImplementation(async () => {
      order.push("emitTo");
    });
    const fakeWin = {
      setAlwaysOnTop: vi.fn(async () => {
        order.push("alwaysOnTop");
      }),
      show: vi.fn(async () => {
        order.push("show");
      }),
    };
    vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(fakeWin as never);

    await expect(forwardReminderEvent(sampleEvent)).resolves.toBe(true);
    expect(order).toEqual(["emitTo", "alwaysOnTop", "show"]);
    expect(fakeWin.setAlwaysOnTop).toHaveBeenCalledWith(true);
  });

  it("returns false when reminder window does not exist", async () => {
    vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(null);
    await expect(forwardReminderEvent(sampleEvent)).resolves.toBe(false);
  });
});
