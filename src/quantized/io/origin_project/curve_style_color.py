"""Per-curve visual style (color / symbol kind / plot type) for Origin
graph curves -- shared by BOTH containers (solved 2026-07-06 against the
4-stem ``curve_style.json`` oracle: ``hc2convert`` (.opj), ``Hc2 data``,
``RockingCurve``, ``UnpolPlots`` (.opju)).

**The key structural fact.** The ``.opj`` (CPYA) curve-anchor record (the
519/515-byte block ``opj_curves.py`` reads the column id from) and the
``.opju`` (CPYUA) curve token are the SAME fixed-layout record: CPYUA stores
it as a sparse serialization that elides zero runs. The grammar (derived by
aligning ``hc2convert.opj`` against ``Hc2 data.opju`` -- the same project in
both containers -- and validated byte-exact through record offset 310+):

```
<tag 0x80..0xbf> <len:u8> <payload:len>   skip (tag-0x80)+3 zero bytes, then
                                          write len literal bytes
<0xc0..0xc3> <rep:1>                      write (tag-0xc0)+3 copies of rep
                                          (the same count law the axis-record
                                          RLE uses: c2=5, c3=6)
<len 0x01..0x7f> <payload:len>            bare literal continuation
```

Reconstructing the record from the token's own ``80 01/03 <id>`` chunk
(position 1 before it; the id lands at offset 4, exactly the ``.opj``
anchor's layout) reproduces the ``.opj`` record byte-for-byte, and the
stream always completes the record to exactly 519 bytes (chained zero-len
skip chunks, e.g. ``9a 00``, pad the tail) before the DataPlot body object
(``58 80 09 98 03 40 b3``) begins.

**Style fields inside the record** (same offsets in both containers;
landmark constants at 370/378/386/394/404/420/440/448/456/472/480/488
verified at identical offsets for both the 519- and 515-byte ``.opj``
variants -- the 4-byte size difference sits past offset 492):

* offset 23 -- **symbol kind** (Origin's symbol-gallery index; 0 = none).
  Oracle-verified 49/49 (.opj) + 43/43 (.opju).
* offset 76 -- the **plot-type byte** (``0xc8`` line / ``0xc9``
  scatter -- the very byte ``opju_codec.curve_plot_style``'s
  ``8f 01 <style> 83`` tag writes: that tag is this record's sparse chunk
  for offset 76). ``0xca`` is line + symbol: OriginLab's official ``plotxy``
  reference maps plot ids 200/201/202 to line/scatter/line+symbol, matching
  these bytes exactly. ``0xe7``/``0xe9`` (PNR corpus) remain unmapped --
  omitted, never guessed.
* offsets 302-305 -- the symbol **fill** colour: ``0xFFFFFFF7`` "auto" on
  most records, ``0xFFFFFFFC`` on restyled symbols, an explicit ocolor on
  e.g. bubble plots (2026-11-20, ``_color_fields_aligned``).
* offsets 306-309 -- the **symbol color** (ocolor u32 LE). Byte 310 is
  ``0xff`` by default and 25-60 on restyled symbols (Hc2's Book2/Book3
  scatters, hc2convert's 24 ``0x1e`` anchors): read through when the fill
  field is a sentinel, see ``_color_fields_aligned`` and
  ``docs/origin_re/curve_colors.md``.
* offsets 362-365 -- the **line color** (ocolor u32 LE, no terminator).

The plot's *effective* color (what the oracle's COM capture reports) is the
symbol color when symbol kind > 0, else the line color -- verified 48/49 on
``hc2convert`` reachable plots (the 49th is the palette case below) and
39/43 on the ``.opju`` stems (the other 4 are honestly auto-on-disk: error-
bar curves whose oracle reports the inherited effective black).

**On-disk ocolor encoding** (the low-level u32; three cases):

* high byte ``0x01`` -- direct RGB, COLORREF byte order: ``0x01BBGGRR``.
  Verified: every one of the oracle's 96 type-1 plots decodes to its
  ``color_rgb`` under this model.
* high byte ``0x00`` -- a **0-based** index into Origin's classic 24-color
  palette. The oracle/LabTalk convention is 1-based (``1`` = black); disk
  stores ``index-1`` (verified: hc2convert Graph2's black plot stores 0
  where the oracle says 1; UnpolPlots' orange line stores 0x0e where the
  oracle says 0x0f). :func:`raw_color` returns the ORACLE (1-based) form so
  callers and tests compare against the oracle int directly.
* ``0xFFFFFFF7`` -- "auto/increment" (Origin assigns by plot order). The
  oracle reports the *effective* resolved color (e.g. ``-4`` or an
  inherited black); that resolution is Origin-side state we cannot decode,
  so auto yields ``None`` -- the frontend palette default stands.

**Line width + symbol size (SOLVED 2026-07-06, 92/92 oracle-exact both
containers):**

* offset 21 -- **line width** u16 LE, in units of 1/500 pt (``1500`` = 3.0pt,
  ``250`` = 0.5pt).
* offset 25 -- **symbol size** u16 LE, same 1/500-pt units (``4500`` = 9pt).

Both store the value LabTalk itself reports: when the user resizes a graph
window Origin *bakes* the rescale into these stored values (``795`` = 1.59pt
shown as "1.6"), so there is NO separate print-factor field to decode -- the
2026-07-05 "layer print factor" model (§13.2 #1's old blocker) was an
artifact of reading two CONSTANT fields (the DataPlot-body 213-236 triple
and record offset 282, both fixed boilerplate corpus-wide) and mistaking
oracle/constant ratios for a scale. Exhaustive per-offset search across all
31 width-varying oracle plots isolated offsets 21/25 as the only fields
that group plots exactly by width/size.

See ``tests/test_io_origin_curve_style.py`` for the synthetic + oracle
verification suite.
"""

from __future__ import annotations

import struct

from quantized.io.origin_project.curve_style_look import MEMBER_ROLES, look_fields
from quantized.io.origin_project.curve_style_offset import offset_fields
from quantized.io.origin_project.opju_style_stream import opju_style_record

__all__ = [
    "ORIGIN_PALETTE",
    "SYSTEM_COLOR_LIST",
    "apply_increment_colors",
    "ocolor_to_rgb",
    "opju_style_record",
    "raw_color",
    "style_fields",
]

_RECORD_LEN = 519  # the .opj curve-anchor record length (515 variant differs past 492)
_AUTO = 0xFFFFFFF7  # the on-disk "auto/increment" color sentinel (-9 as i32)
_SYMBOL_COLOR_OFF = 306
_COLOR_TERM_OFF = 310
_LINE_COLOR_OFF = 362
_SYMBOL_KIND_OFF = 23
_STYLE_BYTE_OFF = 76
_LINE_WIDTH_OFF = 21  # u16 LE, 1/500 pt (see module docstring)
_SYMBOL_SIZE_OFF = 25  # u16 LE, 1/500 pt
_PT500_MAX = 50_000  # plausibility ceiling: 100 pt — reject junk, never guess

# Origin's classic 24-color list (LabTalk ``color()`` indices 1-24, here
# 0-indexed 0-23): black, red, green, blue, cyan, magenta, yellow, dark
# yellow, navy, purple, wine, olive, dark cyan, royal, orange, violet, pink,
# white, light gray, gray, light yellow, light cyan, light magenta, dark
# gray. Ported verbatim from Origin's documented default color list -- the
# calibrated values are intentional, do not "fix".
ORIGIN_PALETTE: tuple[str, ...] = (
    "#000000",  # 1  black
    "#FF0000",  # 2  red
    "#00FF00",  # 3  green
    "#0000FF",  # 4  blue
    "#00FFFF",  # 5  cyan
    "#FF00FF",  # 6  magenta
    "#FFFF00",  # 7  yellow
    "#808000",  # 8  dark yellow
    "#000080",  # 9  navy
    "#800080",  # 10 purple
    "#800000",  # 11 wine
    "#008000",  # 12 olive
    "#008080",  # 13 dark cyan
    "#0000A0",  # 14 royal
    "#FF8000",  # 15 orange
    "#8000FF",  # 16 violet
    "#FF0080",  # 17 pink
    "#FFFFFF",  # 18 white
    "#C0C0C0",  # 19 light gray
    "#808080",  # 20 gray
    "#FFFF80",  # 21 light yellow
    "#80FFFF",  # 22 light cyan
    "#FF80FF",  # 23 light magenta
    "#404040",  # 24 dark gray
)

# Origin's symbol-gallery indices (LabTalk ``set -k``): 1 square, 2 circle,
# 3 up-triangle, 4 down-triangle, 5 diamond, 6 cross(+), 7 cross(x),
# 8 star. Indices 1-3 are oracle-verified; 4-8 port the documented gallery
# order. Names match the frontend MarkerShape union so they pass through.
_SYMBOL_SHAPES = {
    1: "square",
    2: "circle",
    3: "triangle",
    4: "downtriangle",
    5: "diamond",
    6: "plus",
    7: "cross",
    8: "star",
}

# Same byte table opju_codec._STYLE_BYTES validated (fig_pairs oracle).
# 0xca = Origin plot:=202, officially documented as line + symbol:
# https://docs.originlab.com/x-function/ref/plotxy/
# 0xe7/0xe9 remain unmapped -- never guessed.
_CONNECT_STYLE = {0xC8: "line", 0xC9: "scatter", 0xCA: "line_symbol"}
_LINE_SYMBOL_BYTE = 0xCA

# ── auto/increment colours (2026-07-06, §13.2 #2) ────────────────────────────
#
# A curve whose colour field holds the EXACT u32 ``0x81010151`` is an
# "increment placeholder": Origin resolves it at render time by walking its
# active colour list. Pinned by-construction (style_group/style_ungrouped/
# style_group12 specimens, generate_specimens_style.py) with a RENDER-PIXEL
# oracle (expGraph PNG, sampled line colours — the COM ``layer.plotN.color``
# property reports only the group-level colour, so pixels are the only
# per-member ground truth):
#
# * record byte 6 carries the plot's group role: ``0x09`` standalone,
#   ``0x29`` group head, ``0x19`` group member (byte-diff of the grouped vs
#   ungrouped specimens, otherwise identical records).
# * a GROUPED placeholder takes SYSTEM_COLOR_LIST[k], k = index within its
#   group (verified for k=0..11, twelve distinct colours, no wrap);
# * an UNGROUPED placeholder always renders the list's FIRST colour.
#
# SYSTEM_COLOR_LIST is Origin's default "System Color List" (2018+); the 12
# entries below are the pixel-verified ones. A project using a CUSTOM colour
# list is Origin-side state we cannot see — any 0x81-typed value OTHER than
# the observed 0x81010151 payload is left unresolved (None) rather than
# guessed, and members past index 11 are likewise left unresolved.
# Values are calibrated/verified — do not "fix".
SYSTEM_COLOR_LIST: tuple[str, ...] = (
    "#515151", "#F14040", "#1A6FDF", "#37AD6B", "#B177DE", "#CC9900",
    "#00CBCC", "#7D4E4E", "#8E8E00", "#FB6501", "#6699CC", "#6FB802",
)  # fmt: skip

_INCREMENT_PLACEHOLDER = 0x81010151
_HEAD_PLACEHOLDER = 0x83010151  # the same list colour on a head, a variant the member form lacks
_GROUP_ROLE_OFF = 6
# Role bytes. 0x09 / 0x29 / 0x19 are the pixel-verified specimen values. Files written by the newer
# Origin carry 0x00 / 0x01 / 0x02 for a plot in no group and 0x20 / 0x21 for a group head: every
# one of the 38 corpus plots with an auto line colour and these roles, in no group, reads back
# #515151 (``curve_style_oracle``: ``get %C -c``), the list's first colour; ledger F-403. A member
# (0x10 / 0x11 there) stays unresolved: Origin reports the GROUP's colour for every member.
_GROUP_ROLES = {
    0x09: "standalone", 0x00: "standalone", 0x01: "standalone", 0x02: "standalone",
    0x29: "head", 0x20: "head", 0x21: "head",
    0x19: "member",
}  # fmt: skip


def ocolor_to_rgb(raw: int) -> str | None:
    """An Origin ocolor int (ORACLE/LabTalk form) -> ``"#RRGGBB"``, or
    ``None`` for auto/unrecognized (never guessed).

    Type 1 (high byte ``0x01``) is a direct COLORREF: ``0x01BBGGRR``.
    Type 0 (high byte ``0x00``) is a 1-based classic-palette index (1-24) --
    the LabTalk convention the ground-truth oracle uses; the on-disk field
    is 0-based and :func:`raw_color` converts before returning.
    """
    raw &= 0xFFFFFFFF
    kind = raw >> 24
    if kind == 1:  # direct RGB (COLORREF low 24 bits, BGR order)
        r, g, b = raw & 0xFF, (raw >> 8) & 0xFF, (raw >> 16) & 0xFF
        return f"#{r:02X}{g:02X}{b:02X}"
    if kind == 0 and 1 <= raw <= len(ORIGIN_PALETTE):  # classic palette, 1-based
        return ORIGIN_PALETTE[raw - 1]
    return None  # auto/increment or an unrecognized type: no color, never guess


# Offsets 302-305 hold the symbol FILL colour (``0xFFFFFFF7`` auto,
# ``0xFFFFFFFC`` = -4, or an explicit ocolor: the COM-built bubble specimens
# store their visible #467DE8 fill there while COM reports the edge colour,
# black, at 306). Byte 310 is ``0xff`` on every Origin-default record but
# 25/30/40/50/60 on symbol plots whose symbol the user restyled (Hc2 data's
# Book2/Book3 scatters: Graph27 and Graph29 plot the same three columns and
# their records differ ONLY at 310, 30 vs 40, and 482-483/386-387). The old
# rule read 310 as a terminator, which left those plots uncoloured; it is the
# alignment check that matters (a misaligned reconstruction has junk in
# both). Evidence: docs/origin_re/curve_colors.md. Calibrated -- do not "fix".
_FILL_SENTINELS = frozenset({0xFFFFFFF7, 0xFFFFFFFC})
_FILL_COLOR_OFF = 302


def symbols_hidden(record: bytes) -> bool:
    """True when Origin draws NO symbols for this line + symbol record.

    Two shapes of record say so. (1) Its symbol SIZE (offset 25) is 0: Origin's
    ``layer.plotN.symbol.size`` and ``get %C -z`` read 0 for every one of the 275 such plots of the
    corpus's 1,856 ``plot:=202`` ones, and its pictures draw thin lines (falcon
    ``fig_pipelinesimulation``; ledger F-400 to F-402). (2) Its shape (offset 23) is 0 and the plot
    is NOT a group member (record byte 6 not 0x10 / 0x11 / 0x19): its own shape is "none" whatever
    the size (falcon ``resaccommodation`` plot 1 and ``fig_analysis`` panel c, the only two such
    records of every ``.opju`` of the corpus, both read back shape 0 and both drawn without symbols
    in Origin's own picture). A group MEMBER's shape 0 is "take the group's shape": a generated
    double-Y specimen (6 members, byte 6 = 0x19) draws circles for it, so that stays a symbol plot
    (ledger F-431).
    """
    if len(record) <= _SYMBOL_SIZE_OFF + 1 or record[_STYLE_BYTE_OFF] != _LINE_SYMBOL_BYTE:
        return False
    if struct.unpack_from("<H", record, _SYMBOL_SIZE_OFF)[0] == 0:
        return True
    return record[_SYMBOL_KIND_OFF] == 0 and record[_GROUP_ROLE_OFF] not in MEMBER_ROLES


def symbols_drawn(record: bytes) -> bool:
    """Whether the plot's colour is its SYMBOL colour: a shape is set and symbols are not hidden."""
    return (
        len(record) > _SYMBOL_KIND_OFF
        and record[_SYMBOL_KIND_OFF] > 0
        and not symbols_hidden(record)
    )


def _color_fields_aligned(record: bytes) -> bool:
    """True when the colour group demonstrably sits at its offsets: byte 310
    is the default ``0xff`` (the original gate), or the fill colour at 302 is
    one of the two sentinels Origin writes (``auto`` / ``-4``). An explicit
    fill colour with a non-default 310 stays unread: the edge colour at 306 is
    then not what the plot visibly shows (the bubble specimens). A LINE record
    (kind 0) passes the same way since F-543: the member read-back
    (``group_member_oracle``) holds 64 of 64 restyled line plots of one project
    (``2020_cupcts``, byte 310 ``0x28``, line colour a palette index 0..23) at the
    index plus one, and the corpus census compares every other such record."""
    if record[_COLOR_TERM_OFF] == 0xFF:
        return True
    fill = int(struct.unpack_from("<I", record, _FILL_COLOR_OFF)[0])
    return fill in _FILL_SENTINELS


def _follows_line_placeholder(record: bytes) -> bool:
    """A symbol plot whose LINE colour is the increment placeholder and whose symbol colour is
    unset (``auto`` or the zero index) is drawn in the colour the placeholder resolves to, the
    group list's (ledger F-541), on a line + symbol plot only. Measured on the member read-back:
    4 of 4 records with symbol colour 0 and 19 with ``auto`` (``group_member_oracle``)."""
    if record[_STYLE_BYTE_OFF] != _LINE_SYMBOL_BYTE:
        return False  # a scatter's automatic symbol colour reads back "auto" and is drawn dark
    line = int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0])
    sym = int(struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0])
    return line == _INCREMENT_PLACEHOLDER and sym in (_AUTO, 0)


def _zero_symbol_on_placeholder_line(record: bytes) -> bool:
    """The line colour is the placeholder and the symbol colour is the explicit zero index: the
    line takes the list's colour and the symbol's EDGE is black (4 of 4 read back ``#000000``)."""
    return (
        _follows_line_placeholder(record)
        and struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0] == 0
    )


def raw_color(record: bytes) -> int | None:
    """The plot's effective ocolor from a curve-anchor record, in ORACLE
    (1-based-palette) form, or ``None`` (auto on disk / gates failed).

    Reads the symbol color (offset 306) for symbol plots (kind > 0) and the
    line color (offset 362) otherwise -- the rule the oracle verified 87/92.
    Gated on the record's alignment (:func:`_color_fields_aligned`); a record
    that fails it (or is too short) yields ``None``, never a guess.
    """
    if len(record) < _LINE_COLOR_OFF + 4 or not _color_fields_aligned(record):
        return None
    off = _SYMBOL_COLOR_OFF if symbols_drawn(record) else _LINE_COLOR_OFF
    if off == _SYMBOL_COLOR_OFF and _follows_line_placeholder(record):
        return None  # drawn in the group's list colour: ``apply_increment_colors`` resolves it
    field = struct.unpack_from("<I", record, off)[0]
    if (
        off == _SYMBOL_COLOR_OFF
        and field == 0
        and record[_STYLE_BYTE_OFF] == _LINE_SYMBOL_BYTE
        and record[_COLOR_TERM_OFF] != 0xFF
    ):
        # a restyled line + symbol record keeps the zero index where the symbol colour is unset:
        # the plot is drawn in its line colour (ledger F-542; cleaned_data Graph10 and Graph11,
        # 2 of 2 read back the line colour, where the zero would say black)
        line = int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0])
        if line >> 24 not in (0, 1) or line == _AUTO:
            return None
        field = line
    if field == _AUTO and off == _SYMBOL_COLOR_OFF:
        # An "auto" symbol colour follows the plot's line colour when that is
        # explicit (palette / RGB); a placeholder or auto line stays None.
        # Evidence: docs/origin_re/curve_colors.md "Auto symbol colour".
        line = struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0]
        field = line if line >> 24 in (0, 1) else _AUTO
    if field == _AUTO:
        return None  # auto/increment: resolved Origin-side, not decodable here
    kind = field >> 24
    if kind == 0:
        return field + 1 if field < len(ORIGIN_PALETTE) else None  # disk is 0-based
    return field if kind == 1 else None


def _restyled_unset_scatter(record: bytes) -> bool:
    """A restyled scatter record (byte 310 is not ``0xff``) whose symbol colour is the zero index
    while its line colour is another, explicit one. Origin's read-back of the one such plot
    (``cleaned_data`` Graph9 ``B``) is another shape, size 0 and another colour than the record's,
    whose width is also another plot's: nothing is read from it (ledger F-542). A zero beside a
    zero line colour (Hc2 data Graph27 to Graph40, black by their saved previews) is read."""
    if record[_STYLE_BYTE_OFF] != 0xC9 or record[_COLOR_TERM_OFF] == 0xFF:
        return False
    line = int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0])
    return struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0] == 0 and line not in (0, _AUTO)


def style_fields(record: bytes) -> dict[str, str | float]:
    """Decoded per-curve style keys from one curve-anchor record (raw ``.opj``
    payload or :func:`opju_style_record` reconstruction): any of ``color``
    (``"#RRGGBB"``), ``symbol`` (marker shape name), ``style``
    (``"line"``/``"scatter"``/``"line_symbol"``), ``lineWidth`` /
    ``symbolSize`` (points, the
    1/500-pt u16 fields at offsets 21/25 — 92/92 oracle-exact). Undecodable
    or implausible fields are simply absent, never defaulted."""
    out: dict[str, str | float] = {}
    if len(record) < _LINE_COLOR_OFF + 4:
        return out
    style = _CONNECT_STYLE.get(record[_STYLE_BYTE_OFF])
    hidden = symbols_hidden(record)
    if _restyled_unset_scatter(record):
        # not proven: the record's shape, size and colour are not the plot's (F-542)
        return {"style": "scatter"}
    if style == "line_symbol" and hidden:
        style = "line"  # Origin draws no symbols (size 0): a plain line
    if style:
        out["style"] = style
    shape = _SYMBOL_SHAPES.get(record[_SYMBOL_KIND_OFF])
    if shape and not hidden:
        out["symbol"] = shape
    width500 = struct.unpack_from("<H", record, _LINE_WIDTH_OFF)[0]
    if 0 < width500 <= _PT500_MAX:
        out["lineWidth"] = width500 / 500.0
    size500 = struct.unpack_from("<H", record, _SYMBOL_SIZE_OFF)[0]
    if 0 < size500 <= _PT500_MAX and not hidden:
        out["symbolSize"] = size500 / 500.0
    raw = raw_color(record)
    if raw is not None:
        rgb = ocolor_to_rgb(raw)
        if rgb:
            out["color"] = rgb
    shown = symbols_drawn(record) and style in ("scatter", "line_symbol")
    # the dash belongs to any plot with a line, also a step plot whose style is withheld downstream
    out.update(look_fields(record, symbols=shown, line=True))
    out.update(offset_fields(record))  # where Origin draws the curve (F-450), never its data
    if shown:
        _split_symbol_colors(record, out)
        if style == "line_symbol" and _zero_symbol_on_placeholder_line(record):
            out["markerEdge"] = ORIGIN_PALETTE[0]  # an explicit black edge (F-541)
    return out


def _explicit_rgb(record: bytes, off: int) -> str | None:
    """The colour at ``off`` when it is an explicit ocolor (palette or direct), else ``None``."""
    field = int(struct.unpack_from("<I", record, off)[0])
    kind = field >> 24
    if kind == 0 and field < len(ORIGIN_PALETTE):
        return ORIGIN_PALETTE[field]  # disk is 0-based
    return ocolor_to_rgb(field) if kind == 1 else None


def _split_symbol_colors(record: bytes, out: dict[str, str | float]) -> None:
    """A symbol colour that is not the line's: ``color`` becomes the LINE colour (offset 362) and
    ``markerEdge`` the symbol's (306), where both are explicit and differ (20 of the 287 ungrouped
    line + symbol plots with a read-back; every line colour read equals Origin's ``get %C -c``,
    262 of 262). The symbol FILL colour (302) is NOT read: no solid symbol of the corpus has a fill
    that differs from its edge (the 5 plots whose fill does are open symbols, which ignore it).
    A group member is split too: the read-back of its LINE colour is its own (49 of 49 members that
    hold both equal ``get %C -c``), but the edge colour read back is the group's, so its
    ``markerEdge`` is the old symbol-colour reading, not proven by the read-back (as in F-403)."""
    sym = out.get("color")
    if out.get("style") != "line_symbol" or not isinstance(sym, str):
        return
    if record[_COLOR_TERM_OFF] != 0xFF or out.get("markerFill") == "hollow":
        return
    line = _explicit_rgb(record, _LINE_COLOR_OFF)
    if line and line != sym:
        out["color"], out["markerEdge"] = line, sym


def _effective_color_field(record: bytes) -> int | None:
    """The raw u32 of the plot's effective colour field (symbol colour for
    symbol plots, line colour otherwise), or ``None`` on a short record."""
    if len(record) < _LINE_COLOR_OFF + 4:
        return None
    if symbols_drawn(record) and _follows_line_placeholder(record):
        return _INCREMENT_PLACEHOLDER
    off = _SYMBOL_COLOR_OFF if symbols_drawn(record) else _LINE_COLOR_OFF
    return int(struct.unpack_from("<I", record, off)[0])


def apply_increment_colors(
    curves: list[dict[str, str | float]], records: list[bytes | None]
) -> None:
    """Resolve auto/increment placeholder colours in-place for one layer's
    curves (plot order). See the SYSTEM_COLOR_LIST block comment for the
    verified rule. ``records[i]`` is curve ``i``'s style record (``None``
    when unavailable). Only a curve with NO decoded ``color``, whose
    effective colour field is the exact ``0x81010151`` placeholder, and
    whose group role byte is recognized, is filled — everything else is
    left untouched (never guessed).
    """
    group_index: int | None = None  # None = not inside a group
    for curve, record in zip(curves, records, strict=True):
        if record is None or len(record) <= _GROUP_ROLE_OFF:
            group_index = None
            continue
        role = _GROUP_ROLES.get(record[_GROUP_ROLE_OFF])
        if role == "head":
            group_index = 0
        elif role == "member":
            group_index = group_index + 1 if group_index is not None else None
        else:  # standalone or unrecognized: any open group ends here
            group_index = None
        field = _effective_color_field(record)
        if "color" in curve or field not in (_INCREMENT_PLACEHOLDER, _HEAD_PLACEHOLDER):
            continue
        if role in ("standalone", "head") and field == _HEAD_PLACEHOLDER:
            curve["color"] = SYSTEM_COLOR_LIST[0]  # F-544: 7 of 7 heads read back the first colour
        elif field == _HEAD_PLACEHOLDER:
            continue  # no member of the 0x83 form was read back
        elif role == "standalone":
            curve["color"] = SYSTEM_COLOR_LIST[0]
        elif role in ("head", "member") and group_index is not None:
            if group_index < len(SYSTEM_COLOR_LIST):
                curve["color"] = SYSTEM_COLOR_LIST[group_index]
            # past the verified list: leave unresolved, never wrap-guess
