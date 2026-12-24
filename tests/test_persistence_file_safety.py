"""Project writes, bundle resolution and the converter's write guard."""

from __future__ import annotations

import json
import os
import stat
import sys
from pathlib import Path

import pytest

from quantized import desktop_project_file as projectfile
from quantized.io.write_guard import WriteRefused, atomic_write, check_target
from quantized.portable.layout import BUNDLE_FORMAT, MANIFEST_FILENAME
from quantized.portable.manifest import build_dry_run_manifest
from quantized.portable.project_rewrite import resolve_bundle_source
from quantized.portable.publish import atomic_replace_file, validate_bundle

posix_only = pytest.mark.skipif(sys.platform == "win32", reason="POSIX modes and symlinks")


def _mode(path: Path) -> int:
    return stat.S_IMODE(path.stat().st_mode)


@posix_only
def test_replacing_a_file_keeps_its_permissions(tmp_path: Path) -> None:
    project = tmp_path / "p.dwk"
    project.write_text("old")
    project.chmod(0o664)

    atomic_replace_file(str(tmp_path), str(project), "new", temp_prefix=".t-")

    assert project.read_text() == "new"
    assert _mode(project) == 0o664


@posix_only
def test_replacing_a_file_works_where_there_is_no_fchmod(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Windows before Python 3.13 has no ``os.fchmod``."""
    monkeypatch.delattr(os, "fchmod", raising=False)
    target = tmp_path / "p.dwk"
    target.write_bytes(b"old")
    atomic_replace_file(str(tmp_path), str(target), "new", temp_prefix=".t-")
    assert target.read_bytes() == b"new"


def test_a_new_file_gets_ordinary_permissions(tmp_path: Path) -> None:
    ordinary = tmp_path / "ordinary"
    ordinary.write_text("x")

    atomic_replace_file(str(tmp_path), str(tmp_path / "new.dwk"), "new", temp_prefix=".t-")

    assert _mode(tmp_path / "new.dwk") == _mode(ordinary)


def _bundle(root: Path, size: object = None) -> Path:
    bundle = root / "bundle"
    (bundle / "sources").mkdir(parents=True)
    (bundle / "p.dwk").write_text("{}")
    manifest = {
        "format": BUNDLE_FORMAT,
        "manifest_version": 1,
        "dry_run": False,
        "project": {"project_file": "p.dwk"},
        "sources": [{"bundle_path": "sources/a.csv", "packed": {"bytes": size}}],
    }
    (bundle / MANIFEST_FILENAME).write_text(json.dumps(manifest))
    return bundle


@posix_only
@pytest.mark.parametrize("link_the_directory", [False, True])
def test_a_bundle_source_stays_inside_the_bundle(
    tmp_path: Path, link_the_directory: bool
) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "a.csv").write_text("not part of the bundle")
    bundle = _bundle(tmp_path)
    if link_the_directory:
        (bundle / "sources").rmdir()
        (bundle / "sources").symlink_to(outside, target_is_directory=True)
    else:
        (bundle / "sources" / "a.csv").symlink_to(outside / "a.csv")

    assert resolve_bundle_source(str(bundle), "sources/a.csv") is None
    check = validate_bundle(str(bundle), verify_checksums=True)
    assert {"code": "escape_rejected", "detail": "sources/a.csv"} in check.problems


@posix_only
def test_a_bundle_reached_through_a_symlink_still_resolves(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path)
    (bundle / "sources" / "a.csv").write_text("x")
    (tmp_path / "alias").symlink_to(bundle, target_is_directory=True)

    assert resolve_bundle_source(str(tmp_path / "alias"), "sources/a.csv") is not None


@pytest.mark.parametrize("size", [float("inf"), float("nan")])
def test_validate_bundle_reports_a_non_finite_size(tmp_path: Path, size: float) -> None:
    bundle = _bundle(tmp_path, size)
    (bundle / "sources" / "a.csv").write_text("x")

    check = validate_bundle(str(bundle))

    assert [p["code"] for p in check.problems] == ["source_unreadable"]


def test_validate_bundle_reports_a_deeply_nested_manifest(tmp_path: Path) -> None:
    (tmp_path / MANIFEST_FILENAME).write_text("[" * 200_000)

    assert validate_bundle(str(tmp_path)).problems[0]["code"] == "manifest_invalid"


def test_a_long_project_name_gives_a_project_file_the_bundle_accepts() -> None:
    manifest = build_dry_run_manifest({"datasets": []}, "n" * 250, lambda _p: {})
    name = manifest["project"]["project_file"]

    assert name.endswith(".dwk")
    assert len(name.encode()) <= 200


def test_a_deeply_nested_project_is_refused_not_raised() -> None:
    content = "[" * 200_000

    assert projectfile.validate_workspace_payload(content) is not None
    assert projectfile.extract_declared_source_paths(content) == []


@pytest.mark.parametrize("version", ["true", "13.0"])
def test_a_workspace_version_must_be_an_integer(version: str) -> None:
    content = f'{{"format": "quantized-workspace", "version": {version}, "datasets": []}}'
    expected_ok = version == "13.0"  # JSON 13.0 and 13 are one number to the reader

    assert (projectfile.validate_workspace_payload(content) is None) is expected_ok


def test_overwrite_refuses_a_second_name_for_an_input(tmp_path: Path) -> None:
    source = tmp_path / "raw.dat"
    source.write_text("raw")
    alias = tmp_path / "other-name.dat"
    os.link(source, alias)

    with pytest.raises(WriteRefused):
        atomic_write(alias, lambda t: t.write_text("out"), overwrite=True, protected=[source])

    assert source.read_text() == alias.read_text() == "raw"


@posix_only
def test_overwrite_refuses_inside_a_protected_directory_by_identity(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Two spellings of one directory (case or Unicode form on some file
    systems) are modelled by making the string comparison disagree."""
    from quantized.io import write_guard

    data = tmp_path / "data"
    data.mkdir()
    (data / "a.dat").write_text("raw")
    keys = iter(["/spelled/one/way/a.dat", "/another/way"])
    monkeypatch.setattr(os.path, "normcase", lambda _p: next(keys))

    with pytest.raises(WriteRefused):
        write_guard.check_target(data / "a.dat", overwrite=True, protected=[data])


def test_a_file_system_without_file_indexes_still_allows_new_outputs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Some Windows, network and FUSE volumes report st_ino 0 for everything,
    so identity would call every pair of files the same one."""
    raw = tmp_path / "raw"
    out = tmp_path / "out"
    raw.mkdir()
    out.mkdir()
    (raw / "sample.opj").write_bytes(b"raw")
    real_stat = os.stat

    def no_index(path: object, *args: object, **kwargs: object) -> os.stat_result:
        st = real_stat(path, *args, **kwargs)  # type: ignore[call-overload]
        return os.stat_result((st.st_mode, 0, *st[2:10]))

    with monkeypatch.context() as patch:
        patch.setattr(os, "stat", no_index)
        atomic_write(
            out / "x.csv", lambda t: t.write_text("x"), protected=[raw / "sample.opj", raw]
        )
        with pytest.raises(WriteRefused):  # the path comparison still guards
            check_target(raw / "sample.opj", overwrite=True, protected=[raw / "sample.opj"])

    assert (out / "x.csv").read_text() == "x"


def test_windows_never_copies_a_mode_onto_the_temp_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """There a copied read-only bit makes the temp file undeletable."""
    target = tmp_path / "out.csv"
    target.write_text("old")
    chmods: list[object] = []

    with monkeypatch.context() as patch:
        patch.setattr(sys, "platform", "win32")
        patch.setattr(os, "chmod", lambda *args, **_kw: chmods.append(args))
        atomic_write(target, lambda t: t.write_text("new"), overwrite=True)

    assert target.read_text() == "new" and chmods == []


def test_the_input_guard_stats_each_path_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The guard is run per output with every input protected; it used to stat
    the target's whole folder chain again for every input."""
    inputs = []
    for i in range(100):
        inputs.append(tmp_path / f"in{i}.dat")
        inputs[-1].write_text("raw")
    target = tmp_path / "a" / "b" / "c" / "out.csv"
    target.parent.mkdir(parents=True)
    depth = len(target.resolve().parts)
    real_stat = os.stat
    calls: list[object] = []

    def counted(path: object, *args: object, **kwargs: object) -> os.stat_result:
        calls.append(path)
        return real_stat(path, *args, **kwargs)  # type: ignore[call-overload]

    with monkeypatch.context() as patch:
        patch.setattr(os, "stat", counted)
        check_target(target, protected=inputs)

    # One identity stat per input, plus the one ``Path.resolve`` itself makes per
    # path on some Python versions (3.11 on Windows checks for a symlink loop).
    # The old behaviour was the whole folder chain per input: depth * inputs.
    assert len(calls) <= depth + 2 * len(inputs) + 5
    assert len(calls) < depth * len(inputs) // 2
