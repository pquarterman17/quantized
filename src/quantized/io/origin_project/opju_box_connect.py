"""A box layer's "connect data points" switch: bit 0x04 of its plot's ``_HISTOGRAM`` flags (F-1230).

Origin's box plot has a ``BoxChart/ConnectLine/ShowDataLine`` switch (Plot Details, "Connect Line",
"Data Points"): with it on, every row of the plotted columns is joined by a line across the boxes
(the before-after look: dots only plus a line per subject). The 519-byte plot record does not hold
it (F-1131); the plot's own ``_HISTOGRAM<32 hex>`` object does.

**Where.** The object is ``S_HISTOGRAM<hash>``, a few header bytes, then a token stream
``0a <len varint> 01 58 80 09 98 ...`` (``opju_blocks.rle_expand`` of the ``len`` bytes gives 905 to
1801 bytes). In it, ONE occurrence of the two bytes ``01 3c`` starts the connect-line flags::

    01 3c <flags u8> 00 00 00 <u32> 00 80 3f ...        (``80 3f`` 11 bytes after ``01``)

``flags`` bit ``0x04`` is ``ShowDataLine`` (the other bits are the other connect lines and options:
``0x01`` follows ``ShowMeanLine`` on Graph124). The place is the same in every layout (905, 909,
933, 1745, 1801 bytes in the corpus, 1157, 1397 and 1488 in specimens).

**Which plot.** The FIRST plot of a layer is the head of its group and decides it: setting the bit
on the first of four plots draws the lines on all four, setting it on the last draws none (specimen
flips, F-1230). The plots of a layer are the ``_HISTOGRAM`` objects that follow the layer's
``_BCO2`` block, up to the next ``_BCO2``.

**Evidence.** Corpus: all 10 plots whose COM read-back is 1 (``Degree of impact`` Graph1,
Graph306 layer 1, Graph125) have the bit, all 56 others of that file and every plot of the 10
other box files that Origin read back (660 plots, 0 set) do not. Byte flips of a copy of that file
(Origin loads it, ``tools/plot_corpus/box_connect_w63.py``): setting the bit on Graph124 and Graph2
turns the read-back to 1, clearing it on Graph125 and Graph1 to 0, and Graph125's picture loses its
lines. Specimen pairs on the Box and BeforeAfter templates (``box_connect`` family).

**Fail closed.** No stream that expands exactly, none or several ``01 3c``, a missing ``80 3f``
or a layer whose objects cannot be tied to its ``_BCO2`` reads nothing (``None``).

Pure library: bytes in, values out.
"""

from __future__ import annotations

import re

from quantized.io.origin_project.opju_blocks import rle_expand

__all__ = ["connect_flag", "head_stream", "layer_connect_flags", "layer_heads"]

_NAME = b"_HISTOGRAM"
_BCO2 = b"_BCO2"
#: ``0a <len varint> 01 58 80 09 98``: the token stream of a plot's storage object.
_STREAM = re.compile(rb"\x0a([\x80-\xff][\x00-\x7f]|[\x00-\x7f])\x01\x58\x80\x09\x98", re.DOTALL)
_SEARCH = 500  # the stream starts within this many bytes of the object's name
_FLAGS = b"\x01\x3c"
_SHOW_DATA_LINE = 0x04


def head_stream(b: bytes, name_at: int) -> tuple[bytes, int] | None:
    """``(expanded stream, index of its ``01 3c`` connect flags)`` of the ``_HISTOGRAM`` object
    whose name starts at ``name_at``, or ``None`` when it does not read ("Fail closed" above)."""
    m = _STREAM.search(b, name_at, name_at + _SEARCH)
    if m is None:
        return None
    raw = m.group(1)
    clen = raw[0] & 0x7F
    if len(raw) == 2:
        clen |= raw[1] << 7
    x = rle_expand(b, m.start() + 1 + len(raw), clen)
    if x is None or x.count(_FLAGS) != 1:
        return None
    i = x.index(_FLAGS)
    zeros, tail = x[i + 3 : i + 6], x[i + 11 : i + 13]
    if len(x) < i + 13 or zeros != b"\x00\x00\x00" or tail != b"\x80\x3f":
        return None
    return x, i


def connect_flag(b: bytes, name_at: int) -> bool | None:
    """``ShowDataLine`` of the ``_HISTOGRAM`` object whose name starts at ``name_at``, or ``None``
    when its stream does not read."""
    got = head_stream(b, name_at)
    return None if got is None else bool(got[0][got[1] + 2] & _SHOW_DATA_LINE)


def layer_heads(page: bytes) -> list[int | None]:
    """Per layer of the page bytes (one per ``_BCO2``, in file order): where its head plot's
    ``_HISTOGRAM`` name starts, or ``None`` for a layer with no plot object."""
    marks = [(m.start(), "B") for m in re.finditer(re.escape(_BCO2), page)]
    marks += [(m.start(), "H") for m in re.finditer(re.escape(_NAME), page)]
    marks.sort()
    out: list[int | None] = []
    head_pending = False
    for pos, kind in marks:
        if kind == "B":
            out.append(None)
            head_pending = True
        elif head_pending:
            out[-1] = pos
            head_pending = False
    return out


def layer_connect_flags(page: bytes) -> list[bool | None]:
    """Per layer of the page bytes (one per ``_BCO2``, in file order): the head plot's
    ``ShowDataLine``, or ``None`` for a layer with no readable plot object."""
    return [None if at is None else connect_flag(page, at) for at in layer_heads(page)]
