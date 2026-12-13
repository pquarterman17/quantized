"""A layer's RIGHT-hand Y range, read from the layer's ``_cart_object`` attachment (F-970).

Every graph layer's axis format sits in an LZ4 attachment named ``_cart_object`` (the frame of
``opju_lz4_objects``: ``<name> 05 01 <n> 00 <size u32> <LZ4 block of n - 4 bytes>``). The range
that F-966 found "inserted into the layer" is a piece of that attachment, and the ``09 00`` /
``12 00`` / ``01 00`` pairs of its token forms were LZ4 match offsets (9, 18, 1 bytes back): the
bytes of the layer's own record are the compressed stream, not a token grammar. Unpacked, the
values are plain value-specs (``opju_values``): ``50`` + 8 bytes, ``1a`` + 2, ``11`` + 1, ``64``.

The unpacked object is a three-level tree, parsed exactly (3,438 of 3,617 corpus objects consume
to the last byte, none leaves a remainder). The other 179 are NOT a second form (F-1015): each lies
inside another page's LZ4 block (a fit page's attachment), where the stored bytes of the inner frame
are interleaved with the outer stream's own tokens and offsets, so the inner block expands to its
stated size and ends in bytes of the outer stream. Read from the spliced file
(``opju_lz4_objects.unpack_objects``) all 1,707 objects of the files that hold attachments parse::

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

from quantized.io.origin_project.figure_geometry import opju_anchor_has_length_prefix
from quantized.io.origin_project.opju_blocks import lz4_block
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_values import read_value

__all__ = [
    "cart_objects",
    "layer_objects",
    "layer_right_range",
    "layer_right_ranges",
    "page_right_range",
    "span_layer_objects",
    "span_layer_ranges",
    "parse_cart",
    "right_axis_range",
]

_NAME = b"_cart_object\x05\x01"
_RANGE_FLAGS = bytes.fromhex("06 24 00 b8")  # the flags of a right-axis leaf that holds its range
_MAX_SIZE = 1 << 20
_ANCHORS = (bytes.fromhex("0300001f"), bytes.fromhex("0300005f"))  # a layer record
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
    exactly one layer or that layer's right axis has no range of its own."""
    got = layer_right_ranges(b, name)
    return got[0] if got is not None and len(got) == 1 else None


def _layer_anchors(b: bytes, lo: int, hi: int) -> list[int]:
    """The layer anchors of a page span, file order, as the figure reader keeps them: a ``03 00 00
    1f|5f`` that does not follow its record-length varint is a coincidence inside another block,
    and is dropped whenever the page has a real one."""
    found = sorted(at for a in _ANCHORS for at in _find_all(b, a, lo, hi))
    real = [at for at in found if opju_anchor_has_length_prefix(b, at)]
    return real or found


def _find_all(b: bytes, pat: bytes, lo: int, hi: int) -> list[int]:
    out: list[int] = []
    at = b.find(pat, lo, hi)
    while at >= 0:
        out.append(at)
        at = b.find(pat, at + 1, hi)
    return out


def span_layer_objects(b: bytes, lo: int, hi: int) -> list[list[bytes]] | None:
    """:func:`layer_objects` of the page span ``b[lo:hi]``."""
    anchors = _layer_anchors(b, lo, hi)
    if not anchors:
        return None
    ends = [*anchors[1:], hi]
    return [cart_objects(b, a, e) for a, e in zip(anchors, ends, strict=True)]


def layer_objects(b: bytes, name: str) -> list[list[bytes]] | None:
    """The unpacked ``_cart_object`` attachments inside each layer's own window of page ``name``,
    one list per layer in layer order (the window of a layer runs from its anchor to the next
    anchor, or the end of the page); ``None`` when the page is not found or holds no layer."""
    span = page_span(b, name)
    return None if span is None else span_layer_objects(b, *span)


def layer_right_ranges(b: bytes, name: str) -> list[dict[str, float] | None] | None:
    """The right-axis range of every layer of graph page ``name``, in layer order (``None`` for a
    layer whose right axis has no range of its own).

    The map from object to layer is its POSITION (F-980): a layer's ``_cart_object`` stands in the
    layer's own window, between its anchor and the next one. It holds on every graph page of the
    corpus (2,072 pages, 3,438 layers, one object per layer window, none shared or missing) and on
    12 multi-layer specimens that switch ``IndividualRescale`` per layer, give each its own range,
    reverse them, delete a layer and add one. A page where any window does not hold exactly one
    object is not read at all (``None``), and so is a page with no layer. ``name`` must be a GRAPH
    page: a workbook that hosts embedded graphs holds objects of those graphs, and its ``layers``
    are sheets."""
    span = page_span(b, name)
    return None if span is None else span_layer_ranges(b, *span)


def span_layer_ranges(b: bytes, lo: int, hi: int) -> list[dict[str, float] | None] | None:
    """:func:`layer_right_ranges` of the page span ``b[lo:hi]``."""
    objs = span_layer_objects(b, lo, hi)
    if objs is None or any(len(o) != 1 for o in objs):
        return None
    return [right_axis_range(o[0]) for o in objs]


def layer_right_range(
    ranges: list[dict[str, float] | None] | None, layer: int, count: int
) -> dict[str, float] | None:
    """The range of 1-based figure ``layer`` out of ``ranges``, only when the page has exactly
    the ``count`` layers the figure reader found (an ordinal that may not line up reads nothing)."""
    if ranges is None or len(ranges) != count or not 1 <= layer <= count:
        return None
    return ranges[layer - 1]
