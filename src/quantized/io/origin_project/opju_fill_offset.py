"""Which plot a fill-between plot fills against: the ``FillToNextOffset`` object (ledger F-950).

``FillToNextOffset`` (Plot Details, "Fill to: next data plot", the offset) is not in the 519-byte
curve record. When it is not 0 Origin writes one more packed object right after the record, before
the next curve's token: 302 bytes in a file this build saved, 236 in ``heatbudget``'s, both holding
the run ``41000000 fcffffff fcffffff e2e2e201 d0070000 9a99993e`` whose 42nd byte on is the offset
(1, 2 and 3 in the specimens of ``fill_between_w35.py``; 4 in ``heatbudget``). Without the object
the offset is 0. Offsets 0 and 1 both mean the NEXT plot; offset ``k`` is the plot ``k`` places
later (specimen picture: offset 2 fills to the third of three plots).

Judged against Origin's read-back on every fill-between plot of the corpus (88 of 88 equal,
``fill_between_corpus_w35.py``). An object that does not fit that shape, or two of them, drops the
claim: a fill against a guessed plot would be a new wrong value.

Pure library: bytes in, curve fields out.
"""

from __future__ import annotations

from collections.abc import MutableMapping, Sequence
from typing import Any

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_plot_numbers import curve_numbers

__all__ = ["apply_fill_offset", "fill_offset", "link_fill_partners"]

_MARK = bytes.fromhex("41000000fcfffffffcffffffe2e2e201d00700009a99993e")
_OFFSET_AT = 42  # from the start of the run
_MAX_OFFSET = 64


def _objects(b: bytes, start: int, end: int) -> list[bytes]:
    """Every ``80 <clen> <tokens>`` run of ``b[start:end]`` that expands exactly (left to right)."""
    out: list[bytes] = []
    p = start
    while p < end - 3:
        if b[p] != 0x80:
            p += 1
            continue
        q, clen = p + 1, b[p + 1] & 0x7F
        if b[q] & 0x80:
            clen |= b[q + 1] << 7
            q += 2
        else:
            q += 1
        got = rle_expand(b, q, clen) if 8 <= clen <= 4000 and q + clen <= end else None
        if got is not None and len(got) >= 16:
            out.append(got)
            p = q + clen
        else:
            p += 1
    return out


def fill_offset(b: bytes, start: int, end: int) -> int | None:
    """The offset the objects of one curve's span hold: 0 when there is none, ``None`` when what
    is there does not fit the proven shape."""
    found = [o for o in _objects(b, start, end) if _MARK in o]
    if not found:
        return 0
    if len(found) != 1:
        return None
    obj = found[0]
    at = obj.find(_MARK)
    if obj.count(_MARK) != 1 or at + _OFFSET_AT >= len(obj):
        return None
    value = obj[at + _OFFSET_AT]
    return value if value <= _MAX_OFFSET else None


def apply_fill_offset(curve: MutableMapping[str, Any], b: bytes, start: int, end: int) -> None:
    """Add ``offset`` to ``curve["fillBetween"]``; drop the fill when the offset is not provable."""
    fill = curve.get("fillBetween")
    if not isinstance(fill, dict):
        return
    offset = fill_offset(b, start, end)
    if offset is None:
        curve.pop("fillBetween")
    else:
        fill["offset"] = offset


def link_fill_partners(curves: Sequence[MutableMapping[str, Any]], plots: Sequence[Any]) -> None:
    """Name the plot a band fills to (F-1430): ``fillBetween["partner"] = {book, y}``.

    The fill target is the plot ``max(offset, 1)`` places after the band's own in the layer's plot
    list, and that list holds a column again where Origin plots it twice (``XPS_in_situ``: measured,
    peak, background, peak, background, background, envelope per book, COM-read plot for plot, 63
    of 63). ``curves`` is deduplicated on ``(book, y, sheet)``, so counting places in it lands one
    or two plots late (the second peak "filled to the envelope"). ``plots`` is the key
    ``(book or sheet, y, sheet)`` of EVERY plot in layer order, the first occurrence of each key
    being the matching curve of ``curves``, which gives the plot's own position and its target's
    identity. A target past the last plot names no partner (the band stays undrawn as before)."""
    for curve, pos in zip(curves, curve_numbers(plots), strict=False):
        fill = curve.get("fillBetween")
        to = pos + max(int(fill.get("offset") or 0), 1) if isinstance(fill, dict) else len(plots)
        if isinstance(fill, dict) and to < len(plots) and plots[to] is not None:
            book, y, sheet = plots[to]
            fill["partner"] = {"book": sheet or book, "y": y}
