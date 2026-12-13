"""Where a framed 2026b note or legend is drawn, or why it is not (F-335 to F-339, F-440 to F-449).

``opju_text_records`` decodes the object; this module decides, per record, whether the decoded
point is proven enough to draw. A note drawn in the wrong place is a new wrong value, so every
condition the oracle did not confirm leaves the object unplaced (it stays a listed note):

- a HIDDEN object is not placed (header bit 10, F-415);
- attach mode 0 (the point as fractions of the layer's frame), mode 1 (fractions of the PAGE, taken
  through the page size and the layer's frame, F-358) and mode 2 (the point in DATA units, F-360);
- Origin's ``anchor`` says which point of the box the field names (F-441, over 2,973 objects: the
  field as a fraction of the oracle's box reads 0,0 for anchor 1, 0.5,0 for 4, 0.5,1 for 6, 0,1 for
  3, 0.5,0.5 for 5, 1,0 for 7, 1,1 for 9, and for anchor 0 0,0 with a left ``halign`` and the centre
  with a centred one). Drawn: the top-left corner (anchor 1, and anchor 0 with a left ``halign``)
  and, for a note on the axes or the data, the top-centre (4) and bottom-centre (6) of a
  significance plot, and (F-665) the CENTRE of a DATA-attached note of anchor 0 and a centred
  ``halign`` (a typed axis title: its pair is the centre of the box, 4 of 4 visible ones equal
  Origin's own x and y; the layer-fraction ones are not judged and stay unplaced). Not drawn:
  3, 5, 7, 9, because the text box has no such corner;
- the box is the header's page box (F-441: it equals Origin's ``width`` and ``height`` of a note
  and a legend); a note must have one and a rotation of 0 (the box is the unrotated text). The old
  rule that refused a legend wider than half the frame is gone: it guarded a legend whose stored
  width was not the drawn one, which was an anchor-7 legend (its field is the RIGHT edge);
- the point must lie inside the layer's frame (0 to 1 on both axes) and the box must end inside it
  (to ``_MARGIN``): an object outside the frame is not drawn here. A centred note may overhang the
  frame by up to ``OVERHANG`` of it (F-464): Origin draws it unclipped, and so do we;
- a page note that no frame holds is handed up by ``page_candidate`` (F-366) to the page pass
  (``opju_page_notes``), which pins it to the nearest panel.

Pure library: records in, data coordinates out.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

from quantized.io.origin_project.annotation_marks import frac_to_data
from quantized.io.origin_project.opju_text_records import TextRecord

__all__ = ["OVERHANG", "Geometry", "framed_mark", "framed_position", "page_candidate"]

# the layer's (x_from, x_to, y_from, y_to), its X and Y log flags, and its frame in page units
Geometry = tuple[tuple[float, float, float, float], bool, bool, Sequence[int] | None]

_MARGIN = 1.02  # the box may end this far past the frame (rounding of the stored size)
# A CENTRED note (anchor 4 or 6, a significance star) whose point lies inside the frame may hang
# over its edge: Origin draws it unclipped. Read off the corpus (F-464): of the 173 centred notes
# of `Significance_boxplot.opju` 10 overhang, by 0.0238 to 0.0289 of the frame (the top edge, a
# star over a bar that reaches the top). 0.04 leaves room for a taller font and still refuses a
# note whose box is mostly outside.
OVERHANG = 0.04
# Origin's anchor -> which point of the box the field is, as the census of F-441 measured it on
# 2,973 objects: 1 and 0 (with a left ``halign``) the top-left, 4 the top-centre, 6 the
# bottom-centre (3 bottom-left, 5 centre, 7 top-right, 9 bottom-right, and the centre for 0 with a
# centred ``halign``, are decoded and not drawn: the text box has no such corner yet)
_KIND = {1: "tl", 4: "tc", 6: "bc", 3: "bl", 7: "tr", 9: "br", 5: "mc"}
# which part of the box lies left of, and above, the point the kind names (F-442)
_LEFT = {"tl": 0.0, "bl": 0.0, "tc": 0.5, "bc": 0.5, "mc": 0.5, "tr": 1.0, "br": 1.0}
_ABOVE = {"tl": 0.0, "tc": 0.0, "tr": 0.0, "mc": 0.5, "bl": 1.0, "bc": 1.0, "br": 1.0}
# A note turned a quarter turn stands where its BOUNDING BOX is anchored (F-1002): the corner of the
# turned box that holds the point is the image of one corner of the unrotated box, and the app turns
# a note about its anchor, so that corner is the mark's anchor. ``{turn: {box corner: pivot}}``.
_PIVOT = {
    900: {"tl": "tr", "tr": "br", "bl": "tl", "br": "bl"},
    1800: {"tl": "br", "tr": "bl", "bl": "tr", "br": "tl"},
    2700: {"tl": "bl", "tr": "tl", "bl": "br", "br": "tr"},
}
# the kind of a note on the box centre (anchor 5) is the app's centred anchor
_MARK = {"mc": "cc"}
# A centred note (``cc``, F-665) is a typed axis title or a label centred on a point: its centre
# lies over the frame's width and at most this far (fractions of the frame, from its top) below
# the frame's bottom edge, the room of an axis title
_CENTRE_BELOW = 1.3


def _data_fractions(
    x: float, y: float, axes: tuple[float, float, float, float], x_log: bool, y_log: bool
) -> tuple[float | None, float | None]:
    """The frame fractions (x from the left, y from the TOP) of a data point, or ``None``s."""

    def one(v: float, lo: float, hi: float, log: bool) -> float | None:
        if log:
            if v <= 0 or lo <= 0 or hi <= 0:
                return None
            v, lo, hi = math.log10(v), math.log10(lo), math.log10(hi)
        return (v - lo) / (hi - lo)

    return one(x, axes[0], axes[1], x_log), one(y, axes[3], axes[2], y_log)


def _kind(r: TextRecord) -> str | None:
    if r.anchor == 0:
        return "tl" if r.halign == 0 else "cc" if r.halign == 1 else None
    return _KIND.get(r.anchor)


def _place(
    r: TextRecord, legend: bool, geometry: Geometry | None, page: tuple[int, int] | None
) -> tuple[float, float, str] | None:
    """``(x, y, anchor)``: the data point the position field names and which point of the box it is
    (``tl`` the top-left corner, ``tc`` the top-centre, ``bc`` the bottom-centre), or ``None``."""
    kind = _kind(r)
    if geometry is None or r.hidden or kind is None or r.attach not in (0, 1, 2):
        return None
    axes, x_log, y_log, frame = geometry
    size = r.size
    if size is None or not (math.isfinite(r.a) and math.isfinite(r.b)):
        return None
    pivot = None
    if not legend and r.rotation != 0:
        # a quarter turn of a corner anchor, or any turn of a centre anchor (F-1002)
        if r.attach == 1 or kind in ("tc", "bc", "cc"):
            return None
        pivot = "mc" if kind == "mc" else _PIVOT.get(r.rotation, {}).get(kind)
        if pivot is None:
            return None
    if frame is None or axes[0] == axes[1] or axes[2] == axes[3]:
        return None
    width, height = frame[2] - frame[0], frame[3] - frame[1]
    if width <= 0 or height <= 0:
        return None
    if (legend or r.attach == 1) and kind != "tl":
        return None  # no census object is a centred legend or page note; a legend keeps its corner
    a, b_ = r.a, r.b
    if r.attach == 1:
        # page fractions -> page units -> fractions of this layer's frame
        if page is None or not (0.0 <= a <= 1.0 and 0.0 <= b_ <= 1.0):
            return None
        a, b_ = (a * page[0] - frame[0]) / width, (b_ * page[1] - frame[1]) / height
    elif r.attach == 2:
        fa, fb = _data_fractions(a, b_, axes, x_log, y_log)
        if fa is None or fb is None:
            return None
        a, b_ = fa, fb
    wf, hf = size[0] / width, size[1] / height
    if kind == "cc":
        if r.attach != 2 or (r.a == 0.0 and r.b == 0.0):
            return None  # only the data-attached pair is judged (4 of 4); a = b = 0 never decoded
        # the box stays within the frame's width, its centre between the frame's top and the band
        # of an axis title
        inside = 0.0 <= a <= 1.0 and 0.0 <= b_ <= _CENTRE_BELOW
        if not inside or a - wf / 2 < -OVERHANG or a + wf / 2 > 1 + OVERHANG:
            return None
        return (*frac_to_data(a, b_, *axes, x_log, y_log), kind)
    if not (0.0 <= a <= 1.0 and 0.0 <= b_ <= 1.0):
        return None
    x0, y0 = a - _LEFT[kind] * wf, b_ - _ABOVE[kind] * hf
    x1, y1 = x0 + wf, y0 + hf
    limit = 1 + OVERHANG if kind != "tl" and not legend else _MARGIN
    if min(x0, y0) < 1 - limit or max(x1, y1) > limit:
        return None
    return (*frac_to_data(a, b_, *axes, x_log, y_log), _MARK.get(pivot or kind, pivot or kind))


def framed_position(
    r: TextRecord, legend: bool, geometry: Geometry | None, page: tuple[int, int] | None = None
) -> tuple[float, float] | None:
    """The data coordinates ``(x, y)`` of the box's top-left corner, or ``None`` (see above).

    ``page`` is the page's ``(width, height)`` in page units: with it a note attached to the PAGE
    (mode 1) whose corner and box lie inside this layer's frame is placed like a mode-0 note
    (F-358). A note attached to the data (mode 2) is placed like one on the axes (F-360). A page
    note outside the frame, or on a page without a size, is not drawn. A note whose anchor is a
    centre (``framed_mark``) is not a corner and returns ``None`` here.
    """
    placed = _place(r, legend, geometry, page)
    return (placed[0], placed[1]) if placed is not None and placed[2] == "tl" else None


def framed_mark(
    r: TextRecord, geometry: Geometry | None, page: tuple[int, int] | None = None
) -> tuple[float, float, str] | None:
    """A text note's ``(x, y, anchor)``: ``framed_position`` plus the centred anchors (F-365)."""
    return _place(r, False, geometry, page)


def page_candidate(r: TextRecord, page: tuple[int, int] | None) -> dict[str, float] | None:
    """A note Origin pins to the PAGE whose corner is proven but which no layer frame holds
    (F-366): ``{"x", "y"}`` the box's top-left as page fractions and ``{"w", "h"}`` its box in
    page units. The proof is F-358 and F-360 (``left / width``, ``top / height`` of the page,
    anchor top-left, on all 261 oracle objects); a rotated or hidden note, a note on a page
    without a size, or a box that leaves the page, is not one. Which panel it belongs to is
    decided over the whole page (``opju_page_notes``)."""
    size = r.size
    if r.attach != 1 or _kind(r) != "tl" or r.hidden or size is None or r.rotation != 0:
        return None
    if page is None or not (0.0 <= r.a <= 1.0 and 0.0 <= r.b <= 1.0):
        return None
    w, h = size
    if r.a + w / page[0] > _MARGIN or r.b + h / page[1] > _MARGIN:
        return None
    return {"x": r.a, "y": r.b, "w": float(w), "h": float(h)}
