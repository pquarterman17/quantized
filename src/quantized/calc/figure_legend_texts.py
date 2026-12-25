"""The texts of a figure a legend must not cover, measured where a draw would put them.

THE one list: a legend above its frame is judged against it (``figure_legend_seat_clear``) and a
legend that keeps a place steps off it (``figure_legend_placed``). Nothing here draws the figure:
matplotlib places an axis' numbers, title and factor when it measures them, and a draw of a page
costs seconds.

Boxes are ``(x0, y0, x1, y1)`` in display pixels, y up. Pure layer: matplotlib objects in.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from quantized.calc.figure_legend_spot import Box

__all__ = ["axes_texts", "disc_boxes", "held_texts", "page_texts", "place_texts", "titles_of"]

_SLABS = 12  # a circle as so many flat boxes


def _box(bb: Any) -> Box:
    return float(bb.x0), float(bb.y0), float(bb.x1), float(bb.y1)


def _shown(texts: Iterable[Any], rend: Any) -> list[Box]:
    out = []
    for text in texts:
        if text.get_visible() and text.get_text().strip():
            bb = text.get_window_extent(rend)
            if bb.width > 0 and bb.height > 0:
                out.append(_box(bb))
    return out


def titles_of(ax: Any) -> list[Any]:
    """The centre, left and right titles that hold a text (an "outside" page letter is one)."""
    return [t for t in (ax.title, ax._left_title, ax._right_title) if t.get_text()]


def place_texts(fig: Any) -> Any:
    """Every axes' numbers, titles and factor where a draw would put them. Returns the renderer to
    measure with."""
    rend = fig.canvas.get_renderer()
    for ax in fig.axes:
        if ax.get_visible():
            ax.get_tightbbox(rend)
    return rend


def axes_texts(ax: Any, rend: Any) -> list[Box]:
    """The numbers, factor, axis titles and plot titles ``ax`` draws. On a polar plot these are the
    angle labels, the radius numbers (the centre's and the rim's are plain texts), the caption and
    the radial title."""
    if not ax.get_visible():
        return []
    out = _shown(titles_of(ax), rend)
    if ax.axison:
        for axis in (ax.xaxis, ax.yaxis):
            if not axis.get_visible() or axis.get_tightbbox(rend) is None:  # places its texts too
                continue
            ticks = axis._update_ticks()
            out += _shown((t for tick in ticks for t in (tick.label1, tick.label2)), rend)
            out += _shown((axis.label, axis.get_offset_text()), rend)
    if ax.name == "polar":
        out += _shown(ax.texts, rend)
    return out


def held_texts(axes: Iterable[Any], rend: Any) -> list[Box]:
    """The notes and panel letters standing on ``axes``."""
    return [b for ax in axes if ax.get_visible() for b in _shown(ax.texts, rend)]


def page_texts(fig: Any, rend: Any) -> list[Box]:
    """The page's loose texts: the figure's title and axis titles, page letters and labels. One past
    the page's edge is brought back onto it before the save (``figure_page_labels``), so it is
    judged there."""
    wide, high = float(fig.bbox.width), float(fig.bbox.height)
    out = []
    for x0, y0, x1, y1 in _shown(fig.texts, rend):
        dx = max(0.0, -x0) - max(0.0, x1 - wide)
        dy = max(0.0, -y0) - max(0.0, y1 - high)
        out.append((x0 + dx, y0 + dy, x1 + dx, y1 + dy))
    return out


def disc_boxes(frame: Any) -> list[Box]:
    """The circle in the square ``frame`` as flat boxes, none wider than the circle there."""
    r = float(min(frame.width, frame.height)) / 2.0
    cx, cy = float(frame.x0 + frame.x1) / 2.0, float(frame.y0 + frame.y1) / 2.0
    out = []
    for k in range(_SLABS):
        lo, hi = (-1.0 + 2.0 * k / _SLABS) * r, (-1.0 + 2.0 * (k + 1) / _SLABS) * r
        half = max(0.0, r * r - max(abs(lo), abs(hi)) ** 2) ** 0.5
        if half > 0:
            out.append((cx - half, cy + lo, cx + half, cy + hi))
    return out
