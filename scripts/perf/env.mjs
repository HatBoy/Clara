/**
 * 测量环境常量单源（perf-baseline.mjs 与 scenarios.mjs 共用；verify-clara 也经 lib.mjs 取用）。
 * 端口不可挪：前端 dev 硬编码指向 15678（API_BASE，2026-12-29 自 8000 改——与后端 config.DEFAULT_PORT /
 * Rust dev 复用探测同值），后端 CORS 放行清单锁定 1420——改动任一端都会被 CORS/连接拒绝当场拦下，
 * 属刻意约束而非配置。
 */
export const BACKEND_PORT = 15678;
export const VITE_PORT = 1420;
export const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
export const APP_URL = `http://localhost:${VITE_PORT}`;
