"""A row-less plot (record X id 0) is judged without its X column (F-800 to F-802).

A histogram (219) or box (206) whose record stores X id 0 has no X: Origin bins or boxes its Y
alone. The second sheet signal's X gates (``y_is_x_column``, ``x_token_differs``, the plot-type
tag) and the sheet-has-no-X omission (``sheet_x_not_found``) answer for an XY curve, so they do
not apply to the histogram (public Meyer-Jackson rise-time Graph2 / 31 / 49: Origin's own preview
bins the column) nor, for ``sheet_x_not_found``, to a box (Degree of impact Graph4A / 10 / 10A).
A box is NOT freed from ``y_is_x_column``: a before-after page (Graph1) shares plot 206.

Synthetic bytes only (invented names); the ``realdata`` anchors read the file at run time and
pin the counts Origin's saved preview draws.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from origin_packing import curve_token
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_curve_sheets import unbound_rebinds
from test_io_origin_figures_opju import _column_id_record
from test_io_origin_opju_curve_sheets import _blob as _sheets_blob
from test_io_origin_opju_sheet_signals import _RECORDS, _blob, _ds

# A, B, A@2, B@2 (its header names id 3), A@5: id 3 is placed by signal H only
_DATA = _ds("WBook_A") + _ds("WBook_B") + _ds("WBook_A@2") + _ds("WBook_B@2", 3) + _ds("WBook_A@5")
_NO_X = b"\x21\x51"  # offsets 37-38 beside X id 0: the column is plotted by its own designation


def _reasons(figs: list[dict[str, object]]) -> list[str]:
    return [str(n["reason"]) for n in figs[0].get("curve_sheet_omitted", [])]  # type: ignore[attr-defined]


def test_histogram_of_a_newly_placed_x_column_is_drawn() -> None:
    """Id 3 is sheet 2's X column, placed by signal H only; as a histogram's Y it is drawn."""
    figs = extract_figures_opju(_blob(_DATA, _RECORDS, curve_token(3, 0, pair=_NO_X, plot=219)))
    assert [(c["book"], c["y"], c.get("plotType")) for c in figs[0]["curves"]] == [
        ("WBook@2", "A", "histogram")
    ]
    assert _reasons(figs) == []


def test_xy_curve_on_the_same_column_stays_omitted() -> None:
    """Negative control: the same id plotted as a line against a column is still withheld."""
    figs = extract_figures_opju(_blob(_DATA, _RECORDS, curve_token(3, plot=200)))
    assert figs[0]["curves"] == []
    assert _reasons(figs) == ["y_is_x_column"]


def test_box_of_a_newly_placed_x_column_stays_omitted() -> None:
    """A 206 is not freed from the X gates: its template may be a before-after plot."""
    figs = extract_figures_opju(_blob(_DATA, _RECORDS, curve_token(3, 0, pair=_NO_X, plot=206)))
    assert figs[0]["curves"] == []
    assert _reasons(figs) == ["y_is_x_column"]


_NO_X_SHEET = (
    _column_id_record(1, "A", "X") + _column_id_record(2, "B", "Y") + _column_id_record(4, "B", "Y")
)
_NAMES = ["WBook_A", "WBook_B", "WBook_B@2"]


def test_box_on_a_sheet_without_an_x_column_is_drawn() -> None:
    """Sheet 2 holds no X column, and the box record says it needs none (X id 0)."""
    figs = extract_figures_opju(
        _sheets_blob(_NAMES, curve_token(4, 0, pair=_NO_X, plot=206), records=_NO_X_SHEET)
    )
    assert "sheet_x_not_found" not in _reasons(figs)
    assert [(c["book"], c["y"]) for c in figs[0]["curves"]] == [("WBook@2", "B")]


def test_line_on_a_sheet_without_an_x_column_stays_omitted() -> None:
    """Negative control: an XY curve has no X on sheet 2 and is still omitted."""
    figs = extract_figures_opju(_sheets_blob(_NAMES, curve_token(4, plot=200), records=_NO_X_SHEET))
    assert figs[0]["curves"] == []
    assert _reasons(figs) == ["sheet_x_not_found"]


# ---- realdata anchors --------------------------------------------------------------------------

_MEYER = "origin/public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


def _import(corpus_dir: Path, rel: str) -> tuple[list[dict[str, object]], dict[str, object]]:
    project = corpus_dir / rel
    if not project.is_file():
        pytest.skip(f"{rel} not present")
    _primary, books = read_origin_project_all(project)
    kept = drop_empty_library_books(books)
    figs = unbound_rebinds(extract_figures_opju(project.read_bytes()), kept)
    return figs, {str(b.metadata.get("origin_book")): b for b in kept}


# The bars Origin's saved preview of each page draws (read off the 200 x 153 PNG), as counts of
# 4 / 2 / 4 wide bins from the first value the preview shows; the column's own values must give
# exactly those bars.
_BARS = {
    "Graph2": ("Book17", 4.0, 8.0, [27, 33, 33, 22, 6, 10, 7, 2, 3, 1, 1, 3]),
    "Graph31": ("Book18", 2.0, 2.0, [1, 12, 22, 26, 19, 19, 22, 14, 5, 9, 12, 5, 3, 10]),
    "Graph49": ("Book36", 4.0, 8.0, [5, 10, 21, 12, 10, 7, 8, 9, 8, 6, 12, 6, 2, 5, 5, 6, 4, 3]),
}


@pytest.mark.realdata
@pytest.mark.parametrize("page", sorted(_BARS))
def test_realdata_meyer_rise_time_histograms_open_with_origins_bars(
    corpus_dir: Path, page: str
) -> None:
    book, width, first, bars = _BARS[page]
    figs, books = _import(corpus_dir, _MEYER)
    (f,) = [f for f in figs if f["name"] == page]
    assert [(c["book"], c["y"], c["plotType"]) for c in f["curves"]] == [  # type: ignore[index]
        (book, "A", "histogram")
    ]
    assert not f.get("curve_sheet_omitted")
    ds = books[book]
    a = np.asarray(ds.time, dtype=float)  # type: ignore[attr-defined]
    a = a[np.isfinite(a)]
    edges = first + width * np.arange(len(bars) + 1)
    assert np.histogram(a, edges)[0].tolist() == bars


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("page", "book", "ys"),
    [
        ("Graph10", "Book10@3", "BCDEF"),
        ("Graph10A", "Book10A@3", "BCDEF"),
        ("Graph4A", "Book1A@2", "BCDEFGHIJKL"),
    ],
)
def test_realdata_degree_of_impact_box_pages_open(
    corpus_dir: Path, page: str, book: str, ys: str
) -> None:
    figs, _books = _import(corpus_dir, _DEGREE)
    (f,) = [f for f in figs if f["name"] == page]
    assert [(c["book"], c["y"], c["plotType"]) for c in f["curves"]] == [  # type: ignore[index]
        (book, y, "box") for y in ys
    ]
    # the first column is the importer's sheet X (it stores no designation): left out, said so
    assert [(n["y"], n["reason"]) for n in f["curve_sheet_omitted"]] == [("A", "y_is_sheet_x")]  # type: ignore[index]


@pytest.mark.realdata
def test_realdata_before_after_page_stays_left_out(corpus_dir: Path) -> None:
    """Graph1 plots Book306 C / D / E as a before-after page (plot 206 with an X-designated first
    column): freeing the box from the X gates drew it as a box plot, which its preview is not."""
    figs, _books = _import(corpus_dir, _DEGREE)
    (f,) = [f for f in figs if f["name"] == "Graph1"]
    assert f["curves"] == []
    assert {n["reason"] for n in f["curve_sheet_omitted"]} >= {"y_is_x_column"}  # type: ignore[index]
