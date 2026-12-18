"""The data-label plot's size, angle, offsets and colour from its type-232 record (F-1511).

Synthetic: the fixed places, against the leaves Origin read back for nine re-saved Pareto pages.
``realdata``: the two type-232 records of the owner corpus (mcm ``Graph2A`` / ``Graph1B``).
"""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from quantized.io.origin_project.opju_label_plot import label_plot_of_record, label_plots
from quantized.io.origin_project.opju_page_titles import page_span


def _rec(size: int, angle10: int, x: int, y: int, color: int, ptype: int = 232) -> bytes:
    r = bytearray(519)
    r[76] = ptype
    struct.pack_into("<h", r, 19, angle10)
    r[21] = size
    struct.pack_into("<bb", r, 55, x, y)
    r[362] = color
    return bytes(r)


@pytest.mark.parametrize(
    ("stored", "leaves"),
    [  # (record bytes) -> (Size, Angle, XOffset, YOffset, Color) as Origin read them back
        ((20, 0, -20, 14, 16), (20, 0.0, -100, 70, 16)),  # the corpus Pareto
        ((20, 0, -12, 14, 16), (20, 0.0, -60, 70, 16)),
        ((20, 0, -20, 8, 16), (20, 0.0, -100, 40, 16)),
        ((14, 0, -20, 14, 16), (14, 0.0, -100, 70, 16)),
        ((20, 450, -20, 14, 16), (20, 45.0, -100, 70, 16)),
        ((30, 900, 40, -10, 3), (30, 90.0, 200, -50, 3)),
        ((10, 0, -60, 24, 8), (10, 0.0, -300, 120, 8)),
        ((26, -450, 0, 0, 20), (26, -45.0, 0, 0, 20)),
    ],
)
def test_the_fields_sit_at_their_places(
    stored: tuple[int, int, int, int, int], leaves: tuple[int, float, int, int, int]
) -> None:
    size, angle, x, y, color = stored
    assert label_plot_of_record(_rec(size, angle, x, y, color)) == {
        "size": leaves[0],
        "angle": leaves[1],
        "x_offset": leaves[2],
        "y_offset": leaves[3],
        "color": leaves[4],
    }


def test_anything_else_reads_nothing() -> None:
    assert label_plot_of_record(_rec(20, 0, -20, 14, 16, ptype=200)) is None
    assert label_plot_of_record(_rec(0, 0, 0, 0, 0)) is None  # no size
    assert label_plot_of_record(b"\x00" * 100) is None
    assert label_plots(b"") == []


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["Graph2A", "Graph1B"])
def test_realdata_the_pareto_labels_equal_origins_tree(corpus_dir: Path, name: str) -> None:
    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()
    span = page_span(b, name)
    assert span is not None
    got = [p for p in label_plots(b[span[0] : span[1]]) if p is not None]
    # COM: /DataLabels/All Size 20, Angle 0, XOffset -100, YOffset 70, Color 16 on both pages
    assert got == [{"size": 20, "angle": 0.0, "x_offset": -100, "y_offset": 70, "color": 16}]
