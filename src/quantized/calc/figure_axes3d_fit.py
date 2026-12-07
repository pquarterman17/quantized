"""A 3-D plot whose axis titles or numbers run off the page: the box is drawn smaller.

Run on the probe copy of a figure (``figure_probe``); the new box is kept as an operation
(``fig._qz_ops``) the real figure replays. A 3-D axes lays its labels out in projected space, which
no title fit can move, so the box itself shrinks (about its centre, by what the worst label is off
the page, a few steps at most). A plot whose labels are on the page is not touched. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from matplotlib.figure import Figure

from quantized.calc.figure_axes3d_ticks import thin_ticks3d

__all__ = ["fit_axes3d"]

_STEPS = 6
_LEAST = 0.5  # the box is never made smaller than this share of its size


def _room(fig: Figure) -> tuple[float, float, float, float]:
    """The rectangle (px) the axis text must stay in: the 3-D layout's plot column (the title,
    the note and the colour bar are masked over everything outside it), else the page."""
    w, h = float(fig.bbox.width), float(fig.bbox.height)
    col = fig.__dict__.get("_qz_col3d")
    if col is None:
        return 0.0, 0.0, w, h
    right, bottom, top = col
    return 0.0, bottom * h, right * w, top * h


def _overflow(
    ax: Any, rend: Any, page: Any, room: tuple[float, float, float, float]
) -> tuple[float, float]:
    """The most a label of ``ax`` is out of ``room`` horizontally and vertically (px)."""
    dx = dy = 0.0
    for axis in (ax.xaxis, ax.yaxis, ax.zaxis):
        for t in [axis.label, *axis.get_ticklabels()]:
            if not t.get_visible() or not t.get_text().strip():
                continue
            bb = t.get_window_extent(rend)
            cx, cy = (bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2
            if t is not axis.label and not (0 <= cx <= page.x1 and 0 <= cy <= page.y1):
                continue  # a number outside the axis range: never drawn
            if t is axis.label and not (
                -page.x1 < cx < 2 * page.x1 and -page.y1 < cy < 2 * page.y1
            ):
                continue
            dx = max(dx, room[0] - bb.x0, bb.x1 - room[2])
            dy = max(dy, room[1] - bb.y0, bb.y1 - room[3])
    return max(dx, 0.0), max(dy, 0.0)


def _op(ai: int, bounds: tuple[float, float, float, float]) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        fig.axes[ai].set_position(bounds)

    return op


def fit_axes3d(fig: Figure) -> int:
    """Shrink each 3-D axes of the probe ``fig`` (drawn) until its labels are on the page."""
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    ops: list[Callable[[Figure], None]] = fig.__dict__.setdefault("_qz_ops", [])
    changed = 0
    for ai, ax in enumerate(list(fig.axes)):
        if ax.name != "3d" or not ax.get_visible() or getattr(ax, "_qz_view", False):
            continue
        x0, y0, w, h = ax.get_position().bounds
        start = (x0, y0, w, h)
        for _ in range(_STEPS):
            dx, dy = _overflow(ax, rend, fig.bbox, _room(fig))
            if dx <= 0.5 and dy <= 0.5:
                break
            fw, fh = fig.bbox.width, fig.bbox.height
            sw = max(0.0, 1.0 - 2.4 * dx / (w * fw)) if dx else 1.0
            sh = max(0.0, 1.0 - 2.4 * dy / (h * fh)) if dy else 1.0
            s = max(min(sw, sh), 0.8)
            nw, nh = w * s, h * s
            x0, y0, w, h = x0 + (w - nw) / 2, y0 + (h - nh) / 2, nw, nh
            if w < _LEAST * start[2] or h < _LEAST * start[3]:
                x0, y0, w, h = start
                break
            ax.set_position((x0, y0, w, h))
            fig.canvas.draw()
        if (x0, y0, w, h) != start:
            ops.append(_op(ai, (x0, y0, w, h)))
            changed += 1
        changed += thin_ticks3d(fig, ai)
    return changed
