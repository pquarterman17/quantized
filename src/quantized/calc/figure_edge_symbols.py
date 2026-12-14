"""A symbol centred on the frame is drawn WHOLE, as the canvas and Origin draw it.

Matplotlib clips a line and its symbols by the same box, which cuts a symbol at the axis limit in
half. The first try wrapped the ``draw`` of every marked line; that changed every export. Here no
artist's own draw is touched: :func:`note_marked_line` only registers the line on its axes and wraps
the AXES' ``draw`` (once). At draw time, and only when some point lies within one symbol radius
of the frame, that line draws its frame symbols whole for the length of the draw (see
:func:`_prepare`), so a line in front stays in front and a plot without such a point is drawn
exactly as before (same PNG bytes, same SVG).

The tick numbers a whole symbol reaches move outward (at most :data:`MAX_MOVE_PT`) or, beyond
that, keep their place and get a thin outline in the paper colour. Pure layer.
"""

from __future__ import annotations

import types
from collections.abc import Callable
from typing import Any

import numpy as np

from quantized.calc.figure_edge_outside import ROWS_ATTR, cut_mask, hide_outside_texts
from quantized.calc.figure_edge_scatter import subset_of
from quantized.calc.figure_text_halo import add_halo
from quantized.heavy_import import heavy_imports

__all__ = ["MAX_MOVE_PT", "note_marked_line", "note_marked_scatter", "note_number_reach"]

MAX_MOVE_PT = 8.0
_GAP_PT = 1.5  # clear space kept between a symbol and a number
_OUTLINE_PT = 2.5
_EPS = 0.75  # px: a point on the frame is inside
#: Markers that are strokes, not symbols (error-bar caps): left clipped.
_STROKES = {"_", "|", 0, 1, "None", "none", "", " ", None}
# (axis attribute, label flag, frame coordinate index, low end?)
_SIDES = (
    ("xaxis", "labelbottom", 1, True),
    ("xaxis", "labeltop", 1, False),
    ("yaxis", "labelleft", 0, True),
    ("yaxis", "labelright", 0, False),
)


def note_marked_line(line: Any) -> None:
    """Register a marker ``line`` on its axes; the first one wraps the axes' draw and tight box."""
    ax = line.axes
    if (
        ax is None
        or getattr(ax, "name", "") != "rectilinear"
        or line.get_marker() in _STROKES
        or line.get_markevery() is not None
    ):
        return
    _register(ax, line)


def note_marked_scatter(sc: Any) -> None:
    """Register a scatter collection (colour-by, size-by, row states): its symbols are drawn whole
    on the frame as a line's are. A text-symbol series never gets here."""
    ax = sc.axes
    if ax is not None and getattr(ax, "name", "") == "rectilinear":
        _register(ax, sc)


def note_number_reach(ax: Any, xs: Any, ys: Any, radius_pt: float) -> None:
    """Tell the axes that symbols of ``radius_pt`` stand at ``xs, ys`` (a text symbol, which is
    drawn whole already): only the tick numbers they reach are cleared, nothing is redrawn."""
    if getattr(ax, "name", "") != "rectilinear" or not radius_pt > 0:
        return
    with heavy_imports("matplotlib.lines"):
        from matplotlib.lines import Line2D
    proxy = Line2D(
        np.asarray(xs, dtype=float),
        np.asarray(ys, dtype=float),
        linestyle="None",
        marker="None",
        markersize=2.0 * radius_pt,
        markeredgewidth=0.0,
    )
    proxy.axes = ax
    proxy.set_transform(ax.transData)
    proxy.set_figure(ax.figure)
    proxy._qz_number_only = True  # type: ignore[attr-defined]
    _register(ax, proxy)


def _register(ax: Any, art: Any) -> None:
    lines = getattr(ax, "_qz_edge_lines", None)
    if lines is not None:
        if not any(art is known for known in lines):
            lines.append(art)
        return
    ax._qz_edge_lines = [art]
    # The wrappers read `self`, never the axes they were made on: the title fit measures a deep
    # COPY of the figure, whose bound methods are re-bound to the copy but whose closures are not.
    draw, tight = ax.draw.__func__, ax.get_tightbbox.__func__

    def drawn(self: Any, renderer: Any = None, *a: Any, **kw: Any) -> Any:
        _clear_numbers(self)
        undo = _prepare(self)
        try:
            return draw(self, renderer, *a, **kw)
        finally:
            for step in reversed(undo):
                step()

    def boxed(self: Any, renderer: Any = None, *a: Any, **kw: Any) -> Any:
        _clear_numbers(self)
        return tight(self, renderer, *a, **kw)

    ax.draw = types.MethodType(drawn, ax)
    ax.get_tightbbox = types.MethodType(boxed, ax)


def _is_scatter(art: Any) -> bool:
    return hasattr(art, "get_offsets")


def _count(art: Any) -> int:
    return len(art.get_offsets()) if _is_scatter(art) else len(art.get_xdata(orig=False))


def _radii_px(ax: Any, art: Any) -> Any:
    """Each point's symbol radius in px (zeros while the artist is hidden or has no size)."""
    n = _count(art)
    scale = ax.figure.dpi / 72.0
    if not art.get_visible():
        return np.zeros(n)
    if _is_scatter(art):
        sizes = np.asarray(art.get_sizes(), dtype=float)
        widths = np.asarray(art.get_linewidths(), dtype=float)
        half = np.sqrt(np.clip(sizes, 0.0, None)) / 2.0 if sizes.size else np.zeros(1)
        edge = float(widths.max()) / 2.0 if widths.size else 0.0
        if half.size not in (1, n):
            return np.zeros(n)
        return np.broadcast_to((half + edge) * scale, (n,)).copy()
    size = float(art.get_markersize() or 0)
    if size <= 0:
        return np.zeros(n)
    return np.full(n, (size / 2.0 + float(art.get_markeredgewidth() or 0)) * scale)


def _positions(ax: Any, art: Any) -> Any:
    """Display positions of the artist's points, and the mask of those inside the axes."""
    x0, y0, x1, y1 = ax.bbox.extents
    if _is_scatter(art):
        data: Any = np.ma.filled(np.ma.asarray(art.get_offsets(), dtype=float), np.nan)
        xy = art.get_offset_transform().transform(data)
    else:
        data = np.column_stack([art.get_xdata(orig=False), art.get_ydata(orig=False)])
        xy = art.get_transform().transform(data)
    inside = np.isfinite(xy).all(axis=1)
    inside &= (xy[:, 0] >= x0 - _EPS) & (xy[:, 0] <= x1 + _EPS)
    inside &= (xy[:, 1] >= y0 - _EPS) & (xy[:, 1] <= y1 + _EPS)
    return xy, inside


def _edge_mask(ax: Any, line: Any) -> Any:
    """Mask of the points whose symbol reaches the frame (``None`` when none does)."""
    r = _radii_px(ax, line)
    if _count(line) == 0 or not (r > 0).any():
        return None
    xy, inside = _positions(ax, line)
    x0, y0, x1, y1 = ax.bbox.extents
    near = np.minimum.reduce(
        [
            np.abs(xy[:, 0] - x0),
            np.abs(xy[:, 0] - x1),
            np.abs(xy[:, 1] - y0),
            np.abs(xy[:, 1] - y1),
        ]
    )
    mask = inside & (near < r)
    return mask if mask.any() else None


def _prepare(ax: Any) -> list[Callable[[], None]]:
    """Let the symbols that reach the frame draw whole for this draw; the steps that undo it.

    A line whose every point lies inside the axes has no stroke outside the frame to leak, so its
    own clip box is padded by one symbol radius (same artist, same group in the file). A line with
    points outside gets a marker-only copy of its frame points straight behind it, and the line
    itself skips those points, so no symbol is drawn twice. A symbol centred OUTSIDE the frame is
    absent, not a sliver (``calc.figure_edge_outside``); the text symbols outside are hidden.
    """
    undo: list[Callable[[], None]] = hide_outside_texts(ax)
    for line in ax._qz_edge_lines:
        if getattr(line, "_qz_number_only", False):
            continue  # a text symbol: whole already, it only keeps the numbers clear
        mask = _edge_mask(ax, line)
        xy, inside = _positions(ax, line)
        cut = cut_mask(xy, inside, _radii_px(ax, line), tuple(ax.bbox.extents))
        if mask is None and cut is None:
            continue
        box = line.get_clip_box()
        if cut is None and box is not None and bool((inside | ~np.isfinite(xy).all(axis=1)).all()):
            undo.append(_pad_clip(ax, line, box))
            continue
        try:
            at = ax._children.index(line)
        except ValueError:
            continue  # the line was removed from the axes
        gone = np.zeros(len(inside), dtype=bool) if cut is None else cut
        whole = np.zeros(len(inside), dtype=bool) if mask is None else mask
        if _is_scatter(line):
            undo.append(_split_scatter(ax, line, at, whole, gone))
            continue
        # a gapped line stops at the frame, not short of a symbol that is not drawn
        setattr(line, ROWS_ATTR, inside.copy())
        copy = _copy_of(ax, line, whole)
        ax._children.insert(at + 1, copy)
        line.set_markevery(~whole & ~gone)
        # a line of 1000+ sorted rows was cached sliced to the view; the mask is of every row
        line.recache(always=True)
        undo.append(_drop_copy(ax, line, copy))
    return undo


def _split_scatter(ax: Any, sc: Any, at: int, mask: Any, gone: Any) -> Callable[[], None]:
    """Draw a scatter as two copies behind each other: the frame points whole (unclipped), the
    rest as before (clipped), the points centred outside not at all. The scatter itself is
    hidden for the length of the draw."""
    sc.update_scalarmappable()
    parts = [subset_of(sc, mask, clip=False), subset_of(sc, ~mask & ~gone, clip=True)]
    for k, part in enumerate(parts):
        part.axes = ax
        part.set_figure(sc.figure)
        ax._children.insert(at + 1 + k, part)
    sc.set_visible(False)

    def undo() -> None:
        for part in parts:
            ax._children.remove(part)
        sc.set_visible(True)

    return undo


def _drop_copy(ax: Any, line: Any, copy: Any) -> Callable[[], None]:
    def undo() -> None:
        ax._children.remove(copy)
        line.set_markevery(None)
        line.recache(always=True)  # the slice to the view is back
        line.__dict__.pop(ROWS_ATTR, None)

    return undo


def _pad_clip(ax: Any, line: Any, box: Any) -> Callable[[], None]:
    with heavy_imports("matplotlib.transforms"):
        from matplotlib.transforms import Bbox
    pad = float(_radii_px(ax, line).max()) + 1.0
    x0, y0, x1, y1 = ax.bbox.extents
    line.set_clip_box(Bbox.from_extents(x0 - pad, y0 - pad, x1 + pad, y1 + pad))
    return lambda: line.set_clip_box(box)


def _copy_of(ax: Any, line: Any, mask: Any) -> Any:
    with heavy_imports("matplotlib.lines"):
        from matplotlib.lines import Line2D
    copy = Line2D(line.get_xdata(orig=False), line.get_ydata(orig=False))
    copy.update_from(line)
    copy.set_linestyle("None")
    copy.set_markevery(mask)
    copy.set_clip_on(False)  # the whole symbol, over the frame
    copy.set_clip_path(None)
    copy.set_zorder(line.get_zorder())
    copy.set_label("_nolegend_")
    copy.axes = ax
    copy.set_figure(line.figure)
    return copy


def _reach(ax: Any, axis_index: int, low: bool) -> list[tuple[float, float, float]]:
    """``(along, outward reach px, radius px)`` of every symbol that crosses this frame side."""
    x0, y0, x1, y1 = ax.bbox.extents
    edge = (x0 if low else x1) if axis_index == 0 else (y0 if low else y1)
    out: list[tuple[float, float, float]] = []
    for line in ax._qz_edge_lines:
        r = _radii_px(ax, line)
        if _count(line) == 0 or not (r > 0).any():
            continue
        xy, ok = _positions(ax, line)
        dist = np.abs(xy[:, axis_index] - edge)
        for k in np.flatnonzero(ok & (dist < r)):
            out.append((float(xy[k, 1 - axis_index]), float(r[k] - dist[k]), float(r[k])))
    return out


def _clear_numbers(ax: Any) -> None:
    scale = ax.figure.dpi / 72.0
    for name, flag, axis_index, low in _SIDES:
        axis = getattr(ax, name)
        try:
            params = axis.get_tick_params(which="major")
        except Exception:  # pragma: no cover - an exotic axis
            continue
        if not params.get(flag):
            continue
        base = getattr(axis, "_qz_pad0", None)
        if base is None:
            base = axis._qz_pad0 = float(params.get("pad", 3.5))
        ticks = axis.get_major_ticks()
        if not ticks:
            continue
        offset_pt = base + float(ticks[0].get_tick_padding())  # where a number starts
        fs = float(ticks[0].label1.get_fontsize()) * scale
        half = fs * (0.65 if axis_index == 0 else 1.1)  # half a number's extent along the frame
        need_px = 0.0
        locs = np.asarray(axis.get_majorticklocs(), dtype=float)
        if locs.size:
            zeros = np.zeros_like(locs)
            if name == "xaxis":
                along_t = ax.transData.transform(np.column_stack([locs, zeros]))[:, 0]
            else:
                along_t = ax.transData.transform(np.column_stack([zeros, locs]))[:, 1]
            for along, reach, r in _reach(ax, axis_index, low):
                if reach > (offset_pt - 0.5) * scale and np.any(np.abs(along_t - along) < half + r):
                    need_px = max(need_px, reach)
        if need_px <= 0:
            _restore(axis, base)
            continue
        extra = need_px / scale + _GAP_PT - offset_pt
        if extra <= MAX_MOVE_PT:
            axis.set_tick_params(which="major", pad=base + max(0.0, extra))
            continue
        _restore(axis, base)
        _outline(ax, axis)


def _restore(axis: Any, base: float) -> None:
    if axis.get_tick_params(which="major").get("pad") != base:
        axis.set_tick_params(which="major", pad=base)


def _outline(ax: Any, axis: Any) -> None:
    """Numbers over the symbols, with a thin outline in the paper colour."""
    paper = ax.figure.get_facecolor()
    axis.set_zorder(max(axis.get_zorder(), 3.5))
    add_halo(  # a copy under the numbers: they stay text in SVG and PDF (calc.figure_text_halo)
        ax,
        lambda _r: [lab for t in axis.get_major_ticks() for lab in (t.label1, t.label2)],
        paper,
        _OUTLINE_PT,
        axis.get_zorder(),
        axis,
    )
    ax.__dict__.setdefault("_qz_halo_axes", []).append(axis)  # the overlap checks read it
