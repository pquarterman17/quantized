"""An opened project is saved in place by Ctrl+S; a file imported from never is.
The grant is for the one path the person opened as a project, and nothing the
page can call widens it."""

from __future__ import annotations

import json
import os
import stat
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from quantized import desktop_project_open as project_open
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import clear_consent, grant_paths
from quantized.desktop_project_file import WORKSPACE_FORMAT, WORKSPACE_VERSIONS


class FakeWindow:
    def __init__(self) -> None:
        self.pick: Path | None = None

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        return [str(self.pick)] if self.pick else None


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


def _doc(tag: str) -> str:
    version = max(WORKSPACE_VERSIONS)
    return json.dumps({"format": WORKSPACE_FORMAT, "version": version, "datasets": [], "t": tag})


def _project(folder: Path, name: str = "run.dwk") -> Path:
    path = folder / name
    path.write_text(_doc("on disk"), encoding="utf-8")
    return path


def _api(pick: Path | None = None) -> tuple[DesktopApi, FakeWindow]:
    api, window = DesktopApi(), FakeWindow()
    window.pick = pick
    api.attach(window)
    return api, window


def _open(api: DesktopApi) -> tuple[str, str]:
    """Open as the page does: read, look, take the lock."""
    path = str(api.open_project_file()["path"])
    look = api.project_lock_read(path)
    assert "writable" not in look, look
    lock = api.project_lock_acquire(path)
    assert lock["acquired"] is True
    return path, lock["record"]["token"]


def test_an_opened_project_is_saved_in_place_with_no_dialog(tmp_path: Path) -> None:
    api, _ = _api(_project(tmp_path))
    path, token = _open(api)
    assert api.write_project_file(path, _doc("edited"), token, quick=True)["ok"] is True
    assert json.loads(Path(path).read_text(encoding="utf-8"))["t"] == "edited"
    assert "writable" not in api.project_lock_read(path)


def test_changed_by_another_program_since_the_open_is_asked_about(tmp_path: Path) -> None:
    api, _ = _api(_project(tmp_path))
    path, token = _open(api)
    Path(path).write_text(_doc("theirs, longer than before"), encoding="utf-8")
    assert api.project_lock_read(path)["reason"] == "changed on disk"
    refused = api.write_project_file(path, _doc("mine"), token, quick=True)
    assert refused == {"ok": False, "error": "changed on disk"}
    assert "theirs" in Path(path).read_text(encoding="utf-8")


def test_reading_the_project_again_does_not_adopt_what_was_not_loaded(tmp_path: Path) -> None:
    """Reopen, then decline "Replace": the window still holds the older content."""
    api, _ = _api(_project(tmp_path))
    path, token = _open(api)
    Path(path).write_text(_doc("theirs, longer than before"), encoding="utf-8")
    api.read_project_file(path)  # read, never loaded: no lock bind follows
    assert api.write_project_file(path, _doc("mine"), token, quick=True)["ok"] is False
    assert "theirs" in Path(path).read_text(encoding="utf-8")


def test_a_second_window_sees_the_lock_and_cannot_write(tmp_path: Path) -> None:
    dwk = _project(tmp_path)
    first, _ = _api(dwk)
    _open(first)
    clear_consent()  # the second window is another process: it has none of this
    second, _ = _api(dwk)
    path = str(second.open_project_file()["path"])
    assert second.project_lock_read(path)["record"] is not None
    assert second.project_lock_acquire(path)["acquired"] is False
    # Holding no lock, it has no token, and it may not write without one.
    refused = second.write_project_file(path, _doc("x"), quick=True)
    assert refused == {"ok": False, "error": "not saved here"}
    assert "on disk" in dwk.read_text(encoding="utf-8")


def test_reading_a_path_the_page_may_read_never_makes_it_writable(tmp_path: Path) -> None:
    dwk = _project(tmp_path, "data.json")  # a valid workspace, picked for import only
    api, _ = _api(dwk)
    path = api.pick_files()["paths"][0]
    assert api.read_project_file(path)["content"]
    assert api.project_lock_acquire(path)["acquired"] is False
    assert api.write_project_file(path, _doc("x"))["ok"] is False
    other = _project(tmp_path, "other.dwk")
    granted = grant_paths([str(other)])[0]  # readable, never opened by the person
    api.read_project_file(granted)
    assert api.write_project_file(granted, _doc("x"))["ok"] is False
    assert json.loads(other.read_text(encoding="utf-8"))["t"] == "on disk"


def test_an_appended_project_is_data_and_is_never_written(tmp_path: Path) -> None:
    api, window = _api(_project(tmp_path))
    path = str(api.open_project_file(append=True)["path"])
    assert api.write_project_file(path, _doc("x"))["ok"] is False
    window.pick = Path(path)
    assert "imported from" in api.save_file_dialog("run.dwk")["error"]


def test_a_file_that_is_no_workspace_gets_no_write_grant(tmp_path: Path) -> None:
    plain = tmp_path / "plain.json"
    plain.write_text('{"a": 1}', encoding="utf-8")
    api, _ = _api(plain)
    path = str(api.open_project_file()["path"])
    assert api.write_project_file(path, _doc("x"))["ok"] is False


@pytest.mark.parametrize("name", ["run.opj", "run.opju", "data.csv", "data.json"])
def test_an_imported_file_is_refused_by_the_dialog_and_by_a_direct_write(
    tmp_path: Path, name: str
) -> None:
    source = tmp_path / name
    source.write_bytes(b"raw")
    api, window = _api(source)
    api.pick_files()
    out = api.save_file_dialog("run.dwk")
    assert out["path"] is None and out["choose_again"] is True
    assert out["error"] == (
        f"refusing to save — {name} is a file you imported from. Choose another name."
    )
    # Even holding write consent for it (a grant from before the import).
    from quantized.desktop_consent import grant_write_path

    granted = grant_write_path(str(source))
    assert api.write_project_file(str(granted), _doc("x"))["ok"] is False
    assert source.read_bytes() == b"raw"


def test_the_same_file_under_another_spelling_is_still_the_imported_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    source = tmp_path / "Data.json"
    source.write_bytes(b"raw")
    project_open.note_imported([str(source)])
    monkeypatch.chdir(tmp_path)
    assert project_open.refusal(os.path.realpath("Data.json")) is not None  # relative
    hard = tmp_path / "other.dwk"
    os.link(source, hard)
    assert "imported from" in str(project_open.refusal(str(hard)))
    link = tmp_path / "link.dwk"
    try:
        link.symlink_to(source)
    except OSError:
        pass  # no symlink right on this account
    else:
        assert "imported from" in str(project_open.refusal(os.path.realpath(link)))
    if os.path.exists(tmp_path / "data.JSON"):  # a file system that ignores case
        assert "imported from" in str(project_open.refusal(str(tmp_path / "data.JSON")))


def test_the_import_route_marks_its_file(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from quantized.app import app

    source = tmp_path / "scan.csv"
    source.write_text("x,y\n1,2\n2,3\n", encoding="utf-8")
    with TestClient(app) as client:
        assert client.post("/api/parsers/import", json={"path": str(source)}).status_code == 200
    assert "imported from" in str(project_open.refusal(os.path.realpath(source)))


def test_a_name_that_is_no_project_name_is_refused(tmp_path: Path) -> None:
    api, window = _api(tmp_path / "notes.txt")
    out = api.save_file_dialog("run.dwk")
    assert out["choose_again"] is True and "not a project file name" in out["error"]


@pytest.mark.parametrize("what", ["file", "folder"])
def test_an_opened_project_that_cannot_be_written_says_so_at_save(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, what: str
) -> None:
    dwk = _project(tmp_path)
    api, _ = _api(dwk)
    path = str(api.open_project_file()["path"])
    if what == "file":
        dwk.chmod(stat.S_IREAD)
    else:
        def denied(*a: Any, **k: Any) -> Any:
            raise PermissionError(13, "denied")

        monkeypatch.setattr(project_open.tempfile, "mkstemp", denied)
    try:
        look = api.project_lock_read(path)
        assert look["writable"] is False and look["reason"] == "cannot write"
    finally:
        dwk.chmod(stat.S_IREAD | stat.S_IWRITE)
