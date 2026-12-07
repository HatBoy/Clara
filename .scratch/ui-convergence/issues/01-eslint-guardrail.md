# 01: ESLint 护栏落地

规格与最高约束：见 ../spec.md（展示层冻结线，GLOSSARY.md）。

**What to build:** 为整个工程建立机器护栏。项目此前零 ESLint：落地 flat config（typescript-eslint + react-hooks 插件）与 lint 脚本；存量告警逐条处置——修复或登记豁免理由；29 处现存 disable 孤儿注释转为真实抑制。lint 从第一天起就是可全绿运行的门。本票零运行行为变化。

**Blocked by:** None（可立即开工）

**Status:** ready-for-agent

- [ ] `npm run lint` 一条命令可重复运行且全绿
- [ ] 存量告警处置完毕：修复项列出、豁免项逐条附理由（进批报告）
- [ ] `tsc` 纯类型检查（noEmit）保持绿
- [ ] 真机冒烟：应用启动与主流程无异常（零行为变化的旁证）
- [ ] 独立 commit（chore）
