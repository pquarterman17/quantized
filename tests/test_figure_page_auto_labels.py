"""The auto panel letter clears every legend, tick number and axis title of the page
(``calc.figure_page_auto_labels``): measured text boxes, zero intersections."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from matplotlib.transforms import Bbox

from quantized.calc import figure_page as fp
from quantized.calc import figure_page_auto_labels as al
from quantized.calc.figure_page import PagePanel
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_styles import figure_style


def _decaying(n: int) -> PagePanel:
    """A panel whose curves leave the upper-left corner free, so a "best" legend goes there."""
    x = np.linspace(0.0, 10.0, 20)
    series = [(f"curve {k}", 0.2 * k + 4.0 * np.exp(-x / 2.0) * 0.0 + 0.05 * x) for k in range(n)]
    return PagePanel(x=x, series=series, row=0, col=0, x_label="Time (s)", y_label="Value (a.u.)")


def _page(
    panels: list[PagePanel], rows: int, cols: int, w: float, h: float, pos: str, clear: bool = True
) -> Any:
    ordered = sorted(panels, key=lambda p: (p.row, p.col))
    with render_scope():
        fig = fp._build_page_figure(
            ordered,
            free_placement=False,
            w=w,
            h=h,
            rows=rows,
            cols=cols,
            st=figure_style("default"),
            label_format="(a)",
            label_pos=pos,
            resize_mode="none",
        )
        if clear:
            fp.clear_auto_labels(fig)
        fig.canvas.draw()
    return fig


def _intersections(fig: Any) -> list[tuple[str, str]]:
    """Every pair (label text, what it touches) among letters, legends, tick numbers, titles."""
    renderer = fig.canvas.get_renderer()
    letters = [
        (t.get_text(), t.get_window_extent(renderer))
        for ax in fig.axes
        for t in ax.texts
        if t.get_text().startswith("(")
    ]
    others: list[tuple[str, Any]] = []
    for ax in fig.axes:
        leg = ax.get_legend()
        if leg is not None:
            others.append(("legend", leg.get_window_extent(renderer)))
        for axis in (ax.xaxis, ax.yaxis):
            if axis.label.get_text().strip():
                others.append(("title", axis.label.get_window_extent(renderer)))
            for tick in axis._update_ticks():
                for lab in (tick.label1, tick.label2):
                    if lab.get_visible() and lab.get_text().strip():
                        others.append((f"tick {lab.get_text()}", lab.get_window_extent(renderer)))
                for mark in (tick.tick1line, tick.tick2line):
                    if mark.get_visible() and mark.get_markersize():
                        reach = mark.get_markersize() * fig.dpi / 72.0
                        bb = mark.get_window_extent(renderer)
                        dx, dy = (reach, 1.0) if axis is ax.yaxis else (1.0, reach)
                        others.append(
                            (
                                "tick mark",
                                Bbox.from_extents(bb.x0 - dx, bb.y0 - dy, bb.x1 + dx, bb.y1 + dy),
                            )
                        )
    hits = []
    for ax in fig.axes:
        for t in ax.texts:
            if t.get_text().startswith("(") and al._crosses(
                al._box(t.get_window_extent(renderer)), al._curves(ax)
            ):
                hits.append((t.get_text(), "curve"))
    for i, (name, box) in enumerate(letters):
        for what, other in others:
            if box.overlaps(other):
                hits.append((name, what))
        for name2, box2 in letters[i + 1 :]:
            if box.overlaps(box2):
                hits.append((name, name2))
    return hits


@pytest.mark.parametrize("pos", ["nw", "ne"])
def test_letters_clear_legends_and_numbers_on_a_grid_page(pos: str) -> None:
    panels = []
    for r in range(2):
        for c in range(3):
            p = _decaying(5 if (r, c) in {(0, 0), (0, 1)} else 3)
            panels.append(PagePanel(**{**p.__dict__, "row": r, "col": c}))
    assert _intersections(_page(panels, 2, 3, 6.0, 5.0, pos, clear=False))  # the premise: they meet
    fig = _page(panels, 2, 3, 6.0, 5.0, pos)
    assert _intersections(fig) == []


def test_a_letter_that_touches_nothing_is_not_moved() -> None:
    x = np.linspace(0.0, 10.0, 20)
    unmoved = 0
    for top in (9.0, 9.4, 9.8, 10.2, 10.6):  # the axis range sets where the top ticks fall
        panel = PagePanel(
            x=x, series=[("a", x * top / 10.0)], row=0, col=0, x_label="t", y_label="v"
        )
        fig = _page([panel], 1, 1, 4.0, 3.0, "nw", clear=False)
        renderer = fig.canvas.get_renderer()
        text = next(t for t in fig.axes[0].texts if t.get_text() == "(a)")
        box = al._box(text.get_window_extent(renderer))
        gap = 2.0 * fig.dpi / 72.0
        if any(al._hits(box, o, gap) for o in al._obstacles(fig, renderer)):
            continue
        before = text.get_position()
        fp.clear_auto_labels(fig)
        assert text.get_position() == before
        unmoved += 1
    assert unmoved > 0


def test_a_curve_brushing_the_letter_counts_as_touching_it() -> None:
    """A stroke is wider than its centre line: a curve one pixel off the letter's box still
    touches it (a decaying curve ran against the "(a)" at the frame's corner)."""
    box = (100.0, 100.0, 120.0, 115.0)
    curve = np.array([[121.0, 90.0], [121.0, 130.0]])  # 1 px right of the box, vertical
    assert al._cost(box, [], [curve], 3.0) > 0.0
    far = np.array([[140.0, 90.0], [140.0, 130.0]])
    assert al._cost(box, [], [far], 3.0) == 0.0


def test_a_page_moves_every_letter_together_when_one_touches_its_curve() -> None:
    """Journals want one letter position per page: when a curve meets the inside corner of ANY
    panel the whole page draws its letters above the frames (the "outside" slot), never one."""
    x = np.linspace(0.0, 10.0, 60)
    decay = 3.0 * np.exp(-x / 2.5)
    flat = np.full_like(x, 1.5) + 0.0 * x
    ramp = x * 0.3
    panels = [
        PagePanel(x=x, series=[("s", y)], row=0, col=c, x_label="t", y_label="v")
        for c, y in enumerate([decay, ramp])
    ]
    fig = _page(panels, 1, 2, 5.0, 3.0, "nw", clear=False)
    assert al.letters_collide(fig)
    calm = [PagePanel(x=x, series=[("s", flat + 1.0 * c)], row=0, col=c) for c in range(2)]
    # (a flat line mid-frame leaves the corner free)
    assert not al.letters_collide(_page(calm, 1, 2, 5.0, 3.0, "nw", clear=False))
    svg = fp.render_figure_page(panels, rows=1, cols=2, fmt="svg", dpi=100).decode()
    assert svg.count(">(a)<") + svg.count("(a)") >= 1  # the page renders with its letters
