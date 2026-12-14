"""A plot that draws neither line nor symbol is left out (F-1032); drop lines are drawn (F-1040).

Synthetic records show the shape (line + symbol, connect byte 17 = 0, symbols hidden; byte 28 = 1
for vertical drop lines). The ``realdata`` anchors are Tsui ``XRD1`` layers 5 and 6, whose plots
Origin draws as drop-line sticks only (COM: ``get %C -lv`` = 1, ``-l`` = 0, shape 0), and
``XRD3`` Graph4 layer 1, a scatter with drop lines that stays drawn.
"""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_drawless import (
    DROP_LINES_NOT_DRAWN,
    NO_LINE_NO_SYMBOL,
    drawless_reason,
    with_drop_lines,
)


def _record(*, style: int = 0xCA, connect: int = 0, size500: int = 0, drop: int = 0) -> bytes:
    rec = bytearray(519)
    rec[76] = style
    rec[17] = connect
    rec[25:27] = size500.to_bytes(2, "little")
    rec[23] = 1  # a real symbol shape
    rec[28] = drop
    return bytes(rec)


def test_no_line_and_no_symbol_with_drop_lines() -> None:
    assert drawless_reason(_record(drop=1)) == DROP_LINES_NOT_DRAWN


def test_the_opj_reader_keeps_a_drop_line_plot_because_its_sticks_are_drawn() -> None:
    assert drawless_reason(_record(drop=1), sticks_drawn=True) == ""
    assert drawless_reason(_record(), sticks_drawn=True) == NO_LINE_NO_SYMBOL  # nothing: out


def _with_width(rec: bytes, width500: int) -> bytes:
    b = bytearray(rec)
    b[282:284] = width500.to_bytes(2, "little")
    return bytes(b)


def test_a_stick_only_plot_becomes_a_drops_series() -> None:
    curve = {"style": "line", "lineWidth": 3.0, "symbol": "circle", "color": "#008000"}
    out = with_drop_lines(curve, _with_width(_record(drop=1), 3000))
    assert out == {"style": "drops", "color": "#008000", "dropLines": "vertical", "dropWidth": 3}


def test_a_scatter_with_drop_lines_keeps_its_symbols_and_gains_sticks() -> None:
    curve = {"style": "scatter", "symbol": "circle", "symbolSize": 9.0}
    out = with_drop_lines(curve, _with_width(_record(style=0xC9, drop=1, size500=4500), 4000))
    assert out == {**curve, "dropLines": "vertical", "dropWidth": 4}


@pytest.mark.parametrize("width", [0, 3500, 40000])
def test_an_unproven_stick_width_is_not_read(width: int) -> None:
    out = with_drop_lines({"style": "scatter"}, _with_width(_record(style=0xC9, drop=1), width))
    assert out == {"style": "scatter", "dropLines": "vertical"}


@pytest.mark.parametrize("rec", [_record(style=0xC9), _record(style=0xC9, drop=4)])
def test_no_drop_lines_leaves_the_curve_alone(rec: bytes) -> None:
    curve = {"style": "scatter"}
    assert with_drop_lines(curve, rec) == curve


def test_a_column_plot_carries_no_drop_lines() -> None:
    curve = {"plotType": "column"}
    assert with_drop_lines(curve, _record(drop=1)) == curve


def test_no_line_and_no_symbol_without_drop_lines() -> None:
    assert drawless_reason(_record()) == NO_LINE_NO_SYMBOL


@pytest.mark.parametrize(
    "rec",
    [
        _record(connect=1),  # a line joins the points
        _record(size500=4500),  # a symbol is drawn
        _record(style=0xC9, drop=1),  # a scatter keeps its symbols
        _record(style=0xC8, drop=1),
        _record(drop=4),  # byte 28 = 4 is another feature: no drop-line claim, still nothing drawn
    ][:4],
)
def test_a_plot_that_draws_something_is_kept(rec: bytes) -> None:
    assert drawless_reason(rec) == ""


def test_no_record_or_a_short_one_is_kept() -> None:
    assert drawless_reason(None) == ""
    assert drawless_reason(b"\x00" * 20) == ""


@pytest.mark.realdata
def test_xrd1_stick_panels_import_as_drop_line_series() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {
        f["layer"]: (
            [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]],
            [o["reason"] for o in f.get("curve_sheet_omitted", [])],
        )
        for f in payload["figures"]
    }
    assert seen == {
        4: ([("N", "line", None)], []),
        5: ([("J", "drops", "vertical")], []),
        6: ([("L", "drops", "vertical")], []),
    }


@pytest.mark.realdata
def test_a_scatter_with_drop_lines_draws_symbols_and_sticks() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD3.opj"))
    if not hits:
        pytest.skip("XRD3 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = [
        (f["layer"], [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]])
        for f in payload["figures"]
    ]
    assert seen == [
        (1, [("B", "scatter", "vertical")]),
        (2, [("F", "line", None)]),
    ]
