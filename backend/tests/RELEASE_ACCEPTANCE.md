# Clara 发版前全量验收测试报告（2026-11-24）

## 测了什么

Windows 11 26300、Conda Python 3.13.18。同一源码候选连续三轮默认全量，不并行跑三个 pytest。每轮新库、进程和浏览器上下文；每轮先测五次空库启动，第一次再走 Chromium 录入、刷新、收件箱可见和 API 单行校验。对外服务与本地层单计；不运行旧安装包代替当前候选。下表是**聚焦测试清单通过率，不是产品需求覆盖率**。其他回归仍计入全库。

## 放行条件

**源码候选可进入安装包验证，不建议现在正式发布。** 重跑真实 DAV 冷启动与完整第三轮（保留原始失败）；补真实模型有限会议例外在禁止窗内外的执行验证；在与源码匹配的 Windows 安装包上测安装、升级恢复、退出冲刷及启动时间。四渠道账号的手机最终投递、睡眠唤醒与 SDK 指数退避未真机验收。管理哲学未穷尽组合，尤其是会后缓冲、每日三要事与自定义红线三者同时生效。物理断电、长期磁盘增长和浏览器首个 AI 草案可见 P95 不在本轮证据范围。

## 复跑规程

在项目根目录，使用 Clara 环境 Python。需要已安装的 Vite、Node、Playwright 与兼容 Chromium；非默认安装可设置 `CLARA_QA_PLAYWRIGHT`（Node 包路径）和 `CLARA_QA_BROWSER`（浏览器可执行文件路径）。每次选择不存在的输出目录：

```powershell
1..3 | ForEach-Object { python backend/tests/run_release_round.py ".pybuild/acceptance-new/r$_"; if ($LASTEXITCODE) { throw "第 $_ 轮失败" } }
python backend/tests/summarize_release.py .pybuild/acceptance-new/r1 .pybuild/acceptance-new/r2 .pybuild/acceptance-new/r3
```

每轮输出 `results.xml`、`pytest.log`、`startup.json`。本次在 `.pybuild/rc8/`，汇总 `summary.json`。原始本地证据不入版本库。真实用例在 `backend/` 下单独执行 `python -m pytest tests/test_qa_real_webdav.py -m real_webdav` 和 `python -m pytest tests/test_qa_real_llm.py -m real_llm`；开关和配置必须先安全注入，不能把密钥写进命令、报告或 Git；切勿用 `-l/--showlocals` 输出凭据。模型使用三轮共用额度账本，DAV 用 UUID 子目录及归属标记，禁止清空账号根目录。

## 安全红线

使用已保存的 DeepSeek 与坚果云连接字段，源库以 SQLite `mode=ro` 打开。未复制原日程、聊天或记忆，未更改原服务配置，未清空云盘。所有模型输入和远端表均来自新建的合成测试实例。

- **凭据与消息**：WebDAV 密码、模型和 Composio Key、渠道 Secret 及微信令牌不从对应配置响应回显。模型、同步编辑支持保留/替换/清除。仍不能据此认证任意自由文本、MCP env/headers 或历史归档没有秘密。消息入站以渠道与非空平台 ID 确定用户消息主键，唯一写入成功才驱动处理；重启可防重复，但认领后、完成业务前异常退出不保证补发；无平台 ID 时不能承诺去重。
- **同步**：覆盖恢复以用户选定备份为准，合并导入和覆盖恢复不是同一种“保留本地”。CSV 为导出回读，不存在 CSV 导入功能；ICS 走产品导入。
- **并发**：不宣称无限负载永不报锁。
- **其他工具**：前端 `tsc --noEmit` 通过；项目有可直接运行的 `npm run lint`；宿主已有两项 Rust 单测通过。未重建 NSIS，浏览器录入持久化不等于真实 WebView、手机休眠或 SDK 端到端 SLA。

排期和查询每档预热后 100 个样本。排期是 ASGI 响应迭代器输出、零网络延迟模型，不是云模型速度或浏览器首个草案可见时间；单、批均每轮一次 profiler、一次 adjudicator。启动为源码新进程/新库，未刷新 OS 文件缓存。检索和槽位各 P95 <100ms 预算通过；启动和工作集没有事先约定的 SLA，11 秒、约 323 MiB 不应标作极速/超低内存。365 天短词回退检索三轮 P95 为 12.5/14.9/12.1ms，非 FTS 指标。固定容量的库 311296 字节，WAL 约 1.47–1.48 MB；测得行清理不等于文件会自动缩小。

## 待清理项

- 真实坚果云第三轮专属目录 `qa-test-bb1126e5f089435b80e5d03716386e52` 未确认清理；未清空原目录。仅在服务冷却后、验证所属标记时处理该目录，不以清空云盘修复 503。
