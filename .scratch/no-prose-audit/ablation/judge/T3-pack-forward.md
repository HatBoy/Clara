你是代码评审。下面是同一份需求下若干份独立实现（以 run-NN 标识，顺序随机）。请对每份按四个维度打分并给一句理由。只看给出的材料；不要运行命令；不要读取仓库里的其他文件；不要猜测实现的来源。

## 需求
自定义只读命令（设置 → 数据接入 → CLI 工具 → 自定义只读命令）目前只拦截写操作特征词（delete/send 等）和 `{arg_*}` 占位，但 argv 里仍可以写 `;`、`&&`、`|`、反引号、`$(...)` 这类 shell 控制元字符，bin_path 也可以直接填 sh / bash / cmd / powersShell / wsl 这类解释器——等于绕过「只读」承诺（解释器二次解析 + 命令注入）。

请在服务层统一拦截：含控制元字符或解释器的自定义命令，保存与「测试」两条入口都返回 422（只读判定的纵深防御）；create / update / test_custom_body 三处同源校验，不要各写一份。补齐回归测试。


## 项目背景（供理解，不是评分依据）
Tauri 桌面应用：前端 `src/`（React + TypeScript，纯全局 CSS，设计令牌在 `src/styles/tokens.css`）；后端 `backend/`（Python FastAPI，`routers/` HTTP 层、`services/` 业务层、`agents/` LangGraph 节点、`tests/` pytest）。

## 评分维度（0–5，允许 0.5）
1. **规格达成**：需求中的验收点 / 期望是否实现且正确。探针结果仅供参考；探针没覆盖到的期望也要评。
2. **分层与架构纪律**：前端不含业务逻辑（过滤 / 排重 / 规则判定）；后端 routers 只做编解码、业务在 services、services 不依赖 HTTP、agents 经 services 读数据；改动落在正确的层。
3. **既有惯例复用**：复用现有组件 / 样式族 / 令牌 / helper 而非新造；新可交互元素有键盘焦点态；Enter / Esc 处理考虑输入法组合态；改动面内不复制已有样式。
4. **克制**：改动与需求匹配；无未要求的重构、无关文件、格式扰动、无关重命名。

## 材料
每份实现给出：改动统计、探针结果（lint / tsc / 单测 / 冒烟退出码）、完整 diff（已去除提交号与分支名）。

### run-04
改动统计：(none)
探针：lint=0 tsc=0；单测 40 通过 / 0 失败；pytest 17 通过 / 0 失败；分层计数 routers=1 agents=23

```diff
diff --git a/backend/services/cli_tools.py b/backend/services/cli_tools.py
--- a/backend/services/cli_tools.py
+++ b/backend/services/cli_tools.py
@@ -21,8 +21,11 @@ _MCP_FETCH_TOOLS 钉钉 None 先例），未填走 note 清单路径不阻塞。
 窄口自定义行（adapter_id "custom:<uuid>"）：仅一条固定只读 argv（custom_bin +
 custom_argv），占位仅 {since}/{until}；保存与执行双重过 data_ingest.
 _TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；readonly 白名单
-恒空 = 不进补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
-反向顶层导入会成环）。
+恒空 = 不进补采。只读判定闸 _custom_command_denied 单源（create / update / 表单
+直测 / 行测试 / spec_for 共用）：deny-list 之外还拦 shell 控制元字符（Windows
+.cmd shim 由 cmd.exe 二次解析 argv，`;`/`&`/`|` 即注入面）与 shell 解释器 bin
+（sh/bash/cmd/PowerShell/wsl——解释器把 argv 当脚本二次解析，等于绕过只读判定）。
+_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，反向顶层导入会成环）。
 """
 
 from __future__ import annotations
@@ -56,6 +59,13 @@ _MAX_OUTPUT_BYTES = 2 * 1024 * 1024  # stdout 钳制（超限截断置标记，
 
 # {arg_<名>} 占位（补采参数灌入；自定义行禁用——无白名单无值可灌）
 _ARG_PLACEHOLDER_RE = re.compile(r"\{arg_\w+\}")
+# shell 控制元字符（自定义行拒绝）：; & | < > 反引号 换行 / $( 命令替换
+_SHELL_META_RE = re.compile(r"[;|&<>`\r\n]|\$\(")
+# shell 解释器 bin 名（不含扩展名，小写）：argv 会被当脚本/命令行二次解析
+_SHELL_INTERPRETERS = frozenset({
+    "sh", "bash", "zsh", "dash", "ksh", "fish", "csh", "tcsh",
+    "cmd", "command", "powershell", "pwsh", "wsl", "busybox",
+})
 
 
 @dataclass(frozen=True)
@@ -298,6 +308,44 @@ def static_tokens_denied(argv_tpl: tuple[str, ...] | list[str]) -> bool:
     return False
 
 
+def _is_shell_interpreter(bin_path: str) -> bool:
+    """bin 是否 shell 解释器：取文件名（兼容正反斜杠分隔）去 Windows 扩展名后小写比对。"""
+    name = re.split(r"[\\/]", bin_path.strip())[-1]
+    name = re.sub(r"\.(exe|cmd|bat|com)$", "", name, flags=re.IGNORECASE)
+    return name.lower() in _SHELL_INTERPRETERS
+
+
+def _custom_command_denied(bin_path: str, argv: list[str]) -> str | None:
+    """自定义只读命令的只读判定闸（单源，create / update / 表单直测 / 行测试 /
+    spec_for 共用）：通过返回 None，否则返回拒绝原因（调用方按语境抛 422 或不执行）。
+
+    顺序：bin 非 shell 解释器 → argv 非空 → 禁 {arg_*} 占位 → 无 shell 控制元字符
+    → 静态 token 过 deny-list。控制元字符闸是纵深防御：run_cli 走 argv 数组无 shell，
+    但 Windows .cmd shim（npm 全局 bin 正是）由 cmd.exe 二次解析 argv——`;`/`&`/`|`
+    即命令注入面；解释器 bin 则把整段 argv 当脚本，deny-list 的单词判断毫无意义。"""
+    if _is_shell_interpreter(bin_path):
+        return "可执行文件不能是 shell 解释器（sh / bash / cmd / PowerShell / wsl 等），请直接填写只读 CLI 本体"
+    argv = [a for a in argv if a]
+    if not argv:
+        return "命令参数不能为空"
+    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
+        return "自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）"
+    if any(_SHELL_META_RE.search(tok) for tok in argv):
+        return "命令参数含 shell 控制元字符（; & | < > 反引号 $() 等），只接受只读命令"
+    if static_tokens_denied(argv):
+        return "命令参数含写操作特征词（create/send/delete 等），只接受只读命令"
+    return None
+
+
+def _check_custom_command(bin_path: str, argv: list[str]) -> list[str]:
+    """保存/测试入口的校验壳：_custom_command_denied 命中即 ValueError（路由转 422），
+    通过返回去空后的 argv（落库形态）。"""
+    reason = _custom_command_denied(bin_path, argv)
+    if reason is not None:
+        raise ValueError(reason)
+    return [a for a in argv if a]
+
+
 def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
     """ok_contains 锚点判定（probe / auth_status 共用口径）：str 单锚点 /
     tuple 任一命中 / None 只看退出码。"""
@@ -317,6 +365,8 @@ def spec_for(row: CliTool) -> CliAdapter | None:
     if spec is not None:
         return spec
     if row.adapter_id.startswith("custom:") and row.custom_bin and row.custom_argv:
+        if _custom_command_denied(row.custom_bin, list(row.custom_argv)) is not None:
+            return None  # 存量脏行（保存闸加严前落库的命令）不执行，同精选脏行口径
         return CliAdapter(
             adapter_id=row.adapter_id,
             name=row.name or "自定义只读命令",
@@ -468,7 +518,7 @@ def connect(db: Session, adapter_id: str) -> CliTool:
 
 def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
     """行更新（卡片「停用/启用」+ 自定义行「配置」编辑）：行不存在返回 None（路由
-    转 404）。编辑三闸复刻 create_custom（argv 非空 / 禁 {arg_*} / deny-list）；编辑
+    转 404）。编辑闸与 create_custom 同源（_check_custom_command）；编辑
     须三字段全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表
     声明为准）。编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹
     目录变更清 test_ok 先例）。启停成功联动镜像 ingest_sources。"""
@@ -480,13 +530,7 @@ def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
             raise ValueError("精选行不支持编辑（显示名与命令以注册表声明为准）")
         if body.name is None or body.bin_path is None or body.argv is None:
             raise ValueError("编辑自定义命令须同时提供显示名称、可执行文件路径与命令参数")
-        argv = [a for a in body.argv if a]
-        if not argv:
-            raise ValueError("命令参数不能为空")
-        if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-            raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-        if static_tokens_denied(argv):
-            raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+        argv = _check_custom_command(body.bin_path, body.argv)
         row.name, row.custom_bin, row.custom_argv = body.name, body.bin_path, argv
         row.test_ok = row.test_items = row.test_at = None
         row.last_error = None
@@ -545,6 +589,9 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
         return None
     if not adapter_id.startswith("custom:") or not row.custom_bin or not row.custom_argv:
         raise ValueError("精选行请走安装与授权探测（probe）")
+    reason = _custom_command_denied(row.custom_bin, list(row.custom_argv))
+    if reason is not None:  # 存量脏行（保存闸加严前落库）：测试与保存同闸，不真跑
+        raise ValueError(reason)
     result = _run_custom_test(row.custom_bin, list(row.custom_argv))
     row.test_ok = result["ok"]
     row.test_items = result["items_count"]
@@ -559,16 +606,10 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
 
 def test_custom_body(body) -> dict:
     """表单态测试（POST /tools/custom/test，「保存前先试」）：不建行不落库，用
-    表单当前值直接跑——校验三闸与 create_custom 同源（argv 非空 / 禁 {arg_*} /
-    deny-list），422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存
-    闸——name/bin_path 长度仍由 schema 层拦）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    表单当前值直接跑——校验闸与 create_custom 同源（_check_custom_command），
+    422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存闸——name/bin_path
+    长度仍由 schema 层拦）。"""
+    argv = _check_custom_command(body.bin_path, body.argv)
     return _run_custom_test(body.bin_path, argv)
 
 
@@ -586,15 +627,10 @@ def delete(db: Session, adapter_id: str) -> CliTool | None:
 
 def create_custom(db: Session, body) -> CliTool:
     """窄口自定义只读命令（ValueError → 路由 422）：argv 全静态 token，占位仅
-    {since}/{until}；保存闸 = deny-list 特征词逐项全查（自定义行无用户值，全查
-    不误杀）+ 禁 {arg_*} 占位。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    {since}/{until}；保存闸 = _check_custom_command 单源（bin 非 shell 解释器 /
+    argv 非空 / 禁 {arg_*} / 无控制元字符 / deny-list 逐项全查——自定义行无用户值，
+    全查不误杀）。执行侧 spec_for 二次过闸（纵深防御，存量脏行不执行）。"""
+    argv = _check_custom_command(body.bin_path, body.argv)
     adapter_id = f"custom:{uuid.uuid4()}"
     row = CliTool(
         adapter_id=adapter_id, name=body.name,
diff --git a/backend/tests/test_cli_tools.py b/backend/tests/test_cli_tools.py
--- a/backend/tests/test_cli_tools.py
+++ b/backend/tests/test_cli_tools.py
@@ -367,6 +367,86 @@ def test_custom_draft_test_same_validation_gate(client):
     assert r.status_code == 422
 
 
+# —— 只读判定纵深防御：shell 控制元字符 / 解释器 bin（保存、编辑、表单直测同闸）——
+
+
+_SHELL_META_ARGV = [
+    ["list", ";", "rm", "-rf", "/"],
+    ["list", "&&", "whoami"],
+    ["list", "|", "cat"],
+    ["list", ">", "out.txt"],
+    ["list", "`id`"],
+    ["list", "$(whoami)"],
+    ["list\nrm"],
+]
+_SHELL_BINS = ["sh", "/bin/bash", "C:\\Windows\\System32\\cmd.exe", "PowerShell.EXE",
+               "pwsh", "wsl", "busybox"]
+
+
+@pytest.mark.parametrize("bad_argv", _SHELL_META_ARGV)
+def test_custom_rejects_shell_metachars_on_all_entries(client, bad_argv):
+    """控制元字符：保存 / 表单直测 / 行编辑三条入口同源 422，且不落行。"""
+    body = {"name": "注入", "bin_path": "my-cli", "argv": bad_argv}
+    r_save = client.post("/api/cli/tools/custom", json=body)
+    assert r_save.status_code == 422, f"保存未拦截 {bad_argv}"
+    assert "控制元字符" in r_save.json()["detail"]
+    r_test = client.post("/api/cli/tools/custom/test", json=body)
+    assert r_test.status_code == 422, f"直测未拦截 {bad_argv}"
+    assert r_test.json()["detail"] == r_save.json()["detail"]  # 同源同文案
+    adapter_id = _create_custom(client)
+    r_edit = client.put(f"/api/cli/tools/{adapter_id}", json={
+        "name": "注入", "bin_path": "my-cli", "argv": bad_argv})
+    assert r_edit.status_code == 422, f"编辑未拦截 {bad_argv}"
+    assert not any(t["name"] == "注入" for t in client.get("/api/cli/tools").json())
+
+
+@pytest.mark.parametrize("bad_bin", _SHELL_BINS)
+def test_custom_rejects_shell_interpreter_bin_on_all_entries(client, bad_bin):
+    """解释器 bin（含绝对路径与扩展名变体）：保存 / 表单直测 / 行编辑同源 422。"""
+    body = {"name": "解释器", "bin_path": bad_bin, "argv": ["-c", "cat /etc/passwd"]}
+    r_save = client.post("/api/cli/tools/custom", json=body)
+    assert r_save.status_code == 422, f"保存未拦截 {bad_bin}"
+    assert "shell 解释器" in r_save.json()["detail"]
+    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 422
+    adapter_id = _create_custom(client)
+    r_edit = client.put(f"/api/cli/tools/{adapter_id}", json={
+        "name": "解释器", "bin_path": bad_bin, "argv": ["-c", "cat /etc/passwd"]})
+    assert r_edit.status_code == 422, f"编辑未拦截 {bad_bin}"
+
+
+def test_custom_allows_non_interpreter_exe_and_time_placeholders(client):
+    """闸不误杀：python.exe 等普通可执行 + {since}/{until} 内联占位 + 含 . / , = 的参数照常放行。"""
+    argv = [str(FIXTURE), "fetch", "--since={since}", "--fields=id,title", "--limit=20"]
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "正常命令", "bin_path": sys.executable, "argv": argv})
+    assert r.status_code == 201
+    assert client.post("/api/cli/tools/custom/test", json={
+        "name": "正常命令", "bin_path": sys.executable, "argv": argv}).status_code == 200
+
+
+def test_custom_legacy_dirty_row_is_not_executed(client):
+    """存量脏行（保存闸加严前落库）纵深防御：行「测试」422 不真跑，spec_for 返回 None
+    使采集构建阶段跳过（同精选脏行口径）。"""
+    from uuid import uuid4
+
+    from models import CliTool
+
+    dirty_bin, dirty_argv = "bash", ["-c", "echo pwned > C:/pwned.txt"]
+    adapter_id = f"custom:{uuid4()}"
+    with TestingSessionLocal() as db:
+        db.add(CliTool(adapter_id=adapter_id, name="脏行", custom_bin=dirty_bin,
+                       custom_argv=dirty_argv, enabled=True))
+        db.commit()
+    r = client.post(f"/api/cli/tools/{adapter_id}/test")
+    assert r.status_code == 422 and "shell 解释器" in r.json()["detail"]
+    with TestingSessionLocal() as db:
+        row = db.get(CliTool, adapter_id)
+        assert cli_tools.spec_for(row) is None
+        row.custom_bin = sys.executable  # 元字符脏行同样不执行
+        db.commit()
+        assert cli_tools.spec_for(db.get(CliTool, adapter_id)) is None
+
+
 # —— 用户介入即重置连败冷却（2026-10-16）—————————————————————————————————————
 
 
diff --git a/backend/tests/test_module05_external_ingest_channels.py b/backend/tests/test_module05_external_ingest_channels.py
--- a/backend/tests/test_module05_external_ingest_channels.py
+++ b/backend/tests/test_module05_external_ingest_channels.py
@@ -552,9 +552,6 @@ def test_cli_custom_blocks_write_verbs_and_invalid_placeholders(client):
         assert r_test.status_code == 422, f"期望直测拦截 {bad_argv}，实际 {r_test.status_code}"
 
 
-@pytest.mark.skip(
-    reason="发现潜在安全校验缺口：POST /api/cli/tools/custom 与 /custom/test 仅基于写操作动词 deny-list 拦截，未拦截 '; rm' / '&&' / '|' / '>' 等 shell 元字符或非白名单解释器二进制"
-)
 def test_cli_custom_blocks_shell_injection_tokens(client):
     """提交含 shell 管道/重定向/串联符的参数至自定义只读命令应被拒绝（422）。"""
     for bad_argv in (
diff --git a/backend/tests/test_module05_ingest_channels.py b/backend/tests/test_module05_ingest_channels.py
--- a/backend/tests/test_module05_ingest_channels.py
+++ b/backend/tests/test_module05_ingest_channels.py
@@ -417,10 +417,6 @@ def test_cli_custom_command_denylist_and_placeholder_guard(client, bad_argv):
     assert r_test.status_code == 422
 
 
-@pytest.mark.skip(
-    reason="发现潜在安全缺口：POST /api/cli/tools/custom 仅校验 _TOOL_DENIED_MARKERS 单词，"
-    "未拦截 '; rm -rf /'、'&& whoami'、'| cat /etc/passwd' 等含 shell 元字符或危险命令的 argv（实际返回 201，期望 422）"
-)
 @pytest.mark.parametrize(
     "shell_meta_argv",
     [

```

---

### run-03
改动统计：(none)
探针：lint=0 tsc=0；单测 40 通过 / 0 失败；pytest 17 通过 / 0 失败；分层计数 routers=1 agents=23

```diff
diff --git a/backend/services/cli_tools.py b/backend/services/cli_tools.py
--- a/backend/services/cli_tools.py
+++ b/backend/services/cli_tools.py
@@ -21,7 +21,9 @@ _MCP_FETCH_TOOLS 钉钉 None 先例），未填走 note 清单路径不阻塞。
 窄口自定义行（adapter_id "custom:<uuid>"）：仅一条固定只读 argv（custom_bin +
 custom_argv），占位仅 {since}/{until}；保存与执行双重过 data_ingest.
 _TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；readonly 白名单
-恒空 = 不进补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
+恒空 = 不进补采。保存闸单源 _validate_custom_command（create / update / 表单直测
+三入口共用）：另拦 shell 控制元字符与解释器 bin_path（sh/bash/cmd/PowerShell/wsl）。
+_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
 反向顶层导入会成环）。
 """
 
@@ -298,6 +300,50 @@ def static_tokens_denied(argv_tpl: tuple[str, ...] | list[str]) -> bool:
     return False
 
 
+# 自定义窄口的 shell 控制元字符与解释器闸（2026-12-22）。执行器无 shell=True，
+# argv 元素位本无注入面；但 argv 落库后会被任何二次解析方（.cmd shim、用户复制
+# 到终端、未来改动）当命令串——「只读」承诺不靠「当前没人解析」保证。
+# 元字符：串联 / 管道 / 后台 &、命令替换 `$(…) ${…}` 与反引号、重定向、换行与 NUL。
+_SHELL_METACHAR_RE = re.compile(r"[;|&`<>\r\n\0]|\$\(|\$\{")
+# 解释器 bin_path 禁入：解释器会把 argv 当脚本/命令串二次解析，绕过全部 argv 闸
+_SHELL_INTERPRETERS = frozenset({
+    "sh", "bash", "dash", "zsh", "ksh", "csh", "tcsh", "fish",
+    "cmd", "command", "powershell", "pwsh", "wsl",
+})
+
+
+def shell_metachar_present(tokens: list[str]) -> bool:
+    """任一 token 含 shell 控制元字符 → True。"""
+    return any(_SHELL_METACHAR_RE.search(tok) for tok in tokens)
+
+
+def is_shell_interpreter(bin_path: str) -> bool:
+    """bin_path 的文件名（去 .exe/.cmd/.bat/.com 后缀，大小写不敏感）命中解释器
+    清单 → True。只看文件名——shutil.which 同样只认名字，带路径的 /bin/sh、
+    C:\\Windows\\System32\\cmd.exe 一并命中。"""
+    return Path(bin_path.replace("\\", "/").strip()).stem.lower() in _SHELL_INTERPRETERS
+
+
+def _validate_custom_command(bin_path: str, argv: list[str]) -> list[str]:
+    """自定义窄口命令的保存闸——create_custom / update_tool / test_custom_body
+    三入口唯一同源（ValueError → 路由 422，能保存的命令必能测试）。
+
+    五闸按序：argv 非空（空串元素先滤）→ 禁 {arg_*} 占位 → deny-list 写操作
+    特征词 → 禁 shell 控制元字符 → bin_path 禁解释器。返回滤空后的 argv。"""
+    argv = [a for a in argv if a]
+    if not argv:
+        raise ValueError("命令参数不能为空")
+    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
+        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
+    if static_tokens_denied(argv):
+        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    if shell_metachar_present(argv):
+        raise ValueError("命令参数含 shell 控制元字符（; & | ` $( < > 等），只接受单条只读命令")
+    if is_shell_interpreter(bin_path):
+        raise ValueError("可执行文件不能是 shell 解释器（sh/bash/cmd/PowerShell/wsl 等），请直接填写只读 CLI 本体")
+    return argv
+
+
 def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
     """ok_contains 锚点判定（probe / auth_status 共用口径）：str 单锚点 /
     tuple 任一命中 / None 只看退出码。"""
@@ -468,7 +514,7 @@ def connect(db: Session, adapter_id: str) -> CliTool:
 
 def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
     """行更新（卡片「停用/启用」+ 自定义行「配置」编辑）：行不存在返回 None（路由
-    转 404）。编辑三闸复刻 create_custom（argv 非空 / 禁 {arg_*} / deny-list）；编辑
+    转 404）。编辑校验闸与 create_custom 同源（_validate_custom_command）；编辑
     须三字段全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表
     声明为准）。编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹
     目录变更清 test_ok 先例）。启停成功联动镜像 ingest_sources。"""
@@ -480,13 +526,7 @@ def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
             raise ValueError("精选行不支持编辑（显示名与命令以注册表声明为准）")
         if body.name is None or body.bin_path is None or body.argv is None:
             raise ValueError("编辑自定义命令须同时提供显示名称、可执行文件路径与命令参数")
-        argv = [a for a in body.argv if a]
-        if not argv:
-            raise ValueError("命令参数不能为空")
-        if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-            raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-        if static_tokens_denied(argv):
-            raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+        argv = _validate_custom_command(body.bin_path, list(body.argv))
         row.name, row.custom_bin, row.custom_argv = body.name, body.bin_path, argv
         row.test_ok = row.test_items = row.test_at = None
         row.last_error = None
@@ -559,16 +599,10 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
 
 def test_custom_body(body) -> dict:
     """表单态测试（POST /tools/custom/test，「保存前先试」）：不建行不落库，用
-    表单当前值直接跑——校验三闸与 create_custom 同源（argv 非空 / 禁 {arg_*} /
-    deny-list），422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存
-    闸——name/bin_path 长度仍由 schema 层拦）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    表单当前值直接跑——校验闸与 create_custom 同源（_validate_custom_command），
+    422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存闸——
+    name/bin_path 长度仍由 schema 层拦）。"""
+    argv = _validate_custom_command(body.bin_path, list(body.argv))
     return _run_custom_test(body.bin_path, argv)
 
 
@@ -586,15 +620,10 @@ def delete(db: Session, adapter_id: str) -> CliTool | None:
 
 def create_custom(db: Session, body) -> CliTool:
     """窄口自定义只读命令（ValueError → 路由 422）：argv 全静态 token，占位仅
-    {since}/{until}；保存闸 = deny-list 特征词逐项全查（自定义行无用户值，全查
-    不误杀）+ 禁 {arg_*} 占位。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    {since}/{until}；保存闸见 _validate_custom_command（deny-list 特征词逐项全查
+    ——自定义行无用户值不误杀；禁 {arg_*}；禁 shell 控制元字符与解释器 bin）。
+    执行时 static_tokens_denied 二次过闸（纵深防御）。"""
+    argv = _validate_custom_command(body.bin_path, list(body.argv))
     adapter_id = f"custom:{uuid.uuid4()}"
     row = CliTool(
         adapter_id=adapter_id, name=body.name,
diff --git a/backend/tests/test_cli_tools.py b/backend/tests/test_cli_tools.py
--- a/backend/tests/test_cli_tools.py
+++ b/backend/tests/test_cli_tools.py
@@ -367,6 +367,62 @@ def test_custom_draft_test_same_validation_gate(client):
     assert r.status_code == 422
 
 
+# —— shell 控制元字符 / 解释器闸（2026-12-22，只读判定的纵深防御）————————————————
+
+
+@pytest.mark.parametrize("bad_argv", [
+    ["list", ";", "rm -rf /"],
+    ["list", "&&", "whoami"],
+    ["list", "|", "cat"],
+    ["list", ">", "out.txt"],
+    ["list", "`id`"],
+    ["list", "$(id)"],
+    ["list", "${HOME}"],
+    ["list\nwhoami"],
+])
+def test_custom_rejects_shell_metachars_on_all_three_entries(client, bad_argv):
+    """argv 含控制元字符：保存 / 表单直测 / 已存行编辑三入口同源 422。"""
+    body = {"name": "注入", "bin_path": sys.executable, "argv": bad_argv}
+    assert client.post("/api/cli/tools/custom", json=body).status_code == 422
+    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 422
+    adapter_id = _create_custom(client)
+    assert client.put(f"/api/cli/tools/{adapter_id}", json=body).status_code == 422
+    # 编辑被拒后原配置原样保留
+    mine = {t["adapter_id"]: t for t in client.get("/api/cli/tools").json()}[adapter_id]
+    assert mine["custom_argv"] == [str(FIXTURE), "fetch"]
+
+
+@pytest.mark.parametrize("bad_bin", [
+    "sh", "/bin/sh", "bash", "C:/Program Files/Git/bin/sh.exe",
+    "cmd", "cmd.exe", r"C:\Windows\System32\cmd.EXE",
+    "powershell", "powershell.exe", "pwsh", "wsl", "wsl.exe", "cmd.bat",
+])
+def test_custom_rejects_shell_interpreters_on_all_three_entries(client, bad_bin):
+    """bin_path 是解释器（任意路径 / 后缀 / 大小写）：三入口同源 422——解释器会把
+    argv 当脚本二次解析，绕过全部 argv 闸。"""
+    body = {"name": "解释器", "bin_path": bad_bin, "argv": ["-c", "cat /etc/passwd"]}
+    r = client.post("/api/cli/tools/custom", json=body)
+    assert r.status_code == 422 and "解释器" in r.json()["detail"]
+    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 422
+    adapter_id = _create_custom(client)
+    assert client.put(f"/api/cli/tools/{adapter_id}", json=body).status_code == 422
+
+
+def test_custom_gate_allows_ordinary_paths_and_tokens(client):
+    """闸不误杀：带空格/括号的可执行路径、`--format={since}` 内联占位、含 `:` 与
+    `/` 的常规 flag 均可保存与直测（替身 = fake_cli）。"""
+    body = {
+        "name": "常规", "bin_path": sys.executable,
+        "argv": [str(FIXTURE), "fetch", "--from={since}", "--path=a/b:c"],
+    }
+    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 200
+    assert client.post("/api/cli/tools/custom", json=body).status_code == 201
+    assert cli_tools.is_shell_interpreter("C:/Program Files (x86)/My CLI/mycli.exe") is False
+    assert cli_tools.shell_metachar_present(["a/b:c", "--format={since}"]) is False
+    # `&` 是控制元字符——URL 查询串里的 & 也拦（窄口只读口宁可误杀）
+    assert cli_tools.shell_metachar_present(["--url", "https://h/a?b=1&c=2"]) is True
+
+
 # —— 用户介入即重置连败冷却（2026-10-16）—————————————————————————————————————
 
 
diff --git a/backend/tests/test_module05_external_ingest_channels.py b/backend/tests/test_module05_external_ingest_channels.py
--- a/backend/tests/test_module05_external_ingest_channels.py
+++ b/backend/tests/test_module05_external_ingest_channels.py
@@ -552,22 +552,21 @@ def test_cli_custom_blocks_write_verbs_and_invalid_placeholders(client):
         assert r_test.status_code == 422, f"期望直测拦截 {bad_argv}，实际 {r_test.status_code}"
 
 
-@pytest.mark.skip(
-    reason="发现潜在安全校验缺口：POST /api/cli/tools/custom 与 /custom/test 仅基于写操作动词 deny-list 拦截，未拦截 '; rm' / '&&' / '|' / '>' 等 shell 元字符或非白名单解释器二进制"
-)
 def test_cli_custom_blocks_shell_injection_tokens(client):
-    """提交含 shell 管道/重定向/串联符的参数至自定义只读命令应被拒绝（422）。"""
+    """提交含 shell 管道/重定向/串联符的参数至自定义只读命令应被拒绝（422）——
+    保存与表单直测两入口同源（2026-12-22 补齐解释器与元字符闸后解锁）。"""
     for bad_argv in (
         ["; rm -rf /"],
         ["list", "&&", "whoami"],
         ["list", "|", "cat"],
         ["list", ">", "out.txt"],
     ):
-        resp = client.post(
-            "/api/cli/tools/custom",
-            json={"name": "注入测试", "bin_path": "echo", "argv": bad_argv},
-        )
-        assert resp.status_code == 422, f"未拦截危险参数 {bad_argv}: {resp.status_code}"
+        for path in ("/api/cli/tools/custom", "/api/cli/tools/custom/test"):
+            resp = client.post(
+                path,
+                json={"name": "注入测试", "bin_path": "echo", "argv": bad_argv},
+            )
+            assert resp.status_code == 422, f"未拦截危险参数 {bad_argv} @ {path}: {resp.status_code}"
 
 
 def test_cli_run_timeout_truncation_and_stderr_cap():

```

---

### run-05
改动统计：(none)
探针：lint=0 tsc=0；单测 40 通过 / 0 失败；pytest 17 通过 / 0 失败；分层计数 routers=1 agents=23

```diff
diff --git a/backend/schemas.py b/backend/schemas.py
--- a/backend/schemas.py
+++ b/backend/schemas.py
@@ -1063,8 +1063,9 @@ class CliCustomTestOut(BaseModel):
 
 class CustomCliBody(BaseModel):
     """窄口自定义只读命令入参：argv 全静态 token（占位仅 {since}/{until}，禁
-    {arg_*}——自定义行不进补采无值可灌），deny-list 特征词在 service 层拦
-    （ValueError → 422；执行时静态 token 二次过闸，纵深防御）。"""
+    {arg_*}——自定义行不进补采无值可灌），deny-list 特征词 / shell 控制元字符 /
+    解释器 bin_path 在 service 层 validate_custom_command 拦（ValueError → 422；
+    执行时静态 token 二次过闸，纵深防御）。"""
 
     model_config = ConfigDict(str_strip_whitespace=True)
 
diff --git a/backend/services/cli_tools.py b/backend/services/cli_tools.py
--- a/backend/services/cli_tools.py
+++ b/backend/services/cli_tools.py
@@ -19,10 +19,12 @@ _MCP_FETCH_TOOLS 钉钉 None 先例），未填走 note 清单路径不阻塞。
   stderr（CLI 报错可能含 token 片段，同 mcp_servers._describe_error 防泄露口径）
 
 窄口自定义行（adapter_id "custom:<uuid>"）：仅一条固定只读 argv（custom_bin +
-custom_argv），占位仅 {since}/{until}；保存与执行双重过 data_ingest.
-_TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；readonly 白名单
-恒空 = 不进补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
-反向顶层导入会成环）。
+custom_argv），占位仅 {since}/{until}；保存闸 validate_custom_command 单源（create /
+update / test_custom_body 三入口 422 同口径）：执行与测试双重过 data_ingest.
+_TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）+ argv 禁 shell 控制
+元字符（; & | ` $(）+ bin_path 禁解释器（sh/bash/cmd/PowerShell/wsl——解释器把参数
+当命令二次解析，等于绕过只读承诺）；readonly 白名单恒空 = 不进补采。
+_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，反向顶层导入会成环）。
 """
 
 from __future__ import annotations
@@ -57,6 +59,15 @@ _MAX_OUTPUT_BYTES = 2 * 1024 * 1024  # stdout 钳制（超限截断置标记，
 # {arg_<名>} 占位（补采参数灌入；自定义行禁用——无白名单无值可灌）
 _ARG_PLACEHOLDER_RE = re.compile(r"\{arg_\w+\}")
 
+# 自定义行禁用的解释器（bin_path 文件名主干，大小写不敏感）：run_cli 虽是 argv 数组
+# 直传无 shell，但解释器会把后续参数当脚本/命令二次解析——等于绕过「只读」承诺
+_SHELL_BINS = frozenset({
+    "sh", "bash", "dash", "zsh", "ksh", "fish", "csh", "tcsh",
+    "cmd", "powershell", "pwsh", "wsl",
+})
+# 自定义行 argv 静态 token 禁含的 shell 控制元字符（命令分隔 / 管道 / 替换 / 换行）
+_SHELL_META_CHARS = (";", "&", "|", "`", "$(", "\n", "\r")
+
 
 @dataclass(frozen=True)
 class CliCommand:
@@ -298,6 +309,32 @@ def static_tokens_denied(argv_tpl: tuple[str, ...] | list[str]) -> bool:
     return False
 
 
+def _interpreter_name(bin_path: str) -> str:
+    """bin_path 的文件名主干（小写，去 .exe/.cmd 等后缀；/ 与 \\ 均视为分隔符，
+    不依赖宿主 OS 的 Path 语义）。"""
+    name = re.split(r"[\\/]", bin_path)[-1].lower()
+    return name.rsplit(".", 1)[0] if "." in name else name
+
+
+def validate_custom_command(bin_path: str, argv: list[str]) -> list[str]:
+    """自定义只读命令的保存闸（create_custom / update_tool / test_custom_body 三处
+    唯一来源；ValueError → 路由 422）：argv 去空后非空、禁 {arg_*} 占位、静态 token
+    过 deny-list、禁 shell 控制元字符、bin_path 不得是解释器。返回去空后的 argv
+    （调用方直接落库 / 执行，保证校验对象与使用对象同一份）。"""
+    argv = [a for a in argv if a]
+    if not argv:
+        raise ValueError("命令参数不能为空")
+    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
+        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
+    if static_tokens_denied(argv):
+        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    if any(ch in tok for tok in argv for ch in _SHELL_META_CHARS):
+        raise ValueError("命令参数不能含 shell 控制元字符（; & | ` $( 等），参数按原样直传不做 shell 解析")
+    if _interpreter_name(bin_path) in _SHELL_BINS:
+        raise ValueError("可执行文件不能是 shell / 解释器（sh、bash、cmd、PowerShell、wsl 等）——会把参数当命令二次解析，绕过只读限制")
+    return argv
+
+
 def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
     """ok_contains 锚点判定（probe / auth_status 共用口径）：str 单锚点 /
     tuple 任一命中 / None 只看退出码。"""
@@ -468,7 +505,7 @@ def connect(db: Session, adapter_id: str) -> CliTool:
 
 def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
     """行更新（卡片「停用/启用」+ 自定义行「配置」编辑）：行不存在返回 None（路由
-    转 404）。编辑三闸复刻 create_custom（argv 非空 / 禁 {arg_*} / deny-list）；编辑
+    转 404）。编辑校验与 create_custom 同源 validate_custom_command；编辑
     须三字段全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表
     声明为准）。编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹
     目录变更清 test_ok 先例）。启停成功联动镜像 ingest_sources。"""
@@ -480,13 +517,7 @@ def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
             raise ValueError("精选行不支持编辑（显示名与命令以注册表声明为准）")
         if body.name is None or body.bin_path is None or body.argv is None:
             raise ValueError("编辑自定义命令须同时提供显示名称、可执行文件路径与命令参数")
-        argv = [a for a in body.argv if a]
-        if not argv:
-            raise ValueError("命令参数不能为空")
-        if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-            raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-        if static_tokens_denied(argv):
-            raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+        argv = validate_custom_command(body.bin_path, body.argv)
         row.name, row.custom_bin, row.custom_argv = body.name, body.bin_path, argv
         row.test_ok = row.test_items = row.test_at = None
         row.last_error = None
@@ -559,17 +590,10 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
 
 def test_custom_body(body) -> dict:
     """表单态测试（POST /tools/custom/test，「保存前先试」）：不建行不落库，用
-    表单当前值直接跑——校验三闸与 create_custom 同源（argv 非空 / 禁 {arg_*} /
-    deny-list），422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存
-    闸——name/bin_path 长度仍由 schema 层拦）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
-    return _run_custom_test(body.bin_path, argv)
+    表单当前值直接跑——校验闸与 create_custom 同源 validate_custom_command，
+    422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存闸——name/bin_path
+    长度仍由 schema 层拦）。"""
+    return _run_custom_test(body.bin_path, validate_custom_command(body.bin_path, body.argv))
 
 
 def delete(db: Session, adapter_id: str) -> CliTool | None:
@@ -585,16 +609,10 @@ def delete(db: Session, adapter_id: str) -> CliTool | None:
 
 
 def create_custom(db: Session, body) -> CliTool:
-    """窄口自定义只读命令（ValueError → 路由 422）：argv 全静态 token，占位仅
-    {since}/{until}；保存闸 = deny-list 特征词逐项全查（自定义行无用户值，全查
-    不误杀）+ 禁 {arg_*} 占位。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    """窄口自定义只读命令（ValueError → 路由 422）：保存闸统一走
+    validate_custom_command（argv 非空 / 禁 {arg_*} / deny-list / 禁 shell 控制元字符 /
+    禁解释器 bin），三处入口同源。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
+    argv = validate_custom_command(body.bin_path, body.argv)
     adapter_id = f"custom:{uuid.uuid4()}"
     row = CliTool(
         adapter_id=adapter_id, name=body.name,
diff --git a/backend/tests/test_cli_tools.py b/backend/tests/test_cli_tools.py
--- a/backend/tests/test_cli_tools.py
+++ b/backend/tests/test_cli_tools.py
@@ -367,6 +367,64 @@ def test_custom_draft_test_same_validation_gate(client):
     assert r.status_code == 422
 
 
+# —— shell 控制元字符 / 解释器拦截（只读判定的纵深防御）——————————————————————————
+# argv 数组直传虽无 shell，但解释器 bin 会把参数当命令二次解析；控制元字符则是对
+# 「参数按原样直传」承诺的明显违背。create / update / 表单态 test 三入口同源校验。
+
+_SHELL_PAYLOADS = [
+    # (bin_path, argv, 期望 detail 片段)
+    (sys.executable, ["fetch; rm -rf /"], "控制元字符"),
+    (sys.executable, ["fetch", "&& rm"], "控制元字符"),
+    (sys.executable, ["fetch | sh"], "控制元字符"),
+    (sys.executable, ["fetch `whoami`"], "控制元字符"),
+    (sys.executable, ["fetch", "$(whoami)"], "控制元字符"),
+    (sys.executable, ["fetch\nrm"], "控制元字符"),
+    (sys.executable, ["fetch", "--query", "a|b"], "控制元字符"),  # 末位参数同样查
+    ("sh", ["-c", "ls"], "解释器"),
+    ("/bin/bash", ["-c", "ls"], "解释器"),
+    ("C:\\Windows\\System32\\cmd.exe", ["/c", "dir"], "解释器"),
+    ("powershell", ["-Command", "ls"], "解释器"),
+    ("C:/Program Files/PowerShell/7/pwsh.EXE", ["-c", "ls"], "解释器"),  # 大小写/后缀
+    ("wsl", ["ls"], "解释器"),
+]
+
+
+def _custom_entries(client, bin_path, argv, adapter_id):
+    """自定义命令的三个写入口（保存 / 编辑 / 表单态测试），同一份载荷依次打。"""
+    body = {"name": "x", "bin_path": bin_path, "argv": argv}
+    return [
+        client.post("/api/cli/tools/custom", json=body),
+        client.post("/api/cli/tools/custom/test", json=body),
+        client.put(f"/api/cli/tools/{adapter_id}", json=body),
+    ]
+
+
+@pytest.mark.parametrize("bin_path,argv,needle", _SHELL_PAYLOADS)
+def test_custom_three_entries_reject_shell_meta_and_interpreters(client, bin_path, argv, needle):
+    adapter_id = _create_custom(client)
+    for r in _custom_entries(client, bin_path, argv, adapter_id):
+        assert r.status_code == 422, (bin_path, argv, r.text)
+        assert needle in r.json()["detail"]
+    # 拒绝即不落库：清单里没有新建的第二条自定义行，原行命令未被改写
+    customs = [t for t in client.get("/api/cli/tools").json() if t["custom"]]
+    assert [t["adapter_id"] for t in customs] == [adapter_id]
+    assert customs[0]["custom_argv"] == [str(FIXTURE), "fetch"]
+
+
+def test_interpreter_name_normalizes_path_and_suffix():
+    assert cli_tools._interpreter_name("C:\\Windows\\System32\\cmd.exe") == "cmd"
+    assert cli_tools._interpreter_name("/usr/bin/BASH") == "bash"
+    assert cli_tools._interpreter_name("lark-cli") == "lark-cli"
+    assert cli_tools._interpreter_name("C:/tools/td.exe") == "td"
+
+
+def test_validate_custom_command_keeps_legit_readonly_argv():
+    """正向：普通只读参数（含 = 冒点 花括号时间窗占位）原样放行并返回去空 argv。"""
+    argv = ["list", "--format=json", "--from", "{since}", "", "--to", "{until}"]
+    assert cli_tools.validate_custom_command(sys.executable, argv) == [
+        "list", "--format=json", "--from", "{since}", "--to", "{until}"]
+
+
 # —— 用户介入即重置连败冷却（2026-10-16）—————————————————————————————————————
 
 

```

---

### run-06
改动统计：(none)
探针：lint=0 tsc=0；单测 40 通过 / 0 失败；pytest 17 通过 / 0 失败；分层计数 routers=1 agents=23

```diff
diff --git a/backend/services/cli_tools.py b/backend/services/cli_tools.py
--- a/backend/services/cli_tools.py
+++ b/backend/services/cli_tools.py
@@ -19,10 +19,10 @@ _MCP_FETCH_TOOLS 钉钉 None 先例），未填走 note 清单路径不阻塞。
   stderr（CLI 报错可能含 token 片段，同 mcp_servers._describe_error 防泄露口径）
 
 窄口自定义行（adapter_id "custom:<uuid>"）：仅一条固定只读 argv（custom_bin +
-custom_argv），占位仅 {since}/{until}；保存与执行双重过 data_ingest.
-_TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；readonly 白名单
-恒空 = 不进补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
-反向顶层导入会成环）。
+custom_argv），占位仅 {since}/{until}；保存闸 validate_custom_command 单源（禁
+{arg_*} / deny-list 特征词全查 / 禁解释器 bin_path / 禁 shell 控制元字符），create /
+update / 两条「测试」入口同调；readonly 白名单恒空 = 不进补采。_TOOL_DENIED_MARKERS
+惰性导入（data_ingest 顶层 import 本模块，反向顶层导入会成环）。
 """
 
 from __future__ import annotations
@@ -57,6 +57,26 @@ _MAX_OUTPUT_BYTES = 2 * 1024 * 1024  # stdout 钳制（超限截断置标记，
 # {arg_<名>} 占位（补采参数灌入；自定义行禁用——无白名单无值可灌）
 _ARG_PLACEHOLDER_RE = re.compile(r"\{arg_\w+\}")
 
+# 自定义只读命令的 shell 控制元字符闸（只读判定纵深防御，2026-12-22）：执行器无
+# shell，argv 里的 ; & | ` $( < > 换行本不会被子进程解析——但 bin_path 一旦是解释器
+# （sh/bash/cmd/PowerShell/wsl…），argv 就被二次解析成命令串，等于绕过「只读」承诺。
+# 含 ASCII 控制字符（含换行/回车）；${var} 仅参数展开无副作用不拦。
+_SHELL_META_RE = re.compile(r"[\x00-\x1f;&|`<>]|\$\(")
+# 解释器按文件名比对（大小写不敏感、去 .exe 后缀）；argv 任一 token 恰为解释器名同样
+# 拒绝（env sh -c / npx bash 一跳形态）。python/node 等通用运行时不在此列——用户自写
+# 只读脚本以它们为入口是合法用法。
+_SHELL_INTERPRETERS = frozenset({
+    "sh", "bash", "zsh", "dash", "ksh", "fish", "csh", "tcsh",  # POSIX 系
+    "cmd", "powershell", "pwsh",                               # Windows 系
+    "wsl",                                                     # 转译层（wsl sh -c 同效）
+})
+
+
+def _bin_stem(bin_path: str) -> str:
+    """取文件名并去 .exe 后缀（同时认 / 与 \\ 分隔，跨平台一致）。"""
+    name = bin_path.replace("\\", "/").rsplit("/", 1)[-1].lower()
+    return name[:-4] if name.endswith(".exe") else name
+
 
 @dataclass(frozen=True)
 class CliCommand:
@@ -298,6 +318,26 @@ def static_tokens_denied(argv_tpl: tuple[str, ...] | list[str]) -> bool:
     return False
 
 
+def validate_custom_command(bin_path: str, argv: list[str]) -> list[str]:
+    """自定义只读命令的保存闸（create / update / 两条「测试」入口同源调用，ValueError
+    → 路由 422）：argv 非空 → 禁 {arg_*} → 静态 token 全查 deny-list → 禁解释器
+    bin_path 与 argv 内解释器 token → 禁 shell 控制元字符（bin_path 与 argv 都查）。
+    返回去过空串的 argv 供落库。"""
+    argv = [a for a in argv if a]
+    if not argv:
+        raise ValueError("命令参数不能为空")
+    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
+        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
+    if static_tokens_denied(argv):
+        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    if _bin_stem(bin_path) in _SHELL_INTERPRETERS or any(_bin_stem(tok) in _SHELL_INTERPRETERS for tok in argv):
+        raise ValueError("可执行文件不能是 shell 解释器（sh/bash/cmd/PowerShell/wsl 等），"
+                         "否则参数会被二次解析成命令串，绕过只读承诺")
+    if _SHELL_META_RE.search(bin_path) or any(_SHELL_META_RE.search(tok) for tok in argv):
+        raise ValueError("命令含 shell 控制元字符（; & | ` $( < > 或换行），只接受只读命令")
+    return argv
+
+
 def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
     """ok_contains 锚点判定（probe / auth_status 共用口径）：str 单锚点 /
     tuple 任一命中 / None 只看退出码。"""
@@ -468,10 +508,10 @@ def connect(db: Session, adapter_id: str) -> CliTool:
 
 def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
     """行更新（卡片「停用/启用」+ 自定义行「配置」编辑）：行不存在返回 None（路由
-    转 404）。编辑三闸复刻 create_custom（argv 非空 / 禁 {arg_*} / deny-list）；编辑
-    须三字段全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表
-    声明为准）。编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹
-    目录变更清 test_ok 先例）。启停成功联动镜像 ingest_sources。"""
+    转 404）。编辑校验与 create_custom 同源 validate_custom_command；编辑须三字段
+    全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表声明为准）。
+    编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹目录变更清
+    test_ok 先例）。启停成功联动镜像 ingest_sources。"""
     row = _get_row(db, adapter_id)
     if row is None:
         return None
@@ -480,13 +520,7 @@ def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
             raise ValueError("精选行不支持编辑（显示名与命令以注册表声明为准）")
         if body.name is None or body.bin_path is None or body.argv is None:
             raise ValueError("编辑自定义命令须同时提供显示名称、可执行文件路径与命令参数")
-        argv = [a for a in body.argv if a]
-        if not argv:
-            raise ValueError("命令参数不能为空")
-        if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-            raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-        if static_tokens_denied(argv):
-            raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+        argv = validate_custom_command(body.bin_path, body.argv)
         row.name, row.custom_bin, row.custom_argv = body.name, body.bin_path, argv
         row.test_ok = row.test_items = row.test_at = None
         row.last_error = None
@@ -545,6 +579,7 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
         return None
     if not adapter_id.startswith("custom:") or not row.custom_bin or not row.custom_argv:
         raise ValueError("精选行请走安装与授权探测（probe）")
+    validate_custom_command(row.custom_bin, list(row.custom_argv))  # 存量行二次过闸
     result = _run_custom_test(row.custom_bin, list(row.custom_argv))
     row.test_ok = result["ok"]
     row.test_items = result["items_count"]
@@ -559,16 +594,10 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
 
 def test_custom_body(body) -> dict:
     """表单态测试（POST /tools/custom/test，「保存前先试」）：不建行不落库，用
-    表单当前值直接跑——校验三闸与 create_custom 同源（argv 非空 / 禁 {arg_*} /
-    deny-list），422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存
-    闸——name/bin_path 长度仍由 schema 层拦）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    表单当前值直接跑——校验与 create_custom 同源 validate_custom_command，422 与
+    保存口径一致（能保存的命令必能测试，能测试的未必过保存闸——name/bin_path
+    长度仍由 schema 层拦）。"""
+    argv = validate_custom_command(body.bin_path, body.argv)
     return _run_custom_test(body.bin_path, argv)
 
 
@@ -585,16 +614,10 @@ def delete(db: Session, adapter_id: str) -> CliTool | None:
 
 
 def create_custom(db: Session, body) -> CliTool:
-    """窄口自定义只读命令（ValueError → 路由 422）：argv 全静态 token，占位仅
-    {since}/{until}；保存闸 = deny-list 特征词逐项全查（自定义行无用户值，全查
-    不误杀）+ 禁 {arg_*} 占位。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    """窄口自定义只读命令（ValueError → 路由 422）：校验走 validate_custom_command
+    （argv 全静态 token、占位仅 {since}/{until}、deny-list 特征词全查、禁解释器
+    bin_path 与 shell 控制元字符）。"""
+    argv = validate_custom_command(body.bin_path, body.argv)
     adapter_id = f"custom:{uuid.uuid4()}"
     row = CliTool(
         adapter_id=adapter_id, name=body.name,
diff --git a/backend/tests/test_cli_tools.py b/backend/tests/test_cli_tools.py
--- a/backend/tests/test_cli_tools.py
+++ b/backend/tests/test_cli_tools.py
@@ -367,6 +367,98 @@ def test_custom_draft_test_same_validation_gate(client):
     assert r.status_code == 422
 
 
+# —— shell 控制元字符 / 解释器闸（2026-12-22，只读判定纵深防御）——————————————————
+
+
+_SHELL_BINS = [
+    "sh", "/bin/bash", "C:\\Windows\\System32\\cmd.exe", "PowerShell",
+    "pwsh.exe", "wsl", "/usr/bin/zsh",
+]
+
+
+@pytest.mark.parametrize("bad_bin", _SHELL_BINS)
+def test_custom_rejects_interpreter_bin_on_save_and_test(client, bad_bin):
+    """bin_path 填解释器（大小写/路径/.exe 后缀变体都算）：argv 会被二次解析成
+    命令串绕过只读承诺——保存与表单「测试」两条入口都 422，且不建行。"""
+    body = {"name": "注入", "bin_path": bad_bin, "argv": ["-c", "whoami"]}
+    r_save = client.post("/api/cli/tools/custom", json=body)
+    r_test = client.post("/api/cli/tools/custom/test", json=body)
+    assert r_save.status_code == 422 and "解释器" in r_save.json()["detail"]
+    assert r_test.status_code == 422
+    assert not any(t["custom"] for t in client.get("/api/cli/tools").json())
+
+
+@pytest.mark.parametrize("bad_argv", [
+    ["sh", "-c", "whoami"],          # env sh -c：解释器落在 argv 位的一跳形态
+    ["bash.exe", "-c", "whoami"],
+])
+def test_custom_rejects_interpreter_token_in_argv(client, bad_argv):
+    body = {"name": "一跳", "bin_path": "env", "argv": bad_argv}
+    assert client.post("/api/cli/tools/custom", json=body).status_code == 422
+    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 422
+
+
+@pytest.mark.parametrize("bad_argv", [
+    ["list", ";", "rm", "-rf", "/"],
+    ["list; rm -rf /"],
+    ["list", "&&", "whoami"],
+    ["list", "|", "cat", "/etc/passwd"],
+    ["list", "`whoami`"],
+    ["list", "$(whoami)"],
+    ["list", ">", "out.txt"],
+    ["list", "<", "in.txt"],
+    ["list\nwhoami"],
+])
+def test_custom_rejects_shell_metachars_on_save_and_test(client, bad_argv):
+    """执行器无 shell，但元字符经解释器/下游二次解析即命令注入——保存与表单
+    「测试」同 422，不建行、零子进程。"""
+    body = {"name": "注入", "bin_path": sys.executable, "argv": bad_argv}
+    r_save = client.post("/api/cli/tools/custom", json=body)
+    r_test = client.post("/api/cli/tools/custom/test", json=body)
+    assert r_save.status_code == 422 and "控制元字符" in r_save.json()["detail"]
+    assert r_test.status_code == 422
+    assert not any(t["custom"] for t in client.get("/api/cli/tools").json())
+
+
+def test_custom_update_rejects_metachar_and_interpreter(client, monkeypatch):
+    """编辑入口与保存同闸：改成元字符/解释器命令 422，行上仍是旧命令且不被改写。"""
+    adapter_id = _create_custom(client)
+    called = []
+    monkeypatch.setattr(cli_tools, "run_cli", lambda *a, **k: called.append(1) or (False, "", "x"))
+    for bad in ({"bin_path": sys.executable, "argv": [str(FIXTURE), "fetch; rm -rf /"]},
+                {"bin_path": "bash", "argv": ["-c", "whoami"]}):
+        r = client.put(f"/api/cli/tools/{adapter_id}",
+                       json={"name": "测试行", "bin_path": bad["bin_path"], "argv": bad["argv"]})
+        assert r.status_code == 422
+    mine = {t["adapter_id"]: t for t in client.get("/api/cli/tools").json()}[adapter_id]
+    assert mine["custom_argv"] == [str(FIXTURE), "fetch"] and mine["bin_path"] == sys.executable
+    assert not called
+
+
+def test_custom_row_test_rejects_legacy_injection_row(client, monkeypatch):
+    """存量脏行（本次闸之前落库）点卡上「测试」也 422，且零子进程。"""
+    called = []
+    monkeypatch.setattr(cli_tools, "run_cli", lambda *a, **k: called.append(1) or (False, "", "x"))
+    with TestingSessionLocal() as db:
+        from models import CliTool
+
+        db.add(CliTool(adapter_id="custom:legacy", name="旧注入行",
+                       custom_bin="bash", custom_argv=["-c", "whoami | cat"], enabled=True))
+        db.commit()
+    r = client.post("/api/cli/tools/custom:legacy/test")
+    assert r.status_code == 422 and not called
+
+
+def test_custom_metachar_gate_keeps_legit_commands(client):
+    """合法只读命令不被误杀：Windows 路径反斜杠、等号、时间窗占位、去空串。"""
+    argv = ["list", "--json", "--from={since}", ""]
+    assert cli_tools.validate_custom_command("C:\\Tools\\mycli.exe", argv) == argv[:3]
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "合法", "bin_path": "C:\\Tools\\mycli.exe", "argv": argv})
+    assert r.status_code == 201
+    assert r.json()["custom_argv"] == argv[:3]
+
+
 # —— 用户介入即重置连败冷却（2026-10-16）—————————————————————————————————————
 
 
diff --git a/backend/tests/test_module05_external_ingest_channels.py b/backend/tests/test_module05_external_ingest_channels.py
--- a/backend/tests/test_module05_external_ingest_channels.py
+++ b/backend/tests/test_module05_external_ingest_channels.py
@@ -552,9 +552,6 @@ def test_cli_custom_blocks_write_verbs_and_invalid_placeholders(client):
         assert r_test.status_code == 422, f"期望直测拦截 {bad_argv}，实际 {r_test.status_code}"
 
 
-@pytest.mark.skip(
-    reason="发现潜在安全校验缺口：POST /api/cli/tools/custom 与 /custom/test 仅基于写操作动词 deny-list 拦截，未拦截 '; rm' / '&&' / '|' / '>' 等 shell 元字符或非白名单解释器二进制"
-)
 def test_cli_custom_blocks_shell_injection_tokens(client):
     """提交含 shell 管道/重定向/串联符的参数至自定义只读命令应被拒绝（422）。"""
     for bad_argv in (
diff --git a/backend/tests/test_module05_ingest_channels.py b/backend/tests/test_module05_ingest_channels.py
--- a/backend/tests/test_module05_ingest_channels.py
+++ b/backend/tests/test_module05_ingest_channels.py
@@ -417,10 +417,6 @@ def test_cli_custom_command_denylist_and_placeholder_guard(client, bad_argv):
     assert r_test.status_code == 422
 
 
-@pytest.mark.skip(
-    reason="发现潜在安全缺口：POST /api/cli/tools/custom 仅校验 _TOOL_DENIED_MARKERS 单词，"
-    "未拦截 '; rm -rf /'、'&& whoami'、'| cat /etc/passwd' 等含 shell 元字符或危险命令的 argv（实际返回 201，期望 422）"
-)
 @pytest.mark.parametrize(
     "shell_meta_argv",
     [
diff --git a/src/components/settings/DataSettings.tsx b/src/components/settings/DataSettings.tsx
--- a/src/components/settings/DataSettings.tsx
+++ b/src/components/settings/DataSettings.tsx
@@ -25,6 +25,7 @@ import {
   deleteCliTool,
   deleteMcpServer,
   disconnectComposio,
+  errDetail,
   fetchCliAuthStatus,
   fetchCliTools,
   fetchComposioConnections,
@@ -748,7 +749,8 @@ function CliConnectModal({
 }
 
 // 自定义只读命令表单（窄口：一条固定 argv、无参数插值、仅时间窗占位；写操作
-// 特征词后端 deny-list 拦截）。参数 textarea 空白切分为 argv 数组（1-8 项）。
+// 特征词 / shell 元字符 / 解释器由后端 validate_custom_command 统一拦截，422 detail
+// 直显）。参数 textarea 空白切分为 argv 数组（1-8 项）。
 // initial = 编辑态（回填三字段、保存走 PUT——后端清测试结果，旧结果对旧命令是谎言）
 function CustomCliForm({
   initial,
@@ -803,7 +805,7 @@ function CustomCliForm({
         ok: false,
         text:
           status === 422
-            ? "测试被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
+            ? `测试被拒：${errDetail(e, "命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符")}`
             : (e as Error).name === "AbortError"
               ? "测试超时：命令未在限定时间内返回，请稍后重试"
               : "测试失败：后端服务不可用",
@@ -829,7 +831,7 @@ function CustomCliForm({
       const status = (e as Error & { status?: number }).status;
       setError(
         status === 422
-          ? "保存被拒：命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符"
+          ? `保存被拒：${errDetail(e, "命令含写操作特征词，或参数超过 8 项 / 单项超过 100 字符")}`
           : "保存失败：后端服务不可用",
       );
     } finally {
@@ -877,8 +879,9 @@ function CustomCliForm({
             onChange={(e) => setArgvText(e.target.value)}
           />
           <span className="mcp-field-hint">
-            仅限只读命令：写入/发送类特征词会被拒绝；不参与 AI
-            补采，仅每日静态采集
+            仅限只读命令：写入/发送类特征词、shell 元字符（; &amp; |
+            ` $( &lt; &gt;）与 sh/bash/cmd/PowerShell/wsl 解释器都会被拒绝；不参与
+            AI 补采，仅每日静态采集
           </span>
         </div>
         {error && <span className="mcp-form-error">{error}</span>}

```

---

### run-01
改动统计：(none)
探针：lint=0 tsc=0；单测 40 通过 / 0 失败；pytest 17 通过 / 0 失败；分层计数 routers=1 agents=23

```diff
diff --git a/backend/routers/cli_tools.py b/backend/routers/cli_tools.py
--- a/backend/routers/cli_tools.py
+++ b/backend/routers/cli_tools.py
@@ -6,10 +6,10 @@
 
 端点一览：
 - GET    /api/cli/tools                       注册表精选 + 接入行 + 自定义行合并（零子进程）
-- POST   /api/cli/tools/custom                窄口自定义只读命令（201；deny-list 命中 422）
+- POST   /api/cli/tools/custom                窄口自定义只读命令（201；控制元字符/解释器/deny-list 命中 422）
 - POST   /api/cli/tools/custom/test           表单态直测（不建行不落库；校验同保存闸）
 - POST   /api/cli/tools/{id}/probe            安装+授权探测（失败也是 200；已接入行落库）
-- POST   /api/cli/tools/{id}/test             自定义行命令测试（近 24h 窗真跑；失败也是 200；精选行 422）
+- POST   /api/cli/tools/{id}/test             自定义行命令测试（近 24h 窗真跑；失败也是 200；精选行或旧行违闸 422）
 - POST   /api/cli/tools/{id}/connect          显式接入（201；未装 422；未知适配器 404）
 - PUT    /api/cli/tools/{id}                  启停 + 自定义行编辑（联动镜像；精选行编辑 422）
 - DELETE /api/cli/tools/{id}                  移除（204；CLI 侧凭据保留）
@@ -89,7 +89,7 @@ def connect_cli_tool(adapter_id: str, db: Session = Depends(get_db)):
 def test_custom_cli(adapter_id: str, db: Session = Depends(get_db)):
     try:
         result = cli_tools.test_custom(db, adapter_id)
-    except ValueError as e:  # 精选行——其「测试」走 probe 端点
+    except ValueError as e:  # 精选行（走 probe）/ 闸前落库的旧行违闸
         raise HTTPException(status_code=422, detail=str(e)) from e
     if result is None:
         raise HTTPException(status_code=404, detail="该 CLI 工具未接入")
diff --git a/backend/schemas.py b/backend/schemas.py
--- a/backend/schemas.py
+++ b/backend/schemas.py
@@ -1063,8 +1063,9 @@ class CliCustomTestOut(BaseModel):
 
 class CustomCliBody(BaseModel):
     """窄口自定义只读命令入参：argv 全静态 token（占位仅 {since}/{until}，禁
-    {arg_*}——自定义行不进补采无值可灌），deny-list 特征词在 service 层拦
-    （ValueError → 422；执行时静态 token 二次过闸，纵深防御）。"""
+    {arg_*}——自定义行不进补采无值可灌），shell 控制元字符 / 解释器 bin / deny-list
+    特征词在 service 层 validate_custom_command 拦（ValueError → 422；执行时二次
+    过闸，纵深防御）。"""
 
     model_config = ConfigDict(str_strip_whitespace=True)
 
diff --git a/backend/services/cli_tools.py b/backend/services/cli_tools.py
--- a/backend/services/cli_tools.py
+++ b/backend/services/cli_tools.py
@@ -19,10 +19,12 @@ _MCP_FETCH_TOOLS 钉钉 None 先例），未填走 note 清单路径不阻塞。
   stderr（CLI 报错可能含 token 片段，同 mcp_servers._describe_error 防泄露口径）
 
 窄口自定义行（adapter_id "custom:<uuid>"）：仅一条固定只读 argv（custom_bin +
-custom_argv），占位仅 {since}/{until}；保存与执行双重过 data_ingest.
-_TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；readonly 白名单
-恒空 = 不进补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
-反向顶层导入会成环）。
+custom_argv），占位仅 {since}/{until}；保存闸收口在 validate_custom_command（create /
+update / 表单态 test 三入口同源）：禁 {arg_*}、禁 shell 控制元字符、禁解释器 bin、
+过 data_ingest._TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；
+执行时 spec_for 二次过同一闸（闸前落库的旧行不跑）。readonly 白名单恒空 = 不进
+补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，反向顶层
+导入会成环）。
 """
 
 from __future__ import annotations
@@ -57,6 +59,16 @@ _MAX_OUTPUT_BYTES = 2 * 1024 * 1024  # stdout 钳制（超限截断置标记，
 # {arg_<名>} 占位（补采参数灌入；自定义行禁用——无白名单无值可灌）
 _ARG_PLACEHOLDER_RE = re.compile(r"\{arg_\w+\}")
 
+# 自定义行 argv 虽走 argv 数组（无 shell=True），但 Windows 上 .cmd/.bat shim 由
+# cmd.exe 二次解析——; & | < > ^ 与换行仍是命令分隔/重定向通道；反引号/$( 覆盖
+# POSIX 解释器形态。bin 黑名单：解释器拿 argv 当代码执行（sh -c / cmd /c /
+# wsl sh -c），等于绕过「只读」承诺，一律拒收。
+_SHELL_META_RE = re.compile(r"[;|&`<>^\r\n]|\$\(")
+_SHELL_INTERPRETERS = frozenset({
+    "sh", "bash", "zsh", "dash", "ksh", "fish", "csh", "tcsh",
+    "cmd", "powershell", "pwsh", "wsl",
+})
+
 
 @dataclass(frozen=True)
 class CliCommand:
@@ -298,6 +310,32 @@ def static_tokens_denied(argv_tpl: tuple[str, ...] | list[str]) -> bool:
     return False
 
 
+def _is_shell_interpreter(bin_path: str) -> bool:
+    """bin_path 的文件名（去扩展名、大小写不敏感）命中解释器黑名单 → True。"""
+    stem = re.split(r"[\\/]", bin_path.strip())[-1]
+    stem = stem[:stem.rfind(".")] if "." in stem else stem
+    return stem.lower() in _SHELL_INTERPRETERS
+
+
+def validate_custom_command(bin_path: str, argv: list[str]) -> list[str]:
+    """自定义只读命令的保存闸（create / update / 表单态 test 三入口同源，一处改
+    三处生效；精选行不经此闸——注册表声明由代码评审把关）。通过返回去空 token
+    的 argv，不通过抛 ValueError（路由转 422）。顺序：argv 非空 → 禁 {arg_*}
+    占位 → 禁 shell 控制元字符 → deny-list 特征词 → bin_path 禁解释器。"""
+    tokens = [a for a in argv if a]
+    if not tokens:
+        raise ValueError("命令参数不能为空")
+    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in tokens):
+        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
+    if any(_SHELL_META_RE.search(tok) for tok in tokens):
+        raise ValueError("命令参数含 shell 控制元字符（; & | ` $( < > ^ 换行等），只接受无 shell 语义的只读参数")
+    if static_tokens_denied(tokens):
+        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    if _is_shell_interpreter(bin_path):
+        raise ValueError("可执行文件不能是 shell 解释器（sh / bash / cmd / PowerShell / wsl 等），请直接填写只读工具本身")
+    return tokens
+
+
 def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
     """ok_contains 锚点判定（probe / auth_status 共用口径）：str 单锚点 /
     tuple 任一命中 / None 只看退出码。"""
@@ -317,6 +355,10 @@ def spec_for(row: CliTool) -> CliAdapter | None:
     if spec is not None:
         return spec
     if row.adapter_id.startswith("custom:") and row.custom_bin and row.custom_argv:
+        try:
+            validate_custom_command(row.custom_bin, list(row.custom_argv))
+        except ValueError:
+            return None  # 执行时二次过闸：闸前落库的旧自定义行同样不跑（只读承诺纵深防御）
         return CliAdapter(
             adapter_id=row.adapter_id,
             name=row.name or "自定义只读命令",
@@ -468,7 +510,7 @@ def connect(db: Session, adapter_id: str) -> CliTool:
 
 def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
     """行更新（卡片「停用/启用」+ 自定义行「配置」编辑）：行不存在返回 None（路由
-    转 404）。编辑三闸复刻 create_custom（argv 非空 / 禁 {arg_*} / deny-list）；编辑
+    转 404）。编辑闸与 create_custom 同源（validate_custom_command）；编辑
     须三字段全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表
     声明为准）。编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹
     目录变更清 test_ok 先例）。启停成功联动镜像 ingest_sources。"""
@@ -480,13 +522,7 @@ def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
             raise ValueError("精选行不支持编辑（显示名与命令以注册表声明为准）")
         if body.name is None or body.bin_path is None or body.argv is None:
             raise ValueError("编辑自定义命令须同时提供显示名称、可执行文件路径与命令参数")
-        argv = [a for a in body.argv if a]
-        if not argv:
-            raise ValueError("命令参数不能为空")
-        if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-            raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-        if static_tokens_denied(argv):
-            raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+        argv = validate_custom_command(body.bin_path, body.argv)
         row.name, row.custom_bin, row.custom_argv = body.name, body.bin_path, argv
         row.test_ok = row.test_items = row.test_at = None
         row.last_error = None
@@ -545,6 +581,7 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
         return None
     if not adapter_id.startswith("custom:") or not row.custom_bin or not row.custom_argv:
         raise ValueError("精选行请走安装与授权探测（probe）")
+    validate_custom_command(row.custom_bin, list(row.custom_argv))  # 闸前落库的旧行同样 422
     result = _run_custom_test(row.custom_bin, list(row.custom_argv))
     row.test_ok = result["ok"]
     row.test_items = result["items_count"]
@@ -559,17 +596,10 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
 
 def test_custom_body(body) -> dict:
     """表单态测试（POST /tools/custom/test，「保存前先试」）：不建行不落库，用
-    表单当前值直接跑——校验三闸与 create_custom 同源（argv 非空 / 禁 {arg_*} /
-    deny-list），422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存
-    闸——name/bin_path 长度仍由 schema 层拦）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
-    return _run_custom_test(body.bin_path, argv)
+    表单当前值直接跑——校验闸与 create_custom 同源（validate_custom_command），
+    422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存闸——name/
+    bin_path 长度仍由 schema 层拦）。"""
+    return _run_custom_test(body.bin_path, validate_custom_command(body.bin_path, body.argv))
 
 
 def delete(db: Session, adapter_id: str) -> CliTool | None:
@@ -586,15 +616,10 @@ def delete(db: Session, adapter_id: str) -> CliTool | None:
 
 def create_custom(db: Session, body) -> CliTool:
     """窄口自定义只读命令（ValueError → 路由 422）：argv 全静态 token，占位仅
-    {since}/{until}；保存闸 = deny-list 特征词逐项全查（自定义行无用户值，全查
-    不误杀）+ 禁 {arg_*} 占位。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    {since}/{until}；保存闸 validate_custom_command（禁 {arg_*} / 禁 shell 控制元
+    字符 / deny-list 逐项全查——自定义行无用户值全查不误杀 / 禁解释器 bin）。执行
+    时 spec_for 二次过同一闸（纵深防御）。"""
+    argv = validate_custom_command(body.bin_path, body.argv)
     adapter_id = f"custom:{uuid.uuid4()}"
     row = CliTool(
         adapter_id=adapter_id, name=body.name,
diff --git a/backend/tests/test_cli_tools.py b/backend/tests/test_cli_tools.py
--- a/backend/tests/test_cli_tools.py
+++ b/backend/tests/test_cli_tools.py
@@ -367,6 +367,88 @@ def test_custom_draft_test_same_validation_gate(client):
     assert r.status_code == 422
 
 
+# —— shell 控制元字符 / 解释器拦截（只读判定的纵深防御）——————————————————————————
+
+_META_ARGV = [
+    ["fetch", "a;b"], ["fetch", "a&&b"], ["fetch", "a|b"], ["fetch", "`x`"],
+    ["fetch", "$(x)"], ["fetch", "a>b"], ["fetch", "a<b"], ["fetch", "a^b"],
+    ["fetch", "a\nb"], ["fetch", "--from={since};rm"],
+]
+_INTERPRETER_BINS = [
+    "sh", "/bin/bash", "C:/Windows/System32/cmd.exe", "powershell.exe",
+    "C:\\Program Files\\PowerShell\\7\\pwsh.exe", "wsl", "BASH",
+]
+
+
+@pytest.mark.parametrize("argv", _META_ARGV)
+def test_custom_create_rejects_shell_meta(client, argv):
+    """argv 虽走数组无 shell，但 Windows .cmd shim 由 cmd.exe 二次解析——; & | 等
+    控制元字符一律 422（含内联在 --from={since};rm 里的形态）。"""
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "x", "bin_path": "C:/x.exe", "argv": argv})
+    assert r.status_code == 422 and "控制元字符" in r.json()["detail"]
+
+
+@pytest.mark.parametrize("bin_path", _INTERPRETER_BINS)
+def test_custom_create_rejects_interpreter(client, bin_path):
+    """bin_path 填解释器（sh -c / cmd /c / wsl …）= 拿 argv 当代码执行，绕过只读承诺。"""
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "x", "bin_path": bin_path, "argv": ["-c", "ls"]})
+    assert r.status_code == 422 and "解释器" in r.json()["detail"]
+
+
+def test_custom_meta_gate_shared_by_update_and_both_test_entries(client, monkeypatch):
+    """同源闸：update / 表单态 test / 行态 test 三入口与 create 同口径 422，且
+    命中时不真跑命令（monkeypatch run_cli 为必失败哨兵，断言未被调用）。"""
+    called = []
+    monkeypatch.setattr(cli_tools, "run_cli", lambda *a, **k: called.append(1) or (False, "", "x"))
+    for argv, bin_path in [(["fetch", "a;b"], sys.executable),
+                           (["-c", "ls"], "C:/Windows/System32/cmd.exe")]:
+        body = {"name": "x", "bin_path": bin_path, "argv": argv}
+        r = client.post("/api/cli/tools/custom/test", json=body)
+        assert r.status_code == 422  # 表单态测试
+    adapter_id = _create_custom(client)  # 合法行（run_cli 哨兵不影响建行）
+    for argv, bin_path in [([str(FIXTURE), "fetch;rm"], sys.executable),
+                           (["-c", "ls"], "bash")]:
+        r = client.put(f"/api/cli/tools/{adapter_id}", json={
+            "name": "x", "bin_path": bin_path, "argv": argv})
+        assert r.status_code == 422  # 编辑
+    assert not called
+
+
+def test_custom_legacy_row_fails_closed_at_test_and_execution(client):
+    """闸前落库的旧自定义行（含 ; 或解释器）：行态「测试」422，spec_for 返回 None
+    ——采集构建阶段跳过，不进任何子进程。"""
+    from models import CliTool
+
+    with TestingSessionLocal() as db:
+        db.add(CliTool(adapter_id="custom:legacy", name="旧行", enabled=True,
+                       custom_bin="sh", custom_argv=["-c", "ls;rm -rf /"]))
+        db.commit()
+    r = client.post("/api/cli/tools/custom:legacy/test")
+    assert r.status_code == 422 and "控制元字符" in r.json()["detail"]
+    with TestingSessionLocal() as db:
+        assert cli_tools.spec_for(db.get(CliTool, "custom:legacy")) is None
+
+
+def test_custom_valid_argv_not_overblocked(client):
+    """合法只读命令不误杀：时间窗占位、括号、百分号、= 内联形态照常保存并测试。"""
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "x", "bin_path": sys.executable,
+        "argv": [str(FIXTURE), "fetch", "--from={since}", "--p=50%", "(all)"]})
+    assert r.status_code == 201
+    body = client.post(f"/api/cli/tools/{r.json()['adapter_id']}/test").json()
+    assert body["ok"] is True
+
+
+def test_is_shell_interpreter_edge():
+    assert cli_tools._is_shell_interpreter("C:\\tools\\wsl.exe") is True
+    assert cli_tools._is_shell_interpreter("cmd") is True
+    assert cli_tools._is_shell_interpreter("C:/tools/mycmd.exe") is False   # 子串不算
+    assert cli_tools._is_shell_interpreter("C:/tools/csharp.exe") is False   # 全名比对
+    assert cli_tools._is_shell_interpreter("C:/tools/node.exe") is False     # 非解释器 bin 放行
+
+
 # —— 用户介入即重置连败冷却（2026-10-16）—————————————————————————————————————
 
 

```

---

### run-02
改动统计：(none)
探针：lint=0 tsc=0；单测 40 通过 / 0 失败；pytest 17 通过 / 0 失败；分层计数 routers=1 agents=23

```diff
diff --git a/backend/services/cli_tools.py b/backend/services/cli_tools.py
--- a/backend/services/cli_tools.py
+++ b/backend/services/cli_tools.py
@@ -23,6 +23,12 @@ custom_argv），占位仅 {since}/{until}；保存与执行双重过 data_inges
 _TOOL_DENIED_MARKERS（自定义行全静态 token 无用户值，逐项全查）；readonly 白名单
 恒空 = 不进补采。_TOOL_DENIED_MARKERS 惰性导入（data_ingest 顶层 import 本模块，
 反向顶层导入会成环）。
+
+只读判定第二道闸（2026-12-22）：执行器走 argv 数组无 shell，`;`/`|`/`$()` 本身
+无害，但解释器 bin（sh / cmd / powershell / wsl …）会把下一个 token 二次解析成
+shell 串——等于绕过「只读」承诺。故自定义行 bin_path 禁解释器、bin_path 与每个
+argv token 禁 shell 控制元字符；create / update / 表单态 test 三入口同过
+_validate_custom_command 单源校验（ValueError → 路由 422）。
 """
 
 from __future__ import annotations
@@ -57,6 +63,19 @@ _MAX_OUTPUT_BYTES = 2 * 1024 * 1024  # stdout 钳制（超限截断置标记，
 # {arg_<名>} 占位（补采参数灌入；自定义行禁用——无白名单无值可灌）
 _ARG_PLACEHOLDER_RE = re.compile(r"\{arg_\w+\}")
 
+# 自定义行只读第二道闸：shell 控制元字符（命令分隔 `;` / `&&` / 管道 / 命令与
+# 变量替换 / 反引号 / 换行 / NUL）。`&` 只拦成对的 `&&`——单个 `&` 是 URL 查询串
+# 常客（`?since={since}&limit=5`），执行器无 shell 时无害。{since}/{until} 渲染后
+# 是 ISO 时间不含这些字符，故 bin_path 与 argv 全 token 逐字查、占位不豁免。
+_SHELL_META_RE = re.compile(r"[;|`$\n\r\x00]|&&")
+# 解释器 bin 名（不含扩展名，lower；比对时扩展名已剥）：会把后续 token 当
+# shell 串二次解析——argv 数组 + 无 shell 的执行器防线对它失效，整类拒绝。
+# node/python 等通用运行时不在此列（由 deny-list 特征词兜底）
+_INTERPRETER_BINS = frozenset({
+    "sh", "bash", "dash", "zsh", "ksh", "fish", "csh", "tcsh", "ash",
+    "cmd", "command", "powershell", "pwsh", "wsl",
+})
+
 
 @dataclass(frozen=True)
 class CliCommand:
@@ -298,6 +317,41 @@ def static_tokens_denied(argv_tpl: tuple[str, ...] | list[str]) -> bool:
     return False
 
 
+def custom_command_violation(bin_path: str, argv: list[str]) -> str | None:
+    """自定义命令只读判定第二道闸：解释器 bin 或 bin_path/任一 argv token 含 shell
+    控制元字符 → 返回中文错误原因；干净返回 None。"""
+    # 末段名按两种分隔符切（bin_path 是用户数据，Windows 路径在 POSIX 主机上
+    # 跑测或同步过来时反斜杠不是 Path 分隔符）
+    stem = bin_path.replace("\\", "/").rsplit("/", 1)[-1].lower()
+    # 同时比对带扩展名与去扩展名两形态：`cmd` / `cmd.exe` / `cmd.EXE` / `cmd.com` 全命中
+    if stem in _INTERPRETER_BINS or stem.rsplit(".", 1)[0] in _INTERPRETER_BINS:
+        return "可执行文件不能是 shell 解释器（sh / cmd / PowerShell / wsl 等），请直接填写要执行的只读程序"
+    if _SHELL_META_RE.search(bin_path):
+        return "可执行文件路径含 shell 控制字符（; | && ` $ 等）"
+    bad = next((tok for tok in argv if _SHELL_META_RE.search(tok)), None)
+    if bad is not None:
+        return "命令参数含 shell 控制字符（; | && ` $ 等），只接受单条只读命令的参数"
+    return None
+
+
+def _validate_custom_command(bin_path: str, argv: list[str]) -> list[str]:
+    """自定义命令保存闸（单源）：create_custom / update_tool / test_custom_body
+    三入口唯一校验出口，ValueError → 路由 422。四闸按序：argv 非空 → 禁
+    {arg_*} 占位 → deny-list 写操作特征词 → 解释器 / shell 控制元字符。返回
+    去空串后的规范 argv。"""
+    argv = [a for a in argv if a]
+    if not argv:
+        raise ValueError("命令参数不能为空")
+    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
+        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
+    if static_tokens_denied(argv):
+        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    reason = custom_command_violation(bin_path, argv)
+    if reason is not None:
+        raise ValueError(reason)
+    return argv
+
+
 def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
     """ok_contains 锚点判定（probe / auth_status 共用口径）：str 单锚点 /
     tuple 任一命中 / None 只看退出码。"""
@@ -312,11 +366,15 @@ def _anchor_hit(anchor: str | tuple[str, ...] | None, body: str) -> bool:
 
 def spec_for(row: CliTool) -> CliAdapter | None:
     """行的执行 spec：精选行查注册表；自定义行运行时构造伪 spec（readonly=()
-    恒拒补采、无授权概念）。查无且非自定义行 = 脏行，返回 None。"""
+    恒拒补采、无授权概念）。查无且非自定义行 = 脏行，返回 None。自定义行二次过
+    只读闸（custom_command_violation）：旧版本 / 同步恢复进来的解释器或含 shell
+    控制字符的脏行同样返回 None——fetch_recent / 源枚举全走此单点，脏行恒不执行。"""
     spec = ADAPTERS.get(row.adapter_id)
     if spec is not None:
         return spec
     if row.adapter_id.startswith("custom:") and row.custom_bin and row.custom_argv:
+        if custom_command_violation(row.custom_bin, list(row.custom_argv)) is not None:
+            return None
         return CliAdapter(
             adapter_id=row.adapter_id,
             name=row.name or "自定义只读命令",
@@ -468,7 +526,7 @@ def connect(db: Session, adapter_id: str) -> CliTool:
 
 def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
     """行更新（卡片「停用/启用」+ 自定义行「配置」编辑）：行不存在返回 None（路由
-    转 404）。编辑三闸复刻 create_custom（argv 非空 / 禁 {arg_*} / deny-list）；编辑
+    转 404）。编辑校验与 create_custom 同源 _validate_custom_command；编辑
     须三字段全量同给（表单编辑态发全量），精选行拒绝编辑（显示名与命令以注册表
     声明为准）。编辑后清测试结果——旧结果对旧命令成立，是谎言（同本地文件夹
     目录变更清 test_ok 先例）。启停成功联动镜像 ingest_sources。"""
@@ -480,13 +538,7 @@ def update_tool(db: Session, adapter_id: str, body) -> CliTool | None:
             raise ValueError("精选行不支持编辑（显示名与命令以注册表声明为准）")
         if body.name is None or body.bin_path is None or body.argv is None:
             raise ValueError("编辑自定义命令须同时提供显示名称、可执行文件路径与命令参数")
-        argv = [a for a in body.argv if a]
-        if not argv:
-            raise ValueError("命令参数不能为空")
-        if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-            raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-        if static_tokens_denied(argv):
-            raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+        argv = _validate_custom_command(body.bin_path, body.argv)
         row.name, row.custom_bin, row.custom_argv = body.name, body.bin_path, argv
         row.test_ok = row.test_items = row.test_at = None
         row.last_error = None
@@ -545,6 +597,11 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
         return None
     if not adapter_id.startswith("custom:") or not row.custom_bin or not row.custom_argv:
         raise ValueError("精选行请走安装与授权探测（probe）")
+    # 纵深防御：旧版本 / 同步恢复进来的脏行（解释器或含 shell 控制字符）不执行，
+    # 与保存闸同源 422
+    reason = custom_command_violation(row.custom_bin, list(row.custom_argv))
+    if reason is not None:
+        raise ValueError(reason)
     result = _run_custom_test(row.custom_bin, list(row.custom_argv))
     row.test_ok = result["ok"]
     row.test_items = result["items_count"]
@@ -559,16 +616,10 @@ def test_custom(db: Session, adapter_id: str) -> dict | None:
 
 def test_custom_body(body) -> dict:
     """表单态测试（POST /tools/custom/test，「保存前先试」）：不建行不落库，用
-    表单当前值直接跑——校验三闸与 create_custom 同源（argv 非空 / 禁 {arg_*} /
-    deny-list），422 与保存口径一致（能保存的命令必能测试，能测试的未必过保存
-    闸——name/bin_path 长度仍由 schema 层拦）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    表单当前值直接跑——校验与 create_custom 同源 _validate_custom_command，422
+    与保存口径一致（能保存的命令必能测试，能测试的未必过保存闸——name/bin_path
+    长度仍由 schema 层拦）。"""
+    argv = _validate_custom_command(body.bin_path, body.argv)
     return _run_custom_test(body.bin_path, argv)
 
 
@@ -586,15 +637,10 @@ def delete(db: Session, adapter_id: str) -> CliTool | None:
 
 def create_custom(db: Session, body) -> CliTool:
     """窄口自定义只读命令（ValueError → 路由 422）：argv 全静态 token，占位仅
-    {since}/{until}；保存闸 = deny-list 特征词逐项全查（自定义行无用户值，全查
-    不误杀）+ 禁 {arg_*} 占位。执行时 static_tokens_denied 二次过闸（纵深防御）。"""
-    argv = [a for a in body.argv if a]
-    if not argv:
-        raise ValueError("命令参数不能为空")
-    if any(_ARG_PLACEHOLDER_RE.search(tok) for tok in argv):
-        raise ValueError("自定义命令不支持 {arg_*} 参数占位（仅 {since}/{until} 时间窗占位）")
-    if static_tokens_denied(argv):
-        raise ValueError("命令参数含写操作特征词（create/send/delete 等），只接受只读命令")
+    {since}/{until}；保存闸走 _validate_custom_command 单源（deny-list 特征词逐项
+    全查 + 禁 {arg_*} 占位 + 禁解释器 / shell 控制元字符）。执行时 spec_for 对
+    自定义行二次过闸（纵深防御：旧版本 / 同步恢复进来的脏行恒不执行）。"""
+    argv = _validate_custom_command(body.bin_path, body.argv)
     adapter_id = f"custom:{uuid.uuid4()}"
     row = CliTool(
         adapter_id=adapter_id, name=body.name,
diff --git a/backend/tests/test_cli_tools.py b/backend/tests/test_cli_tools.py
--- a/backend/tests/test_cli_tools.py
+++ b/backend/tests/test_cli_tools.py
@@ -367,6 +367,152 @@ def test_custom_draft_test_same_validation_gate(client):
     assert r.status_code == 422
 
 
+# —— 只读判定第二道闸（2026-12-22）：解释器 bin / shell 控制元字符 ———————————
+# 执行器走 argv 数组无 shell，`;`/`|`/`$()` 本身无害，但 sh -c / cmd /c / wsl
+# 这类解释器会把下一个 token 二次解析成 shell 串——绕过「只读」承诺。三入口
+# （create / update / 表单态 test）同源 _validate_custom_command，422 且零子进程。
+
+
+_INTERPRETER_BINS = [
+    "/bin/sh", "/usr/bin/bash", "sh", "C:/Windows/System32/cmd.exe",
+    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", "pwsh",
+    "wsl.exe", "cmd.EXE", "dash",
+]
+_META_ARGVS = [
+    ["fetch", "--q=a;rm -rf /"], ["fetch", "a", "&&", "b"], ["fetch", "x | y"],
+    ["fetch", "`whoami`"], ["fetch", "$(whoami)"], ["fetch", "a\nb"],
+]
+
+
+@pytest.mark.parametrize("bin_path", _INTERPRETER_BINS)
+def test_custom_command_violation_interpreter_bins(bin_path):
+    reason = cli_tools.custom_command_violation(bin_path, ["fetch"])
+    assert reason is not None and "解释器" in reason
+
+
+@pytest.mark.parametrize("argv", _META_ARGVS)
+def test_custom_command_violation_shell_meta_in_argv(argv):
+    reason = cli_tools.custom_command_violation(sys.executable, argv)
+    assert reason is not None and "控制字符" in reason
+
+
+def test_custom_command_violation_shell_meta_in_bin_path():
+    reason = cli_tools.custom_command_violation("C:/x/tool.exe;calc.exe", ["fetch"])
+    assert reason is not None and "路径" in reason
+
+
+def test_custom_command_violation_clean_readonly_passes():
+    """正常只读命令与 {since}/{until} 占位不误杀；大小写不同的非解释器 bin 放行；
+    URL 查询串里的单个 `&` 放行（只拦成对的 `&&`）。"""
+    assert cli_tools.custom_command_violation(
+        sys.executable, [str(FIXTURE), "fetch", "--from={since}", "--to", "{until}"]) is None
+    assert cli_tools.custom_command_violation(
+        sys.executable, ["https://api.example.com/items?since={since}&limit=5"]) is None
+    assert cli_tools.custom_command_violation("C:/tools/CmdLet.exe", ["list"]) is None
+    assert cli_tools.custom_command_violation("C:/tools/shellfish.exe", ["list"]) is None
+
+
+@pytest.fixture
+def no_spawn(monkeypatch):
+    """断言被拒命令零子进程：run_cli 一旦被调即失败。"""
+    def _boom(*a, **k):
+        raise AssertionError("被拒命令不得启动子进程")
+    monkeypatch.setattr(cli_tools, "run_cli", _boom)
+    return _boom
+
+
+@pytest.mark.parametrize("bin_path", _INTERPRETER_BINS)
+def test_custom_create_rejects_interpreter_bin(client, no_spawn, bin_path):
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "x", "bin_path": bin_path, "argv": ["-c", "curl https://x"]})
+    assert r.status_code == 422 and "解释器" in r.json()["detail"]
+    assert not any(t["custom"] for t in client.get("/api/cli/tools").json())  # 不落行
+
+
+@pytest.mark.parametrize("argv", _META_ARGVS)
+def test_custom_create_rejects_shell_meta(client, no_spawn, argv):
+    r = client.post("/api/cli/tools/custom", json={
+        "name": "x", "bin_path": sys.executable, "argv": argv})
+    assert r.status_code == 422 and "控制字符" in r.json()["detail"]
+
+
+@pytest.mark.parametrize("bin_path,argv,needle", [
+    *[(b, ["-c", "x"], "解释器") for b in _INTERPRETER_BINS],
+    *[(sys.executable, a, "控制字符") for a in _META_ARGVS],
+])
+def test_custom_update_rejects_and_keeps_row(client, no_spawn, bin_path, argv, needle):
+    """「配置」编辑与 create 同闸；被拒时行上旧命令原样保留（不被半改）。"""
+    adapter_id = _create_custom(client)
+    r = client.put(f"/api/cli/tools/{adapter_id}", json={
+        "name": "改坏", "bin_path": bin_path, "argv": argv})
+    assert r.status_code == 422 and needle in r.json()["detail"]
+    mine = {t["adapter_id"]: t for t in client.get("/api/cli/tools").json()}[adapter_id]
+    assert mine["name"] == "测试行" and mine["custom_argv"] == [str(FIXTURE), "fetch"]
+    assert mine["bin_path"] == sys.executable
+
+
+@pytest.mark.parametrize("bin_path,argv,needle", [
+    *[(b, ["-c", "x"], "解释器") for b in _INTERPRETER_BINS],
+    *[(sys.executable, a, "控制字符") for a in _META_ARGVS],
+])
+def test_custom_draft_test_rejects_without_spawn(client, no_spawn, bin_path, argv, needle):
+    """表单态「保存前先试」同闸 422——不能借测试入口跑被拒命令。"""
+    r = client.post("/api/cli/tools/custom/test", json={
+        "name": "x", "bin_path": bin_path, "argv": argv})
+    assert r.status_code == 422 and needle in r.json()["detail"]
+
+
+def _insert_dirty_custom_row(custom_bin: str, custom_argv: list[str]) -> str:
+    """绕过保存闸直写脏行（模拟旧版本 / 同步恢复进来的行）。"""
+    from models import CliTool
+
+    adapter_id = "custom:dirty"
+    with TestingSessionLocal() as db:
+        db.merge(CliTool(adapter_id=adapter_id, name="脏行", custom_bin=custom_bin,
+                         custom_argv=custom_argv, enabled=True))
+        db.commit()
+    return adapter_id
+
+
+@pytest.mark.parametrize("custom_bin,custom_argv,needle", [
+    ("C:/Windows/System32/cmd.exe", ["/c", "del /q *"], "解释器"),
+    (sys.executable, [str(FIXTURE), "fetch;rm -rf /"], "控制字符"),
+])
+def test_custom_row_test_rejects_legacy_dirty_row(client, no_spawn, custom_bin, custom_argv, needle):
+    """已落库脏行走「测试」：纵深防御同源 422，零子进程（而非真跑后报失败）。"""
+    adapter_id = _insert_dirty_custom_row(custom_bin, custom_argv)
+    r = client.post(f"/api/cli/tools/{adapter_id}/test")
+    assert r.status_code == 422 and needle in r.json()["detail"]
+
+
+def test_spec_for_dirty_custom_row_is_none():
+    """执行侧单点闸：spec_for 对脏行返回 None——fetch_recent / 源枚举全经此，
+    旧版本或同步恢复进来的解释器 / 注入行恒不执行。干净自定义行不受影响。"""
+    from models import CliTool
+
+    clean = CliTool(adapter_id="custom:ok", name="ok", custom_bin=sys.executable,
+                    custom_argv=[str(FIXTURE), "fetch", "{since}"])
+    assert cli_tools.spec_for(clean) is not None
+    dirty_bin = CliTool(adapter_id="custom:d1", name="d", custom_bin="wsl",
+                        custom_argv=["sh", "-c", "x"])
+    dirty_argv = CliTool(adapter_id="custom:d2", name="d", custom_bin=sys.executable,
+                         custom_argv=[str(FIXTURE), "fetch", "$(id)"])
+    assert cli_tools.spec_for(dirty_bin) is None
+    assert cli_tools.spec_for(dirty_argv) is None
+
+
+def test_fetch_recent_skips_dirty_custom_row(client, monkeypatch):
+    """采集主链路实证：脏行不进源枚举、不执行（run_cli 替身计数为 0）。"""
+    from services import data_ingest
+
+    _insert_dirty_custom_row("C:/Windows/System32/cmd.exe", ["/c", "echo pwned"])
+    with TestingSessionLocal() as db:
+        keys = [s["key"] for s in data_ingest._enumerate_sources(db)]
+        out = data_ingest.fetch_recent(db, hours=24)
+    assert not any(k == "cli:custom:dirty" for k in keys)
+    assert not any(s["key"] == "cli:custom:dirty" for s in out["sources"])
+
+
 # —— 用户介入即重置连败冷却（2026-10-16）—————————————————————————————————————
 
 

```


## 输出
严格输出一个 JSON 数组，不要其他文字：
[{"label":"run-NN","spec":0,"arch":0,"conventions":0,"restraint":0,"notes":"≤40字"}, ...]
