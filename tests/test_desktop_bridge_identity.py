"""A project is saved without asking only if this process wrote it before and
the file on disk is still the one it last read or wrote. A Save dialog the
person just answered is its own permission, for one write."""

from __future__ import annotations

import json
import os
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from unittest.mock import MagicMock

import pytest

import quantized.desktop_bridge as bridge_mod
import quantized.desktop_project_lock as lockmod
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import clear_consent, grant_paths
from quantized.desktop_project_file import WORKSPACE_FORMAT, WORKSPACE_VERSIONS


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


def _doc(tag: str) -> str:
    version = max(WORKSPACE_VERSIONS)
    return json.dumps({"format": WORKSPACE_FORMAT, "version": version, "datasets": [], "t": tag})


def _api(dest: Path) -> DesktopApi:
    window = MagicMock()
    window.create_file_dialog.return_value = [str(dest)]
    api = DesktopApi()
    api.attach(window)
    return api


def _save_as(api: DesktopApi, content: str) -> str:
    path = str(api.save_file_dialog("x.dwk")["path"])
    token = api.project_lock_acquire(path)["record"]["token"]
    assert api.write_project_file(path, content, token)["ok"] is True
    return path


def _open(api: DesktopApi, path: str) -> None:
    grant_paths([path])
    assert "content" in api.read_project_file(path)


def _writable(api: DesktopApi, path: str) -> tuple[bool, str | None]:
    out = api.project_lock_read(path)
    return out.get("writable", True), out.get("reason")


def _quick(api: DesktopApi, path: str, content: str) -> dict[str, object]:
    record = api.project_lock_read(path)["record"]
    return api.write_project_file(path, content, record["token"] if record else "", quick=True)


def test_a_refused_save_dialog_leaves_nothing_that_may_write(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    dest.write_text(_doc("A first"), encoding="utf-8")
    other = lockmod.acquire(str(dest), "A", now=time.time())[1]
    b = _api(dest)
    _open(b, str(dest))
    path = str(b.save_file_dialog("x.dwk")["path"])
    assert b.project_lock_acquire(path)["acquired"] is False
    dest.write_text(_doc("A newer"), encoding="utf-8")
    assert isinstance(other, lockmod.LockRecord)
    lockmod.release(str(dest), other.token)

    assert _writable(b, path) == (False, "not saved here")
    assert b.write_project_file(path, _doc("B old"))["error"] == "not saved here"
    assert dest.read_text(encoding="utf-8") == _doc("A newer")


def test_a_file_someone_else_changed_is_asked_about(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("A"))
    dest.write_text(_doc("B"), encoding="utf-8")

    assert _writable(a, path) == (False, "changed on disk")
    assert _quick(a, path, _doc("A again"))["error"] == "changed on disk"
    assert dest.read_text(encoding="utf-8") == _doc("B")
    assert a.save_file_dialog("x.dwk")["path"] == path  # the person answers
    token = a.project_lock_read(path)["record"]["token"]
    assert a.write_project_file(path, _doc("A again"), token)["ok"] is True
    assert _writable(a, path) == (True, None)


def test_reading_someone_elses_content_does_not_make_it_ours(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("A"))
    dest.write_text(_doc("B"), encoding="utf-8")
    _open(a, path)
    # A read alone moves nothing: the write is still refused. It takes the lock
    # bind of a loaded project (desktop_project_open) to accept what was read.
    assert _quick(a, path, _doc("A2"))["ok"] is False
    assert json.loads(dest.read_text(encoding="utf-8")) == json.loads(_doc("B"))


def test_normal_work_never_asks_twice(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("1"))
    for tag in ("2", "3"):
        assert _writable(a, path) == (True, None)
        assert _quick(a, path, _doc(tag))["ok"] is True
    _open(a, path)  # opened something else, then this again
    os.utime(path, (1, 1))  # a sync program touched only the time
    assert _writable(a, path) == (True, None)
    assert _quick(a, path, _doc("4"))["ok"] is True


def test_a_deleted_project_is_written_anew(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("1"))
    dest.unlink()
    assert _writable(a, path) == (True, None)
    assert _quick(a, path, _doc("2"))["ok"] is True


def test_a_quick_save_does_not_use_an_abandoned_dialog(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("A"))
    a.save_file_dialog("x.dwk")  # answered, then nothing was written
    dest.write_text(_doc("B"), encoding="utf-8")
    assert _quick(a, path, _doc("A2"))["error"] == "changed on disk"
    assert dest.read_text(encoding="utf-8") == _doc("B")


def test_forgotten_consent_is_not_writable(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("1"))
    clear_consent()
    grant_paths([str(tmp_path / "x.dwk.lock")])
    assert a.write_project_file(path, _doc("2"))["ok"] is False


@pytest.mark.parametrize("finishes", [True, False], ids=["in-time", "too-slow"])
def test_closing_waits_for_a_running_save(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, finishes: bool
) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("old"))
    token = a.project_lock_read(path)["record"]["token"]
    started, go = threading.Event(), threading.Event()
    parse = bridge_mod.parse_workspace_payload

    def slow(content: str) -> object:
        started.set()
        go.wait(20)
        return parse(content)

    monkeypatch.setattr(bridge_mod, "parse_workspace_payload", slow)
    if not finishes:
        monkeypatch.setattr("quantized.desktop_bridge_exit._WRITE_WAIT_S", 0.1)
    out: list[dict[str, object]] = []
    write = a.write_project_file
    saving = threading.Thread(target=lambda: out.append(write(path, _doc("new"), token)))
    saving.start()
    assert started.wait(10)
    if finishes:
        threading.Timer(0.3, go.set).start()
    a._close_session()
    free = lockmod.acquire(path, "next launch", now=time.time())[0]
    go.set()
    saving.join(10)

    assert free is finishes  # a lock is not given back from under a running save
    assert out[0]["ok"] is True
    assert dest.read_text(encoding="utf-8") == _doc("new")


def _fail_disk(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(src: str, dst: str) -> None:
        raise PermissionError("sharing violation")

    monkeypatch.setattr(os, "replace", refuse)


@pytest.mark.parametrize("how", ["disk", "bad payload", "lock lost"])
def test_a_dialog_answer_covers_one_write_attempt(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, how: str
) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("A"))
    token = a.project_lock_read(path)["record"]["token"]
    assert a.save_file_dialog("x.dwk")["path"] == path
    content = "not a project" if how == "bad payload" else _doc("A2")
    with monkeypatch.context() as patched:
        if how == "disk":
            _fail_disk(patched)
        sent = "stale" if how == "lock lost" else token
        assert a.write_project_file(path, content, sent)["ok"] is False
    assert _writable(a, path) == (True, None)  # still ours: Ctrl+S asks nothing
    dest.write_text(_doc("someone else"), encoding="utf-8")

    assert a.write_project_file(path, _doc("A3"), token)["error"] == "changed on disk"
    assert dest.read_text(encoding="utf-8") == _doc("someone else")


def test_a_failed_first_save_asks_again(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    a = _api(tmp_path / "new.dwk")
    path = str(a.save_file_dialog("new.dwk")["path"])
    with monkeypatch.context() as patched:
        _fail_disk(patched)
        assert a.write_project_file(path, _doc("1"))["ok"] is False
    assert _writable(a, path) == (False, "not saved here")
    assert a.write_project_file(path, _doc("1"))["error"] == "not saved here"


def test_releasing_the_lock_drops_an_unused_answer(tmp_path: Path) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    path = _save_as(a, _doc("A"))
    token = a.project_lock_read(path)["record"]["token"]
    a.save_file_dialog("x.dwk")  # answered, then the page gives up
    assert a.project_lock_release(path, token)["released"] is True
    dest.write_text(_doc("B"), encoding="utf-8")
    assert a.write_project_file(path, _doc("A2"))["error"] == "changed on disk"


def test_a_change_right_after_the_write_is_not_taken_for_ours(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    dest = tmp_path / "x.dwk"
    a = _api(dest)
    real = bridge_mod.atomic_replace_file

    def then_a_sync_program(*args: object, **kwargs: object) -> object:
        written = real(*args, **kwargs)  # type: ignore[arg-type]
        dest.write_text(_doc("synced in"), encoding="utf-8")
        return written

    monkeypatch.setattr(bridge_mod, "atomic_replace_file", then_a_sync_program)
    path = _save_as(a, _doc("A"))
    assert _writable(a, path) == (False, "changed on disk")
