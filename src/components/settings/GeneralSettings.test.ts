import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../lib/settings";

vi.mock("../../lib/tauri", () => ({
  isTauri: () => false,
  fetchServerPort: vi.fn(),
  fetchServerPortConflict: vi.fn(),
  setServerPort: vi.fn(),
}));

import GeneralSettings, { getPortStatusHint } from "./GeneralSettings";

describe("getPortStatusHint", () => {
  it("returns null when there is no conflict and no validation error", () => {
    expect(
      getPortStatusHint({
        serverPort: 8086,
        conflictPort: null,
        portError: null,
      }),
    ).toBeNull();
  });

  it("shows conflict warning when configured port matches conflicted startup port", () => {
    const hint = getPortStatusHint({
      serverPort: 8086,
      conflictPort: 8086,
      portError: null,
    });
    expect(hint).toEqual({
      tone: "bad",
      text: "端口 8086 已被其他程序占用，无法启动后台服务，请修改为其他端口后重启应用",
    });
  });

  it("shows restart notice whenever configured port differs from conflicted startup port", () => {
    const hint = getPortStatusHint({
      serverPort: 9090,
      conflictPort: 8086,
      portError: null,
    });
    expect(hint).toEqual({
      tone: "ok",
      text: "已修改为端口 9090，请重启应用以生效",
    });
  });

  it("restores conflict warning if user switches back to the conflicted port", () => {
    const hint = getPortStatusHint({
      serverPort: 8086,
      conflictPort: 8086,
      portError: null,
    });
    expect(hint?.tone).toBe("bad");
    expect(hint?.text).toContain("8086");
  });

  it("prioritizes validation error over conflict warning", () => {
    const hint = getPortStatusHint({
      serverPort: 8086,
      conflictPort: 8086,
      portError: "请输入 1024–65535 之间的整数端口，已恢复原值",
    });
    expect(hint).toEqual({
      tone: "bad",
      text: "请输入 1024–65535 之间的整数端口，已恢复原值",
    });
  });
});

describe("GeneralSettings notify_style options", () => {
  it("renders only floating and corner options without system notification", () => {
    const html = renderToStaticMarkup(
      createElement(GeneralSettings, {
        settings: DEFAULT_SETTINGS,
        onUpdate: () => {},
      }),
    );
    expect(html).toContain("居中悬浮框");
    expect(html).toContain("右下角悬浮框");
    expect(html).not.toContain("系统通知");
  });
});
