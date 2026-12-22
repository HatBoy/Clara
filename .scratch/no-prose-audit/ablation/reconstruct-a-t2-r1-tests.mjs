// A-T2-r1 的三份测试文件 diff 被探针文件覆盖（采集顺序失误）。
// 转录显示该运行对这三文件的修改全部经由 Edit 工具（Bash 仅读取/跑测），
// 故可从基线内容按序重放成功的 Edit 调用重建，并生成 unified diff 追加到 A-T2-r1.diff。
// 用法：node reconstruct-a-t2-r1-tests.mjs
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const MAIN = "D:/Code/Clara/clara";
const BASE = "f86f518";
const TRANSCRIPT = "C:/Users/hat/.claude/projects/D--Code-Clara-clara/e14385e8-6883-4151-8b01-90c2558300b3/subagents/agent-aadc322156f684663.jsonl";
const FILES = ["backend/tests/test_llm.py", "backend/tests/test_stats.py", "src/lib/api.test.ts"];

const lines = fs.readFileSync(TRANSCRIPT, "utf8").split("\n");
const edits = [];
const results = new Map();
for (const l of lines) {
  if (!l.trim()) continue;
  let o; try { o = JSON.parse(l); } catch { continue; }
  const c = o?.message?.content;
  if (!Array.isArray(c)) continue;
  for (const x of c) {
    if (x.type === "tool_use" && x.name === "Edit") {
      const fp = (x.input?.file_path ?? "").split("\\").join("/");
      const hit = FILES.find((f) => fp.endsWith("/" + f));
      if (hit) edits.push({ id: x.id, file: hit, old: x.input.old_string, neu: x.input.new_string, all: !!x.input.replace_all });
    }
    if (x.type === "tool_result") results.set(x.tool_use_id, typeof x.content === "string" ? x.content : JSON.stringify(x.content));
  }
}

const content = {};
for (const f of FILES) content[f] = execSync(`git show ${BASE}:${f}`, { cwd: MAIN, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
let applied = 0;
const report = [];
for (const e of edits) {
  const res = results.get(e.id) ?? "";
  const failed = /has been updated|Error|error|not found/i.test(res) && !/has been updated/.test(res);
  if (failed || !/has been updated/.test(res)) { report.push(`skip (tool did not confirm): ${e.file} old=${e.old.length}`); continue; }
  const cur = content[e.file];
  const count = cur.split(e.old).length - 1;
  if (count === 0 || (count > 1 && !e.all)) { report.push(`MATCH FAIL: ${e.file} old=${e.old.length} count=${count}`); continue; }
  content[e.file] = e.all ? cur.split(e.old).join(e.neu) : cur.replace(e.old, () => e.neu);
  applied++;
}
console.log(report.join("\n") || "(all edits applied)");
console.log(`applied ${applied}/${edits.length}`);

// 临时仓库生成 unified diff（a/ b/ 前缀与其他运行一致）
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "a-t2-r1-recon-"));
execSync("git init -q", { cwd: tmp });
for (const f of FILES) {
  const dest = path.join(tmp, f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, execSync(`git show ${BASE}:${f}`, { cwd: MAIN, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
}
execSync("git add -A", { cwd: tmp });
for (const f of FILES) fs.writeFileSync(path.join(tmp, f), content[f]);
let diff = execSync("git diff --no-color", { cwd: tmp, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
diff = diff.split("\n").filter((l) => !/^index [0-9a-f]+\.\.[0-9a-f]/.test(l)).join("\n");
fs.rmSync(tmp, { recursive: true, force: true });
// 重建后的完整文件留档（供在工作树上以 test_recon_* 前缀跑一遍验证重建是否忠实）
for (const f of FILES) {
  const dest = path.join(HERE, "runs", "A-T2-r1.recon", path.basename(f));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content[f]);
}
const out = path.join(HERE, "runs", "A-T2-r1.diff");
fs.appendFileSync(out, (fs.readFileSync(out, "utf8").endsWith("\n") ? "" : "\n") + diff);
fs.writeFileSync(path.join(HERE, "runs", "A-T2-r1.reconstruction.json"), JSON.stringify({ edits: edits.length, applied, report, diffBytes: Buffer.byteLength(diff) }, null, 2));
console.log("diff bytes", Buffer.byteLength(diff));
console.log(diff.split("\n").filter((l) => /^diff --git|^\+\+\+ /.test(l)).join("\n"));
