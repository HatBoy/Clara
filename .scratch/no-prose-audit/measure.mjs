import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process";
const before = JSON.parse(fs.readFileSync(".scratch/no-prose-audit/before.json","utf8"));
const files = Object.keys(before).filter(f => fs.existsSync(f));
const rows = files.map(f => { const buf = fs.readFileSync(f); const txt = buf.toString("utf8"); return { f, b0: before[f], b1: buf.length, l0: null, l1: txt.split("\n").length }; });
rows.sort((a,b)=>b.b0-a.b0);
let tb0=0,tb1=0,tl1=0; for (const r of rows){tb0+=r.b0;tb1+=r.b1;tl1+=r.l1;}
console.log("| 文件 | 前(字节) | 后(字节) | Δ | 后(行) |"); console.log("|---|---:|---:|---:|---:|");
for (const r of rows) console.log(`| ${r.f} | ${r.b0.toLocaleString()} | ${r.b1.toLocaleString()} | ${((r.b1-r.b0)/r.b0*100).toFixed(0)}% | ${r.l1} |`);
console.log(`| **合计** | **${tb0.toLocaleString()}** | **${tb1.toLocaleString()}** | **${((tb1-tb0)/tb0*100).toFixed(0)}%** | ${tl1} |`);
