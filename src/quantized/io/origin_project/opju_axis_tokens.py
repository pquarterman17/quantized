"""The value-token readers of the ``.opju`` real-corpus axis record (item 33).

Split out of ``opju_axis_real_form`` (the 500-line ceiling when the raw-double span form of F-990
needed room): one reader per token form of a span, each ``(bytes, position, end) -> (value,
consumed)`` or ``None``. Grammar and evidence: ``opju_axis_real_form``'s module docstring.
"""

from __future__ import annotations

import struct

__all__: list[str] = []  # internal to the .opju figures subsystem; imported by name


def _plausible(v: float) -> bool:
    return v == v and (v == 0.0 or 1e-9 <= abs(v) <= 1e9)


def _decode_compact(chunk: bytes) -> float | None:
    """1-3 significant bytes: BE top-N of the double, stored reversed."""
    n = len(chunk)
    be = bytes(reversed(chunk)) + b"\x00" * (8 - n)
    v = struct.unpack(">d", be)[0]
    return v if _plausible(v) else None


def _decode_raw8(chunk: bytes) -> float | None:
    if len(chunk) != 8:
        return None
    v = struct.unpack("<d", chunk)[0]
    return v if _plausible(v) else None


def _real_tagged(b: bytes, p: int, end: int) -> tuple[float, int] | None:
    """``8T nn <nn bytes>``: payload reversed is the double's BE top-``nn``."""
    if p + 2 > end:
        return None
    tag, nn = b[p], b[p + 1]
    if not (0x81 <= tag <= 0x8F) or not (1 <= nn <= 8) or p + 2 + nn > end:
        return None
    v = _decode_compact(b[p + 2 : p + 2 + nn])
    return (v, 2 + nn) if v is not None else None


RUN4 = 4  # `bare` flag bit: the run-of-4 marker ``c1`` is a value token too (F-993)


def _real_rle(b: bytes, p: int, end: int, run4: bool = False) -> tuple[float, int] | None:
    """RLE-compressed 8-byte literal: ``c2`` = run of 5, ``c3`` = run of 6, and with ``run4``
    ``c1`` = run of 4 (``cd c1 cc 03 4c 58 40`` is 97.2; only read in the retry that carries
    the flag, so a record that parsed before reads as it did).

    Lead form (marker at ``p+1``) and run-first form (marker at ``p``); the
    byte after the repeated byte is a context/tag byte and is skipped; literal
    suffix bytes complete the 8-byte LE double (see the module docstring).
    """
    for lead_len in (1, 0):
        mpos = p + lead_len
        if mpos + 3 > end:
            continue
        marker = b[mpos]
        if marker == 0xC2:
            run = 5
        elif marker == 0xC3:
            run = 6
        elif marker == 0xC1 and run4:
            run = 4
        else:
            continue
        suffix_len = 8 - lead_len - run
        tok_end = mpos + 3 + suffix_len
        if suffix_len < 0 or tok_end > end:
            continue
        raw = b[p : p + lead_len] + bytes([b[mpos + 1]]) * run + b[mpos + 3 : tok_end]
        v = struct.unpack("<d", raw)[0]
        if _plausible(v):
            return (v, tok_end - p)
    return None


def _real_rle_trailer(b: bytes, p: int, end: int, run4: bool = False) -> tuple[float, int] | None:
    """An RLE literal followed by ONE trailing subfield byte (a small int, ``04`` observed): the
    run-length twin of `_real_tagged_trailer`, offered only for the last token of a span
    (``9a c2 99 03 c9 3f 04`` is the step 0.2 and its trailer; the separator lead flips to 80)."""
    got = _real_rle(b, p, end, run4)
    if got is None or p + got[1] >= end or not 0x01 <= b[p + got[1]] <= 0x0F:
        return None
    return (got[0], got[1] + 1)


def _real_bare8(b: bytes, p: int, end: int, tag_ok: bool = False) -> tuple[float, int] | None:
    """Bare 8-byte LE literal. A leading byte in the tag range ``0x81..0x8f``
    that failed to decode as a tagged value marks a flag/control position, not
    a literal, unless ``tag_ok``: a fit page's raw-double Y span (F-990,
    ``opju_axis_x_block``) holds literals such as 1.47725 = ``89 41 60 ...``."""
    if p + 8 > end or (0x81 <= b[p] <= 0x8F and not tag_ok):
        return None
    v = _decode_raw8(b[p : p + 8])
    return (v, 8) if v is not None else None


def _real_tagged_trailer(b: bytes, p: int, end: int) -> tuple[float, int] | None:
    """``8T nn <nn-1 value bytes> <trailer>`` — a tagged compact whose payload
    carries ONE trailing subfield byte (a small int, ``02``/``04`` observed).

    Found 2026-07-05 on Hc2's ``80``-lead-separator records: the span's FINAL
    (step) token gains one payload byte and the separator lead flips 81->80
    in lockstep (e.g. ``83 03 14 40 02`` = step 5.0 + trailer 02 on Graph8,
    vs ``83 02 14 40`` on the byte-identical Graph4). Only ever offered for
    the last token of a span (see ``_real_fills``) so it cannot re-split
    ``from``/``to`` values, and the trailer is constrained to a small int.
    """
    if p + 2 > end:
        return None
    tag, nn = b[p], b[p + 1]
    if not (0x81 <= tag <= 0x8F) or not (2 <= nn <= 8) or p + 2 + nn > end:
        return None
    if not 0x01 <= b[p + 2 + nn - 1] <= 0x0F:
        return None
    v = _decode_compact(b[p + 2 : p + 2 + nn - 1])
    return (v, 2 + nn) if v is not None else None


def _real_tagged_lead(b: bytes, p: int, end: int) -> tuple[float, int] | None:
    """``8T nn <nn-1 value bytes> <lead>`` + ``c2``/``c3``: a tagged compact whose
    literal run also carries the LEAD byte of the next (RLE) token, so the
    ``nn`` bytes cannot all be one value (``85 03 e8 3f`` + ``cd c2 cc 03 f0 3f``
    is 0.75 then 1.05, not a 3-byte value ``e8 3f cd``). Consumes the tag, ``nn``
    and ``nn - 1`` value bytes; the lead is left for `_real_rle`'s lead form."""
    if p + 2 > end:
        return None
    tag, nn = b[p], b[p + 1]
    if not (0x81 <= tag <= 0x8F) or not (2 <= nn <= 8) or p + 2 + nn >= end:
        return None
    if b[p + 2 + nn] not in (0xC2, 0xC3):
        return None
    v = _decode_compact(b[p + 2 : p + 1 + nn])
    return (v, 1 + nn) if v is not None else None
