"""A legend after the first stays inside its plot frame on export (``calc.figure_legend_keep``)."""

from __future__ import annotations

from typing import Any

import matplotlib
import matplotlib.figure
import numpy as np
from matplotlib.backends.backend_agg import FigureCanvasAgg

from quantized.calc.figure_legend_more import draw_more_legends


def _fig(at: tuple[float, float], label: str = "a long legend row") -> tuple[Any, Any, Any]:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.15, 0.15, 0.7, 0.75))
    (line,) = ax.plot(np.arange(5), np.arange(5), label=label)
    (box,) = draw_more_legends(ax, [line], [0], [{"at": list(at), "rows": [0]}], {"size": 9}, {})
    FigureCanvasAgg(fig).draw()
    return fig, ax, box


def _inside(ax: Any, box: Any) -> bool:
    frame = ax.get_window_extent()
    e = box.get_window_extent()
    return bool(e.x0 >= frame.x0 - 0.5 and e.x1 <= frame.x1 + 0.5 and e.y0 >= frame.y0 - 0.5)


def test_a_legend_that_overruns_the_right_edge_is_moved_back_in() -> None:
    _, ax, box = _fig((0.7, 0.4))
    assert _inside(ax, box)
    assert box._qz_at == (0.7, 0.4)  # the stored place never changes


def test_a_legend_that_overruns_the_bottom_edge_is_moved_back_in() -> None:
    _, ax, box = _fig((0.1, 0.95))
    assert _inside(ax, box)


def test_a_legend_that_fits_stays_where_it_was_put() -> None:
    _, ax, box = _fig((0.05, 0.1))
    anchor = ax.transAxes.inverted().transform(box.get_bbox_to_anchor().get_points()[0])
    assert abs(anchor[0] - 0.05) < 1e-9 and abs((1 - anchor[1]) - 0.1) < 1e-9


def test_a_legend_whose_corner_is_off_the_frame_is_left_alone() -> None:
    _, ax, box = _fig((1.4, 0.4))
    anchor = ax.transAxes.inverted().transform(box.get_bbox_to_anchor().get_points()[0])
    assert abs(anchor[0] - 1.4) < 1e-9


def test_a_double_y_legend_near_the_right_edge_clears_the_right_tick_numbers() -> None:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.15, 0.15, 0.62, 0.75))
    (line,) = ax.plot(np.arange(5), np.arange(5), label="BiCu-30 long row")
    right = ax.twinx()
    right.plot(np.arange(5), np.arange(5) * 100.0)
    (box,) = draw_more_legends(ax, [line], [0], [{"at": [0.6, 0.5], "rows": [0]}], {"size": 9}, {})
    FigureCanvasAgg(fig).draw()
    numbers = [
        t.get_window_extent() for t in right.get_yticklabels() if t.get_visible() and t.get_text()
    ]
    assert numbers
    assert box.get_window_extent().x1 <= min(n.x0 for n in numbers)
    assert box.get_window_extent().x1 <= ax.get_window_extent().x1 + 0.5


def test_a_legend_corner_is_its_place_with_no_border_shift() -> None:
    # matplotlib's default 0.5 em `borderaxespad` moved every frame-anchored box in and down from
    # the place the file (and the canvas) gives, into the curves and the neighbouring legend
    _, ax, box = _fig((0.05, 0.1))
    assert box.borderaxespad == 0.0
    frame, e = ax.get_window_extent(), box.get_window_extent()
    assert abs((e.x0 - frame.x0) - 0.05 * frame.width) < 1.0
    assert abs((frame.y1 - e.y1) - 0.1 * frame.height) < 1.0
