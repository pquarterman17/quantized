"""Which rows a ``.opj`` column displays: its window record, not its header.

The ``.opju`` rule (``opju_window_rows``) holds for the older container too. A dataset header
states a first and an end row (``0x1D`` / ``0x21``), and so does the column's property block in
the window (u32 at 7 and 11). Origin 2026b shows the rows of the BLOCK whatever the header says,
for a Y and for an X column (COM read-back of byte-patched copies of a public file, F-1530):

* header 10..20, block 0..50 (what a fit on a row range leaves): all 50 rows;
* header 0..50, block 10..20 ("Set as Begin / End"): rows 11 to 20, the others read missing;
* header 10..20, block 5..40: rows 6 to 40.

The block is found through the sheet its dataset is bound to (``opj_sheets``) and the column's
short name, which the block cuts at 11 characters. The header stands when there is no such block,
when two blocks share the name with different rows, when the block's end is 0 (an empty column), or
when the block is the one every quantized export up to v0.60 wrote with the rows of the column its
template was cut from (``writer_blocks.is_template_block``): that is no range anybody set, and
taking it would mask the rows past 161 of the user's own export. Exports before v0.34 carry the
same constant in the dataset header, so such a column's used-row end is no evidence either: every
stored cell of it is a value, a trailing 0 too (``DatasetHeader.own_export``).
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Collection, Sequence

from quantized.io.origin_project.opj_datasets import DatasetHeader, parse_dataset_header
from quantized.io.origin_project.opj_sheets import (
    _SHORT_NAME_LIMIT,
    WindowSheet,
    bind_worksheets,
    book_key,
    starts_windows,
)

__all__ = ["displayed_rows"]


def displayed_rows(
    blocks: Sequence[tuple[int, bytes]],
    sheets: dict[str, list[WindowSheet]],
    matrix_windows: Collection[str] = (),
) -> tuple[dict[str, tuple[int, int]], set[str]]:
    """``{dataset name: (first, end)}`` for every worksheet column whose window block states its
    rows (0-based, ``end`` exclusive, not clamped to the allocation), and the names of the columns
    whose block is the template block of an older quantized export (every column of a book that
    has such a block, when the column's own sheet is not known)."""
    headers: list[DatasetHeader] = []
    for size, payload in blocks:
        if size and starts_windows(payload):
            break
        h = parse_dataset_header(payload) if size else None
        if h is not None and h.name.partition("@")[0] not in matrix_windows:
            headers.append(h)
    bound, _unbound = bind_worksheets(headers, sheets)
    columns = [
        (h.name, parsed[1], h.name.partition("@")[0].rpartition("_")[2])
        for h in headers
        if (parsed := book_key(h.name)) is not None and parsed[1] in bound
    ]
    # a cut name says whose block it is only when one column of the sheet has it
    cut = Counter((key, short[:_SHORT_NAME_LIMIT]) for _name, key, short in columns)
    own = {
        h.name
        for h in headers
        if (parsed := book_key(h.name)) is not None
        and any(
            h.name.partition("@")[0].rpartition("_")[2][:_SHORT_NAME_LIMIT] in s.template
            for s in ([bound[parsed[1]]] if parsed[1] in bound else sheets.get(parsed[0], ()))
        )
    }
    out: dict[str, tuple[int, int]] = {}
    for name, key, short in columns:
        rows = bound[key].rows.get(short[:_SHORT_NAME_LIMIT], set())
        if len(rows) != 1 or cut[(key, short[:_SHORT_NAME_LIMIT])] != 1:
            continue
        first, end = next(iter(rows))
        if end > first:
            out[name] = (first, end)
    return out, own
