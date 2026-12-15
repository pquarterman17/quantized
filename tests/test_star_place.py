"""A page's significance star clears its bracket's bar and stays inside the frame.

The rule is pinned by ``fixtures/wire/star_place.json``, which the stage test loads too."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure_star_place import star_nudge, star_place  # noqa: E402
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


NUDGE = json.loads((WIRE.parent / "star_nudge.json").read_text("utf-8"))


@pytest.mark.parametrize("case", NUDGE["cases"], ids=lambda c: c["name"])
def test_the_nudge_matches_the_screen(case: dict) -> None:
    arms = [(a["x"], a["y"], a["bar"]) for a in case["arms"]]
    got = star_nudge(
        case["cx"], case["anchor"], case["y"], case["size"], case["width"], arms,
        case["cap_half"], case["gap"],
    )
    assert got == case["expect"]


def test_a_star_hanging_inside_a_narrow_bracket_clears_the_caps_in_the_figure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two boxes whose bracket reaches the frame top and an axis that cannot widen (the headroom
    is switched off here, it is what normally spares the star this): the star hangs inside the
    bracket and must not touch the whisker cap under the left arm."""
    monkeypatch.setattr("quantized.calc.figure_stat_page_marks.star_headroom", lambda ax: None)
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_xlim(0.5, 2.5)
    ax.set_ylim(0, 10)
    marks = {
        "stars": [{"x": 1.05, "y": 9.62, "text": "***", "anchor": "bc"}],
        "brackets": [{"x1": 1.0, "y1": 9.0, "x2": 2.0, "y2": 9.0, "bar": 9.6}],
    }
    draw_page_marks(ax, 2, marks)
    # the left box's whisker cap sits under the arm, 0.15 of a slot each side of x = 1
    ax.plot([0.85, 1.15], [8.85, 8.85], color="black", zorder=3)
    fig.canvas.draw()
    star = next(t for t in ax.texts if t.get_gid() == "page-star")
    box = star.get_window_extent()
    cap_right = ax.transData.transform((1.125, 8.85))[0]  # matplotlib's own cap half is 0.125 slot
    plt.close(fig)
    assert box.x0 >= cap_right - 0.5  # the box starts clear of the cap's right end


def test_a_centred_star_with_clear_caps_stays_exactly_centred() -> None:
    """Origin centres the star over its bracket; the nudge fires only on a real meeting."""
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_xlim(0.5, 2.5)
    ax.set_ylim(0, 10)
    marks = {
        "stars": [{"x": 1.5, "y": 9.62, "text": "***", "anchor": "bc"}],
        "brackets": [{"x1": 1.0, "y1": 7.0, "x2": 2.0, "y2": 7.0, "bar": 9.6}],
    }
    draw_page_marks(ax, 2, marks)
    fig.canvas.draw()
    star = next(t for t in ax.texts if t.get_gid() == "page-star")
    assert star.xyann[0] == 1.5
    plt.close(fig)


def test_the_axis_widens_so_the_star_stands_over_its_bar_clear_of_caps_and_whiskers() -> None:
    """The same figure with the headroom on (the export's rule): the value axis grows, the star
    stands over the bar, and its box is clear of the whisker cap and the arm under the bar."""
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_xlim(0.5, 2.5)
    ax.set_ylim(0, 10)
    marks = {
        "stars": [{"x": 1.05, "y": 9.62, "text": "***", "anchor": "bc"}],
        "brackets": [{"x1": 1.0, "y1": 9.0, "x2": 2.0, "y2": 9.0, "bar": 9.6}],
    }
    draw_page_marks(ax, 2, marks)
    ax.plot([0.85, 1.15], [8.85, 8.85], color="black", zorder=3)
    fig.canvas.draw()
    star = next(t for t in ax.texts if t.get_gid() == "page-star")
    box = star.get_window_extent()
    bar_y = ax.transData.transform((1.5, 9.6))[1]
    cap_top = ax.transData.transform((1.0, 8.85))[1]
    top = ax.get_ylim()[1]
    plt.close(fig)
    assert top > 10  # only the end the star needs moved
    assert box.y0 >= bar_y - 0.5  # over the bar, not hanging inside it
    assert box.y0 > cap_top  # and so clear of the cap and the whisker under it
