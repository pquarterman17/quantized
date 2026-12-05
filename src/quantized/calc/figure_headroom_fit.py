"""A note that rests on the top frame line: the value axis gets room above it.

Run on the probe copy of a figure (``figure_probe``) after the layout: a text of the axes (a bar's
``n=`` caption, a significance label) whose top comes within 1.5 pt of the frame's top line, or
crosses it, makes the axis' upper limit grow until the text clears the line by
:data:`CLEAR_PT`. The new limits are kept as an operation (``fig._qz_ops``) the real figure
replays. A figure whose texts keep clear of the top line is not touched. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable

from matplotlib.figure import Figure

__all__ = ["CLEAR_PT", "fit_headroom"]

CLEAR_PT = 3.0
_TOUCH_PT = 1.5
_STEPS = 4


def _limits_op(ai: int, lo: float, hi: float) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        fig.axes[ai].set_ylim(lo, hi)

    return op


def _over(fig: Figure, ai: int, rend: object) -> float:
    """Pixels the highest text of axes ``ai`` is short of clearing the top line (0 = clear)."""
    ax = fig.axes[ai]
    frame = ax.get_window_extent(rend)  # type: ignore[arg-type]
    k = fig.dpi / 72.0
    worst = 0.0
    for t in ax.texts:
        if not t.get_visible() or not t.get_text().strip():
            continue
        bb = t.get_window_extent(rend)  # type: ignore[arg-type]
        inside = frame.x0 - 1 <= (bb.x0 + bb.x1) / 2 <= frame.x1 + 1 and bb.y0 < frame.y1
        if inside and bb.y1 > frame.y1 - _TOUCH_PT * k:
            worst = max(worst, bb.y1 - frame.y1 + CLEAR_PT * k)
    return worst


def fit_headroom(fig: Figure) -> int:
    """Widen the value axis of every axes of the probe ``fig`` whose text rests on the top line."""
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    ops: list[Callable[[Figure], None]] = fig.__dict__.setdefault("_qz_ops", [])
    changed = 0
    for ai, ax in enumerate(list(fig.axes)):
        if not ax.get_visible() or ax.name in ("3d", "polar") or ax.get_yscale() != "linear":
            continue
        lo0, hi0 = ax.get_ylim()
        if hi0 <= lo0 or ax.get_autoscaley_on() and not ax.texts:
            continue
        for _ in range(_STEPS):
            need = _over(fig, ai, rend)
            if need <= 0:
                break
            lo, hi = ax.get_ylim()
            h = float(ax.get_window_extent(rend).height)
            ax.set_ylim(lo, hi + (hi - lo) * (need / max(h - need, 1.0)))
            fig.canvas.draw()
        lo, hi = ax.get_ylim()
        if hi != hi0:
            ops.append(_limits_op(ai, lo, hi))
            changed += 1
    return changed
