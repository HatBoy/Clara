"""只读导出日常数据目录里当前激活的模型配置（verify-clara.mjs up --with-model 用）。

只读保证：先把 clara.db（含 -wal）复制到临时目录再打开——日常库文件零接触、mtime
不变，也不依赖 WAL 的 -shm 是否存在；密钥经后端自身 services.device_secrets 按本机
DPAPI 解出（同一 Windows 用户），只读取 credentials/<token> 文件。

stdout 只打印一行 JSON（含明文 api_key——调用方只能用于注入隔离实例，不得落日志或
证据文件）。退出码：0 成功 / 3 无激活模型或数据目录缺库。

用法（仓库根目录）：python scripts/verify/export_active_model.py [data_dir]
  data_dir 缺省 = backend/data（dev 形态默认库）；打包形态传 %APPDATA%\\clara
"""

import json
import os
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND))

if len(sys.argv) > 1:
    os.environ["CLARA_DATA_DIR"] = str(Path(sys.argv[1]).resolve())

from config import get_data_dir  # noqa: E402
from services.device_secrets import _load  # noqa: E402


def main() -> int:
    data_dir = get_data_dir()
    db_path = data_dir / "clara.db"
    if not db_path.exists():
        return 3
    tmp = Path(tempfile.mkdtemp(prefix="clara-verify-export-"))
    try:
        shutil.copy2(db_path, tmp / "clara.db")
        wal = data_dir / "clara.db-wal"
        if wal.exists():
            shutil.copy2(wal, tmp / "clara.db-wal")
        con = sqlite3.connect(str(tmp / "clara.db"))
        try:
            row = con.execute(
                "select name, base_url, model_name, api_key, thinking_mode, context_length "
                "from model_providers where is_active = 1"
            ).fetchone()
        finally:
            con.close()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if not row:
        return 3
    name, base_url, model_name, ref, thinking, context_length = row
    payload = {
        "name": name,
        "base_url": base_url,
        "model_name": model_name,
        "api_key": _load(ref, None),
        "thinking_mode": bool(thinking),
        "context_length": int(context_length),
    }
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    # 关闭 pk 自动的 stdout 缓冲：Windows 下 ensure_ascii=False 的中文须按 UTF-8 落管道
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
