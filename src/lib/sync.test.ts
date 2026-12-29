import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({
  emitTo: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

import { emitTo } from "@tauri-apps/api/event";
import { DEFAULT_SETTINGS } from "./settings";
import { notifyPeer } from "./sync";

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
});
