"""Radius numbers of a polar or radar plot that rest on the circle, a ring or a spoke: moved clear.

Two parts, both pure layer.

* :func:`ring_number_place` -- where a radar ring number goes: inside its ring, beside its spoke,
  low enough that the two ring edges leaving the spoke's vertex pass above the whole number
  (closed form: the edge falls ``tan(half the angle between spokes)`` per point along the spoke's
  side). The number then touches neither its spoke, nor its ring, nor the plot's top line.
* :func:`fit_ring_numbers` -- run on the probe copy of a figure (``figure_probe``): a radius number
  of a polar plot that comes within :data:`CLEAR_PT` of the circle (matplotlib's own number of the
  outermost ring stands across it) becomes a text inside its ring (the annotation tagged
  :data:`RIM_GID`), and one that sits across its ring is moved inward along its ray until it clears
  it. Beside a legend that made the circle smaller, a number this one then runs into is left out.
  The result is kept as operations (``fig._qz_ops``) the real figure replays. A plot whose
  numbers are clear is not touched.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

from matplotlib.colors import to_rgba
from matplotlib.figure import Figure
from matplotlib.ticker import FuncFormatter

from quantized.heavy_import import heavy_imports

__all__ = [
    "CLEAR_PT", "RIM_GID", "fit_ring_numbers", "paper_halo", "ring_number_place", "run_together",
]

RIM_GID = "qz-rim-number"
CLEAR_PT = 1.5
_STEP_PT = 1.0
_MAX_PT = 14.0
_SIDE_PT = 3.0  # the number's distance from its spoke
_GAP_PT = 1.5  # between the ring edge and the number's top


def paper_halo(fig: Figure) -> list[Any]:
    """A paper-coloured outline for a number a grid line passes through (path effects of a text);
    none on a transparent page, where there is no paper to match."""
    face = to_rgba(fig.get_facecolor())
    if face[3] < 1.0:
        return []
    with heavy_imports("matplotlib.patheffects"):
        from matplotlib.patheffects import withStroke

    return [withStroke(linewidth=2.4, foreground=face)]


def ring_number_place(
    theta: float, spokes: int, size_pt: float, text: str
) -> tuple[tuple[float, float], str, str]:
    """``(xytext in points, ha, va)`` of the ring number of the spoke at screen angle ``theta``
    (radians, counter-clockwise from east) in a radar plot of ``spokes`` spokes."""
    ux, uy = math.cos(theta), math.sin(theta)
    tx, ty = uy, -ux  # the spoke's clockwise side
    half = math.pi / max(spokes, 3)
    width = 0.6 * size_pt * max(1, len(text))
    drop = math.tan(half) * (_SIDE_PT + width) + _GAP_PT
    dx, dy = _SIDE_PT * tx - drop * ux, _SIDE_PT * ty - drop * uy
    gx, gy = tx - ux, ty - uy  # the box lies this way from its anchor
    ha = "left" if gx > 0.2 else "right" if gx < -0.2 else "center"
    va = "bottom" if gy > 0.2 else "top" if gy < -0.2 else "center"
    return (dx, dy), ha, va


def _off_op(ai: int, ti: int, off: tuple[float, float]) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        fig.axes[ai].texts[ti].xyann = off  # type: ignore[attr-defined]

    return op


def _swap_op(
    ai: int,
    val: float,
    text: str,
    anchor: tuple[float, float],
    off: tuple[float, float],
    ha: str,
    va: str,
) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        ax = fig.axes[ai]
        old = ax.yaxis.get_major_formatter()
        ax.yaxis.set_major_formatter(
            FuncFormatter(lambda v, pos: "" if math.isclose(v, val, rel_tol=1e-9) else old(v, pos))
        )
        ax.annotate(
            text, xy=anchor, xytext=off, textcoords="offset points", ha=ha, va=va, gid=RIM_GID
        )

    return op


def _blank_op(ai: int, val: float) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        ax = fig.axes[ai]
        old = ax.yaxis.get_major_formatter()
        ax.yaxis.set_major_formatter(
            FuncFormatter(lambda v, pos: "" if math.isclose(v, val, rel_tol=1e-9) else old(v, pos))
        )

    return op


def _hits_other(ax: Any, note: Any, rend: Any) -> bool:
    """Does the text ``note`` overlap another radius number of ``ax``?"""
    bb = note.get_window_extent(rend)
    others = [tk.label1 for tk in _tick_numbers(ax)]
    others += [t for t in ax.texts if t is not note and t.get_gid() == RIM_GID]
    return any(bb.overlaps(o.get_window_extent(rend)) for o in others if o.get_text().strip())


def run_together(a: Any, b: Any) -> bool:
    """Do the numbers in the boxes ``a`` and ``b``, which leave room for a tail under the line,
    share more than a third of their height?"""
    high = min(a.y1, b.y1) - max(a.y0, b.y0)
    return bool(min(a.x1, b.x1) > max(a.x0, b.x0) and high > 0.33 * min(a.height, b.height))


def _corners(bb: Any, cx: float, cy: float) -> float:
    """The farthest corner of ``bb`` from the centre (px)."""
    return max(math.hypot(x - cx, y - cy) for x in (bb.x0, bb.x1) for y in (bb.y0, bb.y1))


def _tick_numbers(ax: Any) -> list[Any]:
    try:
        ticks = ax.yaxis._update_ticks()
    except Exception:
        return []
    return [tk for tk in ticks if tk.label1.get_visible() and tk.label1.get_text().strip()]


def _clear(
    ax: Any,
    t: Any,
    rend: Any,
    cx: float,
    cy: float,
    ring: float,
    k: float,
    ray: tuple[float, float],
) -> tuple[float, float]:
    """Offset of annotation ``t`` moved inward along ``ray`` until it is inside ``ring`` px."""
    tx, ty = t.xyann
    moved = 0.0
    while moved < _MAX_PT and _corners(t.get_window_extent(rend), cx, cy) > ring - CLEAR_PT * k:
        moved += _STEP_PT
        t.xyann = (tx - ray[0] * moved, ty - ray[1] * moved)
    return tuple(t.xyann)


def fit_ring_numbers(fig: Figure) -> int:
    """Move the polar radius numbers of the probe ``fig`` (drawn) clear of the circle."""
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    ops: list[Callable[[Figure], None]] = fig.__dict__.setdefault("_qz_ops", [])
    k = fig.dpi / 72.0
    changed = 0
    for ai, ax in enumerate(list(fig.axes)):
        if ax.name != "polar" or not ax.get_visible():
            continue
        frame = ax.get_window_extent(rend)
        cx, cy = (frame.x0 + frame.x1) / 2, (frame.y0 + frame.y1) / 2
        radius = min(frame.width, frame.height) / 2
        up = math.radians(float(ax.get_rlabel_position()))  # type: ignore[attr-defined]
        for tk in _tick_numbers(ax):  # matplotlib's own number across the circle
            bb = tk.label1.get_window_extent(rend)
            if _corners(bb, cx, cy) <= radius - CLEAR_PT * k:
                continue
            val, text = float(tk.get_loc()), tk.label1.get_text()
            px = ax.transData.transform((up, val))
            vx, vy = px[0] - cx, px[1] - cy
            norm = math.hypot(vx, vy) or 1.0
            vx, vy = vx / norm, vy / norm
            off = (-_SIDE_PT if vx > 1e-6 else _SIDE_PT, 0.0)
            ha, va = ("right" if vx > 1e-6 else "left"), ("top" if vy >= 0 else "bottom")
            old = ax.yaxis.get_major_formatter()
            op = _swap_op(ai, val, text, (up, val), off, ha, va)
            op(fig)
            note = ax.texts[-1]
            off = _clear(ax, note, rend, cx, cy, math.hypot(px[0] - cx, px[1] - cy), k, (vx, vy))
            op = _swap_op(ai, val, text, (up, val), off, ha, va)
            if _hits_other(ax, note, rend):  # no room inside the circle: its ring stays unnumbered
                note.remove()
                op = _blank_op(ai, val)
                ax.yaxis.set_major_formatter(old)
                _blank_op(ai, val)(fig)
            ops.append(op)
            changed += 1
        for ti, t in enumerate(list(ax.texts)):
            if t.get_gid() != RIM_GID or not t.get_visible():
                continue
            px = ax.transData.transform(t.xy)  # type: ignore[attr-defined]
            vx, vy = px[0] - cx, px[1] - cy
            norm = math.hypot(vx, vy)
            if norm < 1e-9:
                continue
            ray = (vx / norm, vy / norm)
            before = tuple(t.xyann)  # type: ignore[attr-defined]
            after = _clear(ax, t, rend, cx, cy, norm, k, ray)
            if after != before:
                ops.append(_off_op(ai, ti, after))
                changed += 1
            if getattr(ax.get_legend(), "_qz_gave", False):
                # a circle that got smaller for its legend: the ring next to this one, whose
                # number has no room any more, stays unnumbered
                here = t.get_window_extent(rend)
                for tk in _tick_numbers(ax):
                    if run_together(here, tk.label1.get_window_extent(rend)):
                        ops.append(_blank_op(ai, float(tk.get_loc())))
                        changed += 1
    return changed
