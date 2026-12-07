"""A panel partly off its page is cut at the edge (F-373), against the screen's wire case."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc import figure_page as fp
from quantized.calc.figure_page_cut import visible_page_rect

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "page_cut.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_the_rule_is_the_wire_case(c: dict[str, Any]) -> None:
    got = visible_page_rect(c["rect"])
    if c["visible"] is None:
        assert got is None
    else:
        assert got == pytest.approx(c["visible"])


def test_a_non_finite_rect_is_refused() -> None:
    assert visible_page_rect([math.nan, 0.1, 0.5, 0.4]) is None
    assert visible_page_rect([0.1, 0.1, math.inf, 0.4]) is None


def _page(rect: tuple[float, float, float, float]) -> bytes:
    x = np.linspace(0, 1, 5)
    p = fp.PagePanel(x=x, series=[("s", x)], row=0, col=0, page_rect=rect)
    return fp.render_figure_page([p], rows=1, cols=1, fmt="png", width_in=4, height_in=3, dpi=60)


def test_a_cut_panel_renders_and_a_refused_one_raises() -> None:
    assert _page((0.2, 0.1, 0.9, 0.5))[:4] == b"\x89PNG"
    with pytest.raises(ValueError, match="page_rect must start on the page"):
        _page((0.6, 0.1, 1.0, 0.5))


def test_a_cut_panel_keeps_its_true_place() -> None:
    """A panel cut at the right edge keeps its left spine where an uncut one has it."""
    import io

    from PIL import Image

    def left_spine(rect: tuple[float, float, float, float]) -> int:
        a = np.asarray(Image.open(io.BytesIO(_page(rect))).convert("L"))
        rows = a[int(0.2 * 180) : int(0.5 * 180)]  # inside the frame's height
        dark = (rows < 100).sum(axis=0)
        return int(np.argmax(dark))

    assert abs(left_spine((0.2, 0.1, 0.9, 0.6)) - left_spine((0.2, 0.1, 0.5, 0.6))) <= 1
