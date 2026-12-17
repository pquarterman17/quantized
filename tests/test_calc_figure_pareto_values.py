"""The data labels of an imported Origin Pareto page, written on the exported bars (F-1470)."""

from __future__ import annotations

import re

from quantized.calc.figure_dist3 import render_dist3_figure

LABELS = ["a", "b", "c", "d", "e"]
VALUES = [33.0, 24.0, 12.0, 9.0, 8.0]
LOOK = {"position": "centre", "ratio": 1.0, "dx": 0, "dy": 0}


def _svg(**opts: object) -> str:
    out = render_dist3_figure(
        "pareto", VALUES, LABELS, {"type": "pareto", "count": False, **opts},
        fmt="svg", style="default", title="", x_label="", y_label="", dpi=None,
        width_in=6.0, height_in=4.0, colors=None, svg_text_as_paths=False,
    )
    return out.decode()


def test_the_bars_carry_origins_numbers() -> None:
    svg = _svg(bar_value_origin=LOOK, bar_value_color="#000000")
    written = re.findall(r'<g id="bar-value[^"]*"', svg)
    assert len(written) == len(VALUES)


def test_a_page_without_the_labels_writes_none() -> None:
    assert "bar-value" not in _svg()
    assert "bar-value" not in _svg(bar_value_origin={"position": "nowhere", "ratio": 1.0})
