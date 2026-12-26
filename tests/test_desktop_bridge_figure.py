"""Figure export through the desktop bridge: where a file may be written.

The page sends bytes, a format, a title and the project / source it is about.
It never sends a destination: the folder comes from a grant this process
already holds, or from a Save dialog the person answers, and an unasked write
only ever creates a new file."""

from __future__ import annotations

import json
import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from quantized import desktop_consent as consent
from quantized.desktop_bridge import DesktopApi

PDF = b"%PDF-1.7\nfigure"
MAGIC = {
    "pdf": PDF,
    "svg": b'<?xml version="1.0"?><svg/>',
    "eps": b"%!PS-Adobe-3.0 EPSF-3.0\n",
    "png": b"\x89PNG\r\n\x1a\nrest",
    "tiff": b"II*\x00rest",
}


class Window:
    def __init__(self) -> None:
        self.answer: str | None = None
        self.asked: list[dict[str, Any]] = []

    def create_file_dialog(self, _kind: int, **kwargs: Any) -> list[str] | None:
        self.asked.append(kwargs)
        return None if self.answer is None else [self.answer]


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    consent.clear_consent()
    yield
    consent.clear_consent()


@pytest.fixture
def window() -> Window:
    return Window()


@pytest.fixture
def api(window: Window) -> DesktopApi:
    return DesktopApi(window=window)


def project(folder: Path, name: str = "p.dwk") -> str:
    """A project the person saved or opened: a write grant for that one file."""
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    path.write_text("{}")
    granted = consent.grant_write_path(str(path))
    assert granted is not None
    return granted


def imported(folder: Path, name: str = "run.csv") -> str:
    """A data file the person picked: read consent for that one file."""
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    path.write_text("x,y\n1,2\n")
    return consent.grant_paths([str(path)])[0]


def write(api: DesktopApi, content: bytes = PDF, **over: Any) -> dict[str, Any]:
    args: dict[str, Any] = {
        "fmt": "pdf",
        "name": "My graph",
        "graph": "g1",
        "project_path": "",
        "source_path": "",
        "picked": False,
    }
    args.update(over)
    return api.write_figure(content, **args)


def files(folder: Path) -> list[str]:
    return sorted(p.name for p in folder.iterdir())


# -- where the file goes ------------------------------------------------------


def test_a_saved_project_writes_beside_the_project_file(api: DesktopApi, tmp_path: Path) -> None:
    proj = project(tmp_path / "proj")
    out = write(api, project_path=proj, source_path=imported(tmp_path / "data"))
    assert out == {"ok": True, "path": str(tmp_path / "proj" / "My graph.pdf")}
    assert (tmp_path / "proj" / "My graph.pdf").read_bytes() == PDF
    assert files(tmp_path / "data") == ["run.csv"]


def test_an_unsaved_project_writes_beside_the_imported_data(
    api: DesktopApi, tmp_path: Path
) -> None:
    out = write(api, source_path=imported(tmp_path / "data"))
    assert out["path"] == str(tmp_path / "data" / "My graph.pdf")


def test_nothing_known_asks_for_a_dialog_and_writes_nothing(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    assert write(api) == {"ok": False, "needs_dialog": True}
    assert window.asked == []  # the write itself never opens a dialog
    assert files(tmp_path) == []


def test_the_last_export_folder_of_this_graph_in_this_project_wins(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    proj = project(tmp_path / "proj")
    (tmp_path / "figs").mkdir()
    window.answer = str(tmp_path / "figs" / "chosen.pdf")
    assert api.pick_figure_file("pdf", "My graph", "g1", proj, "")["path"] == window.answer
    assert write(api, project_path=proj, picked=True)["path"] == window.answer
    again = write(api, project_path=proj)
    assert again["path"] == str(tmp_path / "figs" / "My graph.pdf")
    # Another graph of the same project has no last export of its own.
    other = write(api, project_path=proj, graph="g2")
    assert other["path"] == str(tmp_path / "proj" / "My graph.pdf")


def test_an_export_made_in_another_project_is_not_followed(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    one = project(tmp_path / "one")
    two = project(tmp_path / "two")
    (tmp_path / "figs").mkdir()
    window.answer = str(tmp_path / "figs" / "a.pdf")
    api.pick_figure_file("pdf", "a", "g1", one, "")
    write(api, project_path=one, picked=True)
    assert write(api, project_path=two)["path"] == str(tmp_path / "two" / "My graph.pdf")


def test_a_last_folder_that_is_gone_falls_to_the_project_folder(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    proj = project(tmp_path / "proj")
    (tmp_path / "figs").mkdir()
    window.answer = str(tmp_path / "figs" / "a.pdf")
    api.pick_figure_file("pdf", "a", "g1", proj, "")
    write(api, project_path=proj, picked=True)
    (tmp_path / "figs" / "a.pdf").unlink()
    (tmp_path / "figs").rmdir()
    assert write(api, project_path=proj)["path"] == str(tmp_path / "proj" / "My graph.pdf")


@pytest.mark.skipif(os.name == "nt" or os.geteuid() == 0, reason="needs a folder chmod can lock")
def test_a_project_folder_that_takes_no_files_asks_for_a_dialog(
    api: DesktopApi, tmp_path: Path
) -> None:
    proj = project(tmp_path / "proj")
    data = imported(tmp_path / "data")
    (tmp_path / "proj").chmod(0o500)
    try:
        # A saved project never falls through to the import folder.
        assert write(api, project_path=proj, source_path=data) == {
            "ok": False,
            "needs_dialog": True,
        }
    finally:
        (tmp_path / "proj").chmod(0o700)


def test_a_write_refused_by_the_folder_asks_for_a_dialog(
    api: DesktopApi, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data = imported(tmp_path / "data")
    real = os.open

    def refuse(path: Any, flags: int, *rest: Any) -> int:
        if flags & os.O_EXCL:
            raise PermissionError(13, "denied", str(path))
        return real(path, flags, *rest)

    monkeypatch.setattr(os, "open", refuse)
    assert write(api, source_path=data) == {"ok": False, "needs_dialog": True}
    assert files(tmp_path / "data") == ["run.csv"]


# -- never overwrite ----------------------------------------------------------


def test_an_existing_name_gets_a_number_and_is_left_alone(
    api: DesktopApi, tmp_path: Path
) -> None:
    data = imported(tmp_path / "data")
    (tmp_path / "data" / "My graph.pdf").write_bytes(b"mine")
    first = write(api, source_path=data)
    second = write(api, source_path=data)  # the same graph again: still a new file
    assert Path(first["path"]).name == "My graph (2).pdf"
    assert Path(second["path"]).name == "My graph (3).pdf"
    assert (tmp_path / "data" / "My graph.pdf").read_bytes() == b"mine"


def test_a_failed_write_leaves_no_file_and_keeps_what_was_there(
    api: DesktopApi, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data = imported(tmp_path / "data")

    def full(_fd: int) -> None:
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(os, "fsync", full)
    out = write(api, source_path=data)
    assert out["ok"] is False and out["cause"] == "disk full"
    assert files(tmp_path / "data") == ["run.csv"]


# -- the page cannot choose ---------------------------------------------------


def test_a_project_path_without_a_grant_names_no_folder(api: DesktopApi, tmp_path: Path) -> None:
    (tmp_path / "secret").mkdir()
    (tmp_path / "secret" / "p.dwk").write_text("{}")
    data = imported(tmp_path / "data")
    out = write(api, project_path=str(tmp_path / "secret" / "p.dwk"), source_path=data)
    assert out == {"ok": False, "needs_dialog": True}
    assert files(tmp_path / "secret") == ["p.dwk"]


def test_a_source_path_without_a_grant_names_no_folder(api: DesktopApi, tmp_path: Path) -> None:
    (tmp_path / "secret").mkdir()
    (tmp_path / "secret" / "x.csv").write_text("x")
    out = write(api, source_path=str(tmp_path / "secret" / "x.csv"))
    assert out == {"ok": False, "needs_dialog": True}
    assert files(tmp_path / "secret") == ["x.csv"]


def test_a_relink_folder_grant_is_not_a_source_grant(api: DesktopApi, tmp_path: Path) -> None:
    (tmp_path / "root").mkdir()
    (tmp_path / "root" / "x.csv").write_text("x")
    consent.grant_read_dir(str(tmp_path / "root"))
    assert write(api, source_path=str(tmp_path / "root" / "x.csv"))["needs_dialog"] is True


@pytest.mark.parametrize(
    "name", ["../../up", "a/b", "c:\\windows\\x", "..", "  ", "CON", "n" * 400, "bad\x00name"]
)
def test_a_title_cannot_leave_the_folder(api: DesktopApi, tmp_path: Path, name: str) -> None:
    data = imported(tmp_path / "data")
    out = write(api, source_path=data, name=name)
    assert out["ok"] is True, out
    written = Path(out["path"])
    assert written.parent == tmp_path / "data"
    assert written.suffix == ".pdf"
    assert len(written.name.encode()) <= 255
    assert not written.name.startswith(".")


@pytest.mark.parametrize("fmt", sorted(MAGIC))
def test_every_figure_format_writes_with_its_own_extension(
    api: DesktopApi, tmp_path: Path, fmt: str
) -> None:
    out = write(api, MAGIC[fmt], fmt=fmt, source_path=imported(tmp_path / "data"))
    assert out["path"].endswith(f"My graph.{fmt}")


@pytest.mark.parametrize(
    ("fmt", "content"),
    [("exe", PDF), ("dwk", b"{}"), ("pdf", b"#!/bin/sh\n"), ("png", PDF), ("svg", b"<html>")],
)
def test_only_a_figure_is_written(
    api: DesktopApi, tmp_path: Path, fmt: str, content: bytes
) -> None:
    out = write(api, content, fmt=fmt, source_path=imported(tmp_path / "data"))
    assert out["ok"] is False and "not a figure" in out["error"]
    assert files(tmp_path / "data") == ["run.csv"]


def test_picked_without_a_dialog_answer_writes_nothing(api: DesktopApi, tmp_path: Path) -> None:
    out = write(api, source_path=imported(tmp_path / "data"), picked=True)
    assert out["ok"] is False
    assert files(tmp_path / "data") == ["run.csv"]


def test_a_dialog_answer_is_spent_once_and_only_for_its_format(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    window.answer = str(tmp_path / "a.pdf")
    api.pick_figure_file("pdf", "a", "g1", "", "")
    assert write(api, MAGIC["png"], fmt="png", picked=True)["ok"] is False
    api.pick_figure_file("pdf", "a", "g1", "", "")
    assert write(api, picked=True)["ok"] is True
    assert write(api, picked=True)["ok"] is False


def test_the_dialog_answer_may_replace_the_file_the_person_chose(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    (tmp_path / "a.pdf").write_bytes(b"old")
    window.answer = str(tmp_path / "a.pdf")
    api.pick_figure_file("pdf", "a", "g1", "", "")
    assert write(api, picked=True)["path"] == str(tmp_path / "a.pdf")
    assert (tmp_path / "a.pdf").read_bytes() == PDF


def test_a_name_the_dialog_did_not_confirm_is_not_replaced(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    (tmp_path / "a.pdf").write_bytes(b"old")
    window.answer = str(tmp_path / "a")  # no extension: "a.pdf" was never confirmed
    assert api.pick_figure_file("pdf", "a", "g1", "", "")["path"] == str(tmp_path / "a (2).pdf")
    assert write(api, picked=True)["path"] == str(tmp_path / "a (2).pdf")
    assert (tmp_path / "a.pdf").read_bytes() == b"old"


def test_an_imported_file_is_never_replaced(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    scan = tmp_path / "scan.png"
    scan.write_bytes(MAGIC["png"] + b"data")
    window.answer = str(scan)
    api.pick_files()
    out = api.pick_figure_file("png", "scan", "g1", "", "")
    assert out["path"] is None and "imported" in out["error"]
    assert scan.read_bytes() == MAGIC["png"] + b"data"


def test_cancelling_the_dialog_is_not_an_error(api: DesktopApi, window: Window) -> None:
    assert api.pick_figure_file("pdf", "a", "g1", "", "") == {"path": None}
    assert write(api, picked=True)["ok"] is False


def test_the_dialog_opens_in_the_folder_the_rule_names(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    proj = project(tmp_path / "proj")
    api.pick_figure_file("svg", "My graph", "g1", proj, "")
    assert window.asked[0]["directory"] == str(tmp_path / "proj")
    assert window.asked[0]["save_filename"] == "My graph.svg"


def test_the_write_grants_no_other_access(api: DesktopApi, tmp_path: Path) -> None:
    out = write(api, source_path=imported(tmp_path / "data"))
    assert not consent.is_consented(out["path"])
    assert not consent.is_write_consented(out["path"])
    assert json.dumps(out)  # a plain dict, as the route returns it


@pytest.mark.skipif(os.name == "nt", reason="POSIX permission bits")
def test_a_chosen_file_gets_ordinary_permissions_and_keeps_its_own(
    api: DesktopApi, window: Window, tmp_path: Path
) -> None:
    plain = tmp_path / "plain"
    plain.write_bytes(b"x")
    old = tmp_path / "old.pdf"
    old.write_bytes(b"old")
    old.chmod(0o640)
    for name, mode in (("new.pdf", plain.stat().st_mode), ("old.pdf", old.stat().st_mode)):
        window.answer = str(tmp_path / name)
        api.pick_figure_file("pdf", "a", "g1", "", "")
        write(api, picked=True)
        assert (tmp_path / name).stat().st_mode == mode, name
