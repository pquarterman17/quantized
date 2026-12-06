"""A page's significance star clears its bracket's bar and stays inside the frame.

The rule is pinned by ``fixtures/wire/star_place.json``, which the stage test loads too."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure_star_place import star_place  # noqa: E402
from quantized.calc.figure_stat_page_marks import draw_page_marks  # noqa: E402

WIRE = Path(__file__).parent / "fixtures" / "wire" / "star_place.json"
FIX = json.loads(WIRE.read_text("utf-8"))


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_the_place_matches_the_screen(case: dict) -> None:
    c = case
    got = star_place(c["anchor"], c["y"], c["bars"], c["size"], c["gap"], c["floor"], c["ceil"])
    assert got == (case["expect"]["anchor"], case["expect"]["y"])


def _bbox(star_y: float, bar: float, anchor: str) -> tuple[object, object]:
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_ylim(-1, 11)
    marks = {
        "stars": [{"x": 1.5, "y": star_y, "text": "***", "anchor": anchor}],
        "brackets": [{"x1": 1.0, "y1": bar - 0.5, "x2": 2.0, "y2": bar - 0.5, "bar": bar}],
    }
    draw_page_marks(ax, 2, marks)
    fig.canvas.draw()
    star = next(t for t in ax.texts if t.get_gid() == "page-star")
    return fig, (star.get_window_extent(), ax.transData.transform((1.5, bar))[1], ax)


def test_a_star_on_its_bar_is_lifted_clear_of_it() -> None:
    fig, (bb, bar_px, _) = _bbox(8.9, 9.0, "bc")
    plt.close(fig)
    assert bb.y0 >= bar_px + 2.0  # the box stands over the line


def test_a_star_hanging_under_the_frame_edge_stays_inside() -> None:
    fig, (bb, _bar, ax) = _bbox(-0.3, -0.3, "tc")
    frame = ax.get_window_extent()
    plt.close(fig)
    assert bb.y0 >= frame.y0 - 0.5
