"""A page's significance stars keep clear of every line, box and other star, at their bracket.

``fixtures/wire/star_layout.json`` pins the rule; the stage test loads it too. The figure tests
draw dense brackets through ``draw_page_marks`` and measure the stars' boxes."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_star_layout import layout_stars, star_width  # noqa: E402
from quantized.calc.figure_stat_page_marks import draw_page_marks  # noqa: E402

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "star_layout.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_the_layout_matches_the_screen(case: dict) -> None:
    got = layout_stars(
        case["stars"],
        [tuple(o) for o in case["obstacles"]],
        tuple(case["frame"]),
        case["gap"],
        case["pad"],
    )
    assert len(got) == len(case["expect"])
    for g, e in zip(got, case["expect"], strict=True):
        if e is None:
            assert g is None
        else:
            assert g is not None
            assert g[1] == e["anchor"]
            assert g[0] == pytest.approx(e["cx"])
            assert g[2] == pytest.approx(e["y"])


def test_an_asterisk_is_narrower_than_a_letter() -> None:
    assert star_width("***", 10) < star_width("ns", 10) * 3


def _boxes(ax: object) -> list[tuple[float, float, float, float]]:
    out = []
    for t in ax.texts:  # type: ignore[attr-defined]
        if t.get_gid() != "page-star":
            continue
        bb = t.get_window_extent()
        out.append((bb.x0, bb.y0, bb.x1, bb.y1))
    return out


def test_two_adjacent_triple_stars_do_not_touch() -> None:
    """Two brackets sharing the middle box, each with ``***``: the stars were pushed into each
    other by the whisker caps of the other bracket's box."""
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_ylim(0, 12)
    marks = {
        "stars": [
            {"x": 1.5, "y": 10.6, "text": "***", "anchor": "bc"},
            {"x": 2.5, "y": 10.6, "text": "***", "anchor": "bc"},
        ],
        "brackets": [
            {"x1": 1.0, "y1": 10.0, "x2": 2.0, "y2": 10.0, "bar": 10.4},
            {"x1": 2.0, "y1": 10.0, "x2": 3.0, "y2": 10.0, "bar": 10.4},
        ],
    }
    draw_page_marks(ax, 3, marks)
    for x in (1.0, 2.0, 3.0):
        ax.plot([x, x], [0, 10.0], color="grey")
        ax.plot([x - 0.125, x + 0.125], [10.0, 10.0], color="grey")
    fig.canvas.draw()
    a, b = _boxes(ax)
    plt.close(fig)
    assert a[2] <= b[0]


def test_a_star_keeps_off_a_whisker_that_passes_through_its_bracket() -> None:
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_ylim(0, 12)
    marks = {
        "stars": [{"x": 2.0, "y": 11.0, "text": "***", "anchor": "bc"}],
        "brackets": [{"x1": 1.0, "y1": 10.0, "x2": 3.0, "y2": 10.0, "bar": 10.4}],
    }
    draw_page_marks(ax, 3, marks)
    ax.plot([2.0, 2.0], [0, 12], color="grey", linewidth=1.25)  # a whisker through the middle
    ax.plot([1.0, 1.0], [0, 10.0], color="grey")
    fig.canvas.draw()
    (box,) = _boxes(ax)
    x = ax.transData.transform((2.0, 0))[0]
    plt.close(fig)
    assert not (box[0] < x < box[2]) or box[1] > ax.transData.transform((0, 12))[1]


def test_the_obstacles_of_an_axes_are_its_lines_markers_and_boxes() -> None:
    from matplotlib.patches import Polygon

    from quantized.calc.figure_star_obstacles import axes_obstacles

    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_xlim(0, 4)
    ax.set_ylim(0, 4)
    ax.plot([1, 1], [0, 2], color="k", linewidth=2)  # a whisker
    ax.plot([2], [2], marker="o", linestyle="None", markersize=6)  # a mean
    ax.add_patch(Polygon([[2.5, 1], [3.5, 1], [3.5, 2], [2.5, 2]], closed=True))  # a box body
    ax.add_patch(Polygon([[0, 0], [1, 1], [2, 0], [1, -1], [0.5, 0.5], [0.2, 0.1]], closed=True))
    fig.canvas.draw()
    rects = axes_obstacles(ax, 72.0 / fig.dpi)
    plt.close(fig)
    assert len(rects) == 3  # the whisker, the marker, the box: a six-corner shape is not a box
    whisker, marker, body = rects
    assert whisker[2] - whisker[0] == pytest.approx(2.0)  # the line's width, both sides
    assert marker[2] - marker[0] == pytest.approx(6.0)
    assert body[2] > body[0] and body[3] > body[1]
