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

__all__ = ["ENDS", "SIDES", "flat_labels", "flat_place"]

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


class _Settle:
    """A label's ``update_positions``: a plain object (not a closure), so the copy of the figure
    the export measures on (``figure_probe``) settles its own labels, not the original's."""

    def __init__(
        self, group: list[Any], index: int, value: float, place: Any, placed: list[Any]
    ) -> None:
        self.group, self.index, self.value, self.place = group, index, value, place
        self.placed = placed
        self.memo: tuple[Any, tuple[str, str]] | None = None

    def box(self, renderer: Any) -> Any:
        note = self.group[self.index]
        pad = PAD_EM * note.get_fontsize() * renderer.points_to_pixels(1.0)
        return Text.get_window_extent(note, renderer).padded(pad)

    def __call__(self, renderer: Any) -> None:
        note = self.group[self.index]
        ax, k = note.axes, renderer.points_to_pixels(1.0)
        frame = ax.get_window_extent(renderer)
        before = label_boxes(self.placed, renderer)
        before += [s.box(renderer) for s in (n.update_positions for n in self.group[: self.index])
                  if isinstance(s, _Settle)]
        # Every input the place depends on: the search (every curve point, four candidates) runs
        # again only when one changes, not on each of the legend's scorings of the same layout.
        key = (frame.bounds, k, ax.get_xlim(), ax.get_ylim(), len(ax.lines), len(ax.collections),
               note.get_text(), note.get_fontsize(), tuple(b.bounds for b in before))
        if self.memo is not None and self.memo[0] == key:
            pos, side = self.memo[1]
        else:
            pos, side = self._search(note, frame, before, curves_of(ax, k), renderer)
            self.memo = (key, (pos, side))
        _set(note, self.value, pos, side, renderer)
        refresh_halo(note)
        self.place(renderer)

    def _search(
        self, note: Any, frame: Any, before: list[Any], curves: Any, renderer: Any
    ) -> tuple[str, str]:
        def blocked(pos: str, side: str) -> bool:
            _set(note, self.value, pos, side, renderer)
            self.place(renderer)
            b = self.box(renderer)
            if b.x0 < frame.x0 or b.x1 > frame.x1 or b.y0 < frame.y0 or b.y1 > frame.y1:
                return True
            if any(b.overlaps(o) for o in before):
                return True
            return bool(curves) and crosses(curves, b.x0, b.y0, b.x1, b.y1)

        return flat_place(blocked)


def flat_labels(notes: Sequence[Any], placed: Sequence[Any] = ()) -> None:
    """Place ``notes`` (each an ``Annotation`` of a horizontal line, as ``default_label`` drew it)
    by :func:`flat_place` every time the figure is drawn, in drawing order, off ``placed`` (every
    other reference-line label)."""
    group, others = list(notes), list(placed)
    for i, note in enumerate(group):
        note.update_positions = _Settle(group, i, float(note.xy[1]), note.update_positions, others)
        note.set_in_layout(False)  # as on the canvas: a label never makes the plot smaller
