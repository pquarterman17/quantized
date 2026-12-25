"""Reference lines of a ``.opju`` layer (Axis dialog, Reference Lines tab), F-1560.

**Where.** A layer's axis format is the unpacked ``_cart_object`` attachment
(``opju_right_axis_range``: a root of two groups, the X axis and the Y axis). The GROUP item of an
axis holds that axis' reference lines as one table::

    <n> ( <len varint> <entry item> ) x n

An entry item is an item like every other of the tree, ``0a|0d 04 <N> <N flag bytes> <values>``.
Its flag bytes are a run-packed BITMAP (``opju_blocks.rle_expand``): one bit per field that is not
at its default, and the values of exactly those fields follow in bit order. The fields read here
(Origin 2026b's own format tree, ``Axes/<X|Y>/DimRefLines/RefLines1/RefLines/RefLine<k>``, is the
judge, entry by entry over the corpus):

==== ============ ==========================================================================
bit  stored as    meaning
==== ============ ==========================================================================
2    varint       switches; ``0x40000`` set = the line is drawn (``Line/Show``)
38   varint       ``Line/Color``: a 0-based palette index, ``0x01BBGGRR``, or -9 (automatic: grey)
39   varint       ``Line/Thickness`` in 1/500 point
40   varint       ``Line/Style``: 0 solid, 1 dash, 2 dot ... (``curve_style_look.DASH_STYLE``)
194  value-spec   ``Value`` (absent: 0; the missing value on a line placed by a formula)
227  varint       ``Fill/Next`` as a switch: 1 no fill; 2, 4, 8 a filled band from this line
230  varint       ``Type`` x 2: 0 a line at ``Value``, 2 the axis begin, 4 the axis end
248  text         ``Formula`` (``Mean(plotdata(6, Y))``), empty on a line at a typed value
==== ============ ==========================================================================

The other fields an entry may hold (bits 126, 165, 176, 192, 195, 228, 229, 231, 249, 258, 292)
are stepped over by their stored form and not read. An entry with any other bit is not understood:
the whole table reads nothing and says so.

**Every layer has a table.** Origin keeps two entries per axis, the axis begin and end, drawn only
when the user turns them on. An entry whose switches do not say "drawn" is not a line of the page:
the format tree reports the GRID's look for it (``AllRefLines/Line/Show`` = 1 on a layer with
major grid lines), which is not a reference line.

**Finding the table.** The group item's own fields before the table are not decoded, so the table
is found by its form: the one place of the group's values where a count stands in front of that
many length-prefixed items whose bitmaps unpack exactly and each hold the type field (bit 230,
stored on every entry of the corpus; an axis' other sub-items do not hold it). A place inside
such a table is its own tail; two tables apart read nothing.

**Not drawn, and said** (``ref_lines_not_drawn``): a line placed by a formula (Origin computes it
from the plotted data), the filled band between two lines, a table that is not understood, and
the LABEL of a drawn line. The label of entry ``k`` is the layer's text object ``RLX<k>`` /
``RLY<k>`` (``opju_text_records``), hidden on every line without a label: its hidden flag and its
text equal Origin's ``show`` and ``text$`` on all 883 label objects of the corpus.

Pure library: bytes in, plain dicts out.
"""

from __future__ import annotations

import math
from typing import Any

from quantized.io.origin_project.curve_style_color import ocolor_to_rgb
from quantized.io.origin_project.curve_style_look import DASH_STYLE
from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_right_axis_range import cart_objects, parse_cart
from quantized.io.origin_project.opju_text_records import text_records
from quantized.io.origin_project.opju_values import read_value

__all__ = ["MAX_LINES", "NOT_DRAWN_KEY", "axis_ref_lines", "layer_ref_lines"]

MAX_LINES = 60
NOT_DRAWN_KEY = "ref_lines_not_drawn"  # reasons: "fill", "formula", "label", "unread"
_DRAWN = 0x40000
_AUTO = -9  # Line/Color "Auto"
_AUTO_RGB = "#808080"  # what Origin 2026b draws an automatic line in (its own exported pages)
_KINDS = {0: "value", 2: "begin", 4: "end"}
_VARINT, _VALUE, _BYTE, _TEXT = range(4)
# how the value of each entry field is stored, by its bit in the entry's bitmap
_FIELDS = {
    2: _VARINT,
    38: _VARINT,
    39: _VARINT,
    40: _VARINT,
    126: _VARINT,
    165: _VARINT,
    176: _VARINT,
    192: _VARINT,
    194: _VALUE,
    195: _VARINT,
    227: _VARINT,
    228: _BYTE,
    229: _VARINT,
    230: _VARINT,
    231: _VARINT,
    248: _TEXT,
    249: _TEXT,
    258: _VARINT,
    292: _VARINT,  # an entry rewritten by applying a whole format tree; stepped over
}
_SWITCHES, _COLOR, _WIDTH, _STYLE, _VALUE_BIT, _TYPE = 2, 38, 39, 40, 194, 230
_FILL, _NO_FILL, _FORMULA = 227, 1, 248


def _varint(b: bytes, p: int) -> tuple[int, int] | None:
    value = shift = 0
    while p < len(b) and shift < 35:
        c = b[p]
        p += 1
        value |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            return value, p
    return None


def _item(entry: bytes) -> bytes | None:
    """The unpacked field bitmap of one entry item, or ``None`` when it is not an item."""
    if len(entry) < 3 or entry[0] not in (0x0A, 0x0D) or entry[1] != 4 or 3 + entry[2] > len(entry):
        return None
    return rle_expand(entry, 3, entry[2])


def _fields(entry: bytes, bitmap: bytes) -> dict[int, Any] | None:
    """The values of one entry item by field bit, or ``None`` unless every flagged field is one
    of ``_FIELDS`` and the values end exactly where the item ends."""
    p = 3 + entry[2]
    out: dict[int, Any] = {}
    for bit in (i * 8 + j for i, byte in enumerate(bitmap) for j in range(8) if byte >> j & 1):
        kind = _FIELDS.get(bit)
        got: tuple[Any, int] | None
        if kind == _VARINT:
            got = _varint(entry, p)
        elif kind == _VALUE:
            got = read_value(entry, p)
        elif kind == _BYTE:
            got = (entry[p], p + 1) if p < len(entry) else None
        elif kind == _TEXT:
            end = p + 1 + entry[p] if p < len(entry) else len(entry) + 1
            got = (entry[p + 1 : end], end) if end <= len(entry) else None
        else:
            got = None
        if got is None:
            return None
        out[bit], p = got
    return out if p == len(entry) else None


def _table_at(body: bytes, q: int) -> tuple[list[bytes], int] | None:
    """The entry items of a table whose count stands at ``body[q]`` and the place it ends: that
    many length-prefixed items, each with a bitmap that unpacks exactly and holds the type field."""
    n = body[q]
    if not 1 <= n <= MAX_LINES:
        return None
    p = q + 1
    out: list[bytes] = []
    for _ in range(n):
        head = _varint(body, p)
        if head is None:
            return None
        ln, at = head
        entry = body[at : at + ln]
        bitmap = _item(entry) if ln and len(entry) == ln else None
        if bitmap is None or len(bitmap) <= _TYPE // 8 or not bitmap[_TYPE // 8] >> _TYPE % 8 & 1:
            return None
        out.append(entry)
        p = at + ln
    return out, p


def _tables(body: bytes) -> list[list[bytes]]:
    """The tables of a group's values. A count read inside a table (the last byte of an entry is
    the type, 2 or 4, and may be followed by that many entries) is that table's own tail."""
    found = [(q, got) for q in range(len(body)) if (got := _table_at(body, q)) is not None]
    return [
        items
        for q, (items, end) in found
        if not any(q2 < q and end <= end2 for q2, (_, end2) in found)
    ]


def _line(fields: dict[int, Any]) -> dict[str, Any] | None:
    """One entry as ``{kind, value, shown, formula, fill, color, width, dash}`` (the look keys
    only where the entry states them), or ``None`` for a type, a colour or a dash this reader
    does not know."""
    kind = _KINDS.get(fields.get(_TYPE, 0))
    value = fields.get(_VALUE_BIT, 0.0)
    if kind is None or not isinstance(value, float):
        return None
    out: dict[str, Any] = {
        "kind": kind,
        "value": value,
        "shown": bool(fields.get(_SWITCHES, 0) & _DRAWN),
        "formula": bool(fields.get(_FORMULA)),
        "fill": fields.get(_FILL, _NO_FILL) != _NO_FILL,
    }
    if _COLOR in fields:
        raw = fields[_COLOR]
        signed = raw - (1 << 32) if raw >> 31 else raw
        # the file's palette index counts from 0, the palette reader's from 1
        rgb = _AUTO_RGB if signed == _AUTO else ocolor_to_rgb(raw if raw >> 24 else raw + 1)
        if rgb is None:
            return None
        out["color"] = rgb
    if _WIDTH in fields:
        out["width"] = fields[_WIDTH] / 500.0
    if _STYLE in fields:
        dash = DASH_STYLE.get(fields[_STYLE])
        if dash is None:
            return None
        out["dash"] = dash
    if out["shown"] and not ("color" in out and "width" in out):
        return None  # every drawn entry seen states both: no default is known
    return out


def axis_ref_lines(group: bytes) -> list[dict[str, Any]] | None:
    """Every reference-line entry of one axis' group item, table order (Origin's ``RefLine1``,
    ``RefLine2`` ...); ``[]`` when the group holds no table, ``None`` when it holds one that is
    not understood (two tables, an unknown field, type, colour or dash, a drawn line that states
    no colour or no width)."""
    if len(group) < 3 or group[1] != 4 or 3 + group[2] > len(group):
        return []
    body = group[3 + group[2] :]
    found = _tables(body)
    if not found:
        return []
    if len(found) > 1:
        return None
    out: list[dict[str, Any]] = []
    for entry in found[0]:
        bitmap = _item(entry)
        fields = _fields(entry, bitmap) if bitmap is not None else None
        line = _line(fields) if fields is not None else None
        if line is None:
            return None
        out.append(line)
    return out


def layer_ref_lines(b: bytes, start: int, end: int) -> dict[str, Any]:
    """``{"ref_lines": [{"axis", "value", ...}]}``: the reference lines Origin DRAWS at a typed
    value, or at the axis begin / end (``edge``), on the layer whose window is ``b[start:end)``,
    X axis first, each with the colour, the width (points) and the dash its entry states.
    ``{NOT_DRAWN_KEY: [reasons]}`` beside it names what Origin draws and this does not (module
    docstring). ``{}`` for a layer without either, or without exactly one parsing
    ``_cart_object``."""
    objs = cart_objects(b, start, end)
    cart = parse_cart(objs[0]) if len(objs) == 1 else None
    if cart is None:
        return {}
    drawn: list[dict[str, Any]] = []
    left: set[str] = set()
    labels = [r.name for r in text_records(b, start, end) if not r.hidden]
    for axis, (group, _leaves) in zip(("x", "y"), cart[1], strict=True):
        lines = axis_ref_lines(group)
        if lines is None:
            left.add("unread")
            continue
        for k, ln in enumerate(lines, 1):
            if ln["shown"] and f"RL{axis.upper()}{k}" in labels:
                left.add("label")  # the line's own text object is shown: Origin writes a label
            if ln["fill"]:
                left.add("fill")  # a band is filled whether or not its line is drawn
            if not ln["shown"]:
                continue
            if ln["formula"] or (ln["kind"] == "value" and not math.isfinite(ln["value"])):
                left.add("formula")
                continue
            edge = {"begin": "from", "end": "to"}.get(ln["kind"])
            drawn.append(
                {
                    "axis": axis,
                    # the axis begin or end lies on the frame: it says which end, never a value
                    # (the entry's stored one goes stale when the axis is rescaled)
                    **({"edge": edge} if edge else {"value": ln["value"]}),
                    "color": ln["color"],
                    "width": ln["width"],
                    "dash": ln.get("dash", "solid"),  # no style stated: Origin's solid line
                }
            )
    return {
        **({"ref_lines": drawn} if drawn else {}),
        **({NOT_DRAWN_KEY: sorted(left)} if left else {}),
    }
