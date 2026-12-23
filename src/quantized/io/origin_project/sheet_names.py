"""A worksheet's own name (Origin's sheet tab), for the ``Book@N`` titles.

``.opj``: each sheet sub-header carries ``Pd<Name>`` (``windows._is_sheet_header``) and
``opj_sheets.bind_worksheets`` already says which ``Book@N`` each one is.

``.opju``: a sheet header is the run-length coded layer header that opens at
``opju_sheet_segments.SHEET_MARK``. Expanded from the mark it reads ``Pd`` at
offset 5 and, at offset 98, the sheet's ``N - 1`` (u32: the creation number the
dataset names carry, ``Book_Col@N``; ledger F-1523). The name stands before the
header's first storage block (``_SE...``, ``__...``, ``XF...``; capitals):
name, an optional newline, NUL, then the block's ``<varint length> 01 <name
length> <name>``. The name's offset
differs between Origin versions, its end does not. Fail closed: a
header that does not read this way, or an ``N`` two headers of one book claim,
names nothing and the title keeps "sheet N".
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping

from quantized.io.origin_project.opj_datasets import DatasetHeader
from quantized.io.origin_project.opj_sheets import WindowSheet, bind_worksheets
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_sheet_segments import SHEET_MARK
from quantized.io.origin_project.windows import BookMeta

__all__ = ["add_opj_sheet_names", "add_opju_sheet_names", "sheet_header"]

_PD_AT, _NUMBER_AT, _HEADER_MAX = 5, 98, 640
# the NUL that ends the name: a storage block ``<varint> 01 <len> NAME...`` follows
_NAME_END = re.compile(rb"\x00(?=[\x80-\xff]{0,2}[\x00-\x7f]\x01[\x00-\xff][A-Z_]{3})")


def _expand(b: bytes, p: int) -> bytes:
    """The run-length tokens from ``p`` until the header's first storage block is in."""
    out = bytearray()
    while len(out) < _HEADER_MAX and p + 1 < len(b) and not _NAME_END.search(out, _NUMBER_AT):
        token = b[p]
        p += 1
        if token >= 0xC0:
            out += b[p : p + 1] * ((token & 0x3F) + 3)
            p += 1
        elif token >= 0x80:
            out += bytes((token & 0x7F) + 3)
        elif token and p + token <= len(b):
            out += b[p : p + token]
            p += token
        else:
            break
    return bytes(out)


def sheet_header(b: bytes, mark: int) -> tuple[int, str] | None:
    """``(N, name)`` of the sheet header whose token stream starts at ``mark``
    (name "" when it cannot be read), or None when this is not one."""
    out = _expand(b, mark)
    end = _NAME_END.search(out, _NUMBER_AT + 4)
    if out[_PD_AT : _PD_AT + 2] != b"Pd" or end is None:
        return None
    number = int.from_bytes(out[_NUMBER_AT : _NUMBER_AT + 4], "little") + 1
    body = out[_NUMBER_AT + 4 : end.start()].removesuffix(b"\n")
    return number, _text(body[body.rfind(b"\x00") + 1 :])


def _text(raw: bytes) -> str:
    try:
        name = raw.decode("utf-8")
    except UnicodeDecodeError:
        name = raw.decode("latin1")
    return name if name.isprintable() else ""


def _add(books_meta: dict[str, BookMeta], names: Mapping[str, str]) -> None:
    for key, name in names.items():
        book = key.partition("@")[0]
        if book in books_meta and name:
            books_meta[book].sheet_names[key] = name


def add_opj_sheet_names(
    books_meta: dict[str, BookMeta],
    headers: Iterable[DatasetHeader],
    sheets: Mapping[str, list[WindowSheet]],
) -> None:
    bound, _unbound = bind_worksheets(headers, sheets)
    # "\x00" marks a real sheet header that holds no name
    _add(books_meta, {k: s.name for k, s in bound.items() if s.name.isprintable()})


def add_opju_sheet_names(books_meta: dict[str, BookMeta], raw: bytes) -> None:
    pages = opju_pages(raw)
    bounds = [*pages, (len(raw), "")]
    for (start, book), (end, _next) in zip(bounds, bounds[1:], strict=False):
        found: dict[int, list[str]] = {}
        for mark in SHEET_MARK.finditer(raw, start, end):
            header = sheet_header(raw, mark.start())
            if header is not None:
                found.setdefault(header[0], []).append(header[1])
        _add(
            books_meta,
            {
                (f"{book}@{n}" if n > 1 else book): names[0]
                for n, names in found.items()
                if len(names) == 1
            },
        )
