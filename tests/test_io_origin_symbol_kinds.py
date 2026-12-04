"""Origin's symbol shapes 9 to 19 and the kinds it draws nothing for (F-713, F-714).

The names are Origin's own contact sheet (``docs/origin_re/specimens_w52.md`` section 1). The record
byte 23 is the kind (``curve_style_oracle`` read-back), so the decoder only names it.
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project.curve_style_color import style_fields
from test_io_origin_curve_looks import LINE_SYMBOL, SCATTER, record


@pytest.mark.parametrize(
    ("kind", "name"),
    [
        (9, "hbar"),
        (10, "vbar"),
        (15, "lefttriangle"),
        (16, "righttriangle"),
        (17, "hexagon"),
        (18, "fivestar"),
        (19, "pentagon"),
        (44, "square"),
        (100, "square"),
    ],
)
def test_a_proven_kind_is_named(kind: int, name: str) -> None:
    out = style_fields(record(style=LINE_SYMBOL, kind=kind, symbol_color=1))
    assert out["symbol"] == name and out["style"] == "line_symbol"
    assert style_fields(record(style=SCATTER, kind=kind, symbol_color=1))["symbol"] == name


@pytest.mark.parametrize("kind", [11, 12, 13, 14, 20])
def test_a_kind_the_app_has_no_shape_for_stays_a_symbol_plot_without_a_name(kind: int) -> None:
    out = style_fields(record(style=LINE_SYMBOL, kind=kind, symbol_color=1))
    assert out["style"] == "line_symbol" and "symbol" not in out


@pytest.mark.parametrize("kind", [21, 23, 30, 67, 101, 110, 127, 255])
def test_a_kind_origin_draws_nothing_for_is_a_plain_line(kind: int) -> None:
    out = style_fields(record(style=LINE_SYMBOL, kind=kind, symbol_color=1))
    assert out["style"] == "line" and "symbol" not in out and "symbolSize" not in out


def test_the_first_eight_are_as_before() -> None:
    names = [style_fields(record(kind=k, symbol_color=1))["symbol"] for k in range(1, 9)]
    assert names == [
        "square",
        "circle",
        "triangle",
        "downtriangle",
        "diamond",
        "plus",
        "cross",
        "star",
    ]
