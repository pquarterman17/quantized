"""The data-range records of an ``.opju``: which sheet cells an object reads (ledger F-677).

Near the end of the file a packed table (``80|k`` = k+3 zeros, ``C0|k`` = k+3 copies of the
next byte, the grammar of ``opju_map_scale.expand_tokens``) holds one GROUP per object that
reads a range of a worksheet: a virtual matrix, a fit, an operation. Expanded, a group is a
chain of tagged chunks ``<tag> 11 11 11 <body>``:

```
27  00 00 01 00 | id u32 | n u32 | n bytes = n/4 u32 object ids of the sheet(s) it reads
33  05 00 01 00 | len u32 | name (NUL included)     a sub-dataset's name (VM3__0); VM3 has none
34  03 00 01 00 | r1 c1 r2 c2 (4 x i32) | len u32 | name    one range, named X, Y, Z ...
```

``id`` equals the u32 the object's own dataset stub holds (``_virtual_series`` head), so the
link from a dataset to its ranges is by id, never by order or size. Rows and columns count
from 0; a NEGATIVE row is a label row of the sheet (Long Name, Units, Comments, a user
parameter), and ``-1`` as an end means "to the last".

Pure library: bytes in, plain records out. Nothing here claims what a range MEANS beyond its
numbers.
"""

from __future__ import annotations

import re
import struct
from dataclasses import dataclass

from quantized.io.origin_project.opju_map_scale import expand_tokens

__all__ = ["DataRange", "RangeRecord", "read_range_records"]

_SIG = re.compile(rb"[\x26\x27\x33\x34]\x11\x11\x11")
_RAW_SIG = re.compile(
    rb"[\x26\x27\x33\x34]\xc0\x11"
)  # the same tags, ``11 11 11`` packed as one run
_MARGIN = 96  # the stream is entered up to this far before its first signature, then re-aligns
_GAP = 4000  # raw signatures further apart than this are separate tables
_MAX_STREAM = 400_000


@dataclass(frozen=True)
class DataRange:
    """One named range: ``(r1, c1)`` to ``(r2, c2)``, rows and columns from 0."""

    name: str
    r1: int
    c1: int
    r2: int
    c2: int


@dataclass(frozen=True)
class RangeRecord:
    """An object's ranges: its id, the sheet object ids it reads, its own name (a sub-dataset
    only) and its ranges in file order."""

    object_id: int
    sheet_ids: tuple[int, ...]
    name: str
    ranges: tuple[DataRange, ...]


def _tables(b: bytes) -> list[tuple[int, int]]:
    """``(first, last)`` raw offsets of each cluster of packed signatures."""
    pos = [m.start() for m in _RAW_SIG.finditer(b)]
    out: list[tuple[int, int]] = []
    for p in pos:
        if out and p - out[-1][1] <= _GAP:
            out[-1] = (out[-1][0], p)
        else:
            out.append((p, p))
    return out


def _stream(b: bytes, first: int, last: int) -> bytes:
    """The expanded table of one cluster, entered where the most chunks come out well formed."""
    best = b""
    best_n = -1
    for start in range(max(0, first - _MARGIN), first):
        e = expand_tokens(b, start, min(_MAX_STREAM, 40 * (last - first + 400)))
        n = len(_SIG.findall(e))
        if n > best_n:
            best, best_n = e, n
    return best


def _entry(e: bytes, p: int, end: int) -> DataRange | None:
    if p + 8 + 16 + 4 > end:
        return None
    r1, c1, r2, c2 = struct.unpack_from("<4i", e, p + 8)
    (n,) = struct.unpack_from("<I", e, p + 24)
    raw = e[p + 28 : p + 28 + n]
    if not 1 <= n <= 64 or len(raw) != n or raw[-1] != 0 or 0 in raw[:-1]:
        return None
    try:
        return DataRange(raw[:-1].decode("utf-8"), r1, c1, r2, c2)
    except UnicodeDecodeError:
        return None


def read_range_records(b: bytes) -> dict[int, RangeRecord]:
    """Every range record of the file by object id. An id that appears twice with different
    content (it cannot be told apart) is dropped, never guessed."""
    found: dict[int, RangeRecord] = {}
    clash: set[int] = set()
    for first, last in _tables(b):
        e = _stream(b, first, last)
        sigs = [(m.start(), e[m.start()]) for m in _SIG.finditer(e)]
        cur: dict[str, object] | None = None
        for k, (p, tag) in enumerate(sigs):
            end = sigs[k + 1][0] if k + 1 < len(sigs) else len(e)
            if tag == 0x27 and p + 17 <= end:
                if cur is not None:
                    _put(found, clash, cur)
                oid, n = struct.unpack_from("<II", e, p + 8)
                refs = e[p + 16 : p + 16 + n]
                ok = n % 4 == 0 and len(refs) == n and n <= 256
                cur = {
                    "id": oid,
                    "sheets": struct.unpack(f"<{n // 4}I", refs) if ok else (),
                    "name": "",
                    "ranges": [],
                }
            elif (
                cur is not None
                and tag == 0x33
                and p + 12 <= end
                and e[p + 4 : p + 8] == b"\x05\x00\x01\x00"
            ):
                (n,) = struct.unpack_from("<I", e, p + 8)
                raw = e[p + 12 : p + 12 + n]
                if 1 < n <= 64 and len(raw) == n and raw[-1] == 0:
                    cur["name"] = raw[:-1].decode("utf-8", "replace")
            elif cur is not None and tag == 0x34:
                got = _entry(e, p, end)
                if got is not None:
                    ranges = cur["ranges"]
                    assert isinstance(ranges, list)
                    ranges.append(got)
        if cur is not None:
            _put(found, clash, cur)
    return {k: v for k, v in found.items() if k not in clash}


def _put(found: dict[int, RangeRecord], clash: set[int], cur: dict[str, object]) -> None:
    sheets = cur["sheets"]
    ranges = cur["ranges"]
    assert isinstance(sheets, tuple) and isinstance(ranges, list)
    oid = cur["id"]
    assert isinstance(oid, int)
    rec = RangeRecord(oid, sheets, str(cur["name"]), tuple(ranges))
    if oid in found and found[oid] != rec:
        clash.add(oid)
    found[oid] = rec
