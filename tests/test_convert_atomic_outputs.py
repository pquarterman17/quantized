"""`qz convert --to dwk` and `qz run` leave the old output or the new one."""

from __future__ import annotations

import errno
import os
import stat
import sys
from pathlib import Path

import pytest

from quantized import cli_run
from quantized.io.write_guard import atomic_write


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
