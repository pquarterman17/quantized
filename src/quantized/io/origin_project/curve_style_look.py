"""How a curve LOOKS beyond its colour, width and shape: dash, open or solid symbols, symbol
opacity and a symbol colour that is not the line's (wave 46, ``curve-looks`` lane; ledger F-430
and the rows after it).

All of it sits in the same fixed curve record ``curve_style_color`` reads (the ``.opj`` anchor,
or the ``.opju`` token after ``opju_style_record``). Evidence per byte is the whole-corpus
read-back ``tools/plot_corpus/curve_style_oracle.py`` (``curve_style.json``, 14,125 plots) and
``curve_style_compare.py`` over it; nothing here is read from one file.

* **Offset 18 -- the line's dash** (Origin's ``PlotLineStyle``, LabTalk ``get %C -d``): 0 solid,
  1 dash, 2 dot, 3 dash dot, 4 dash dot dot, 5 short dash, 6 short dot, 7 short dash dot, 101 a
  custom list. The byte equals the read-back for 3,048 of 3,048 plots in no group (7 values, 186
  dashed). In a group the byte is the member's own explicit dash (every non-zero byte equals the
  read-back: 42 of 42), but a ZERO byte is "auto": a group whose dash increments writes 0 into
  every member and Origin then walks its line-style list (Absorption-D3 ``Cu``: members read back
  0, 1, 3, 4, 7, 0 from six records holding 0). A member's zero is therefore not
  read (``lineStyle`` stays absent, the app's solid); any other plot's zero is ``"solid"``.
* **Offset 24 -- the symbol interior** (``Symbol/Interior``): 0 solid, 1 open. Equal to the
  read-back for 617 of 617 plots with a shown symbol and a read-back. Other values (8 and 11:
  22 plots, 8 of them on a shape the app does not draw) are not mapped.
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

# Origin's ``PlotLineStyle`` onto the app's three line styles. Dash and short dash are dashed, dot
# and short dot dotted; the three dash-dot patterns are broken lines the app has no pattern for, so
# they are dashed (a broken line, never a wrong dot). 101 (a custom list) is not decoded.
# Census over the corpus: no two Origin dash values of one layer's same-colour, same-width curves
# fall onto one app style (``curve_style_compare.py`` prints the check), so three are enough.
DASH_STYLE = {
    1: "dashed",
    2: "dotted",
    3: "dashed",
    4: "dashed",
    5: "dashed",
    6: "dotted",
    7: "dashed",
}
INTERIOR_FILL = {0: "solid", 1: "hollow"}
# Record byte 6 of a plot that is a MEMBER of a group (``curve_style_color._GROUP_ROLES``: 0x19 is
# pixel-verified, 0x10 / 0x11 are what newer files write). A member's zero dash byte may be "auto".
MEMBER_ROLES = frozenset({0x10, 0x11, 0x19})
_ROLE_OFF = 6


def line_style(record: bytes) -> str | None:
    """``"dashed"`` / ``"dotted"`` for a line plot whose dash byte says so, ``"solid"`` for a zero
    byte of a plot that is not a group member, and ``None`` where nothing is proven: a member's zero
    (auto, see the module docstring), a custom list, a short record or a plot with no line."""
    if len(record) <= _STYLE_BYTE_OFF or record[_STYLE_BYTE_OFF] not in _LINE_PLOT_BYTES:
        return None
    dash = record[_DASH_OFF]
    if dash == 0:
        return None if record[_ROLE_OFF] in MEMBER_ROLES else "solid"
    return DASH_STYLE.get(dash)


def marker_fill(record: bytes) -> str | None:
    """``"solid"`` or ``"hollow"`` from the symbol interior byte; ``None`` for any other value."""
    if len(record) <= _INTERIOR_OFF:
        return None
    return INTERIOR_FILL.get(record[_INTERIOR_OFF])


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
    draws a line (``line``); ``markerFill`` and ``markerAlpha`` for one that draws symbols."""
    out: dict[str, str | float] = {}
    if line and (dash := line_style(record)):
        out["lineStyle"] = dash
    if symbols:
        if fill := marker_fill(record):
            out["markerFill"] = fill
        if (alpha := marker_alpha(record)) is not None and out.get("markerFill") != "hollow":
            out["markerAlpha"] = alpha
    return out
