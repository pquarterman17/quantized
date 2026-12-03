"""Where a framed 2026b note or legend is drawn, or why it is not (F-335 to F-339).

``opju_text_position`` decodes the record; this module decides, per object, whether the decoded
corner is proven enough to draw. A note drawn in the wrong place is a new wrong value, so every
condition the oracle did not confirm leaves the object unplaced (it stays a listed note, as before):

- attach mode 0 (the corner as fractions of the layer's axis range), mode 1 (fractions of the PAGE,
  taken through the page size and the layer's frame, F-358) and mode 2 (the corner in DATA units,
  F-360). A note of mode 1 or 2 is drawn only when Origin's own ``anchor`` is 1, top-left (the
  field is the corner): the anchor byte of F-337 is the same ``68`` for anchors 1, 4 and 6, and
  the stars of one file family (anchor 4 / 6) sit at the CENTRE of their box. A page note that
  lies outside the layer's frame is not drawn: a layer window cannot show it;
- the anchor byte says the field names the box's LEFT edge (``left_anchored``): a right-anchored
  legend or a centre-anchored note would be drawn shifted by half its width;
- a note must have a decoded box size and a recognised rotation of 0; a rotated note is not drawn
  (the box size is the unrotated text, so it cannot place a rotated one). A legend must have a size;
- the corner must lie inside the layer's frame (0 to 1 on both axes) and the box must end inside it
  (a legend at the default ``0.99, 0.01`` would hang off the right edge): an object outside the
  frame is not drawn;
- a note whose Origin ``anchor`` is 4 (the field is the top-centre of the box) or 6 (the
  bottom-centre),
  attached to the axes or to the data, is drawn centred on the point (``framed_mark``, F-365): the
  ``***`` of a significance plot. Anchor 0 and 3 are not drawn: anchor 0 names the corner or the
  centre by a ``halign`` the file bytes do not give (F-365);
- a page note that no frame holds is not drawn by a layer; ``page_candidate`` (F-366) hands it to
  the page pass (``opju_page_notes``), which pins it to the nearest panel;
- a legend box wider than half the frame is not drawn: its stored width is not the drawn width there
  (the one oracle legend that fell left of its corner, 0.031 of the axis, was 0.61 of the frame
  wide).

Pure library: bytes in, data coordinates out.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

from quantized.io.origin_project.annotation_marks import frac_to_data
from quantized.io.origin_project.opju_text_position import left_anchored, text_placement

__all__ = ["Geometry", "framed_mark", "framed_position", "page_candidate"]

# the layer's (x_from, x_to, y_from, y_to), its X and Y log flags, and its frame in page units
Geometry = tuple[tuple[float, float, float, float], bool, bool, Sequence[int] | None]

_MARGIN = 1.02  # the box may end this far past the frame (rounding of the stored size)
_MAX_LEGEND = 0.5  # widest legend box, as a fraction of the frame width
_CENTRED = {4: "tc", 6: "bc"}  # Origin anchor -> which point of the box the field is (F-360)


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


def _place(
    b: bytes,
    pos: int,
    name: str,
    legend: bool,
    geometry: Geometry | None,
    page: tuple[int, int] | None,
) -> tuple[float, float, str] | None:
    """``(x, y, anchor)``: the data point the position field names and which point of the box it is
    (``tl`` the top-left corner, ``tc`` the top-centre, ``bc`` the bottom-centre), or ``None``."""
    if geometry is None:
        return None
    axes, x_log, y_log, frame = geometry
    p = text_placement(b, pos, len(name))
    if p is None or p.size is None:
        return None
    if p.attach == 0 and not left_anchored(p, legend):
        return None
    if not legend and p.rotation != 0:
        return None
    if frame is None or axes[0] == axes[1] or axes[2] == axes[3]:
        return None
    width, height = frame[2] - frame[0], frame[3] - frame[1]
    if width <= 0 or height <= 0:
        return None
    size = p.size
    # F-365: anchor 4 / 6 (the field is the top / bottom CENTRE of the box) of a note on the
    # axes or to the data. Anchor 1 is the corner. A page-attached note is never centred here.
    kind = "tl"
    if not legend and p.attach in (0, 2) and p.origin_anchor in _CENTRED:
        kind = _CENTRED[p.origin_anchor]
    if p.attach in (1, 2):
        a = b_ = 0.0
        if legend or (kind == "tl" and p.corner is not True):
            return None
        if p.attach == 1:
            # page fractions -> page units -> fractions of this layer's frame
            if page is None or not (0.0 <= p.a <= 1.0 and 0.0 <= p.b <= 1.0):
                return None
            a = (p.a * page[0] - frame[0]) / width
            b_ = (p.b * page[1] - frame[1]) / height
        else:
            fa, fb = _data_fractions(p.a, p.b, axes, x_log, y_log)
            if fa is None or fb is None:
                return None
            a, b_ = fa, fb
        p = p._replace(attach=0, a=a, b=b_)
    if not (0.0 <= p.a <= 1.0 and 0.0 <= p.b <= 1.0):
        return None
    wf, hf = size[0] / width, size[1] / height
    x0, x1 = (p.a, p.a + wf) if kind == "tl" else (p.a - wf / 2, p.a + wf / 2)
    y0, y1 = (p.b - hf, p.b) if kind == "bc" else (p.b, p.b + hf)
    if min(x0, y0) < 1 - _MARGIN or max(x1, y1) > _MARGIN:
        return None
    if legend and size[0] / width > _MAX_LEGEND:
        return None
    return (*frac_to_data(p.a, p.b, *axes, x_log, y_log), kind)


def framed_position(
    b: bytes,
    pos: int,
    name: str,
    legend: bool,
    geometry: Geometry | None,
    page: tuple[int, int] | None = None,
) -> tuple[float, float] | None:
    """The data coordinates ``(x, y)`` of the box's top-left corner, or ``None`` (see above).

    ``page`` is the page's ``(width, height)`` in page units: with it a note attached to the PAGE
    (mode 1) whose corner and box lie inside this layer's frame is placed like a mode-0 note
    (F-358). A note attached to the data (mode 2) is placed when its anchor is top-left (F-360).
    A page note outside the frame, or on a page without a size, is not drawn. A note whose
    anchor is a centre (``framed_mark``) is not a corner and returns ``None`` here.
    """
    placed = _place(b, pos, name, legend, geometry, page)
    return (placed[0], placed[1]) if placed is not None and placed[2] == "tl" else None


def framed_mark(
    b: bytes,
    pos: int,
    name: str,
    geometry: Geometry | None,
    page: tuple[int, int] | None = None,
) -> tuple[float, float, str] | None:
    """A text note's ``(x, y, anchor)``: ``framed_position`` plus the centred anchors (F-365)."""
    return _place(b, pos, name, False, geometry, page)


def page_candidate(
    b: bytes, pos: int, name: str, page: tuple[int, int] | None
) -> dict[str, float] | None:
    """A note Origin pins to the PAGE whose corner is proven but which no layer frame holds
    (F-366): ``{"x", "y"}`` the box's top-left as page fractions and ``{"w", "h"}`` its box in
    page units. The proof is F-358 and F-360 (``left / width``, ``top / height`` of the page,
    anchor top-left, on all 261 oracle objects); a rotated note, a note without a box size or
    on a page without a size, or a box that leaves the page, is not one. Which panel it belongs
    to is decided over the whole page (``opju_page_notes``)."""
    p = text_placement(b, pos, len(name))
    if p is None or p.attach != 1 or p.corner is not True or p.size is None or p.rotation != 0:
        return None
    if page is None or not (0.0 <= p.a <= 1.0 and 0.0 <= p.b <= 1.0):
        return None
    w, h = p.size
    if p.a + w / page[0] > _MARGIN or p.b + h / page[1] > _MARGIN:
        return None
    return {"x": p.a, "y": p.b, "w": float(w), "h": float(h)}
