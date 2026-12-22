// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import claraRules from "./eslint-rules/index.js";

export default tseslint.config(
  // 不参与 lint 的区域：构建产物、Rust 宿主工程、Python 边车、工具与资料目录
  {
    ignores: [
      "dist/**",
      "release/**",
      "src-tauri/**",
      "backend/**",
      ".pybuild/**",
      ".pytest_cache/**",
      ".playwright-cli/**",
      ".scratch/**",
      ".vscode/**",
      ".claude/**",
      "docs/**",
      "public/**",
      "images/**",
      "brand/**",
    ],
  },
  // JS 基线（作用于全部被 lint 的 JS，含本配置文件）
  js.configs.recommended,
  // TypeScript 规则基线（recommended 为非类型感知档；类型检查由 tsc noEmit 承担）
  ...tseslint.configs.recommended,
  // React hooks 纪律
  reactHooks.configs.flat.recommended,
  {
    rules: {
      // 批 0 存量豁免（2026-12-07 逐条处置裁决，全文见 ui-convergence 批报告）：
      // set-state-in-effect 与全应用两大惯用法系统性相抵——异步数据加载的
      // reset-then-fetch（effect 内 setError(null) 后 fetch）与外部值→本地草稿
      // 同步（受控输入回填/视图对齐/序号复位），23 处命中全为此二式。修复须重排
      // state 流，属展示层冻结线外的行为改动；引入 React Compiler 时再评估启用。
      'react-hooks/set-state-in-effect': 'off',
      // 解构剔除字段惯用法（const { name: _n, ...rest } = body）：rest 之外的
      // 剔除位刻意未用，非死代码
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  // 仓库自有规则（eslint-rules/）：替代原 AGENTS.md / main-layout.md 里的文字惯例
  {
    plugins: { clara: claraRules },
    rules: {
      // Enter/Escape 处理器的 IME 组合态守卫（合成事件须经 nativeEvent.isComposing）
      'clara/ime-composing-guard': 'error',
    },
  },
);
