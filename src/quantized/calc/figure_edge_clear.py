"""Tick numbers stay readable where a whole symbol on the frame reaches them.

:mod:`figure_edge_marks` draws a symbol centred on the frame whole, so it spills over the frame onto
the tick numbers that stand there. Measured at draw time (and for ``tight_layout``), for each frame
side that has tick numbers: when a symbol reaches the number of a tick, ALL numbers of that
axis move outward by what is needed (measured, never more than :data:`MAX_MOVE_PT`); beyond
that the numbers keep their place, are drawn over the symbols and carry a thin outline in the paper
colour. An axis whose numbers no symbol reaches is not touched at all (byte-identical). Pure layer.
"""

from __future__ import annotations

import types
from typing import Any

import numpy as np

__all__ = ["MAX_MOVE_PT", "register_edge_line"]

MAX_MOVE_PT = 8.0
_GAP_PT = 1.5  # clear space kept between a symbol and a number
_OUTLINE_PT = 2.5
# (axis attribute, label flag, frame coordinate index, low end?)
_SIDES = (
    ("xaxis", "labelbottom", 1, True),
    ("xaxis", "labeltop", 1, False),
    ("yaxis", "labelleft", 0, True),
    ("yaxis", "labelright", 0, False),
)


def register_edge_line(ax: Any, line: Any) -> None:
    """Note ``line`` on its axes; the first one wraps the axes' draw and tight box."""
    lines = getattr(ax, "_qz_edge_lines", None)
    if lines is not None:
        lines.append(line)
        return
    ax._qz_edge_lines = [line]
    draw, tight = ax.draw, ax.get_tightbbox

    def drawn(self: Any, renderer: Any = None, *a: Any, **kw: Any) -> Any:
        _clear_numbers(ax)
        return draw(renderer, *a, **kw)

    def boxed(self: Any, renderer: Any = None, *a: Any, **kw: Any) -> Any:
        _clear_numbers(ax)
        return tight(renderer, *a, **kw)

    ax.draw = types.MethodType(drawn, ax)
    ax.get_tightbbox = types.MethodType(boxed, ax)


def _reach(ax: Any, axis_index: int, low: bool) -> list[tuple[float, float, float]]:
    """``(along, outward reach px, radius px)`` of every symbol that crosses this frame side."""
    scale = ax.figure.dpi / 72.0
    x0, y0, x1, y1 = ax.bbox.extents
    edge = (x0 if low else x1) if axis_index == 0 else (y0 if low else y1)
    out: list[tuple[float, float, float]] = []
    for line in ax._qz_edge_lines:
        size = float(line.get_markersize() or 0)
        if not line.get_visible() or size <= 0:
            continue
        r = (size / 2.0 + float(line.get_markeredgewidth() or 0)) * scale
        data = np.column_stack([line.get_xdata(orig=False), line.get_ydata(orig=False)])
        xy = line.get_transform().transform(data)
        ok = np.isfinite(xy).all(axis=1)
        ok &= (xy[:, 0] >= x0 - 0.75) & (xy[:, 0] <= x1 + 0.75)
        ok &= (xy[:, 1] >= y0 - 0.75) & (xy[:, 1] <= y1 + 0.75)
        dist = np.abs(xy[:, axis_index] - edge)
        for k in np.flatnonzero(ok & (dist < r)):
            out.append((float(xy[k, 1 - axis_index]), float(r - dist[k]), float(r)))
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
    from matplotlib import patheffects

    paper = ax.figure.get_facecolor()
    effect = patheffects.withStroke(linewidth=_OUTLINE_PT, foreground=paper)
    for tick in axis.get_major_ticks():
        tick.label1.set_path_effects([effect])
        tick.label2.set_path_effects([effect])
    axis.set_zorder(max(axis.get_zorder(), 3.5))
