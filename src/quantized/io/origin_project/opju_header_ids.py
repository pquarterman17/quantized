"""Column ids of an ``.opju`` whose workbook windows are all gone (F-1660).

A plot names its column by id, and the ids come from the column records of the workbook
windows (``opju_figure_curves.column_id_table``). A project whose books were all deleted keeps
their datasets and its graphs, but holds no column record: the table is empty. The importer
then counted the decoded columns in book order (the reader for files without ids), which names
other columns than Origin draws.

The dataset headers are written in id order, so an id is the 1-based place of its header
(F-911). Without a record the PLOTS prove it for the file. A curve's record names its Y and
its X (``opju_curve_token_x``), so at least two curves do, and for every one of them

* both ids have a header, and
* the two headers are two columns of ONE book.

A single id past the last header, or a curve across two books, refuses the file. So does a
header of a later sheet (``Book_B@2``): which sheet a curve stands on needs the records.

Origin read-back over the corpus: 3 projects have datasets, graphs and no record, and all 42
plots of their 9 pages name the dataset read here.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN, token_id
from quantized.io.origin_project.opju_curve_token_x import token_x_id
from quantized.io.origin_project.opju_curves_allcols import in_style_holder

__all__ = ["MIN_CURVES", "header_ids"]

MIN_CURVES = 2  # curves whose Y and X must both read before the file's ids are


def header_ids(b: bytes, pages: list[tuple[int, str]]) -> dict[int, tuple[str, str]]:
    """``{id: (book, column)}`` from the headers' places; ``{}`` when the plots of ``b`` do
    not prove the reading (module docstring)."""
    names = [h.name for h in find_headers(b)]  # every dataset takes a place (F-1668)
    if not pages or not names or any("@" in n or "_" not in n for n in names):
        return {}
    ids = {i: (n.rpartition("_")[0], n.rpartition("_")[2]) for i, n in enumerate(names, 1)}
    curves = 0
    for m in CURVE_TOKEN.finditer(b, pages[0][0]):
        cid = token_id(b, m)
        if cid is None or in_style_holder(b, m.start() - 1):
            continue
        y = ids.get(cid)
        x_id = token_x_id(b, m.start() + 3)
        if y is None:
            return {}
        if x_id is None:  # an error bar or a plot with no X of its own: nothing to compare
            continue
        x = ids.get(x_id)
        if x is None or x[0] != y[0] or x == y:
            return {}
        curves += 1
    return ids if curves >= MIN_CURVES else {}
