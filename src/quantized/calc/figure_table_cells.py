"""The cell of one plot on a multi-plot figure (a panel grid, a split plot, a Figure Page).

A results table beside a plot that shares its figure with other plots may only use its own
cell: the room between the plot's last decoration and whatever the next plot to its right draws
(its Y axis numbers and title), or the page edge. Narrowing the plot must not break an
alignment: every plot with the same left and right edge as the host (a column of stacked
panels, a shared X axis) narrows by the same amount, so the column stays aligned.

Pure layer: matplotlib objects in, numbers out (figure fractions).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

__all__ = ["Cell", "cell_of", "is_colorbar", "plot_axes"]

_EPS = 1e-3


def is_colorbar(ax: Any) -> bool:
    return bool(ax.get_label() == "<colorbar>")


def plot_axes(fig: Any) -> list[Any]:
    """The figure's plots (colour bars left out); twins stand with their plot."""
    return [a for a in fig.axes if not is_colorbar(a)]


@dataclass(frozen=True)
class Cell:
    """``plots``: the axes that narrow together (the host's column, twins included);
    ``own``: the axes whose decorations the table must clear (the host, its twins, its colour
    bars); ``bars``: every colour bar that moves with the column; ``limit``: the figure
    fraction the table must stay left of (the next plot's decorations, or the page edge)."""

    plots: tuple[Any, ...]
    own: tuple[Any, ...]
    bars: tuple[Any, ...]
    limit: float


def _span(ax: Any) -> tuple[float, float]:
    b = ax.get_position()
    return float(b.y0), float(b.y1)


def _overlap(a: tuple[float, float], b: tuple[float, float]) -> bool:
    return min(a[1], b[1]) - max(a[0], b[0]) > _EPS


def cell_of(fig: Any, host: Any, page_right: float = 1.0) -> Cell | None:
    """The cell of ``host`` on ``fig``, or None when ``host`` is not a top-level plot of it."""
    if host not in fig.axes or host.figure is not fig:
        return None
    renderer = fig.canvas.get_renderer()
    inv = fig.transFigure.inverted()
    hb = host.get_position()
    x0, x1 = float(hb.x0), float(hb.x1)
    plots = [a for a in plot_axes(fig)
             if abs(a.get_position().x0 - x0) < _EPS and abs(a.get_position().x1 - x1) < _EPS]
    same = {id(a) for a in plots}
    hs = _span(host)
    own = [a for a in plots if _overlap(_span(a), hs)]
    others = [a for a in plot_axes(fig) if id(a) not in same]
    right = [a for a in others if a.get_position().x0 >= x1 - _EPS and _overlap(_span(a), hs)]
    limit = min(
        [float(a.get_tightbbox(renderer).transformed(inv).x0) for a in right] + [page_right],
    )
    next_x0 = min([float(a.get_position().x0) for a in right] + [2.0])
    bars = [
        a for a in fig.axes
        if is_colorbar(a) and a.get_position().x0 >= x1 - _EPS and a.get_position().x0 < next_x0
        and any(_overlap(_span(a), _span(p)) for p in plots)
    ]
    own += [a for a in bars if _overlap(_span(a), hs)]
    return Cell(tuple(plots), tuple(own), tuple(bars), limit)
