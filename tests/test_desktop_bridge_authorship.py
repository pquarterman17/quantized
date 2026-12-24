"""Read eligibility and page-authored project content: what the page writes
never establishes eligibility; it can only keep or restore what already held
(``quantized.desktop_consent_sources``). Direct ``DesktopApi`` calls; only the
dialogs are faked."""

from __future__ import annotations

import json
import os
import shutil
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from quantized import desktop_bridge as bridge_module
from quantized import desktop_consent_sources as sources_module
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import (
    clear_consent,
    consented_path,
    declared_source_count,
    is_declared_source,
)


class FakeWindow:
    def __init__(self) -> None:
        self.result: Any = None

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        return self.result


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


class Desk:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.window = FakeWindow()
        self.api = DesktopApi(window=self.window)

    def file(self, name: str, text: str = "x,y\n1,2\n") -> Path:
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def _choose(self, path: Path) -> None:
        self.window.result = [str(path)]

    def import_files(self, *paths: Path) -> None:
        self.window.result = [str(p) for p in paths]
        self.api.pick_files()

    def save_as(self, path: Path, content: str) -> str:
        self._choose(path)
        granted = self.api.save_file_dialog()["path"]
        assert granted is not None
        assert self.api.write_project_file(granted, content)["ok"]
        return str(granted)

    def open(self, path: Path) -> None:
        self._choose(path)
        assert "content" in self.api.open_project_file()

    def read(self, path: str | Path) -> None:
        assert "content" in self.api.read_project_file(str(path))

    def granted(self, *paths: str | Path) -> list[str]:
        return list(self.api.grant_source_paths([str(p) for p in paths])["paths"])


@pytest.fixture
def desk(tmp_path: Path) -> Desk:
    return Desk(tmp_path)


def _workspace(*sources: str | Path, kind: str = "path", marker: str = "") -> str:
    return json.dumps(
        {
            "format": "quantized-workspace",
            "version": 4,
            "marker": marker,
            "datasets": [{"source": {"kind": kind, "path": str(p)}} for p in sources],
        }
    )


def _real(*paths: str | Path) -> list[str]:
    return [os.path.realpath(p) for p in paths]


def _not_readable(desk: Desk, path: Path) -> None:
    assert desk.granted(path) == []
    assert consented_path(os.path.realpath(path)) is None


# -- page-authored content adds nothing --------------------------------------


def test_reading_back_written_content_adds_no_eligibility(desk: Desk) -> None:
    other = desk.file("other.csv")
    project = desk.save_as(desk.root / "w.dwk", _workspace(other))
    desk.read(project)
    assert declared_source_count() == 0
    _not_readable(desk, other)
    # ... and it stays write-protected, as every named source is
    assert is_declared_source(os.path.realpath(other))


def test_a_person_reopening_a_written_project_is_still_restricted(desk: Desk) -> None:
    other = desk.file("other.csv")
    project = desk.save_as(desk.root / "w.dwk", _workspace(other))
    desk.open(Path(project))
    _not_readable(desk, other)


def test_rewriting_a_project_the_person_opened_adds_nothing(desk: Desk) -> None:
    mine, other = desk.file("mine.csv"), desk.file("other.csv")
    project = desk.file("a.dwk", _workspace(mine))
    desk.open(project)
    desk.save_as(project, _workspace(mine, other))
    desk.read(project)
    assert desk.granted(mine, other) == _real(mine)
    desk.open(project)
    assert desk.granted(other) == []


@pytest.mark.parametrize("alias", ["symlink", "symlinked_dir", "hard_link", "copy", "rename"])
def test_another_name_for_written_content_is_still_page_authored(
    desk: Desk, alias: str
) -> None:
    other = desk.file("other.csv")
    (desk.root / "sub").mkdir()
    project = Path(desk.save_as(desk.root / "sub" / "w.dwk", _workspace(other)))
    second = desk.root / "second.dwk"
    try:
        if alias == "symlink":
            second.symlink_to(project)
        elif alias == "symlinked_dir":
            (desk.root / "linkdir").symlink_to(project.parent, target_is_directory=True)
            second = desk.root / "linkdir" / "w.dwk"
        elif alias == "hard_link":
            os.link(project, second)
        elif alias == "copy":
            shutil.copyfile(project, second)
        else:
            project.rename(second)
    except (OSError, NotImplementedError):
        pytest.skip(f"{alias} not supported here")
    desk.open(second)
    _not_readable(desk, other)


def test_a_hard_link_to_a_written_path_is_page_authored_after_it_changes(desk: Desk) -> None:
    """Identity, not only content: the file is edited after the write."""
    other = desk.file("other.csv")
    project = Path(desk.save_as(desk.root / "w.dwk", _workspace()))
    second = desk.root / "second.dwk"
    try:
        os.link(project, second)
    except (OSError, NotImplementedError):
        pytest.skip("hard links not supported here")
    second.write_text(_workspace(other), encoding="utf-8")
    desk.open(second)
    _not_readable(desk, other)


@pytest.mark.parametrize("failing", ["replace", "after_replace"])
def test_a_write_that_fails_midway_still_counts_as_page_authored(
    desk: Desk, monkeypatch: pytest.MonkeyPatch, failing: str
) -> None:
    other = desk.file("other.csv")
    project = desk.file("w.dwk", _workspace())
    desk.open(project)
    desk._choose(project)
    desk.api.save_file_dialog()
    real = bridge_module.atomic_replace_file

    def _boom(*args: Any, **kwargs: Any) -> None:
        if failing == "after_replace":
            real(*args, **kwargs)
        raise OSError("disk full")

    monkeypatch.setattr(bridge_module, "atomic_replace_file", _boom)
    assert desk.api.write_project_file(str(project), _workspace(other))["ok"] is False
    desk.read(project)
    _not_readable(desk, other)


def test_a_chain_of_writes_and_reads_only_narrows(desk: Desk) -> None:
    one, two, other = desk.file("1.csv"), desk.file("2.csv"), desk.file("other.csv")
    desk.open(desk.file("a.dwk", _workspace(one, two)))
    b = desk.save_as(desk.root / "b.dwk", _workspace(one, other))
    desk.read(b)
    assert declared_source_count() == 1
    c = desk.save_as(desk.root / "c.dwk", _workspace(one, two, other, marker="c"))
    desk.read(c)
    assert declared_source_count() == 1  # `two` was dropped and does not return
    desk.read(b)
    assert desk.granted(one, two, other) == _real(one)


@pytest.mark.parametrize("escape", ["absolute", "dotdot", "symlink"])
def test_bundle_sources_cannot_reach_outside_what_was_eligible(desk: Desk, escape: str) -> None:
    other = desk.file("other.csv")
    bundle = desk.root / "bundle"
    bundle.mkdir()
    if escape == "absolute":
        rel = str(other)
    elif escape == "dotdot":
        rel = "../other.csv"
    else:
        try:
            (bundle / "link.csv").symlink_to(other)
        except (OSError, NotImplementedError):
            pytest.skip("symlinks not supported here")
        rel = "link.csv"
    project = desk.save_as(bundle / "w.dwk", _workspace(rel, kind="bundle"))
    desk.read(project)
    assert declared_source_count() == 0
    _not_readable(desk, other)


def test_a_bundle_source_inside_a_written_bundle_is_not_eligible_by_itself(
    desk: Desk,
) -> None:
    inside = desk.file("bundle/sources/in.csv")
    content = _workspace("sources/in.csv", kind="bundle")
    project = desk.save_as(desk.root / "bundle" / "w.dwk", content)
    desk.read(project)
    _not_readable(desk, inside)


def test_a_file_only_a_save_dialog_covers_is_restricted(desk: Desk) -> None:
    """Choosing a save destination is not opening it."""
    other = desk.file("other.csv")
    existing = desk.file("existing.dwk", _workspace(other))
    desk._choose(existing)
    desk.api.save_file_dialog()
    desk.read(existing)
    _not_readable(desk, other)


def test_pack_preview_reports_an_added_source_as_not_consented(desk: Desk) -> None:
    other = desk.file("other.csv")
    project = desk.save_as(desk.root / "w.dwk", _workspace(other))
    desk.read(project)
    (desk.root / "dest").mkdir()
    desk.window.result = [str(desk.root / "dest")]
    parent = desk.api.pick_pack_destination()["path"]
    preview = desk.api.pack_preview(_workspace(other), "p", parent)
    row = preview["manifest"]["sources"][0]
    assert row["status"] == "not_consented"
    assert row["size"] is None and row["checksum"] is None


def test_source_write_protection_is_not_narrowed(desk: Desk) -> None:
    other = desk.file("other.csv")
    project = desk.save_as(desk.root / "w.dwk", _workspace(other))
    desk.read(project)
    desk._choose(other)
    assert desk.api.save_file_dialog()["path"] is None


# -- ordinary flows ----------------------------------------------------------


def test_a_person_opening_an_unwritten_project_declares_all_it_names(desk: Desk) -> None:
    source = desk.file("run.csv")
    desk.open(desk.file("a.dwk", _workspace(source)))
    assert desk.granted(source) == _real(source)


def test_imported_files_stay_eligible_after_save_and_reread(desk: Desk) -> None:
    one, two = desk.file("1.csv"), desk.file("2.csv")
    desk.import_files(one, two)
    desk.read(desk.save_as(desk.root / "w.dwk", _workspace(one, two)))
    assert desk.granted(one, two) == _real(one, two)


def test_opened_sources_stay_eligible_through_save_as(desk: Desk) -> None:
    source = desk.file("run.csv")
    a = desk.file("a.dwk", _workspace(source))
    desk.open(a)
    b = desk.save_as(desk.root / "b.dwk", _workspace(source, marker="b"))
    desk.read(b)
    assert desk.granted(source) == _real(source)
    desk.open(Path(b))
    assert desk.granted(source) == _real(source)
    desk.open(a)  # never written here, so it declares all it names
    assert desk.granted(source) == _real(source)


@pytest.mark.parametrize("close_panel", [True, False])
def test_a_relinked_source_stays_eligible_after_save_and_reopen(
    desk: Desk, close_panel: bool
) -> None:
    moved = desk.file("moved/run.csv")
    desk.open(desk.file("a.dwk", _workspace(desk.root / "gone" / "run.csv")))
    desk.window.result = [str(desk.root / "moved")]
    assert desk.api.pick_relink_directory()["path"] is not None
    assert desk.api.probe_source(str(moved))["state"] == "ok"  # preview + commit
    if close_panel:
        desk.api.revoke_relink_dir()  # a completed commit closes the panel
    b = desk.save_as(desk.root / "a2.dwk", _workspace(moved))
    desk.read(b)
    desk.read(b)
    assert desk.granted(moved) == _real(moved)


def test_a_probe_outside_a_relink_folder_adds_nothing(desk: Desk) -> None:
    other = desk.file("other.csv")
    (desk.root / "picked").mkdir()
    desk.window.result = [str(desk.root / "picked")]
    desk.api.pick_relink_directory()
    assert desk.api.probe_source(str(other))["state"] == "ok"
    desk.read(desk.save_as(desk.root / "w.dwk", _workspace(other)))
    _not_readable(desk, other)


def test_relink_inspection_does_not_outlive_the_open_project(desk: Desk) -> None:
    moved = desk.file("moved/run.csv")
    desk.window.result = [str(desk.root / "moved")]
    desk.api.pick_relink_directory()
    desk.api.probe_source(str(moved))
    desk.api.revoke_relink_dir()
    desk.open(desk.file("other.dwk", _workspace()))
    desk.read(desk.save_as(desk.root / "w.dwk", _workspace(moved)))
    _not_readable(desk, moved)


def test_a_packed_project_opened_in_session_keeps_its_bundle_sources(desk: Desk) -> None:
    source = desk.file("run.csv")
    desk.open(desk.file("a.dwk", _workspace(source)))
    (desk.root / "dest").mkdir()
    desk.window.result = [str(desk.root / "dest")]
    parent = desk.api.pick_pack_destination()["path"]
    content = _workspace(source)
    preview = desk.api.pack_preview(content, "p", parent)
    assert desk.api.pack_start(preview["token"], content, True) == {"ok": True}
    deadline = time.monotonic() + 30
    while (status := desk.api.pack_status())["phase"] == "packing":
        assert time.monotonic() < deadline
        time.sleep(0.01)
    assert status["phase"] == "completed", status
    bundle = desk.root / "dest" / "p"
    packed = json.loads((bundle / "p.dwk").read_text(encoding="utf-8"))
    copy = bundle / packed["datasets"][0]["source"]["path"]
    desk.open(desk.file("unrelated.dwk", _workspace()))
    desk.open(bundle / "p.dwk")
    assert desk.granted(copy) == _real(copy)
    assert desk.granted(source) == []  # not named by the packed project


@pytest.mark.parametrize("moved", [False, True], ids=["in_place", "moved"])
def test_the_published_project_file_is_page_authored(desk: Desk, moved: bool) -> None:
    """Sources the pack did not copy stay as the page wrote them."""
    source, absent = desk.file("run.csv"), desk.root / "later.csv"
    desk.import_files(source)
    (desk.root / "dest").mkdir()
    desk.window.result = [str(desk.root / "dest")]
    parent = desk.api.pick_pack_destination()["path"]
    content = _workspace(source, absent)
    preview = desk.api.pack_preview(content, "p", parent)
    assert desk.api.pack_start(preview["token"], content, True) == {"ok": True}
    deadline = time.monotonic() + 30
    while (status := desk.api.pack_status())["phase"] == "packing":
        assert time.monotonic() < deadline
        time.sleep(0.01)
    assert status["phase"] == "completed", status
    absent.write_text("x\n", encoding="utf-8")
    published = desk.root / "dest" / "p" / "p.dwk"
    if moved:
        published = published.rename(desk.root / "elsewhere.dwk")
    desk.open(published)
    _not_readable(desk, absent)


# -- eligibility held at write time ------------------------------------------


def _saved_then_switched(desk: Desk) -> tuple[Path, Path, list[Path]]:
    """Open A, save it, open B. A's sources are never individually granted."""
    sources = [desk.file("1.csv"), desk.file("2.csv")]
    a = desk.file("a.dwk", _workspace(*sources))
    desk.open(a)
    desk.save_as(a, _workspace(*sources, marker="saved"))
    desk.open(desk.file("b.dwk", _workspace()))
    assert declared_source_count() == 0
    return a, desk.root, sources


@pytest.mark.parametrize("how", ["read", "open", "moved", "copied"])
def test_a_saved_project_keeps_its_sources_after_another_is_opened(
    desk: Desk, how: str
) -> None:
    a, root, sources = _saved_then_switched(desk)
    if how == "read":
        desk.read(a)
    elif how == "open":
        desk.open(a)
    elif how == "moved":
        desk.open(a.rename(root / "moved.dwk"))
    else:
        desk.open(Path(shutil.copyfile(a, root / "copy.dwk")))
    assert desk.granted(*sources) == _real(*sources)


def test_a_later_write_replaces_the_remembered_set(desk: Desk) -> None:
    one, two = desk.file("1.csv"), desk.file("2.csv")
    both = _workspace(one, two)
    desk.open(desk.file("a.dwk", _workspace(one)))
    target = desk.save_as(desk.root / "w.dwk", both)  # only `one` held
    desk.open(desk.file("b.dwk", _workspace(two)))
    desk.save_as(Path(target), both)  # same path, same bytes: only `two` holds
    desk.open(desk.file("c.dwk", _workspace()))
    desk.read(target)
    assert declared_source_count() == 1
    assert desk.granted(one, two) == _real(two)


def test_the_record_follows_the_bytes_being_read(desk: Desk) -> None:
    one, two = desk.file("1.csv"), desk.file("2.csv")
    desk.open(desk.file("a.dwk", _workspace(one)))
    first = desk.save_as(desk.root / "w.dwk", _workspace(one, two, marker="first"))
    copy = shutil.copyfile(first, desk.root / "copy.dwk")
    desk.open(desk.file("b.dwk", _workspace(two)))
    desk.save_as(Path(first), _workspace(one, two, marker="second"))
    desk.open(desk.file("c.dwk", _workspace()))
    desk.open(Path(copy))
    assert desk.granted(one, two) == _real(one)


def test_a_never_eligible_path_stays_so_through_any_sequence(desk: Desk) -> None:
    mine, other = desk.file("mine.csv"), desk.file("other.csv")
    a = desk.file("a.dwk", _workspace(mine))
    b = desk.file("b.dwk", _workspace())
    desk.open(a)
    written = [desk.save_as(desk.root / "w.dwk", _workspace(mine, other))]
    for round_ in range(3):
        desk.open(b)
        desk.read(written[-1])
        written.append(
            desk.save_as(desk.root / f"w{round_}.dwk", _workspace(mine, other, marker=str(round_)))
        )
        for project in (a, *written):
            desk.read(project) if str(project) in written else desk.open(Path(project))
            assert str(other.resolve()) not in desk.granted(other)
    assert consented_path(os.path.realpath(other)) is None


def test_write_time_records_are_capped_and_cleared(
    desk: Desk, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sources_module, "_MAX_RECORDS", 2)
    a, _, sources = _saved_then_switched(desk)
    for n in range(3):
        desk.save_as(desk.root / f"n{n}.dwk", _workspace(marker=str(n)))
    assert len(sources_module._path_records) == 2
    assert len(sources_module._digest_records) == 2
    desk.read(a)  # evicted: still page-authored, nothing remembered
    assert declared_source_count() == 0
    clear_consent()
    assert not sources_module._path_records and not sources_module._digest_records


def test_a_write_under_a_relink_folder_grant_remembers_only_probed_files(desk: Desk) -> None:
    probed, unprobed = desk.file("moved/a.csv"), desk.file("moved/b.csv")
    desk.window.result = [str(desk.root / "moved")]
    assert desk.api.pick_relink_directory()["path"] is not None
    assert desk.api.probe_source(str(probed))["state"] == "ok"
    project = desk.save_as(desk.root / "w.dwk", _workspace(probed, unprobed))  # grant live
    desk.open(desk.file("b.dwk", _workspace()))
    desk.read(project)
    assert desk.granted(probed, unprobed) == _real(probed)


# -- a source spelled through a symlinked directory --------------------------


def _linked(desk: Desk, name: str = "run.csv") -> tuple[Path, Path]:
    """A file, and the same file named through a symlinked directory."""
    real = desk.file(f"real/{name}")
    link = desk.root / "link"
    if not link.is_symlink():
        try:
            link.symlink_to(real.parent, target_is_directory=True)
        except (OSError, NotImplementedError):
            pytest.skip("symlinks not supported here")
    return real, link / name


@pytest.mark.parametrize("how", ["declared", "probed"])
def test_an_eligible_source_under_a_symlinked_directory_survives_reopen(
    desk: Desk, how: str
) -> None:
    real, spelled = _linked(desk)
    if how == "declared":
        desk.open(desk.file("t.dwk", _workspace(spelled)))
    else:
        desk.window.result = [str(real.parent)]
        assert desk.api.pick_relink_directory()["path"] is not None
        assert desk.api.probe_source(str(spelled))["state"] == "ok"
        desk.api.revoke_relink_dir()
    saved = desk.save_as(desk.root / "w.dwk", _workspace(spelled))
    desk.open(desk.file("o.dwk", _workspace()))
    desk.read(saved)  # no live read grant: only the write-time record holds it
    assert desk.granted(spelled) == _real(real)


def test_a_spelling_never_makes_an_ineligible_source_eligible(desk: Desk) -> None:
    real, spelled = _linked(desk, "other.csv")
    desk.open(desk.file("t.dwk", _workspace()))
    saved = desk.save_as(desk.root / "w.dwk", _workspace(spelled))
    desk.open(desk.file("o.dwk", _workspace()))
    desk.read(saved)
    _not_readable(desk, real)


def test_a_retargeted_directory_link_does_not_carry_eligibility(desk: Desk) -> None:
    _, spelled = _linked(desk)
    other = desk.file("elsewhere/run.csv")
    desk.open(desk.file("t.dwk", _workspace(spelled)))
    link = spelled.parent
    link.unlink()
    link.symlink_to(other.parent, target_is_directory=True)
    saved = desk.save_as(desk.root / "w.dwk", _workspace(spelled))
    desk.open(desk.file("o.dwk", _workspace()))
    desk.read(saved)
    _not_readable(desk, other)
