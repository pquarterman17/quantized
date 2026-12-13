"""The frame, fill and turn of a ``.opju`` note, from its unpacked record (F-1001 to F-1005).

Pure library: a ``TextRecord`` in, the keys of an annotation mark out. ``opju_text_marks`` decides
WHERE a note stands; this says how its box looks.

**The frame and fill** are fixed fields of the unpacked record, found by controlled specimens
(``tools/plot_corpus/note_arrow_specimens.py``: one property varied from a control, Origin's own
read-back as the oracle, ``note_arrow_judge.py`` for the bytes):

========  =======================================================================================
body 26   u32 fill colour, an ocolor (palette index in the low bytes, ``fc ff ff ff`` = none)
body 40   u16 frame line width in 1/500 pt (``N1.linewidth``; Origin's default 0.5 pt is 250)
body 42   u32 frame line colour, an ocolor (``fc ff ff ff`` = none; ``N1.bordercolor``)
head 111  u8 the fill's transparency in percent (``N1.transparency``)
========  =======================================================================================

A frame is DRAWN when its colour is a colour and its width is above 0: Origin reads ``showframe``
as 0 for a width of 0 (specimen ``frame/w0``), so the 24 notes of ``SOP_meas`` that store a
zero-width frame have none. A fill is drawn whenever its colour is a colour (``showframe`` reads 1
for a fill alone, but nothing is stroked).

**The turn.** ``body`` u16 at 2 is the rotation in tenths of a degree (F-441). Origin anchors the
turned note's BOUNDING BOX, not the text: for every ``anchor`` and every angle tried the anchor's
point of the rotated box is the stored point (specimens ``turn/*``: anchors 1 3 4 5 6 7 9 at 90, 180
and 270 degrees, 5 at 30, attach 0 and 2). A quarter turn therefore stands where a turn about one
corner of the unrotated box would put it: ``opju_text_marks`` names that corner. ``rot`` here is the
angle in degrees, counter-clockwise as Origin's ``rotate`` and the app's ``look.rot``.
"""

from __future__ import annotations

import struct
from typing import Any

from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, ocolor_to_rgb
from quantized.io.origin_project.opju_text_records import TextRecord, text_look

__all__ = ["frame_look", "note_look"]

_NONE = 0xFFFFFFFC
_FILL_AT, _WIDTH_AT, _COLOUR_AT = 26, 40, 42


def _rgb(field: int) -> str | None:
    """``"#RRGGBB"`` of an ocolor u32 stored on disk, ``None`` for none and for anything else."""
    kind = field >> 24
    if kind == 0:
        return ORIGIN_PALETTE[field] if field < len(ORIGIN_PALETTE) else None
    return ocolor_to_rgb(field) if kind == 1 else None


def frame_look(r: TextRecord) -> dict[str, Any]:
    """``{"frame": {...}}`` with ``stroke`` / ``fill`` / ``opacity`` and ``frame_pt`` (the line
    width in points) when the note has a drawn frame or fill, else ``{}`` (module docstring)."""
    if len(r.body) < _COLOUR_AT + 4:
        return {}
    fill = struct.unpack_from("<I", r.body, _FILL_AT)[0]
    width = struct.unpack_from("<H", r.body, _WIDTH_AT)[0] / 500.0
    line = struct.unpack_from("<I", r.body, _COLOUR_AT)[0]
    frame: dict[str, Any] = {}
    stroke = _rgb(line) if line != _NONE and width > 0 else None
    fill_rgb = _rgb(fill) if fill != _NONE else None
    if stroke is None and fill_rgb is None:
        return {}
    if stroke is not None:
        frame["stroke"] = stroke
    if fill_rgb is not None:
        frame["fill"] = fill_rgb
        if 0 < r.shade < 100:
            frame["opacity"] = round(1.0 - r.shade / 100.0, 2)
    out: dict[str, Any] = {"frame": frame}
    if stroke is not None:
        out["frame_pt"] = width
    return out


def note_look(r: TextRecord) -> dict[str, Any]:
    """Everything a mark says about how its note looks: ``text_look`` (font, colour), the frame
    and fill, and ``rot`` (degrees, counter-clockwise) for a turned note."""
    out = text_look(r) | frame_look(r)
    if r.rotation:
        out["rot"] = r.rotation / 10
    return out
