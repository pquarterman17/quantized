"""Column / bar plots over text categories that the Stat Stage does not hold (``opju_text_bars``).

Synthetic books and figures; the ``realdata`` anchors run the public corpus (skipped without it).
"""

from __future__ import annotations

import math
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_bar_kinds import TEXT_X_NOT_DRAWN, apply_bar_kinds
from quantized.io.origin_project.opju_category_bars import TEXT_X_BAR
from quantized.io.origin_project.opju_curve_window import RANGED
from quantized.io.origin_project.opju_text_bars import (
    BAR_SIDE,
    BAR_STACK,
    XY_BARS,
    refuse_rows_on_panels,
    text_bars_xy,
)


def _book(name: str, cells: list[str], cols: dict[str, list[float]]) -> Any:
    rows = max([len(cells), *(len(v) for v in cols.values())])
    values = np.full((rows, len(cols)), np.nan)
    for j, v in enumerate(cols.values()):
        values[: len(v), j] = v
    meta = {
        "origin_book": name,
        "origin_column_names": list(cols),
        "x_column_name": "",
        "origin_text_columns": {"A": list(cells)},
        "column_designations": {"A": "X", **dict.fromkeys(cols, "Y")},
    }
    return SimpleNamespace(metadata=meta, time=np.arange(rows, dtype=float), values=values)


def _curves(
    book: str, ys: str, kind: str | None = "column", group: bool = True
) -> list[dict[str, Any]]:
    out = []
    for i, y in enumerate(ys):
        role = ("member" if i else "head") if group else "standalone"
        c: dict[str, Any] = {"book": book, "x": "A", "y": y, "plotGroup": role, TEXT_X_BAR: True}
        if kind:
            c["plotType"] = kind
        out.append(c)
    return out


def _fig(curves: list[dict[str, Any]], layer: int = 1, **flags: Any) -> dict[str, Any]:
    return {"name": "G", "layer": layer, "curves": curves, "legend_labels": [], **flags}


_CELLS = ["a", "b", "c", "d"]
_BK = _book("Bk@2", _CELLS, {"B": [1, 2, 3, 4], "C": [5, 6, 7, 8]})


def _apply(figs: list[dict[str, Any]], books: list[Any]) -> list[dict[str, Any]]:
    return apply_bar_kinds(figs, b"", books)


def test_a_group_of_a_two_layer_page_is_side_by_side_xy_bars() -> None:
    figs = [_fig(_curves("Bk@2", "BC"), layer=n, axes_exchanged=False) for n in (1, 2)]
    for f in _apply(figs, [_BK]):
        assert f[XY_BARS] is True and f["bar_marks_not_decoded"] is True
        assert [c["plotType"] for c in f["curves"]] == ["column", "column"]
        assert all(c[BAR_SIDE] is True and TEXT_X_BAR not in c for c in f["curves"])
        assert not f.get("curve_sheet_omitted")


def test_standalone_plots_overlap_as_origin_draws_them() -> None:
    (f,) = _apply([_fig(_curves("Bk@2", "BC", group=False), axes_exchanged=False)], [_BK])
    assert f[XY_BARS] and not any(BAR_SIDE in c for c in f["curves"])


def test_one_turned_bar_over_text_is_a_horizontal_bar() -> None:
    (f,) = _apply([_fig(_curves("Bk@2", "B", kind="bar", group=False), axes_exchanged=True)], [_BK])
    assert f[XY_BARS] and [c["plotType"] for c in f["curves"]] == ["bar"]


def test_a_turned_group_is_left_out() -> None:
    (f,) = _apply([_fig(_curves("Bk@2", "BC", kind="bar"), axes_exchanged=True)], [_BK])
    assert f["curves"] == []  # no cluster read: fail closed


def _clustered(kind: str = "bar", cluster: float | None = 80.0) -> list[dict[str, Any]]:
    cs = _curves("Bk@2", "BC", kind=kind)
    return [{**c, "barCluster": cluster} if cluster is not None else c for c in cs]


def test_a_grouped_sideways_layer_is_side_by_side_horizontal_bars() -> None:
    """F-895: not stacked, a plain cluster (the gap read, so the overlap is 0), text categories."""
    for kind in ("bar", "column"):  # Origin's 215 and a 203 plot of a turned layer
        fig = _fig(_clustered(kind), axes_exchanged=True, layer_stacked=False)
        (f,) = _apply([fig], [_BK])
        assert f[XY_BARS] is True and not f.get("curve_sheet_omitted")
        assert [c["plotType"] for c in f["curves"]] == ["bar", "bar"]
        assert all(c[BAR_SIDE] is True for c in f["curves"])


@pytest.mark.parametrize(
    "flags, cluster",
    [
        ({"layer_stacked": False}, None),  # an overlap or a gap the record does not state
    ],
)
def test_an_unproven_sideways_group_stays_left_out(
    flags: dict[str, bool], cluster: float | None
) -> None:
    (f,) = _apply([_fig(_clustered(cluster=cluster), axes_exchanged=True, **flags)], [_BK])
    assert f["curves"] == [] and XY_BARS not in f


def test_a_stacked_sideways_layer_is_a_signed_stack_of_horizontal_bars() -> None:
    """F-1100: Stack/Offset 1 (the tornado), a plot group on one text X, no 100 % flag read as set:
    the plots carry ``barStack`` (positives right of zero, negatives left, each on its own total).
    """
    fig = _fig(_clustered(), axes_exchanged=True, layer_stacked=True, stack_percent=False)
    (f,) = _apply([fig], [_BK])
    assert f[XY_BARS] is True and not f.get("curve_sheet_omitted")
    assert [c["plotType"] for c in f["curves"]] == ["bar", "bar"]
    assert all(c[BAR_STACK] is True and BAR_SIDE not in c for c in f["curves"])


@pytest.mark.parametrize("flags", [{"stack_percent": True}, {}])
def test_a_stacked_sideways_layer_whose_percent_flag_is_set_or_unread_stays_left_out(
    flags: dict[str, bool],
) -> None:
    fig = _fig(_clustered(), axes_exchanged=True, layer_stacked=True, **flags)
    (f,) = _apply([fig], [_BK])
    assert f["curves"] == [] and XY_BARS not in f


def test_a_sideways_group_on_a_numeric_x_is_left_out_not_overlapped() -> None:
    """No stage places side-by-side bars on numeric X in a turned layer: at one position they
    would overlap, which Origin does not draw for a group."""
    nums = [{k: v for k, v in c.items() if k != TEXT_X_BAR} for c in _clustered()]
    book = SimpleNamespace(
        metadata={"origin_book": "Bk@2", "origin_column_names": ["B", "C"], "x_column_name": "A"},
        time=np.arange(4.0),
        values=np.ones((4, 2)),
    )
    (f,) = _apply([_fig(nums, axes_exchanged=True, layer_stacked=False)], [book])
    assert f["curves"] == [] and XY_BARS not in f


@pytest.mark.parametrize(
    "other",
    [
        _book("Bk@3", ["a", "a", "x", "d"], {"B": [1, 2, 3, 4]}),  # a repeat among other lists
        _book("Bk@3", ["a", "b", "c", "d"], {"B": [1, 2, 3, 4, 5]}),  # a value beside no category
    ],
)
def test_categories_that_are_not_one_list_or_a_stray_value_leave_the_layer_out(other: Any) -> None:
    curves = _curves("Bk@2", "B") + _curves("Bk@3", "B")
    curves[1]["plotGroup"] = "member"
    (f,) = _apply([_fig(curves, axes_exchanged=False)], [_BK, other])
    assert f["curves"] == []
    assert {o["reason"] for o in f["curve_sheet_omitted"]} == {TEXT_X_NOT_DRAWN}


def test_a_curve_with_rows_reads_the_categories_inside_them() -> None:
    """Other data below the chart (a blank cell, a value) is not the chart's."""
    tall = _book(
        "Bk@2", ["a", "b", "", "other"], {"B": [1, 2, math.nan, 9], "C": [5, 6, math.nan, 9]}
    )
    curves = _curves("Bk@2", "BC")
    assert (
        _apply([_fig([dict(c) for c in curves], axes_exchanged=False)], [tall])[0]["curves"] == []
    )
    ranged = [{**c, "rows": {"from": 0, "to": 1}} for c in curves]
    (f,) = _apply([_fig(ranged, axes_exchanged=False)], [tall])
    assert f[XY_BARS] and [c["rows"] for c in f["curves"]] == [{"from": 0, "to": 1}] * 2


def test_lines_over_one_text_list_are_kept_and_other_kinds_stay_out() -> None:
    (f,) = _apply([_fig(_curves("Bk@2", "BC", kind=None), axes_exchanged=False)], [_BK])
    assert len(f["curves"]) == 2 and all(TEXT_X_BAR not in c for c in f["curves"])
    assert XY_BARS not in f
    other = _book("Bk@3", ["p", "q", "r", "s"], {"B": [1, 2, 3, 4]})
    mixed = _curves("Bk@2", "B", kind=None) + _curves("Bk@3", "B", kind=None)
    (g,) = _apply([_fig(mixed, axes_exchanged=False)], [_BK, other])
    assert g["curves"] == [] and {o["reason"] for o in g["curve_sheet_omitted"]} == {
        "x_not_imported"
    }


def test_text_bars_xy_touches_no_other_layer() -> None:
    plain = _fig([{"book": "Bk", "x": "A", "y": "B", "style": "line"}], axes_exchanged=False)
    assert text_bars_xy(plain, [_BK]) is plain


# ── a curve's own rows on a page of several layers ───────────────────────────


def test_rows_on_a_multi_layer_page_are_left_out_not_drawn_on_other_rows() -> None:
    ranged = {"book": "Bk", "x": "A", "y": "B", "rows": {"from": 0, "to": 2}}
    plain = {"book": "Bk", "x": "A", "y": "C"}
    two = [_fig([ranged, plain], layer=n) for n in (1, 2)]
    for f in refuse_rows_on_panels(two, RANGED):
        assert [c["y"] for c in f["curves"]] == ["C"]
        assert [(o["y"], o["reason"]) for o in f["curve_sheet_omitted"]] == [("B", RANGED)]
    (one,) = refuse_rows_on_panels([_fig([ranged, plain])], RANGED)
    assert [c["y"] for c in one["curves"]] == ["B", "C"]  # a one-layer page keeps them


# ── the corpus ───────────────────────────────────────────────────────────────

_PUB = "origin/public/"


def _page(corpus_dir: Path, rel: str, page: str) -> list[dict[str, Any]]:
    project = corpus_dir / (_PUB + rel)
    if not project.is_file():
        pytest.skip(f"{rel} not present")
    figs, _ = origin_figures_and_fidelity(project.read_bytes(), ".opju", read_origin_books(project))
    return [f for f in figs if f["name"] == page]


@pytest.mark.realdata
def test_realdata_figure4_inset_page_draws_both_layers(corpus_dir: Path) -> None:
    layers = _page(corpus_dir, "cropsinsilico_GRN_Model/Figure4.opju", "Graph7")
    assert len(layers) == 2
    for f in layers:
        assert f[XY_BARS] and [c["y"] for c in f["curves"]] == list("BDEG")
        assert all(c[BAR_SIDE] for c in f["curves"])


@pytest.mark.realdata
def test_realdata_tea_pages(corpus_dir: Path) -> None:
    rel = "niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju"
    (hbar,) = _page(corpus_dir, rel, "Graph19")
    assert [c["plotType"] for c in hbar["curves"]] == ["bar"]
    bars, line = _page(corpus_dir, rel, "Graph6")
    assert [c["plotType"] for c in bars["curves"]] == ["column"]
    assert [c["y"] for c in line["curves"]] == ["C"] and "plotType" not in line["curves"][0]
    (stacked,) = _page(corpus_dir, rel, "Graph9")  # byte 104 bit 0x20 = Origin's Stack/Offset 1
    assert stacked["layer_stacked"] is True and stacked["axes_exchanged"] is True
    assert stacked[XY_BARS] and [c["y"] for c in stacked["curves"]] == ["B", "C"]  # F-1100
    assert all(c[BAR_STACK] and BAR_SIDE not in c for c in stacked["curves"])
    (grouped,) = _page(corpus_dir, rel, "Graph13")
    assert not grouped.get("layer_stacked")  # Stack/Offset 0, Gap 20, Overlap 0
    assert grouped[XY_BARS] and [c["plotType"] for c in grouped["curves"]] == ["bar"] * 3
    assert all(c[BAR_SIDE] and c["barCluster"] == 80.0 for c in grouped["curves"])


@pytest.mark.realdata
@pytest.mark.parametrize("project", ["Figure_9", "Figure_10"])
def test_realdata_ranged_text_bars_with_error_bars(corpus_dir: Path, project: str) -> None:
    (f,) = _page(corpus_dir, f"mobilebandwidth_Artifacts/plots/{project}.opju", "Graph2")
    assert f[XY_BARS] and [c["y"] for c in f["curves"]] == list("BDF")
    assert all(c["rows"] == {"from": 0, "to": 3} and BAR_SIDE in c for c in f["curves"])
    assert [c["yErr"] for c in f["curves"]] == list("CEG")


def test_several_ranged_columns_that_no_chart_holds_are_left_out_not_drawn_as_lines() -> None:
    """Two column plots of a numeric-X layer fall back to lines; a row span would only cut those."""
    cols = [
        {"book": "Bk", "x": "A", "y": y, "plotType": "column", "rows": {"from": 0, "to": 2}}
        for y in "BC"
    ]
    (f,) = refuse_rows_on_panels([_fig(cols)], RANGED)
    assert f["curves"] == [] and {o["reason"] for o in f["curve_sheet_omitted"]} == {RANGED}
    (one,) = refuse_rows_on_panels([_fig(cols[:1])], RANGED)  # one column plot stays a bar series
    assert len(one["curves"]) == 1
    (drawn,) = refuse_rows_on_panels([_fig(cols, **{XY_BARS: True})], RANGED)
    assert len(drawn["curves"]) == 2


def test_a_full_width_bracket_in_a_latin_title_is_the_plain_bracket() -> None:
    """fig_6_b's y title ends in U+FF09: no glyph in the Latin faces (a box in the export)."""
    from quantized.io.origin_project.origin_richtext import clean_richtext

    assert (
        clean_richtext("O\u2083 concentration(\u03bcg/m\u00b3\uff09")
        == "O\u2083 concentration(\u03bcg/m\u00b3)"
    )
    assert (
        clean_richtext("\u6d53\u5ea6\uff08\u03bcg\uff09") == "\u6d53\u5ea6\uff08\u03bcg\uff09"
    )  # CJK text keeps its own


def test_names_that_would_overlap_turn_before_any_is_dropped() -> None:
    """The export's category axis (twin of ``categoricalXAxis``): six long names on a short axis."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_category_ticks import apply_category_axis

    names = ["PGK", "Transketolase", "FBPase, Cyto", "FBPase", "SS", "FBP-aldolase"]
    fig, ax = plt.subplots(figsize=(4, 3), layout="constrained")
    ax.set_xlim(0.5, 6.5)
    apply_category_axis(ax, {"labels": names, "base": 1}, "x")
    fig.canvas.draw()
    shown = [t.get_text() for t in ax.get_xticklabels() if t.get_text()]
    assert shown == names  # every name stays
    assert all(t.get_rotation() == 45 for t in ax.get_xticklabels())
    plt.close(fig)


def test_a_page_frame_with_no_margin_keeps_its_names_flat_and_thinned() -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_category_ticks import apply_category_axis

    names = ["PGK", "Transketolase", "FBPase, Cyto", "FBPase", "SS", "FBP-aldolase"]
    fig = plt.figure(figsize=(4, 3))
    ax = fig.add_axes((0.2, 0.02, 0.7, 0.9))  # a fixed frame with no room below it
    ax.set_xlim(0.5, 6.5)
    apply_category_axis(ax, {"labels": names, "base": 1}, "x")
    fig.canvas.draw()
    assert all(t.get_rotation() == 0 for t in ax.get_xticklabels())
    assert 0 < len([t for t in ax.get_xticklabels() if t.get_text()]) < len(names)
    plt.close(fig)
