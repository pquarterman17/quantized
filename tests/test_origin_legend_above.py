"""A legend Origin draws above its frame stays there (decode, wire, export)."""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.calc.figure_legend_above import is_above, restore_rows, row_major
from quantized.io.origin_project.legend_place import (
    above_at,
    columns_of,
    note_legend_place,
)

FRAME = (100.0, 200.0, 900.0, 800.0)


def test_columns_are_the_entries_of_one_line() -> None:
    assert columns_of([r"\l(1) a \l(2) b" "\r\n" r"\l(3) c"]) == 2
    assert columns_of([r"\l(1) a", r"\l(2) b"]) == 1
    assert columns_of([]) == 1


def test_above_is_told_by_the_box_centre_and_aligns_on_the_frame() -> None:
    assert above_at((100, 100, 300, 180), FRAME) == 0.0
    assert above_at((700, 100, 900, 180), FRAME) == 1.0
    assert above_at((400, 100, 600, 180), FRAME) == 0.5
    assert above_at((50, 100, 950, 180), FRAME) == 0.5  # wider than the frame
    assert above_at((400, 150, 600, 300), FRAME) is None  # centre inside
    assert above_at((400, 100, 600, 180), FRAME, [(0, 0, 1000, 190)]) is None  # in another panel


def test_opj_layers_get_the_fields_and_lose_the_private_box() -> None:
    fig: dict[str, Any] = {
        "frame": dict(zip(("left", "top", "right", "bottom"), FRAME, strict=True)),
        "legend_pos": {"x": 1, "y": 2},
        "_legend_raw": [r"\l(1) a \l(2) b"],
        "_legend_box": (400, 100, 600, 180),
    }
    note_legend_place([fig])
    assert (fig["legend_above"], fig["legend_columns"]) == (0.5, 2)
    assert "_legend_box" not in fig


def test_rows_read_as_origin_reads_them() -> None:
    # matplotlib fills column by column: 5 rows in 3 columns are (0 3)(1 4)(2)
    assert row_major([0, 1, 2, 3, 4], 3) == [0, 3, 1, 4, 2]


def test_only_a_negative_second_number_means_above() -> None:
    assert is_above({"loc": "axes", "anchor": [1, -1]})
    assert not is_above({"loc": "axes", "anchor": [0.2, 0.0]})
    assert not is_above({"loc": "upper right"})


def test_restore_rows_undoes_row_major() -> None:
    for n in range(9):
        for columns in range(1, 8):
            assert restore_rows(row_major(range(n), columns), columns) == list(range(n))


@pytest.mark.realdata
def test_realdata_pnr_graph27_legend_is_one_row_above_its_panel() -> None:
    path = origin_corpus_dir() / "PNR.opj"
    if not has_project(path):
        pytest.skip("PNR.opj not present")
    from quantized.io.origin_project.figures import extract_figures

    figs = [f for f in extract_figures(path.read_bytes()) if f["name"] == "Graph27"]
    placed = {f["layer"]: (f.get("legend_above"), f.get("legend_columns")) for f in figs}
    assert placed[4] == (0.5, 4)
    assert all(above is None for layer, (above, _) in placed.items() if layer != 4)
