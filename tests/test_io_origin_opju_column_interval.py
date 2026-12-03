"""The even-X sampling interval of a worksheet column (F-484; ``opju_column_interval``).

Synthetic headers for the shapes, and a ``realdata`` anchor over the specimens Origin built
(``tools/plot_corpus/sampling_specimens.py``) whose expectation is Origin's own read-back
(``DataPlot::GetDataPoints``); both skip without the specimen folder.
"""

from __future__ import annotations

import json
import math
import os
import struct
from pathlib import Path

import pytest

from opju_fixture import block, header
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_column_interval import column_interval, interval_fields


def _column(x0: float, dx: float, name: str = "Book_B") -> bytes:
    h = bytearray(header(name, kind=0x10, total=3, used=3, size=8))
    struct.pack_into("<d", h, 37, x0)
    struct.pack_into("<d", h, 45, dx)
    return bytes(1) + block(bytes(h))


def _decode(b: bytes) -> tuple[float, float] | None:
    (h,) = [h for h in find_headers(b) if h.is_column]
    return column_interval(b, h)


@pytest.mark.parametrize(
    ("x0", "dx"), [(1.0, 1.0), (0.5, 0.25), (0.0, 1e-4), (10.0, 2.0), (-3.5, -0.5), (1e9, 1e-9)]
)
def test_the_two_float64_fields_are_read_as_written(x0: float, dx: float) -> None:
    assert _decode(_column(x0, dx)) == (x0, dx)


@pytest.mark.parametrize("dx", [0.0, math.nan, math.inf])
def test_an_unusable_pair_is_not_read(dx: float) -> None:
    assert _decode(_column(1.0, dx)) is None
    assert _decode(_column(math.nan, 1.0)) is None


def test_the_curve_fields_are_empty_for_row_numbers_and_state_an_interval_otherwise() -> None:
    assert interval_fields(_column(1.0, 1.0), "Book", "B") == {}
    assert interval_fields(_column(0.5, 0.25), "Book", "B") == {"xStart": 0.5, "xStep": 0.25}
    assert interval_fields(_column(1.0, 0.0), "Book", "B") is None  # fail closed
    assert interval_fields(_column(1.0, 1.0), "Book", "C") is None  # no such column


_SPECIMENS = (
    Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W46", str(Path.home() / "origin_specimens_w46")))
    / "sampling"
)


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["ctl", "x05_dx025", "x0_dx1e4_named", "x1_dx1", "two_intervals"])
def test_realdata_specimens_agree_with_origins_read_back(name: str) -> None:
    """Every specimen plot: the decoded (x0, dx) reproduces the first two and the last X Origin
    draws (``GetDataPoints``), and the control and the (1, 1) specimen carry no interval."""
    readback = _SPECIMENS / "readback.json"
    project = _SPECIMENS / name / "specimen.opju"
    if not readback.is_file() or not project.is_file():
        pytest.skip("sampling specimens not present")
    row = json.loads(readback.read_text(encoding="utf-8"))[name]
    figs, _ = origin_figures_and_fidelity(project.read_bytes(), ".opju", read_origin_books(project))
    (fig,) = figs
    assert len(fig["curves"]) == len(row["plots"])
    for curve, plot in zip(fig["curves"], row["plots"], strict=True):
        n = int(plot["n"])
        x0, dx = curve.get("xStart", 1.0), curve.get("xStep", 1.0)
        assert curve["xRows"] is True and curve["x"] == ""
        assert float(plot["x0"]) == pytest.approx(x0)
        assert float(plot["x1"]) == pytest.approx(x0 + dx)
        assert float(plot["xn"]) == pytest.approx(x0 + (n - 1) * dx)
    if name in ("ctl", "x1_dx1"):
        assert all("xStart" not in c for c in fig["curves"])
