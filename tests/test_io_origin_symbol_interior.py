"""What a closed symbol shows inside, from record byte 24 (F-715).

The names are Origin's own contact sheet of the interiors (``specimens_w52.md`` section 2).
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project.curve_style_color import style_fields
from test_io_origin_curve_looks import LINE, LINE_SYMBOL, SCATTER, record


@pytest.mark.parametrize(
    ("byte", "name"),
    [
        (4, "plus"),
        (5, "cross"),
        (6, "hline"),
        (7, "vline"),
        (8, "halfbottom"),
        (9, "halfleft"),
        (10, "halftop"),
        (11, "halfright"),
    ],
)
def test_an_inside_is_named(byte: int, name: str) -> None:
    for style in (LINE_SYMBOL, SCATTER):
        out = style_fields(record(style=style, interior=byte, symbol_color=1))
        assert out["markerInterior"] == name
        assert "markerFill" not in out  # the fill (open or solid) is the other setting


@pytest.mark.parametrize("kind", [6, 7, 8, 9, 10, 20, 0, 13, 21])
def test_only_a_closed_shape_has_an_inside(kind: int) -> None:
    """An open glyph, a bar, the sphere (it ignores the interior), a group member's shape 0."""
    out = style_fields(record(kind=kind, interior=8, symbol_color=1))
    assert "markerInterior" not in out


@pytest.mark.parametrize("kind", [1, 2, 3, 4, 5, 15, 16, 17, 18, 19, 44, 100])
def test_every_closed_shape_has_one(kind: int) -> None:
    out = style_fields(record(kind=kind, interior=9, symbol_color=1))
    assert out["markerInterior"] == "halfleft"


@pytest.mark.parametrize("byte", [0, 1, 3, 12, 20, 255])  # 2 is the small centre dot (F-1800)
def test_no_other_value_is_an_inside(byte: int) -> None:
    assert "markerInterior" not in style_fields(record(interior=byte, symbol_color=1))


def test_a_plot_without_symbols_has_no_inside() -> None:
    assert "markerInterior" not in style_fields(record(style=LINE, interior=8))
    assert "markerInterior" not in style_fields(record(size500=0, interior=8))


def test_the_solid_fill_is_as_before_and_an_open_one_is_white() -> None:
    """An open symbol with an automatic fill is WHITE inside in Origin's picture (F-1800), where
    the old reading drew no body."""
    assert style_fields(record(interior=0, symbol_color=1))["markerFill"] == "solid"
    out = style_fields(record(interior=1, symbol_color=1))
    assert out["markerFill"] == "solid" and out["markerFillColor"] == "#FFFFFF"
