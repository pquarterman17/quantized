"""A table that must leave a note picks the place that hides fewest data points."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.transforms import Bbox

from quantized.calc.figure_point_hits import point_hits
from quantized.calc.figure_table_fit import _free_spot, _points


def _host():
    fig, ax = plt.subplots(figsize=(3.5, 2.6), dpi=100)
    rng = np.random.default_rng(1)
    # a dense cloud over the left 60 %: every place on the left touches the one series
    ax.plot(rng.uniform(0.0, 0.6, 200), rng.uniform(0, 1, 200), "o", ms=3)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    fig.canvas.draw()
    return fig, ax


def test_point_hits_counts_points_not_series() -> None:
    fig, ax = _host()
    bb = ax.get_window_extent()
    assert point_hits(fig, bb) == 200
    assert point_hits(fig, Bbox.from_extents(bb.x1 - 5, bb.y0, bb.x1, bb.y1)) == 0


def test_free_spot_prefers_the_place_covering_fewer_points() -> None:
    fig, ax = _host()
    ax.text(0.01, 0.99, "a note " * 8, transform=ax.transAxes, va="top")
    fig.canvas.draw()
    start = (0.02, 0.5, 0.3, 0.4)  # over the cloud
    lx, by, cost, pts = _free_spot(ax, start)
    assert pts <= _points(ax, start)
    assert pts == _points(ax, (lx, by, 0.3, 0.4))
    assert lx > 0.5  # the clear right-hand side, not just the nearest cloud
