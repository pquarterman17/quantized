"""Draw the data labels of an imported Origin bar plot on an export's axes (F-1270).

Rules in ``figure_bar_value_origin`` (text, size, offsets). Placement: the text starts ``GAP_EM``
of its size beyond the end of its bar (``outside``) or is centred on it (``centre``), then moves by
Origin's offsets. Where Origin lets labels overlap, a label that touches one already written, the
legend or the frame is left out. The legend fit (``figure_legend_fit``) treats the labels that
would be written as obstacles, so it moves the legend before a label is hidden.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.text import Annotation
from matplotlib.transforms import Bbox

from quantized.calc.figure_bar_value_origin import (
    GAP_EM,
    OriginLook,
    bar_direction,
    label_shift,
    text_alignment,
    value_text,
)

__all__ = ["OriginLabel", "add_origin_label", "apply_origin_values", "tick_pt"]

_FALLBACK_TICK_PT = 10.0
_EDGE_PX = 1.0
_PAD_EM = 0.15  # labels keep this share of their size apart (``barValueOrigin.PAD_EM``)


def tick_pt(real: Any, turned: bool = False) -> float:
    """The tick label size of the VALUE axis (the x axis of a turned plot), points."""
    axis = real.xaxis if turned else real.yaxis
    try:
        return float(axis.get_major_ticks()[0].label1.get_fontsize())
    except (IndexError, AttributeError, TypeError, ValueError):
        return _FALLBACK_TICK_PT


class OriginLabel(Annotation):
    """A label that decides AT DRAW TIME whether it may be drawn: the layout (tight bbox, the final
    size) moves the axes after the labels are made, so a collision seen earlier may not exist and a
    new one may. The first label of a draw pass clears the shared list of what was written.

    ``free``: it lies inside the plot area and touches no label written before it (the legend
    aside); ``drawn``: it is free and the legend is not over it. ``rect`` is its box in pixels."""

    _shared: list[Bbox]
    _first: bool
    drawn = False
    free = False
    rect: Bbox | None = None
    alt: tuple[tuple[float, float], str, str] | None = None  # the place just inside the bar's end

    def draw(self, renderer: Any) -> None:
        axes: Any = self.axes
        if self._first:
            self._shared.clear()
        rect = self.get_window_extent(renderer)
        pad = float(renderer.points_to_pixels(_PAD_EM * float(self.get_fontsize())))
        area = axes.bbox
        inside = (
            rect.x0 >= area.x0 + _EDGE_PX and rect.x1 <= area.x1 - _EDGE_PX
            and rect.y0 >= area.y0 + _EDGE_PX and rect.y1 <= area.y1 - _EDGE_PX
        )
        if not inside and self.alt is not None:
            # an outside label the frame would cut (a long bar in a small export): the value is
            # written just inside the bar's end instead of being left out
            (spot, ha, va), self.alt = self.alt, None
            self.xy = spot
            self.set_position(spot)  # an annotation's text sits at xyann, not at its point
            self.set_horizontalalignment(ha)  # type: ignore[arg-type]
            self.set_verticalalignment(va)  # type: ignore[arg-type]
            rect = self.get_window_extent(renderer)
            inside = (
                rect.x0 >= area.x0 + _EDGE_PX and rect.x1 <= area.x1 - _EDGE_PX
                and rect.y0 >= area.y0 + _EDGE_PX and rect.y1 <= area.y1 - _EDGE_PX
            )
        self.rect = rect
        self.free = inside and not any(rect.overlaps(k.padded(pad)) for k in self._shared)
        if self.free:
            self._shared.append(rect)
        legend = axes.get_legend()
        under = legend is not None and rect.overlaps(legend.get_window_extent(renderer).padded(pad))
        self.drawn = self.free and not under
        if self.drawn:
            super().draw(renderer)


def add_origin_label(
    real: Any, text: str, xy: tuple[float, float], ha: str, va: str, size: float, color: str,
    shared: list[Bbox], first: bool,
) -> OriginLabel:
    """Add one Origin label at data point ``xy`` to ``real``."""
    note = OriginLabel(
        text, xy=xy, xycoords="data", ha=ha, va=va, fontsize=size, color=color,
        annotation_clip=False,
    )
    note.set_gid("bar-value")
    note._shared, note._first = shared, first
    real.add_artist(note)
    return note


def apply_origin_values(ax: Any, tags: list[tuple[Any, Any, Any]]) -> None:
    """Write Origin's label on every bar of the ``(container, look, values)`` ``tags`` (``ax`` may
    be the turned wrapper of a horizontal plot)."""
    real = getattr(ax, "real", ax)
    turned = real is not ax
    if not tags:
        return
    to_pt = 72.0 / float(real.figure.dpi)
    tick = tick_pt(real, turned)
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
            gap = GAP_EM * size / to_pt
            if origin.position == "outside":
                at, side = (hi if direction > 0 else lo) + direction * gap, direction
            else:
                at, side = (lo + hi) / 2, 0
            right, up = shift[0] / to_pt, shift[1] / to_pt
            # along a column the "up" is the bar's direction; a horizontal bar's "right" was
            # signed already
            px = (at + right, across + up) if turned else (across + right, at + up * direction)
            data = real.transData.inverted().transform(px)
            ha, va = text_alignment(side, turned, False)
            note = add_origin_label(
                real, value_text(float(v), origin), (float(data[0]), float(data[1])), ha, va,
                size, look.color or "black", shared, first,
            )
            if origin.position == "outside":
                at2 = (hi if direction > 0 else lo) - direction * 2.5 * gap
                px2 = ((at2 - right, across + up) if turned
                       else (across + right, at2 - up * direction))
                d2 = real.transData.inverted().transform(px2)
                ha2, va2 = text_alignment(-side, turned, False)
                note.alt = ((float(d2[0]), float(d2[1])), ha2, va2)
            first = False
