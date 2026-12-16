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

from quantized.io.origin_project.curve_style_bar import BAR_PLOT_BYTES, bar_fields
from quantized.io.origin_project.curve_style_box import box_fields
from quantized.io.origin_project.curve_style_fill_between import (
    fill_area_not_drawn,
    fill_between_fields,
)
from quantized.io.origin_project.curve_style_look import MEMBER_ROLES, look_fields
from quantized.io.origin_project.curve_style_offset import offset_fields
from quantized.io.origin_project.curve_style_unset import draws_no_line

__all__ = [
    "ORIGIN_PALETTE",
    "SYSTEM_COLOR_LIST",
    "apply_increment_colors",
    "ocolor_to_rgb",
    "raw_color",
    "style_fields",
    "symbol_shape",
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
    # Origin's other shapes, named by its own contact sheet (F-713, specimens_w52.md section 1).
    9: "hbar",
    10: "vbar",
    15: "lefttriangle",
    16: "righttriangle",
    17: "hexagon",
    18: "fivestar",
    19: "pentagon",
    44: "square",  # a filled square like 1; no corpus plot holds it (specimens_w52 section 1)
    100: "square",
}


def symbol_shape(kind: int) -> str | None:
    """The app's marker name of an Origin symbol kind (the number a record or a box's mean symbol
    stores), or ``None`` for a kind no picture names."""
    return _SYMBOL_SHAPES.get(kind)


# Kinds Origin draws NO symbol for (21 to 110 but 44 and 100; 23, 30, 67, 101 and 524543 are in the
# corpus, whose low byte is read here): the plot is a plain line, as for size 0 (F-714).
_NO_SYMBOL_KINDS_FROM = 21

# Same byte table opju_codec._STYLE_BYTES validated (fig_pairs oracle).
# 0xca = Origin plot:=202, officially documented as line + symbol:
# https://docs.originlab.com/x-function/ref/plotxy/
# 0xe7/0xe9 remain unmapped -- never guessed.
_CONNECT_STYLE = {0xC8: "line", 0xC9: "scatter", 0xCA: "line_symbol"}
_LINE_SYMBOL_BYTE = 0xCA

# ── a group's colours (2026-07-06, §13.2 #2; rewritten with the unpacked record, F-580) ──
#
# The group "increment" does not rewrite a member's record: Origin stores the head's colour in
# every member of the older form and walks its colour list at draw time. That colour is the list's
# first, ``#515151``, and it was long mistaken for a placeholder (``0x81010151``) because three
# equal bytes are one packed token (``opju_style_record``): the field is the plain direct RGB
# ``0x01515151``. Pinned by-construction (style_group / style_group12 / style_mixed specimens,
# generate_specimens_style.py) with a RENDER-PIXEL oracle (expGraph PNG, sampled line colours: the
# COM ``layer.plotN.color`` reports only the group-level colour) and the member read-back
# (``group_member_oracle``):
#
# * record byte 6 carries the plot's group role: ``0x29`` group head, ``0x19`` group member of the
#   form the specimens write (byte-diff of the grouped vs ungrouped specimens);
# * a ``0x19`` member whose stored colour is that ``#515151`` is drawn in SYSTEM_COLOR_LIST[k],
#   k = its index within the group (verified for k = 0..11, twelve distinct colours, no wrap). A
#   member that stores any other colour is drawn in it (``style_mixed``: members 3 and 4);
# * every other plot reads as stored: a head, a plot in no group, and a member of the NEWER form
#   (``0x10`` / ``0x11``), which stores its own colour (corpus: 4 of 4 groups with a member of
#   that form that stores ``#515151`` are drawn ``#515151``, ``WB_updated26October2023``
#   Graph2 at place 2 among them; the 27 ``0x19`` members that store it are all the specimens'
#   and are all drawn by place).
#
# SYSTEM_COLOR_LIST is Origin's default "System Color List" (2018+); the 12
# entries below are the pixel-verified ones. A project using a CUSTOM colour list is Origin-side
# state we cannot see; members past index 11 are left unresolved. Values are
# calibrated/verified: do not "fix".
SYSTEM_COLOR_LIST: tuple[str, ...] = (
    "#515151", "#F14040", "#1A6FDF", "#37AD6B", "#B177DE", "#CC9900",
    "#00CBCC", "#7D4E4E", "#8E8E00", "#FB6501", "#6699CC", "#6FB802",
)  # fmt: skip

_GROUP_ROLE_OFF = 6
_LIST_FIRST = 0x01515151  # ``#515151``, the list's first colour, as the file stores it
_HEAD_ROLES = frozenset({0x29, 0x20, 0x21})  # a group head (0x29 specimen form, 0x20 / 0x21 newer)
_MEMBER_ROLE = 0x19  # a member of the form that stores the head's colour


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
    kind = record[_SYMBOL_KIND_OFF]
    if kind >= _NO_SYMBOL_KINDS_FROM and kind not in _SYMBOL_SHAPES:
        return True  # a kind Origin draws nothing for (F-714)
    return kind == 0 and record[_GROUP_ROLE_OFF] not in MEMBER_ROLES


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
    field = struct.unpack_from("<I", record, off)[0]
    if field == _AUTO and off == _SYMBOL_COLOR_OFF:
        # An "auto" symbol colour follows the plot's line colour when that is
        # explicit (palette / RGB); an auto line stays None.
        # Evidence: docs/origin_re/curve_colors.md "Auto symbol colour".
        line = struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0]
        field = line if line >> 24 in (0, 1) else _AUTO
        if line == _LIST_FIRST and record[_STYLE_BYTE_OFF] not in _CONNECT_STYLE:
            field = _AUTO  # a column's symbols are not its colour: its fill is, and it is not read
    if field == _AUTO:
        return None  # auto/increment: resolved Origin-side, not decodable here
    kind = field >> 24
    if kind == 0:
        return field + 1 if field < len(ORIGIN_PALETTE) else None  # disk is 0-based
    if (
        kind == 1
        and field != _LIST_FIRST
        and record[_STYLE_BYTE_OFF] not in _CONNECT_STYLE
        and _is_grey(field)
    ):
        # A grey is a run of three equal bytes, one packed token that the old chunk grammar lost,
        # so no plot of another kind (a column, a bar, an area: its colour is its FILL, which this
        # field is not) ever had one read. Only the line / scatter / line + symbol plots are
        # judged against Origin (F-580): the others stay unresolved, as they were.
        return None
    return field if kind == 1 else None


def _is_grey(field: int) -> bool:
    """A direct ocolor ``0x01BBGGRR`` whose three channels are equal."""
    return (field & 0xFF) == ((field >> 8) & 0xFF) == ((field >> 16) & 0xFF)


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
    if style == "line_symbol" and hidden:
        style = "line"  # Origin draws no symbols (size 0): a plain line
    elif style == "line_symbol" and draws_no_line(record):
        style = "scatter"  # symbols only (F-542)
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
    out.update(look_fields(record, symbols=shown, line=style != "scatter"))
    out.update(offset_fields(record))  # where Origin draws the curve (F-450), never its data
    if shown:
        _split_symbol_colors(record, out)
    if record[_STYLE_BYTE_OFF] in BAR_PLOT_BYTES:
        out.pop("color", None)  # a bar's body is its FILL, not the line colour read above (F-650)
        out.update(bar_fields(record, ORIGIN_PALETTE))
    out.update(box_fields(record, ORIGIN_PALETTE))  # a box's fill, border and transparency (F-861)
    out.update(fill_between_fields(record, ORIGIN_PALETTE))  # a line filled to another plot (F-950)
    if "fillBetween" not in out and fill_area_not_drawn(record):
        out["lineFillNotDrawn"] = True  # an area fill nothing draws (F-1352), said in the fidelity
    return out


def _explicit_rgb(record: bytes, off: int) -> str | None:
    """The colour at ``off`` when it is an explicit ocolor (palette or direct), else ``None``."""
    field = int(struct.unpack_from("<I", record, off)[0])
    kind = field >> 24
    if kind == 0 and field < len(ORIGIN_PALETTE):
        return ORIGIN_PALETTE[field]  # disk is 0-based
    return ocolor_to_rgb(field) if kind == 1 else None


def _own_symbol_color(record: bytes, out: dict[str, str | float], sym: str) -> None:
    """The symbols are drawn in ``sym``, not in the line's colour: their edge and, for a solid
    symbol whose own fill colour (302) is automatic, the fill too, as Origin fills it (F-542;
    ``RunTime_TEP`` Graph1: a blue line with triangles that are green all over in its picture)."""
    out["markerEdge"] = sym
    fill = int(struct.unpack_from("<I", record, _FILL_COLOR_OFF)[0])
    if out.get("markerFill") == "solid" and fill in _FILL_SENTINELS:
        out["markerFillColor"] = sym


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
        out["color"] = line
        _own_symbol_color(record, out, sym)


def apply_increment_colors(
    curves: list[dict[str, str | float]], records: list[bytes | None]
) -> None:
    """Draw the ``0x19`` members of a group in the colours of Origin's list, in place for one
    layer's curves (plot order; see the block comment above). ``records[i]`` is curve ``i``'s style
    record (``None`` when unavailable). Only a member whose decoded colour is the list's first
    (what every member of that form stores) takes the colour of its place; everything else is left
    as read, never guessed."""
    group_index: int | None = None  # None = not inside a group
    for curve, record in zip(curves, records, strict=True):
        if record is None or len(record) <= _GROUP_ROLE_OFF:
            group_index = None
            continue
        role = record[_GROUP_ROLE_OFF]
        if role in _HEAD_ROLES:
            group_index = 0
        elif role == _MEMBER_ROLE:
            group_index = group_index + 1 if group_index is not None else None
        else:  # a plot in no group, or a member of the newer form: any open group ends here
            group_index = None
        if role != _MEMBER_ROLE or curve.get("color") != SYSTEM_COLOR_LIST[0]:
            continue
        if group_index is None:
            del curve["color"]  # a member with no head: its place is unknown, never guessed
            continue
        if group_index < len(SYSTEM_COLOR_LIST):
            curve["color"] = SYSTEM_COLOR_LIST[group_index]
        else:
            del curve["color"]  # past the verified list: unresolved, never wrap-guessed
