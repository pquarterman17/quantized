"""The plot-group increment blocks of an ``.opju`` tail and their pages (F-1020, F-1140).

Origin keeps each graph's group ``Increment`` arrays (``Nester``, ``Stretch``, ``Subgroup``) not in
the graph's window but in the file's TAIL TREE STREAM, after every page. The stream is a pure
sparse-token stream (``01..7f`` that many literals, ``80..bf`` zero runs, ``c0..ff`` + byte repeats)
of big-endian int32 words laid out as::

    <4k> <Nester: k words> <sep> <4m> <Stretch: m words> <4m> <Subgroup: m words>

after the colour lists ``0..23`` (``SIG``). Wave 56 (COM specimens of 2 to 4 graphs whose blocks
differ in a tag word, then the 88 corpus projects with groups) bound the blocks to pages (F-1140):

* The blocks come in the order of the graph PAGES IN THE FILE (``opju_pages``: the order Origin
  saved them, which is the window stacking order, not the creation or name order).
* A page contributes one DEFAULT block (the arrays of a fresh group of its plot kind) and, after it,
  one OWN block when the page's first layer holds a plot group. A page without a group
  contributes the default block only.

Where the file holds exactly the blocks that rule predicts the binding is exact; any other file
(a page of another kind, a layer after the first, a window that is not a graph also writes
blocks: 59 of the 88 corpus projects with groups) gets NO binding. The reader fails closed.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

# the 24-entry colour list ``0..23`` that precedes every block (``80 01 60 84 01 01 80 01 02 ...``)
SIG = bytes.fromhex("80016084010180010280010380010480010580010680010780010880010980010a")
_WINDOW = 6000  # expanded bytes read after one anchor


@dataclass(frozen=True)
class GroupBlock:
    """One block of the tail: ``offset`` of its first array token, the three arrays and ``sep``."""

    offset: int
    nester: tuple[int, ...]
    sep: int
    stretch: tuple[int, ...]
    subgroup: tuple[int, ...]

    @property
    def triple(self) -> tuple[tuple[int, ...], tuple[int, ...], tuple[int, ...]]:
        return (self.nester, self.stretch, self.subgroup)


def expand(b: bytes, p: int, limit: int = _WINDOW) -> tuple[bytes, list[int]]:
    """Sparse tokens from ``p``: ``(expanded bytes, raw offset of each expanded byte)``."""
    out, where = bytearray(), []
    while len(out) < limit and p < len(b):
        t = b[p]
        if t == 0:
            break
        if t < 0x80:
            if p + 1 + t > len(b):
                break
            out += b[p + 1 : p + 1 + t]
            where += [p] * t
            p += 1 + t
        elif t < 0xC0:
            out += bytes(t - 0x80 + 3)
            where += [p] * (t - 0x80 + 3)
            p += 1
        else:
            if p + 2 > len(b):
                break
            n = t - 0xC0 + 3
            out += bytes([b[p + 1]]) * n
            where += [p] * n
            p += 2
    return bytes(out), where


def arrays_in(words: list[int]) -> list[tuple[int, list[int], int, list[int], list[int]]]:
    """``(word index, Nester, sep, Stretch, Subgroup)`` of every place the layout above fits; of
    overlapping matches (a shorter Nester read inside a longer one) the earliest wins."""
    n = len(words)
    found: dict[int, tuple[int, list[int], int, list[int], list[int]]] = {}
    for i in range(n):
        k4 = words[i]
        if k4 % 4 or not 0 <= k4 <= 96:
            continue
        k = k4 // 4
        j = i + 1 + k
        if j + 1 >= n or words[j] > 64:
            continue
        m4 = words[j + 1]
        if m4 % 4 or not 4 <= m4 <= 256:
            continue
        m = m4 // 4
        g = j + 2 + m
        if g + 1 + m >= n or words[g] != m4:
            continue
        found.setdefault(
            g, (i, words[i + 1 : i + 1 + k], words[j], words[j + 2 : g], words[g + 1 : g + 1 + m])
        )
    return sorted(found.values())


def tail_blocks(b: bytes) -> list[GroupBlock]:
    """Every distinct block reached from ``SIG``, in file order."""
    seen: dict[GroupBlock, None] = {}
    i = b.find(SIG)
    while i >= 0:
        e, where = expand(b, i)
        words = list(struct.unpack(f">{len(e) // 4}I", e[: len(e) // 4 * 4]))
        for wi, nester, sep, stretch, sub in arrays_in(words):
            seen.setdefault(
                GroupBlock(where[wi * 4], tuple(nester), sep, tuple(stretch), tuple(sub)), None
            )
        i = b.find(SIG, i + 1)
    return sorted(seen, key=lambda g: g.offset)


def bind_pages(blocks: list[GroupBlock], grouped: list[bool]) -> list[GroupBlock | None] | None:
    """The OWN block of each graph page, ``grouped[i]`` telling whether page ``i`` (file order)
    has a plot group in its first layer; ``None`` for a page without one.

    Fails closed (returns ``None``) unless the block count is exactly one default block per page
    plus one own block per grouped page: the rule is proven only where that holds (F-1140).
    """
    if len(blocks) != sum(1 + g for g in grouped):
        return None
    out: list[GroupBlock | None] = []
    k = 0
    for g in grouped:
        k += 1  # the page's default block
        if g:
            out.append(blocks[k])
            k += 1
        else:
            out.append(None)
    return out
