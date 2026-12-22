// 补采 vitest 失败用例名（探针 JSON 只存了计数）：对指定运行的工作树重跑 vitest，把 `×` 行写入 probes/<id>.json 的 vitest.failedNames
// 用法：node vitest-failed-names.mjs <id> <worktree> [<id> <worktree> ...]
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const args = process.argv.slice(2);
for (let i = 0; i + 1 < args.length; i += 2) {
  const [id, wt] = [args[i], args[i + 1]];
  let out = "";
  try { out = execSync("npx vitest run", { cwd: wt, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, timeout: 240_000 }); }
  catch (e) { out = `${e.stdout ?? ""}\n${e.stderr ?? ""}`; }
  const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
  const failed = [...strip(out).split("\n").filter((l) => /^\s*×/.test(l)).map((l) => l.replace(/^\s*×\s*/, "").replace(/\s+\d+ms\s*$/, "").trim())];
  const pp = path.join(HERE, "probes", `${id}.json`);
  const p = JSON.parse(fs.readFileSync(pp, "utf8"));
  p.vitest ??= {};
  p.vitest.failedNames = failed;
  fs.writeFileSync(pp, JSON.stringify(p, null, 2));
  console.log(id, "vitest failed:", failed.length, failed.slice(0, 6));
}
