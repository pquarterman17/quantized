"""How a box plot LOOKS in its curve record: fill, border and fill transparency (F-861 to F-863).

A box (plot 206, plot-type byte ``0xCE``) is drawn from the SAME fixed 519-byte record every plot
has, and like a column its body is the FILL fields, not the line fields (``curve_style_bar``).
Origin-built specimens with ONE look changed (``box_fill_blue``, ``box_fill_red``,
``box_edge_red``, ``box_edge_width_3``, ``fill_transparency_50``; saved, unpacked, compared, and the
picture of each) put them at:

* **194** (dword): the box FILL colour (``Patterns/All/Fill/FillColor``; blue 30, 60, 220 stores
  ``0x01dc3c1e``), the teal of Origin's own default box is ``0x01999966``.
* **210** (dword): the box BORDER colour (``Patterns/All/Border/Color``; red stores ``0x011e1edc``,
  the default is palette index 0, black). The median, whisker and mean marker follow it while
  their own colour is automatic (``box_edge_red`` draws all four red).
* **208** (u16, 1/500 pt): the border width (500 = 1 pt, 1500 = 3 pt; specimen
  ``box_edge_width_3``), wire key ``boxEdgeWidth`` in points (F-887); a member states none, like
  the colour, and 0 says nothing.
* **286** (byte): the fill transparency, ``round(byte * 100 / 255)`` percent (128 is 50).

A colour dword is the one every colour field of the record is (``curve_style_bar.colour_of``):
``0x01BBGGRR`` direct RGB, a high byte of 0 a 0-based palette index, ``0xFFFFFFF7`` automatic,
anything else says nothing. A group member of the form ``0x19`` stores ZERO there (not black): its
colour comes from the group's list at draw time, so none is claimed. A member (role byte ``0x10``,
``0x11``, ``0x19``) states no border in the TREE: Origin's read-back of every member is its
group HEAD's, whatever is drawn. What is DRAWN is the record's own colour for a member of the
form ``0x10`` / ``0x11`` (F-956, correcting F-861): ``Boxplot_vegC``'s head stores palette 23
(dark grey) and its four members store 0 (black), and Origin's picture draws the head's box dark
grey and the members' boxes black. But a member that was never set stores 0 too, and Origin then
draws the HEAD's colour (specimens ``group_fill_head`` / ``control``: members store 0, every box
is drawn in the head's), so a member's ZERO, fill or border, is no colour: it is left out. A
``0x19`` member stores the head's colour and walks the group's list at draw time, so no border is
claimed for it. A record whose
byte 217 is not 0 holds a gradient, not a flat colour: none is claimed either.

The wire keys, only where proven: ``boxFill``, ``boxEdge`` (``#RRGGBB``), ``boxAlpha`` (1 = opaque),
``boxEdgeWidth`` (Origin points).
They are NOT ``color``: a box's ``color`` stays the symbol colour the X-Y reader gives it.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence

from quantized.io.origin_project.curve_style_bar import colour_of

__all__ = ["BOX_PLOT_BYTE", "box_fields"]

BOX_PLOT_BYTE = 0xCE  # plot 206
_FILL_OFF = 194
_BORDER_OFF = 210
_BORDER_WIDTH_OFF = 208
_WIDTH_PER_POINT = 500
_FILL_MODE_OFF = 217
_TRANSPARENCY_OFF = 286
_ROLE_OFF = 6
_LIST_MEMBER = 0x19
_MEMBERS = frozenset({0x10, 0x11, 0x19})  # a group member


def box_fields(record: bytes, palette: Sequence[str]) -> dict[str, str | float]:
    """``boxFill`` / ``boxEdge`` / ``boxAlpha`` / ``boxEdgeWidth`` of a box record, each only where
    the record states it; empty for a record that is no box or is too short."""
    if len(record) <= _TRANSPARENCY_OFF or record[76] != BOX_PLOT_BYTE:
        return {}
    out: dict[str, str | float] = {}
    role = record[_ROLE_OFF]
    for key, off in (("boxFill", _FILL_OFF), ("boxEdge", _BORDER_OFF)):
        field = struct.unpack_from("<I", record, off)[0]
        if key == "boxEdge" and role == _LIST_MEMBER:
            continue  # the group's list gives it, at draw time
        if role in _MEMBERS and field == 0:
            continue  # a member's zero is "not set" (the head's is drawn) or the list's black
        if key == "boxFill" and record[_FILL_MODE_OFF]:
            continue  # a gradient is not one colour
        if rgb := colour_of(field, palette):
            out[key] = rgb
    raw_width = struct.unpack_from("<H", record, _BORDER_WIDTH_OFF)[0]
    if raw_width and role not in _MEMBERS:
        out["boxEdgeWidth"] = raw_width / _WIDTH_PER_POINT
    if "boxFill" in out:
        out["boxAlpha"] = round(1.0 - round(record[_TRANSPARENCY_OFF] * 100 / 255) / 100, 2)
    return out
