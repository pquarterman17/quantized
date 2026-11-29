"""The marginal corner key draws each legend ONCE (pass 20 C3).

``ax.add_artist(ax.legend(...))`` registers a legend twice: ``ax.legend`` makes it the axes'
legend and ``add_artist`` adds it again, so the last legend of the key drew at the same place
twice (SVG: two ``legend_N`` groups with the same text). Each key is now a ``Legend`` added
once. The count is of drawn legend groups in the SVG, which is what a reader's figure holds.
"""

from __future__ import annotations

import io
import re
from typing import Any

import pytest
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from matplotlib.legend import Legend

from quantized.calc.figure_dist2_key import draw_corner_key

COLORS = ["#a785fc", "#04c5b5", "#eba941"]
GROUPS = {"ids": [0, 1, 2], "labels": ["ctl", "low", "high"], "more": 0}
LEVELS = {"ids": [0, 1, 2], "labels": ["ctl", "low", "high"], "more": 0, "label": "grp"}
SIZE = {"marks": [(1.0, 3.0), (5.0, 8.5), (9.0, 14.0)], "label": "sz", "more": 0}
SIZE_CAT = {"marks": [(0.0, 3.0), (1.0, 8.5)], "labels": ["a", "b"], "label": "cat", "more": 0}


def _svg(key: dict[str, Any]) -> tuple[str, int]:
    fig = Figure(figsize=(3, 3))
    FigureCanvasAgg(fig)
    ax = fig.add_subplot(111)
    draw_corner_key(ax, key, COLORS, marker_color="#444444")
    legends = ax.get_children()
    legends = [a for a in legends if isinstance(a, Legend)]
    buf = io.StringIO()
    fig.savefig(buf, format="svg")
    return buf.getvalue(), len(legends)


@pytest.mark.parametrize(
    ("name", "key", "expected"),
    [
        ("group key", {"groups": GROUPS}, 1),
        ("colour-level key", {"color_levels": LEVELS}, 1),
        ("size key", {"size": SIZE}, 1),
        ("categorical size key", {"size": SIZE_CAT}, 1),
        ("group + size", {"groups": GROUPS, "size": SIZE}, 2),
        ("colour levels + size", {"color_levels": LEVELS, "size": SIZE}, 2),
        ("groups + levels + size", {"groups": GROUPS, "color_levels": LEVELS, "size": SIZE}, 3),
    ],
)
def test_each_key_is_one_legend(name: str, key: dict[str, Any], expected: int) -> None:
    svg, found = _svg(key)
    groups = re.findall(r'<g id="legend_\d+"', svg)
    assert found == expected, name
    assert len(groups) == expected, name


def test_the_size_marks_are_drawn_once_each() -> None:
    svg, _ = _svg({"size": SIZE})
    # the three marks are markers of ONE legend, not two copies of the set
    assert svg.count('id="legend_1"') == 1
    assert 'id="legend_2"' not in svg
    assert len(re.findall(r'<g id="legend_\d+"', svg)) == 1
