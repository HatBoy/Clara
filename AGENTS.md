# AGENTS.md

Tauri 2 桌面应用：`src/`（React + TypeScript）+ `src-tauri/`（Rust 宿主）+ `backend/`（Python FastAPI 边车，conda `clara` 环境）。模块文档在 `docs/`（索引 `docs/README.md`）。

## 开发

两个终端：`cd backend && uvicorn main:app --host 127.0.0.1 --port 15678 --reload`，再 `npm run tauri dev`。dev 库在 `backend/data/clara.db`。

## 验证

- 前端：`npm run lint`、`npx tsc --noEmit`、`npm run test`
- Rust：`cd src-tauri && cargo check`
- 后端：`cd backend && python -m pytest`

- 任何脚本自起后端必传 `CLARA_DATA_DIR=<临时目录>`（否则会连 dev 库做真实 WebDAV 同步）。
- 不要运行 `npm run build:all`。

## Git 与文档

- 完成改动并通过对应验证后按 Conventional Commits 提交；严禁擅自 `git push`。
- 功能变更后更新 `docs/` 对应模块文档（覆盖式更新现状，不记流水账；历史流水只进 `docs/archive/`）。
