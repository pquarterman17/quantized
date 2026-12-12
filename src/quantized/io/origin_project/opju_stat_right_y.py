"""Which plots of a stat layer are drawn against its RIGHT-hand Y axis (F-965).

A box-family layer (box, violin, strip; plot type 206) can assign some of its plots to a second,
right-hand Y axis with its own range. The assignment is one bit of each plot's own record: the
records ``0a <clen> <tokens>`` of a page expand (``opju_stat_layer``) to chains of tagged chunks
beginning ``3d 46 51``; inside one is the float ``0.3`` followed by four zero bytes
(``9a 99 99 3e 00 00 00 00``) and, 18 bytes after that float's first byte, a flag byte whose bit
``0x10`` is set exactly on the plots Origin draws against the right axis
(``DataPlot::GetAttachedAxis`` = 1). The bit is read RELATIVE to that float, not at a record
offset: the records of a violin, a box and the layouts of other projects differ in their length and
in the bytes before it (offset 379 held the flag in ``ZPL_violin`` but was another field of
``soil deep``'s longer record).

Evidence (ledger F-965, ``tools/plot_corpus/stat_right_y_oracle.py``): 20 specimens (a three-column
violin page and a box page, plot 2 / 1 / 3 / all moved to the right and back) toggle that bit
and no other byte of the plot's record; the read-back of every one of the corpus's 77 box-family
pages (621 plot records) agrees, 76 pages exactly and the 77th (a record with no ``0.3`` float)
reads nothing. Only ``ZPL_violin`` holds right-hand plots (11 of its 15), so the distribution is
thin on the positive side; the specimens carry it.

A page is read only when its plot records map one to one to its row-less box-family curves (the
caller passes the count), and a single record without the anchor makes the whole page unread.

Pure library: bytes in, booleans out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_layer import _CHUNK_MAGIC, _HEAD, _varint

__all__ = ["RIGHT_BIT", "page_right_flags", "plot_records", "right_plot_columns"]

RIGHT_BIT = 0x10
_ANCHOR = bytes.fromhex("9a99993e00000000")  # float32 0.3, then four zero bytes
_FLAG_AFTER_ANCHOR = 18
_RIGHT_KINDS = frozenset({"box", "violin", "strip", "half_violin", "paired"})


def plot_records(region: bytes) -> list[bytes]:
    """The expanded plot records of ``region``, file order: ``0a <clen> <tokens>`` that expand
    exactly and begin the chunk chain ``3d 46 51``."""
    out: list[bytes] = []
    p = 0
    while (p := region.find(b"\x0a", p)) >= 0:
        n, q = _varint(region, p + 1)
        if 20 <= n < 8000 and q + n <= len(region):
            e = rle_expand(region, q, n, 8192)
            if e is not None and tuple(e[m.start()] for m in _CHUNK_MAGIC.finditer(e))[:3] == _HEAD:
                out.append(e)
                p = q + n
                continue
        p += 1
    return out


def _flag(record: bytes) -> int | None:
    i = record.find(_ANCHOR)
    j = i + _FLAG_AFTER_ANCHOR
    return record[j] if i >= 0 and j < len(record) else None


def page_right_flags(b: bytes, name: str, plots: int) -> list[bool] | None:
    """For each of the ``plots`` box-family plots of page ``name`` (file order), whether it is
    drawn against the right Y axis; ``None`` when the page holds another number of plot records
    or any record has no anchor (nothing is guessed)."""
    span = page_span(b, name)
    if span is None or plots < 1:
        return None
    records = plot_records(b[span[0] : span[1]])
    flags = [_flag(r) for r in records]
    if len(records) != plots or any(f is None for f in flags):
        return None
    return [bool(f & RIGHT_BIT) for f in flags if f is not None]


def right_plot_columns(
    b: bytes, name: str, kind: str | None, curves: list[dict[str, Any]]
) -> dict[str, list[str]] | None:
    """The columns of a box-family layer drawn against its right-hand Y, as ``{"left": [...],
    "right": [...]}`` (``curves`` in file order, one per plot record); ``None`` when none sits on
    the right, the kind is not a box family, or the records do not map one to one to the curves."""
    if kind not in _RIGHT_KINDS or not name:
        return None
    flags = page_right_flags(b, name, len(curves))
    if flags is None or not any(flags):
        return None
    ys = [str(c.get("y")) for c in curves]
    return {
        "left": [y for y, f in zip(ys, flags, strict=True) if not f],
        "right": [y for y, f in zip(ys, flags, strict=True) if f],
    }
