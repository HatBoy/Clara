"""SQLite 引擎与会话管理。

- check_same_thread=False：FastAPI 的同步端点跑在线程池里，连接会跨线程使用
- WAL 模式：读写不互相阻塞，桌面单机场景下最稳的 SQLite 并发配置
- get_db 是 FastAPI 依赖注入函数：每个请求一个 Session，用完即关
"""

import json
from datetime import datetime

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from config import DATABASE_URL

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    """每个新连接上开启 WAL、外键约束与写锁等待（SQLite 的 PRAGMA 是连接级的）。
    busy_timeout：后台工作流/同步与请求线程并发写时最多等 10s 而非立即 500
    （2026-11-16 优化批 1——pysqlite 默认 5s，长事务下偏短）。"""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=10000")
    cursor.close()


# expire_on_commit=False：commit 之后 ORM 对象属性仍可直接读取，
# service 层提交后可以直接把对象交给 router 序列化
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """所有 ORM 模型的声明基类（models.py 中的表都继承它）。"""


def get_or_create_singleton(db, model, *, row_id: int = 1, defaults: dict | None = None):
    """单例表原子幂等读取/初始化（ON CONFLICT DO NOTHING 防并发首访 409）。
    返回 (row, created)。"""
    row = db.get(model, row_id)
    if row is not None:
        return row, False
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert

    values = {"id": row_id, **(defaults or {})}
    res = db.execute(
        sqlite_insert(model).values(**values).on_conflict_do_nothing(index_elements=["id"])
    )
    db.commit()
    return db.get(model, row_id), bool(res.rowcount)


def _migrate_task_columns(eng) -> None:
    """轻量列迁移：create_all 只建新表、不改已有表——模型新增列在此补 ALTER TABLE
    ADD COLUMN（SQLite 加列无锁表开销）。迁移需求再多时引入 Alembic，当前列清单驱动。
    engine 经参数注入而非绑死模块级全局——测试可用独立内存库直测本函数。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "tasks" not in inspector.get_table_names():
        return
    # 注意方法名是 get_columns（Inspector 无 get_table_columns，写错启动即崩）
    cols = {c["name"] for c in inspector.get_columns("tasks")}
    required = {
        "cancelled_dates": "JSON",  # 2026-09：重复系列"仅删除本次"的旧落点（已废弃，见墓碑迁移）
        "ever_scheduled": "BOOLEAN DEFAULT 0",  # 2026-09-14：删除策略"曾经排期过"判定
        "deleted_at": "DATETIME",  # 2026-09-14：软删时刻（TTL 计时锚）
        "done_at": "DATETIME",  # 2026-10-22：完成时刻（与软删正交，空 = 未完成）
        "source_key": "VARCHAR(60)",  # 2026-10-23：采集溯源源键（口径同 ingest_sources）
        "source_fingerprint": "VARCHAR(40)",  # 2026-10-23：来源条目指纹 sha1
        "source_evidence": "VARCHAR(500)",  # 2026-10-23：提炼时引用的素材摘录
        "all_day": "BOOLEAN DEFAULT 0",  # 2026-11-06 批 B：全天/跨天日程（占天不占时段）
        "split_from_id": "VARCHAR(36)",  # 2026-12-12（ADR-0002）：拆解任务块来源原任务 id（无外键）
        "replaced_by_split_at": "DATETIME",  # 2026-12-12（ADR-0002）：被任务拆解替换退场时刻
    }
    missing = {name: ddl for name, ddl in required.items() if name not in cols}
    if not missing:
        return
    with eng.begin() as conn:
        for name, ddl in missing.items():
            conn.execute(text(f"ALTER TABLE tasks ADD COLUMN {name} {ddl}"))
        # 补 ever_scheduled 当次顺带 backfill：已排期（start_time 非空）旧行必然"曾经排期过"
        if "ever_scheduled" in missing:
            conn.execute(text("UPDATE tasks SET ever_scheduled = 1 WHERE start_time IS NOT NULL"))


def _migrate_app_settings_columns(eng) -> None:
    """app_settings 表的轻量列迁移（机制同 tasks 版：create_all 不改已有表，
    新增列在此补 ALTER TABLE ADD COLUMN；列清单驱动，需求再多再泛化）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "app_settings" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("app_settings")}
    required = {
        "default_view": "VARCHAR(10) DEFAULT 'day' NOT NULL",  # 2026-09-15：启动默认视图
        "widget_transparency": "INTEGER DEFAULT 20 NOT NULL",  # 2026-09-17：小部件透明度（同日默认 38 调 20）
        "ai_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-09-20：AI 功能主开关（阶段二）
        "morning_brief_min": "INTEGER DEFAULT 510 NOT NULL",  # 2026-09-20：晨间对齐时刻（分钟）
        "ingest_enabled": "BOOLEAN DEFAULT 0 NOT NULL",  # 2026-10-14：每日数据采集开关（默认关）
        "ingest_brief_min": "INTEGER DEFAULT 540 NOT NULL",  # 2026-10-14：数据采集时刻（分钟）
        "ingest_runs_per_day": "INTEGER DEFAULT 2 NOT NULL",  # 2026-10-23：每日采集轮数（1-4 档）
        "ingest_llm_budget": "INTEGER DEFAULT 30 NOT NULL",  # 2026-10-14：单日采集 LLM 调用上限（0=不限）
        "weather_city": "VARCHAR(50)",  # 2026-10-18：排期天气对照城市（空=停用）
        "ai_style": "VARCHAR(10) DEFAULT 'balanced' NOT NULL",  # 2026-10-20：AI 回复风格
        "ai_philosophy": "VARCHAR(100)",  # 2026-10-20：内置哲学预设 id 逗号串
        "ai_philosophy_custom": "TEXT",  # 2026-10-20：自定义哲学文本
        "nightly_start_min": "INTEGER DEFAULT 1200 NOT NULL",  # 2026-10-20：夜间工作流报点时刻（分钟）
        "morning_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-10-21：晨间对齐开关（复查批 D1）
        "nightly_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-10-21：夜间整理开关
        "prep_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-10-21：会前准备开关
        "hardtask_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-10-21：高难协助开关
        "weekly_report_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-11-07：周报自动生成开关（周日晚随夜间报点）
        "minutes_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-11-10：会后纪要邀请开关（重要会议结束后询问补记）
        "chat_autocompact_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-10-26：对话上下文自动压缩开关
        "coach_probe_deep": "BOOLEAN DEFAULT 0 NOT NULL",  # 2026-11-01：教练溯源深探（有界工具循环，默认关）
        "assistant_chime": "BOOLEAN DEFAULT 0 NOT NULL",  # 2026-11-04：助手消息轻提示音（通知分轨，默认关）
        "onboarded_at": "DATETIME",  # 2026-11-17：首启访谈完成时刻（老库回填）
        "meeting_buffer_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-11-17：会议缓冲块开关
        "long_task_split_prompt": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-12-12：长任务自动拆解轻提醒开关
        "energy_rail_enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-12-19：精力时段显示与 AI 排期参与开关
        "energy_mode": "VARCHAR(16) DEFAULT 'auto' NOT NULL",  # 2026-12-19：精力时段模式 auto/custom
        "energy_peak_start_min": "INTEGER DEFAULT 540 NOT NULL",  # 2026-12-19：自定义黄金段起点（09:00）
        "energy_peak_end_min": "INTEGER DEFAULT 660 NOT NULL",  # 2026-12-19：自定义黄金段终点（11:00）
        "energy_low_start_min": "INTEGER DEFAULT 840 NOT NULL",  # 2026-12-19：自定义低谷段起点（14:00）
        "energy_low_end_min": "INTEGER DEFAULT 960 NOT NULL",  # 2026-12-19：自定义低谷段终点（16:00）
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE app_settings ADD COLUMN {name} {required[name]}"))
    if "onboarded_at" in missing:
        # 老库已有设置行：回填 created_at，老用户不会重新看到首启访谈；
        # 新库此刻还没有设置行（首次 GET 才 get_or_create），保持 NULL → 触发访谈
        with eng.begin() as conn:
            conn.execute(text(
                "UPDATE app_settings SET onboarded_at = COALESCE(created_at, datetime('now','localtime')) "
                "WHERE onboarded_at IS NULL"))


def _clamp_clock_minutes(eng) -> None:
    """报点分钟字段旧值收敛到 0–1439（2026-11-16 优化批 1）：1440 会让
    `time(24, 0)` 抛 ValueError，`agent_loop` 捕获后整 tick 后续 claim 全跳过
    （晨间/夜间/采集全停）。收敛到 1410（23:30）——报点字段恒 30 分钟粒度，
    1440 是非法值；只在老库残留越界值时执行一次 UPDATE，幂等。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    names = set(inspector.get_table_names())
    with eng.begin() as conn:
        if "app_settings" in names:
            for col in ("morning_brief_min", "ingest_brief_min", "nightly_start_min"):
                conn.execute(text(
                    f"UPDATE app_settings SET {col} = 1410 WHERE {col} >= 1440"))
        if "custom_briefs" in names:
            conn.execute(text("UPDATE custom_briefs SET brief_min = 1410 WHERE brief_min >= 1440"))


def _migrate_legacy_notify_style(eng) -> None:
    """历史 notify_style='system' 迁移为 'corner'（右下角悬浮框，ADR-0004），幂等。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "app_settings" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("app_settings")}
    if "notify_style" not in cols:
        return
    with eng.begin() as conn:
        conn.execute(text(
            "UPDATE app_settings SET notify_style = 'corner' WHERE notify_style = 'system'"))


def _migrate_reminder_columns(eng) -> None:
    """reminders 表补 kind/ref_start（2026-11-17 批 1：稍后提醒 manual 行）。
    机制同 app_settings 版；老行 kind 回填 auto。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "reminders" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("reminders")}
    required = {
        "kind": "VARCHAR(10) DEFAULT 'auto' NOT NULL",
        "ref_start": "DATETIME",
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE reminders ADD COLUMN {name} {required[name]}"))
        if "kind" in missing:
            conn.execute(text("UPDATE reminders SET kind = 'auto' WHERE kind IS NULL"))


def _migrate_integration_settings_columns(eng) -> None:
    """integration_settings 表的轻量列迁移（机制同 app_settings 版：create_all
    不改已有表，新增列在此补 ALTER TABLE ADD COLUMN；列清单驱动）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "integration_settings" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("integration_settings")}
    required = {
        "local_folder_path": "VARCHAR(500)",  # 2026-09-18：内置本地文件夹 MCP 服务根路径（同日废弃，迁移源）
        "local_folder_enabled": "BOOLEAN DEFAULT 0 NOT NULL",  # 2026-09-18：本地文件夹服务开关
        "local_folder_paths": "JSON",  # 2026-09-18：多目录根路径列表（单路径列废弃后的落点）
        "local_folder_test_ok": "BOOLEAN",  # 2026-09-20：上次卡上「测试」结果（持久化展示在卡标题旁徽标）
        "local_folder_test_files": "INTEGER",  # 2026-09-20：上次测试文件计数（无效时为空）
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE integration_settings ADD COLUMN {name} {required[name]}"))


def _migrate_mcp_server_columns(eng) -> None:
    """mcp_servers 表的轻量列迁移（机制同 app_settings 版：create_all 不改已有表，
    新增列在此补 ALTER TABLE ADD COLUMN；列清单驱动）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "mcp_servers" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("mcp_servers")}
    required = {
        "description": "VARCHAR(100)",  # 2026-09-19：服务描述（添加/JSON 配置双模式共用）
        "last_test_tools": "INTEGER",  # 2026-09-20：上次测试工具数（徽标"连通 · Nms · N 个工具"）
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE mcp_servers ADD COLUMN {name} {required[name]}"))


def _migrate_memory_rule_columns(eng) -> None:
    """memory_rules 补列（2026-11-01 优化批 8 structured_anchor；2026-11-03 记忆
    重构扩 slot 槽位 / observation_count 印证计数）——可空/带默认列，老库残留无害
    （同 CliTool.test_* 先例）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "memory_rules" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("memory_rules")}
    required = {
        "structured_anchor": "JSON",            # 高置信规则的结构化避让窗锚
        "slot": "VARCHAR(10)",                  # 固定槽位（NULL=旧行待夜间回填）
        "pause_until": "DATE",
        "last_decay_day": "DATE",
        "confirmed_sources": "JSON",
        "observation_count": "INTEGER DEFAULT 0 NOT NULL",  # 同义印证计数（置信演化）
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE memory_rules ADD COLUMN {name} {required[name]}"))


def _migrate_stats_report_columns(eng) -> None:
    """stats_reports 补列（建议追踪闭环）：payload 结构化留档（advice_items/
    health 快照），可空列老库残留无害（同 memory_rules 补列先例）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "stats_reports" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("stats_reports")}
    required = {
        "payload": "JSON",  # 结构化留档：advice_items/health/keep_habits
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE stats_reports ADD COLUMN {name} {required[name]}"))


# episodic_facts FTS5 检索能力开关（_ensure_episodic_fts probe 置 False 后检索层
# 恒走 LIKE 回落——老 SQLite（<3.34 无 trigram 分词器）打包形态的功能不残废）
_FTS_TRIGRAM_OK = True


def _ensure_episodic_fts(eng) -> None:
    """episodic_facts 的 FTS5 trigram 全文索引（2026-11-03 记忆重构 Tier 2）。

    - 虚表 external-content 模式（content='episodic_facts'）：索引挂在主表 rowid
      上，原文只存主表一份——ORM 写主表，FTS 行由三个触发器（INSERT/DELETE/
      UPDATE）单点同步。应用层双写（五条写路径漏一即索引漂移）不可靠，故选
      触发器；create_all 不认虚表，故新库老库恒经本函数（init_db 挂载）。
    - tokenize='trigram'：中文无空格分词，unicode61 把连续汉字当一个 token 无法
      检索；trigram 按 3 字符滑窗切分，中文子串匹配唯一正确选择（要求 SQLite
      ≥3.34，实测打包环境 3.53.2）。<3 字符查询无 3-gram 可配，检索层回落 LIKE。
    - capability probe：trigram 不可用时 OperationalError 捕获 → _FTS_TRIGRAM_OK
      = False + ERROR 日志（启动日志即打包抽查锚点），检索层自动 LIKE 回落。
    - 全部 IF NOT EXISTS 幂等；主表 drop 重建时触发器随表删除、本函数重建。
    - 索引自愈 rebuild（2026-11-17 二轮批 1）：external-content 模式对建触发器
      之前已物理存在的主表行不建索引——覆盖恢复（整库文件替换）后全部既有
      事实零命中、Tier-2 检索静默降级只剩兜底路径。行数不一致才 rebuild
      （幂等，正常路径零成本；大表仅异常时付一次重建成本），老库首次挂载
      顺带补齐历史索引。
    """
    global _FTS_TRIGRAM_OK
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "episodic_facts" not in inspector.get_table_names():
        return
    ddl = [
        "CREATE VIRTUAL TABLE IF NOT EXISTS episodic_facts_fts USING fts5("
        "topic, fact, content='episodic_facts', content_rowid='rowid', tokenize='trigram')",
        "CREATE TRIGGER IF NOT EXISTS episodic_facts_ai AFTER INSERT ON episodic_facts BEGIN "
        "INSERT INTO episodic_facts_fts(rowid, topic, fact) VALUES (new.rowid, new.topic, new.fact); END",
        # external-content 表的删除语法：'delete' 指令行带原文供索引器定位 3-gram
        "CREATE TRIGGER IF NOT EXISTS episodic_facts_ad AFTER DELETE ON episodic_facts BEGIN "
        "INSERT INTO episodic_facts_fts(episodic_facts_fts, rowid, topic, fact) "
        "VALUES ('delete', old.rowid, old.topic, old.fact); END",
        "CREATE TRIGGER IF NOT EXISTS episodic_facts_au AFTER UPDATE ON episodic_facts BEGIN "
        "INSERT INTO episodic_facts_fts(episodic_facts_fts, rowid, topic, fact) "
        "VALUES ('delete', old.rowid, old.topic, old.fact); "
        "INSERT INTO episodic_facts_fts(rowid, topic, fact) VALUES (new.rowid, new.topic, new.fact); END",
    ]
    try:
        with eng.begin() as conn:
            for stmt in ddl:
                conn.execute(text(stmt))
            main_n = conn.execute(text("SELECT count(*) FROM episodic_facts")).scalar()
            fts_n = conn.execute(text(
                "SELECT count(*) FROM episodic_facts_fts")).scalar()
            if main_n != fts_n:
                conn.execute(text(
                    "INSERT INTO episodic_facts_fts(episodic_facts_fts) "
                    "VALUES ('rebuild')"))
                import logging

                logging.getLogger(__name__).warning(
                    "episodic FTS 索引行数与主表不一致（索引 %s / 主表 %s），已 rebuild 自愈",
                    fts_n, main_n)
    except Exception as exc:  # OperationalError：sqlite 无 fts5/trigram 编译单元
        _FTS_TRIGRAM_OK = False
        import logging

        logging.getLogger(__name__).error(
            "episodic FTS5 trigram 索引不可用（%s），事实检索回落 LIKE 扫描", exc)


def _migrate_model_provider_columns(eng) -> None:
    """model_providers 补列（2026-11-01 优化批 9）：is_aux 轻量助手槽——
    布尔默认 0，老库行为不变。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "model_providers" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("model_providers")}
    if "is_aux" not in cols:
        with eng.begin() as conn:
            conn.execute(text(
                "ALTER TABLE model_providers ADD COLUMN is_aux BOOLEAN DEFAULT 0"))


def _migrate_cli_tool_columns(eng) -> None:
    """cli_tools 表的轻量列迁移（机制同 mcp_servers 版：列清单驱动 ADD COLUMN）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "cli_tools" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("cli_tools")}
    required = {
        # 2026-10-16：自定义行「测试」按钮结果（近 24h 窗真跑采集命令 + 条目数）
        "test_ok": "BOOLEAN",
        "test_items": "INTEGER",
        "test_at": "DATETIME",
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE cli_tools ADD COLUMN {name} {required[name]}"))


def _migrate_ingest_source_columns(eng) -> None:
    """ingest_sources 表的轻量列迁移（机制同 app_settings 版）。表本身由 create_all
    建新库；老库（首版只有游标两列）在此补健康度 / 配置 / 降频列。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "ingest_sources" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("ingest_sources")}
    required = {
        "fail_streak": "INTEGER DEFAULT 0 NOT NULL",  # 2026-10-14：连败计数（M2-⑤A 健康度）
        "last_error": "VARCHAR(200)",  # 2026-10-14：最近失败摘要
        "last_ok_at": "DATETIME",  # 2026-10-14：最近成功时刻
        "enabled": "BOOLEAN DEFAULT 1 NOT NULL",  # 2026-10-14：参与每日采集开关（M2-②）
        "fetch_tool": "VARCHAR(100)",  # 2026-10-14：采集工具名覆盖
        "fetch_args": "JSON",  # 2026-10-14：采集参数覆盖
        "window_hours": "INTEGER",  # 2026-10-14：覆盖时间窗（小时）
        "pause_until": "DATETIME",  # 2026-10-14：信任降频暂停至（M2-③）
        "trusted": "BOOLEAN DEFAULT 0 NOT NULL",  # 2026-10-24：高可信直通开关
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE ingest_sources ADD COLUMN {name} {required[name]}"))


def _migrate_ingestion_item_columns(eng) -> None:
    """ingestion_items 表的轻量列迁移（机制同上：老库补 2026-10-24 高可信直通的
    条目域列；空 = 未声明恒不直通——存量行跨轮次由采集端再见到时自然补齐）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    if "ingestion_items" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("ingestion_items")}
    required = {
        "domain": "VARCHAR(10)",  # 2026-10-24：条目域 todo/calendar/doc（空=未声明）
    }
    missing = [name for name in required if name not in cols]
    if not missing:
        return
    with eng.begin() as conn:
        for name in missing:
            conn.execute(text(f"ALTER TABLE ingestion_items ADD COLUMN {name} {required[name]}"))


def _migrate_chat_channel_tables(eng) -> None:
    """聊天通讯两张表的轻量列迁移（2026-10-23 增，机制同 cli_tools 版）：messages
    补 source 来源列（老库既有消息视为桌面端 NULL）；chat_channels 为整新表由
    create_all 建新库，老库（二批前接入过渠道）在此补推送开关/目标两列。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    tables = inspector.get_table_names()
    if "messages" in tables:
        cols = {c["name"] for c in inspector.get_columns("messages")}
        required = {
            "source": "VARCHAR(20)",  # 2026-10-23：消息来源渠道；空 = 桌面端
        }
        missing = [name for name in required if name not in cols]
        if missing:
            with eng.begin() as conn:
                for name in missing:
                    conn.execute(text(f"ALTER TABLE messages ADD COLUMN {name} {required[name]}"))
    if "chat_channels" in tables:
        cols = {c["name"] for c in inspector.get_columns("chat_channels")}
        required = {
            # 2026-10-23 二批：定时任务推送渠道开关与目标缓存
            "push_enabled": "BOOLEAN",
            "push_target": "VARCHAR(200)",
        }
        missing = [name for name in required if name not in cols]
        if missing:
            with eng.begin() as conn:
                for name in missing:
                    conn.execute(text(f"ALTER TABLE chat_channels ADD COLUMN {name} {required[name]}"))
        # 非空列回填：SQLite ADD COLUMN 不带 DEFAULT 时既有行为 NULL（真机 500
        # 实锤——ChatChannelOut.push_enabled: bool 校验炸），无论本次新加还是历史
        # 版本已加未填，统一归 0；push_target 可空不回填
        with eng.begin() as conn:
            conn.execute(text(
                "UPDATE chat_channels SET push_enabled = 0 WHERE push_enabled IS NULL"))


def _migrate_local_folder_paths(eng) -> None:
    """一次性数据迁移：旧单路径列 local_folder_path（2026-09-18 上午形态）转为
    多目录列表 local_folder_paths（同日下午多目录扩容）。旧值非空的行转为
    [旧值] 列表后置旧列 NULL——置 NULL 即幂等标记，二次启动不再命中
    （机制同 _migrate_cancelled_dates_to_tombstones；本列是 String 非 JSON，
    无序列化坑，置 NULL 走原生 SQL 仅为统一惯例）。"""
    from sqlalchemy import text

    with eng.begin() as conn:
        rows = conn.execute(
            text(
                "SELECT id, local_folder_path FROM integration_settings "
                "WHERE local_folder_path IS NOT NULL"
            )
        ).all()
        for rid, old_path in rows:
            conn.execute(
                text(
                    "UPDATE integration_settings SET local_folder_paths = :paths, "
                    "local_folder_path = NULL WHERE id = :rid"
                ),
                {"paths": json.dumps([old_path]), "rid": rid},
            )


def _migrate_cancelled_dates_to_tombstones(eng) -> None:
    """一次性数据迁移：旧 cancelled_dates JSON 列（2026-09-13 单次例外落点）转为
    墓碑行建模（2026-09-14 起）。对每个有旧数据的行，逐日期生成墓碑行（parent_id
    指向主任务 + original_time = 该日期 + 主任务开始钟点 + title 复制），完成后置旧列
    NULL——置 NULL 即幂等标记，二次启动不再命中。删除策略判定见 services.delete_task。"""
    import models  # 延迟导入（同 init_db 惯例，避免循环依赖）
    from sqlalchemy import select, text

    with eng.begin() as conn:
        rows = conn.execute(
            select(
                models.Task.id, models.Task.title, models.Task.start_time, models.Task.cancelled_dates
            ).where(
                models.Task.cancelled_dates.is_not(None),
                models.Task.parent_id.is_(None),  # 墓碑行自身不带 cancelled_dates
                models.Task.is_deleted.is_(False),
            )
        ).all()
        for task_id, title, start_time, dates in rows:
            # 实例钟点取主任务开始时刻，无排期基准则当日 0 点
            clock = start_time.time() if start_time is not None else None
            for date_str in dates or []:
                y, m, d = (int(x) for x in date_str.split("-"))
                original = datetime(y, m, d, clock.hour, clock.minute) if clock else datetime(y, m, d)
                # Core insert：显式给墓碑四要素，其余列（priority/时间戳等）走默认值
                conn.execute(
                    models.Task.__table__.insert().values(
                        id=models._new_uuid(), title=title, parent_id=task_id,
                        original_time=original, is_deleted=True,
                    )
                )
            # 原生 SQL 置 NULL：JSON 列走 Core update 会把 None 序列化成字符串
            # 'null' 落库（读回虽也解析为 None，但破坏 is_not(None) 幂等判定）
            conn.execute(
                text("UPDATE tasks SET cancelled_dates = NULL WHERE id = :tid"),
                {"tid": task_id},
            )


def _drop_task_dependencies(eng) -> None:
    """一次性清理：DROP 任务依赖表（2026-10-22 批 4 引入、2026-10-23 整功能撤除
    ——前端 UI 与后端全套同批退役）。create_all 不会删既有表，旧库残留死表会误导
    "功能还在"，这里显式 DROP（IF EXISTS 幂等，新库无表零影响）。"""
    from sqlalchemy import text

    with eng.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS task_dependencies"))


def _fix_proposal_declined_outcomes(eng) -> None:
    """一次性数据修正（2026-11-17 二轮批 1）：对话拒绝曾落 outcome='declined'——
    超出 ProposalOutcome 契约域（schemas Literal 无该值），存量行进
    GET /api/ai/proposals 会炸响应模型校验 500（建议列表持续拉取失败）。归一到
    'rejected'（统计口径等价）。幂等：无该值行零命中。"""
    import logging

    from sqlalchemy import inspect, text

    if "proposals" not in inspect(eng).get_table_names():
        return
    with eng.begin() as conn:
        n = conn.execute(text(
            "UPDATE proposals SET outcome='rejected' WHERE outcome='declined'")).rowcount
        if n:
            logging.getLogger(__name__).warning(
                "已把 %d 条历史 declined 拒绝行归一为 rejected（契约域修正）", n)


# 同步地基（2026-11-14 同步备份）：10 张表补 updated_at 列 + WHEN 守卫触发器。
# backfill 源按表映射——memory_dismissals / ingestion_items 无 created_at（分别是
# dismissed_at / first_seen_at），其余默认 created_at。
# **onupdate 例外**：chat_state / custom_briefs 不在本清单（无触发器），模型列的
# onupdate 是唯一盖戳机制——勿按「模型层只 default 不 onupdate」通例删它，删了
# 这两表的更新将不盖章（LWW 判据失真）。
_NEEDS_UPDATED_AT = [
    "stats_reports", "subtasks", "reminders", "proposals", "messages",
    "memory_dismissals", "episodic_facts", "behavior_events",
    "workflow_runs", "ingestion_items", "stats_messages", "estimate_preferences",
]
_BACKFILL_TS = {"memory_dismissals": "dismissed_at", "ingestion_items": "last_seen_at"}


def _migrate_updated_at_columns(eng) -> None:
    """10 张表补 updated_at（同步备份地基：行级 LWW 时间判据）。机制同 app_settings
    版列清单驱动 ADD COLUMN；加列当次顺带 backfill（旧行取源列时刻，无源归本地 now
    ——datetime('now','localtime') 与 ORM datetime.now 同为本地 naive 口径）。"""
    from sqlalchemy import inspect, text

    inspector = inspect(eng)
    tables = inspector.get_table_names()
    for name in _NEEDS_UPDATED_AT:
        if name not in tables:
            continue
        cols = {c["name"] for c in inspector.get_columns(name)}
        if "updated_at" in cols:
            continue
        src = _BACKFILL_TS.get(name, "created_at")
        with eng.begin() as conn:
            conn.execute(text(f"ALTER TABLE {name} ADD COLUMN updated_at DATETIME"))
            conn.execute(text(
                f"UPDATE {name} SET updated_at = COALESCE({src}, datetime('now','localtime')) "
                "WHERE updated_at IS NULL"))


# 其余同步表（原本自带 updated_at 列与 ORM onupdate，2026-12-11 P2-4 一并挂
# WHEN 守卫触发器：ORM 写路径显式带新时间戳不重触发，裸 SQL / Core UPDATE 漏带
# updated_at 时由触发器自动补盖，彻底堵住 LWW 时间戳漏更面）
_EXTRA_SYNC_UA_TABLES = [
    "projects", "tasks", "app_settings", "model_providers",
    "integration_settings", "mcp_servers", "cli_tools", "chat_channels",
    "chat_state", "memory_rules", "custom_briefs", "ingest_sources",
]


def _ensure_updated_at_triggers(eng) -> None:
    """updated_at 的 WHEN 守卫触发器（同步备份地基，机制同 _ensure_episodic_fts：
    create_all 不建触发器，新库老库恒经本函数；IF NOT EXISTS 幂等，drop_all 后
    随表删除、重建后由 init_db / conftest 再挂）。

    WHEN NEW.updated_at IS OLD.updated_at 的两向语义：
    - 业务写路径（ORM UPDATE 不含未修改列或裸 SQL）→ NEW==OLD → 触发器盖本地 now ✓
    - 同步引擎显式写远端 updated_at → NEW!=OLD → 不触发（否则每次 pull 都把远端
      时间戳污染成本地 now，三路合并的 LWW 判据变脏）✓
    recursive_triggers 默认 OFF：内层 UPDATE 不会再触发自身，也不会连锁本表其他
    触发器（如 episodic_facts 的 FTS 三触发器——FTS 只索引 topic/fact 无碍）。
    主键名经 Base.metadata 取（cli_tools 是 adapter_id），不硬编码。"""
    from sqlalchemy import inspect, text

    tables = set(inspect(eng).get_table_names())
    trigger_targets = list(dict.fromkeys([*_NEEDS_UPDATED_AT, *_EXTRA_SYNC_UA_TABLES]))
    with eng.begin() as conn:
        for name in trigger_targets:
            if name not in tables:
                continue
            pk_cols = list(Base.metadata.tables[name].primary_key.columns)
            if not pk_cols:
                continue
            pk = pk_cols[0].name
            conn.execute(text(
                f"CREATE TRIGGER IF NOT EXISTS trg_{name}_sync_ua AFTER UPDATE ON {name} "
                "WHEN NEW.updated_at IS OLD.updated_at "
                f"BEGIN UPDATE {name} SET updated_at = datetime('now','localtime') "
                f"WHERE {pk} = NEW.{pk}; END"))


def _assert_sync_tables_updated_at(eng) -> None:
    """SYNC_TABLES 防呆（2026-11-17 二轮批 1）：表进 SYNC_TABLES 是自动的
    （模型元数据派生），行级 LWW 判据 updated_at 却依赖「模型列 + 触发器」
    双手工配置——新表漏配列时 dump 不含该键、对端删除恒判「本地未改过」
    放行删除传播（数据丢失级失败形态），且无告警无哨兵。此处启动断言物理
    列，缺失打 ERROR 并就地移出同步范围（安全侧失败；修复后重启自动回归）。
    新增同步表三件套见 docs/sync-backup.md：模型列 + _NEEDS_UPDATED_AT +
    NATURAL_KEYS 评估。"""
    import logging

    from sqlalchemy import inspect

    from services.sync_engine import SYNC_TABLES  # 函数内导入防环

    inspector = inspect(eng)
    names = set(inspector.get_table_names())
    for name in list(SYNC_TABLES):
        if name not in names:
            continue  # 尚未建表（如旧库新表）：不在此列
        cols = {c["name"] for c in inspector.get_columns(name)}
        if "updated_at" not in cols:
            logging.getLogger(__name__).error(
                "同步表 %s 缺 updated_at 列，已移出同步范围（新表须补列，"
                "见 docs/sync-backup.md 三件套清单）", name)
            SYNC_TABLES.remove(name)  # 就地改 list：from-import 持同一引用


def _sweep_json_null_text(eng) -> None:
    """JSON 列文本 'null' → SQL NULL 一次性清扫（2026-11-17 真机双机对账实证）。

    SQLAlchemy 2.0 对 JSON 列的**显式 None 绑定**会 json.dumps 成文本 'null'
    （省略键才是真 NULL）——同步应用（_write_local）/合并导入/配置恢复三条
    Core 写路径在 2026-11-17 修复（_writable_row / restore_config null()）前
    写入的行，JSON 空列是 4 字符文本 'null'：ORM 读回仍是 None（逻辑无损），
    但物理形态与对端分叉、raw SQL 的 IS NULL 对其失明。文本 'null' 不可能
    来自合法用户数据（Python 字符串 'null' 序列化为带引号的 '"null"'），
    清扫无歧义、幂等（第二轮起 0 行）。"""
    import logging

    from sqlalchemy import JSON as SAJSON
    from sqlalchemy import inspect, text as sa_text

    inspector = inspect(eng)
    names = set(inspector.get_table_names())
    total = 0
    with eng.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in names:
                continue
            for col in table.columns:
                if not isinstance(col.type, SAJSON):
                    continue
                n = conn.execute(sa_text(
                    f"UPDATE {table.name} SET {col.name} = NULL "
                    f"WHERE {col.name} = 'null'")).rowcount
                total += n or 0
    if total:
        logging.getLogger(__name__).info(
            "JSON 列历史 'null' 文本清扫：%d 行已归位 SQL NULL", total)


def init_db() -> None:
    """幂等的数据库结构自检（桌面应用无部署环节——schema 升级收敛在启动时：
    新库自动建全套表、老库自动补缺列/触发器；结构已最新时全部检查落空，
    毫秒级）。已存在的表不会被改动，新增列由 _migrate_* 系列补齐。"""
    import logging
    from sqlalchemy import inspect

    import models  # noqa: F401  # 导入以确保模型类注册到 Base.metadata

    tables_before = len(inspect(engine).get_table_names())
    Base.metadata.create_all(engine)
    _migrate_task_columns(engine)
    _migrate_app_settings_columns(engine)
    _clamp_clock_minutes(engine)
    _migrate_legacy_notify_style(engine)
    _migrate_reminder_columns(engine)
    _migrate_integration_settings_columns(engine)
    _migrate_mcp_server_columns(engine)
    _migrate_cli_tool_columns(engine)
    _migrate_ingest_source_columns(engine)
    _migrate_ingestion_item_columns(engine)
    _migrate_chat_channel_tables(engine)
    _migrate_memory_rule_columns(engine)
    _migrate_stats_report_columns(engine)
    _migrate_model_provider_columns(engine)
    _migrate_local_folder_paths(engine)
    _migrate_cancelled_dates_to_tombstones(engine)
    _drop_task_dependencies(engine)
    _fix_proposal_declined_outcomes(engine)
    _migrate_updated_at_columns(engine)
    from services.device_secrets import migrate_local, prune_orphaned_secrets
    from config import DATABASE_PATH
    migrate_local(engine)
    prune_orphaned_secrets(DATABASE_PATH.parent)
    _ensure_updated_at_triggers(engine)
    _ensure_episodic_fts(engine)
    _sweep_json_null_text(engine)
    _assert_sync_tables_updated_at(engine)  # 尾挂：迁移全跑完再核（sync_loop 未启动）

    log = logging.getLogger(__name__)
    total = len(inspect(engine).get_table_names())
    if total > tables_before:
        log.info("首次建库：已建 %d 张表（含列迁移与触发器挂载）", total - tables_before)
    else:
        log.info("数据库结构核对完成（%d 张表，幂等无变化）", total)


def get_db():
    """FastAPI 依赖：请求级 Session，请求结束自动关闭。"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
