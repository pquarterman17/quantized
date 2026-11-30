"""``opju_pareto``: an Origin Pareto page proven by its numbers (F-181), and its refusals."""

from __future__ import annotations

import copy
from typing import Any

import numpy as np
import pytest

from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_curve_sheets import unbound_rebinds
from quantized.io.origin_project.opju_pareto import apply_pareto

LABELS = ["alpha", "beta", "gamma", "delta", "eps"]
COUNTS = [42.0, 27.0, 15.0, 9.0, 4.0]


def _cum(counts: list[float]) -> list[float]:
    return [0.0, *(100 * np.cumsum(counts) / sum(counts)).tolist()]


def _sheet(
    labels: list[str] = LABELS,
    counts: list[float] = COUNTS,
    line: list[float] | None = None,
    time: np.ndarray | None = None,
    extra: float = float("nan"),
) -> DataStruct:
    n = len(labels)
    vals = np.column_stack([[*counts, extra], line if line is not None else _cum(counts)])
    return DataStruct.create(
        time=time if time is not None else np.arange(n + 1) + 0.5,
        values=vals,
        labels=["Count", "Cumulative Frequency"],
        units=["", ""],
        metadata={
            "origin_book": "Raw@2",
            "x_column_name": "C",
            "origin_column_names": ["B", "D"],
            "origin_text_columns": {"A": list(labels)},
            "column_designations": {"A": "X", "B": "Y", "C": "X", "D": "Y"},
        },
    )


def _table(counts: list[float] = COUNTS) -> DataStruct:
    pct = [100 * c / sum(counts) for c in counts]
    cum = np.cumsum(pct)
    rows = [[round(float(x), 2) for x in col] for col in (counts, pct, cum)]
    return DataStruct.create(
        time=np.array([r[0] for r in rows]),
        values=np.array([r[1:] for r in rows]),
        labels=["B", "C", "D", "E"],
        units=[""] * 4,
        metadata={"origin_book": "Table1", "origin_column_names": ["B", "C", "D", "E"]},
    )


def _page() -> list[dict[str, Any]]:
    one: dict[str, Any] = {
        "name": "Graph1",
        "layer": 1,
        "x_from": 0.5,
        "x_to": 5.5,
        "y_from": 0.0,
        "y_to": 97.0,
        "annotations": ["Table1"],
        "curves": [{"book": "Raw@2", "x": "A", "y": "B", "plotType": "column", "style": "line"}],
    }
    two = {
        "name": "Graph1",
        "layer": 2,
        "x_from": 0.5,
        "x_to": 5.5,
        "y_from": 0.0,
        "y_to": 100.0,
        "curves": [],
    }
    return [one, two]


def test_a_proven_page_is_one_pareto_figure_with_its_table() -> None:
    (fig,) = apply_pareto(_page(), [_sheet(), _table()])
    assert fig["layer"] == 1
    assert [(c["book"], c["x"], c["y"], c["plotType"]) for c in fig["curves"]] == [
        ("Raw@2", "A", "B", "pareto")
    ]
    assert "style" not in fig["curves"][0]
    assert fig["pareto_table"] is True


def test_the_tagged_curve_survives_the_unbound_rebind_check() -> None:
    """A text X is otherwise left out (``x_not_imported``); the proof is what admits it."""
    books = [_sheet(), _table()]
    (fig,) = unbound_rebinds(apply_pareto(_page(), books), books)
    assert len(fig["curves"]) == 1 and not fig.get("curve_sheet_omitted")
    plain, _ = unbound_rebinds(_page(), books)  # the same curve without the proof is still left out
    assert plain["curves"] == [] and plain["curve_sheet_omitted"][0]["reason"] == "x_not_imported"


def test_no_table_flag_without_a_table_that_equals_the_modes_cells() -> None:
    (fig,) = apply_pareto(_page(), [_sheet()])
    assert "pareto_table" not in fig
    (fig,) = apply_pareto(_page(), [_sheet(), _table([42.0, 27.0, 15.0, 9.0, 5.0])])
    assert fig["curves"][0]["plotType"] == "pareto" and "pareto_table" not in fig


@pytest.mark.parametrize(
    "case",
    [
        "line_not_cumulative",
        "not_descending",
        "repeated_category",
        "blank_category",
        "negative",
        "two_curves",
        "layer2_has_a_curve",
        "not_a_column_plot",
        "exchanged",
        "other_x_range",
        "one_layer",
        "x_not_edges",
        "count_past_the_labels",
    ],
)
def test_anything_unproven_stays_as_layers(case: str) -> None:
    sheet, figs = _sheet(), _page()
    if case == "line_not_cumulative":
        sheet = _sheet(line=[0.0, 40.0, 70.0, 85.0, 95.0, 100.0])
    elif case == "not_descending":
        sheet = _sheet(counts=[27.0, 42.0, 15.0, 9.0, 4.0])
    elif case == "repeated_category":
        sheet = _sheet(labels=["alpha", "alpha", "gamma", "delta", "eps"])
    elif case == "blank_category":
        sheet = _sheet(labels=["alpha", "", "gamma", "delta", "eps"])
    elif case == "negative":
        sheet = _sheet(counts=[42.0, 27.0, 15.0, 9.0, -4.0])
    elif case == "two_curves":
        figs[0]["curves"].append(dict(figs[0]["curves"][0]))
    elif case == "layer2_has_a_curve":
        figs[1]["curves"] = [{"book": "Raw@2", "x": "C", "y": "D"}]
    elif case == "not_a_column_plot":
        figs[0]["curves"][0]["plotType"] = "bar"
    elif case == "exchanged":
        figs[0]["axes_exchanged"] = True
    elif case == "other_x_range":
        figs[1]["x_to"] = 4.5
    elif case == "one_layer":
        figs = figs[:1]
    elif case == "x_not_edges":
        sheet = _sheet(time=np.arange(6) + 1.0)
    elif case == "count_past_the_labels":
        sheet = _sheet(extra=1.0)  # a count in the sheet's extra row
    before = copy.deepcopy(figs)
    assert apply_pareto(figs, [sheet, _table()]) == before
