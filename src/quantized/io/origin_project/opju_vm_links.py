"""From a graph's map plot to the range a virtual matrix reads (ledger F-677 to F-679).

A virtual matrix ``VM<n>`` is three ``_virtual_series`` dataset records in a row (two
``VM<n>.sub(x|y)`` records, then the matrix itself); the file holds no cells for it. Three links
lead from a plot to its cells, each proven on the whole corpus:

* **plot -> stub.** A map plot's curve token names a dataset id that is NOT a column id: it is
  the 1-based ORDINAL of the matrix's stub among all ``_virtual_series`` records, in file order
  (F-678: 34 of 34 oracle pages, ``[??]!VM<n>`` names equal).
* **stub -> range record.** The stub holds the matrix's object id as a u32 (``70 03`` of Guo's
  ``VM3``): that id keys the packed tail record (``opju_data_ranges``, F-677).
* **range record -> sheet.** The record names the sheet's object id; the sheet's own record
  ``02 01 <b> 04 <u16> <u32 id> 12 80 01 fc c0 ff 89 01 fc c0 ff`` stands exactly 10 bytes after
  the sheet's header marker (``82 02 50 64``), inside its book's page span (F-679: 33 of 33
  sheet ids of the corpus match exactly one record, always at gap 10).

Pure library: bytes in, plain references out. What a range MEANS (which axis, which label row)
is ``opju_vm_axes`` and ``opju_virtual_books``.
"""

from __future__ import annotations

import re
import struct
from dataclasses import dataclass

from quantized.io.origin_project.opju_data_ranges import RangeRecord, read_range_records
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable, opju_pages
from quantized.io.origin_project.opju_sheet_segments import SHEET_MARK, record_segments

__all__ = ["SheetRef", "VmRef", "sheet_refs", "vm_refs"]

_STUB = re.compile(rb"_virtual_series")
_MAIN_FLAGS = frozenset({0xA2, 0xB1})  # the stub head byte of a matrix; ``84`` is a sub-dataset
_FLAG_OFF = 8
_HEAD = 48  # the object id u32 stands within this far after the marker
_TEXT_SPAN = 140
_SUB_NAME = re.compile(rb"([^\x00-\x1f]{1,40})\.sub\([xy]\)\x00")
_SHEET_SIG = re.compile(
    rb"\x02\x01(.)\x04(..)(....)\x12\x80\x01\xfc\xc0\xff\x89\x01\xfc\xc0\xff", re.S
)
_GAP = 10  # a sheet record stands this many bytes after its header marker


@dataclass(frozen=True)
class VmRef:
    """One virtual matrix: its name, the stub head byte, and its range record (when linked)."""

    name: str
    flag: int
    ordinal: int
    record: RangeRecord | None
    texts: tuple[str, ...] = ()


@dataclass(frozen=True)
class SheetRef:
    """A sheet by object id: its book and the dataset key its columns carry (``Book`` for the
    first sheet, ``Book@N`` for another)."""

    book: str
    key: str


def _linked(head: bytes, recs: dict[int, RangeRecord]) -> RangeRecord | None:
    """The record whose id the stub holds: an unnamed record with a Z range, exactly one."""
    found = {
        v
        for k in range(len(head) - 3)
        for v in [struct.unpack_from("<I", head, k)[0]]
        if v in recs and recs[v].name == "" and any(g.name == "Z" for g in recs[v].ranges)
    }
    return recs[next(iter(found))] if len(found) == 1 else None


def _texts(head: bytes) -> tuple[str, ...]:
    """The length-prefixed NUL-terminated strings of a stub head, in order: the X role's text,
    the Y role's text, the Z title (a role's text is its label-row source or its title)."""
    out: list[str] = []
    q = 8
    while q + 5 < len(head):
        (n,) = struct.unpack_from("<I", head, q)
        raw = head[q + 4 : q + 4 + n]
        if 2 <= n <= 48 and len(raw) == n and raw[-1] == 0 and 0 not in raw[:-1]:
            try:
                out.append(raw[:-1].decode("utf-8"))
                q += 4 + n
                continue
            except UnicodeDecodeError:
                pass
        q += 1
    return tuple(out)


def vm_refs(b: bytes, *, link: bool = True) -> dict[int, VmRef]:
    """``{ordinal: VmRef}`` of every matrix stub of the file (1-based, stub order). Empty without
    a stub. The name is the one the two preceding sub-dataset records agree on (they never disagree
    in the corpus); without sub-datasets it is ``VM<ordinal>``.
    ``link=False`` skips the tail records (names and ordinals only)."""
    stubs = [m.end() for m in _STUB.finditer(b)]
    if not stubs:
        return {}
    recs = read_range_records(b) if link else {}
    out: dict[int, VmRef] = {}
    for i, end in enumerate(stubs):
        flag = b[end + _FLAG_OFF] if end + _FLAG_OFF < len(b) else 0
        if flag not in _MAIN_FLAGS:
            continue
        names = {
            n
            for j in (i - 1, i - 2)
            if j >= 0
            for n in _SUB_NAME.findall(b[max(0, stubs[j] - 80) : stubs[j]])
        }
        if len(names) > 1:
            continue
        # a matrix with no sub-dataset records (no X, no Y) names itself nowhere near its stub
        name = names.pop().decode("utf-8", "replace") if names else f"VM{i + 1}"
        out[i + 1] = VmRef(
            name,
            flag,
            i + 1,
            _linked(b[end : end + _HEAD], recs),
            _texts(b[end : end + _TEXT_SPAN]),
        )
    return out


def sheet_refs(b: bytes, table: ColumnIdTable, off_sheet: dict[int, str]) -> dict[int, SheetRef]:
    """``{sheet object id: SheetRef}`` for every sheet whose position in its book is proven: the
    sheet record 10 bytes behind a header marker, the marker's rank within the book's page span,
    and the dataset key every column of that rank's segment agrees on (``off_sheet``)."""
    pages = opju_pages(b)
    bounds = [*pages, (len(b), "")]
    segs = record_segments(b, table.ids)
    out: dict[int, SheetRef] = {}
    clash: set[int] = set()
    for m in _SHEET_SIG.finditer(b):
        sid = struct.unpack("<I", m.group(3))[0]
        s = m.start()
        span = next(
            ((o, n, e[0]) for (o, n), e in zip(bounds, bounds[1:], strict=False) if o <= s < e[0]),
            None,
        )
        if span is None:
            continue
        start, book, end = span
        marks = [x.start() for x in SHEET_MARK.finditer(b, start, end)]
        before = [x for x in marks if x < s]
        if not before or s - before[-1] != _GAP:
            continue
        cols = segs.get((book, len(before) - 1), [])
        keys = {off_sheet.get(c) or book for c in cols}
        if len(keys) != 1:
            continue
        ref = SheetRef(book, keys.pop())
        if sid in out and out[sid] != ref:
            clash.add(sid)
        out[sid] = ref
    return {k: v for k, v in out.items() if k not in clash}
