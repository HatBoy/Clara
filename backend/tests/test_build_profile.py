"""打包清单不能为了发现模块而执行可选组件；namespace 厂商也不能漏。"""
import runpy
from pathlib import Path

import pytest

import build_backend as build
from build_backend import litellm_hidden_imports


def test_litellm_manifest_excludes_subtree_not_prefix(tmp_path):
    for path in ('__init__.py', 'proxy/ui_crud_endpoints/__init__.py',
                 'proxy/ui_crud_endpoints/routes.py', 'proxy/ui_crud_endpoints_other.py',
                 'llms/dashscope/chat/transformation.py', 'litellm_core_utils/helper.py'):
        source = tmp_path / path
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_text("raise RuntimeError('禁止发现阶段导入')", encoding='utf8')
    assert litellm_hidden_imports(tmp_path, {'litellm.binary'}, ['litellm.proxy.ui_crud_endpoints']) == [
        'litellm', 'litellm.binary', 'litellm.litellm_core_utils.helper',
        'litellm.llms.dashscope.chat.transformation', 'litellm.proxy.ui_crud_endpoints_other']


def test_eager_native_extension_is_never_excluded(tmp_path):
    for folder in ['llms', 'proxy']:
        (tmp_path / folder).mkdir()
    native = 'litellm.rust_bridge._native'
    assert native not in build.build_litellm_excludes({native}, tmp_path)


def test_build_hook_and_onedir_args(tmp_path, monkeypatch):
    """执行实际生成的 hook，校验 onedir / optimize=1 / 排除项 / 非必要数据过滤。"""
    hooks = pytest.importorskip('PyInstaller.utils.hooks')
    monkeypatch.setattr(build, '__file__', str(tmp_path / 'backend/build_backend.py'))
    monkeypatch.setattr(build, 'detect_litellm_import_profile', lambda: (set(), tmp_path))
    monkeypatch.setattr(build, 'build_litellm_excludes', lambda *_: [])
    monkeypatch.setattr(build, 'litellm_hidden_imports', lambda *_: ['litellm'])

    class StopBeforeCompile(Exception):
        pass

    def inspect_args(args, **kwargs):
        assert '--onedir' in args and '--onefile' not in args
        assert '--optimize=1' in args and '--optimize=2' not in args
        assert '--collect-data=litellm' not in args
        assert not any(a.startswith('--collect-submodules=lark_oapi') for a in args)
        assert '--collect-submodules=markitdown' not in args
        assert '--collect-submodules=langchain_openai' not in args
        assert '--collect-data=magika' not in args

        excludes = {a.split('=', 1)[1] for a in args if a.startswith('--exclude-module=')}
        for must_exclude in (
            'lark_oapi', 'markitdown', 'onnxruntime', 'numpy', 'pandas', 'magika',
            'pypdfium2', 'pypdfium2_raw', 'PIL._avif', 'pytest', 'langchain_openai',
        ):
            assert must_exclude in excludes
        # 红线：litellm 与 FastMCP 顶层硬依赖绝不能排除
        assert 'tokenizers' not in excludes
        assert 'rich' not in excludes

        hook_dir = Path(args[args.index('--additional-hooks-dir') + 1])
        actual = set(runpy.run_path(str(hook_dir / 'hook-litellm.py'))['datas'])
        full = set(hooks.collect_data_files('litellm'))
        expected = set(hooks.collect_data_files('litellm', excludes=build._LITELLM_EXCLUDED_DATA))
        assert expected and expected < full and actual == expected
        raise StopBeforeCompile

    monkeypatch.setattr(build.subprocess, 'run', inspect_args)
    with pytest.raises(StopBeforeCompile):
        build.build_and_move()


def test_smoke_test_isolates_data_dir(tmp_path, monkeypatch):
    """冒烟进程必须传入临时 CLARA_DATA_DIR，严禁直连用户真实库。"""
    import subprocess
    import httpx

    captured = {}

    class _FakeProc:
        pid = 12345

        def poll(self):
            return None

        def terminate(self):
            pass

        def wait(self, timeout=None):
            return 0

    def _fake_popen(cmd, **kwargs):
        captured['env'] = kwargs.get('env', {})
        return _FakeProc()

    class _FakeResp:
        status_code = 200

    monkeypatch.setattr(subprocess, 'Popen', _fake_popen)
    monkeypatch.setattr(subprocess, 'run', lambda *a, **k: None)
    monkeypatch.setattr(httpx, 'get', lambda *a, **k: _FakeResp())

    build.smoke_test(tmp_path / 'clara-backend.exe', tmp_path / 'smoke.log')
    assert captured['env'].get('CLARA_DATA_DIR')
    assert 'clara-smoke-' in captured['env']['CLARA_DATA_DIR']
