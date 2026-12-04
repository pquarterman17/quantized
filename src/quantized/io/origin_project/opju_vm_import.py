"""The matrix books of an ``.opju``'s virtual matrices (ledger F-677 to F-681).

Glue between the links (``opju_vm_links``), the decoded sheets and the book builder
(``opju_virtual_books``): every virtual matrix whose range is proven becomes a matrix book named
after it, appended to the project's books. One that is not proven is left out and named in the
returned reasons; nothing here guesses a sheet, a range or an axis.
"""

from __future__ import annotations

from collections import OrderedDict
from collections.abc import Mapping, Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from quantized.io.origin_project.opju_sheet_segments import sheet_map_with_segments
from quantized.io.origin_project.opju_virtual_books import build_virtual_book
from quantized.io.origin_project.opju_vm_links import sheet_refs, vm_refs
from quantized.io.origin_project.windows import BookMeta

__all__ = ["virtual_matrix_books"]


def virtual_matrix_books(
    b: bytes,
    books: Mapping[str, Sequence[tuple[str, NDArray[np.float64]]]],
    text_books: Mapping[str, Sequence[tuple[str, list[str]]]],
    books_meta: Mapping[str, BookMeta],
    inventory: list[dict[str, object]],
    taken: Sequence[str],
) -> list[DataStruct]:
    """One matrix book per proven virtual matrix (``taken``: book names already in use)."""
    if b"_virtual_series" not in b:
        return []
    refs = [r for r in vm_refs(b).values() if r.record is not None]
    if not refs:
        return []
    pages = opju_pages(b)
    table = column_id_table(b, pages)
    off_sheet, _gates = sheet_map_with_segments(b, table)
    sheets = sheet_refs(b, table, off_sheet)
    used = set(taken)
    out: OrderedDict[str, DataStruct] = OrderedDict()
    for ref in refs:
        assert ref.record is not None
        ids = {s for s in ref.record.sheet_ids if s}
        found = {sheets[s] for s in ids if s in sheets}
        if len(ids) != 1 or len(found) != 1 or ref.name in used or ref.name in out:
            continue
        sheet = next(iter(found))
        num = dict(books.get(sheet.key, []))
        txt = dict(text_books.get(sheet.key, []))
        ds = build_virtual_book(ref, sheet, num, txt, books_meta.get(sheet.key), inventory)
        if ds is not None:
            out[ref.name] = ds
    return list(out.values())
