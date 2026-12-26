"""No axis title is cut by the page's edge (:func:`titles_on_page`): half a word names nothing.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_page_fit import obstacles, stands_free
from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_page_left_out import title_out
from quantized.calc.figure_text_ink import Ink

__all__ = ["titles_on_page"]


def titles_on_page(fig: Any) -> None:
    """Move every axis title that the page's edge cuts a little along its axis, or put it on two
    lines; where neither brings it onto the page it is left out, to be named. The text scale at
    which the first of those would stand on the page is left in ``qz_title_cure``."""
    held = getattr(fig, "qz_page_axes", None)
    if not held:
        return
    renderer = fig.canvas.get_renderer()
    ink, page, cure = Ink(fig), fig.bbox, 1.0
    stands: dict[int, list[Any]] = {}  # a panel's frame and numbers: no title moves those
    for ax in fig.axes:
        if not (ax.get_visible() and ax.axison and any(same_frame(ax, own) for own in held[0])):
            continue
        frame = ax.get_window_extent(renderer)
        for k, axis in enumerate((ax.xaxis, ax.yaxis)):
            label = axis.label
            if not (axis.get_visible() and label.get_visible() and label.get_text().strip()):
                continue
            axis.get_tightbbox(renderer)  # places the title
            b = label.get_window_extent(renderer)
            if not ink.off_page(label, (b.x0, b.y0, b.x1, b.y1)):
                continue
            stands = stands or {id(a): obstacles(a, renderer) for a in held[0]}
            others = [o for a in held[0] if not same_frame(a, ax) for o in stands[id(a)]]
            # as far as it is over the edge, and the pixel its soft rim takes
            lo, hi = (b.y0, b.y1) if k else (b.x0, b.x1)
            far = min(0.0, (page.y1 if k else page.x1) - 1.0 - hi) or max(0.0, 1.0 - lo)
            aside = far / (frame.height if k else frame.width)
            if stands_free(axis, others, k, (aside,) if aside else ()):
                continue
            title_out(axis)
            for room, reach in (
                (frame.x0, frame.x0 - b.x0),
                (frame.y0, frame.y0 - b.y0),
                (page.x1 - frame.x1, b.x1 - frame.x1),
                (page.y1 - frame.y1, b.y1 - frame.y1),
            ):
                if 0 < room < reach:
                    cure = min(cure, room / reach)
    fig.qz_title_cure = cure
