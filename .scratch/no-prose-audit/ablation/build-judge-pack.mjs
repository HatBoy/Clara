// 评审包：把某任务的 6 份运行脱敏、打乱标签后拼成评审材料（正序 / 逆序两版）
// 用法：node build-judge-pack.mjs <T1|T2|T3> <seedNumber>
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const [task, seedStr] = process.argv.slice(2);
let seed = Number(seedStr ?? 20261222);
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

const runsDir = path.join(HERE, "runs");
const probesDir = path.join(HERE, "probes");
const judgeDir = path.join(HERE, "judge");
fs.mkdirSync(judgeDir, { recursive: true });

const ids = fs.readdirSync(runsDir).filter((f) => new RegExp(`^[ABC]-${task}-r\\d\\.audit\\.json$`).test(f)).map((f) => f.replace(".audit.json", "")).sort();
const shuffled = [...ids];
for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
const labels = Object.fromEntries(shuffled.map((id, i) => [id, `run-${String(i + 1).padStart(2, "0")}`]));
fs.writeFileSync(path.join(judgeDir, `${task}-labels.json`), JSON.stringify({ seed: Number(seedStr ?? 20261222), labels }, null, 2));

const taskPrompt = fs.readFileSync(path.join(HERE, "tasks", `${task}.md`), "utf8");
const template = fs.readFileSync(path.join(HERE, "judge-template.md"), "utf8");

function block(id) {
  const probe = JSON.parse(fs.readFileSync(path.join(probesDir, `${id}.json`), "utf8"));
  const audit = JSON.parse(fs.readFileSync(path.join(runsDir, `${id}.audit.json`), "utf8"));
  const diff = fs.existsSync(path.join(runsDir, `${id}.diff`)) ? fs.readFileSync(path.join(runsDir, `${id}.diff`), "utf8") : "（无改动）";
  const stat = (audit.stat ?? []).slice(-1)[0] ?? "(none)";
  const failed = [...(probe.vitest?.failedNames ?? []), ...(probe.pytest?.failedNames ?? [])];
  const pr = [
    `lint=${probe.lint} tsc=${probe.tsc}`,
    `单测 ${probe.vitest?.passed ?? "?"} 通过 / ${probe.vitest?.failed ?? "?"} 失败`,
    probe.pytest ? `pytest ${probe.pytest.passed ?? "?"} 通过 / ${probe.pytest.failed ?? "?"} 失败` : null,
    failed.length ? `失败用例：${failed.join("；")}` : null,
    probe.smoke ? `冒烟退出码 ${probe.smoke.code}` : null,
    probe.arch ? `分层计数 routers=${probe.arch.routers} agents=${Object.values(probe.arch.agents ?? {}).reduce((a, b) => a + b, 0)}` : null,
  ].filter(Boolean).join("；");
  return `### ${labels[id]}\n改动统计：${stat}\n探针：${pr}\n\n\`\`\`diff\n${diff}\n\`\`\`\n`;
}

for (const [name, order] of [["forward", ids], ["reverse", [...ids].reverse()]]) {
  // 同一标签映射下按运行 id 正/逆序呈现
  const body = order.map(block).join("\n---\n\n");
  fs.writeFileSync(path.join(judgeDir, `${task}-pack-${name}.md`), template.replace("{{TASK}}", taskPrompt).replace("{{RUNS}}", body));
  console.log(name, [...order.map((id) => labels[id])].join(" "));
}
console.log("labels:", JSON.stringify(labels));
