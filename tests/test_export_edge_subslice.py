"""A long, sorted line whose axes show only part of it still draws its frame symbols whole.

Matplotlib slices a line of more than 1000 sorted points to the visible x range at draw time, but
only decides that when the line is (re)cached, and only for a line with no ``markevery``. The
frame-symbol pass sets ``markevery`` just before the draw, so the stale slice (161 rows) met a mask
of every row (2502) and the page export failed with "markevery ... is iterable but not a valid
numpy fancy index" (the XRD3 template's Graph4 scatter layer: a marker-only column against its
row number).
"""

from __future__ import annotations

import io
from typing import Any

import matplotlib
import matplotlib.figure
import numpy as np
from PIL import Image

from quantized.calc.figure_marks import draw_marked_series

RED = "#d00000"


def _fig(x: Any, y: Any, xlim: tuple[float, float]) -> Any:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.25, 0.25, 0.5, 0.5))
    ax.set_xlim(*xlim)
    ax.set_ylim(0, 4)
    kw = {"marker": "o", "markersize": 14, "color": RED, "linewidth": 0}
    draw_marked_series(ax, np.asarray(x, float), np.asarray(y, float), "s", kw, {"marker": True})
    return fig


def _red(fig: Any) -> Any:
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    img = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB")).astype(int)
    return (img[..., 0] > 150) & (img[..., 1] < 90) & (img[..., 2] < 90)


def test_a_long_sorted_marker_line_drawn_over_part_of_its_range_exports() -> None:
    x = np.linspace(0, 100, 2502)
    y = np.full_like(x, 2.0)
    y[np.argmin(abs(x - 30))] = 4.0  # a symbol centred on the top frame, so the frame pass has work
    fig = _fig(x, y, (20.0, 70.0))
    red = _red(fig)  # raised ValueError: markevery ... not a valid numpy fancy index
    assert red.sum() > 0
    line = fig.axes[0].lines[0]
    assert line.get_markevery() is None  # untouched outside a draw


def test_the_same_line_draws_the_same_twice() -> None:
    x = np.linspace(0, 100, 2502)
    y = np.full_like(x, 2.0)
    y[np.argmin(abs(x - 30))] = 4.0
    fig = _fig(x, y, (20.0, 70.0))
    assert (_red(fig) == _red(fig)).all()  # the slice is back after the draw
