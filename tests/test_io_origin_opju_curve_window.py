"""One row window for the curves of a single-figure page (F-480; ``opju_curve_window``).

Origin plots rows i to j of a column. The app has ONE window per plot, so a ranged curve is bound
only when that window gives every drawn curve exactly Origin's points, and only on a page that
stays one figure. Synthetic shapes (the column reader is the seam) plus ``realdata`` anchors whose
expectation is Origin's own read-back (``tools/plot_corpus/plot_range_oracle.py``) when that folder
is present, else the column's own values.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.io.origin_project import opju_curve_window as W
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_figure_window import resolve_windows

RANGED = W.RANGED


def _rec(first: int, end: int) -> bytes:
    """A curve record whose range fields (offsets 7-10 and 11-14) say rows ``first`` to ``end``."""
    return bytes(7) + first.to_bytes(4, "little") + end.to_bytes(4, "little") + bytes(8)


def _curve(book: str = "Book1", y: str = "B", **extra: object) -> dict[str, object]:
    return {"book": book, "x": "A", "y": y, **extra}


@pytest.fixture
def cols(monkeypatch: pytest.MonkeyPatch) -> dict[tuple[str, str], np.ndarray | None]:
    """The finite-row mask of each (sheet, Y) the next ``layer_window`` call reads."""
    table: dict[tuple[str, str], np.ndarray | None] = {}

    def finite(_b: bytes, sheet: str, col: str) -> np.ndarray | None:
        if col == "A":  # the curves' X column: a number in every row, unless a test says otherwise
            return table.get((sheet, "A"), np.ones(10_000, dtype=bool))
        return table.get((sheet, col))

    monkeypatch.setattr(W, "_finite", finite)
    return table


def _full(n: int) -> np.ndarray:
    return np.ones(n, dtype=bool)


def _window(
    curves: list[dict[str, object]],
    recs: list[bytes | None],
    reasons: list[str],
    filtered: frozenset[str] = frozenset(),
) -> tuple[int, int] | None:
    return W.layer_window(b"", curves, recs, reasons, filtered)


def test_one_range_on_every_curve_is_the_window(cols: dict) -> None:
    for y in "BD":
        cols[("Book1", y)] = _full(4096)
    got = _window([_curve(y="B"), _curve(y="D")], [_rec(0, 844)] * 2, [RANGED, RANGED])
    assert got == (0, 843)


def test_a_start_row_is_kept_and_the_window_is_inclusive(cols: dict) -> None:
    cols[("Book1", "B")] = _full(901)
    assert _window([_curve()], [_rec(15, 901)], [RANGED]) == (15, 900)


def test_the_window_stops_at_the_last_row_that_holds_a_value(cols: dict) -> None:
    """A range that runs past the data must not name rows the sheet does not have: the app refuses
    a window past the sheet, and the points are the same."""
    mask = np.zeros(300, dtype=bool)
    mask[:12] = True
    cols[("Book1", "B")] = mask
    mask2 = _full(300)
    mask2[40:] = False
    cols[("Book1", "C")] = mask2
    # B holds 12 rows, C 40; both plotted to row 100 -> nothing is cut, so no window is needed
    # for them, but a third curve holding rows past 100 asks for one
    far = _full(300)
    cols[("Book1", "D")] = far
    got = _window(
        [_curve(y="B"), _curve(y="C"), _curve(y="D")],
        [_rec(0, 100)] * 3,
        ["", "", RANGED],
    )
    assert got == (0, 99)


def test_an_unranged_curve_with_rows_the_window_would_cut_refuses_the_set(cols: dict) -> None:
    """Figure_9 Graph2: five curves plot rows 1-4, a sixth plots all 17 -> no single window."""
    for y in "BD":
        cols[("Book1", y)] = _full(17)
    got = _window([_curve(y="B"), _curve(y="D")], [_rec(0, 4), _rec(0, 17)], [RANGED, ""])
    assert got is None


def test_a_different_range_with_the_same_points_is_fine(cols: dict) -> None:
    short = np.zeros(50, dtype=bool)
    short[:10] = True
    cols[("Book1", "B")] = _full(50)
    cols[("Book1", "D")] = (
        short  # holds rows 0-9 only: its own range (0, 50) draws the same as (0, 10)
    )
    got = _window([_curve(y="B"), _curve(y="D")], [_rec(0, 10), _rec(0, 50)], [RANGED, ""])
    assert got == (0, 9)


def test_two_sheets_are_not_one_window(cols: dict) -> None:
    cols[("Book1", "B")] = _full(20)
    cols[("Book1@2", "B")] = _full(20)
    got = _window([_curve(), _curve(book="Book1@2")], [_rec(0, 5)] * 2, [RANGED, RANGED])
    assert got is None


def test_a_stat_curve_or_a_filtered_book_refuses(cols: dict) -> None:
    cols[("Book1", "B")] = _full(20)
    assert _window([_curve(plotType="box")], [_rec(0, 5)], [RANGED]) is None
    assert _window([_curve()], [_rec(0, 5)], [RANGED], frozenset({"Book1"})) is None


def test_a_text_x_column_proves_nothing(cols: dict) -> None:
    """Figure fig_6_b: the X is a month-name column, which decodes to no number -> the plot would
    draw nothing under a range chip, so the curves stay omitted."""
    cols[("Book1", "B")] = _full(28)
    cols[("Book1", "A")] = None
    assert _window([_curve()], [_rec(0, 12)], [RANGED]) is None


def test_rows_without_an_x_are_not_points_for_the_window(cols: dict) -> None:
    cols[("Book1", "B")] = _full(30)
    no_x = np.ones(30, dtype=bool)
    no_x[20:] = False
    cols[("Book1", "A")] = no_x
    # B holds 30 rows but only 20 have an X: Origin plots 0-19 whatever the range says after that
    assert _window([_curve()], [_rec(0, 25)], [RANGED]) == (0, 19)


def test_an_unreadable_column_or_an_empty_range_refuses(cols: dict) -> None:
    assert _window([_curve()], [_rec(0, 5)], [RANGED]) is None  # no column values at all
    cols[("Book1", "B")] = _full(20)
    assert _window([_curve()], [_rec(10, 6)], [RANGED]) is None  # Origin plots no point of it
    assert _window([_curve()], [_rec(0, 5)], [""]) is None  # nothing was ranged


def test_a_curve_omitted_for_another_reason_does_not_count(cols: dict) -> None:
    cols[("Book1", "B")] = _full(20)
    got = _window(
        [_curve(), _curve(book="Other", y="Z")],
        [_rec(0, 5), _rec(0, 5)],
        [RANGED, "hidden_in_origin"],
    )
    assert got == (0, 4)


def _fig(name: str, ranged: bool, **extra: Any) -> dict[str, Any]:
    curves = [
        {"book": "Book1", "x": "A", "y": "B", **({W.WINDOWED: True} if ranged else {})},
        {"book": "Book1", "x": "A", "y": "C", **({W.WINDOWED: True} if ranged else {})},
    ]
    fig: dict[str, Any] = {
        "name": name,
        "curves": curves,
        "legend_labels": ["one", "two"],
        **({"row_range": {"from": 0, "to": 9}} if ranged else {}),
    }
    fig.update(extra)
    return fig


def test_a_single_figure_page_keeps_its_window_and_loses_the_mark() -> None:
    (out,) = resolve_windows([_fig("Graph1", True)], [])
    assert out["row_range"] == {"from": 0, "to": 9}
    assert len(out["curves"]) == 2
    assert not any(W.WINDOWED in c for c in out["curves"])


def test_a_page_of_several_figures_puts_the_ranged_curves_back_out() -> None:
    """A multi-layer page opens as panels, which take no window from an import."""
    figs = resolve_windows([_fig("Graph1", True), _fig("Graph1", False)], [])
    first, second = figs
    assert "row_range" not in first
    assert first["curves"] == []
    assert first["legend_labels"] == []
    assert [(n["y"], n["reason"], n["recorded"]) for n in first["curve_sheet_omitted"]] == [
        ("B", RANGED, "Book1"),
        ("C", RANGED, "Book1"),
    ]
    assert len(second["curves"]) == 2  # the plain layer is untouched


def test_a_layer_assess_would_drop_does_not_make_the_page_several() -> None:
    """Etna Graph1's empty second layer: no curves, no omitted curves, no source."""
    empty = {"name": "Graph1", "curves": [], "source_hint": ""}
    (out, _empty) = resolve_windows([_fig("Graph1", True), empty], [])
    assert out["row_range"] == {"from": 0, "to": 9}


def test_an_unnamed_figure_never_keeps_a_window() -> None:
    (out,) = resolve_windows([_fig("", True)], [])
    assert "row_range" not in out
    assert out["curves"] == []


# ---- the corpus (realdata) --------------------------------------------------------------------

_PUB = "origin/public/"
_ORACLE = (
    Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W46", str(Path.home() / "origin_specimens_w46")))
    / "plot_range_oracle"
    / "plot_range_partial.json"
)


def _page(corpus_dir: Path, rel: str, page: str) -> dict[str, Any]:
    project = corpus_dir / (_PUB + rel)
    if not project.is_file():
        pytest.skip(f"{rel} not present")
    figs, _man = origin_figures_and_fidelity(
        project.read_bytes(), ".opju", read_origin_books(project)
    )
    (f,) = [f for f in figs if f["name"] == page]
    return f


def _oracle_rows(file_part: str, page: str) -> set[tuple[float, float]]:
    """Origin's own first and last row (1-based) of each plot of ``page``, or skip."""
    if not _ORACLE.is_file():
        pytest.skip("plot_range_oracle read-back not present")
    data = json.loads(_ORACLE.read_text(encoding="utf-8"))
    out: set[tuple[float, float]] = set()
    for rel, row in data.items():
        if rel == "_meta" or file_part not in rel:
            continue
        for p in row["pages"]:
            if p["name"] == page:
                out |= {(pl["b"], pl["e"]) for lay in p["layers"] for pl in lay["plots"]}
    return out


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("rel", "file_part", "page", "ys"),
    [
        ("mobilebandwidth_Artifacts/plots/Figure_20.opju", "Figure_20", "Graph3", "BDFH"),
        (
            "PacoSanto_Data_Availability_papers/Communications Earth & Environment_"
            "Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU "
            "applications/Data/Raw and Analyzed/origin.opju",
            "Raw and Analyzed/origin.opju",
            "Graph1",
            "BDFHJ",
        ),
    ],
)
def test_realdata_ranged_page_opens_with_origins_window(
    corpus_dir: Path, rel: str, file_part: str, page: str, ys: str
) -> None:
    f = _page(corpus_dir, rel, page)
    assert [c["y"] for c in f["curves"]] == list(ys)
    assert not [n for n in f.get("curve_sheet_omitted", []) if n["reason"] == RANGED]
    win = f["row_range"]
    oracle = _oracle_rows(file_part, page)
    assert len(oracle) == 1, "every plot of the page has the one range Origin reports"
    ((b, e),) = oracle
    assert (win["from"], win["to"]) == (int(b) - 1, int(e) - 1)


@pytest.mark.realdata
def test_realdata_text_x_page_stays_omitted_with_its_reason(corpus_dir: Path) -> None:
    """fig_6_b Graph1 plots Jan..Dec as a text X: a window would draw nothing, so no curve opens."""
    f = _page(
        corpus_dir, "envdes_code_CMAQ_FLAML_Germany_2030/4_result_analysis/fig_6_b.opju", "Graph1"
    )
    assert f["curves"] == []
    assert "row_range" not in f
    assert {n["reason"] for n in f["curve_sheet_omitted"]} == {RANGED}
