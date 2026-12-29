import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/tauri", () => ({
  isTauri: () => false,
  fetchServerPort: vi.fn(),
  fetchServerPortConflict: vi.fn(),
  setServerPort: vi.fn(),
}));

import { getPortStatusHint } from "./GeneralSettings";

describe("getPortStatusHint", () => {
  it("returns null when there is no conflict, error, or pending save", () => {
    expect(
      getPortStatusHint({
        serverPort: 8086,
        conflictPort: null,
        portError: null,
        portSaved: false,
      }),
    ).toBeNull();
  });

  it("shows conflict warning when configured port matches conflicted startup port", () => {
    const hint = getPortStatusHint({
      serverPort: 8086,
      conflictPort: 8086,
      portError: null,
      portSaved: false,
    });
    expect(hint).toEqual({
      tone: "bad",
      text: "端口 8086 已被其他程序占用，无法启动后台服务，请修改为其他端口后重启应用",
    });
  });

  it("switches to restart notice once user saves a different port", () => {
    const hint = getPortStatusHint({
      serverPort: 9090,
      conflictPort: 8086,
      portError: null,
      portSaved: true,
    });
    expect(hint).toEqual({
      tone: "ok",
      text: "已保存新端口 9090，请重启应用以生效",
    });
  });

  it("restores conflict warning if user switches back to the conflicted port", () => {
    const hint = getPortStatusHint({
      serverPort: 8086,
      conflictPort: 8086,
      portError: null,
      portSaved: true,
    });
    expect(hint?.tone).toBe("bad");
    expect(hint?.text).toContain("8086");
  });

  it("prioritizes validation error over conflict warning", () => {
    const hint = getPortStatusHint({
      serverPort: 8086,
      conflictPort: 8086,
      portError: "请输入 1024–65535 之间的整数端口，已恢复原值",
      portSaved: false,
    });
    expect(hint).toEqual({
      tone: "bad",
      text: "请输入 1024–65535 之间的整数端口，已恢复原值",
    });
  });
});
