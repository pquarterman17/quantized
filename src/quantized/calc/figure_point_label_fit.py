"""Plain point labels that fit, in an export Axes (S18 A-6).

The twin of ``lib/pointLabelsDraw.ts``'s plain-label pass: a label sits up and to the right of
its point as it always did, but goes above it, or left of it, where the right would run past the
plot or cross a neighbour's stem (``calc.label_fit``, pinned by ``tests/fixtures/wire/label_fit.json``),
and is left out where no slot is free. It runs at DRAW time, in the final transforms, with
this renderer's own text widths. The artist keeps its last result in ``fitted`` for tests.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from matplotlib.artist import Artist

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_point_label_place import footnote
from quantized.calc.label_fit import FitOpts, fit_labels
from quantized.calc.label_placement import PlaceItem, Rect

__all__ = ["FittedLabels", "left_out_note"]

_GAP_PT, _PAD_PT = 3.0, 0.75  # the export's default-slot offset, and the clearance kept from a stem


def left_out_note(n: int) -> str | None:
    return f"{n} {'label' if n == 1 else 'labels'} left out: no room" if n else None


class FittedLabels(Artist):
    """Moves each plain label's annotation to the slot ``fit_labels`` picks, or hides it.

    The annotations are made as they always were (up and right, offset 3 pt); this artist draws
    just before them and, in the final transforms, moves one above or left of its point or hides it.
    """

    def __init__(
        self,
        ax: Any,
        annotations: Sequence[Any],
        stem_artists: Sequence[Any],
        note: str | None,
        foot: Any = None,
    ) -> None:
        super().__init__()
        self._ax, self._notes = ax, list(annotations)
        self._stem_artists, self._note, self._foot = list(stem_artists), note, foot
        self.fitted: list[tuple[float, float] | None] = []
        self.set_zorder(2.9)  # the annotations draw at 3
        self.set_in_layout(False)  # never part of tight_layout's extents

    def _stems(self, rect: Rect) -> list[tuple[float, float]]:
        out: list[tuple[float, float]] = []
        for art in self._stem_artists:
            getter = getattr(art, "get_xydata", None)
            xy = np.asarray(getter(), dtype=float) if callable(getter) else np.empty((0, 2))
            xy = xy.reshape(-1, 2)
            xy = xy[np.isfinite(xy).all(axis=1)]
            if xy.size == 0:
                continue
            px = self._ax.transData.transform(xy)
            out.extend((float(x), -float(y)) for x, y in px if rect.left <= x <= rect.right)
        return out

    def draw(self, renderer: Any) -> None:
        if not self.get_visible():
            return
        ax = self._ax
        ppp = float(renderer.points_to_pixels(1.0))
        box = ax.get_window_extent(renderer)
        rect = Rect(float(box.x0), -float(box.y1), float(box.x1), -float(box.y0))
        n = len(self._notes)
        pts = ax.transData.transform([a.xy for a in self._notes]) if n else []
        items: list[PlaceItem] = []
        for a, (px, py) in zip(self._notes, pts, strict=True):
            prop = a.get_fontproperties()
            w = float(renderer.get_text_width_height_descent(a.get_text(), prop, False)[0])
            h = float(prop.get_size_in_points()) * 1.2 * ppp
            items.append(PlaceItem(float(px), -float(py), w, h, 0.0))
        opts = FitOpts(_GAP_PT * ppp, _PAD_PT * ppp)
        self.fitted = fit_labels(items, rect, opts, self._stems(rect))
        for a, it, at in zip(self._notes, items, self.fitted, strict=True):
            a.set_visible(at is not None)
            if at is not None:  # default slot (3, 3) pt; a left slot ends 3 pt before the point
                a.xyann = ((at[0] - it.ax) / ppp, _GAP_PT)
        extra = left_out_note(sum(1 for at in self.fitted if at is None))
        text = "; ".join(s for s in (self._note, extra) if s)
        if text:
            if self._foot is None:  # no base note: the count opens the footer now
                self._foot = footnote(ax, text)
                self._foot.draw(renderer)  # added mid-draw: the figure skips it this pass
            else:
                self._foot.set_text(safe_mathtext_label(text))
