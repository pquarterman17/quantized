"""A results table BESIDE the plot (pure layer: matplotlib only).

An app-placed table (its layer says ``auto``) first looks for a place inside the axes that
covers nothing (``figure_table_fit.auto_table_box``). A plot with no such place, even at the
smallest text, used to get the least-bad one: a table over data. The owner's rule instead: the
plot narrows and the table sits to its right, the same on the screen
(``frontend/src/lib/tableBeside.ts``) and in the file.

The room is made LAST, once everything else is final (the layout, the legend fit): the table
goes right of every decoration the axes draw (a Y2 or Y3 axis and its title, an outside legend,
a colour bar, an offset or scale-factor text), the axes narrow by what the table needs, and the
page keeps its size. The text starts at the size the table was asked for and shrinks to the
floor until the plot keeps at least :data:`MIN_SHARE` of its width and the table fits the
plot's height. When no size does, nothing moves: the table stays where
``auto_table_box`` put it (the least-covered place) and a warning says so. Never clipped.

A figure of several plots (a panel grid, split panels, a Figure Page) does the same per plot,
inside the plot's own CELL (``figure_table_cells``): the table may use the room up to what the
next plot to its right draws, or the page edge; every plot with the host's left and right edge
narrows with it, so a column of panels stays aligned. A cell too small for it keeps the
least-covered place and the warning, as a single plot does.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_table_cells import Cell, cell_of, plot_axes
from quantized.calc.figure_table_fit import MIN_PT, fit_columns, need_inches
from quantized.calc.figure_table_legend import COVERS, keep_clear_of_legend
from quantized.calc.figure_table_place import box_cost
from quantized.calc.figure_table_refit import refit_table
from quantized.calc.figure_warnings import note_figure_warning
from quantized.heavy_import import heavy_imports

__all__ = [
    "fit_legends_around_layers",
    "GAP_IN", "MIN_SHARE", "RELAXED_SHARE", "defer_beside", "mark_break_row", "place_beside_tables",
]

_ATTR = "_qz_beside_tables"
_ROW_ATTR = "_qz_break_row"
MIN_SHARE = 0.6  # of its width the plot keeps; the same number on the screen (lib/tableBeside.ts)
RELAXED_SHARE = 0.4  # ... when the alternative is a table over the legend (shared fixture)
GAP_IN = 0.12  # between the last decoration of the plot and the table, inches
_EDGE_IN = 0.1  # between the table and the page edge, inches
_STACK_IN = 0.08  # between two tables of the column, inches
_NO_ROOM = (
    "A results table has no free place on the plot and the plot cannot narrow enough to hold it "
    "beside; it covers part of the data. Enlarge the figure, or move or resize the table."
)


def defer_beside(
    fig: Any, host: Any, table: Any, cells: Sequence[Sequence[str]], header: bool, size: float,
    page_right: float = 1.0, beside: bool = True,
) -> None:
    """Remember a ``table`` for the final layout: ``beside`` when it found no clear place inside
    the axes (an app-placed one), else only to have its box sized from its text again."""
    entry = (host, table, cells, header, size, page_right, beside)
    fig.__dict__.setdefault(_ATTR, []).append(entry)


def mark_break_row(fig: Any, axes: Sequence[Any]) -> None:
    """The ``axes`` are the segments of ONE x-break row: a table beside it is beside the row, and
    every segment narrows in proportion (the row keeps its shape), not only the one it sits on."""
    fig.__dict__[_ROW_ATTR] = tuple(axes)


def _row(fig: Any, host: Any) -> tuple[Any, ...] | None:
    row = fig.__dict__.get(_ROW_ATTR)
    return row if row and host in row else None


def _extent(fig: Any, host: Any) -> float:
    """The width (figure fraction) the plot keeps a share of: the host's, or its whole row's."""
    row = _row(fig, host)
    if row is None:
        return float(host.get_position().width)
    return float(max(a.get_position().x1 for a in row) - min(a.get_position().x0 for a in row))


def _bounds(ax: Any) -> tuple[float, ...]:
    return tuple(round(float(v), 4) for v in ax.get_position().bounds)


def _single_plot(fig: Any, host: Any) -> bool:
    """One plot (with its twins and colour bars) on the figure; an x-break row is one plot."""
    row = _row(fig, host)
    if row is not None:
        return all(a in row for a in plot_axes(fig))
    plots = {_bounds(a) for a in plot_axes(fig)}
    return len(plots) <= 1 and host in fig.axes


def _right_edge(fig: Any, cell: Cell | None = None) -> float:
    """The figure fraction right of everything the plot draws (in a ``cell``: the host's own
    decorations; a page legend below the panels is not beside any of them)."""
    renderer = fig.canvas.get_renderer()
    inv = fig.transFigure.inverted()
    mine = cell.own if cell else fig.axes
    edges = [a.get_tightbbox(renderer).transformed(inv).x1 for a in mine]
    if cell is None:
        edges += [lg.get_window_extent(renderer).transformed(inv).x1 for lg in fig.legends]
    return float(max(edges))


def _narrow(fig: Any, host: Any, by: float, cell: Cell | None = None) -> None:
    """The plot (twins included) ``by`` narrower, keeping its left edge; colour bars shift left.
    In a ``cell`` the whole column narrows and only its colour bars shift. An x-break row narrows
    in proportion: every segment (and the gaps between) scales about the row's left edge."""
    row = _row(fig, host)
    if row is not None and cell is None:
        left = min(a.get_position().x0 for a in row)
        k = (_extent(fig, host) - by) / _extent(fig, host)
        for a in row:
            x0, y0, w, h = a.get_position().bounds
            a.set_position((left + (x0 - left) * k, y0, w * k, h))
        for a in fig.axes:
            if a.get_label() == "<colorbar>":
                x0, y0, w, h = a.get_position().bounds
                a.set_position((x0 - by, y0, w, h))
        return
    if cell is not None:
        for a in cell.plots:
            x0, y0, w, h = a.get_position().bounds
            a.set_position((x0, y0, w - by, h))
        for a in cell.bars:
            x0, y0, w, h = a.get_position().bounds
            a.set_position((x0 - by, y0, w, h))
        return
    here = _bounds(host)
    for a in fig.axes:
        x0, y0, w, h = a.get_position().bounds
        if a.get_label() == "<colorbar>":
            a.set_position((x0 - by, y0, w, h))
        elif _bounds(a) == here:
            a.set_position((x0, y0, w - by, h))


def _fits(
    fig: Any, host: Any, items: list[Any], size: float, right: float, page_right: float,
    share: float = MIN_SHARE,
) -> tuple[float, list[tuple[float, float]]] | None:
    """(how much the plot must narrow, each table's inches) at text ``size``, or None when the
    plot would keep less than :data:`MIN_SHARE` of its width or the column is taller than it."""
    width_in, height_in = (float(v) for v in fig.get_size_inches())
    pos = host.get_position()
    extent = _extent(fig, host)
    dims = [need_inches(host, cells, size, header) for _, cells, header in items]
    col_w = max(w for w, _ in dims)
    col_h = sum(h for _, h in dims) + _STACK_IN * (len(dims) - 1)
    need = right + (GAP_IN + col_w + _EDGE_IN) / width_in - page_right
    dx = max(0.0, need)
    if extent - dx < share * extent or col_h > pos.height * height_in:
        return None
    return dx, dims


def _fall_back(
    fig: Any, host: Any, waiting: Sequence[Any], cell: Cell | None, *, can_beside: bool = True,
) -> None:
    """No room beside the plot at the usual share: each table keeps the least-covered place inside
    the axes, its box sized from its whole text at the smallest size (never clipped;
    ``figure_table_refit``), and clear of the legend (``figure_table_legend``). A table that still
    covers the legend goes beside the plot after all, the plot narrower than usual
    (:data:`RELAXED_SHARE`), if that avoids the overlap; only then does it cover the legend, and the
    warning says so."""
    blocked = []
    for entry in waiting:
        refit_table(entry[0], entry[1], entry[2], entry[3], MIN_PT, floor=MIN_PT, spot=True)
        if not keep_clear_of_legend(entry[0], entry[1], entry[2], entry[3]):
            blocked.append(entry)
    moved: list[Any] = []
    if blocked and can_beside and _place(fig, host, blocked, cell, RELAXED_SHARE, fallback=False):
        moved, blocked = blocked, []
    inside = [e for e in waiting if not any(e is m for m in moved)]
    if any(getattr(e[1], "_qz_on_data", True) for e in inside):
        note_figure_warning(_NO_ROOM)
    if blocked:
        note_figure_warning(COVERS)


def _place(
    fig: Any, host: Any, waiting: Sequence[Any], cell: Cell | None, share: float = MIN_SHARE,
    *, fallback: bool = True,
) -> bool:
    """Put the ``waiting`` tables of one ``host`` right of it (in its ``cell`` on a multi-plot
    figure), or keep each in the least-covered place inside the axes when no size fits."""
    page_right = cell.limit if cell else min(w[5] for w in waiting)
    items = [(w[1], w[2], w[3]) for w in waiting]
    right = _right_edge(fig, cell)
    start = max(float(w[4]) for w in waiting)
    size, found = start, None
    while found is None and size >= MIN_PT:
        found = _fits(fig, host, list(items), size, right, page_right, share)
        if found is None:
            size -= 0.5
    if found is None:
        if fallback:
            _fall_back(fig, host, waiting, cell)
        return False
    dx, dims = found
    width_in, height_in = (float(v) for v in fig.get_size_inches())
    extent0 = _extent(fig, host)
    if dx > 0:
        for _ in range(4):  # what hangs right of the plot moves with it: measure again
            _narrow(fig, host, dx, cell)
            moved = _right_edge(fig, cell)
            col_w = max(w for w, _ in dims)
            dx = max(0.0, moved + (GAP_IN + col_w + _EDGE_IN) / width_in - page_right)
            if dx < 1e-4:
                break
            if _extent(fig, host) - dx < share * extent0:
                _narrow(fig, host, -(extent0 - _extent(fig, host)), cell)  # give it back
                if fallback:
                    _fall_back(fig, host, waiting, cell)
                return False
    pos = host.get_position()
    x0 = _right_edge(fig, cell) + GAP_IN / width_in
    top = pos.y1
    for (table, _cells, _header), (w_in, h_in) in zip(items, dims, strict=True):
        wf, hf = w_in / width_in / pos.width, h_in / height_in / pos.height
        bottom = (top - h_in / height_in - pos.y0) / pos.height
        table._bbox = [(x0 - pos.x0) / pos.width, bottom, wf, hf]
        table.set_fontsize(size)
        fit_columns(host, table, _cells, size, _header)
        table.set_clip_on(False)
        table.set_clip_path(None)
        top -= (h_in + _STACK_IN) / height_in
    return True


def _legends_again(fig: Any) -> None:
    """The plots narrowed for a table: a legend fitted before that (to the wider plot) is fitted
    again, so it neither runs over its narrower plot nor onto an inset or image beside it."""
    with heavy_imports("quantized.calc.figure_legend_fit"):
        from quantized.calc.figure_legend_fit import fit_legends

    fig.canvas.draw()
    fit_legends(fig)


def _seams_again(fig: Any) -> None:
    """An x-break row narrowed for a table has its segments closer: the seam tick labels are
    checked again (``figure_break.clear_seam_labels``), so two that now meet lose one."""
    row = fig.__dict__.get(_ROW_ATTR)
    if row:
        with heavy_imports("quantized.calc.figure_break"):
            from quantized.calc.figure_break import clear_seam_labels

        clear_seam_labels(fig, row)


def fit_legends_around_layers(fig: Any) -> None:
    """The layout is final: an automatic legend that an inset graph or image now lies on is fitted
    again (``figure_legend_fit``). A figure with none of them is not touched."""
    with heavy_imports("quantized.calc.figure_layers", "quantized.calc.figure_note_hits"):
        from quantized.calc.figure_layers import drop_tiny_insets
        from quantized.calc.figure_note_hits import LAYER_MARK

    def layers() -> bool:
        return any(getattr(c, LAYER_MARK, False) for ax in fig.axes for c in ax.child_axes)

    if not layers():
        return
    fig.canvas.draw()
    drop_tiny_insets(fig)  # an inset with no room for its own axes goes, with a warning
    if layers():
        _legends_again(fig)


def place_beside_tables(fig: Any) -> None:
    """Move the tables deferred by :func:`defer_beside` right of their plot (see the module doc)."""
    entries = fig.__dict__.pop(_ATTR, None)
    if not entries:
        return
    waiting = []
    stay: list[Any] = []  # app-placed, kept inside (a page grid's), with no clear place left
    for host, table, cells, header, size, pr, beside in entries:
        if not beside:
            auto = bool(getattr(table, "_qz_auto", False))
            refit_table(host, table, cells, header, size, grow_only=True, spot=auto)
            # The final layout (a legend below the plot, a note) can leave an
            # app-placed table no clear place that it had when it was drawn: beside, as then.
            left, bottom, w, h = (float(v) for v in table._bbox)
            table.set_visible(False)  # the table is not an obstacle to itself
            try:
                blocked = auto and box_cost(host, (left, bottom, w, h))[0] > 0
            finally:
                table.set_visible(True)
            inside = bool(getattr(table, "_qz_inside", False))
            if blocked or (inside and getattr(table, "_qz_unclear", False)):
                if inside:
                    stay.append((host, table, cells, header, size, pr, False))
                else:
                    beside = True
        if beside:
            waiting.append((host, table, cells, header, size, pr, True))
    for host in {id(e[0]): e[0] for e in stay}.values():
        _fall_back(fig, host, [e for e in stay if e[0] is host], None, can_beside=False)
    if not waiting:
        return
    if _single_plot(fig, waiting[0][0]):
        if _place(fig, waiting[0][0], waiting, None):
            _seams_again(fig)
            _legends_again(fig)
        return
    groups: dict[tuple[float, ...], list[Any]] = {}
    for e in waiting:  # one plot (twins included) = one group, in the order drawn
        groups.setdefault(_bounds(e[0]), []).append(e)
    if fig.get_layout_engine() is not None:  # the layout is final: freeze it, so it holds the move
        fig.canvas.draw()
        fig.set_layout_engine("none")
    placed = False
    for group in groups.values():
        host = group[0][0]
        cell = cell_of(fig, host, min(w[5] for w in group))
        if cell is None:
            _fall_back(fig, group[0][0], group, None, can_beside=False)
        else:
            placed = _place(fig, host, group, cell) or placed
    if placed:
        _legends_again(fig)
