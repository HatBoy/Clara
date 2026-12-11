"""数据备份与恢复服务（关于页两件套之二，2026-11-06 批 A；2026-11-14 同步备份
扩自动备份/双格式恢复/恢复后清同步快照，同日真机批移除 Tauri 偏好）。

导出 = SQLite backup API 一致性快照（WAL 常开，运行中直接拷 .db 不安全）
+ 配置文件 zip 成单文件。恢复 = 两段式——本进程无法安全替换自己正打开的
库，故先解包校验到 restore_staging/ 落 PENDING 标记（prepare_restore），
由宿主重启后端进程后，新进程 lifespan 最前 apply_pending_restore() 原子
替换（打包版走 Rust restart_backend 命令；dev 形态提示手动重启 uvicorn）。

备份范围：clara.db（业务+配置同库主体）+ config_snapshot.json（配置冗余
快照，同 data 目录）。**不含 Tauri 侧任何文件（2026-11-14 真机批移除：
快捷键/栏宽布局/小部件与窗口几何同属设备本地属性——不同设备分辨率不同，
跨设备恢复无意义）与 server_port.json（端口是本机环境配置）**。

双格式恢复（2026-11-14）：除备份格式外兼容「同步格式」zip——用户手动把
WebDAV 同步目录（manifest.json + tables/*.json）压成 zip 也能直接恢复：
_materialize_sync_zip 把散表 JSON 物化为临时 SQLite 后走同一条两段式链；
不动本机 config_snapshot（同步范围本就不含它）。**手压 zip 通常多包一层
目录（右键压缩 clara-sync/ 文件夹）**：_normalize_members 按 manifest.json
所在深度 strip 公共前缀，两种压法（根布局 / 多一层目录）均识别。

自动备份（2026-11-14）：auto_backup 按时间戳落 zip（复用 create_backup），
prune_auto_backups 只保留最近 7 天——**红线：文件名 pattern 严格匹配
clara-autobackup-*.zip，同目录 pre-restore-*.db 安全副本绝不能被波及**。

安全：恢复 zip 成员走白名单（防 zip 路径穿越），恢复前自动把当前库快照
一份到 backups/pre-restore-*.db（恢复失败可手动找回）。
"""

import json
import logging
import os
import re
import shutil
import sqlite3
import tempfile
import threading
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

from services.device_secrets import (
    capture_local_secret_refs,
    portable,
    reconcile_local_secret_refs,
    strip_database,
)
from config import DATABASE_PATH, IS_PACKAGED, get_data_dir

logger = logging.getLogger(__name__)

# 备份互斥（2026-11-16 优化批 3）：手动导出与自动备份并发会互相踩踏临时文件/
# 目标 zip，这里串行化（桌面单用户，阻塞几秒可接受）
_backup_lock = threading.Lock()

# zip 成员白名单（manifest + 库 + 快照）——prepare_restore 校验全部成员都在
# 此列，防 "../" 路径穿越与夹带任意文件
_ZIP_MEMBERS = {"manifest.json", "clara.db", "config_snapshot.json"}
_STAGING_DIR = "restore_staging"
_PENDING_FLAG = "PENDING.restore"
# 自动备份文件名（时间戳命名；prune 的严格匹配 pattern——红线见模块头）
AUTO_BACKUP_PREFIX = "clara-autobackup-"
_AUTO_BACKUP_TS = re.compile(r"^clara-autobackup-(\d{8})-(\d{6})\.zip$")


def _normalize_members(names) -> dict[str, str]:
    """zip 成员名归一化：手压 zip 常多包一层目录（右键压缩 clara-sync/ 文件夹
    → 成员是 "clara-sync/manifest.json"）。按 manifest.json 所在深度 strip 公共
    前缀，返回 {归一名: zip 内原名}；无 manifest.json 返回 {}。目录条目
    （尾 / 的占位）被剔除。自产备份 zip（根布局）前缀为空串零影响。"""
    cleaned = {n for n in names if not n.endswith("/")}
    manifests = sorted(
        n for n in cleaned if n == "manifest.json" or n.endswith("/manifest.json"))
    if not manifests:
        return {}
    prefix = manifests[0][: -len("manifest.json")]
    return {n[len(prefix):]: n for n in cleaned if n.startswith(prefix)}


def _snapshot_db_to(tmp_db: Path) -> None:
    """sqlite3 backup API 出一致性快照（WAL 安全；直接拷 .db 会丢 wal 内页）。"""
    src = sqlite3.connect(DATABASE_PATH)
    try:
        dst = sqlite3.connect(tmp_db)
        try:
            src.backup(dst)
        finally:
            dst.close()
    finally:
        src.close()


def create_backup(dest: str, version: str | None = None) -> dict:
    """导出备份 zip 到用户指定路径（路径来自前端原生保存对话框）。
    返回 {ok, size_bytes, files}；路径不合法抛 ValueError（router 翻 422）。"""
    out = Path(dest)
    if not out.is_absolute():
        raise ValueError("备份路径须为绝对路径")
    if out.suffix.lower() != ".zip":
        raise ValueError("备份文件须以 .zip 结尾")
    if not out.parent.is_dir():
        raise ValueError(f"目标目录不存在：{out.parent}")

    data_dir = get_data_dir()
    # 每次备份独立临时库 + 先写 .tmp 再原子替换（2026-11-16 优化批 3）：
    # 固定 backup_tmp.db 会让手动导出与自动备份互相踩踏（Windows unlink
    # PermissionError / 半截库被压进 zip）；非原子落 zip 失败会留下名字合法
    # 的半截文件被 last_auto_backup_at 当成功。
    with _backup_lock:
        fd, tmp_name = tempfile.mkstemp(prefix="backup-tmp-", suffix=".db", dir=data_dir)
        os.close(fd)
        tmp_db = Path(tmp_name)
        tmp_zip = out.with_name(out.name + ".tmp")
        try:
            _snapshot_db_to(tmp_db)
            strip_database(tmp_db)
            files: list[str] = ["manifest.json", "clara.db"]
            with zipfile.ZipFile(tmp_zip, "w", zipfile.ZIP_DEFLATED) as zf:
                manifest = {
                    "app": "clara",
                    "created_at": datetime.now().isoformat(timespec="seconds"),
                    "packaged": IS_PACKAGED,
                    "version": version,
                }
                zf.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
                zf.write(tmp_db, "clara.db")
                snapshot = data_dir / "config_snapshot.json"
                if snapshot.is_file():
                    from services.config_backup import _CONFIG_TABLES
                    snap = json.loads(snapshot.read_text(encoding="utf-8"))
                    clean = {t: [portable(t, row) for row in snap[t]] for t in _CONFIG_TABLES if t in snap}
                    zf.writestr("config_snapshot.json", json.dumps(clean, ensure_ascii=False))
                    files.append("config_snapshot.json")
                _check_member_sizes(zf, _normalize_members(zf.namelist()))
            os.replace(tmp_zip, out)
        finally:
            tmp_db.unlink(missing_ok=True)
            tmp_zip.unlink(missing_ok=True)
    size = out.stat().st_size
    logger.info("备份已导出：%s（%.1f MB，%d 个成员）", out, size / 1048576, len(files))
    return {"ok": True, "size_bytes": size, "files": files}


_MAX_MEMBER_BYTES = 256 * 1024 * 1024  # 单成员解压上限（二轮批 1，同 fetch_table 200MB 量级口径）


def _check_member_sizes(zf: zipfile.ZipFile, norm: dict[str, str]) -> None:
    """zip 成员解压尺寸预查（2026-11-17 二轮批 1）：高压缩比炸弹/伪造超长成员
    一次性读入内存会 OOM 后端；读前按 file_size 拒绝。恢复与合并导入两路共用。"""
    for orig in norm.values():
        size = zf.getinfo(orig).file_size
        if size > _MAX_MEMBER_BYTES:
            raise ValueError(
                f"备份包成员过大（{orig}，{size // 1048576} MB），拒绝处理")


def prepare_restore(src: str) -> dict:
    """恢复第一阶段（后端存活时调用）：校验 zip → 解包 staging → 落 PENDING
    标记 → 预写安全副本。返回 {ok, requires_restart: True, message}。
    双格式分流（2026-11-14）：备份格式（manifest.app=="clara"，白名单校验）与
    同步格式（app=="clara-sync"，tables/*.json 物化为 clara.db——不动本机
    config_snapshot）。成员名经 _normalize_members 归一（手压 zip 多包一层
    目录也识别）。zip 不合法 / 缺关键成员 / 库损坏抛 ValueError（router 翻 422）。"""
    archive = Path(src)
    if not archive.is_file() or not zipfile.is_zipfile(archive):
        raise ValueError("所选文件不是有效的备份包")
    data_dir = get_data_dir()
    staging = data_dir / _STAGING_DIR
    with _backup_lock, tempfile.TemporaryDirectory(dir=data_dir) as work:
        if (staging / _PENDING_FLAG).exists():
            raise ValueError("已有待应用的恢复，请先重启后端")
        candidate = Path(work) / "staging"
        candidate.mkdir()
        _prepare_archive(archive, candidate)
        backups_dir = data_dir / "backups"
        backups_dir.mkdir(exist_ok=True)
        safe_copy = backups_dir / f"pre-restore-{datetime.now():%Y%m%d-%H%M%S-%f}.db"
        _snapshot_db_to(safe_copy)
        (candidate / _PENDING_FLAG).write_text(
            json.dumps({"safe_copy": str(safe_copy)}, ensure_ascii=False), encoding="utf-8")
        if staging.exists():  # 无标记的旧版残留
            shutil.rmtree(staging)
        os.replace(candidate, staging)
    return {"ok": True, "requires_restart": True,
            "message": "备份校验通过，已预写安全副本，等待重启后端应用恢复"}


def _prepare_archive(archive: Path, staging: Path) -> None:
    with zipfile.ZipFile(archive) as zf:
        norm = _normalize_members(zf.namelist())
        if not norm:
            raise ValueError("备份包缺少 manifest.json，无法识别格式")
        _check_member_sizes(zf, norm)
        try:
            manifest: dict = json.loads(zf.read(norm["manifest.json"]))
        except (KeyError, ValueError, OSError):
            raise ValueError("备份包 manifest 损坏，无法恢复")

        if not isinstance(manifest, dict):
            raise ValueError("备份包 manifest 格式异常")
        if manifest.get("app") == "clara-sync":
            declared = manifest.get("tables", {})
            if not isinstance(declared, dict):
                raise ValueError("同步清单的表目录格式异常")
            missing = [t for t in declared if f"tables/{t}.json" not in norm]
            if missing:
                raise ValueError(f"同步备份缺少清单声明的表：{missing[:3]}")
            _materialize_sync_zip(zf, staging, norm)
        elif manifest.get("app") == "clara":
            illegal = set(norm) - _ZIP_MEMBERS
            if illegal:
                raise ValueError(f"备份包含未知成员，拒绝恢复：{sorted(illegal)[:3]}")
            if "clara.db" not in norm:
                raise ValueError("备份包缺少数据库文件，无法恢复")
            # 按归一名落盘（成员已全量白名单校验，无穿越风险）
            for norm_name, orig in norm.items():
                with zf.open(orig) as source, (staging / norm_name).open("wb") as target:
                    shutil.copyfileobj(source, target)
        else:
            raise ValueError("这不是 Clara 的备份包")

    # 快照完整性探测：能开且 sqlite_master 可查即认（旧版本备份表少些无妨，
    # 后续 create_all 会补齐缺表）
    try:
        probe = sqlite3.connect(staging / "clara.db")
        try:
            if (probe.execute("PRAGMA integrity_check").fetchall() != [("ok",)]
                    or not probe.execute("SELECT 1 FROM sqlite_master WHERE type='table'").fetchone()
                    or probe.execute("PRAGMA foreign_key_check").fetchone()):
                raise ValueError("备份数据库未通过完整性校验")
        finally:
            probe.close()
    except sqlite3.DatabaseError as e:
        raise ValueError(f"备份数据库无法读取：{e}")


def _materialize_sync_zip(zf: zipfile.ZipFile, staging: Path,
                          norm: dict[str, str]) -> None:
    """同步格式 zip → staging/clara.db：校验成员白名单（manifest + tables/
    <SYNC_TABLES>.json，防穿越与未知表；norm 为归一化后的成员名映射）→
    建临时 SQLite（create_all 全新 schema + sorted_tables 序插入 + defer FK
    解 tasks.parent_id 自引用）→ 行内键按目标表列集过滤（旧版数据列少不炸
    NOT NULL）。"""
    from database import Base
    from services import row_codec
    from services.sync_engine import SYNC_EXCLUDED_TABLES, SYNC_TABLES

    # 白名单放行云端自带的「使用说明.txt」（2026-11-16 优化批 3）：云端 README
    # 指导用户把整个 clara-sync 目录压缩为 zip——旧白名单会把说明文件当未知成员
    # 拒绝，灾备恢复路径在真机上不可用。排除表（旧目录残留的 workflow_runs 等）
    # 同样放行但物化时跳过。
    allowed = ({"manifest.json", "使用说明.txt"}
               | {f"tables/{t}.json" for t in SYNC_TABLES}
               | {f"tables/{t}.json" for t in SYNC_EXCLUDED_TABLES})
    illegal = set(norm) - allowed
    if illegal:
        raise ValueError(f"同步备份包含未知成员，拒绝恢复：{sorted(illegal)[:3]}")

    new_db = staging / "clara.db"
    tmp = sqlite3.connect(new_db)
    try:
        tmp.execute("PRAGMA defer_foreign_keys=ON")
        Base.metadata.create_all(_sqlite_engine(tmp))
        # 逐表插入（sorted_tables 序：父表在前）
        meta = {t.name: t for t in Base.metadata.sorted_tables}
        for name in SYNC_TABLES:
            member = f"tables/{name}.json"
            if member not in norm:
                continue
            data = json.loads(zf.read(norm[member]))
            rows = data.get("rows") if isinstance(data, dict) else None
            if not isinstance(rows, list):
                raise ValueError(f"同步表文件格式异常（{name}）")
            if not rows:
                continue
            table = meta[name]
            pk = table.primary_key.columns[0].name
            cols = table.columns.keys()
            placeholders = ",".join(f":{c}" for c in cols)
            sql = f"INSERT INTO {name} ({','.join(cols)}) VALUES ({placeholders})"
            for row in rows:
                # 规范行 → 裸 sqlite3 文本（row_codec.flat_row 单源：datetime
                # → iso 文本、JSON → dumps 文本——先 revive 再拍平的必要性
                # 与 ProgrammingError 陷阱收在 codec）
                values = row_codec.flat_row(table, row)
                values.setdefault(pk, row.get(pk))
                tmp.execute(sql, values)
        tmp.commit()
        # 完整性探测
        tmp.execute("SELECT count(*) FROM sqlite_master").fetchone()
    except sqlite3.DatabaseError as e:
        raise ValueError(f"同步数据无法物化为数据库：{e}") from e
    finally:
        tmp.close()
    logger.info("同步格式备份已物化为临时数据库（staging/clara.db）")


def _sqlite_engine(conn: sqlite3.Connection):
    """把已有 sqlite3 连接包成 SQLAlchemy engine（供 create_all 建表）——
    create_all 需要 engine/create 连接对象，这里桥接避免二次建文件。"""
    from sqlalchemy.pool import StaticPool
    from sqlalchemy import create_engine

    return create_engine(
        "sqlite://",
        creator=lambda: conn,
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )


def auto_backup(dest_dir: str | None = None) -> dict:
    """自动备份（workflows._run_autobackup 调用）：落
    {dir}/clara-autobackup-YYYYMMDD-HHMMSS.zip 到配置目录（None = 默认
    data/backups；目录不存在 mkdir 自愈——用户先配目录再建是合法顺序）。
    内容与手动导出完全同构（复用 create_backup），可直接被恢复功能消费。"""
    from services.sync_config import effective_backup_dir

    directory = Path(dest_dir) if dest_dir else effective_backup_dir()
    directory.mkdir(parents=True, exist_ok=True)
    dest = directory / f"{AUTO_BACKUP_PREFIX}{datetime.now():%Y%m%d-%H%M%S}.zip"
    result = create_backup(str(dest))
    logger.info("自动备份完成：%s（%.1f MB）", dest.name, result["size_bytes"] / 1048576)
    return result


def prune_auto_backups(dest_dir: str | None = None, keep_days: int = 7) -> int:
    """清理 7 天前的自动备份（按文件名时间戳优先、解析失败回退 mtime）。
    **红线：只删 _AUTO_BACKUP_TS 严格匹配的文件**——同目录的 pre-restore-*.db
    安全副本与用户自放文件绝不能被波及。返回删除数。"""
    from services.sync_config import effective_backup_dir

    directory = Path(dest_dir) if dest_dir else effective_backup_dir()
    if not directory.is_dir():
        return 0
    cutoff = datetime.now() - timedelta(days=keep_days)
    removed = 0
    for f in directory.iterdir():
        if not f.is_file():
            continue
        # 严格匹配才处理（2026-11-16 优化批 3）：此前不匹配的文件回退 mtime
        # 照样 unlink——pre-restore-*.db 安全副本与用户自放文件超过 7 天会被
        # 真实删除（与上方红线承诺相反）。
        m = _AUTO_BACKUP_TS.match(f.name)
        if not m:
            continue
        try:
            ts = datetime.strptime(f"{m.group(1)}{m.group(2)}", "%Y%m%d%H%M%S")
        except ValueError:
            continue
        if ts < cutoff:
            f.unlink(missing_ok=True)
            removed += 1
    if removed:
        logger.info("已清理 %d 个超过 %d 天的自动备份", removed, keep_days)
    return removed


_RESTORE_SYNC_PENDING_FLAG = "restore_sync_pending.flag"


def restore_sync_pending_path() -> Path:
    """覆盖恢复后暂停自动同步的待决标记文件路径（前端顶部双选条据此展示）。"""
    return get_data_dir() / _RESTORE_SYNC_PENDING_FLAG


def is_restore_sync_pending() -> bool:
    """是否存在待用户二选一确认的恢复同步保护标记。"""
    return restore_sync_pending_path().is_file()


def clear_restore_sync_pending() -> None:
    """清除恢复同步待决标记。"""
    restore_sync_pending_path().unlink(missing_ok=True)


def has_pending_restore() -> bool:
    """是否存在待应用的覆盖恢复标记（用于退出阶段跳过 WebDAV 冲刷）。"""
    return (get_data_dir() / _STAGING_DIR / _PENDING_FLAG).is_file()


def apply_pending_restore() -> bool:
    """恢复第二阶段（新进程 lifespan 最前调用，须先于任何数据库连接）：
    staging 存在 PENDING 标记则原子替换库/配置快照并清理（Tauri 偏好自
    2026-11-14 真机批起不在恢复范围——设备本地属性）。返回是否实际应用。
    此刻旧进程已死、本进程尚未连接数据库，文件无锁可直覆。"""
    staging = get_data_dir() / _STAGING_DIR
    pending = staging / _PENDING_FLAG
    if not pending.is_file():
        return False

    new_db = staging / "clara.db"
    if not new_db.is_file():
        raise ValueError("待恢复数据库缺失，保留标记供排查")

    # 让 SQLite 合并上次启动遗留的 WAL，而不是手删其中尚未回写的提交。
    if DATABASE_PATH.exists():
        _standalone_db(DATABASE_PATH)
    local_sync = _read_sync_settings_row(DATABASE_PATH)
    local_secrets = capture_local_secret_refs(DATABASE_PATH)
    with tempfile.TemporaryDirectory(dir=staging) as work:
        candidate = Path(work) / "clara.db"
        shutil.copy2(new_db, candidate)
        strip_database(candidate)
        _reconcile_sync_settings_after_restore(local_sync, candidate)
        reconcile_local_secret_refs(local_secrets, candidate)
        _standalone_db(candidate)
        os.replace(candidate, DATABASE_PATH)

    # 原始输入和标记一直留到附属状态失效；失败不得进入正常启动。
    (get_data_dir() / "config_snapshot.json").unlink(missing_ok=True)
    from services.sync_engine import clear_snapshot, snapshot_dir

    clear_snapshot()
    if snapshot_dir().exists():
        raise OSError("恢复后未能清理旧同步快照")
    pending.unlink()
    shutil.rmtree(staging, ignore_errors=True)
    logger.info("已从备份恢复数据，同步与配置快照已重置")
    return True


def _standalone_db(path: Path) -> None:
    """转为完整单文件；有其它连接占用 WAL 时失败重试，绝不删除旁路文件。"""
    conn = sqlite3.connect(path)
    try:
        if conn.execute("PRAGMA journal_mode=DELETE").fetchone()[0] != "delete":
            raise sqlite3.OperationalError("无法安全关闭数据库 WAL")
    finally:
        conn.close()


def _read_sync_settings_row(db_path: Path) -> dict | None:
    """只读取库内 sync_settings 首行（列名随库）；表/库缺失（首装或同步格式
    物化库）返回 None。"""
    if not db_path.exists():
        return None
    conn = sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True)
    try:
        if not conn.execute("PRAGMA table_info(sync_settings)").fetchone():
            return None
        cur = conn.execute("SELECT * FROM sync_settings LIMIT 1")
        row = cur.fetchone()
        return dict(zip([d[0] for d in cur.description], row)) if row else None
    finally:
        conn.close()


def _reconcile_sync_settings_after_restore(local_row: dict | None, db_path: Path) -> None:
    """恢复后的 sync_settings 对账（2026-11-17 二轮批 1）：

    - **device_id 恒保本机**（本机无则新生成）：备份格式 zip 原样带回原机的
      device_id——恢复到第二台设备会出现双机同署名（平局决胜退化、B 机以 A
      的身份推 manifest）；同步格式 zip 不含该表，恢复后默认重建会换新 uuid。
    - **凭证跟随备份**：备份格式自带原机 url/账号/密码，灾备到新设备免重配。
    - **同步格式恢复整行回写本机值**：物化库只有 SYNC_TABLES，此前恢复后
      get_or_create 重建默认行——WebDAV 凭证/自动备份目录全丢，须重新配置。
    """
    import uuid as _uuid

    restored = _read_sync_settings_row(db_path)
    conn = sqlite3.connect(db_path)
    try:
        cols = {r[1] for r in conn.execute("PRAGMA table_info(sync_settings)")}
        if not cols:
            # 同步格式物化库无该表：借 SQLAlchemy 轻引擎按模型元数据补建（列集
            # 单源；进程内首个连接即本函数，无锁竞争）
            conn.close()
            from sqlalchemy import create_engine

            from database import Base

            table = Base.metadata.tables["sync_settings"]
            eng = create_engine(f"sqlite:///{db_path}")
            try:
                table.create(eng, checkfirst=True)
            finally:
                eng.dispose()
            conn = sqlite3.connect(db_path)
            cols = {r[1] for r in conn.execute("PRAGMA table_info(sync_settings)")}
        if local_row is None:
            # 本机首装：备份带来的行只换 device_id（防署名复用），凭证照单全收；
            # 若原备份开着同步，暂停自动同步防 2s 后冷启动 LWW 被云端较新数据反冲
            if restored is not None and restored.get("device_id"):
                conn.execute("UPDATE sync_settings SET device_id = ?",
                             (str(_uuid.uuid4()),))
        elif restored is not None and (restored.get("webdav_url") or "").strip():
            # 只沿用同地址且同账号的本机授权，不从灾备包继承秘密。
            same = all(local_row.get(k) == restored.get(k) for k in ("webdav_url", "webdav_username"))
            conn.execute("UPDATE sync_settings SET device_id = ?, webdav_password = ?",
                         (local_row.get("device_id") or str(_uuid.uuid4()),
                          local_row.get("webdav_password") if same else None))
        else:
            # 同步格式 / 备份无凭证：本机行整行回写（INSERT OR REPLACE——表可能
            # 刚补建为空；列交集取键，旧备份列少不炸）
            keys = [c for c in local_row if c in cols]
            if keys:
                conn.execute(
                    "INSERT OR REPLACE INTO sync_settings (" + ", ".join(keys)
                    + ") VALUES (" + ", ".join("?" for _ in keys) + ")",
                    tuple(local_row[k] for k in keys))
        # 安全暂停自动同步（P0-1）：覆盖恢复已清同步基线，若放任 2s 后自动冷启动
        # union+LWW，云端较新记录会立即反冲覆盖刚恢复的旧备份。改为置停并写待决标记，
        # 由前端顶部 .sync-boot-hint 引导用户选择「以本次恢复为准推送云端」或「与云端合并」。
        if "webdav_enabled" in cols:
            enabled_row = conn.execute(
                "SELECT webdav_enabled FROM sync_settings WHERE id = 1").fetchone()
            if enabled_row and enabled_row[0]:
                if "last_sync_error" in cols:
                    conn.execute(
                        "UPDATE sync_settings SET webdav_enabled = 0, last_sync_ok = 0, "
                        "last_sync_error = ? WHERE id = 1",
                        ("已从备份恢复本地数据，为防云端较新记录自动覆盖已暂停同步；"
                         "请在顶部提示条或此处选择「以恢复为准推云端」或「与云端合并」",))
                else:
                    conn.execute("UPDATE sync_settings SET webdav_enabled = 0 WHERE id = 1")
                flag = restore_sync_pending_path()
                flag.parent.mkdir(parents=True, exist_ok=True)
                flag.write_text("pending", encoding="utf-8")
        conn.commit()
    finally:
        conn.close()
