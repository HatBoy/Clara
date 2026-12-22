// Rust 宿主与前端共享的快捷键动作表必须同集合、同默认键位
// （lib.rs::SHORTCUT_DEFAULTS ↔ src/lib/shortcuts.ts::SHORTCUT_ACTIONS，原 shortcuts.md 文字约束的替代）
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(".");

function rustDefaults(): Map<string, string> {
  const src = fs.readFileSync(path.join(ROOT, "src-tauri/src/lib.rs"), "utf8");
  const table = src.slice(src.indexOf("const SHORTCUT_DEFAULTS"), src.indexOf("];", src.indexOf("const SHORTCUT_DEFAULTS")));
  return new Map([...table.matchAll(/\("([a-z-]+)",\s*"((?:[^"\\]|\\.)*)"\)/g)].map((m) => [m[1], m[2]]));
}

function tsActions(): Map<string, string> {
  const src = fs.readFileSync(path.join(ROOT, "src/lib/shortcuts.ts"), "utf8");
  const table = src.slice(src.indexOf("export const SHORTCUT_ACTIONS"));
  return new Map(
    [...table.matchAll(/id:\s*"([a-z-]+)",[\s\S]*?defaultCombo:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => [m[1], m[2]]),
  );
}

describe("shortcut table parity (Rust ↔ TypeScript)", () => {
  const rust = rustDefaults();
  const ts = tsActions();

  it("exposes the same action ids on both sides", () => {
    expect([...ts.keys()].sort()).toEqual([...rust.keys()].sort());
  });

  it("keeps default combos identical on both sides", () => {
    const drift = [...rust.keys()].filter((id) => ts.get(id) !== rust.get(id)).map((id) => `${id}: rust=${rust.get(id)} ts=${ts.get(id)}`);
    expect(drift).toEqual([]);
  });

  it("parsed both tables (guard against regex rot)", () => {
    expect(rust.size).toBeGreaterThanOrEqual(16);
    expect(ts.size).toBe(rust.size);
  });
});
