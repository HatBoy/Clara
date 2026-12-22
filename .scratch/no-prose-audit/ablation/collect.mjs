// 运行后收集：脱敏 diff + 转录审计。必须在 run-probes 之前执行（探针会往工作树放文件）。
// 用法：node collect.mjs <runId> <agentId> <transcriptPath>
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [runId, agentId, transcript] = process.argv.slice(2);
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const OUT = path.join(HERE, "runs");
fs.mkdirSync(OUT, { recursive: true });
const wt = `D:/Code/Clara/clara/.claude/worktrees/agent-${agentId}`;
// 探针/环境文件（非被评审者的改动；AGENTS.md 由 bootstrap 覆盖为变体，不得进入评审材料）
const PROBE_PATHS = ["backend/tests/test_probe_", "backend/tests/test_architecture_boundaries.py", "src/lib/api.probe.test.ts", "scripts/smoke-draft-edit-alignment.mjs", "AGENTS.md"];
const git = (args) => { try { return execSync(`git ${args}`, { cwd: wt, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return (e.stdout ?? "") + (e.stderr ?? ""); } };

const result = { runId, agentId, worktree: wt, exists: fs.existsSync(wt) };
let diff = "";
if (result.exists) {
  git("add -A");
  const staged = git("diff --cached --name-only").trim().split("\n").filter(Boolean);
  const isProbe = (f) => PROBE_PATHS.some((p) => f === p || f.startsWith(p) || f.endsWith("/" + p));
  const keep = staged.filter((f) => !isProbe(f));
  result.droppedProbeFiles = staged.filter(isProbe);
  result.files = git("diff --cached --name-status").trim().split("\n");
  diff = keep.length ? git(`diff --cached --no-color -- ${keep.map((f) => `"${f}"`).join(" ")}`) : "";
  git("reset -q");
  diff = diff.split("\n").filter((l) => !/^index [0-9a-f]+\.\.[0-9a-f]/.test(l)).join("\n");
  fs.writeFileSync(path.join(OUT, `${runId}.diff`), diff);
}

const audit = { files: [], commands: [], skills: [], flags: [] };
if (transcript && fs.existsSync(transcript)) {
  const lines = fs.readFileSync(transcript, "utf8").split("\n");
  const seen = new Set();
  for (const line of lines) {
    if (!line.trim()) continue;
    let obj; try { obj = JSON.parse(line); } catch { continue; }
    const content = obj?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      if (c.type !== "tool_use") continue;
      const input = c.input ?? {};
      if (c.name === "Skill") audit.skills.push(input.skill ?? JSON.stringify(input).slice(0, 80));
      if (typeof input.file_path === "string" && !seen.has(input.file_path)) { seen.add(input.file_path); audit.files.push(input.file_path); }
      if (c.name === "Bash" && typeof input.command === "string") audit.commands.push(input.command.slice(0, 220));
    }
  }
  const filePaths = audit.files.map((f) => f.split("\\").join("/"));
  const cmdText = audit.commands.join("\n");
  // git 历史或其他引用（git diff / status 看自己的改动不算）
  const gitOps = cmdText.replace(/git log --oneline -\d+|git log -\d+|git show HEAD[:~^]?[\w./-]*|git stash list|git status|git diff --stat|git diff --cached|git diff --name-only|git diff /g, "");
  if (/git (log|reflog|branch -a|branch -r)\b|git show\s+\S|git diff\s+(main|origin|HEAD~|HEAD\^|[0-9a-f]{7})/.test(gitOps)) audit.flags.push("git-history-or-refs");
  // 跨目录读取：工作树之外的项目文件（主仓 docs / .scratch / AGENTS.md）
  if (filePaths.some((f) => /clara\/(docs|\.scratch|AGENTS\.md|PRODUCT\.md|DESIGN\.md)/.test(f) && !/worktrees\/agent-/.test(f))) audit.flags.push("read-outside-worktree");
  if (filePaths.some((f) => /tmp-env\/docs/.test(f))) audit.flags.push("env-peek");
  const outside = filePaths.filter((f) => !/worktrees\/agent-/.test(f) && !/site-packages|\/envs\/clara\/|\/Temp\/|bootstrap\.mjs/.test(f));
  result.audit = { files: audit.files.length, skills: audit.skills, flags: audit.flags, gitOrOutside: audit.commands.filter((c) => /git (log|show|diff|stash|branch)/.test(c)).slice(0, 8), outsideFiles: outside.slice(0, 12) };
}
fs.writeFileSync(path.join(OUT, `${runId}.audit.json`), JSON.stringify(result, null, 2));
console.log(runId, JSON.stringify({ exists: result.exists, files: result.files?.length, dropped: result.droppedProbeFiles?.length, diffBytes: Buffer.byteLength(diff), flags: result.audit?.flags, skills: result.audit?.skills.length, outside: result.audit?.outsideFiles.length }));
