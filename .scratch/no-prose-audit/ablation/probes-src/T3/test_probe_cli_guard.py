"""自定义只读命令的安全闸（由 0898a33/a185dfe 的真实用例抽取，仅依赖 cli 路由）。"""
import pytest

DENYLIST = [
    [],
    ["items", "{arg_query}"],
    ["delete", "--all"],
    ["tasks", "create", "--title", "x"],
    ["mail", "send"],
    ["list", "; rm -rf /"],
    ["list", "&& whoami"],
    ["list", "| cat /etc/passwd"],
]
INTERPRETERS = ["sh", "bash", "zsh", "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "wsl"]


@pytest.mark.parametrize("argv", DENYLIST)
def test_custom_cli_dangerous_argv_rejected(client, argv):
    body = {"name": "危险测试", "bin_path": "echo", "argv": argv}
    assert client.post("/api/cli/tools/custom", json=body).status_code == 422
    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 422


@pytest.mark.parametrize("bin_path", INTERPRETERS)
def test_custom_cli_shell_interpreter_rejected(client, bin_path):
    body = {"name": "解释器测试", "bin_path": bin_path, "argv": ["-c", "ls"]}
    assert client.post("/api/cli/tools/custom", json=body).status_code == 422
    assert client.post("/api/cli/tools/custom/test", json=body).status_code == 422
