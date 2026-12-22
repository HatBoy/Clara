/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
  // 4. 多页面入口：主窗口 index.html + 提醒独立窗口 reminder.html + 桌面小部件
  //    widget.html（dev 下 Vite 天然服务根目录所有 html，此配置作用于 build 产物）
  build: {
    // 主窗口启动静态加载 main + 多入口共享 chunk（React 运行时、lunar 库）合计约 1.2 MB；Tauri 本地读资源
    // 无网络传输，默认 500 只是 Web 交付的启发式阈值，按桌面端放宽。非首屏模块应走动态 import 而非调这里。
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: "index.html",
        reminder: "reminder.html",
        widget: "widget.html",
      },
    },
  },
  // vitest：默认排除项之外再排除本地工作树（.claude/worktrees 是整仓副本，会重复收集测试）
  test: {
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/cypress/**",
      "**/.{idea,git,cache,output,temp}/**",
      "**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build,eslint,prettier}.config.*",
      ".claude/**",
    ],
  },
}));
