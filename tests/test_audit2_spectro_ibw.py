"""Audit regressions for the Igor binary wave parser."""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np

from quantized.io.igor_ibw import import_ibw


def test_ibw_utf8_units_are_not_mojibake(tmp_path: Path) -> None:
    head = bytearray(384)
    struct.pack_into("<h", head, 0, 5)
    struct.pack_into("<i", head, 4, 320 + 8)  # wfmSize
    struct.pack_into("<ih", head, 76, 2, 0x02)
    struct.pack_into("<4i", head, 132, 2, 0, 0, 0)
    struct.pack_into("<4d", head, 148, 1, 1, 1, 1)
    head[212:215] = "°C".encode()
    total = sum(struct.unpack("<192h", bytes(head)))
    struct.pack_into("<H", head, 2, -total & 0xFFFF)
    path = tmp_path / "w.ibw"
    path.write_bytes(bytes(head) + np.asarray([1, 2], "<f4").tobytes())
    assert import_ibw(path).units[0] == "°C"
