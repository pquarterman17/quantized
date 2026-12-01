"""``.opju`` waterfall offsets (ledger F-222): the text field, decode only.

Synthetic bytes pin the shape; the ``realdata`` anchor reads the Origin-built
``waterfall`` specimens in place and compares each with the offsets Origin read
back over COM (``oracle.json``), computed at run time."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from quantized.io.origin_project.opju_waterfall import waterfall_offsets

_LEAD = b"\x92\x02\x14\x00\x00\x80\x0f"


def _field(text: str, length: int | None = None) -> bytes:
    raw = text.encode()
    return b"\x00\x01" + _LEAD + bytes([len(raw) if length is None else length]) + raw + b"\x84\x00"


def test_the_offset_field_reads() -> None:
    assert waterfall_offsets(_field("-31.97,-89.77")) == (-31.97, -89.77)
    assert waterfall_offsets(_field("-100.00,5.50")) == (-100.0, 5.5)


def test_a_wrong_length_byte_or_a_second_field_or_no_field_reads_nothing() -> None:
    assert waterfall_offsets(_field("-31.97,-89.77", length=12)) is None
    assert waterfall_offsets(_field("-1.00,-2.00") + _field("-3.00,-4.00")) is None
    assert waterfall_offsets(b"\x00" * 64) is None
    assert waterfall_offsets(_field("-31.97")) is None  # one number: not the pair


_ROOT = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")


@pytest.mark.realdata
@pytest.mark.parametrize(
    "variant",
    [
        "default",
        "default_applied",
        "x_offset_a",
        "x_offset_b",
        "y_offset_a",
        "y_offset_b",
        "show_hidden",
        "no_inplane_z_title",
    ],
)
def test_realdata_waterfall_specimens_match_origins_readback(variant: str) -> None:
    folder = _ROOT / "waterfall" / variant
    if not (folder / "specimen.opju").is_file():
        pytest.skip(f"waterfall/{variant} specimen not present")
    read = json.loads((folder / "oracle.json").read_text())["readback"]
    got = waterfall_offsets((folder / "specimen.opju").read_bytes())
    assert got is not None
    assert got == pytest.approx((read["xoffset"]["number"], read["yoffset"]["number"]), abs=0.005)
