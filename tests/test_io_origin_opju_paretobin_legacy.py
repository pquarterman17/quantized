"""Origin's older ParetoBin page (MCM ``Graph1B`` / ``Graph2A``) as the Stat Pareto with its opt-in
layout (F-920, closing the gap booked in F-913).

The synthetic page is the general shape (sheet A text / B count / C running percent, X = the row
index; layer 1 a column plot of B, layer 2 a line + symbol plot of C; right axis 0 to 110); the
``realdata`` anchors are the two MCM pages, whose values are checked against the Origin read-back
recorded in ``docs/origin_re/paretobin_2026-12.md`` (line on x = 1..n, left 0 to 60, right 0 to
110, "Other" last).
"""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.statplots_pareto import pareto_geometry, pareto_series
from quantized.datastruct import DataStruct
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_pareto import apply_pareto
from quantized.io.origin_project.opju_pareto_colors import apply_pareto_colors

LABELS = ["a", "b", "c", "d", "e", "f", "g", "Other"]
COUNTS = [33.0, 24.0, 12.0, 9.0, 6.0, 5.0, 3.0, 8.0]  # Graph2A's: "Other" outweighs "g"


def _sheet(counts: list[float] = COUNTS, labels: list[str] = LABELS, **meta: Any) -> DataStruct:
    n = len(labels)
    cum = (100 * np.cumsum(counts) / sum(counts)).tolist()
    return DataStruct.create(
        time=np.arange(n, dtype=float),
        values=np.column_stack([counts, cum]),
        labels=["B", "C"],
        units=["", ""],
        metadata={
            "origin_book": "Book2B@3",
            "origin_column_names": ["B", "C"],
            "origin_column_labels": ["B", "C"],
            "origin_text_columns": {"A": list(labels)},
            **meta,
        },
    )


def _page(n: int = 8) -> list[dict[str, Any]]:
    one: dict[str, Any] = {
        "name": "Graph2A", "layer": 1, "x_from": 0.5, "x_to": n + 0.5, "y_from": 0.0,
        "y_to": 60.0, "curves": [{"book": "Book2B@3", "x": "A", "y": "B", "plotType": "column"}],
    }
    two: dict[str, Any] = {
        "name": "Graph2A", "layer": 2, "x_from": 0.5, "x_to": n + 0.5, "y_from": 0.0,
        "y_to": 110.0,
        "curves": [{"book": "Book2B@3", "x": "A", "y": "C", "style": "line_symbol"}],
    }
    return [one, two]


def test_a_legacy_page_opens_as_the_pareto_with_its_layout() -> None:
    (fig,) = apply_pareto(_page(), [_sheet()])
    assert [c["plotType"] for c in fig["curves"]] == ["pareto"]
    assert fig["pareto_centre_line"] is True
    assert fig["pareto_keep_order"] is True  # the sort would move "Other"
    assert fig["pareto_right_max"] == 110.0
    assert fig["y_to"] == 60.0  # the left range rides the page's own typed Y range
    assert "pareto_right_title" not in fig  # a column with no long name is not a title
    # the figure the stage then draws is Origin's read-back: line on the bar centres, from bar 1
    res = pareto_series(LABELS, COUNTS, keep_order=True)
    geo = pareto_geometry(res, centred=True, right_max=110.0)
    np.testing.assert_allclose([p[1] for p in geo["line"]], _sheet().values[:, 1], atol=1e-9)
    assert geo["y2_domain"] == [0.0, 110.0]


def test_a_sheet_already_descending_keeps_the_sort_and_a_right_axis_at_100_is_default() -> None:
    counts = [33.0, 24.0, 12.0, 9.0, 6.0]
    figs = _page(5)
    figs[1]["y_to"] = 100.0
    (fig,) = apply_pareto(figs, [_sheet(counts, LABELS[:5])])
    assert fig["pareto_centre_line"] is True
    assert "pareto_keep_order" not in fig
    assert "pareto_right_max" not in fig


def test_a_legacy_page_has_no_single_bar_colour_mapped() -> None:
    (fig,) = apply_pareto(_page(), [_sheet()])
    assert apply_pareto_colors([fig], b"") == [fig]  # per-bar fills: never one colour


@pytest.mark.parametrize(
    "spoil",
    [
        "style", "book", "y_log", "range", "helper", "extra_row", "time", "dup", "cum", "neg",
        "omitted", "top", "plot_type", "second_curve",
    ],
)
def test_every_unproven_part_leaves_the_page_as_it_was(spoil: str) -> None:
    figs = _page()
    sheet = _sheet()
    if spoil == "style":
        figs[1]["curves"][0]["style"] = "column"
    elif spoil == "book":
        figs[1]["curves"][0]["book"] = "Other@3"
    elif spoil == "y_log":
        figs[1]["y_log"] = True
    elif spoil == "range":
        figs[1]["x_to"] = 9.5
    elif spoil == "helper":  # layer X range reaching the helper plot's points (x = running percent)
        for f in figs:
            f["x_to"] = 40.0
    elif spoil == "extra_row":
        sheet = DataStruct.create(
            time=np.arange(9, dtype=float),
            values=np.vstack([sheet.values, [[np.nan, np.nan]]]),
            labels=["B", "C"], units=["", ""], metadata=dict(sheet.metadata),
        )
    elif spoil == "time":
        sheet = DataStruct.create(
            time=np.arange(8) + 0.5, values=sheet.values, labels=["B", "C"], units=["", ""],
            metadata=dict(sheet.metadata),
        )
    elif spoil == "dup":
        sheet = _sheet(labels=[*LABELS[:-1], "a"])
    elif spoil == "cum":
        vals = sheet.values.copy()
        vals[3, 1] += 1.0
        sheet = DataStruct.create(
            time=sheet.time, values=vals, labels=["B", "C"], units=["", ""],
            metadata=dict(sheet.metadata),
        )
    elif spoil == "neg":
        sheet = _sheet([33.0, -24.0, 12.0, 9.0, 6.0, 5.0, 3.0, 8.0])
    elif spoil == "omitted":
        figs[1]["curve_sheet_omitted"] = [{"reason": "x_not_imported"}]
    elif spoil == "top":
        figs[1]["y_to"] = 90.0  # a right axis ending below 100 would cut the line
    elif spoil == "plot_type":
        figs[0]["curves"][0]["plotType"] = "bar"
    elif spoil == "second_curve":
        figs[1]["curves"].append(dict(figs[1]["curves"][0]))
    before = copy.deepcopy(figs)
    assert apply_pareto(figs, [sheet]) == before


# ---- realdata anchors: the two MCM pages against Origin's recorded read-back ----

_MCM = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("page", "bins", "ordered"), [("Graph1B", 11, True), ("Graph2A", 8, False)]
)
def test_realdata_mcm_pages_open_with_the_recorded_layout(
    corpus_dir: Path, page: str, bins: int, ordered: bool
) -> None:
    path = corpus_dir / _MCM
    if not path.is_file():
        pytest.skip("MCM project not present")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    (fig,) = [f for f in figs if f.get("name") == page]
    assert [c["plotType"] for c in fig["curves"]] == ["pareto"]
    assert not fig.get("curve_sheet_omitted")
    # Origin's read-back (paretobin_2026-12.md): left 0 to 60, right 0 to 110, line on the centres
    assert (fig["y_from"], fig["y_to"]) == (0.0, 60.0)
    assert fig["pareto_centre_line"] is True
    assert fig["pareto_right_max"] == 110.0
    assert fig.get("pareto_keep_order", False) == (not ordered)  # Graph2A keeps "Other" last
    sheet = next(b for b in books if b.metadata.get("origin_book") == fig["curves"][0]["book"])
    cells = sheet.metadata["origin_text_columns"]["A"]
    count, cum = sheet.values[:, 0], sheet.values[:, 1]
    assert len(cells) == bins
    res = pareto_series(cells, count, keep_order=True)
    assert res["labels"] == cells
    geo = pareto_geometry(res, centred=True, right_max=110.0)
    # the first drawn point is the first bar's running percent (33), the last is 100, all on x = k
    assert geo["line"][0][1] == pytest.approx(cum[0]) == pytest.approx(33.0)
    np.testing.assert_allclose([p[1] for p in geo["line"]], cum, atol=1e-6)
    assert [p[0] for p in geo["line"]] == list(map(float, range(bins)))
    assert geo["y2_domain"] == [0.0, 110.0]
    # the type-232 helper plot (x = y = the running percent) lies right of the layer's X range
    assert fig["x_to"] < float(np.min(cum))
    other = [f for f in figs if f.get("name") == page]
    assert len(other) == 1  # layer 2 folded into the one figure
