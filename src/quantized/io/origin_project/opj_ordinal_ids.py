"""An ``.opj`` curve id with no column record, read as its dataset's place (F-1030).

``opj_curves.column_id_map`` resolves a curve's column id through the column PROPERTY blocks of
the workbook windows. A dataset no window owns (a deleted or renamed book's leftovers: Origin
lists its plot as ``[??]!Book1_B``, F-037) has no such block, so a plot of one named no column
and the page opened empty (``column_not_resolved``).

The id of a column is its 1-based place among the file's datasets in file order
(``opj_scan.DatasetScan.order``: the same reading F-911 proved for ``.opju``). The records the
map does hold prove it per file: 52 of the 54 corpus ``.opj`` that have any have EVERY recorded
id equal to the dataset at its place (the two others, ``column-dataid-collision`` and ``test``,
spell a name another way and are left out). So the reading is used only for a file whose
recorded ids ALL sit at their own dataset's place (at least two of them, or none at all: a file
with no workbook window, every dataset loose), with none past the last dataset. An id the map
lacks then names the worksheet column at its place; a place that is a matrix, a function
dataset or a column of another sheet (``Book_A@2``: the map names no sheet) stays unresolved.

Origin read-back (``docs/origin_re/opj_loose_datasets_2026-12.md``): the dataset and the points
every such plot draws equal the dataset's, value by value.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence

from quantized.io.origin_project.opj_curves import _CURVE_PREFIX, _DATAPLOT_MAGIC
from quantized.io.origin_project.opj_matrix import matrix_sheets
from quantized.io.origin_project.opj_scan import scan_datasets
from quantized.io.origin_project.opj_sheets import book_key
from quantized.io.origin_project.opju_curve_token_x import field_x_id, record_field

__all__ = ["MIN_ANCHORS", "with_ordinal_ids"]

MIN_ANCHORS = 2  # recorded ids that must sit at their dataset's place (unless there are none)


def _anchor_ids(blocks: Sequence[tuple[int, bytes]]) -> set[int]:
    """The column id of every real curve anchor (a record then the DataPlot block) and the X
    column id its record names."""
    ids: set[int] = set()
    for j in range(len(blocks) - 1):
        payload = blocks[j][1]
        if (
            len(payload) >= 6
            and payload[:4] == _CURVE_PREFIX
            and blocks[j + 1][1][:8] == _DATAPLOT_MAGIC
        ):
            ids.add(struct.unpack_from("<H", payload, 4)[0])
            if (x := field_x_id(record_field(payload))) is not None and x:
                ids.add(x)
    return ids


def _split(name: str) -> tuple[str, str]:
    book, _, col = name.partition("@")[0].rpartition("_")
    return book.casefold(), col


def with_ordinal_ids(
    walked: Sequence[tuple[int, bytes]], id_map: dict[int, tuple[str, str]]
) -> dict[int, tuple[str, str]]:
    """``id_map`` plus, for every plotted id it lacks, the worksheet column at that place;
    ``id_map`` itself when nothing is missing or the file's recorded ids do not prove the
    reading (module docstring). ``walked`` is the full block walk, NULL blocks included."""
    blocks = [(size, p) for size, p in walked if size]
    missing = {cid for cid in _anchor_ids(blocks) if cid not in id_map}
    if not missing:
        return id_map
    matrices = matrix_sheets(list(walked)).keys()
    scan = scan_datasets(list(walked), matrices)
    order = scan.order
    for cid, (book, col) in id_map.items():
        if cid > len(order) or _split(order[cid - 1]) != (book.casefold(), col):
            return id_map
    if id_map and len(id_map) < MIN_ANCHORS:
        return id_map
    out = dict(id_map)
    for cid in sorted(missing):
        if not 1 <= cid <= len(order):
            continue
        name = order[cid - 1]
        keyed = book_key(name)
        if keyed is None or "@" in name or name.partition("@")[0] in matrices:
            continue
        book, _, col = name.rpartition("_")
        out[cid] = (book, col)
    return out
