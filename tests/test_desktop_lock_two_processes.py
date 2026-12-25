"""Two windows, two processes, one project file: the real ``DesktopApi`` on
each side. The page takes the lock and saves in place once the other window has
closed (store/saveForeignHolder.ts); what keeps two of them from both holding
it, or from overwriting the other's save, is here.

Each child runs the calls it is sent, one line each, and answers before the
next is sent, so the order is the test's and nothing depends on timing."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from quantized.desktop_project_file import WORKSPACE_FORMAT


def _doc(tag: str) -> str:
    return json.dumps({"format": WORKSPACE_FORMAT, "version": 4, "datasets": [], "tag": tag})

_CHILD = """
import json, os, sys, time
from quantized.desktop_bridge import DesktopApi

class Window:
    chosen = None
    def create_file_dialog(self, kind, **kw):
        return [self.chosen]

api, window = DesktopApi(), Window()
api.attach(window)
for line in sys.stdin:
    name, args = json.loads(line)
    if name == "open_project_file":
        window.chosen = args[0]
        args = []
    if name == "wait_for":
        while not os.path.exists(args[0]):
            time.sleep(0.001)
        name, args = "project_lock_acquire", args[1:]
    print(json.dumps(getattr(api, name)(*args)), flush=True)
"""


class _Window:
    def __init__(self, config: Path) -> None:
        env = {**os.environ, "QZ_CONFIG_DIR": str(config), "QZ_UPLOAD_CACHE_DIR": str(config)}
        self.proc = subprocess.Popen(
            [sys.executable, "-c", _CHILD],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            env=env,
            text=True,
            encoding="utf-8",
        )

    def send(self, name: str, *args: object) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(json.dumps([name, list(args)]) + "\n")
        self.proc.stdin.flush()

    def answer(self) -> dict[str, Any]:
        assert self.proc.stdout is not None
        line = self.proc.stdout.readline()
        assert line, "the other window's process ended"
        return dict(json.loads(line))

    def call(self, name: str, *args: object) -> dict[str, Any]:
        self.send(name, *args)
        return self.answer()

    def close(self) -> None:
        if self.proc.stdin is not None:
            self.proc.stdin.close()
        self.proc.wait(timeout=60)


@pytest.fixture
def windows(tmp_path: Path) -> Iterator[tuple[_Window, _Window, str]]:
    project = tmp_path / "run.dwk"
    project.write_text(_doc("opened"), encoding="utf-8")
    first, second = _Window(tmp_path / "a"), _Window(tmp_path / "b")
    try:
        yield first, second, str(project)
    finally:
        first.close()
        second.close()


def _open_both(first: _Window, second: _Window, path: str) -> str:
    """Both open the file; the first gets the lock. Returns its token."""
    first.call("open_project_file", path)
    held = first.call("project_lock_acquire", path)
    assert held["acquired"] is True
    second.call("open_project_file", path)
    assert second.call("project_lock_acquire", path)["acquired"] is False
    assert second.call("write_project_file", path, _doc("b"), "", True)["ok"] is False
    return str(held["record"]["token"])


def test_once_the_holder_has_gone_an_unchanged_file_is_saved_in_place(
    windows: tuple[_Window, _Window, str],
) -> None:
    first, second, path = windows
    token = _open_both(first, second, path)
    assert first.call("project_lock_release", path, token)["released"] is True

    assert second.call("project_lock_read", path).get("writable") is not False
    mine = second.call("project_lock_acquire", path)
    assert mine["acquired"] is True
    assert first.call("project_lock_acquire", path)["acquired"] is False  # never both
    saved = second.call("write_project_file", path, _doc("b"), mine["record"]["token"], True)
    assert saved["ok"] is True
    assert Path(path).read_text(encoding="utf-8") == _doc("b")


def test_a_file_the_holder_saved_meanwhile_is_not_overwritten(
    windows: tuple[_Window, _Window, str],
) -> None:
    first, second, path = windows
    token = _open_both(first, second, path)
    assert first.call("write_project_file", path, _doc("a2"), token, True)["ok"] is True
    assert first.call("project_lock_release", path, token)["released"] is True

    seen = second.call("project_lock_read", path)
    assert (seen["writable"], seen["reason"]) == (False, "changed on disk")
    mine = second.call("project_lock_acquire", path)
    record = mine.get("record") or {}
    refused = second.call("write_project_file", path, _doc("b"), record.get("token", ""), True)
    assert refused["ok"] is False
    assert Path(path).read_text(encoding="utf-8") == _doc("a2")


def test_two_windows_asking_at_once_never_both_get_the_lock(
    windows: tuple[_Window, _Window, str], tmp_path: Path
) -> None:
    first, second, path = windows
    token = _open_both(first, second, path)
    assert first.call("project_lock_release", path, token)["released"] is True
    for round_ in range(20):
        gate = tmp_path / f"go{round_}"
        for window in (first, second):
            window.send("wait_for", str(gate), path)
        gate.touch()
        got = [(window, window.answer()) for window in (first, second)]
        winners = [(w, a) for w, a in got if a.get("acquired")]
        assert len(winners) == 1, got
        for window, answer in winners:
            window.call("project_lock_release", path, answer["record"]["token"])
