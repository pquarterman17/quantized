"""The OPEN mean symbol of a box layer (F-1171, specimens ``box_mean/*`` read back from Origin).

Interior 1 draws the symbol with its fill colour: automatic (-9) fills it white, a palette index
fills it with that colour, -4 leaves it hollow (not drawn: the app has no hollow mean). Interior
0 is the solid symbol of F-862, and 2 and 3 are not told apart.
"""

from __future__ import annotations

from typing import Any

import pytest

from quantized.io.origin_project import opju_box_look as bl
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE


def _opts(**kw: Any) -> dict[str, Any]:
    return {"mean_shape": 2, "mean_interior": 1, "mean_edge": -9, "mean_fill": -9, **kw}


@pytest.mark.parametrize("shape,name", [(1, "square"), (2, "circle"), (3, "triangle")])
def test_open_symbol_with_automatic_fill_is_white_in_the_border_colour(
    shape: int, name: str
) -> None:
    got = bl._mean_look(_opts(mean_shape=shape), "#808080")
    assert got == {"shape": name, "edge": "#808080", "fill": "#FFFFFF"}


def test_open_symbol_with_a_palette_fill_takes_that_colour() -> None:
    got = bl._mean_look(_opts(mean_fill=17, mean_edge=2), "#808080")
    assert got == {
        "shape": "circle",
        "edge": ORIGIN_PALETTE[2],
        "fill": "#FFFFFF",
    }  # palette 17 is white
    assert bl._mean_look(_opts(mean_fill=1), "#000000")["fill"] == ORIGIN_PALETTE[1]  # type: ignore[index]


def test_open_symbol_with_no_fill_is_hollow_and_not_drawn() -> None:
    assert bl._mean_look(_opts(mean_fill=-4), "#000000") is None


def test_solid_symbol_is_unchanged_and_other_interiors_are_not_told_apart() -> None:
    solid = bl._mean_look(_opts(mean_interior=0, mean_fill=-9), "#404040")
    assert solid == {"shape": "circle", "edge": "#404040", "fill": "#404040"}
    for interior in (2, 3):
        assert bl._mean_look(_opts(mean_interior=interior), "#000000") is None
