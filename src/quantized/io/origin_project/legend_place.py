"""Where a legend that Origin draws ABOVE its layer's frame stands, and how many columns it has.

The legend object's box is in page units (``.opj``: the header's box; ``.opju``: the record's
corner and size). When the box's centre is above the frame's top edge, Origin draws the legend
over the plot and not in it (read back over COM and in Origin's own export of ``PNR.opj``
Graph27, Graph33). ``legend_above`` is then where the box stands along the frame's width: 0 =
its left edge on the frame's left, 1 = its right edge on the frame's right (a box beyond either
is kept within the frame, so nothing leaves the figure). The legend's text says its layout: the
entries of one line are the columns.

**Fail closed.** No box, no frame, a box off the page, or a centre inside ANY layer's frame (a
page-attached legend that stands in another panel) leaves the legend where it was placed before.
A legend beside or below the frame is not handled (the corpus has one left of its frame).

Pure library: dicts in, dicts out.
"""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.annotation_marks import frac_to_data
from quantized.io.origin_project.opju_text_marks import Geometry
from quantized.io.origin_project.opju_text_records import TextRecord

__all__ = ["above_at", "columns_of", "note_legend_place", "place_fields", "record_above"]

_ENTRY = re.compile(r"\\l\(")
_BREAK = re.compile(r"\r\n|[\r\n]")
_MAX_COLUMNS = 6  # ``PlotView.legendLook.columns``

Box = tuple[float, float, float, float]  # left, top, right, bottom


def columns_of(lines: Sequence[str]) -> int:
    """The most legend entries on one line of the legend's text (at least 1)."""
    most = max((len(_ENTRY.findall(t)) for line in lines for t in _BREAK.split(line)), default=1)
    return max(1, min(most, _MAX_COLUMNS))


def above_at(
    box: Box, frame: Sequence[float], others: Sequence[Sequence[float]] = ()
) -> float | None:
    """``legend_above`` of a legend box over ``frame``, or ``None`` when it is not above it."""
    left, top, right, bottom = frame[0], frame[1], frame[2], frame[3]
    cx, cy = (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0
    if right <= left or bottom <= top or cy >= top or box[1] < 0 or box[0] < 0:
        return None
    if any(f[0] <= cx <= f[2] and f[1] <= cy <= f[3] for f in others):
        return None
    room = (right - left) - (box[2] - box[0])
    if room <= 0:
        return 0.5  # as wide as the frame: centred over it
    return round(min(max((box[0] - left) / room, 0.0), 1.0), 4)


def record_above(
    rec: TextRecord | None, geometry: Geometry | None, page: tuple[int, int] | None
) -> tuple[float, float, float] | None:
    """``(legend_above, x, y)`` of a ``.opju`` Legend record above its layer's frame (``x, y``
    the box's top-left corner in data units), or ``None``: a record that is hidden, turned, not
    layer-attached, anchored elsewhere than its top-left corner, without a size, on a turned
    layer, or whose box leaves the page."""
    if rec is None or geometry is None or page is None or rec.size is None or rec.hidden:
        return None
    if rec.attach != 0 or rec.rotation != 0 or (len(geometry) > 4 and geometry[4]):
        return None
    if not (rec.anchor == 1 or (rec.anchor == 0 and rec.halign == 0)):
        return None
    axes, x_log, y_log, frame = geometry[:4]
    if frame is None or not (math.isfinite(rec.a) and math.isfinite(rec.b)):
        return None
    left = frame[0] + rec.a * (frame[2] - frame[0])
    top = frame[1] + rec.b * (frame[3] - frame[1])
    box = (left, top, left + rec.size[0], top + rec.size[1])
    if box[2] > page[0] * 1.003 or box[3] > page[1]:
        return None
    at = above_at(box, frame)
    if at is None:
        return None
    x, y = frac_to_data(rec.a, rec.b, *axes, x_log, y_log)
    return (at, x, y) if math.isfinite(x) and math.isfinite(y) else None


def place_fields(text: Any) -> dict[str, Any]:
    """The ``.opju`` figure fields of a ``FigureText``'s legend place; absent, not empty."""
    above, columns = text.legend_above, text.legend_columns
    return ({} if above is None else {"legend_above": above}) | (
        {"legend_columns": columns} if columns > 1 else {}
    )


def _quad(frame: Any) -> tuple[float, float, float, float] | None:
    if not isinstance(frame, dict):
        return None
    return frame["left"], frame["top"], frame["right"], frame["bottom"]


def note_legend_place(figs: list[dict[str, Any]]) -> None:
    """Set ``legend_above`` / ``legend_columns`` on the ``.opj`` layers of one window, and pop
    each one's private ``_legend_box``. Run before ``distribute_legend_layers`` (it reads the
    legend's raw lines)."""
    frames = [q for f in figs if (q := _quad(f.get("frame"))) is not None]
    for f in figs:
        box = f.pop("_legend_box", None)
        if box is None or f.get("legend_pos") is None:
            continue
        if (n := columns_of(f.get("_legend_raw") or ())) > 1:
            f["legend_columns"] = n
        frame = _quad(f.get("frame"))
        if frame is None:
            continue
        at = above_at(box, frame, [q for q in frames if q != frame])
        if at is not None:
            f["legend_above"] = at
