import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();
const FILE = "src/components/__ime_guard_probe__.tsx";

async function messages(code: string) {
  const [result] = await eslint.lintText(code, { filePath: FILE });
  return result.messages
    .filter((m) => m.ruleId === "clara/ime-composing-guard")
    .map((m) => m.messageId);
}

describe("clara/ime-composing-guard", () => {
  it("flags an unguarded Enter handler on a React synthetic event", async () => {
    const ids = await messages(
      `const X = () => <input onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />;`,
    );
    expect(ids).toContain("needsNativeGuard");
  });

  it("accepts the nativeEvent guard on the first line", async () => {
    const ids = await messages(
      `const X = () => <input onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "Enter") submit(); }} />;`,
    );
    expect(ids).toEqual([]);
  });

  it("rejects e.isComposing on a synthetic event (silently undefined at runtime)", async () => {
    const ids = await messages(
      `const X = () => <input onKeyDown={(e) => { if (e.key === "Enter" && !e.isComposing) submit(); }} />;`,
    );
    expect(ids).toContain("syntheticHasNoIsComposing");
  });

  it("requires isComposing on a document-level Escape listener", async () => {
    const bad = await messages(
      `const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };\n` +
        `document.addEventListener("keydown", onKey, true);`,
    );
    expect(bad).toContain("needsNativeListenerGuard");
    const good = await messages(
      `const onKey = (e: KeyboardEvent) => { if (e.key !== "Escape" || e.isComposing) return; close(); };\n` +
        `document.addEventListener("keydown", onKey, true);`,
    );
    expect(good).toEqual([]);
  });

  it("exempts the role=button activation pattern (Enter alongside Space)", async () => {
    const ids = await messages(
      `const X = () => <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") open(); }} />;`,
    );
    expect(ids).toEqual([]);
  });

  it("ignores handlers of other keys", async () => {
    const ids = await messages(
      `const X = () => <input onKeyDown={(e) => { if (e.key === "Tab") next(); }} />;`,
    );
    expect(ids).toEqual([]);
  });
});
