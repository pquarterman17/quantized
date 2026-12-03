"""The significance brackets of an Origin box page, and the box pitch they prove (F-427, F-428).

A ``Bracket`` object of a ``.opju`` page is a graphic object: ``80 <clen varint> <tokens>``
expands (``opju_blocks.rle_expand``) to a header of 133 to 161 bytes (u8 at 2 = type ``0x23`` for
every ``Bracket`` / ``BRACKET``, u16 at 3, 5, 7, 9 the page box left, top, right, bottom, byte 40:
low nibble the attach mode, 2 = data units, bit ``0x10`` = hidden, the name NUL-terminated at 70).
After the header come ``00``, a small block ``80 10 <16 token bytes>`` (33 bytes unpacked) and,
3 bytes after that block, an **LZ4 block** that unpacks to the object's 120 data bytes (108 on the
10 brackets of the older MCM file, whose layout is not read here)::

    u32 at 80                   2 points
    f64 at 84, 92, 100, 108     x1, y1, x2, y2: the two ends of the arms, data units
    f64 at 48                   the level of the bar between the arms

The bracket is drawn as two arms, ``(x1, y1)`` and ``(x2, y2)`` each up or down to the bar level,
and the bar between them. Read back (F-427): ``(x1 + x2) / 2`` equals Origin's own x of the object
on every one of the 406 brackets of the 32 box pages of the corpus. A middle tick is not drawn: the
f64 at 64 (0.5 on every bracket) is not proven to be one, and Origin's pictures show none.

``stat_group_pitch`` (:func:`group_pitch_proof`): inside a group of m boxes with middle c, box j
sits at ``c + (j - (m - 1) / 2) * 0.8`` (F-428). It is claimed for a page only when every end of
its brackets lies within 0.12 of a slot of a box centre that rule gives and at least 80 % lie
within 0.06 (the ends are hand-placed: 784 of 812 are within 0.06, all within 0.104; with the
boxes at the integers the outer ends would be 0.2 off).

Pure library: bytes in, plain dicts out. Anything that does not read exactly is left out.
"""

from __future__ import annotations

import math
import re
import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_blocks import lz4_block, rle_expand

__all__ = ["PITCH", "PITCH_TOLERANCE", "group_pitch_proof", "group_positions", "read_brackets"]

PITCH = 0.8
PITCH_TOLERANCE = 0.06
_PITCH_LIMIT = 0.12
_PITCH_SHARE = 0.8
_HEADER_LENGTHS = frozenset({133, 137, 138, 159, 161})
_BRACKET_TYPE = 0x23
_DATA_UNITS = 2
_HIDDEN = 0x10
_SIZE = 120
_NAME = re.compile(rb"[A-Za-z][A-Za-z0-9_]*\Z")


def _varint(b: bytes, p: int) -> tuple[int, int]:
    value = shift = 0
    while p < len(b):
        c = b[p]
        p += 1
        value |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            return value, p
    return 0, p


def _body(b: bytes, end: int, limit: int) -> bytes | None:
    """The 120 unpacked data bytes of the bracket whose header ends at ``end``, or None."""
    if end + 4 >= limit or b[end] != 0 or b[end + 1] != 0x80:
        return None
    n, r = _varint(b, end + 2)
    small = rle_expand(b, r, n, 400) if 8 <= n <= 64 else None
    if small is None or len(small) != 33 or small[5] != _SIZE:
        return None
    start = r + n + 3
    for clen in range(20, 200):
        if start + clen > limit:
            break
        out = lz4_block(b[start : start + clen], _SIZE)
        if out is not None and len(out) == _SIZE:
            return out
    return None


def _bracket(u: bytes, name: str, hidden: bool) -> dict[str, Any] | None:
    if struct.unpack_from("<I", u, 80)[0] != 2:
        return None
    x1, y1, x2, y2 = struct.unpack_from("<4d", u, 84)
    bar = struct.unpack_from("<d", u, 48)[0]
    values = (x1, y1, x2, y2, bar)
    if not all(math.isfinite(v) and abs(v) < 1e9 for v in values) or x1 == x2:
        return None
    return {"name": name, "x1": x1, "y1": y1, "x2": x2, "y2": y2, "bar": bar, "hidden": hidden}


def read_brackets(b: bytes, start: int, end: int) -> list[dict[str, Any]]:
    """Every data-attached ``Bracket`` of ``b[start:end)`` that reads exactly (hidden ones
    flagged)."""
    out: list[dict[str, Any]] = []
    p = start
    while p < end:
        if b[p] != 0x80:
            p += 1
            continue
        n, q = _varint(b, p + 1)
        if 20 <= n <= 170 and q + n <= end:
            e = rle_expand(b, q, n, 400)
            if e is not None and len(e) in _HEADER_LENGTHS and e[0] == 0 and e[1] == 0:
                if e[2] == _BRACKET_TYPE and e[40] & 0x0F == _DATA_UNITS:
                    z = e.find(b"\0", 70)
                    raw = e[70:z] if z > 0 else b""
                    u = _body(b, q + n, end) if _NAME.match(raw) else None
                    one = _bracket(u, raw.decode("ascii"), bool(e[40] & _HIDDEN)) if u else None
                    if one is not None:
                        out.append(one)
                p = q + n
                continue
        p += 1
    return out


def group_positions(texts: Sequence[str], pitch: float = PITCH) -> list[float]:
    """The x of every box (1-based slot units) when equal neighbouring ``texts`` form one group
    each:
    box j of m in a group whose middle is c stands at ``c + (j - (m - 1) / 2) * pitch``."""
    out: list[float] = []
    i = 0
    while i < len(texts):
        k = i
        while k + 1 < len(texts) and texts[k + 1] == texts[i]:
            k += 1
        m = k - i + 1
        middle = (i + k) / 2 + 1
        out += [middle + (j - (m - 1) / 2) * pitch for j in range(m)]
        i = k + 1
    return out


def group_pitch_proof(brackets: Sequence[dict[str, Any]], texts: Sequence[str]) -> float | None:
    """``PITCH`` when there is a bracket and the ends fit :func:`group_positions` (module
    docstring), else
    None (no claim about the page's box positions)."""
    if not brackets or not texts or any(t == "" for t in texts):
        return None
    centres = group_positions(texts)
    ends = [x for br in brackets for x in (br["x1"], br["x2"])]
    gaps = [min(abs(x - c) for c in centres) for x in ends]
    close = sum(g <= PITCH_TOLERANCE for g in gaps)
    return PITCH if max(gaps) <= _PITCH_LIMIT and close >= _PITCH_SHARE * len(gaps) else None
