"""The automatic whisker cap of a box page: BoxWidth and the unset cap length (F-1485 to F-1490).

Origin draws an automatic cap (``Lines/WhiskerCapsLength`` unset) ``0.1 x BoxWidth / 100`` of the
CATEGORY pitch long, whatever the page, layer, gap, overlap, box style or shape (F-1485, F-1486:
the ``box_cap2`` specimens, mcm Graph124 and Graph7, within about 1 px). Two things are needed
from the file.

* **Unset cap**: the little-endian float64 at byte 85 of the plot's ``51`` chunk is Origin's "not
  set" ``-1.23456789e-300`` (``0e 2c 13 1c fe 74 aa 81``). Same place in the chunks of 273 bytes
  (93 corpus plots, the 32 unset ones among them), 625 (576) and 641 (the specimens): 669 of the
  670 corpus plots read, equal to the COM read-back on every one; one 19-byte chunk is not read.
* **BoxWidth**: one byte of a record ``f7 00 <40|41> <b> <b> <BoxWidth> <b> <b>`` that stands
  between the layer's ``_STYLEHOLDERSOURCEINFO`` and the ``_HISTOGRAM`` of its first plot (a plot
  that is not in a group has its own record before its own ``_HISTOGRAM``; a plot in a group
  takes the record of the group's first). COM read-back (``Groups/All/BoxChart/BoxWidth``) of
  every box plot of the owner corpus against this byte: ``tools/plot_corpus/box_width_judge.py``,
  ledger F-1488. Specimens with BoxWidth 37 / 53 / 71 / 100 on mcm Graph124 and Graph306 move
  exactly this byte (``0x25 / 0x35 / 0x47 / 0x64``), the tag byte becoming ``41``.

Fail closed: no record, a count of ``_HISTOGRAM`` heads that is not the page's plot count, plots
that disagree, a width outside 1 to 100, or a cap that is set on any plot reads nothing.

Pure library: bytes in, a number out.
"""

from __future__ import annotations

import re
import struct
from collections.abc import Sequence

__all__ = ["CAP_PER_WIDTH", "auto_cap_pitch", "box_widths", "cap_is_unset"]

#: The automatic cap in pitches per percent of BoxWidth (10 percent of BoxWidth x pitch).
CAP_PER_WIDTH = 0.1 / 100.0
_CAP_AT = 85
_CHUNK_SIZES = (273, 625, 641)
_UNSET = struct.pack("<d", -1.23456789e-300)
_RECORD = re.compile(rb"\xf7\x00[\x40\x41].{2}(.).{2}", re.DOTALL)
_HEAD = b"_HISTOGRAM"
_WINDOW = 700


def cap_is_unset(chunk: bytes) -> bool | None:
    """True when the plot's cap length is Origin's "not set", False when it is set, ``None`` for a
    chunk of a size whose place is not proven."""
    if len(chunk) not in _CHUNK_SIZES:
        return None
    return chunk[_CAP_AT : _CAP_AT + 8] == _UNSET


def box_widths(page: bytes) -> list[int | None]:
    """BoxWidth in percent per ``_HISTOGRAM`` head of the page bytes, in file order: the nearest
    record before the head within 700 bytes, else the previous head's (module docstring)."""
    out: list[int | None] = []
    prev_end = 0
    last: int | None = None
    for m in re.finditer(re.escape(_HEAD), page):
        found = list(_RECORD.finditer(page, max(prev_end, m.start() - _WINDOW), m.start()))
        if found:
            last = found[-1].group(1)[0]
        out.append(last)
        prev_end = m.start()
    return out


def auto_cap_pitch(page: bytes, chunks: Sequence[bytes], n_plots: int) -> float | None:
    """The automatic cap of a page whose ``n_plots`` boxes all have it unset and one BoxWidth, in
    category pitches; ``None`` when any of that is not proven (module docstring)."""
    if n_plots < 1 or len(chunks) != n_plots or not all(cap_is_unset(c) for c in chunks):
        return None
    widths = box_widths(page)
    if len(widths) != n_plots or len(set(widths)) != 1:
        return None
    (width,) = set(widths)
    if width is None or not 1 <= width <= 100:
        return None
    return round(width * CAP_PER_WIDTH, 6)
