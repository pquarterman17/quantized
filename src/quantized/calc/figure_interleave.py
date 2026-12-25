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
Y1's margin). What stays on its own twin: reference lines, graph layers, the values
written on bars, drop lines and axis fills (they belong to a scale, not to a curve's place in the
order). A figure whose curves are already in axis order is not touched (the PNG is byte-identical),
except that a region shade of a further axis always moves to the host: it lies under every curve.

A note belongs to the host axes, so the curves of a twin would also paint over it. Where a note is
crossed by one, the same move is made, but only when the file is written
(:func:`seat_curves_under_notes`): every step before it still finds each curve on its own axis.

Pure layer: matplotlib objects only through duck typing.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import SimpleNamespace
from typing import Any

from quantized.calc.figure_curve_hits import crosses_box
from quantized.calc.figure_edge_symbols import note_marked_line, note_marked_scatter
from quantized.calc.figure_ink_hits import scatter_hits
from quantized.calc.figure_paint_order import TOP, body_zorder, curve_step, curve_zorder

__all__ = ["interleave_curves", "needs_interleave", "seat_curves_under_notes"]


#: Colour- and size-mapped symbols are drawn at 3, a note's own level: once moved they stand here.
_UNDER_NOTES = 2.9


def needs_interleave(axis_of: Sequence[int]) -> bool:
    """True when the curves are not in axis order (Y1 first, then Y2, then Y3 and further)."""
    return any(a > b for a, b in zip(axis_of, axis_of[1:], strict=False))


def _real(ax: Any) -> Any:
    return getattr(ax, "real", ax)


def interleave_curves(axes: Mapping[int, Any], axis_of: Sequence[int]) -> bool:
    """Order the curves of ``axes`` (axis number -> its axes, 0 the host) by display position.

    ``axis_of`` is each curve's axis in display order. Returns ``False`` (nothing touched) when the
    curves are already in axis order, or when an axes did not record the curves it was drawn with.
    A figure in axis order with a further axis is remembered for :func:`seat_curves_under_notes`.
    """
    if 0 not in axes or not any(axis_of):
        return False
    _shades_under(axes)
    if not needs_interleave(axis_of):
        _real(axes[0])._qz_under_notes = ({k: _real(a) for k, a in axes.items()}, list(axis_of))
        return False
    return _seat(axes, axis_of)


def seat_curves_under_notes(fig: Any) -> int:
    """Move the curves of the further Y axes under the notes they cross (the file is about to be
    written). Returns how many host axes were changed; a figure with no such note is not touched."""
    moved = 0
    for host in fig.axes:
        axes, axis_of = getattr(host, "_qz_under_notes", ({}, []))
        notes = [t for t in host.texts if getattr(t, "_qz_note", False) and t.get_visible()]
        if not (axes and notes):
            continue
        renderer = fig.canvas.get_renderer()
        boxes = [t.get_window_extent(renderer) for t in notes]
        twins = [a for k, a in axes.items() if k != 0]
        if any(_crossed(box, twins) for box in boxes):
            moved += _seat(axes, axis_of)
    return moved


def _crossed(box: Any, twins: Sequence[Any]) -> bool:
    """Whether a curve, a symbol or a bar of ``twins`` runs through ``box`` (pixels). A region
    shade (zorder 0) does not count: it lies under every curve."""
    corners = (float(box.x0), float(box.y0), float(box.x1), float(box.y1))
    for ax in twins:
        for ln in ax.lines:
            if ln.get_visible() and crosses_box(
                ln.get_transform().transform(ln.get_xydata()), corners
            ):
                return True
        if any(
            p.get_visible() and p.get_zorder() > 0 and p.get_window_extent().overlaps(box)
            for p in ax.patches
        ):
            return True
        if scatter_hits(SimpleNamespace(axes=[ax], dpi=ax.figure.dpi), box):
            return True
    return False


def _seat(axes: Mapping[int, Any], axis_of: Sequence[int]) -> bool:
    """:func:`interleave_curves`' move, for curves in any order."""
    orders: dict[int, Any] = {}
    for k in set(axis_of):
        order = getattr(_real(axes.get(k)), "_qz_curve_order", None) if k in axes else None
        if order is None or len(order.groups) != list(axis_of).count(k):
            return False
        orders[k] = order
    host = _real(axes[0])
    _fix_limits(axes)
    n = len(axis_of)
    step = curve_step(n)
    seen = dict.fromkeys(orders, 0)
    for i, k in enumerate(axis_of):
        order = orders[k]
        group = order.groups[seen[k]]
        seen[k] += 1
        line = curve_zorder(i, n)
        for art in group:
            first = order.first_z[id(art)]
            art.set_zorder(_UNDER_NOTES if first == 3.0 else body_zorder(first, line, step))
            _move(art, host, k != 0)
    for k, order in orders.items():
        for art in order.tail:  # error bars stand over every curve, bands and boxes under all
            if order.first_z[id(art)] <= 2.0 and type(art).__name__ != "PathPatch":
                art.set_zorder(TOP)
            _move(art, host, k != 0)
    return True


def _fix_limits(axes: Mapping[int, Any]) -> None:
    """A moved artist's sticky edge must not move another scale."""
    for ax in axes.values():
        real = _real(ax)
        real.set_xlim(*real.get_xlim())
        real.set_ylim(*real.get_ylim())


def _shades_under(axes: Mapping[int, Any]) -> None:
    """A region shade of a further axis goes to the host, under every curve as the screen has it:
    on its twin it was painted over the host's. No shade, nothing touched."""
    shades = [p for k, a in axes.items() if k for p in _real(a).patches if p.get_zorder() == 0]
    if shades:
        _fix_limits(axes)
        for patch in shades:
            _move(patch, _real(axes[0]), True)


def _move(art: Any, host: Any, off_host: bool) -> None:
    """Seat ``art`` of a twin in the host axes; it keeps its transform (its own axis' data)."""
    if not off_host:
        return
    twin = art.axes
    art.remove()
    host.add_artist(art)
    art.set_clip_path(host.patch)
    known = getattr(twin, "_qz_edge_lines", [])
    if art in known:  # its symbols on the frame stay whole, now as the host's
        known.remove(art)
        note = note_marked_scatter if hasattr(art, "get_offsets") else note_marked_line
        note(art)
