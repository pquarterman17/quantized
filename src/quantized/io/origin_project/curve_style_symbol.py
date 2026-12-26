"""What an OPEN symbol shows, the symbol's edge thickness, and a symbol colour that is not the
line's (lane origin-marks, ledger F-1800; the ``symbol_fill`` specimens of ``tools/plot_corpus``).

The interior byte (24, ``Symbol/Interior``) was read as 0 solid and 1 open, and an open symbol was
drawn with no fill at all; 2 and 3 said nothing, so such a plot drew SOLID symbols. Origin's own
pictures of one line + symbol plot, a thick blue line behind every symbol, one setting changed per
picture (Origin 2026b):

==========  ===================  ===========================================================
interior    fill colour (302)    what Origin draws
==========  ===================  ===========================================================
0 solid     any                  the body in the EDGE colour (a red or absent fill changes
                                 nothing); the edge thickness is not seen
1 open      automatic            a WHITE body that hides the line, outlined in the edge colour
1 open      none (-4)            no body: the line shows through
1 open      a colour             the body in that colour, outlined in the edge colour
2 dot       as 1                 the same as 1, with a small dot in the edge colour at its centre
3 hollow    any                  no body, whatever the fill colour says
==========  ===================  ===========================================================

So ``markerFill`` is ``"hollow"`` only where Origin draws no body, and a body of its own colour is
``"solid"`` with ``markerFillColor``. The dot is ``markerInterior`` ``"smalldot"`` (as wide as the
automatic edge, 8 % of the size: 10 by 7 pixels on a symbol of 107).

**The edge thickness** is byte 310 (``Symbol/EdgeWidth``): 255 automatic, else N percent of the
symbol's half size, drawn INSIDE the size (F-692, F-1539). The byte equals Origin's read-back for
1,567 of 1,567 plots with shown symbols (255, 25, 30, 35, 40, 50, 60); the older name of that byte,
"the restyled-record marker", was this field. ``markerEdgeWidth`` is ``size * N / 200`` points, for
a symbol whose edge is seen (not a solid one); N = 0 is Origin's one-pixel hairline, sent as
``HAIRLINE_PT``.

**The colours.** The line colour is the dword at 362 and the symbol's edge colour the one at 306 in
EVERY record with a read-back, the ones with an edge thickness of their own and the open ones too
(885 line + symbol plots: the line colour equals ``get %C -c`` and the edge colour the format tree
for all of them). So a line + symbol plot whose two colours are explicit and differ is drawn with
both whatever its interior. A SOLID symbol's body is its edge colour where its fill dword is
automatic or None (F-542); with a fill colour of its own nothing is claimed for the body, as before
(the specimen ``fill_red`` shows the fill is not drawn, but its edge and line colours were one).
A group member's edge colour stays the old reading (its read-back is the group's, F-434), and a
MEMBER whose record states an edge thickness is not split, as before: the one such group of the
corpus (129 plots of one page) steps its LINE colour through a list, which the record does not hold
(F-1023), so its line colour dword is the head's and not what Origin draws.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence

__all__ = ["HAIRLINE_PT", "symbol_look_fields"]

_KIND_OFF, _INTERIOR_OFF, _SIZE_OFF = 23, 24, 25
_FILL_OFF, _EDGE_WIDTH_OFF, _LINE_COLOR_OFF = 302, 310, 362
_AUTO, _NONE = 0xFFFFFFF7, 0xFFFFFFFC
_EDGE_AUTO = 255
_SPHERE = 20  # a shaded ball: Origin ignores its interior and colours (F-715)
_DOT_KINDS = frozenset({1, 2, 3, 4, 5, 15, 16, 17, 18, 19, 44, 100})  # closed shapes the app draws
_PT500_MAX = 50_000
_ROLE_OFF, _MEMBER_ROLES = 6, frozenset({0x10, 0x11, 0x19})  # ``curve_style_look.MEMBER_ROLES``
HAIRLINE_PT = 0.25  # what an edge thickness of 0 (one device pixel in Origin) is sent as
WHITE = "#FFFFFF"


def _rgb(field: int, palette: Sequence[str]) -> str | None:
    """An explicit ocolor (a 0-based palette index or ``0x01BBGGRR``) as ``#RRGGBB``."""
    kind = field >> 24
    if kind == 0:
        return palette[field] if field < len(palette) else None
    if kind == 1:
        return f"#{field & 0xFF:02X}{(field >> 8) & 0xFF:02X}{(field >> 16) & 0xFF:02X}"
    return None


def _body(record: bytes, palette: Sequence[str]) -> tuple[str, str | None]:
    """``(markerFill, markerFillColor)`` of an open or dot-centre symbol (the table above). A fill
    dword that is not one colour (a colour per point) draws no body, as before."""
    fill = int(struct.unpack_from("<I", record, _FILL_OFF)[0])
    if fill == _AUTO:
        return "solid", WHITE
    rgb = None if fill == _NONE else _rgb(fill, palette)
    return ("solid", rgb) if rgb else ("hollow", None)


def _edge_width(record: bytes) -> float | None:
    """The edge thickness in points of a symbol that states one (module docstring)."""
    n = record[_EDGE_WIDTH_OFF]
    size500 = int(struct.unpack_from("<H", record, _SIZE_OFF)[0])
    if n == _EDGE_AUTO or n > 100 or not 0 < size500 <= _PT500_MAX:
        return None
    return max(round(size500 / 500.0 * n / 200.0, 4), HAIRLINE_PT)


# glyphs that are only a stroke: with no edge they would not show at all
_STROKE_ONLY = frozenset({"plus", "cross", "star", "hbar", "vbar"})


def symbol_look_fields(
    record: bytes, out: dict[str, str | float], palette: Sequence[str]
) -> None:
    """Complete the look of a plot that DRAWS symbols, in place: ``out`` holds what
    ``curve_style_color.style_fields`` read so far (``style``, ``color`` = the symbol colour,
    ``markerFill`` for interior 0 and 3 from ``curve_style_look``)."""
    if len(record) < _LINE_COLOR_OFF + 4:
        return
    interior, kind = record[_INTERIOR_OFF], record[_KIND_OFF]
    if kind == _SPHERE:
        if interior in (1, 2, 3):
            out["markerFill"] = "solid"
    elif interior in (1, 2):
        fill, colour = _body(record, palette)
        out["markerFill"] = fill
        if colour:
            out["markerFillColor"] = colour
        if interior == 2 and kind in _DOT_KINDS:
            out["markerInterior"] = "smalldot"
    seen = out.get("markerFill") == "hollow" or "markerFillColor" in out or "markerInterior" in out
    if seen and kind != _SPHERE and (width := _edge_width(record)) is not None:
        out["markerEdgeWidth"] = width
    if "markerAlpha" in out and not seen and out.get("symbol") not in _STROKE_ONLY:
        out["markerEdgeWidth"] = 0.0  # the whole symbol is see-through: no opaque edge (F-1612)
    sym = out.get("color")
    if out.get("style") != "line_symbol" or not isinstance(sym, str):
        return
    if record[_EDGE_WIDTH_OFF] != _EDGE_AUTO and record[_ROLE_OFF] in _MEMBER_ROLES:
        return  # a member of a group that may step its line colour: not split (module docstring)
    line = _rgb(int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0]), palette)
    if line and line != sym:
        out["color"] = line
        out["markerEdge"] = sym
        dword = int(struct.unpack_from("<I", record, _FILL_OFF)[0])
        if out.get("markerFill") == "solid" and "markerFillColor" not in out:
            if dword in (_AUTO, _NONE):
                out["markerFillColor"] = sym  # a solid body is the edge colour (F-542)
