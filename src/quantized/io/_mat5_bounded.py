"""A MATLAB v5 MAT-file with every compressed element inflated under a cap.

``scipy.io.loadmat`` inflates a ``miCOMPRESSED`` variable by the byte count its
own tag declares, so a ~400 KB file whose double-array element declares 400 MiB
of zeros allocates all of it before any size check can run (``whosmat`` reports
only the matrix header's dims, which the file's author controls independently).
:func:`bounded_mat5` walks the top-level tags itself, inflates each compressed
element with ``zlib.decompressobj().decompress(chunk, max_length)`` so the
allocation can never pass the remaining read budget, and returns the file as an
UNCOMPRESSED stream scipy can read safely: a compressed element's inflated
bytes are exactly a ``miMATRIX`` element (tag included). Struct fields live
inside their variable's element, so one cap covers them too.

An element over the cap, or past the whole-file budget, is skipped and
reported; the others still import.

``loadmat`` also sizes cell, struct and char arrays from their declared
dimensions, at any depth, so :func:`_check_matrix` reads each element the way
scipy does and refuses dimensions its bytes cannot account for. A variable the
importer never uses (:func:`_unused_note`) is left out of the stream instead,
so scipy cannot load it and it costs no walk.

Pure layer.
"""

from __future__ import annotations

import io
import struct
import zlib
from pathlib import Path

from quantized.io._hdf5_walk import Budget

__all__ = ["bounded_mat5", "is_mat5"]

_HEADER = 128
_MI_MATRIX, _MI_COMPRESSED = 14, 15
_SLACK = 1 << 16  # element headers, names and padding around the numbers
#: Array entries a file may declare beyond the bytes that hold them, in total.
_SPARE_ENTRIES = 1 << 20
#: Cell and struct-field entries one file may declare: scipy makes an array
#: object for each, far larger than the few bytes (or none) that declare it.
_MAX_OBJECT_ENTRIES = 1 << 21
_MAX_NESTING = 100
# MATLAB array classes (the low byte of the array flags)
_CELL, _STRUCT, _OBJECT, _CHAR, _SPARSE, _FUNCTION, _OPAQUE = 1, 2, 3, 4, 5, 16, 17
_NUMERIC = range(6, 16)
#: Classes the importer only names in a note, by the name ``whosmat`` gives them.
_UNUSED = {
    _CELL: "cell", _OBJECT: "object", _CHAR: "char", _SPARSE: "sparse",
    _FUNCTION: "function",
}
_MAX_UNUSED_NOTES = 20


def is_mat5(head: bytes) -> bool:
    """Whether scipy reads a file starting with ``head`` (128 bytes) as version
    5. Its rule, not the header text: no zero in the first four bytes (that is
    version 4) and major version 1."""
    return len(head) >= _HEADER and 0 not in head[:4] and head[124 + (head[126] == 73)] == 1


class _Matrices:
    """Walks a ``miMATRIX`` element's contents in the order scipy reads them
    (by each sub-element's own tag, not by the parent's byte count)."""

    def __init__(self, data: bytes, order: str) -> None:
        self.data, self.order = data, order

    def u32(self, pos: int) -> int:
        if pos + 4 > len(self.data):
            raise ValueError("an element is cut off")
        return int(struct.unpack_from(self.order + "I", self.data, pos)[0])

    def element(self, pos: int) -> tuple[bytes, int]:
        """A data sub-element (small or full form): its bytes and the next position."""
        first = self.u32(pos)
        if first >> 16:  # small data element: up to 4 bytes inside the tag
            count = first >> 16
            if count > 4:
                raise ValueError("a malformed small element")
            return self.data[pos + 4 : pos + 4 + count], pos + 8
        count = self.u32(pos + 4)
        end = pos + 8 + count
        if end > len(self.data):
            raise ValueError("an element is cut off")
        return self.data[pos + 8 : end], end + (-count % 8)

    def unused_note(self) -> str | None:
        """For a top-level matrix the importer never loads (by its own header:
        any of ``_UNUSED``, or a struct array that is not 1 x 1), the note that
        names it; else None. A logical flag makes ``whosmat`` call any class
        logical, which the importer does load, so such a matrix is walked."""
        if self.u32(0) != _MI_MATRIX or self.u32(4) == 0:
            return None
        flags = self.u32(16)
        kind = flags & 0xFF
        if flags & 0x0200 or (kind != _STRUCT and kind not in _UNUSED):
            return None
        raw, pos = self.element(24)  # the dimensions
        if kind == _STRUCT and len(raw) % 4 == 0:
            if all(dim == 1 for dim in struct.unpack(f"{self.order}{len(raw) // 4}i", raw)):
                return None
        name = self.element(pos)[0].decode("latin1") or "__function_workspace__"
        if kind == _STRUCT:
            return f"{name!r} is not imported: a cell or struct array."
        return f"{name!r} is not imported: MATLAB class {_UNUSED[kind]!r}."

    def matrix(self, pos: int, budget: list[int], depth: int) -> int:
        """Check the matrix whose tag is at ``pos``; the position after it."""
        if self.u32(pos) != _MI_MATRIX:
            raise ValueError("an array holds something that is not an array")
        count = self.u32(pos + 4)
        if count == 0:
            return pos + 8
        return self.contents(pos + 8, budget, depth)

    def contents(self, pos: int, budget: list[int], depth: int) -> int:
        if depth > _MAX_NESTING:
            raise ValueError(f"arrays are nested more than {_MAX_NESTING} deep")
        flags = self.u32(pos + 8)  # the array flags: always 16 bytes
        kind, is_complex = flags & 0xFF, bool(flags & 0x0800)
        pos += 16
        if kind == _OPAQUE:  # no dimensions: three names and one array
            for _ in range(3):
                pos = self.element(pos)[1]
            return self.matrix(pos, budget, depth + 1)
        raw, pos = self.element(pos)
        if len(raw) % 4 or len(raw) > 32 * 4:
            raise ValueError("a malformed dimensions element")
        entries = 1
        for dim in struct.unpack(f"{self.order}{len(raw) // 4}i", raw):
            if dim < 0:
                raise ValueError("a negative dimension")
            entries *= dim
        if kind != _SPARSE and entries > len(self.data) + _SPARE_ENTRIES:
            raise ValueError(f"an array declares {entries:,} entries, far beyond its bytes")
        pos = self.element(pos)[1]  # name
        held = 0  # bytes that hold the entries: not names or padding
        if kind == _CHAR or kind in _NUMERIC:
            for _ in range(2 if is_complex and kind != _CHAR else 1):
                raw, pos = self.element(pos)
                held += len(raw)
        elif kind == _SPARSE:  # stored sparse: its dimensions allocate nothing
            for _ in range(4 if is_complex else 3):
                pos = self.element(pos)[1]
            return pos
        elif kind == _FUNCTION:
            return self.matrix(pos, budget, depth + 1)
        elif kind == _CELL:
            _take_objects(budget, entries)
            start = pos
            for _ in range(entries):
                pos = self.matrix(pos, budget, depth + 1)
            held = pos - start
        elif kind in (_STRUCT, _OBJECT):
            if kind == _OBJECT:
                pos = self.element(pos)[1]  # class name
            raw, pos = self.element(pos)
            width = struct.unpack(self.order + "i", raw)[0] if len(raw) == 4 else 0
            names, pos = self.element(pos)
            if width <= 0:
                raise ValueError("a malformed struct field-name length")
            fields = len(names) // width
            _take_objects(budget, entries * max(fields, 1))
            start = pos
            for _ in range(entries if fields else 0):
                for _ in range(fields):
                    pos = self.matrix(pos, budget, depth + 1)
            held = pos - start
        else:
            raise ValueError(f"an unknown array class {kind}")
        excess = max(entries - held, 0)
        if excess > budget[0]:
            raise ValueError(f"an array declares {entries:,} entries, far beyond its bytes")
        budget[0] -= excess
        return pos


def _take_objects(budget: list[int], n: int) -> None:
    if n > budget[1]:
        raise ValueError(
            f"cell and struct arrays declare more than {_MAX_OBJECT_ENTRIES:,} entries; "
            "save fewer of them or split the file"
        )
    budget[1] -= n


def _check_matrix(element: bytes, order: str, spare: list[int]) -> None:
    """Refuse (ValueError) a top-level ``miMATRIX`` element, tag included,
    whose arrays declare more entries than their bytes hold."""
    _Matrices(element, order).matrix(0, spare, 0)


def _keep(element: bytes, order: str, spare: list[int], unused: list[str]) -> bool:
    """Whether the top-level ``miMATRIX`` element goes on to scipy: checked if
    so, noted in ``unused`` if the importer has no use for it."""
    note = _Matrices(element, order).unused_note()
    if note is None:
        _check_matrix(element, order, spare)
        return True
    unused.append(note)
    return False


def _inflate(chunk: bytes, limit: int) -> bytes:
    inflater = zlib.decompressobj()
    try:
        out = inflater.decompress(chunk, limit + 1)
        if len(out) > limit or inflater.unconsumed_tail:
            raise ValueError("it inflates past the size limit")
        out += inflater.flush()
        if not inflater.eof:
            raise ValueError("the compressed stream is cut off")
        return out
    except zlib.error as exc:
        raise ValueError(f"damaged compressed element ({exc})") from exc


def bounded_mat5(path: Path, budget: Budget) -> tuple[io.BytesIO, list[str]]:
    """``(uncompressed v5 stream, notes)`` for the v5 file at ``path``."""
    size = path.stat().st_size
    out = io.BytesIO()
    notes: list[str] = []
    unused: list[str] = []
    with path.open("rb") as fh:
        head = fh.read(_HEADER)
        if len(head) < _HEADER:
            raise ValueError(f"not a readable MATLAB MAT-file (truncated header): {path.name}")
        prefix = "<" if head[126:128] == b"IM" else ">"  # as scipy decides it
        spare = [_SPARE_ENTRIES, _MAX_OBJECT_ENTRIES]
        out.write(head)
        pos = _HEADER
        while pos + 8 <= size:
            fh.seek(pos)
            kind, nbytes = struct.unpack(prefix + "II", fh.read(8))
            body_start = pos + 8
            if nbytes > size - body_start:
                raise ValueError(f"not a readable MATLAB MAT-file (truncated element): {path.name}")
            if kind == _MI_COMPRESSED:
                limit = max(budget.elements, 0) * 8 + _SLACK
                pos = body_start + nbytes
                try:
                    data = _inflate(fh.read(nbytes), limit)
                    budget.take("a compressed MAT element", (len(data) + 7) // 8)
                    # exactly one matrix goes on: anything else scipy would read
                    # (another compressed element, trailing bytes) is unchecked
                    tag = struct.unpack(prefix + "II", data[:8]) if len(data) >= 8 else (0, 0)
                    if tag[0] != _MI_MATRIX or 8 + tag[1] > len(data):
                        raise ValueError("it does not hold one whole array")
                    data = data[: 8 + tag[1]]
                    keep = _keep(data, prefix, spare, unused)
                except ValueError as exc:
                    notes.append(f"A compressed variable was not read: {exc}.")
                    continue
                if keep:
                    out.write(data)
            else:
                padded = nbytes + (-nbytes % 8) if kind == _MI_MATRIX else nbytes
                chunk = fh.read(min(padded, size - body_start))
                pos = body_start + len(chunk)
                element = struct.pack(prefix + "II", kind, nbytes) + chunk[:nbytes]
                try:
                    budget.take("a MAT element", (len(chunk) + 7) // 8)
                    keep = kind != _MI_MATRIX or _keep(element, prefix, spare, unused)
                except ValueError as exc:
                    notes.append(f"A variable was not read: {exc}.")
                    continue
                if keep:
                    out.write(element)
        fh.seek(pos)
        tail = fh.read(8) if pos < size else b""
        if tail.strip(b"\x00"):
            # A cut-off variable starts like a variable's tag; a stray newline
            # or end-of-file mark left by a transfer does not.
            tags = (struct.pack(prefix + "I", k) for k in (_MI_MATRIX, _MI_COMPRESSED))
            if any(tail[:4] == tag[: len(tail)] for tag in tags):
                raise ValueError(f"not a readable MATLAB MAT-file (truncated element): {path.name}")
            notes.append(f"Ignored {len(tail)} stray byte(s) after the last variable.")
    if len(unused) > _MAX_UNUSED_NOTES:
        more = "... and more variables not imported."
        unused[_MAX_UNUSED_NOTES:] = [more]
    out.seek(0)
    return out, notes + unused
