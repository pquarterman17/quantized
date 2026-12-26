"""A plot whose column id names no worksheet column is named, not silently lost
(``opju_unresolved_columns``, F-910).

Synthetic bytes for the shape (an id token the table does not hold); the
``realdata`` anchors are layers Origin 2026b COM (2026-12-10, the empty-pages
read-back) lists plots for: loose ``[??]`` datasets, a fit-curve result sheet and a
Pareto bin sheet.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_figure_curves import ColumnIdTable
from quantized.io.origin_project.opju_unresolved_columns import (
    COLUMN_ID_UNRESOLVED,
    extract_curves_noting_unresolved,
    settle_unresolved,
    unresolved_ids,
)
from quantized.routes.parsers import _import_with_books


def _token(cid: int) -> bytes:
    """``<flag> 01 01 01 80 03 <id u16> <flag>``: the id-chunk token of one plot."""
    return b"\x00\x01\x01\x01\x80\x03" + cid.to_bytes(2, "little") + b"\x00" + b"\x00" * 40


def _table(ids: dict[int, tuple[str, str]]) -> ColumnIdTable:
    return ColumnIdTable(ids, {}, {}, frozenset(b for b, _ in ids.values()))


def test_unresolved_ids_are_the_token_ids_the_table_does_not_hold() -> None:
    b = _token(0x0123) + _token(0x0200) + _token(0x0123) + _token(0x0300)
    table = _table({0x0200: ("Book1", "B")})
    assert unresolved_ids(b, 0, len(b), table) == [0x0123, 0x0300]  # once each, token order


def test_a_layer_with_no_curve_names_each_unresolved_plot() -> None:
    b = _token(0x0123) + _token(0x0124)
    omitted: list[tuple[int, dict[str, str]]] = []
    curves = extract_curves_noting_unresolved(b, 0, len(b), _table({}), None, omitted, None, None)
    assert curves == []
    assert [(i, n["reason"]) for i, n in omitted] == [
        (0, COLUMN_ID_UNRESOLVED),
        (1, COLUMN_ID_UNRESOLVED),
    ]


def test_a_layer_that_draws_a_curve_is_unchanged() -> None:
    """NEG: with one id resolved the layer already draws; the other id stays silent as before."""
    b = _token(0x0200) + _token(0x0123)
    omitted: list[tuple[int, dict[str, str]]] = []
    table = _table({0x0200: ("Book1", "B")})
    curves = extract_curves_noting_unresolved(b, 0, len(b), table, None, omitted, None, None)
    assert [c["y"] for c in curves] == ["B"]
    assert omitted == []


def test_a_layer_with_no_token_has_no_note() -> None:
    omitted: list[tuple[int, dict[str, str]]] = []
    b = b"\x00" * 64
    assert (
        extract_curves_noting_unresolved(b, 0, len(b), _table({}), None, omitted, None, None) == []
    )
    assert omitted == []


def _note(reason: str = COLUMN_ID_UNRESOLVED) -> dict[str, str]:
    return {"book": "", "x": "", "y": "", "recorded": "", "reason": reason}


def test_a_page_that_draws_after_all_loses_the_note() -> None:
    """A map layer's token names its matrix (bound later): no curve was left out there."""
    figs = [{"name": "M", "map": {"book": "V"}, "curve_sheet_omitted": [_note()]}]
    assert settle_unresolved(figs)[0]["curve_sheet_omitted"] == []


def test_an_empty_page_keeps_the_note_and_other_reasons_stay() -> None:
    empty = {"name": "E", "curve_sheet_omitted": [_note()]}
    mixed = {"name": "X", "map": {"book": "V"}, "curve_sheet_omitted": [_note(), _note("hidden")]}
    out = settle_unresolved([empty, mixed])
    assert out[0]["curve_sheet_omitted"] == [_note()]
    assert len(out[1]["curve_sheet_omitted"]) == 2


# ---- realdata anchors (Origin 2026b COM read-back of the plots, 2026-12-10) ----

_ANCHORS = {
    # (the tech_gabp loose datasets are named by place since F-911: test_io_origin_ordinal_ids.py)
    # function datasets (F35..F37), unnamed notes until they were read (F-1667)
    "origin/public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju": (
        "Graph82",
        1,
    ),
}


@pytest.mark.realdata
@pytest.mark.parametrize("rel", sorted(_ANCHORS))
def test_realdata_a_page_of_function_plots_draws_them_and_names_the_one_not_read(
    corpus_dir: Path, rel: str
) -> None:
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    name, layer = _ANCHORS[rel]
    payload, _books = _import_with_books(p)
    fig = next(f for f in payload["figures"] if f["name"] == name and f["layer"] == layer)
    assert [c["y"] for c in fig["curves"]] == ["F35", "F36"]
    notes = [(n["y"], n["reason"]) for n in fig["curve_sheet_omitted"]]
    assert notes == [("F37", "function_not_read")]  # its formula has no x: Origin draws no point
