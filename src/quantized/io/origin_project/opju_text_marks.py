"""Where a framed 2026b note or legend is drawn, or why it is not (F-335 to F-339).

``opju_text_position`` decodes the record; this module decides, per object, whether the decoded
corner is proven enough to draw. A note drawn in the wrong place is a new wrong value, so every
condition the oracle did not confirm leaves the object unplaced (it stays a listed note, as before):

- attach mode 0 only (the object's corner as fractions of the layer's axis range). Mode 2 (data
  units) is not drawn: the field is the box's left edge on the ``Note`` objects of one file family
  (x = field + w / 2) and its centre on the ``Text`` stars of another (x = field), and no byte was
  found that tells which. Mode 1 (page fractions) needs a page size the layer window does not have;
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

from collections.abc import Sequence

from quantized.io.origin_project.annotation_marks import frac_to_data
from quantized.io.origin_project.opju_text_position import left_anchored, text_placement

__all__ = ["Geometry", "framed_position"]

# the layer's (x_from, x_to, y_from, y_to), its X and Y log flags, and its frame in page units
Geometry = tuple[tuple[float, float, float, float], bool, bool, Sequence[int] | None]

_MARGIN = 1.02  # the box may end this far past the frame (rounding of the stored size)
_MAX_LEGEND = 0.5  # widest legend box, as a fraction of the frame width


def framed_position(
    b: bytes, pos: int, name: str, legend: bool, geometry: Geometry | None
) -> tuple[float, float] | None:
    """The data coordinates ``(x, y)`` of the box's top-left corner, or ``None`` (see above)."""
    if geometry is None:
        return None
    axes, x_log, y_log, frame = geometry
    p = text_placement(b, pos, len(name))
    if p is None or p.attach != 0 or not left_anchored(p, legend) or p.size is None:
        return None
    if not legend and p.rotation != 0:
        return None
    if frame is None or axes[0] == axes[1] or axes[2] == axes[3]:
        return None
    width, height = frame[2] - frame[0], frame[3] - frame[1]
    if width <= 0 or height <= 0:
        return None
    if not (0.0 <= p.a <= 1.0 and 0.0 <= p.b <= 1.0):
        return None
    if p.a + p.size[0] / width > _MARGIN or p.b + p.size[1] / height > _MARGIN:
        return None
    if legend and p.size[0] / width > _MAX_LEGEND:
        return None
    return frac_to_data(p.a, p.b, *axes, x_log, y_log)
