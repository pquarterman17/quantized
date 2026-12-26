"""Why a save failed, told truthfully: a read-only file, a file another program
has open, a full disk, a path that is too long, a folder that takes no new
files. Each used to read as "could not write", as "changed by another window",
or as "open in another window"."""

from __future__ import annotations

import errno
import json
import os
import stat
import subprocess
import sys
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

import quantized.desktop_bridge as bridge_mod
import quantized.desktop_file_identity as identity
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import clear_consent
from quantized.desktop_project_file import WORKSPACE_FORMAT, WORKSPACE_VERSIONS
from quantized.desktop_save_errors import (
    CANNOT_CREATE,
    DISK_FULL,
    FOLDER_MISSING,
    IN_USE,
    NO_ACCESS,
    PATH_TOO_LONG,
    READ_ONLY,
    write_failure_cause,
)

WINDOWS = sys.platform == "win32"


class FakeWindow:
    def __init__(self, result: Any) -> None:
        self.result = result

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        return self.result


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


def _doc(tag: str) -> str:
    version = max(WORKSPACE_VERSIONS)
    return json.dumps({"format": WORKSPACE_FORMAT, "version": version, "datasets": [], "t": tag})


def _api(dest: Path) -> DesktopApi:
    api = DesktopApi()
    api.attach(FakeWindow([str(dest)]))
    return api


def _saved(dest: Path) -> tuple[DesktopApi, str, str]:
    api = _api(dest)
    path = str(api.save_file_dialog(dest.name)["path"])
    token = api.project_lock_acquire(path)["record"]["token"]
    assert api.write_project_file(path, _doc("first"), token)["ok"] is True
    return api, path, token


def _failing_replace(exc: OSError) -> Callable[..., bytes]:
    def replace(*_args: object, **_kwargs: object) -> bytes:
        raise exc

    return replace


# -- the write itself ---------------------------------------------------------


@pytest.mark.parametrize(
    ("exc", "cause"),
    [
        (OSError(errno.ENOSPC, "No space left on device"), DISK_FULL),
        (OSError(errno.ENAMETOOLONG, "File name too long"), PATH_TOO_LONG),
        (OSError(errno.EBUSY, "Device or resource busy"), IN_USE),
        (PermissionError(errno.EACCES, "Permission denied"), NO_ACCESS),
        (OSError(errno.EROFS, "Read-only file system"), NO_ACCESS),
    ],
)
def test_a_failed_write_names_its_cause_and_leaves_the_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, exc: OSError, cause: str
) -> None:
    api, path, token = _saved(tmp_path / "x.dwk")
    monkeypatch.setattr(bridge_mod, "atomic_replace_file", _failing_replace(exc))

    out = api.write_project_file(path, _doc("second"), token, True)

    assert out["ok"] is False
    assert out["cause"] == cause
    assert out["error"] == str(exc)  # unchanged beside it
    assert Path(path).read_text(encoding="utf-8") == _doc("first")
    # The file is still ours: the next save needs no question.
    monkeypatch.undo()
    assert api.write_project_file(path, _doc("third"), token, True)["ok"] is True


def test_an_unknown_error_gets_no_cause(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    api, path, token = _saved(tmp_path / "x.dwk")
    monkeypatch.setattr(
        bridge_mod, "atomic_replace_file", _failing_replace(OSError(errno.EIO, "I/O error"))
    )
    out = api.write_project_file(path, _doc("second"), token, True)
    assert out == {"ok": False, "error": str(OSError(errno.EIO, "I/O error"))}


def test_windows_error_codes_are_read_too() -> None:
    def win(code: int) -> OSError:
        exc = OSError(errno.EINVAL, "x")
        exc.winerror = code  # type: ignore[attr-defined]
        return exc

    assert write_failure_cause(win(112), "x.dwk") == DISK_FULL
    assert write_failure_cause(win(32), "x.dwk") == IN_USE
    assert write_failure_cause(win(206), "x.dwk") == PATH_TOO_LONG
    assert write_failure_cause(win(19), "x.dwk") == NO_ACCESS


def test_a_refusal_to_overwrite_is_not_a_failure(tmp_path: Path) -> None:
    assert write_failure_cause(identity.SaveWouldOverwrite("changed on disk"), "x.dwk") is None
    api, path, token = _saved(tmp_path / "x.dwk")
    Path(path).write_text(_doc("someone else"), encoding="utf-8")
    assert api.write_project_file(path, _doc("mine"), token, True) == {
        "ok": False,
        "error": "changed on disk",
    }


def test_a_folder_that_vanished_under_the_write(tmp_path: Path) -> None:
    gone = tmp_path / "gone" / "x.dwk"
    assert write_failure_cause(FileNotFoundError(errno.ENOENT, "x"), str(gone)) == FOLDER_MISSING
    # The folder is there and the name still cannot be made: too long.
    there = tmp_path / "x.dwk"
    assert write_failure_cause(FileNotFoundError(errno.ENOENT, "x"), str(there)) == PATH_TOO_LONG


@pytest.mark.skipif(not WINDOWS, reason="the read-only mark stops a replace only on Windows")
def test_a_read_only_file_is_called_read_only(tmp_path: Path) -> None:
    api, path, token = _saved(tmp_path / "x.dwk")
    os.chmod(path, stat.S_IREAD)
    try:
        out = api.write_project_file(path, _doc("second"), token, True)
    finally:
        os.chmod(path, stat.S_IREAD | stat.S_IWRITE)
    assert out["ok"] is False
    assert out["cause"] == READ_ONLY
    assert Path(path).read_text(encoding="utf-8") == _doc("first")


@pytest.mark.skipif(WINDOWS, reason="POSIX replaces a read-only file: the folder decides")
def test_posix_replaces_a_read_only_file(tmp_path: Path) -> None:
    api, path, token = _saved(tmp_path / "x.dwk")
    os.chmod(path, stat.S_IREAD)
    assert api.write_project_file(path, _doc("second"), token, True)["ok"] is True


# -- a file that cannot be read is not a file that was changed -------------------


def test_an_unreadable_file_is_not_called_changed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    api, path, token = _saved(tmp_path / "x.dwk")

    def denied(_path: str) -> str:
        raise PermissionError(errno.EACCES, "Permission denied")

    monkeypatch.setattr(identity, "_file_digest", denied)
    out = api.write_project_file(path, _doc("second"), token, True)
    assert out == {"ok": False, "error": "cannot be read"}
    assert identity.save_state(path) == identity.UNREADABLE
    monkeypatch.undo()
    assert Path(path).read_text(encoding="utf-8") == _doc("first")


def test_a_changed_file_is_still_called_changed(tmp_path: Path) -> None:
    api, path, _token = _saved(tmp_path / "x.dwk")
    Path(path).write_text(_doc("someone else"), encoding="utf-8")
    assert identity.save_state(path) == identity.CHANGED_ON_DISK


@pytest.mark.skipif(not WINDOWS, reason="needs a Windows no-sharing open")
def test_a_file_another_program_holds_open_reads_as_unreadable(tmp_path: Path) -> None:
    import ctypes
    from ctypes import wintypes

    api, path, token = _saved(tmp_path / "x.dwk")
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateFileW.restype = wintypes.HANDLE
    kernel32.CreateFileW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.LPVOID,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.HANDLE,
    ]
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel32.CreateFileW(path, 0x80000000, 0, None, 3, 0x80, None)  # read, share nothing
    assert handle not in (None, wintypes.HANDLE(-1).value)
    try:
        out = api.write_project_file(path, _doc("second"), token, True)
    finally:
        kernel32.CloseHandle(handle)
    assert out == {"ok": False, "error": "cannot be read"}
    assert Path(path).read_text(encoding="utf-8") == _doc("first")


# -- a lock that cannot be made is not a lock someone holds ----------------------


def _forbid_new_files(folder: Path) -> Callable[[], None]:
    """Make ``folder`` refuse new files; returns the undo. Skips where it cannot."""
    if WINDOWS:
        user = os.environ.get("USERNAME", "")
        deny = subprocess.run(
            ["icacls", str(folder), "/deny", f"{user}:(WD,AD)"], capture_output=True, check=False
        )
        if not user or deny.returncode != 0:
            pytest.skip("cannot change folder permissions here")
        return lambda: subprocess.run(
            ["icacls", str(folder), "/remove:d", user], capture_output=True, check=False
        )
    if os.geteuid() == 0:
        pytest.skip("root creates files anywhere")
    folder.chmod(0o555)
    return lambda: folder.chmod(0o755)


def test_a_folder_that_takes_no_new_files_is_not_reported_as_held(tmp_path: Path) -> None:
    folder = tmp_path / "nowrite"
    folder.mkdir()
    api = _api(folder / "x.dwk")
    undo = _forbid_new_files(folder)
    try:
        path = str(api.save_file_dialog("x.dwk")["path"])
        out = api.project_lock_acquire(path)
    finally:
        undo()
    assert out["acquired"] is False
    assert out["record"] is None
    assert out["unverifiable"] is True  # still never "free"
    assert out["cause"] == CANNOT_CREATE
    assert not (folder / "x.dwk.lock").exists()


def test_a_folder_that_is_not_there_cannot_hold_a_lock_either(tmp_path: Path) -> None:
    api = _api(tmp_path / "gone" / "x.dwk")
    path = str(api.save_file_dialog("x.dwk")["path"])
    assert api.project_lock_acquire(path)["cause"] == CANNOT_CREATE


def test_a_lock_file_that_is_there_but_unreadable_keeps_no_cause(tmp_path: Path) -> None:
    """Someone's lock that cannot be parsed may be held: never "cannot create"."""
    api, path, token = _saved(tmp_path / "x.dwk")
    assert api.project_lock_release(path, token)["released"] is True
    Path(path + ".lock").write_text("{ not json", encoding="utf-8")
    other = _api(tmp_path / "x.dwk")
    other.save_file_dialog("x.dwk")
    out = other.project_lock_acquire(path)
    assert out["acquired"] is False
    assert "cause" not in out


def test_a_lock_another_window_holds_keeps_its_record_and_no_cause(tmp_path: Path) -> None:
    _api_a, path, _token = _saved(tmp_path / "x.dwk")
    other = _api(tmp_path / "x.dwk")
    out = other.project_lock_acquire(path)
    assert out["acquired"] is False
    assert out["record"] is not None
    assert "cause" not in out
