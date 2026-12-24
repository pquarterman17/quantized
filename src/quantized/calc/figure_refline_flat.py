"""The labels of horizontal reference lines the user gave no place, in the exported figure.

Such a label stands at the start of its line, above it. When a drawn curve, the frame or a label
placed before it is in the way there, it tries the other end of the plot, then below
the line at the start, then below at the end: the search order of the vertical labels
(``first_free``, ``calc.figure_refline_labels``), with the plot's two ends as the sides and
above / below the line as the rows. With no free place it stays at the start, above, on its
halo. The canvas twin is ``flatLabelPlace`` (``lib/refLabelRows.ts``);
``tests/fixtures/wire/refline_flat_labels.json`` pins both. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any

from matplotlib.text import Text

from quantized.calc.figure_refline_box import (
    PAD_EM,
    inward_reach_pt,
    label_boxes,
    offset_pt,
    refresh_halo,
)
from quantized.calc.figure_refline_curves import crosses, curves_of
from quantized.calc.figure_refline_labels import first_free
from quantized.calc.figure_refline_look import label_spec

__all__ = ["ENDS", "SIDES", "PlotLabels", "flat_labels", "flat_place", "plot_labels"]

#: The plot's ends a label tries, the preferred one first (``label_pos``: start, end).
ENDS = ("s", "e")
#: The sides of its line a label tries, the preferred one first (``label_side``: above, below).
SIDES = ("a", "b")


def flat_place(blocked: Callable[[str, str], bool]) -> tuple[str, str]:
    """``(label_pos, label_side)`` of a horizontal line's label: the first place in
    :func:`first_free` order that is not ``blocked``, else the start, above the line."""
    return first_free(ENDS, SIDES, lambda end, side: not blocked(end, side)) or (ENDS[0], SIDES[0])


def _set(note: Any, value: float, pos: str, side: str, renderer: Any) -> None:
    sp = label_spec("y", pos, side)
    note.xy = (sp["frac"], value)
    reach = inward_reach_pt(note.axes, sp["tick"]) if sp["tick"] else 0.0
    note.xyann = offset_pt(sp, note.get_fontsize(), reach)
    note.set_ha(sp["ha"])
    note.set_va(sp["va"])


@dataclass
class PlotLabels:
    """The reference-line labels of one plot, those of its twin axes too: a label keeps off the
    others whichever Y axis its line reads, as on the canvas. Read each time the figure is drawn,
    so the first axes' labels know the ones the twin adds later."""

    placed: list[Any] = field(default_factory=list)  # the user chose their place
    standing: list[Any] = field(default_factory=list)  # of vertical lines, along the top
    flat: list[_Settle] = field(default_factory=list)  # of horizontal lines, in the lines' order
    key: Any = None  # the layout the flat labels are settled for

    def settle_flat(self, renderer: Any) -> None:
        """Find every flat label's place, in the lines' order. The search (every curve point, four
        candidates per label) runs again only when something a place depends on has changed, not on
        each of the legend's scorings of the same layout."""
        before = label_boxes([*self.placed, *self.standing], renderer)
        axes = {id(s.note.axes): s.note.axes for s in self.flat}
        key = (
            renderer.points_to_pixels(1.0), tuple(b.bounds for b in before),
            tuple((ax.get_window_extent(renderer).bounds, ax.get_xlim(), ax.get_ylim(),
                   len(ax.lines), len(ax.collections)) for ax in axes.values()),
            tuple((s.note.get_text(), s.note.get_fontsize()) for s in self.flat),
        )
        if key == self.key:
            return
        for s in self.flat:
            s.search(before, renderer)
            before.append(s.box(renderer))
        self.key = key


def plot_labels(ax: Any) -> PlotLabels:
    """The labels of the plot whose first axes is ``ax``. Kept on the axes itself, so the copy of
    the figure the export measures on (``figure_probe``) has its own."""
    held: PlotLabels = getattr(ax, "real", ax).__dict__.setdefault("_qz_ref_labels", PlotLabels())
    return held


class _Settle:
    """A label's ``update_positions``: a plain object (not a closure), so the copy of the figure
    the export measures on (``figure_probe``) settles its own labels, not the original's."""

    def __init__(self, note: Any, order: int, labels: PlotLabels) -> None:
        self.note, self.order, self.labels = note, order, labels
        self.value, self.place = float(note.xy[1]), note.update_positions
        self.spot = (ENDS[0], SIDES[0])

    def box(self, renderer: Any) -> Any:
        pad = PAD_EM * self.note.get_fontsize() * renderer.points_to_pixels(1.0)
        return Text.get_window_extent(self.note, renderer).padded(pad)

    def __call__(self, renderer: Any) -> None:
        self.labels.settle_flat(renderer)
        self._stand(self.spot, renderer)
        refresh_halo(self.note)

    def _stand(self, spot: tuple[str, str], renderer: Any) -> None:
        _set(self.note, self.value, *spot, renderer)
        self.place(renderer)

    def search(self, before: list[Any], renderer: Any) -> None:
        """Stand at the first place clear of the curves, the frame and the boxes ``before``."""
        ax = self.note.axes
        frame = ax.get_window_extent(renderer)
        curves = curves_of(ax, renderer.points_to_pixels(1.0))

        def blocked(pos: str, side: str) -> bool:
            self._stand((pos, side), renderer)
            b = self.box(renderer)
            if b.x0 < frame.x0 or b.x1 > frame.x1 or b.y0 < frame.y0 or b.y1 > frame.y1:
                return True
            if any(b.overlaps(o) for o in before):
                return True
            return bool(curves) and crosses(curves, b.x0, b.y0, b.x1, b.y1)

        self.spot = flat_place(blocked)
        self._stand(self.spot, renderer)


def flat_labels(notes: Sequence[tuple[int, Any]], labels: PlotLabels) -> None:
    """Place ``notes`` (each the index of a horizontal line and its ``Annotation``, as
    ``default_label`` drew it) by :func:`flat_place` every time the figure is drawn, in the order of
    the lines, off every other reference-line label of the plot."""
    for order, note in notes:
        note.update_positions = settle = _Settle(note, order, labels)
        note.set_in_layout(False)  # as on the canvas: a label never makes the plot smaller
        labels.flat.append(settle)
    labels.flat.sort(key=lambda s: s.order)
