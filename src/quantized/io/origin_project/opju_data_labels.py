"""Origin's per-plot DATA LABELS of a column / bar plot: what each record field says (F-1250 on).

Byte 372 bit ``0x10`` of the curve record is the switch (F-1235). The rest of the look stands at
fixed places of the unpacked 519-byte record, each proven by a one-setting specimen pair
(``bar_label_looks``: ``set %C -q<x>`` or the format-tree node, saved, the record diffed; nothing
else in the record moves) and judged against Origin's read-back on every labelled plot of four
projects (``tools/plot_corpus/bar_label_census.py``):

* byte 394 = the label FORM: ``-qm`` minus 1 (``1`` Y value, ``0`` X, ``2`` row number, ``3`` (X,Y),
  ``4`` a label column, ``5`` Y again in the specimen); only ``1`` and ``5`` are the Y value;
* byte 372, low three bits = the POSITION (``-qp`` minus 1; for a column / bar ``0`` centred on the
  bar, ``3`` outside the bar's end, the default; the others are unproven);
* byte 122 = the font size in points, plus ``0.5`` when bit ``0x04`` of byte 131 is set;
* the colour dword at 134 (palette index, ``0x01BBGGRR`` or ``0xFFFFFFF7`` automatic);
* u16 at 126 and 128 = the X and Y OFFSET in ``Label/XOffset`` and ``Label/YOffset`` units. One unit
  is 0.0133 of the label's font size (specimens: 26 / 52 / 104 units moved the text 21 / 41 / 82
  pixels at 14 pt, 40 and 160 at 7 and 28 pt). The X offset moves a column's label to the right and
  a horizontal bar's along the bar; the Y offset moves a column's along its bar and a horizontal
  bar's up;
* the NUMBER FORMAT string is not in the record: the packed object after it holds
  ``c0 11 05 <n> 00 01 00 <k> 80 <k+1> <text> 00`` (``k`` = text length + 1; ``01 00 01 81 01`` is
  the
  empty, automatic one). Origin writes ``#%`` for a percent label (``-16%`` of ``-0.16``).

The fields are read for column (203), stacked column (213) and bar (215) plots only, and only where
every field is one the specimens prove; a plot whose labels are on but not provable reads as
``{"refused": True}`` (fail closed: the app then draws NO label on that page, F-1270).

Pure library: bytes in, curve fields out.
"""

from __future__ import annotations

import re
import struct
from collections.abc import MutableMapping
from typing import Any

from quantized.io.origin_project.curve_style_bar import colour_of
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE

__all__ = ["apply_data_labels", "data_label_fields", "label_format_text"]

_BAR_TYPES = (203, 213, 215)
_FORM_OFF, _POS_OFF, _SIZE_OFF, _HALF_OFF = 394, 372, 122, 131
_COLOUR_OFF, _XOFF_OFF, _YOFF_OFF, _ROT_OFF = 134, 126, 128, 120
_Y_FORMS = (1, 5)
_POSITIONS = {0: "centre", 3: "end"}
_AUTO = 0xFFFFFFF7
_HEAD = re.compile(rb"\xc0\x11\x05[\x00-\xff]\x00\x01\x00([\x01-\x3f])", re.DOTALL)
_FORMATS = ("", "#%")  # the strings a specimen proves (``#%`` = percent: value x 100, no decimals)
_MAX_OFFSET = 1000


def label_format_text(b: bytes, start: int, end: int) -> str | None:
    """The number-format string of the label object found in ``b[start:end]``: ``""`` (automatic),
    its text, or ``None`` when none is found or it does not have the proven shape."""
    for m in _HEAD.finditer(b, start, end):
        k = m.group(1)[0]
        at = m.end()
        if k == 1:
            if b[at : at + 2] == b"\x81\x01":
                return ""
            continue
        if b[at] == 0x80 and b[at + 1] == k + 1 and b[at + 1 + k] == 0:
            text = b[at + 2 : at + 1 + k]
            if text.isascii():
                return text.decode("ascii")
    return None


def data_label_fields(record: bytes, fmt: str | None) -> dict[str, Any]:
    """``{"dataLabels": {...}}`` for a record with labels on whose every field is proven;
    ``{"dataLabels": {"refused": True}}`` for a bar plot with labels on that is not."""
    if len(record) < 519 or record[76] not in _BAR_TYPES or not record[_POS_OFF] & 0x10:
        return {}
    pos = _POSITIONS.get(record[_POS_OFF] & 7)
    colour = struct.unpack_from("<I", record, _COLOUR_OFF)[0]
    xoff = struct.unpack_from("<H", record, _XOFF_OFF)[0]
    yoff = struct.unpack_from("<H", record, _YOFF_OFF)[0]
    shade = colour_of(colour, ORIGIN_PALETTE)
    ok = (
        pos is not None
        and record[_FORM_OFF] in _Y_FORMS
        and record[_ROT_OFF] == 0
        and fmt in _FORMATS
        and (shade is not None or colour == _AUTO)
        and xoff <= _MAX_OFFSET
        and yoff <= _MAX_OFFSET
        and record[_SIZE_OFF] > 0
    )
    if not ok:
        return {"dataLabels": {"refused": True}}
    size = record[_SIZE_OFF] + (0.5 if record[_HALF_OFF] & 4 else 0.0)
    out: dict[str, Any] = {"what": "y", "position": pos, "size": size}
    out["color"] = shade if shade is not None else "auto"
    if fmt:
        out["format"] = fmt
    if xoff or yoff:
        out["offset"] = [xoff, yoff]
    return {"dataLabels": out}


def apply_data_labels(
    curve: MutableMapping[str, Any], record: bytes | None, b: bytes, start: int, end: int
) -> None:
    """Add ``dataLabels`` to ``curve`` from its record and the object after it ``b[start:end]``."""
    if record is None or len(record) < 519 or not record[_POS_OFF] & 0x10:
        return
    curve.update(data_label_fields(record, label_format_text(b, start, end)))
