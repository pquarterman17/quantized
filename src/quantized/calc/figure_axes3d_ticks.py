"""Neighbouring tick numbers of a 3-D axes that overlap in the drawn figure: thinned by value.

Run on the probe copy of a figure (``figure_probe``), drawn, by ``figure_axes3d_fit``. For an axis
whose numbers overlap, every k-th tick is kept from the first (k the smallest that clears; the last
tick is kept too when it clears), each kept number with the text the axis drew for its VALUE
(matplotlib drops ticks, so a list of texts would shift). The kept ticks are replayed on the real
figure as an operation (``fig._qz_ops``). A view the user moved (``_qz_view``) and an axis whose
numbers clear each other are left alone. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from matplotlib.figure import Figure

__all__ = ["thin_ticks3d"]

_EPS_PX = 1.0
_NAMES = ("x", "y", "z")


def _drawn_boxes(fig: Figure, ax: Any) -> dict[int, Any]:
    """Where each tick number of ``ax`` is DRAWN: a 3-D axis sets a number's place while it draws,
    so the box is read inside the draw (``id(text) -> box``) by a draw hook on each number."""
    boxes: dict[int, Any] = {}
    hooked: list[Any] = []
    for name in _NAMES:
        for tk in getattr(ax, f"{name}axis").get_major_ticks():
            lab = tk.label1
            real = lab.draw

            def hook(renderer: Any, _real: Any = real, _lab: Any = lab) -> Any:
                if _lab.get_visible() and _lab.get_text().strip():
                    boxes[id(_lab)] = _lab.get_window_extent(renderer)
                return _real(renderer)

            lab.draw = hook
            hooked.append(lab)
    try:
        fig.canvas.draw()
    finally:
        for lab in hooked:
            del lab.__dict__["draw"]
    return boxes


def _shown(axis: Any, boxes: dict[int, Any]) -> list[tuple[float, str, Any]]:
    """``(value, text, box)`` of the numbers of ``axis`` that are inside its range and drawn."""
    lo, hi = sorted(axis.get_view_interval())
    out = []
    for tk in axis.get_major_ticks():
        loc = float(tk.get_loc())
        if lo <= loc <= hi and id(tk.label1) in boxes:
            out.append((loc, tk.label1.get_text(), boxes[id(tk.label1)]))
    return out


def _crowded(boxes: list[Any]) -> bool:
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            if (
                min(a.x1, b.x1) - max(a.x0, b.x0) > _EPS_PX
                and min(a.y1, b.y1) - max(a.y0, b.y0) > _EPS_PX
            ):
                return True
    return False


def _op(ai: int, name: str, vals: list[float], texts: list[str]) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        getattr(fig.axes[ai], f"set_{name}ticks")(vals, labels=texts)

    return op


def thin_ticks3d(fig: Figure, ai: int) -> int:
    """Thin the crowded axes of 3-D axes ``ai`` of the probe ``fig``; returns how many axes."""
    ax = fig.axes[ai]
    ops: list[Callable[[Figure], None]] = fig.__dict__.setdefault("_qz_ops", [])
    changed = 0
    boxes = _drawn_boxes(fig, ax)
    for name in _NAMES:
        axis = getattr(ax, f"{name}axis")
        shown = _shown(axis, boxes)
        if len(shown) < 3 or not _crowded([s[2] for s in shown]):
            continue
        for k in range(2, len(shown)):
            keep = sorted({*range(0, len(shown), k), len(shown) - 1})
            if _crowded([shown[i][2] for i in keep]):
                keep = list(range(0, len(shown), k))
            if not _crowded([shown[i][2] for i in keep]):
                break
        else:
            keep = [0, len(shown) - 1]
        vals = [shown[i][0] for i in keep]
        texts = [shown[i][1] for i in keep]
        op = _op(ai, name, vals, texts)
        op(fig)
        ops.append(op)
        changed += 1
        boxes = _drawn_boxes(fig, ax)
    return changed
