"""A Legend whose whole box stands off the PAGE is not on Origin's page (F-1461).

``cleaned_data`` Graph6 / Graph9: the layer's one ``Legend`` object sits at attach 0, fractions
``a = 1.293`` of the frame's width (``left = 6615`` of a 6432-unit page, read back by Origin
itself: ``page_size_oracle``), so the whole 2018-unit box lies right of the page. Origin's own
picture of those pages shows no legend. The import carried ``legend_pos`` at x = 207 on a 0 to 160
axis, the screen could not place that and drew its default legend over the curves.

The box is the note's own (``opju_text_marks``: attach 0 reads as fractions of the layer's frame,
anchor 1 or 0 with a left ``halign`` is the TOP-LEFT corner, the header's page box is the size,
F-441, F-1150), so ``left = frame_left + a * frame_width`` and the box ends ``width`` further. It
is off the page when it ends before the page's left / top edge or starts at / past its right /
bottom edge. Only a corner anchor qualifies: a right- or centre-anchored point does not say where
the box starts. A legend that touches the page at all is untouched.

Pure library: a record and geometry in, a verdict out.
"""

from __future__ import annotations

import math

from quantized.io.origin_project.opju_text_marks import Geometry
from quantized.io.origin_project.opju_text_records import TextRecord

__all__ = ["legend_off_page"]


def legend_off_page(
    rec: TextRecord | None, geometry: Geometry | None, page: tuple[int, int] | None
) -> bool:
    """Whether the Legend record's whole box lies outside the page (module docstring)."""
    if rec is None or geometry is None or page is None or rec.hidden:
        return False
    if rec.attach != 0 or rec.rotation != 0:
        return False
    if not (rec.anchor == 1 or (rec.anchor == 0 and rec.halign == 0)):
        return False  # the field must be the top-left corner
    frame, size = geometry[3], rec.size
    if frame is None or size is None or not (math.isfinite(rec.a) and math.isfinite(rec.b)):
        return False
    width, height = frame[2] - frame[0], frame[3] - frame[1]
    if width <= 0 or height <= 0:
        return False
    left, top = frame[0] + rec.a * width, frame[1] + rec.b * height
    return (
        left >= page[0] or top >= page[1] or left + size[0] <= 0 or top + size[1] <= 0
    )
