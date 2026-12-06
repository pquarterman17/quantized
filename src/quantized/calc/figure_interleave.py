"""Curves of the first, second and further Y axes are painted in the order the screen paints them.

On the screen series ``k`` covers series ``k - 1`` whatever the Y axis of either is (uPlot paints
the series in one list). matplotlib paints one axes after another, so a figure with a second Y axis
(``Axes.twinx()``) always painted every curve of Y1 and then every curve of Y2 over them: with the
curves ``Y1, Y2, Y1`` the last curve lay UNDER the second one in the file and over it on screen.

The cure kept here: when the curves are not already in axis order (every Y1 curve, then every Y2
curve, then Y3: the one order the twins paint correctly), the curves of the twins are moved into the
host axes AFTER everything has been drawn, keeping the data transform of their own axis (so each
still reads its own scale, and the twin keeps its ticks, its title, its spine and its limits), and
the whole figure is ordered by display position with the zorder rule of ``figure_paint_order``.
That keeps the grid, the ticks and the Y2 axis exactly as they were drawn: only WHERE a curve is
painted changes. The limits are fixed first (a bar's sticky edge on the Y2 scale must not move
Y1's margin). What stays on its own twin: region shades, reference lines, graph layers, the values
written on bars, drop lines and axis fills (they belong to a scale, not to a curve's place in the
order). A figure whose curves are already in axis order is not touched (the PNG is byte-identical).

Pure layer: matplotlib objects only through duck typing.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_paint_order import TOP, body_zorder, curve_step, curve_zorder

__all__ = ["interleave_curves", "needs_interleave"]


def needs_interleave(axis_of: Sequence[int]) -> bool:
    """True when the curves are not in axis order (Y1 first, then Y2, then Y3 and further)."""
    return any(a > b for a, b in zip(axis_of, axis_of[1:], strict=False))


def _real(ax: Any) -> Any:
    return getattr(ax, "real", ax)


def interleave_curves(axes: Mapping[int, Any], axis_of: Sequence[int]) -> bool:
    """Order the curves of ``axes`` (axis number -> its axes, 0 the host) by display position.

    ``axis_of`` is each curve's axis in display order. Returns ``False`` (nothing touched) when the
    curves are already in axis order, or when an axes did not record the curves it was drawn with.
    """
    if not needs_interleave(axis_of) or 0 not in axes:
        return False
    orders: dict[int, Any] = {}
    for k in set(axis_of):
        order = getattr(_real(axes.get(k)), "_qz_curve_order", None) if k in axes else None
        if order is None or len(order.groups) != list(axis_of).count(k):
            return False
        orders[k] = order
    host = _real(axes[0])
    for ax in axes.values():  # fixed limits: a curve's sticky edge must not move another scale
        real = _real(ax)
        real.set_xlim(*real.get_xlim())
        real.set_ylim(*real.get_ylim())
    n = len(axis_of)
    step = curve_step(n)
    seen = dict.fromkeys(orders, 0)
    for i, k in enumerate(axis_of):
        order = orders[k]
        group = order.groups[seen[k]]
        seen[k] += 1
        line = curve_zorder(i, n)
        for art in group:
            art.set_zorder(body_zorder(order.first_z[id(art)], line, step))
            _move(art, host, k != 0)
    for k, order in orders.items():
        for art in order.tail:  # error bars stand over every curve, bands and boxes under all
            if order.first_z[id(art)] <= 2.0 and type(art).__name__ != "PathPatch":
                art.set_zorder(TOP)
            _move(art, host, k != 0)
    return True


def _move(art: Any, host: Any, off_host: bool) -> None:
    """Seat ``art`` of a twin in the host axes; it keeps its transform (its own axis' data)."""
    if not off_host:
        return
    art.remove()
    host.add_artist(art)
    art.set_clip_path(host.patch)
