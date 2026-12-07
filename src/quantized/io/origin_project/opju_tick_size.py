"""The size of a layer's tick numbers, in points of Origin's page (F-871).

**Where.** After a graph layer's header its axis records are twelve packed ``80 <clen> <tokens>``
blocks that expand to 519 bytes (``opju_blocks.rle_expand``, the same blocks ``opju_stat_labels``
reads): per axis ``1200``, ``1200``, a SIDE record, an axis record, a SIDE record, an axis record,
X axis first. A side record is the one for the bottom (X) or left (Y) labels, then the top or
right ones. Its byte 21 is the tick-label font size in points of the page: 28 on every layer whose
axis titles are 36 pt (BET Graph5, the XRD / Raman / UV-Vis pages), 14 on the layers whose titles
are 16 pt, and a default of 14 or 18 on a side that shows no labels. The unit is the same as a text
object's (F-471): Origin's own 1200 px exports show a digit of the bottom axis as ``size`` x 0.716
of a line of that many points (measured, F-871).

**What is read.** The bottom (X) labels' size when the layer holds exactly the 2D shape (twelve
axis records) and the value is a plausible size (4 to 200). The left (Y) and right (Y2) sides'
sizes are read the same way (F-881: records 8 and 10), each only when it differs from the size
before it (``tick`` -> ``tick_y`` -> ``tick_y2``), so a page whose Y numbers match its X numbers
states one size. A layer that hides its Y tick numbers keeps a size there that nothing draws
(XRD pages store 36 on the left against 28 on the bottom); the export draws no numbers there, so
the stored size is harmless. 60 of 346 corpus layers state a left size other than the bottom's.

Pure library: bytes in, a number out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_stat_labels import _AXIS_HEAD, _AXIS_LEN, _SIDE_ID

__all__ = ["layer_tick_pt", "with_tick_pt"]

_RECORDS = 12  # a 2D layer: X (1200, 1200, side, axis, side, axis), then the same for Y
_BOTTOM_SIDE = 2
_LEFT_SIDE = 8  # the Y axis's first side record (its labels on the left)
_RIGHT_SIDE = 10  # ... and its second (the right labels, Y2)
_MIN_PT, _MAX_PT = 4, 200


def layer_tick_pt(b: bytes, start: int, end: int) -> dict[str, dict[str, int]]:
    """``{"text_pt": {"tick": n, "tick_y": n, "tick_y2": n}}`` (the last two only when they differ)
    for the layer window ``b[start:end)``, or ``{}``.

    Nothing is read for a window that does not hold exactly twelve axis records, a bottom side
    record that does not carry the side id (``f7 ff``) or a size outside 4 to 200."""
    recs: list[bytes] = []
    for m in _AXIS_HEAD.finditer(b, start, end):
        e = rle_expand(b, m.start() + 2, m.group(1)[0], 4096)
        if e is not None and len(e) == _AXIS_LEN and e[6] == 0x0B:
            recs.append(e)
    if len(recs) != _RECORDS:
        return {}
    sizes: dict[str, int] = {}
    prev = 0
    for key, idx in (("tick", _BOTTOM_SIDE), ("tick_y", _LEFT_SIDE), ("tick_y2", _RIGHT_SIDE)):
        side = recs[idx]
        pt = side[21] | side[22] << 8
        if side[15:17] != _SIDE_ID or not _MIN_PT <= pt <= _MAX_PT:
            if key == "tick":
                return {}
            continue
        if key == "tick" or pt != prev:
            sizes[key] = pt
        prev = pt
    return {"text_pt": sizes}


def with_tick_pt(
    out: dict[str, dict[str, int]], tick: dict[str, dict[str, int]]
) -> dict[str, dict[str, int]]:
    """``out`` (a ``text_pt`` result) with the tick size added, only when the layer also decoded an
    axis title size: a layer with no title size is a page kind whose axis records were not shown to
    hold a tick size (statistics and pie pages state 60 or 150 there, 1,720 layers)."""
    sizes = out.get("text_pt", {})
    if not tick or not (sizes.get("x_title") or sizes.get("y_title")):
        return out
    return {"text_pt": {**sizes, **tick["text_pt"]}}
