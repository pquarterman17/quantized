"""A plot that draws neither line nor symbol is left out by its mechanism (F-1032).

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
def test_xrd1_stick_panels_are_left_out_by_name_of_their_mechanism() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {
        f["layer"]: (
            [c["y"] for c in f["curves"]],
            [o["reason"] for o in f.get("curve_sheet_omitted", [])],
        )
        for f in payload["figures"]
    }
    assert seen == {
        4: (["N"], []),
        5: ([], [DROP_LINES_NOT_DRAWN]),
        6: ([], [DROP_LINES_NOT_DRAWN]),
    }


@pytest.mark.realdata
def test_a_scatter_with_drop_lines_stays_drawn() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD3.opj"))
    if not hits:
        pytest.skip("XRD3 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    assert [(f["layer"], [c["y"] for c in f["curves"]]) for f in payload["figures"]] == [
        (1, ["B"]),
        (2, ["F"]),
    ]
