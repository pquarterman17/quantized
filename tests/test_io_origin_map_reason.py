"""A heatmap / contour plot is never an XY line, so its omission names the map (F-915).

The line binder reads a sheet or X reason for every plot it cannot place. A map plot has no X
column, so a reason about one is a wrong explanation: the tilapia flow page Graph10 plots an XYZ
contour of a loose sheet (``Book2@3``, no X-designated column) and read ``sheet_x_not_found``.
Synthetic shape: ``stat_x_reason`` on hand-built records. ``realdata`` anchors: the two flow pages
(Graph6 on the first sheet, Graph10 on the third) now agree on ``map_plot_not_decoded``.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_plot_gates import PLOT_TYPE_OFF
from quantized.io.origin_project.opju_plot_kinds import stat_x_reason
from quantized.routes.parsers import _import_with_books

_FLOW = "origin/public/shawxgf_APFD-in-RAS-affect-tilapia-s-growth"
_MAP = "map_plot_not_decoded"


def _record(plot_type: int) -> bytes:
    rec = bytearray(519)
    rec[PLOT_TYPE_OFF] = plot_type
    return bytes(rec)


@pytest.mark.parametrize("plot_type", [105, 220, 226, 243])
@pytest.mark.parametrize("prior", ["", "sheet_x_not_found", "x_column_unknown", "x_not_a_column"])
def test_a_map_plot_names_the_map_whatever_x_or_sheet_reason_came_first(
    plot_type: int, prior: str
) -> None:
    assert stat_x_reason(None, _record(plot_type), prior) == _MAP


@pytest.mark.parametrize("plot_type", [200, 201, 202, 203])
def test_other_plots_keep_the_reason_the_binder_found(plot_type: int) -> None:
    assert stat_x_reason(None, _record(plot_type), "sheet_x_not_found") == "sheet_x_not_found"
    assert stat_x_reason(None, _record(plot_type)) == ""


def test_a_stat_plot_with_a_prior_reason_keeps_it_and_one_without_is_named() -> None:
    assert stat_x_reason(None, _record(206), "sheet_x_not_found") == "sheet_x_not_found"
    assert stat_x_reason(None, _record(206)) == "stat_plot_x_not_decoded"
    assert stat_x_reason("box", _record(206)) == ""  # a row-less box is drawn from its Y


def test_no_record_is_no_reason() -> None:
    assert stat_x_reason(None, None) == ""
    assert stat_x_reason(None, None, "sheet_x_not_found") == "sheet_x_not_found"


def _contour_notes(corpus_dir: Path, name: str, page: str) -> list[dict[str, str]]:
    p = corpus_dir / _FLOW / name
    if not p.is_file():
        pytest.skip(f"{_FLOW}/{name} not present")
    payload, _ = _import_with_books(p, full_books=True)
    fig = next(
        f
        for f in payload["figures"]
        if f["name"] == page and f.get("curve_sheet_omitted")
    )
    assert fig.get(_MAP) is True  # its map has no bound book, and is named beside what it draws
    assert len(fig["curves"]) == 2 and all(c["function"]["formula"] for c in fig["curves"])
    return [n for n in fig["curve_sheet_omitted"] if n["book"]]


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("name", "page", "recorded"),
    [("30流场.opju", "Graph6", "Book2"), ("50流场.opju", "Graph10", "Book2@3")],
)
def test_realdata_flow_contours_name_the_map(
    corpus_dir: Path, name: str, page: str, recorded: str
) -> None:
    notes = _contour_notes(corpus_dir, name, page)
    assert [(n["recorded"], n["reason"]) for n in notes] == [(recorded, _MAP)]
