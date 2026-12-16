"""Draw the data labels of an imported Origin bar plot on an export's axes (F-1270).

Rules in ``figure_bar_value_origin`` (text, size, offsets). Placement: the text starts AT the end
of its bar (``outside``; no gap) or is centred on it (``centre``), then moves by Origin's offsets.
Where Origin lets labels overlap, a label that touches one already written, or the frame, is left
out.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.text import Annotation
from matplotlib.transforms import Bbox

from quantized.calc.figure_bar_value_origin import (
    OriginLook,
    bar_direction,
    label_shift,
    text_alignment,
    value_text,
)

__all__ = ["apply_origin_values"]

_FALLBACK_TICK_PT = 10.0
_EDGE_PX = 1.0
_PAD_EM = 0.15  # labels keep this share of their size apart (``barValueOrigin.PAD_EM``)


def _tick_pt(real: Any) -> float:
    try:
        return float(real.xaxis.get_major_ticks()[0].label1.get_fontsize())
    except (IndexError, AttributeError, TypeError, ValueError):
        return _FALLBACK_TICK_PT


class _OriginLabel(Annotation):
    """A label that decides AT DRAW TIME whether it may be drawn: the layout (tight bbox, the final
    size) moves the axes after the labels are made, so a collision seen earlier may not exist and a
    new one may. The first label of a draw pass clears the shared list of what was drawn."""

    _shared: list[Bbox]
    _first: bool
    drawn = False  # whether the last draw pass wrote it (a test reads this)

    def draw(self, renderer: Any) -> None:
        axes: Any = self.axes
        if self._first:
            self._shared.clear()
            legend = axes.get_legend()
            if legend is not None:  # text never stands over the legend either
                self._shared.append(legend.get_window_extent(renderer))
        rect = self.get_window_extent(renderer)
        pad = float(renderer.points_to_pixels(_PAD_EM * float(self.get_fontsize())))
        area = axes.bbox
        inside = (
            rect.x0 >= area.x0 + _EDGE_PX and rect.x1 <= area.x1 - _EDGE_PX
            and rect.y0 >= area.y0 + _EDGE_PX and rect.y1 <= area.y1 - _EDGE_PX
        )
        self.drawn = inside and not any(rect.overlaps(k.padded(pad)) for k in self._shared)
        if self.drawn:
            self._shared.append(rect)
            super().draw(renderer)


def apply_origin_values(ax: Any, tags: list[tuple[Any, Any, Any]]) -> None:
    """Write Origin's label on every bar of the ``(container, look, values)`` ``tags`` (``ax`` may
    be the turned wrapper of a horizontal plot)."""
    real = getattr(ax, "real", ax)
    turned = real is not ax
    if not tags:
        return
    to_pt = 72.0 / float(real.figure.dpi)
    tick = _tick_pt(real)
    shared: list[Bbox] = []
    first = True
    for container, look, values in tags:
        origin: OriginLook = look.origin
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
            direction = bar_direction(patch, turned)
            if origin.position == "outside":
                at, side = (hi if direction > 0 else lo), direction
            else:
                at, side = (lo + hi) / 2, 0
            right, up = shift[0] / to_pt, shift[1] / to_pt
            # along a column the "up" is the bar's direction; a horizontal bar's "right" was
            # signed already
            px = (at + right, across + up) if turned else (across + right, at + up * direction)
            data = real.transData.inverted().transform(px)
            ha, va = text_alignment(side, turned, False)
            note = _OriginLabel(
                value_text(float(v), origin), xy=(float(data[0]), float(data[1])),
                xycoords="data", ha=ha, va=va, fontsize=size, color=look.color or "black",
                annotation_clip=False,
            )
            note.set_gid("bar-value")
            note._shared, note._first = shared, first
            first = False
            real.add_artist(note)
