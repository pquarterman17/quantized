"""How a column or bar plot LOOKS: its fill, border, pattern (wave 50, ``bar-looks`` lane; ledger
F-650 and the rows after it).

A column (plot 203), a stacked column (213) and a bar (215) are drawn from the SAME fixed curve
record every plot has (``opju_style_record``, the ``.opj`` anchor), but its line and symbol fields
mean nothing to them: Origin draws a bar's body from the fill fields. Read back for every such plot
of the corpus (``curve_style_oracle``: ``layer.plotN.color`` and the format tree's
``/Global/Border*`` and ``/Global/Pattern*`` leaves, 246 plots with a decoded curve) the places are:

* **194** (dword): the FILL colour. Equal to ``layer.plotN.color`` for 246 of 246 plots, a palette
  index read as 0-based on disk (``color`` reads it 1-based), so the three-colour page that Origin
  draws white, light grey, dark grey stores 17, 18 and 19.
* **198** (u16, 1/500 pt): the pattern line width (``FillWidth``, 246 of 246).
* **202** (dword): the pattern colour (``PatternColor``, 245 of 246; the miss is a group's own).
* **282** (u16): the bar CLUSTER width, ``(100 - Gap) * 50`` for the plot's ``Gap Between Bars (in
  %)`` (F-795): 4000 for Origin's default gap of 20, 5000 for touching bars. A group's value is its
  HEAD's record (the members keep the number they had when they were made); ``layer.plotN`` of a
  group reads the head's. **278** (i16) is ``-500 * Overlap`` (25000 for -50, 55536 = -10000 for 20)
  with a stray 20 on many records of overlap 0, so a record whose value is 500 or more away from 0
  has an overlap this module does not read, and its gap is not claimed either (the cluster is no
  longer one slot share).
* **206** (byte): the fill pattern (``FillStyle``); the read-back of a group is the head's, so a
  member that steps its pattern (0, 3, 6, 9 on ``Figure4``) reads 0 there and its own number here.
* **207** (byte): the border line style (``BorderStyle``, 246 of 246).
* **208** (u16, 1/500 pt): the border width (``BorderWidth``, 246 of 246).
* **210** (dword): the border colour (``BorderColor``, 237 of 246 equal; the 9 others are group
  members whose read-back is the head's, while the record holds the member's own colour).

A colour dword is the one every colour field of the record is: ``0x01BBGGRR`` a direct RGB, a high
byte of 0 a 0-based palette index, ``0xFFFFFFF7`` automatic and ``0xFFFFFFFC`` none. A colour taken
by POINT (one colour per category, ``RSOS_SC_BAR``) is ``0x00080065``; another high byte
(``0x20000100``, 2 plots) is not read. Whatever is not one of these says nothing: no colour is set,
never a guess.

An automatic pattern colour is Origin's own rule: it draws the pattern in the BORDER colour
(``mobilebandwidth`` ``Figure_1``: orange, teal and purple patterns whose records hold exactly those
colours as border and an automatic pattern colour). The wire keys carry what the record states;
the drawing applies that rule.

Only the BAR kinds read here; every other plot's line and symbol fields are not touched.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence

from quantized.io.origin_project.opju_bar_lightness import lightness_gradient

__all__ = ["BAR_PLOT_BYTES", "bar_fields", "colour_of", "pattern_name"]

BAR_PLOT_BYTES = frozenset({0xCB, 0xD5, 0xD7})  # plots 203 column, 213 stacked column, 215 bar
_FILL_OFF = 194
_PATTERN_WIDTH_OFF = 198
_TRANSPARENCY_OFF = 286  # byte: the fill's transparency, 0..255 for 0..100 % (F-659)
_PATTERN_COLOR_OFF = 202
_CLUSTER_OFF = 282  # u16: (100 - Gap) * 50, the cluster's share of its slot (F-795)
_OVERLAP_OFF = 278  # i32: -500 * Overlap (F-789; 100 is -50000, past an i16); a stray 20 at 0
_OVERLAP_UNIT = 500
_CLUSTER_MIN, _CLUSTER_MAX = 500, 5000  # 10 to 100 percent of the slot
_PATTERN_OFF = 206
_BORDER_STYLE_OFF = 207
_BORDER_WIDTH_OFF = 208
_BORDER_COLOR_OFF = 210
_AUTO = 0xFFFFFFF7
_FILL_MODE_OFF = 217  # nonzero: a fill that is not one solid colour (a gradient)
_DIRECTION_OFF = 200  # low 5 bits: the gradient's direction; bits 5-6: the shading mode's low bits
_ROLE_OFF = 6  # the plot's group role: 0x19 is a member whose colours follow the group's list
_LIST_MEMBER = 0x19
_NONE = 0xFFFFFFFC
_BY_POINTS = 0x00080065
_PALETTE_LEN = 24
_PT500_MAX = 50_000  # 100 pt: a plausibility ceiling, never a guess

# Origin's fill patterns, proven by the saved pictures of ``Figure4`` (a group of four columns that
# steps 0, 3, 6, 9: none, thin forward diagonal, thin backward diagonal, crosshatch). The numbers
# between come in threes of one family at three densities in Origin's gallery, but no picture
# separates them, so only the three shown are named; any other number is left to the plain fill.
_PATTERNS = {3: "forward", 6: "backward", 9: "cross"}


def pattern_name(number: int) -> str | None:
    """The hatch family of a pattern number, or ``None`` for a number no picture proves."""
    return _PATTERNS.get(number)


def colour_of(field: int, palette: Sequence[str]) -> str | None:
    """``#RRGGBB`` of an explicit colour dword (direct RGB, or a 0-based index into ``palette``)."""
    kind = field >> 24
    if kind == 1:
        return f"#{field & 0xFF:02X}{(field >> 8) & 0xFF:02X}{(field >> 16) & 0xFF:02X}"
    if kind == 0 and field != _BY_POINTS and field < min(_PALETTE_LEN, len(palette)):
        return palette[field]
    return None


def _pt(record: bytes, off: int) -> float | None:
    v = struct.unpack_from("<H", record, off)[0]
    return v / 500.0 if 0 < v <= _PT500_MAX else None


def bar_fields(record: bytes, palette: Sequence[str]) -> dict[str, str | float | bool]:
    """The look keys of a column / bar record: ``color`` (the fill), ``barFill: "none"`` for a
    fill of "none" and ``"gradient"`` for a fill that is not solid,
    ``barByPoint`` for a colour per point, ``barEdge`` (a colour, or ``"none"``),
    ``barEdgeWidth`` (pt), ``barPattern`` (the number) with ``barPatternColor`` where it is
    explicit and ``barPatternWidth`` (pt). Empty for a record that is no bar or is too short."""
    if len(record) < _BORDER_COLOR_OFF + 4 or record[76] not in BAR_PLOT_BYTES:
        return {}
    out: dict[str, str | float | bool] = {}
    fill = struct.unpack_from("<I", record, _FILL_OFF)[0]
    border = struct.unpack_from("<I", record, _BORDER_COLOR_OFF)[0]
    if record[_ROLE_OFF] == _LIST_MEMBER:
        # a member of the form Origin writes for a group that steps its colours takes its fill and
        # border from the group's list at draw time and stores ZERO there (not palette black):
        # ``column/clean``'s members 2 and 3 are green and purple in Origin's own picture
        fill = _AUTO if fill == 0 else fill
        border = _AUTO if border == 0 else border
    if record[_FILL_MODE_OFF]:
        # a fill mode other than solid (record byte 217, 2 on both plots of ``Fig2.a&b`` Graph1 and
        # Graph2, whose saved picture is a viridis ramp inside each bar): the stored colour is not
        # what Origin draws, so none is claimed (F-656)
        out["barFill"] = "gradient"
        if record[_FILL_MODE_OFF] == 2 and not record[_DIRECTION_OFF] & 0x60:
            # shading mode 4, a colour map: its direction (the ramp is the object after the record,
            # ``opju_bar_gradient``, which keeps the claim only when it reads the ramp; F-1360)
            out["barGradientDir"] = record[_DIRECTION_OFF] & 0x1F
    elif fill == _NONE:
        out["barFill"] = "none"
    elif fill == _BY_POINTS:
        out["barByPoint"] = True
    elif rgb := colour_of(fill, palette):
        out["color"] = rgb
        if light := lightness_gradient(record, rgb):
            # shading mode 1, a colour shaded by a lightness (F-1390): the same ``barGradient`` a
            # colour map is, its 256 colours computed here; the plain colour stays as the fallback
            out["barFill"] = "gradient"
            out["barGradient"] = light  # type: ignore[assignment]
    if border == _NONE:
        out["barEdge"] = "none"
    elif rgb := colour_of(border, palette):
        out["barEdge"] = rgb
    if (width := _pt(record, _BORDER_WIDTH_OFF)) is not None and out.get("barEdge") not in (
        None,
        "none",
    ):
        out["barEdgeWidth"] = width
    if len(record) > _TRANSPARENCY_OFF:
        # ``/Global/PatternTransparency`` is round(byte * 100 / 255): 246 of 246 plots (F-659)
        out["barAlpha"] = round(1.0 - round(record[_TRANSPARENCY_OFF] * 100 / 255) / 100, 2)
    cluster = struct.unpack_from("<H", record, _CLUSTER_OFF)[0]
    overlap = struct.unpack_from("<i", record, _OVERLAP_OFF)[0]
    if _CLUSTER_MIN <= cluster <= _CLUSTER_MAX and abs(overlap) < _OVERLAP_UNIT:
        out["barCluster"] = cluster / 50.0
    if record[_PATTERN_OFF] and pattern_name(record[_PATTERN_OFF]):
        out["barPattern"] = record[_PATTERN_OFF]
        if rgb := colour_of(struct.unpack_from("<I", record, _PATTERN_COLOR_OFF)[0], palette):
            out["barPatternColor"] = rgb
        if (pw := _pt(record, _PATTERN_WIDTH_OFF)) is not None:
            out["barPatternWidth"] = pw
    return out
