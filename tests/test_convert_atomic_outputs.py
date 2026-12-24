"""`qz convert --to dwk` and `qz run` leave the old output or the new one."""

from __future__ import annotations

import errno
import os
import stat
import sys
from pathlib import Path

import pytest

from quantized import cli_run
from quantized.io.write_guard import WriteRefused, atomic_write


def test_a_failed_overwrite_keeps_the_previous_output(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    target = tmp_path / "project.dwk"
    target.write_bytes(b"previous")
    real = Path.write_bytes

    def half_then_full_disk(self: Path, data: bytes) -> int:
        real(self, data[: len(data) // 2])
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(Path, "write_bytes", half_then_full_disk)
    with pytest.raises(OSError, match="No space"):
        cli_run._write_bytes(target, b"replacement", True, [])

    monkeypatch.undo()
    assert target.read_bytes() == b"previous"
    assert os.listdir(tmp_path) == ["project.dwk"]


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX modes")
def test_an_overwrite_keeps_the_existing_mode(tmp_path: Path) -> None:
    target = tmp_path / "out.csv"
    target.write_text("old")
    target.chmod(0o600)

    atomic_write(target, lambda t: t.write_text("new"), overwrite=True)

    assert stat.S_IMODE(target.stat().st_mode) == 0o600


@pytest.mark.skipif(sys.platform == "win32", reason="symlinks need privileges there")
def test_an_overwrite_writes_through_a_link(tmp_path: Path) -> None:
    (tmp_path / "store").mkdir()
    real = tmp_path / "store" / "out.dwk"
    real.write_bytes(b"old")
    link = tmp_path / "out.dwk"
    link.symlink_to(real)

    assert cli_run._write_bytes(link, b"new", True, []) == link

    assert link.is_symlink() and real.read_bytes() == b"new"
    assert os.listdir(tmp_path / "store") == ["out.dwk"]


@pytest.mark.skipif(sys.platform == "win32", reason="symlinks need privileges there")
def test_a_link_to_an_input_is_still_refused(tmp_path: Path) -> None:
    raw = tmp_path / "raw.dat"
    raw.write_bytes(b"raw")
    link = tmp_path / "out.dwk"
    link.symlink_to(raw)

    with pytest.raises(WriteRefused, match="input"):
        cli_run._write_bytes(link, b"new", True, [raw])

    assert raw.read_bytes() == b"raw"


def test_a_read_only_output_is_not_replaced(tmp_path: Path) -> None:
    target = tmp_path / "out.csv"
    target.write_text("keep")
    target.chmod(0o444)
    try:
        with pytest.raises(WriteRefused, match="read-only"):
            atomic_write(target, lambda t: t.write_text("new"), overwrite=True)
        assert target.read_text() == "keep"
        assert os.listdir(tmp_path) == ["out.csv"]
    finally:
        target.chmod(0o644)


def test_a_folder_is_not_replaced(tmp_path: Path) -> None:
    (tmp_path / "out.csv").mkdir()

    with pytest.raises(WriteRefused, match="not a regular file"):
        atomic_write(tmp_path / "out.csv", lambda t: t.write_text("new"), overwrite=True)

    assert os.listdir(tmp_path) == ["out.csv"]
