"""How a curve LOOKS beyond its colour, width and shape: dash, open or solid symbols, symbol
opacity and a symbol colour that is not the line's (wave 46, ``curve-looks`` lane; ledger F-430
and the rows after it).

All of it sits in the same fixed curve record ``curve_style_color`` reads (the ``.opj`` anchor,
or the ``.opju`` token after ``opju_style_record``). Evidence per byte is the whole-corpus
read-back ``tools/plot_corpus/curve_style_oracle.py`` (``curve_style.json``, 14,125 plots) and
``curve_style_compare.py`` over it; nothing here is read from one file.

* **Offset 18 -- the line's dash** (Origin's ``PlotLineStyle``, LabTalk ``get %C -d``): 0 solid,
  1 dash, 2 dot, 3 dash dot, 4 dash dot dot, 5 short dash, 6 short dot, 7 short dash dot, 101 a
  custom list. The byte equals the read-back for 5,497 of 5,497 line plots matched by book, sheet
  and column: 3,469 in no group or heading one (179 dashed) and 2,028 group members (98 dashed). A
  group that steps its dash writes the stepped value into every member (Absorption-D3 ``Cu``: 0,
  1, 3, 4, 7, 0 in the records and in the read-back), so a ZERO is solid for a member too. It is
  STATED: a curve without a line style takes part in the app's automatic dash cycle.
* **Offset 24 -- the symbol interior** (``Symbol/Interior``): 0 solid, 3 hollow (no body) here;
  1 open and 2 dot centre depend on the fill colour and are completed by ``curve_style_symbol``
  (F-1800). Equal to the read-back for 1,580 of 1,580 plots with a shown symbol and a read-back
  of their own (0, 1, 2, 3, 8, 11). 4 to 11 are what a closed symbol shows inside (F-715).
* **Offsets 311-315 -- the symbol transparency**, one byte at 313 (``SymbolTransparency`` as
  ``round(255 * percent / 100)``: 51, 128, 179 and 242 read back as 20, 50, 70 and 95), valid
  only in the layout where byte 310 is the default ``0xff`` and its neighbours 311, 312, 314 and
  315 are zero. A restyled record (310 is not ``0xff``) keeps other data at 313 (4 plots whose
  read-back is 0, among them ``0xff`` and ``0x8c``).
* **Offset 302 -- the symbol FILL colour** and **306 -- the symbol EDGE colour**, **362 -- the
  line colour**. A line + symbol plot whose line colour differs from its symbol colour (20 of the
  287 ungrouped line + symbol plots with a read-back) is drawn with BOTH: the curve's own colour
  is the line colour and ``markerEdge`` the symbol's.

The app's own names are the keys (``SeriesStyle.line``, ``markerFill``, ``markerAlpha``,
``markerEdge``), so ``lib/originCurveText.ts`` passes them through.
"""

from __future__ import annotations

_DASH_OFF = 18
_INTERIOR_OFF = 24
_ALPHA_OFF = 313
_LINE_PLOT_BYTES = frozenset({0xC8, 0xCA})  # plot:=200 line, plot:=202 line + symbol
_STYLE_BYTE_OFF = 76
_TERM_OFF = 310
_CONNECT_OFF = 17
SPLINE_CONNECT = 9

# Origin's ``PlotLineStyle`` onto the app's line kinds (F-710): all seven are proven by the wave 52
# specimens (``docs/origin_re/specimens_w52.md`` section 5: Origin draws eight kinds, 0 to 7, and
# the five newer ones are the app's ``dashdot`` .. ``shortdashdot``). Dash (1) and dot (2) are the
# app's ``dashed`` / ``dotted`` by name only: their lengths are not Origin's, so the frontend
# draws an imported one with Origin's own lengths at the curve's width (``originCurveText``). 101
# (a custom list) is not decoded and stays absent (solid).
DASH_STYLE = {
    0: "solid",
    1: "dashed",
    2: "dotted",
    3: "dashdot",
    4: "dashdotdot",
    5: "shortdash",
    6: "shortdot",
    7: "shortdashdot",
}
INTERIOR_FILL = {0: "solid", 3: "hollow"}  # 1 and 2: ``curve_style_symbol`` (the fill decides)
# What a closed symbol shows inside (F-715), from Origin's own contact sheet of the interiors
# (``specimens_w52.md`` section 2, ``interiors/sheet_interiors.png``): 4 divided in four by a plus,
# 5 crossed by an X, 6 one line across, 7 one line up and down, 8 the top half in the edge colour
# and the bottom half in the fill colour, 9 the left half fill and the right edge, 10 the top half
# fill and the bottom edge, 11 the left half edge and the right fill. The app names the half that
# is the fill colour.
INTERIOR_INSIDE = {
    4: "plus",
    5: "cross",
    6: "hline",
    7: "vline",
    8: "halfbottom",
    9: "halfleft",
    10: "halftop",
    11: "halfright",
}
# Record byte 6 of a plot that is a MEMBER of a group (``curve_style_color._GROUP_ROLES``: 0x19 is
# pixel-verified, 0x10 / 0x11 are what newer files write). Its shape 0 is the group's (F-431).
MEMBER_ROLES = frozenset({0x10, 0x11, 0x19})


def line_style(record: bytes) -> str | None:
    """The app's line kind (``DASH_STYLE``) the dash byte of a line plot says; ``None``
    where nothing is proven: a custom list, a short record or a plot with no line."""
    if len(record) <= _STYLE_BYTE_OFF or record[_STYLE_BYTE_OFF] not in _LINE_PLOT_BYTES:
        return None
    return DASH_STYLE.get(record[_DASH_OFF])


def is_spline(record: bytes) -> bool:
    """A line plot whose connect byte (17, ``get %C -l``) is 9, Origin's cubic ``Spline``: it
    draws the natural cubic spline through the points (F-451). 7, 8, 10 and 15 are other smooth
    connects (a Bezier-like one, a B-spline that misses the points, ...): not read."""
    return (
        len(record) > _STYLE_BYTE_OFF
        and record[_STYLE_BYTE_OFF] in _LINE_PLOT_BYTES
        and record[_CONNECT_OFF] == SPLINE_CONNECT
    )


def marker_fill(record: bytes) -> str | None:
    """``"solid"`` (interior 0) or ``"hollow"`` (3: no body); ``None`` for any other value."""
    if len(record) <= _INTERIOR_OFF:
        return None
    return INTERIOR_FILL.get(record[_INTERIOR_OFF])


# The symbol kinds (byte 23) that have an inside the app draws: the closed shapes it names (square,
# circle, triangles, diamond, hexagon, star, pentagon; 44 and 100 are squares). Not the sphere (20:
# Origin's shading ignores the interior and the colours), not an open shape, and not kind 0 (a group
# member takes the group's shape, which is not read here).
_INSIDE_KINDS = frozenset({1, 2, 3, 4, 5, 15, 16, 17, 18, 19, 44, 100})
_KIND_OFF = 23


def marker_inside(record: bytes) -> str | None:
    """``markerInterior`` from the interior byte (4 to 11, F-715) of a closed shape."""
    if len(record) <= _INTERIOR_OFF or record[_KIND_OFF] not in _INSIDE_KINDS:
        return None
    return INTERIOR_INSIDE.get(record[_INTERIOR_OFF])


def marker_alpha(record: bytes) -> float | None:
    """The symbol fill's opacity (1 = opaque) where its byte is proven, else ``None``."""
    if len(record) <= _ALPHA_OFF + 2 or record[_TERM_OFF] != 0xFF:
        return None
    if record[311] or record[312] or record[314] or record[315]:
        return None
    t = record[_ALPHA_OFF]
    return round(1.0 - t / 255.0, 3) if 0 < t < 255 else None


def look_fields(record: bytes, *, symbols: bool, line: bool) -> dict[str, str | float]:
    """The look keys of one record: ``lineStyle`` (an explicit ``"solid"`` too) for a plot that
    draws a line (``line``), and ``connect: "spline"`` for a cubic-spline one; ``markerFill`` and
    ``markerAlpha`` for one that draws symbols."""
    out: dict[str, str | float] = {}
    if line and (dash := line_style(record)):
        out["lineStyle"] = dash
    if line and is_spline(record):
        out["connect"] = "spline"
    if symbols:
        if fill := marker_fill(record):
            out["markerFill"] = fill
        if inside := marker_inside(record):
            out["markerInterior"] = inside
        # an open, dot-centre or hollow symbol states no opacity (not proven for them); the sphere
        # (kind 20) ignores its interior, so its opacity is read as a solid symbol's
        inside = record[_INTERIOR_OFF] if len(record) > _INTERIOR_OFF else 0
        open_symbol = inside in (1, 2, 3) and record[_KIND_OFF] != 20
        if (alpha := marker_alpha(record)) is not None and not open_symbol:
            out["markerAlpha"] = alpha
    return out
