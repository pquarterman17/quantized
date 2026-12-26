"""Tick names a layer's own format tree lists: the ``_cart_object`` custom-label table (F-1470).

**Where.** Every graph layer's axis format sits in the unpacked ``_cart_object`` attachment
(``opju_right_axis_range``: a root of two groups, the X axis and the Y axis, each of two leaves,
bottom / left first). A leaf is ``0b 04 <N> <N field flags> <values of the flagged fields>`` and its
FIRST value is a table of typed ticks::

    0a|08 <n> ( 23 <float64 position> <len> <text> ) x n

``n`` is 0 on an ordinary axis (``0a 00``). ``stun`` ``Fig2.a&b_20250604`` ``Graph1`` holds three
entries, ``(1, "000") (2, "1ff") (3, "other")``, ``Graph2`` ``(1, "0aa") (2, "155") (3, "other")``,
and Origin's own pictures of the two pages print exactly those words under the three bars where the
worksheet column the bars plot (``Book1`` ``A``, a numeric column 1 2 3) names nothing.

**What is read.** A table of 1 to ``MAX_NAMES`` entries whose positions are exactly 1, 2, ... n
(the typed-tick shape ``tick_names`` draws, ``lib/originTickNames``), every text non-blank, from the
FIRST leaf of the X or the Y group, on a layer window that holds exactly one ``_cart_object``
whose tree parses to its last byte. Anything else reads nothing (fail closed).

**The custom display string (F-1700).** A Y or X axis whose numbers Origin writes in "Custom"
display (``numFormat`` 6) keeps the format string in the same leaf, typed ``<len> <text>``, in one
of three places, each set through Origin with a known string (``#%``, ``#.#%``): as the leaf's only
value, ``<N> <N flags> <len> <text> 00 00``; right after the typed tick table (F-1701); and in a
second layer's long leaf after the empty table, ``ff ff 03 00 <len> <text> 80 80 80``. Anything
else reads nothing, and the import names the axis.

Pure library: bytes in, names out.
"""

from __future__ import annotations

import struct
from typing import Any

from quantized.io.origin_project.opju_right_axis_range import cart_objects, parse_cart
from quantized.io.origin_project.opju_special_ticks import typed_table

__all__ = ["MAX_NAMES", "cart_custom_formats", "cart_tick_names", "leaf_tick_table"]

MAX_NAMES = 50  # the typed-tick limit of the axis format (``MAX_CUSTOM_TICKS``)
_MAX_LEN = 100
# the leaf's first flags: the table is its first value
_FLAGS_OF_TABLE_LEAF = bytes.fromhex("80 01 10")
_TABLE_TAGS = (0x0A, 0x08)
_VALUE_TAG = 0x23
_LONG_HEAD, _LONG_TAIL = b"\xff\xff\x03\x00", b"\x80\x80\x80"  # round a second layer's string


def leaf_tick_table(leaf: bytes) -> list[tuple[float, str]] | None:
    """The ``(position, text)`` entries of the table at the head of a leaf's values, or ``None``
    when the leaf does not open with a non-empty, fully parsing table."""
    if len(leaf) < 6 or leaf[1] != 4:
        return None
    flags = 3 + leaf[2]
    if leaf[3:6] != _FLAGS_OF_TABLE_LEAF or flags + 2 > len(leaf):
        return None
    if leaf[flags] not in _TABLE_TAGS:
        return None
    n = leaf[flags + 1]
    if not 1 <= n <= MAX_NAMES:
        return None
    p = flags + 2
    out: list[tuple[float, str]] = []
    for _ in range(n):
        if p + 10 > len(leaf) or leaf[p] != _VALUE_TAG:
            return None
        pos = struct.unpack("<d", leaf[p + 1 : p + 9])[0]
        ln = leaf[p + 9]
        raw = leaf[p + 10 : p + 10 + ln]
        if ln >= 0x80 or len(raw) != ln:
            return None
        try:
            out.append((pos, raw.decode("utf-8")))
        except UnicodeDecodeError:
            return None
        p += 10 + ln
    return out


def cart_tick_names(b: bytes, start: int, end: int) -> dict[str, Any]:
    """``{"tick_names": {"x": [...], "y": [...]}}`` for the layer window ``b[start:end)`` when its
    format tree lists typed tick names for an axis (module docstring), else ``{}``."""
    objs = cart_objects(b, start, end)
    cart = parse_cart(objs[0]) if len(objs) == 1 else None
    if cart is None:
        return {}
    names: dict[str, list[str]] = {}
    for axis, (_group, leaves) in zip(("x", "y"), cart[1], strict=True):
        table = leaf_tick_table(leaves[0])
        if table is None or [p for p, _ in table] != [float(i + 1) for i in range(len(table))]:
            continue
        texts = [t for _, t in table]
        if all(t.strip() and len(t) <= _MAX_LEN for t in texts):
            names[axis] = texts
    return {"tick_names": names} if names else {}


def _string_at(leaf: bytes, at: int, tail: bytes) -> str | None:
    """The ``<len> <text>`` at ``at`` when ``tail`` follows it, else ``None``."""
    ln = leaf[at] if at < len(leaf) else 0
    if not 0 < ln < 0x80 or leaf[at + 1 + ln : at + 1 + ln + len(tail)] != tail:
        return None
    try:
        return leaf[at + 1 : at + 1 + ln].decode("utf-8")
    except UnicodeDecodeError:
        return None


def leaf_custom_format(leaf: bytes) -> str | None:
    """The custom display string of a leaf (module docstring), else ``None``."""
    if len(leaf) < 6 or leaf[1] != 4:
        return None
    head = 3 + leaf[2]
    short = _string_at(leaf, head, b"\x00\x00")
    if short is not None and head + 1 + leaf[head] + 2 == len(leaf):
        return short
    table = typed_table(leaf)
    if table is not None:
        return _string_at(leaf, table[1], b"\x00")
    found = [
        text
        for p in range(head, len(leaf))
        if leaf.startswith(_LONG_HEAD, p)
        and (text := _string_at(leaf, p + len(_LONG_HEAD), _LONG_TAIL)) is not None
    ]
    return found[0] if len(found) == 1 else None


def cart_custom_formats(b: bytes, start: int, end: int) -> dict[str, str]:
    """``{"y": "#%"}``: the custom display strings of the FIRST (bottom / left) side of each axis
    of the layer window ``b[start:end)``; same one-object, fully-parsing rule as the names."""
    objs = cart_objects(b, start, end)
    cart = parse_cart(objs[0]) if len(objs) == 1 else None
    if cart is None:
        return {}
    out: dict[str, str] = {}
    for axis, (_group, leaves) in zip(("x", "y"), cart[1], strict=True):
        text = leaf_custom_format(leaves[0])
        if text is not None:
            out[axis] = text
    return out
