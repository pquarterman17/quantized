"""An inset's axis title on a page whose text is drawn smaller (``figure_page_plan``).

An inset stands on its own panel, so its title has only the strip between the inset and that
panel's edge. Where it lies on the panel's numbers, title or frame line it can not be read, and
neither can they: it is left out, and the page says so (``figure_page_label_guard.title_note``).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_reduction import reduction

__all__ = ["clear_inset_titles"]

_SLACK_PX = 1.0


def _meet(a: Any, b: Any) -> bool:
    s = _SLACK_PX
    return bool(a.x0 < b.x1 - s and b.x0 < a.x1 - s and a.y0 < b.y1 - s and b.y0 < a.y1 - s)


def clear_inset_titles(fig: Any) -> None:
    """Leave out every inset title that lies on the text or the frame line of another panel."""
    held = getattr(fig, "qz_page_axes", None)
    if not held or reduction(fig) >= 1.0 or not any(held[1]):
        return
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    for ax, inset in zip(*held, strict=True):
        if not inset:
            continue
        others = [o for o in fig.axes if not same_frame(o, ax)]
        taken = [
            t.get_window_extent(renderer)
            for o in others
            for axis in (o.xaxis, o.yaxis)
            for t in (*(k.label1 for k in axis.get_major_ticks()), axis.label)
            if t.get_visible() and t.get_text().strip()
        ]
        frames = [o.get_window_extent(renderer) for o in others if o.axison]
        for axis in (ax.xaxis, ax.yaxis):
            label = axis.label
            if not label.get_visible() or not label.get_text().strip():
                continue
            box = label.get_window_extent(renderer)
            on_line = any(
                _meet(box, f) and (box.x0 < f.x0 or box.x1 > f.x1 or box.y0 < f.y0 or box.y1 > f.y1)
                for f in frames
            )
            if on_line or any(_meet(box, t) for t in taken):
                axis._qz_title = label.get_text()
                label.set_text("")
