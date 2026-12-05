"""Tick numbers that stand on each other: turned inward at a corner, thinned along an axis.

Called from ``figure_render.savefig_bytes`` (with ``figure_title_fit``) just before a figure is
written. Only a tick label that collides with another tick label of the same axes is touched, so
a figure whose numbers keep clear of each other is written byte for byte as before.

* **Corner.** The X number at the left end of its axis and the Y number at the bottom end of
  its axis both lie on the corner and reach into each other's room. The X number that meets a Y
  number is aligned by its inner edge (left end: starts at the tick, right end: ends at it); a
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


def _meets(lab: Text, others: list[Text], rend: Any) -> bool:
    bb = lab.get_window_extent(rend)
    return any(_overlap(bb, o.get_window_extent(rend)) for o in others if o is not lab)


def _fit_axes(ax: Axes, rend: Any, fig_dpi: float) -> int:
    changed = 0
    xs, ys = drawn_ticks(ax.xaxis), drawn_ticks(ax.yaxis)
    box = ax.get_window_extent(rend)
    cx, cy = (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2
    for lab in xs if ys else ():  # the corner needs numbers on both axes (a colour bar has one)
        if _meets(lab, ys, rend):
            x = lab.get_window_extent(rend)
            lab.set_horizontalalignment("left" if (x.x0 + x.x1) / 2 < cx else "right")
            changed += 1
    for lab in ys if xs else ():
        if _meets(lab, xs, rend):
            y = lab.get_window_extent(rend)
            lab.set_verticalalignment("bottom" if (y.y0 + y.y1) / 2 < cy else "top")
            changed += 1
    for horizontal, axis in ((True, ax.xaxis), (False, ax.yaxis)):

        def start(t: Text, h: bool = horizontal) -> float:
            bb = t.get_window_extent(rend)
            return float(bb.x0 if h else bb.y0)

        labs = sorted(drawn_ticks(axis), key=start)
        crowded = any(
            _overlap(a.get_window_extent(rend), b.get_window_extent(rend))
            for a, b in zip(labs, labs[1:], strict=False)
        )
        if not crowded:  # only a real overlap is touched: a figure that has none stays as it was
            continue
        gap = 0.35 * float(labs[0].get_fontsize()) * fig_dpi / 72.0  # a third of an em
        boxes = [t.get_window_extent(rend) for t in labs]
        step = len(labs)  # the smallest every-k-th that leaves a gap between the kept numbers
        for k in range(2, len(labs)):
            kept = boxes[::k]
            if not any(_overlap(a, b, gap) for a, b in zip(kept, kept[1:], strict=False)):
                step = k
                break
        for idx, lab in enumerate(labs):
            if idx % step:
                lab.set_visible(False)
                changed += 1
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
            total += _fit_axes(ax, rend, fig.dpi)
    return total
