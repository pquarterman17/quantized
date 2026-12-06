"""Column charts over text categories (``opju_category_bars``, ledger F-522).

Synthetic books and figures only; the ``realdata`` tests run the public corpus and compare the
import with Origin's read-back at test time (skipped without them).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from quantized.io.origin_project.opju_bar_kinds import (
    BAR_LAYOUT,
    TEXT_X_NOT_DRAWN,
    apply_bar_kinds,
)
from quantized.io.origin_project.opju_category_bars import (
    BAR_CATEGORIES,
    TEXT_X_BAR,
    category_layout,
    join_categories,
    join_series,
    text_cells,
)
from quantized.io.origin_project.opju_curve_sheets import unbound_rebinds

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "category_join.json"


def _book(name: str, cells: list[str], cols: dict[str, list[float]]) -> Any:
    """A sheet with no numeric X: a Text column ``A`` designated X, Y columns ``cols``."""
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


def _curves(book: str, ys: str, kind: str = "column") -> list[dict[str, Any]]:
    return [
        {"book": book, "x": "A", "y": y, "plotType": kind, "plotGroup": "member" if i else "head"}
        for i, y in enumerate(ys)
    ]


def _fig(curves: list[dict[str, Any]], **flags: Any) -> dict[str, Any]:
    return {"name": "Graph1", "layer": 1, "curves": curves, "legend_labels": [], **flags}


def _apply(figs: list[dict[str, Any]], books: list[Any]) -> list[dict[str, Any]]:
    return apply_bar_kinds(figs, b"", books)


_CELLS = ["x", "y", "z"]
_BK = _book("Bk@2", _CELLS, {"B": [1, 2, 3], "C": [4, 5, 6]})


# ── the join ─────────────────────────────────────────────────────────────────


def _case_ids() -> list[str]:
    return [c["name"] for c in json.loads(FIXTURE.read_text("utf-8"))["cases"]]


@pytest.mark.parametrize("case", json.loads(FIXTURE.read_text("utf-8"))["cases"], ids=_case_ids())
def test_the_join_equals_the_wire_fixture(case: dict[str, Any]) -> None:
    got = join_series(case["cells"], [[math.nan if v is None else v for v in y] for y in case["y"]])
    if case["categories"] is None:
        assert got is None
        return
    assert got is not None
    labels, values = got
    assert labels == case["categories"]
    want = [[math.nan if v is None else v for v in row] for row in case["values"]]
    np.testing.assert_allclose(np.asarray(values, float), np.asarray(want, float), equal_nan=True)


def test_join_categories_is_none_for_no_curves() -> None:
    assert join_categories([]) is None


# ── what a text X is ─────────────────────────────────────────────────────────


def test_text_cells_drop_trailing_blanks_and_refuse_a_blank_inside() -> None:
    assert text_cells([_book("B", ["a", "b", "", ""], {"B": [1, 2]})], "B", "A") == ["a", "b"]
    assert text_cells([_book("B", ["a", "", "c"], {"B": [1, 2, 3]})], "B", "A") is None
    assert text_cells([_BK], "Bk@2", "Q") is None  # not a text column
    assert text_cells([_BK], "Other", "A") is None  # not a book


# ── the layout ───────────────────────────────────────────────────────────────


def _layout(curves: list[dict[str, Any]], books: list[Any], **kw: Any) -> bool:
    args: dict[str, Any] = {"layers": 1, "exchanged": False, "grouped": True, **kw}
    return category_layout(
        curves, "column", args["layers"], args["exchanged"], args["grouped"], books
    )


def test_a_grouped_text_x_layer_is_the_category_chart() -> None:
    assert _layout(_curves("Bk@2", "BC"), [_BK])


@pytest.mark.parametrize(
    "kw",
    [{"layers": 2}, {"exchanged": None}, {"exchanged": True}, {"grouped": False}],
    ids=["two layers", "axes unread", "turned", "not one plot group"],
)
def test_the_layer_gates(kw: dict[str, Any]) -> None:
    assert not _layout(_curves("Bk@2", "BC"), [_BK], **kw)


def test_one_curve_is_not_a_group() -> None:
    assert not _layout(_curves("Bk@2", "B"), [_BK])


@pytest.mark.parametrize(
    "key", ["rowFilter", "xRows", "rowRange", "yErr"], ids=lambda k: f"curve key {k}"
)
def test_a_curve_that_moves_its_rows_or_has_a_bar_already_is_refused(key: str) -> None:
    curves = _curves("Bk@2", "BC")
    curves[1][key] = "x"
    assert not _layout(curves, [_BK])


def test_a_numeric_x_is_not_a_category_chart() -> None:
    num = SimpleNamespace(
        metadata={"origin_book": "N", "origin_column_names": ["B"], "x_column_name": "A"},
        time=np.arange(3.0),
        values=np.ones((3, 1)),
    )
    assert not _layout(_curves("N", "BB"), [num])


def test_a_value_beside_no_category_refuses_the_chart() -> None:
    long_y = _book("Bk@2", ["x", "y"], {"B": [1, 2, 3], "C": [4, 5]})  # B has a row 3 with no text
    assert not _layout(_curves("Bk@2", "BC"), [long_y])
    ok = _book("Bk@2", ["x", "y"], {"B": [1, 2, math.nan], "C": [4, 5]})
    assert _layout(_curves("Bk@2", "BC"), [ok])


def test_sheets_in_another_order_join_but_a_repeat_among_different_lists_does_not() -> None:
    other = _book("Bk@3", ["z", "x", "y"], {"B": [30, 10, 20]})
    mixed = _curves("Bk@2", "B") + _curves("Bk@3", "B")
    mixed[1]["plotGroup"] = "member"
    assert _layout(mixed, [_BK, other])
    rep = _book("Bk@3", ["x", "x", "y"], {"B": [1, 2, 3]})
    assert not _layout(mixed, [_BK, rep])


# ── through the figure pass ──────────────────────────────────────────────────


def test_the_figure_pass_draws_the_category_chart() -> None:
    (f,) = _apply([_fig(_curves("Bk@2", "BC"), axes_exchanged=False)], [_BK])
    assert f[BAR_LAYOUT] == "grouped" and f[BAR_CATEGORIES] is True
    assert [c["plotType"] for c in f["curves"]] == ["column", "column"]
    assert all(TEXT_X_BAR not in c and "plotGroup" not in c for c in f["curves"])
    assert not f.get("curve_sheet_omitted")


def test_a_stacked_text_layer_is_stacked_or_percent_by_the_flag() -> None:
    for flag, layout in ((False, "stacked"), (True, "percent")):
        curves = _curves("Bk@2", "BC", kind="stacked_column")
        (f,) = _apply([_fig(curves, axes_exchanged=False, stack_percent=flag)], [_BK])
        assert f[BAR_LAYOUT] == layout and f[BAR_CATEGORIES] is True


def test_a_text_layer_on_a_sheet_that_does_not_prove_is_left_out_with_its_reason() -> None:
    """Two plots over DIFFERENT categories are one chart neither stage can hold."""
    other = _book("Bk@3", ["p", "q", "r"], {"B": [1, 2, 3]})
    tagged = [{**c, TEXT_X_BAR: True} for c in _curves("Bk@2", "B") + _curves("Bk@3", "B")]
    tagged[1]["plotGroup"] = "member"
    f1, f2 = _fig(tagged, axes_exchanged=False), _fig(tagged, axes_exchanged=False, layer=2)
    out = _apply([f1, f2], [_BK, other])
    for f in out:
        assert f["curves"] == []
        assert [o["reason"] for o in f["curve_sheet_omitted"]] == [TEXT_X_NOT_DRAWN] * 2


def test_a_text_curve_of_the_first_sheet_is_never_left_out_by_this_pass() -> None:
    """Only a curve ``unbound_rebinds`` admitted (a sheet N) is tagged: sheet 1 draws as before."""
    book = _book("Bk", _CELLS, {"B": [1, 2, 3], "C": [4, 5, 6]})
    f1, f2 = (_fig(_curves("Bk", "BC"), axes_exchanged=False, layer=n) for n in (1, 2))
    out = _apply([f1, f2], [book])
    assert [len(f["curves"]) for f in out] == [2, 2]


# ── the sheet check admits the text X ────────────────────────────────────────


def test_unbound_rebinds_keeps_a_column_over_a_text_x_and_tags_it() -> None:
    fig = _fig(_curves("Bk@2", "BC"), legend_labels=["a", "b"])
    (out,) = unbound_rebinds([fig], [_BK])
    assert len(out["curves"]) == 2 and all(c[TEXT_X_BAR] for c in out["curves"])


def test_a_plain_line_over_a_text_x_is_kept_and_tagged() -> None:
    curve = {"book": "Bk@2", "x": "A", "y": "B"}
    (out,) = unbound_rebinds([_fig([curve])], [_BK])
    assert [c[TEXT_X_BAR] for c in out["curves"]] == [True]  # opju_text_bars decides


@pytest.mark.parametrize("kind", ["line", "step", "area"])
def test_any_other_curve_against_a_text_x_is_still_left_out(kind: str) -> None:
    curve: dict[str, Any] = {"book": "Bk@2", "x": "A", "y": "B", "plotType": kind}
    (out,) = unbound_rebinds([_fig([curve])], [_BK])
    assert out["curves"] == []
    assert [o["reason"] for o in out["curve_sheet_omitted"]] == ["x_not_imported"]
