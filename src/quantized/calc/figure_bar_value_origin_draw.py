"""Draw the data labels of an imported Origin bar plot on an export's axes (F-1270).

Rules in ``figure_bar_value_origin`` (text, size, offsets). Placement: the text starts AT the end
of its bar (``outside``; no gap) or is centred on it (``centre``), then moves by Origin's offsets.
Where Origin lets labels overlap, a label that touches one already written, or the frame, is left
out.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.transforms import Bbox

from quantized.calc.figure_bar_value_origin import label_shift, value_text
from quantized.calc.figure_bar_values import VALUES_ATTR, _alignment, _bar_direction

__all__ = ["apply_origin_values"]

_FALLBACK_TICK_PT = 10.0
_EDGE_PX = 1.0


def _tick_pt(real: Any) -> float:
    try:
        return float(real.xaxis.get_major_ticks()[0].label1.get_fontsize())
    except (IndexError, AttributeError, TypeError, ValueError):
        return _FALLBACK_TICK_PT


def _free(box: Bbox, area: Bbox, kept: list[Bbox]) -> bool:
    inside = (
        box.x0 >= area.x0 + _EDGE_PX and box.x1 <= area.x1 - _EDGE_PX
        and box.y0 >= area.y0 + _EDGE_PX and box.y1 <= area.y1 - _EDGE_PX
    )
    return inside and not any(box.overlaps(k) for k in kept)


def apply_origin_values(ax: Any) -> None:
    """Write Origin's label on every bar of a series that carries one (``ax`` may be the turned
    wrapper of a horizontal plot)."""
    real = getattr(ax, "real", ax)
    turned = real is not ax
    tags = [
        (c, getattr(c, VALUES_ATTR)) for c in real.containers if getattr(c, VALUES_ATTR, None)
    ]
    tags = [(c, t) for c, t in tags if t[0].origin is not None]
    if not tags:
        return
    to_pt = 72.0 / float(real.figure.dpi)
    tick = _tick_pt(real)
    renderer = real.figure._get_renderer()
    area = real.bbox
    kept: list[Bbox] = []
    for container, (look, values) in tags:
        origin = look.origin
        size = origin.ratio * tick
        for patch, v in zip(container.patches, values, strict=False):
            if not np.isfinite(v):
                continue
            shift = label_shift(origin, size, float(v), turned)
            if shift is None:
                continue
            box = patch.get_window_extent()
            lo, hi = (box.x0, box.x1) if turned else (box.y0, box.y1)
            across = (box.y0 + box.y1) / 2 if turned else (box.x0 + box.x1) / 2
            direction = _bar_direction(patch, turned)
            if origin.position == "outside":
                at, side = (hi if direction > 0 else lo), direction
            else:
                at, side = (lo + hi) / 2, 0
            right, up = shift[0] / to_pt, shift[1] / to_pt
            # along a column the "up" is the bar's direction; a horizontal bar's "right" was
            # signed already
            px = (at + right, across + up) if turned else (across + right, at + up * direction)
            data = real.transData.inverted().transform(px)
            ha, va = _alignment(side, turned, False)
            note = real.annotate(
                value_text(float(v), origin), xy=(float(data[0]), float(data[1])),
                xycoords="data", ha=ha, va=va, fontsize=size, color=look.color or "black",
                gid="bar-value", annotation_clip=False,
            )
            rect = note.get_window_extent(renderer)
            if _free(rect, area, kept):
                kept.append(rect)
            else:
                note.remove()
