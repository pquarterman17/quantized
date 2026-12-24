"""Header-driven decode of ``.opj`` (CPYA) datasets — typed cells, used rows.

The datasets section is ``[header][data][NULL]`` per dataset. The header
(115 B at CPYA 4.2656, 123 B at 4.2673, 140 B at 4.2878-4.2946 — the
Origin 7 and Origin 8 eras — and 147 B from 4.3116 on) states how to read
its data block, at offsets that are the SAME in all four sizes:

======  ====================================================================
0x16    type flags — ``0x02`` on the "half width" numerics (float32,
        int16); ``0x20`` on Text and Text & Numeric columns AND on 1-byte
        integers (so ``0x20`` alone does not mean "string": it tells Text
        from a real column only when the value kind at 0x17 is ``0``)
0x17    high nibble = plot designation, LOW nibble = value kind:
        ``0`` real (or Text when 0x16 has ``0x20``), ``1`` Text & Numeric,
        ``2`` complex, ``8`` integer
0x19    u32 allocated rows
0x1D    u32 first used row
0x21    u32 used-row END (index one past the last used row)
0x3D    u8 bytes per row (1/2/4/8/10/16, wider for Text and long T&N)
0x3F    ``0x08`` = unsigned integer
0x52    u16 object id of the column this one is plotted against (its X; a
        Y-error column names its Y), ``0`` for none — the id is the u16 at
        0x04 of that column's property block in the windows section
        (``opj_sheets``, which binds a dataset's ``@N`` to its sheet by it)
0x58    NUL-terminated dataset name (``<Book>_<Col>[@sheet]``; a matrix is
        just ``<Book>[@sheet]``)
======  ====================================================================

``len(data) == allocated_rows * bytes_per_row`` holds for every worksheet
and matrix dataset in the 49-file public specimen corpus (1338 of 1358
headers; the rest are empty slots and function datasets) and is the
positive control this module decodes on: a header that parses but
whose data block is a different size (Origin's *function* datasets) is
never decoded.

Cell shapes: float64/float32/int8-16-32 little-endian; complex = two
float64; Text = NUL-terminated string; Text & Numeric = ``<u16 tag>`` then
either a float64 (tag 0) or a NUL-terminated string (tag 1) in the rest of
the row. A blank cell is the ``ORIGIN_MISSING`` double, or an empty tag-1
string (integers and float32 have no blank). Rows at or past the used-row
end are allocation, not data, and are not returned — unless one of them
holds a value, in which case the header is wrong and the value wins
(:func:`_row_range`).

Clean-room: byte layout from specimen bytes, expected VALUES from the
Altaxo / liborigin / LabPlot test suites (no GPL code consulted) — evidence
and corpus counts in ``docs/origin_project_format.md`` §3.1.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass, field
from typing import Literal

import numpy as np
from numpy.typing import NDArray

from quantized.io.origin_project.container import ORIGIN_MISSING
from quantized.io.origin_project.outside_rows import split_rows

__all__ = [
    "DatasetHeader",
    "DecodedDataset",
    "decode_dataset",
    "format_number",
    "parse_dataset_header",
]

Kind = Literal["float64", "float32", "int", "complex", "text", "text_numeric"]

_NAME_OFFSET = 0x58
_PRINTABLE = frozenset(range(0x20, 0x7F)) | frozenset(range(0xA0, 0x100))
_INLINE_PRINTABLE = frozenset(range(0x20, 0x7F))
_REPORT_REFERENCE = "cell://"  # Origin's report-cell link syntax
_INT_DTYPES = {
    (1, False): "i1", (2, False): "<i2", (4, False): "<i4",
    (1, True): "u1", (2, True): "<u2", (4, True): "<u4",
}  # fmt: skip


@dataclass(frozen=True)
class DatasetHeader:
    """The fields of a dataset header this reader acts on (module docstring)."""

    name: str
    type_flags: int
    kind_flags: int
    total_rows: int
    first_row: int
    used_rows: int
    elem_size: int
    unsigned: bool
    x_ref: int = 0
    # first_row / used_rows are the window record's (``opj_window_rows``): they
    # are the rows Origin displays, not the header's claim (``_row_range``)
    proven: bool = False
    # an older quantized export wrote the column (``writer_blocks.is_template_block``): its
    # used-row end may be the constant 161 whatever the column holds
    own_export: bool = False

    @property
    def data_size(self) -> int:
        return self.total_rows * self.elem_size

    @property
    def kind(self) -> Kind | None:
        """The value kind, or None for a combination no oracle covers."""
        low, size = self.kind_flags & 0x0F, self.elem_size
        if low == 0x01:
            return "text_numeric" if size >= 10 else None
        if low == 0x08:
            return "int" if size in (1, 2, 4) else None
        if low == 0x02:
            return "complex" if size == 16 else None
        if low != 0x00:
            return None
        if self.type_flags & 0x20:
            return "text"
        if size == 8:
            return "float64"
        return "float32" if size == 4 else None


def parse_dataset_header(payload: bytes) -> DatasetHeader | None:
    """``payload`` as a dataset header, or None when it is not one.

    Recognition is structural, not by block size, so a future header length
    still parses: the name sits at 0x58, and the bytes that are zero in all
    1358 corpus headers (0x00-0x01, 0x13, 0x40-0x47, 0x54-0x57) are zero.
    Byte 0x12 is NOT gated: ``Book12_C`` of SuperlatticeFits.opj sets it and
    is otherwise a valid Text & Numeric header (oracle-confirmed), so "zero
    in every header seen" was a statistic about the corpus, not a property
    of the format. The remaining zero-byte gates stay until a specimen
    likewise proves them wrong -- a set byte there is diagnosed per book
    (``origin_columns_lost``), never dropped silently. Beyond the gates, the
    structure decides: a printable name, a non-zero element size and, at
    decode time, a data block of exactly ``total * elem`` bytes. The
    synthetic fixtures older tests build (a name 40 bytes in, no
    fields) fail this on length and keep the legacy content-sniffing path.

    The row counts are NOT validated here: a header whose used range does
    not fit its allocation is still a header (the walk must not lose its
    place on one); :func:`_row_range` decides what such a claim is worth.
    """
    if len(payload) < _NAME_OFFSET + 2 or payload[0] or payload[1]:
        return None
    if payload[0x13] or any(payload[0x40:0x48]) or any(payload[0x54:0x58]):
        return None
    end = payload.find(b"\x00", _NAME_OFFSET)
    if end <= _NAME_OFFSET:
        return None
    raw_name = payload[_NAME_OFFSET:end]
    if not all(c in _PRINTABLE for c in raw_name):
        return None
    total, first, used = struct.unpack_from("<III", payload, 0x19)
    elem = payload[0x3D]
    if elem == 0:
        return None
    return DatasetHeader(
        name=raw_name.decode("latin1"),
        type_flags=payload[0x16],
        kind_flags=payload[0x17],
        total_rows=total,
        first_row=first,
        used_rows=used,
        elem_size=elem,
        unsigned=bool(payload[0x3F] & 0x08),
        x_ref=struct.unpack_from("<H", payload, 0x52)[0],
    )


@dataclass
class DecodedDataset:
    """One dataset's cells over rows ``[0, end)`` (:func:`_row_range`).

    ``numeric`` is float64 with NaN for a blank or a text cell; ``text`` is
    one string per row (a numeric cell of a mixed column rendered by
    :func:`format_number`); ``report`` is the report-sheet bucket (see
    :func:`_decode_text_numeric`); ``imag`` the imaginary part of a complex
    column. ``problem`` set means nothing was decoded, and why.
    """

    numeric: NDArray[np.float64] | None = None
    text: list[str] | None = None
    report: list[str] | None = None
    imag: NDArray[np.float64] | None = None
    # values outside the displayed rows (``outside_rows``), and how many text or
    # complex cells there are left blank; only with a ``proven`` row range
    outside: NDArray[np.float64] | None = None
    dropped: int = 0
    problem: str | None = None
    notes: list[str] = field(default_factory=list)


def format_number(value: float) -> str:
    """A numeric cell as text, for the text view of a mixed column: the
    shortest 15-significant-digit form (1.1 -> "1.1"), blank for NaN."""
    return "" if value != value else f"{value:.15g}"


def _cstr(row: bytes) -> str:
    return row.split(b"\x00", 1)[0].decode("latin1")


def _row_range(h: DatasetHeader, blank: NDArray[np.bool_]) -> tuple[int, int]:
    """The rows to return, as ``(first, end)``.

    The header's used range is a CLAIM, and it is only ever allowed to
    remove blank cells: ``end`` is the header's used-row end (clamped to the
    allocation), pushed out to cover the last non-blank cell if that lies
    past it; ``first`` is the header's first used row, pulled in likewise.
    (Rows the window record states are exact and used as they are.)

    In every specimen Origin wrote the claim is exact (no non-blank cell
    past a used-row end anywhere in the public corpus), so this changes
    nothing there. It matters for a header that is wrong: until 2026-11
    quantized's own ``.opj`` writer filled the allocated-row field and left
    0x21 at a template constant, so the files it wrote claim 161 used rows
    whatever they hold.
    Trusting the field would truncate those; never trusting it would bring
    the allocation padding back. No stored value is dropped either way: what
    ``blank`` marks is a missing value, an empty text cell or, past the
    used-row end of a Text & Numeric column that quantized did not write, a
    row of zero bytes (allocation Origin never filled, F-1541; an integer
    column has no such mark, so its zeros past that end go too).
    """
    end = min(h.used_rows, h.total_rows)
    first = min(h.first_row, end)
    if h.proven:  # Origin's own displayed rows: values outside them are ``outside``
        return first, end
    filled = np.flatnonzero(~blank)
    if filled.size:
        end = max(end, int(filled[-1]) + 1)
        first = min(first, int(filled[0]))
    return first, end


def _numbers(
    h: DatasetHeader,
    vals: NDArray[np.float64],
    first: int,
    end: int,
    out: DecodedDataset,
    *,
    no_blank: bool = False,
) -> NDArray[np.float64]:
    """The rows of ``vals`` to return; a proven range moves the values outside
    it to ``out.outside`` (``outside_rows.split_rows``)."""
    if not h.proven:
        return vals[:end]
    shown, out.outside = split_rows(vals, first, end, no_blank=no_blank)
    return shown


def _legacy_inline_text(value: bytes) -> str | None:
    """A tag-0 cell holding text instead of a float64 — the shape
    ``container.decode_inline_text`` was pinned on (``hc2convert.opj``'s 58
    literal ``"NaN"`` columns: ``4e 61 4e 00 01 00 00 00``). No public
    specimen has it, so it is kept exactly as that decoder defined it and
    only consulted for a cell whose float64 reading is implausible."""
    nul = value.find(b"\x00")
    if nul <= 0:
        return None
    prefix, tail = value[:nul], value[nul + 1 :]
    if not all(c in _INLINE_PRINTABLE for c in prefix):
        return None
    if tail and not (tail[0] in (0x00, 0x01) and not any(tail[1:])):
        return None
    return prefix.decode("latin1")


def _wrecked(values: NDArray[np.float64]) -> NDArray[np.bool_]:
    mag = np.abs(values)
    with np.errstate(invalid="ignore"):
        out = np.isfinite(values) & (((mag < 1e-290) & (values != 0.0)) | (mag > 1e290))
    return np.asarray(out, dtype=bool)


def _checked_doubles(values: NDArray[np.float64], out: DecodedDataset) -> None:
    """Blank (in place) the float64 cells no measurement holds — denormals
    and magnitudes past 1e290 — and say how many.

    This is a per-CELL backstop, never a verdict on the column: the header
    declares these cells float64 and the data block is exactly the declared
    size, so the column IS a float64 column whatever a cell holds. (The
    legacy walk had no header and used the same test to tell a float64
    column from text read as float64; applied here it threw away a whole
    five-row column for one cell of 1e-300.)
    """
    bad = _wrecked(values)
    n_bad = int(bad.sum())
    if n_bad:
        values[bad] = np.nan
        out.notes.append(f"{n_bad} implausible float64 cell(s) blanked")


def _decode_text_numeric(h: DatasetHeader, data: bytes, out: DecodedDataset) -> None:
    """Text & Numeric: per-row ``<u16 tag>`` + float64 (0) or string (1).

    Where the cells go: no text at all -> ``numeric``; any text -> ``text``
    (plus ``numeric`` when numbers are present too, text cells NaN). The one
    exception is the report-sheet bucket: a column whose every allocated row
    is a string AND that holds at least one ``cell://`` reference — the link
    syntax Origin's FitLinear / NLFit report sheets are made of — goes to
    ``report``. The marker is the reference, not the width: a wide all-text
    column of the user's own labels is a text column. (All 26 wide all-text
    columns of the public corpus carry a ``cell://`` cell, and no column
    outside that set does.)
    """
    size = h.elem_size
    rec = np.frombuffer(data, dtype=np.uint8).reshape(h.total_rows, size)
    tags = rec[:, 0].astype(np.uint16) | (rec[:, 1].astype(np.uint16) << 8)
    if bool(np.any(tags > 1)):
        out.problem = "unknown Text & Numeric cell tag"
        return
    is_text = tags == 1
    all_text = bool(np.all(is_text))
    values = np.ascontiguousarray(rec[:, 2:10]).view("<f8").reshape(h.total_rows).copy()
    missing = ~is_text & (values == ORIGIN_MISSING)
    blank = np.where(is_text, rec[:, 2] == 0, missing)
    # Past the used-row end a row of zero bytes is allocation Origin never filled, not the number 0:
    # it reads back missing (COM, all 176 such columns it could open; ledger F-1541). Not in an
    # older quantized export: there that end is a constant and the zeros are the user's numbers.
    if not h.own_export:
        blank[h.used_rows :] |= ~rec[h.used_rows :].any(axis=1)
    first, end = _row_range(h, blank)
    values[is_text | missing] = np.nan
    if not h.proven:
        values = values[:end]
    strings: dict[int, str] = {}
    # A string longer than the record's inline slot is stored as a 4-byte
    # marker (<n> <02|7f> 7f 7f) followed by only the first part of the text
    # (hc2convert.opj column A: every such cell is a strict prefix of the
    # Origin-exported string). That prefix is not the value, so the cell is
    # blanked and counted rather than returned as if it were complete.
    marked = np.isin(rec[:, 3], (0x02, 0x7F)) & (rec[:, 4] == 0x7F) & (rec[:, 5] == 0x7F)
    overflow = is_text & marked
    for k in np.flatnonzero(is_text & (rec[:, 2] != 0)):
        strings[int(k)] = "" if overflow[k] else _cstr(rec[k, 2:].tobytes())
    if int(overflow.sum()):
        out.notes.append(f"{int(overflow.sum())} overflow text cell(s) not decoded")
    for k in np.flatnonzero(_wrecked(values)):
        legacy = _legacy_inline_text(rec[k, 2:10].tobytes())
        if legacy is not None:
            strings[int(k)] = legacy
            values[k] = np.nan
    if all_text and any(s.startswith(_REPORT_REFERENCE) for s in strings.values()):
        out.report = [strings.get(k, "") for k in range(end)]
        return
    if h.proven:
        out.dropped = sum(1 for k, s in strings.items() if s and not first <= k < end)
        strings = {k: s for k, s in strings.items() if first <= k < end}
    _checked_doubles(values, out)
    values = _numbers(h, values, first, end, out)
    has_numbers = bool(np.any(np.isfinite(values)))
    if strings:
        out.text = [strings.get(k) or format_number(float(values[k])) for k in range(end)]
    if has_numbers or out.outside is not None or not strings:
        out.numeric = values


def decode_dataset(h: DatasetHeader, data: bytes) -> DecodedDataset:
    """Decode ``data`` as ``h`` describes. Never guesses: an unsupported
    kind or a size mismatch returns a :class:`DecodedDataset` whose
    ``problem`` says why and whose value fields are all None."""
    out = DecodedDataset()
    kind = h.kind
    if len(data) != h.data_size:
        out.problem = f"data block is {len(data)} B, header says {h.data_size} B"
        return out
    if kind is None:
        out.problem = (
            f"unsupported value type (flags {h.type_flags:#04x}/{h.kind_flags:#04x}, "
            f"{h.elem_size} B per row)"
        )
        return out
    total = h.total_rows
    if kind == "text_numeric":
        _decode_text_numeric(h, data, out)
    elif kind == "text":
        heads = np.frombuffer(data, dtype=np.uint8).reshape(total, h.elem_size)[:, 0]
        first, end = _row_range(h, heads == 0)
        cells = [_cstr(data[k * h.elem_size : (k + 1) * h.elem_size]) for k in range(end)]
        if h.proven:
            out.dropped = int(np.count_nonzero(heads[:first]) + np.count_nonzero(heads[end:]))
            cells[:first] = [""] * first
        out.text = cells
    elif kind == "complex":
        pairs = np.frombuffer(data, dtype="<f8", count=2 * total).reshape(total, 2).copy()
        missing = pairs == ORIGIN_MISSING
        blank = missing[:, 0] & (missing[:, 1] | (pairs[:, 1] == 0.0))
        first, end = _row_range(h, blank)
        pairs[missing] = np.nan
        if h.proven:
            blank |= ~pairs.any(axis=1)  # an unfilled row reads 0 + 0i
            out.dropped = int(np.count_nonzero(~blank[:first]) + np.count_nonzero(~blank[end:]))
            pairs[:first] = np.nan
        real = np.ascontiguousarray(pairs[:end, 0])
        imag = np.ascontiguousarray(pairs[:end, 1])
        _checked_doubles(real, out)
        _checked_doubles(imag, out)
        out.numeric, out.imag = real, imag
    elif kind == "float64":
        vals = np.frombuffer(data, dtype="<f8", count=total).copy()
        missing = vals == ORIGIN_MISSING
        first, end = _row_range(h, missing)
        vals[missing] = np.nan
        vals = vals if h.proven else vals[:end]
        _checked_doubles(vals, out)
        out.numeric = _numbers(h, vals, first, end, out)
    else:
        # float32 and the integers have no blank cell: an unused row reads 0.
        # So 0 is what the row range may trim, and what a row before the
        # first used row is turned to NaN from.
        dtype = "<f4" if kind == "float32" else _INT_DTYPES[(h.elem_size, h.unsigned)]
        vals = np.frombuffer(data, dtype=dtype, count=total).astype(np.float64)
        first, end = _row_range(h, vals == 0.0)
        vals = _numbers(h, vals, first, end, out, no_blank=True)
        vals[:first] = np.nan
        out.numeric = vals
    return out
