// 工作树初始化：切到指定提交、挂 node_modules 联接、按需恢复未入库的 docs/ 与 AGENTS.md。
// 用法：node bootstrap.mjs <commit> <docsSourceDir|-> <agentsFile|->
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [commit, docsSource, agentsFile] = process.argv.slice(2);
const mainRepo = "D:/Code/Clara/clara";
const cwd = process.cwd();

execSync(`git checkout --detach ${commit}`, { stdio: "inherit" });

if (!fs.existsSync("node_modules")) {
  fs.symlinkSync(path.join(mainRepo, "node_modules"), path.join(cwd, "node_modules"), "junction");
}
if (docsSource && docsSource !== "-") {
  fs.cpSync(docsSource, path.join(cwd, "docs"), { recursive: true });
}
if (agentsFile && agentsFile !== "-") {
  fs.copyFileSync(agentsFile, path.join(cwd, "AGENTS.md"));
}
console.log(`ready @ ${execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim()}`);
