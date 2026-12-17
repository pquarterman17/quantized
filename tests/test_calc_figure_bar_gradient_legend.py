"""The legend swatch of a shaded bar draws the bar's ramp (ledger F-1440).

Origin's swatch holds the bar's own ramp over the swatch's box, same direction and stops (fitted on
40 of its specimens, rms 0.6 to 8 of 255), the pattern lines and border over it. The export's
bars are patches under a ramp image; ``gradient_handler_map`` gives the legend the same ramp.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.figure_legend_swatch import swatch_kwargs

RAMP = "".join(f"{255 - i:02x}00{i:02x}" for i in range(256))  # entry i = (255 - i, 0, i)


Boxes = list[tuple[int, int, int, int]]


def _legend(direction: int, extra: dict | None = None) -> tuple[np.ndarray, Boxes]:
    """The picture and the swatch boxes (x0, y0, x1, y1 in pixels, top-left origin) of a two-series
    bar chart whose first series is shaded."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars

    fig = Figure(figsize=(5, 3.5), dpi=120)
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    gradient = {"fill_gradient": {"dir": direction, "stops": RAMP}, "edge_color": "none"}
    shaded = {**gradient, **(extra or {})}
    vals = np.array([[3.0, 2.0], [4.0, 1.0]])
    looks = [shaded, None]
    _draw_categorical_bars(ax, ["a", "b"], ["S", "T"], vals, None, False, series_looks=looks)
    handles = ax.get_legend_handles_labels()[0]
    leg = ax.legend(handlelength=3.0, handleheight=2.0, fontsize=14, **swatch_kwargs(handles))
    fig.canvas.draw()
    height = fig.canvas.get_width_height()[1]
    boxes = []
    for h in leg.legend_handles:
        bb = h.get_window_extent()
        boxes.append(
            (round(bb.x0), round(height - bb.y1), round(bb.x1), round(height - bb.y0))
        )
    return np.asarray(fig.canvas.buffer_rgba())[..., :3].astype(int), boxes


def test_a_vertical_ramp_runs_top_to_bottom_in_the_swatch() -> None:
    img, boxes = _legend(0)
    x0, y0, x1, y1 = boxes[0]
    cx = (x0 + x1) // 2
    top, bottom = img[y0 + 3, cx], img[y1 - 4, cx]
    assert top[0] > 225 and top[2] < 30, (top, "entry 0 (red) at the top of the swatch")
    assert bottom[2] > 225 and bottom[0] < 30, (bottom, "entry 255 (blue) at its foot")
    mid = img[(y0 + y1) // 2, cx]
    assert 90 < mid[0] < 165 and 90 < mid[2] < 165, mid


def test_a_horizontal_ramp_runs_left_to_right_in_the_swatch() -> None:
    img, boxes = _legend(2)
    x0, y0, x1, y1 = boxes[0]
    cy = (y0 + y1) // 2
    left, right = img[cy, x0 + 3], img[cy, x1 - 4]
    assert left[0] > 225 and right[2] > 225, (left, right)


def test_a_plain_series_keeps_its_plain_swatch() -> None:
    img, boxes = _legend(0)
    x0, y0, x1, y1 = boxes[1]
    a, b = img[y0 + 3, (x0 + x1) // 2], img[y1 - 4, (x0 + x1) // 2]
    assert (a == b).all(), (a, b)


def test_the_hatch_and_border_go_over_the_ramp() -> None:
    edged = {"edge_color": "#00ff00", "edge_width": 2.0, "fill_pattern": "forward"}
    img, boxes = _legend(0, edged)
    x0, y0, x1, y1 = boxes[0]
    cy = (y0 + y1) // 2
    assert img[cy, x0 + 1][1] > 150, "the border is drawn over the swatch"  # green edge
    inner = img[y0 + 4 : y1 - 4, x0 + 4 : x1 - 4]
    assert (inner.min(axis=2) < 40).any() and (inner[..., 0] > 200).any()


def test_no_shaded_bar_adds_no_handler() -> None:
    from quantized.calc.figure_bar_gradient import gradient_handler_map

    assert gradient_handler_map([]) == {}
    assert swatch_kwargs([]) == {}


def test_the_corner_and_centre_directions_follow_the_bar_table() -> None:
    img, boxes = _legend(4)
    x0, y0, x1, y1 = boxes[0]
    assert img[y0 + 3, x0 + 3][0] > 200 and img[y1 - 4, x1 - 4][2] > 200  # (u + v) / 2
    img, boxes = _legend(6)
    x0, y0, x1, y1 = boxes[0]
    cx = (x0 + x1) // 2
    # |1 - 2v|: blue at the edges, red at the middle
    assert img[y0 + 3, cx][2] > 200 and img[(y0 + y1) // 2, cx][0] > 200
