"""Tick numbers that stand on each other: turned inward at a corner, thinned along an axis.

Called from ``figure_render.savefig_bytes`` (with ``figure_title_fit``) just before a figure is
written. Only a tick label that collides with another tick label of the same axes is touched, so
a figure whose numbers keep clear of each other is written byte for byte as before.

* **Corner.** The X number at the left end of its axis and the Y number at the bottom end of
  its axis both lie on the corner and reach into each other's room (or come closer than a third
  of their height). The X number that meets a Y number is aligned by its inner edge (left end:
  starts at the tick, right end: ends at it), but only when its tick stands at the end of the axis:
  a long number (-50000) reaches the corner from a tick well inside, and moved half its width it
  would be read at another field. It stays centred and the Y number gives way; a
  Y number that still meets an X number is raised the same way (bottom end: starts at the tick,
  top end: ends at it). No number is dropped.
* **Crowd.** Neighbours along one axis that overlap (a decimal axis in a narrow plot) are thinned:
  every k-th label from the first is kept, k the smallest that leaves a third of an em between
  the kept ones (an even step, like the category axes). The tick marks stay.

Pure layer: mutates the tick-label artists of the given figure.
"""

from __future__ import annotations

from typing import Any

from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.text import Text

from quantized.calc.figure_tick_crowd import crowd_axis

__all__ = ["fit_ticks"]

_EPS_PX = 1.0


def drawn_ticks(axis: Any) -> list[Text]:
    out: list[Text] = []
    try:
        ticks = axis._update_ticks()
    except Exception:
        return out
    for tk in ticks:
        for lab in (tk.label1, tk.label2):
            if lab.get_visible() and lab.get_text().strip():
                out.append(lab)
    return out


def _overlap(a: Any, b: Any, gap: float = 0.0) -> bool:
    """``a`` and ``b`` share more than a pixel, or come closer than ``gap`` pixels along both."""
    return bool(
        min(a.x1, b.x1) - max(a.x0, b.x0) > _EPS_PX - gap
        and min(a.y1, b.y1) - max(a.y0, b.y0) > _EPS_PX - gap
    )


_CORNER_GAP_EM = 0.35  # numbers of the two axes at one corner keep this much of their height apart


def _meets(lab: Text, others: list[Text], rend: Any) -> bool:
    bb = lab.get_window_extent(rend)
    gap = _CORNER_GAP_EM * bb.height
    return any(_overlap(bb, o.get_window_extent(rend), gap) for o in others if o is not lab)


def _crowds_neighbour(lab: Text, labs: list[Text], rend: Any) -> bool:
    """``lab`` is within a label gap (one em) of another label of its axis."""
    bb = lab.get_window_extent(rend)
    gap = bb.height
    return any(
        min(bb.x1, o.x1) - max(bb.x0, o.x0) > -gap
        for o in (t.get_window_extent(rend) for t in labs if t is not lab)
        if min(bb.y1, o.y1) - max(bb.y0, o.y0) > 0
    )


_AT_END_EM = 0.5  # a tick within half a digit height of the frame's side stands at the axis end


def _at_end(lab: Text, box: Any, rend: Any) -> bool:
    """``lab`` (centred on its tick) belongs to a tick at the left or right end of the axis."""
    bb = lab.get_window_extent(rend)
    mid = (bb.x0 + bb.x1) / 2
    return bool(min(abs(mid - box.x0), abs(mid - box.x1)) <= _AT_END_EM * bb.height)


def _corner(xs: list[Text], ys: list[Text], box: Any, rend: Any) -> int:
    """Align X numbers that meet a Y number at their corner; Y numbers that still meet one rise."""
    changed = 0
    cx, cy = (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2
    for lab in xs if ys else ():  # the corner needs numbers on both axes (a colour bar has one)
        if _at_end(lab, box, rend) and _meets(lab, ys, rend):
            x = lab.get_window_extent(rend)
            was = lab.get_horizontalalignment()
            lab.set_horizontalalignment("left" if (x.x0 + x.x1) / 2 < cx else "right")
            if _crowds_neighbour(lab, xs, rend):  # too near its neighbour: stays; the Y gives way
                lab.set_horizontalalignment(was)
                continue
            changed += 1
    for lab in ys if xs else ():
        if _meets(lab, xs, rend):
            y = lab.get_window_extent(rend)
            lab.set_verticalalignment("bottom" if (y.y0 + y.y1) / 2 < cy else "top")
            changed += 1
    return changed


def _fit_axes(ax: Axes, rend: Any) -> int:
    changed = 0
    xs, ys = drawn_ticks(ax.xaxis), drawn_ticks(ax.yaxis)
    box = ax.get_window_extent(rend)
    changed += _corner(xs, ys, box, rend)
    for twin in ax.figure.axes:  # a second Y axis stands on the corner at the other end of X
        if twin is not ax and twin.get_visible() and ax.get_shared_x_axes().joined(ax, twin):
            changed += _corner(xs, drawn_ticks(twin.yaxis), box, rend)
    for horizontal, axis in ((True, ax.xaxis), (False, ax.yaxis)):
        changed += crowd_axis(ax.figure, ax, axis, horizontal, rend)  # type: ignore[arg-type]
    for child in ax.child_axes:  # a top axis (a secondary X axis) is thinned like the others
        if child.get_visible() and child.axison and child.name == "rectilinear":
            changed += crowd_axis(ax.figure, child, child.xaxis, True, rend)  # type: ignore[arg-type]
    return changed


def fit_ticks(fig: Figure, *, draw: bool = True) -> int:
    """Fix every colliding tick label of ``fig``; returns how many it changed (0 = untouched)."""
    try:
        if draw:
            fig.canvas.draw()
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    except Exception:
        return 0
    total = 0
    for ax in fig.axes:
        if ax.get_visible() and ax.axison and ax.name not in ("3d", "polar"):
            total += _fit_axes(ax, rend)
    return total
