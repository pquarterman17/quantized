"""A layer's RIGHT-hand Y range, read from the layer's ``_cart_object`` attachment (F-970).

Every graph layer's axis format sits in an LZ4 attachment named ``_cart_object`` (the frame of
``opju_lz4_objects``: ``<name> 05 01 <n> 00 <size u32> <LZ4 block of n - 4 bytes>``). The range
that F-966 found "inserted into the layer" is a piece of that attachment, and the ``09 00`` /
``12 00`` / ``01 00`` pairs of its token forms were LZ4 match offsets (9, 18, 1 bytes back): the
bytes of the layer's own record are the compressed stream, not a token grammar. Unpacked, the
values are plain value-specs (``opju_values``): ``50`` + 8 bytes, ``1a`` + 2, ``11`` + 1, ``64``.

The unpacked object is a three-level tree, parsed exactly (3,438 of 3,617 corpus objects consume
to the last byte, none leaves a remainder; the other 179 end in four bytes of something else)::

    node  := <len varint> <item: len bytes> 00 [<n varint> <node>{n} 00]
    root  := a node with two groups (the X axis, the Y axis); a group has two leaves
    item  := [0a|0d] 04 <N> <N bytes of field flags> <00> <values for the flagged fields> ...

The Y group's second leaf is the right-hand axis. Without ``Axes/Y/IndividualRescale`` it is the
ordinary long leaf; once the layer's right axis has its own range the leaf's flags begin
``06 24 00 b8`` and its values begin with ``From``, ``To`` and the step (``Scale2/Value``) as
three value-specs, right after the flags and one ``00``. The flag bits themselves are not decoded:
only that form is read, a leaf of any other shape reads nothing.

Pure library: bytes in, numbers out.
"""

from __future__ import annotations

import math
from typing import Any

from quantized.io.origin_project.opju_blocks import lz4_block
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_values import read_value

__all__ = ["cart_objects", "page_right_range", "parse_cart", "right_axis_range"]

_NAME = b"_cart_object\x05\x01"
_RANGE_FLAGS = bytes.fromhex("06 24 00 b8")  # the flags of a right-axis leaf that holds its range
_MAX_SIZE = 1 << 20
Leaf = bytes
Cart = tuple[bytes, list[tuple[bytes, list[Leaf]]]]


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


def cart_objects(b: bytes, lo: int = 0, hi: int | None = None) -> list[bytes]:
    """The unpacked ``_cart_object`` attachments of ``b[lo:hi]``, file order (one per layer);
    one that does not decode to exactly the size it states is skipped."""
    end = len(b) if hi is None else hi
    out: list[bytes] = []
    pos = lo
    while (at := b.find(_NAME, pos, end)) >= 0:
        pos = at + len(_NAME)
        head = _varint(b, pos)
        if head is None:
            continue
        n, q = head
        if n < 8 or q + 1 + n > len(b) or b[q] != 0:
            continue
        size = int.from_bytes(b[q + 1 : q + 5], "little")
        if 8 <= size <= _MAX_SIZE:
            raw = lz4_block(b[q + 5 : q + 1 + n], size)
            if raw is not None:
                out.append(raw)
                pos = q + 1 + n
    return out


def _node(d: bytes, p: int, depth: int) -> tuple[tuple[bytes, list[Any]], int] | None:
    head = _varint(d, p)
    if head is None:
        return None
    ln, p = head
    item = d[p : p + ln]
    if p + ln >= len(d) or (ln and (ln < 3 or item[1] != 4 or ln < 3 + item[2])):
        return None
    p += ln
    if d[p] != 0:
        return None
    p += 1
    kids: list[Any] = []
    if depth:
        cnt = _varint(d, p)
        if cnt is None or cnt[0] > 8:
            return None
        n, p = cnt
        for _ in range(n):
            got = _node(d, p, depth - 1)
            if got is None:
                return None
            kids.append(got[0])
            p = got[1]
        if p >= len(d) or d[p] != 0:
            return None
        p += 1
    return (item, kids), p


def parse_cart(d: bytes) -> Cart | None:
    """``(root item, [(group item, [leaf item, ...]), ...])`` of an unpacked object, or ``None``
    unless it is the two-group tree described above and ends exactly where the bytes end."""
    try:
        got = _node(d, 0, 2)
    except IndexError:
        return None
    if got is None or got[1] != len(d):
        return None
    (root, groups) = got[0]
    tree = [(g[0], [k[0] for k in g[1]]) for g in groups]
    if len(tree) != 2 or any(len(leaves) != 2 for _, leaves in tree):
        return None
    return root, tree


def right_axis_range(d: bytes) -> dict[str, float] | None:
    """``{"from", "to", "step"}`` of the layer's right Y axis in the unpacked object ``d``;
    ``None`` unless the right-axis leaf holds its own range (the flags ``06 24 00 b8``)."""
    cart = parse_cart(d)
    if cart is None:
        return None
    leaf = cart[1][1][1][1]
    if len(leaf) < 4 or leaf[3 : 3 + len(_RANGE_FLAGS)] != _RANGE_FLAGS:
        return None
    at = 3 + leaf[2] + 1  # the flags, then one 00
    vals: list[float] = []
    for _ in range(3):
        got = read_value(leaf, at)
        if got is None or math.isnan(got[0]):
            return None
        vals.append(got[0])
        at = got[1]
    return {"from": vals[0], "to": vals[1], "step": vals[2]}


def page_right_range(b: bytes, name: str) -> dict[str, float] | None:
    """The right-axis range of the one layer of page ``name``; ``None`` when the page has not
    exactly one decodable layer object or that layer's right axis has no range of its own."""
    span = page_span(b, name)
    if span is None:
        return None
    objs = cart_objects(b, span[0], span[1])
    return right_axis_range(objs[0]) if len(objs) == 1 else None
