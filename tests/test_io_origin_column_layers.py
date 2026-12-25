"""Several column plots of one upright layer over a numeric X are XY bars (F-1803,
``io/origin_project/opju_column_layers.py``): a plot group side by side, plots of their own at one
place, the layer's lines kept. Before, two or more column plots of a layer drew as lines.

CI part: the layer's shape with a NEG for every refusal. Realdata part: ``SOP_meas`` Graph51.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_column_layers import XY_COLUMNS, numeric_columns_xy
from quantized.io.origin_project.opju_stat_plots import _single_column_only
from quantized.io.origin_project.opju_text_bars import refuse_rows_on_panels

SOP = "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"


def _book(text: bool = False) -> Any:
    meta: dict[str, Any] = {
        "origin_book": "B",
        "origin_column_names": ["C", "D", "E", "F"],
        "x_column_name": "A",
    }
    if text:
        meta["origin_text_columns"] = {"A": ["a", "b", "c"]}
    return SimpleNamespace(metadata=meta, values=np.ones((3, 4)), time=np.array([0.0, 1 / 3, 1.0]))


def _col(y: str, role: str, x: str = "A", book: str = "B") -> dict[str, Any]:
    return {"book": book, "x": x, "y": y, "plotType": "column", "plotGroup": role}


def _line(y: str, x: str = "A") -> dict[str, Any]:
    return {"book": "B", "x": x, "y": y, "style": "line_symbol"}


def _fig(curves: list[dict[str, Any]], **extra: Any) -> dict[str, Any]:
    return {"name": "G", "axes_exchanged": False, "curves": curves, **extra}


def _sides(fig: dict[str, Any]) -> list[bool]:
    return [bool(c.get("barSide")) for c in fig["curves"]]


def test_a_group_beside_lines_and_a_column_of_its_own() -> None:
    """The shape of ``SOP_meas`` Graph51: a group of three, three lines, one more column."""
    curves = [
        _col("C", "head"),
        _col("D", "member"),
        _col("E", "member"),
        _line("F"),
        _col("F", "standalone"),
    ]
    out = numeric_columns_xy(_fig(curves), [_book()])
    assert out[XY_COLUMNS] is True and out["bar_marks_not_decoded"] is True
    assert _sides(out) == [True, True, True, False, False]
    assert [c.get("plotType") for c in out["curves"]] == ["column"] * 3 + [None, "column"]
    # the later pass that turned several columns into lines leaves this layer alone
    assert _single_column_only(out) is out
    assert _single_column_only(_fig(curves))["curves"][0].get("plotType") is None


def test_a_group_listed_before_every_line_lies_beneath_them() -> None:
    bars = [_col("C", "head"), _col("D", "member")]
    assert numeric_columns_xy(_fig([*bars, _line("F")]), [_book()])["bars_beneath_lines"] is True
    assert "bars_beneath_lines" not in numeric_columns_xy(_fig([_line("F"), *bars]), [_book()])
    assert "bars_beneath_lines" not in numeric_columns_xy(_fig(bars), [_book()])


def test_columns_that_are_each_their_own_stand_at_one_place() -> None:
    out = numeric_columns_xy(_fig([_col("C", "standalone"), _col("D", "standalone")]), [_book()])
    assert out[XY_COLUMNS] is True and _sides(out) == [False, False]


@pytest.mark.parametrize(
    "curves",
    [
        [_col("C", "standalone")],  # one column is drawn already
        [_col("C", "head"), _col("D", "member"), _col("E", "head"), _col("F", "member")],
        [_col("C", "member"), _col("D", "member")],  # no head
        [_col("C", "head"), _col("D", "standalone")],  # a head with no member
        [_col("C", "head"), _col("D", "standalone"), _col("E", "member")],  # not contiguous
        [_col("C", "head"), _col("D", None)],  # type: ignore[arg-type]  # a role not read
        [_col("C", "standalone"), _col("D", "standalone", x="E")],  # two X columns
        [_col("C", "standalone"), _col("D", "standalone"), _line("F", x="E")],  # a line elsewhere
        [_col("C", "standalone"), _col("D", "standalone"), {**_line("F"), "plotType": "area"}],
        [_col("C", "standalone", x=""), _col("D", "standalone", x="")],  # no X column
    ],
)
def test_a_layer_that_does_not_prove_is_left_as_it_was(curves: list[dict[str, Any]]) -> None:
    fig = _fig(curves)
    assert numeric_columns_xy(fig, [_book()]) is fig


def test_a_stacked_layer_is_drawn_stacked_never_side_by_side() -> None:
    """``Bariumoxid`` ModulationTCRGraph_TEMPL layer 1: one group of columns on a stacked layer."""
    curves = [_col("C", "head"), _col("D", "member"), _col("E", "member")]
    out = numeric_columns_xy(_fig(curves, layer_stacked=True, stack_percent=False), [_book()])
    assert out[XY_COLUMNS] is True and _sides(out) == [False] * 3
    assert [c["barStack"] for c in out["curves"]] == [True] * 3


@pytest.mark.parametrize(
    ("curves", "percent"),
    [
        ([_col("C", "head"), _col("D", "member")], True),  # a 100 % stack
        ([_col("C", "head"), _col("D", "member")], None),  # the flag not read
        ([_col("C", "standalone"), _col("D", "standalone")], False),  # no group
        ([_col("C", "head"), _col("D", "member"), _col("E", "standalone")], False),
        ([_col("C", "head"), _col("D", "member"), _line("F")], False),  # a line beside them
    ],
)
def test_a_stacked_layer_that_does_not_prove_is_left_as_it_was(
    curves: list[dict[str, Any]], percent: bool | None
) -> None:
    fig = _fig(curves, layer_stacked=True, stack_percent=percent)
    assert numeric_columns_xy(fig, [_book()]) is fig


def test_another_stage_a_turned_layer_and_a_text_x_are_not_taken() -> None:
    curves = [_col("C", "head"), _col("D", "member")]
    for extra in ({"bar_layout": "grouped"}, {"xy_text_bars": True}, {"bar_categories": True}):
        fig = _fig(curves, **extra)
        assert numeric_columns_xy(fig, [_book()]) is fig
    for exchanged in (True, None):
        fig = _fig(curves, axes_exchanged=exchanged)
        assert numeric_columns_xy(fig, [_book()]) is fig
    fig = _fig(curves)
    assert numeric_columns_xy(fig, [_book(text=True)]) is fig


def test_a_curves_own_rows_stay_on_such_a_layer_of_a_one_layer_page() -> None:
    """``refuse_rows_on_panels`` took the rows of two or more column plots drawn as lines."""
    curves = [{**_col("C", "head"), "rows": {"from": 0, "to": 1}}, _col("D", "member")]
    kept = refuse_rows_on_panels([_fig(curves, **{XY_COLUMNS: True})], "ranged")[0]
    assert kept["curves"][0]["rows"] == {"from": 0, "to": 1}
    gone = refuse_rows_on_panels([_fig(curves)], "ranged")[0]
    assert len(gone["curves"]) == 1 and gone["curve_sheet_omitted"][0]["reason"] == "ranged"


@pytest.mark.realdata
def test_realdata_a_page_of_columns_and_lines_draws_its_columns() -> None:
    path = origin_corpus_dir() / SOP
    if not has_project(path):
        pytest.skip("SOP_meas absent")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    # the page's second Y scale is a layer of its own after the second-axis split (F-1600)
    first, second = [f for f in payload["figures"] if f.get("name") == "Graph51"]
    curves = [*first["curves"], *second["curves"]]
    columns = [c for c in curves if c.get("plotType") == "column"]
    lines = [c for c in curves if c.get("style") == "line_symbol"]
    assert len(columns) == 4 and len(lines) == 3
    assert [bool(c.get("barSide")) for c in second["curves"]] == [True, True, True]
    assert [c.get("plotType") for c in second["curves"]] == ["column"] * 3
    assert len({(c["book"], c["x"]) for c in curves}) == 1
    assert not any("barSide" in c for c in first["curves"])
    assert second["bars_beneath_lines"] is True
