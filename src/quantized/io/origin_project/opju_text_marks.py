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

__all__ = ["Geometry", "framed_position"]

# the layer's (x_from, x_to, y_from, y_to), its X and Y log flags, and its frame in page units
Geometry = tuple[tuple[float, float, float, float], bool, bool, Sequence[int] | None]

_MARGIN = 1.02  # the box may end this far past the frame (rounding of the stored size)
_MAX_LEGEND = 0.5  # widest legend box, as a fraction of the frame width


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
    A page note outside the frame, or on a page without a size, is not drawn.
    """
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
    if p.attach in (1, 2):
        a = b_ = 0.0
        if legend or p.corner is not True:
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
    if p.a + size[0] / width > _MARGIN or p.b + size[1] / height > _MARGIN:
        return None
    if legend and size[0] / width > _MAX_LEGEND:
        return None
    return frac_to_data(p.a, p.b, *axes, x_log, y_log)
