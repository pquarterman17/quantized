"""Audit regressions for the SPC parser."""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from quantized.io.spc import import_spc


def test_spc_truncated_x_array_names_the_problem(tmp_path: Path) -> None:
    head = bytearray(512)
    head[0], head[1] = 0x80, 0x4B  # txvals
    struct.pack_into("<I", head, 4, 100)
    struct.pack_into("<I", head, 24, 1)
    path = tmp_path / "a.spc"
    path.write_bytes(bytes(head) + b"\0" * 250)
    with pytest.raises(ValueError, match="truncated SPC"):
        import_spc(path)


def test_spc_old_format_non_finite_npts_is_a_value_error(tmp_path: Path) -> None:
    head = bytearray(256)
    head[1] = 0x4D
    struct.pack_into("<f", head, 4, float("inf"))
    path = tmp_path / "a.spc"
    path.write_bytes(bytes(head))
    with pytest.raises(ValueError, match="npts"):
        import_spc(path)
