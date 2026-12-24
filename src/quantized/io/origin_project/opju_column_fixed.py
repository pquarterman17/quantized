"""``.opju`` column records read at their FIXED offsets (any column format).

A worksheet column's windows-section record (the id record
``opju_figure_curves.column_id_table`` reads) is the ``.opj`` column
property block written in CPYUA's zero-eliding sparse grammar
(``curve_style_color``: ``<0x80+k> <len> <len literals>`` skips ``k + 3``
zeros; ``<0xc0+k> <b>`` repeats; ``<len < 0x80> <literals>`` continues).
Expanded from the record's first chunk, the fields sit at fixed offsets:

```
 4  u16  column id
17  u8   designation code   0 Y  1 disregard  2 Y-error  3 X
                            4 label  5 Z  6 X-error  (7, 8: LabTalk types 8, 9)
18  ...  short name, NUL-terminated
30  u8   display format     0 numeric  1 text  3 date  9 text & numeric
35  u16  associated column id (a Y's X; an error/Z/label column's Y)
37  u8   flags  0x01 X/Y-like, 0x10 error column, 0x20 text-capable format
38  u8   0x40 disregard, 0x50 X, 0x60 every other code; 0x01 text & numeric
```

**Why this exists.** The field walk ``opju_figure_curves`` shipped with
requires a ``<tag> 01 09`` field right after the name and a ``21 51`` /
``21 61`` / ``30 61`` designation marker: that is offset 30 = 9 and the
0x20/0x01 format flags, i.e. it reads only **Text & Numeric** columns --
Origin's default for a column typed in the GUI, but not for a column whose
format is Numeric (``01 50`` / ``01 60`` / ``10 60``, no ``09``), which is
what a book filled over COM or LabTalk gets. All 231 plot-corpus specimens
(``tools/plot_corpus``) are Numeric, so their id table came back empty;
the real corpus holds 617 such records in 50 files.

**Evidence (Origin 2026b Student COM, 2026-11-15).** A matched pair -- the
same 8-column book (LabTalk types 4 1 3 7 6 5 2 1) saved once with every
column ``format = 1`` and once ``format = 9`` -- differs only at offsets 30,
37 bit 0x20 and 38 bit 0x01; offset 17 reads 3 0 2 6 5 4 1 0 in both, and
``wks.col.type`` of ``designations.opju`` and Altaxo
``WksDifferentDiagramAssoc.opju`` (36 columns, 4 formats) agrees with the
code table above on every column. Codes 1, 4, 5, 6 are disregard, label,
Z and X-error -- NOT the label / Z / X-error the marker reader in
``windows_opju`` used to assume for ``21 41`` / ``20 61`` (it now reads
this code: ``opju_marker_designations``, decode-plan item 72). Codes 7 and 8
(group, subject) are COM-proven on specimen books too.

Only Y, Y-error and X records are returned (the designations the field walk
admits), and only when the code, the 0x11 bits of offset 37 and the high
nibble of offset 38 agree -- three independent checks standing in for the
marker the field walk anchors on. Everything else is ``None``: fail closed.
"""

from __future__ import annotations

import re
from collections.abc import Collection

__all__ = [
    "DESIGNATION_CODES",
    "dotted_name",
    "expand_record",
    "fixed_column_record",
    "record_code",
    "record_name",
    "record_prefix",
]

_PREFIX = 39  # through offset 38
DESIGNATION_CODES = {
    0: "Y",
    1: "disregard",
    2: "Y-error",
    3: "X",
    4: "label",
    5: "Z",
    6: "X-error",
    7: "group",  # LabTalk wks.col.type 8 (COM specimen, decode-plan item 72)
    8: "subject",  # LabTalk wks.col.type 9
}
_ADMITTED = {0: "Y", 2: "Y-error", 3: "X"}
# code -> (offset 37 & 0x11, offset 38 & 0xf0)
_FLAGS = {
    0: (0x01, 0x60),
    1: (0x01, 0x40),
    2: (0x10, 0x60),
    3: (0x01, 0x50),
    4: (0x00, 0x60),
    5: (0x00, 0x60),
    6: (0x10, 0x60),
}
_NAME_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_]*\Z")


def record_prefix(
    b: bytes, off: int, length: int = _PREFIX, *, partial: bool = False
) -> tuple[bytes, bytes] | None:
    """Expand the sparse record whose first chunk is at ``off``: ``(bytes,
    literal mask)`` for offsets ``[0, length)``, or ``None`` when the stream
    ends or meets an unknown escape first (``partial``: what was expanded up
    to that point, its mask marking only the literals actually read)."""
    got = expand_record(b, off, length, partial=partial)
    return None if got is None else (got[0], got[1])


def expand_record(
    b: bytes, off: int, length: int = _PREFIX, *, partial: bool = False
) -> tuple[bytes, bytes, list[int]] | None:
    """``record_prefix`` plus, per expanded offset, the stream position its
    literal was read from (``-1`` for an elided zero)."""
    buf = bytearray(length)
    lit = bytearray(length)
    src = [-1] * length
    pos, p, n = 0, off, len(b)
    while pos < length:
        if p >= n:
            return (bytes(buf), bytes(lit), src) if partial else None
        t = b[p]
        if 0x80 <= t <= 0xBF and p + 1 < n and b[p + 1] >= 0x80:
            pos, p = pos + t - 0x80 + 3, p + 1  # zeros, then another run: no literals (F-1534)
            continue
        if 0x80 <= t <= 0xBF:
            if p + 2 > n or p + 2 + b[p + 1] > n:
                return (bytes(buf), bytes(lit), src) if partial else None
            ln = b[p + 1]
            pos += t - 0x80 + 3
            first, p = p + 2, p + 2 + ln
            chunk = b[first:p]
        elif t >= 0xC0:  # 0xc0 + k, k in 0..63: k + 3 copies (a name may hold 11 equal letters)
            if p + 2 > n:
                return (bytes(buf), bytes(lit), src) if partial else None
            chunk, p = bytes([b[p + 1]]) * (t - 0xC0 + 3), p + 2
            first = -1  # a repeat: no one stream position per offset
        elif 0 < t < 0x80:
            if p + 1 + t > n:
                return (bytes(buf), bytes(lit), src) if partial else None
            first, p = p + 1, p + 1 + t
            chunk = b[first:p]
        else:
            return (bytes(buf), bytes(lit), src) if partial else None
        for i, v in enumerate(chunk):
            if pos + i < length:
                buf[pos + i] = v
                lit[pos + i] = 1
                src[pos + i] = first + i if first >= 0 else -1
        pos += len(chunk)
    return bytes(buf), bytes(lit), src


def record_name(buf: bytes, lit: bytes) -> str | None:
    """The short name at offsets 18..28 of an expanded column record, or
    ``None``. The field holds 11 characters and a NUL: Origin cuts a longer
    name there (``Wavelengthnm.`` is stored ``Wavelengthn``; COM, 2026b), so
    an 11-character name may be a cut one and is not read -- fail closed."""
    end = buf.find(b"\x00", 18, 29)
    if end <= 18 or not all(lit[18:end]) or any(buf[end:30]):
        return None
    try:
        name = buf[18:end].decode("ascii")
    except UnicodeDecodeError:
        return None
    return name if _NAME_RE.match(name) else None


def dotted_name(buf: bytes, lit: bytes, dotted: Collection[str]) -> str | None:
    """The one dotted column name the record's name field can be: equal to it, or (an 11-character
    field, Origin cuts a longer name there) its beginning. Two candidates, or none: ``None``."""
    end = buf.find(b"\x00", 18, 30)
    if not dotted or end <= 18 or not all(lit[18:end]) or any(buf[end:30]):
        return None
    try:
        raw = buf[18:end].decode("ascii")
    except UnicodeDecodeError:
        return None
    found = [c for c in dotted if c == raw or (len(raw) == 11 and c.startswith(raw))]
    return found[0] if len(found) == 1 else None


def fixed_column_record(
    b: bytes, off: int, dotted: Collection[str] = ()
) -> tuple[str, str, int | None] | None:
    """``(short name, designation, associated id)`` of the column record
    whose first chunk is at ``off``, or ``None`` (module docstring). The
    associated id is returned for a Y column only (its X partner), as the
    field walk does. ``dotted``: the dotted column names of the record's book (F-511), which a
    name this reader cannot read (cut at 11 characters, or ending in a dot) is resolved against."""
    got = record_prefix(b, off)
    if got is None:
        return None
    buf, lit = got
    code = buf[17]
    if code not in _ADMITTED or (buf[37] & 0x11, buf[38] & 0xF0) != _FLAGS[code]:
        return None
    if buf[37] & ~0x31 or buf[38] & 0x0E:
        return None
    name = record_name(buf, lit) or dotted_name(buf, lit, dotted)
    if name is None:
        return None
    partner = int.from_bytes(buf[35:37], "little") if code == 0 else None
    return name, _ADMITTED[code], partner or None


def record_code(b: bytes, off: int) -> int | None:
    """The designation code (offset 17) of the column record at ``off``, or
    ``None`` when the record does not expand or its name does not decode."""
    got = record_prefix(b, off)
    if got is None or record_name(*got) is None:
        return None
    return got[0][17]
