"""The desktop shell channel: protocol, ``ShellWindow`` and the bridge on it."""

from __future__ import annotations

import inspect
import io
import json
import os
import subprocess
import sys
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest

import test_desktop_bridge as bridge_tests
from quantized import desktop_project_lock as lockmod
from quantized import desktop_shell_channel as sc
from quantized.app import create_app
from quantized.cli import main
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_bridge_common import (
    FOLDER_DIALOG_DEFAULT,
    OPEN_DIALOG_DEFAULT,
    SAVE_DIALOG_DEFAULT,
)
from quantized.desktop_bridge_dialogs import IMPORT_FILE_TYPES, PROJECT_FILE_TYPES
from quantized.desktop_consent import (
    clear_consent,
    consent_count,
    dir_grant_count,
    write_consent_count,
    write_dir_grant_count,
)
from shell_fakes import FakeShell


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


@pytest.fixture
def make_shell() -> Iterator[Any]:
    shells: list[FakeShell] = []

    def _make(answer: Any = None) -> FakeShell:
        shells.append(FakeShell(answer))
        return shells[-1]

    yield _make
    for shell in shells:
        shell.close()


def _in_thread(fn: Any) -> tuple[threading.Thread, list[Any]]:
    out: list[Any] = []

    def _run() -> None:
        try:
            out.append(fn())
        except Exception as exc:  # noqa: BLE001 - handed to the test
            out.append(exc)

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    return thread, out


def _join(thread: threading.Thread) -> None:
    thread.join(timeout=10)
    assert not thread.is_alive()


# -- channel ----------------------------------------------------------------


def test_request_is_one_utf8_line_with_id_and_op() -> None:
    writer = io.BytesIO()
    channel = sc.ShellChannel(io.BytesIO(), writer)
    with pytest.raises(sc.ShellChannelError, match="did not answer"):
        channel.request("dialog", {"directory": "d\u00e9\nx", "id": 99, "op": "no"}, 0)
    raw = writer.getvalue()
    assert raw.endswith(b"\n") and raw.count(b"\n") == 1
    assert "d\u00e9".encode() in raw
    assert json.loads(raw) == {"directory": "d\u00e9\nx", "id": 1, "op": "dialog"}


def test_out_of_order_replies_reach_their_own_requests(make_shell: Any) -> None:
    shell = make_shell()
    first, a = _in_thread(lambda: shell.channel.request("x", {"tag": "a"}))
    shell.wait_request()
    second, b = _in_thread(lambda: shell.channel.request("x", {"tag": "b"}))
    shell.wait_request()
    ids = {r["tag"]: r["id"] for r in shell.requests}
    assert ids["a"] != ids["b"]
    shell.send({"id": ids["b"], "paths": ["b"]})
    _join(second)
    assert b[0]["paths"] == ["b"] and first.is_alive()
    shell.send({"id": ids["a"], "paths": ["a"]})
    _join(first)
    assert a[0]["paths"] == ["a"]


def test_junk_and_unknown_lines_are_ignored(make_shell: Any) -> None:
    shell = make_shell()
    thread, out = _in_thread(lambda: shell.channel.request("x", {}))
    shell.wait_request()
    for junk in (
        b"\n",
        b"not json\n",
        b"\xff\xfe\n",
        b"[1,2]\n",
        b"[" * 100_000 + b"\n",
        b'{"op":"dance"}\n',
        b'{"id":999,"paths":null}\n',
        b'{"id":"1","paths":null}\n',
        b'{"id":true,"paths":null}\n',
        b'{"id":1}\n',
    ):
        shell.send(junk)
    shell.send({"id": shell.requests[0]["id"], "paths": None})
    _join(thread)
    assert out[0] == {"id": 1, "paths": None}
    assert shell.closes == []


def test_an_oversized_line_is_dropped_and_the_next_one_read(
    make_shell: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sc, "MAX_LINE_BYTES", 100)
    shell = make_shell()
    thread, out = _in_thread(lambda: shell.channel.request("x", {}))
    shell.wait_request()
    shell.send(b"a" * 200_000 + b"\n")
    shell.send({"id": 1, "paths": None})
    _join(thread)
    assert out[0]["paths"] is None


def test_error_reply_raises(make_shell: Any) -> None:
    shell = make_shell(lambda r: {"error": "no display"})
    with pytest.raises(sc.ShellChannelError, match="no display"):
        shell.channel.request("x", {})


@pytest.mark.parametrize("how", ["eof", "shutdown"])
def test_end_of_session_fails_pending_and_later_requests(make_shell: Any, how: str) -> None:
    shell = make_shell()
    thread, out = _in_thread(lambda: shell.channel.request("x", {}))
    shell.wait_request()
    if how == "eof":
        shell.hang_up()
    else:
        shell.send({"op": "shutdown"})
    _join(thread)
    assert isinstance(out[0], sc.ShellChannelError)
    assert shell.ended.wait(10) and shell.closes == [how]
    assert shell.channel.closed.is_set()
    with pytest.raises(sc.ShellChannelError, match="closed"):
        shell.channel.request("x", {})


def test_a_broken_write_pipe_ends_the_session() -> None:
    class Broken(io.BytesIO):
        def write(self, data: Any) -> int:
            raise BrokenPipeError

    closes: list[str] = []
    channel = sc.ShellChannel(io.BytesIO(), Broken(), on_close=closes.append)
    with pytest.raises(sc.ShellChannelError):
        channel.request("x", {})
    assert closes == ["error"] and channel.closed.is_set()


def test_local_close_does_not_report_a_peer_loss(make_shell: Any) -> None:
    shell = make_shell()
    shell.channel.close()
    assert shell.closes == []


# -- ShellWindow ------------------------------------------------------------


def test_signature_matches_what_the_bridge_passes() -> None:
    params = inspect.signature(sc.ShellWindow.create_file_dialog).parameters
    assert list(params)[1:] == [
        "dialog_type",
        "directory",
        "allow_multiple",
        "save_filename",
        "file_types",
    ]


def test_dialog_request_shape_and_filters(make_shell: Any, tmp_path: Path) -> None:
    shell = make_shell(lambda r: {"paths": None})
    window = sc.ShellWindow(shell.channel)
    window.create_file_dialog(
        OPEN_DIALOG_DEFAULT,
        directory=str(tmp_path),
        allow_multiple=True,
        file_types=("Data files (*.csv;*.datA)", "All files (*.*)"),
    )
    window.create_file_dialog(
        SAVE_DIALOG_DEFAULT,
        directory=str(tmp_path / "gone"),
        allow_multiple=True,
        save_filename="w\u00f6rk.dwk",
        file_types=PROJECT_FILE_TYPES,
    )
    window.create_file_dialog(FOLDER_DIALOG_DEFAULT, directory="bad\udcff")
    opened, saved, folder = shell.requests
    assert opened == {
        "id": 1,
        "op": "dialog",
        "kind": "open",
        "title": "Open",
        "directory": str(tmp_path),
        "multiple": True,
        "filename": "",
        "filters": [
            {"name": "Data files", "extensions": ["csv", "datA"]},
            {"name": "All files", "extensions": ["*"]},
        ],
    }
    assert (saved["kind"], saved["title"], saved["multiple"]) == ("save", "Save As", False)
    assert (saved["directory"], saved["filename"]) == ("", "w\u00f6rk.dwk")
    assert saved["filters"][0] == {
        "name": "Quantized workspaces",
        "extensions": ["dwk", "json"],
    }
    assert (folder["kind"], folder["directory"], folder["filters"]) == ("folder", "", [])


def test_every_shipped_file_type_converts() -> None:
    for file_type in (*IMPORT_FILE_TYPES, *PROJECT_FILE_TYPES):
        assert sc._parse_file_type(file_type)["extensions"]
    with pytest.raises(ValueError, match="not a valid file filter"):
        sc._parse_file_type("*.csv")


@pytest.mark.parametrize("cancel", [None, []])
def test_cancel_returns_none(make_shell: Any, cancel: Any) -> None:
    shell = make_shell(lambda r: {"paths": cancel})
    assert sc.ShellWindow(shell.channel).create_file_dialog(OPEN_DIALOG_DEFAULT) is None


@pytest.mark.parametrize("kind", [OPEN_DIALOG_DEFAULT, SAVE_DIALOG_DEFAULT])
def test_chosen_paths_come_back_as_a_tuple(make_shell: Any, tmp_path: Path, kind: int) -> None:
    path = str(tmp_path / "donn\u00e9es \u00b5.csv")
    shell = make_shell(lambda r: {"paths": [path]})
    assert sc.ShellWindow(shell.channel).create_file_dialog(kind) == (path,)


@pytest.mark.parametrize(
    "paths",
    ["/a/b", ["rel/a.csv"], [""], [1], [None]],
)
def test_a_malformed_reply_grants_nothing(make_shell: Any, paths: Any) -> None:
    shell = make_shell(lambda r: {"paths": paths})
    out = DesktopApi(shell="tauri", window=sc.ShellWindow(shell.channel)).pick_files()
    assert out["paths"] == [] and "malformed" in out["error"]
    assert consent_count() == 0


def test_two_paths_for_a_single_selection_are_refused(make_shell: Any, tmp_path: Path) -> None:
    files = [tmp_path / "a.dwk", tmp_path / "b.dwk"]
    for f in files:
        f.write_text("{}", encoding="utf-8")
    shell = make_shell(lambda r: {"paths": [str(f) for f in files]})
    api = DesktopApi(shell="tauri", window=sc.ShellWindow(shell.channel))
    assert "malformed" in api.open_project_file()["error"]
    assert "malformed" in api.save_file_dialog()["error"]
    assert consent_count() == 0 and write_consent_count() == 0


# -- the bridge on a ShellWindow ---------------------------------------------


def test_every_dialog_method_grants_exactly_the_returned_paths(
    make_shell: Any, tmp_path: Path
) -> None:
    data = tmp_path / "donn\u00e9es.csv"
    data.write_text("x", encoding="utf-8")
    chosen: list[str] = []
    shell = make_shell(lambda r: {"paths": list(chosen) or None})
    api = DesktopApi(shell="tauri", window=sc.ShellWindow(shell.channel))

    def _grants() -> tuple[int, int, int, int]:
        return consent_count(), write_consent_count(), dir_grant_count(), write_dir_grant_count()

    for method in (
        api.pick_files,
        api.pick_directory,
        api.pick_relink_directory,
        api.save_file_dialog,
        api.open_project_file,
        api.pick_pack_destination,
    ):
        assert not any(method().values())  # cancelled
        assert _grants() == (0, 0, 0, 0)

    chosen[:] = [str(data)]
    assert api.pick_files()["paths"] == [os.path.realpath(data)]
    assert _grants() == (1, 0, 0, 0)
    chosen[:] = [str(tmp_path / "new.dwk")]
    assert api.save_file_dialog()["path"] == os.path.realpath(chosen[0])
    assert _grants() == (1, 1, 0, 0)
    chosen[:] = [str(tmp_path)]
    assert api.pick_directory()["path"] == os.path.realpath(tmp_path)
    assert _grants() == (1, 1, 0, 0)
    assert api.pick_relink_directory()["path"] == os.path.realpath(tmp_path)
    assert _grants() == (1, 1, 1, 0)
    assert api.pick_pack_destination()["path"] == os.path.realpath(tmp_path)
    assert _grants() == (1, 1, 1, 1)


# Existing FakeWindow-based bridge tests, re-run with ShellWindow standing in.
_REUSED = [
    "test_probe_reports_no_capability_before_a_window_attaches",
    "test_pick_files_consents_and_normalizes",
    "test_pick_files_treats_cancel_as_an_empty_result_not_an_error",
    "test_pick_files_reports_a_dialog_failure",
    "test_pick_files_grants_nothing_for_a_path_that_is_not_a_file",
    "test_pick_directory_returns_a_normalized_path",
    "test_pick_directory_grants_no_read_consent",
    "test_pick_directory_cancel_returns_none",
    "test_pick_relink_directory_grants_read_consent_for_the_chosen_folder",
    "test_pick_relink_directory_cancel_grants_nothing",
    "test_pick_relink_directory_reports_a_dialog_failure",
    "test_pick_relink_directory_refuses_a_result_that_is_not_a_directory",
    "test_revoke_relink_dir_clears_the_grant",
]


@pytest.mark.parametrize("name", _REUSED)
def test_existing_bridge_test_holds_over_the_shell_channel(
    name: str, make_shell: Any, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    def _window(result: Any) -> sc.ShellWindow:
        if isinstance(result, Exception):
            body: dict[str, Any] = {"error": str(result)}
        else:
            body = {"paths": result}
        return sc.ShellWindow(make_shell(lambda r: body).channel)

    monkeypatch.setattr(bridge_tests, "FakeWindow", _window)
    test = getattr(bridge_tests, name)
    test(*([tmp_path] if inspect.signature(test).parameters else []))


def test_probe_names_the_shell() -> None:
    assert DesktopApi(shell="tauri").probe()["shell"] == "tauri"
    assert DesktopApi().probe()["shell"] == "pywebview"


def test_close_session_releases_held_locks_and_clears_consent(
    make_shell: Any, tmp_path: Path
) -> None:
    project = str(tmp_path / "w.dwk")
    shell = make_shell(lambda r: {"paths": [project]})
    api = DesktopApi(shell="tauri", window=sc.ShellWindow(shell.channel))
    path = api.save_file_dialog()["path"]
    assert api.project_lock_acquire(path)["acquired"]
    api._close_session()
    assert not isinstance(lockmod.read(path), lockmod.LockRecord)
    assert write_consent_count() == 0
    api._close_session()  # idempotent


def test_close_session_leaves_another_instances_lock(make_shell: Any, tmp_path: Path) -> None:
    path = os.path.realpath(tmp_path / "w.dwk")
    ok, held = lockmod.acquire(path, "someone-else", now=1e12)
    assert ok
    shell = make_shell(lambda r: {"paths": [path]})
    api = DesktopApi(shell="tauri", window=sc.ShellWindow(shell.channel))
    api.save_file_dialog()
    assert not api.project_lock_acquire(path)["acquired"]
    api._close_session()
    assert lockmod.read(path) == held


def test_close_session_is_not_exposed_to_the_page() -> None:
    assert not any("close_session" in n for n in dir(DesktopApi) if not n.startswith("_"))


# -- wiring -----------------------------------------------------------------


def test_create_app_has_no_bridge_by_default() -> None:
    assert create_app().state.desktop_bridge is None
    api = DesktopApi()
    assert create_app(desktop_bridge=api).state.desktop_bridge is api


def test_flag_runs_the_sidecar_and_never_opens_a_browser() -> None:
    streams = (io.BytesIO(), io.BytesIO())
    with (
        patch("quantized.cli.claim_stdio", return_value=streams),
        patch("quantized.cli._resolve_port", return_value=8123),
        patch("quantized.cli._foreign_listener", return_value=None),
        patch("quantized.desktop_shell_server.run_shell_server") as run,
        patch("quantized.cli._open_when_healthy") as opener,
        patch("quantized.cli.uvicorn.run") as serve,
    ):
        main(["--shell-channel", "stdio", "--port", "8123"])
    run.assert_called_once_with(*streams, host="127.0.0.1", port=8123)
    opener.assert_not_called()
    serve.assert_not_called()


@pytest.mark.parametrize("mode", ["--dev", "--desktop"])
def test_flag_refuses_other_launch_modes(mode: str) -> None:
    with patch("quantized.cli.claim_stdio") as claim, pytest.raises(SystemExit):
        main(["--shell-channel", "stdio", mode])
    claim.assert_not_called()


def test_flag_is_hidden_from_help(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit):
        main(["--help"])
    assert "shell-channel" not in capsys.readouterr().out


def test_channel_module_imports_only_the_stdlib() -> None:
    code = (
        "import sys, quantized.desktop_shell_channel; "
        "print([m for m in ('fastapi', 'pydantic', 'starlette', 'webview', 'numpy') "
        "if m in sys.modules])"
    )
    out = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, check=True, timeout=60
    )
    assert out.stdout.strip() == "[]"
