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
  frame by up to ``OVERHANG`` of it (F-464): Origin draws it unclipped, and so do we. The one
  exception is an attach-0 top-left note (``_off_frame_fits``, F-1150): its corner is a fraction of
  the layer's frame that may lie beyond 0 to 1 (a caption under the axis, a panel tag above the
  frame), and the header box says where Origin put it, so the whole box may stand outside the frame
  as long as it stands on the PAGE;
- a page note that no frame holds is handed up by ``page_candidate`` (F-366) to the page pass
  (``opju_page_notes``), which pins it to the nearest panel.

Pure library: records in, data coordinates out.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

from quantized.io.origin_project.annotation_marks import frac_to_data
from quantized.io.origin_project.opju_text_records import TextRecord

__all__ = [
    "OVERHANG",
    "Geometry",
    "framed_mark",
    "framed_position",
    "leaves_frame",
    "page_candidate",
]

# the layer's (x_from, x_to, y_from, y_to), its X and Y log flags, and its frame in page units; an
# optional fifth item says the layer's axes are EXCHANGED (Origin's horizontal bars, F-1150): its
# X axis runs up the page and its Y axis across it
Geometry = (
    tuple[tuple[float, float, float, float], bool, bool, Sequence[int] | None]
    | tuple[tuple[float, float, float, float], bool, bool, Sequence[int] | None, bool]
)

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


# The slack of the page test (F-1150): a box that ends this far past the page (as a fraction of it)
# is the stored size's rounding: the tolerance of the oracle comparison (0.003 of the page).
_PAGE_SLACK = 0.003


def _off_frame_fits(
    r: TextRecord,
    a: float,
    b: float,
    size: tuple[int, int],
    frame: Sequence[int],
    page: tuple[int, int] | None,
) -> bool:
    """Whether an attach-0 top-left note whose corner ``(a, b)`` (fractions of the layer's frame) is
    NOT inside the frame stands wholly on the page (F-1150).

    The corner is Origin's own: over the 324 attach-0 notes of the oracle corpus (every ``.opju``
    object read back, ``page_size.json``) that the frame test refused, ``frame + fraction * frame
    size`` equals the object's ``left`` / ``top`` to 0.003 / 0.004 of the page on all 324 (229 of
    anchor 1 with a left ``halign``, 37 with a centred one, 45 of anchor 0). A box that leaves the
    page is not drawn (Origin shows nothing of it), and neither is one in the band of its frame's
    tick numbers (``_in_tick_band``): the position is proven, but the app lays the numbers out its
    own way and a note there printed over them in the overlap sweep.
    """
    if page is None or r.attach not in (0, 2) or not (math.isfinite(a) and math.isfinite(b)):
        return False
    if r.attach == 2 and r.anchor != 1:
        return False  # data-attached, off the frame: proven for the top-left anchor (F-1463)
    x0 = frame[0] + a * (frame[2] - frame[0])
    y0 = frame[1] + b * (frame[3] - frame[1])
    x1, y1 = x0 + size[0], y0 + size[1]
    if not (
        x0 >= 0
        and y0 >= 0
        and x1 <= page[0] * (1 + _PAGE_SLACK)
        and y1 <= page[1] * (1 + _PAGE_SLACK)
    ):
        return False
    line = size[1] / max(1, (r.text or "").count("\n") + 1)
    return not _in_tick_band((x0, y0, x1, y1), frame, line)


def _in_tick_band(
    box: tuple[float, float, float, float], frame: Sequence[int], line: float
) -> bool:
    """Whether a note box reaches the band where its own frame's tick numbers stand (F-1150).

    The numbers' own size is not stored with the note, so one text line of the note stands for it
    (0.8 of its box height: Origin's tick numbers are a little smaller than a caption). The bands:
    below the frame one number's height plus its tick and gap (1.9 lines), to the left and right
    that plus five digits (3.5 more), above it the tick alone (0.7); each reaches one line past
    the frame's ends. A note there either hides a number or is one of the hand-made labels Origin
    draws among them, and where the app lays its own numbers out differently it would print over
    them: such a note is left listed, never drawn over a number (the 98 pages of the overlap sweep).
    """
    t = 0.8 * line
    left, top, right, bottom = frame[0], frame[1], frame[2], frame[3]
    bands = (
        (left - t, bottom, right + t, bottom + 1.9 * t),
        (left - 1.9 * t - 3.5 * t, top - t, left, bottom + t),
        (right, top - t, right + 1.9 * t + 3.5 * t, bottom + t),
        (left - t, top - 0.7 * t, right + t, top),
    )
    return any(
        box[0] < bx1 and bx0 < box[2] and box[1] < by1 and by0 < box[3]
        for bx0, by0, bx1, by1 in bands
    )


def leaves_frame(x: float, y: float, geometry: Geometry) -> bool:
    """Whether the data point ``(x, y)`` lies outside the layer's frame (a note placed by
    ``_off_frame_fits`` does: the screen must not pull it back inside, F-1150)."""
    axes, x_log, y_log = geometry[:3]
    fx, fy = _data_fractions(x, y, axes, x_log, y_log)
    return fx is None or fy is None or not (-1e-9 <= fx <= 1 + 1e-9 and -1e-9 <= fy <= 1 + 1e-9)


def _to_data(
    a: float,
    b: float,
    axes: tuple[float, float, float, float],
    x_log: bool,
    y_log: bool,
    turned: bool,
) -> tuple[float, float]:
    """The data point of the frame fractions ``(a, b)`` (``a`` from the left, ``b`` from the TOP).
    On a turned layer ``a`` runs along Y (from ``y_from`` at the left) and ``b`` down X (``x_to``
    at the top, ``x_from`` at the bottom: the first category stands lowest)."""
    if turned:
        return frac_to_data(b, a, axes[1], axes[0], axes[3], axes[2], x_log, y_log)
    return frac_to_data(a, b, *axes, x_log, y_log)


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
    axes, x_log, y_log, frame = geometry[:4]
    # a turned layer's notes are placed on the page, not on its data: the horizontal fraction runs
    # along its Y axis and the vertical one down its X axis (F-1150); a note attached to the data
    # has no proven reading there and is not drawn
    turned = not legend and len(geometry) > 4 and bool(geometry[4])
    if turned and r.attach == 2:
        return None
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
    # A data-attached single-line note (a script's cell number, bar value, caption) is centred on
    # its Origin box (F-1464): the box hugs the text, so its centre is the ink's centre, and the
    # app draws the text smaller than Origin does, so the corner would leave it left of the place
    # Origin put it. The box is unchanged: only the point the text hangs from.
    centred = (
        r.attach == 2
        and not legend
        and kind == "tl"
        and r.anchor == 1
        and pivot is None
        and bool((r.text or "").strip())
        and "\n" not in (r.text or "")
        and "\r" not in (r.text or "")
    )
    if kind == "cc":
        if r.attach != 2 or (r.a == 0.0 and r.b == 0.0):
            return None  # only the data-attached pair is judged (4 of 4); a = b = 0 never decoded
        # the box stays within the frame's width, its centre between the frame's top and the band
        # of an axis title
        inside = 0.0 <= a <= 1.0 and 0.0 <= b_ <= _CENTRE_BELOW
        if not inside or a - wf / 2 < -OVERHANG or a + wf / 2 > 1 + OVERHANG:
            return None
        return (*_to_data(a, b_, axes, x_log, y_log, turned), kind)
    off_frame = (
        not legend
        and kind == "tl"
        and pivot is None
        and not (0.0 <= a <= 1.0 and 0.0 <= b_ <= 1.0 and max(a + wf, b_ + hf) <= _MARGIN)
        and _off_frame_fits(r, a, b_, size, frame, page)
    )
    if not off_frame:
        low = 1 - _MARGIN if legend else 0.0  # a legend in the frame's corner is stored just off it
        if not (low <= a <= 1.0 and low <= b_ <= 1.0):
            return None
        x0, y0 = a - _LEFT[kind] * wf, b_ - _ABOVE[kind] * hf
        x1, y1 = x0 + wf, y0 + hf
        limit = 1 + OVERHANG if kind != "tl" and not legend else _MARGIN
        if min(x0, y0) < 1 - limit or max(x1, y1) > limit:
            return None
    if centred:
        return (*_to_data(a + wf / 2, b_, axes, x_log, y_log, turned), "tc")
    return (*_to_data(a, b_, axes, x_log, y_log, turned), _MARK.get(pivot or kind, pivot or kind))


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
