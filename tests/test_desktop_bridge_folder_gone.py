"""A project whose FOLDER was deleted or renamed on a drive that is still there.

The file can no longer be written where it was, and neither can its lock file,
so a save has to ask where to go: ``path_status`` says the folder is gone, and
the Save dialog opens in the nearest folder that still exists.
"""

from __future__ import annotations

import json
import os
import shutil
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

import quantized.desktop_bridge_common as common
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_bridge_common import start_directory
from quantized.desktop_consent import clear_consent
from quantized.desktop_project_file import WORKSPACE_FORMAT, WORKSPACE_VERSIONS
from quantized.desktop_source_probe import folder_missing
from unc_fakes import unmounted_volume_path


class FakeWindow:
    def __init__(self, result: Any) -> None:
        self.result = result
        self.calls: list[dict[str, Any]] = []

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        self.calls.append({"kind": kind, **kw})
        return self.result


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


def _doc(tag: str) -> str:
    version = max(WORKSPACE_VERSIONS)
    return json.dumps({"format": WORKSPACE_FORMAT, "version": version, "datasets": [], "t": tag})


def _saved_project(folder: Path) -> tuple[DesktopApi, FakeWindow, str, str]:
    """A project saved into ``folder`` by this process, its lock held."""
    folder.mkdir()
    window = FakeWindow([str(folder / "x.dwk")])
    api = DesktopApi()
    api.attach(window)
    path = str(api.save_file_dialog("x.dwk")["path"])
    token = api.project_lock_acquire(path)["record"]["token"]
    assert api.write_project_file(path, _doc("first"), token)["ok"] is True
    return api, window, path, token


def test_a_deleted_folder_is_told_apart_from_a_deleted_file(tmp_path: Path) -> None:
    api, _window, path, _token = _saved_project(tmp_path / "proj")

    os.remove(path)
    gone_file = api.path_status(path)
    assert gone_file["state"] == "missing"
    assert "folder_missing" not in gone_file  # the save writes it anew

    shutil.rmtree(tmp_path / "proj")
    gone_folder = api.path_status(path)
    assert gone_folder["state"] == "missing"
    assert gone_folder["folder_missing"] is True


def test_the_lock_is_gone_with_the_folder_so_a_quick_save_cannot_land(tmp_path: Path) -> None:
    """Why the page must not try: the write can only answer "lock lost", which
    names another window that does not exist."""
    api, _window, path, token = _saved_project(tmp_path / "proj")
    shutil.rmtree(tmp_path / "proj")

    assert api.path_status(path).get("folder_missing") is True
    assert api.write_project_file(path, _doc("second"), token, True) == {
        "ok": False,
        "error": "lock lost",
    }


def test_a_renamed_folder_counts_as_gone(tmp_path: Path) -> None:
    api, _window, path, _token = _saved_project(tmp_path / "proj")
    (tmp_path / "proj").rename(tmp_path / "proj-2024")
    assert api.path_status(path).get("folder_missing") is True


def test_an_existing_file_or_folder_is_never_called_gone(tmp_path: Path) -> None:
    api, _window, path, _token = _saved_project(tmp_path / "proj")
    assert "folder_missing" not in api.path_status(path)
    assert folder_missing(path) is False
    # A file where the folder should be: the folder is not there.
    blocker = tmp_path / "blocker"
    blocker.write_text("x", encoding="utf-8")
    assert folder_missing(str(blocker / "x.dwk")) is True


def test_a_share_that_is_not_there_is_offline_not_a_deleted_folder(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = unmounted_volume_path(monkeypatch)
    out = DesktopApi().path_status(path)
    assert out["state"] == "offline"
    assert "folder_missing" not in out
    assert folder_missing(path) is False


def test_a_folder_that_cannot_be_looked_at_is_not_called_gone(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    target = tmp_path / "locked" / "x.dwk"
    real_stat = os.stat

    def denied(path: Any, *a: Any, **kw: Any) -> Any:
        if str(path) == str(tmp_path / "locked"):
            raise PermissionError(13, "Permission denied", str(path))
        return real_stat(path, *a, **kw)

    monkeypatch.setattr(os, "stat", denied)
    assert folder_missing(str(target)) is False


def test_the_save_dialog_opens_in_the_nearest_folder_that_is_left(tmp_path: Path) -> None:
    api, window, path, _token = _saved_project(tmp_path / "proj")
    deep = tmp_path / "proj" / "a" / "b"
    shutil.rmtree(tmp_path / "proj")

    api.save_file_dialog("x.dwk", str(deep))
    assert window.calls[-1]["directory"] == str(tmp_path)
    assert os.path.isdir(window.calls[-1]["directory"])
    assert path.startswith(str(tmp_path))


@pytest.mark.parametrize(
    "method", ["pick_files", "pick_directory", "pick_relink_directory", "open_project_file"]
)
def test_every_dialog_opens_in_a_folder_that_exists(tmp_path: Path, method: str) -> None:
    window = FakeWindow(None)  # cancelled: only where it opened matters
    api = DesktopApi()
    api.attach(window)
    getattr(api, method)(str(tmp_path / "gone" / "deeper"))
    assert window.calls[0]["directory"] == str(tmp_path)


def test_the_pack_dialog_opens_in_a_folder_that_exists(tmp_path: Path) -> None:
    window = FakeWindow(None)
    api = DesktopApi()
    api.attach(window)
    api.pick_pack_destination(str(tmp_path / "gone"))
    assert window.calls[0]["directory"] == str(tmp_path)


def test_start_directory_keeps_a_folder_that_is_there(tmp_path: Path) -> None:
    assert start_directory(str(tmp_path)) == str(tmp_path)
    assert start_directory("") == os.getcwd()


def test_start_directory_does_not_walk_up_a_share_that_is_not_there(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Every look at an address that does not answer can take most of a minute."""
    folder = os.path.dirname(unmounted_volume_path(monkeypatch))
    looked: list[str] = []
    real_isdir = os.path.isdir

    def isdir(path: Any) -> bool:
        looked.append(str(path))
        return real_isdir(path)

    monkeypatch.setattr(os.path, "isdir", isdir)
    assert start_directory(os.path.join(folder, "a", "b", "c")) == os.getcwd()
    assert len(looked) <= 3  # the folder itself, then the volume: never each level


def test_start_directory_survives_a_name_that_is_not_a_path() -> None:
    assert start_directory("bad\x00name") == os.getcwd()


def test_a_share_that_does_not_answer_is_looked_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every look at it can take most of a minute: the drive first, then nothing."""
    looked: list[str] = []
    monkeypatch.setattr(common, "volume_present", lambda p: looked.append("volume") is not None)
    monkeypatch.setattr(common.os.path, "isdir", lambda p: looked.append(p) is not None)
    assert common.start_directory("/net/gone/proj") == os.getcwd()
    assert looked == ["volume"]
