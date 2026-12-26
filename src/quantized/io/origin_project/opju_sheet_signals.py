"""A second ``.opju`` sheet signal: the dataset header's column reference.

``opju_curve_sheets.off_sheet_ids`` proves a column id's sheet by RANK: the
k-th smallest id of a ``(book, column)`` name is the k-th ``Book_Col[@N]``
dataset in file order. When the id and dataset counts of a name differ
(a deleted sheet, a column record that did not parse) no id of that name is
proven and every curve plotting one is omitted as ``sheet_unknown``. This
module recovers the ones a second, independent signal proves.

**H -- the dataset header names a column on its own sheet.** Bytes
``0x52-0x53`` of the 147-byte column-storage header (``opju_blocks``) are a
little-endian column id, 0 when unset. On a Y dataset it is usually the
column's X (``Book1_B@7`` -> 17, the id of ``A@7``); on others a
neighbouring column (``Book33_E@5`` -> the id of ``C``). Whatever it names,
that id is on the dataset's sheet: over all 359 corpus ``.opju`` files,
8,642 referenced ids whose sheet the rank alignment proves sit on the
referencing dataset's sheet, 0 elsewhere (19,893 same-book references in
all, 0 to a rank-proven other sheet). A reference to another book's id is
ignored (the ``Residual*`` report pages alias source-book ids, plan
item 69), and an id referenced from two sheets of its book proves nothing.

**P -- a Y column is on its stored X partner's sheet.** The id record's
``<x_partner_id> 21 61`` field (``opju_figure_curves``) names the X the
column was designated against; Origin designates X per sheet. Over the
same corpus 15,556 rank-proven (Y, partner) pairs share a sheet, 0 differ.

An id still unproven after the rank alignment takes the sheet H names for
it directly, else the sheet of its stored partner (rank-proven or
H-proven). H and P never disagree in the corpus; if they ever do, the id
stays unknown. The result is accepted only when it is coherent with what
the file stores, else the id stays unknown (fail closed):

* the dataset ``Book_Col[@N]`` exists (the importer's ``Book@N`` can only
  hold a column it read);
* no other id of the same ``(book, column)`` is on that sheet -- a name
  occurs once per sheet, so a collision means a signal is wrong; every
  id involved in it stays unknown.

**Evidence (Origin 2026b COM, 2026-11-15).** See
``ORIGIN_FILE_DECODE_PLAN`` item 67: the curves this re-binds were compared
with Origin's own ``%Z`` per layer and with the data Origin plots.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from collections import defaultdict
from collections.abc import Collection, Mapping
from typing import TYPE_CHECKING, NamedTuple

from quantized.io.origin_project.opju_blocks import HEADER_LEN, find_headers, rle_expand
from quantized.io.origin_project.opju_curve_row_filter import drawable_filter_pages
from quantized.io.origin_project.opju_curve_sheets import off_sheet_ids
from quantized.io.origin_project.opju_curve_style import _STYLE_RE
from quantized.io.origin_project.opju_embedded_pages import span_pages
from quantized.io.origin_project.opju_packed_token import unpacked_views
from quantized.io.origin_project.tree_opju import iter_opju_windows

if TYPE_CHECKING:  # opju_figure_curves imports this module
    from quantized.io.origin_project.opju_figure_curves import ColumnIdTable

__all__ = [
    "SheetGates",
    "filtered_books",
    "header_column_refs",
    "newly_proven_reason",
    "resolve_unknown_sheets",
    "sheet_map",
    "sheets_signals_name",
]

_REF_OFF = 0x52  # u16 LE column id in the expanded 147-byte header


def header_column_refs(
    b: bytes,
) -> tuple[dict[int, set[tuple[str, str]]], set[tuple[str, str, str]]]:
    """``({column id: {(book, sheet key)}}, {(book, column, suffix)})``.

    The first map is signal H: every non-zero header reference, with the
    referencing dataset's book and sheet key (``"Book"`` for the unsuffixed
    sheet, ``"Book@N"``). The second is every worksheet column dataset the
    file stores, ``suffix`` ``""`` for the unsuffixed one.
    """
    refs: dict[int, set[tuple[str, str]]] = defaultdict(set)
    names: set[tuple[str, str, str]] = set()
    for h in find_headers(b):
        if not h.is_column:
            continue
        base, _, sheet = h.name.partition("@")
        book, _, col = base.rpartition("_")
        if not book:
            continue
        names.add((book, col, sheet))
        lead = 3 if b[h.start + 1] & 0x80 else 2  # 80 <clen varint>
        raw = rle_expand(b, h.start + lead, h.end - h.start - lead, HEADER_LEN)
        if raw is None or len(raw) != HEADER_LEN:
            continue
        ref = int.from_bytes(raw[_REF_OFF : _REF_OFF + 2], "little")
        if ref:
            refs[ref].add((book, f"{book}@{sheet}" if sheet else book))
    return refs, names


def sheets_signals_name(
    b: bytes,
    ids: Mapping[int, tuple[str, str]],
    x_partner: Mapping[int, int],
    off_sheet: Mapping[int, str],
) -> dict[int, set[str]]:
    """Every sheet key signal H or P names for an unproven id, proven or not: an id whose two
    signals disagree, or that names a sheet without that dataset, is in here with what was named."""
    refs, _names = header_column_refs(b)

    def headed(cid: int) -> set[str]:
        return {key for bk, key in refs.get(cid, ()) if bk == ids[cid][0]}

    out: dict[int, set[str]] = {}
    for cid in (c for c, s in off_sheet.items() if not s and c in ids):
        out[cid] = headed(cid)
        partner = x_partner.get(cid)
        if partner is not None and partner in ids and ids[partner][0] == ids[cid][0]:
            known = off_sheet.get(partner, ids[partner][0])
            out[cid] |= {known} if known else headed(partner)
    return out


def resolve_unknown_sheets(
    b: bytes,
    ids: Mapping[int, tuple[str, str]],
    x_partner: Mapping[int, int],
    off_sheet: Mapping[int, str],
) -> dict[int, str]:
    """``off_sheet`` with every unknown (``""``) id that signal H or P
    proves set to its sheet key (``"Book"`` for the unsuffixed sheet,
    ``"Book@N"`` otherwise); the rest stay ``""`` (module docstring)."""
    unknown = [cid for cid, s in off_sheet.items() if not s and cid in ids]
    if not unknown:
        return dict(off_sheet)
    refs, names = header_column_refs(b)

    def proven(cid: int) -> str:
        book = ids[cid][0]
        return off_sheet.get(cid, book)

    def by_header(cid: int) -> str:
        book = ids[cid][0]
        sheets = {key for bk, key in refs.get(cid, ()) if bk == book}
        return next(iter(sheets)) if len(sheets) == 1 else ""

    found: dict[int, str] = {}
    for cid in unknown:
        book = ids[cid][0]
        h = by_header(cid)
        p = ""
        partner = x_partner.get(cid)
        if partner is not None and partner in ids and ids[partner][0] == book:
            p = proven(partner) or by_header(partner)
        if h and p and h != p:
            continue  # the two signals disagree: nothing is proven
        sheet = h or p
        if not sheet:
            continue
        col = ids[cid][1]
        if (book, col, sheet.partition("@")[2]) not in names:
            continue
        found[cid] = sheet

    # A (book, column) name occurs once per sheet: any collision voids the
    # newly found ids involved in it.
    holders: dict[tuple[str, str, str], list[int]] = defaultdict(list)
    for cid, key in ids.items():
        sheet = found.get(cid) or proven(cid)
        if sheet:
            holders[(*key, sheet)].append(cid)
    out = dict(off_sheet)
    for cid, sheet in found.items():
        if len(holders[(*ids[cid], sheet)]) == 1:
            out[cid] = sheet
    return out


class SheetGates(NamedTuple):
    """What ``opju_figure_curves.extract_curves_by_id`` checks per curve.

    ``newly``: the ids only the second sheet signal places (a curve plotting
    one is drawn only if ``newly_proven_reason`` finds nothing against it).
    ``filtered_books``: book pages that store a worksheet data filter
    (``__STGCOLFILTER``: a column + condition, e.g. ``error`` < 0.07).
    Origin leaves the rows the filter rejects out of every plot and reads
    them as missing. ``drawable_filters``: the pages among them whose
    condition decodes with a proven comparison
    (``opju_curve_row_filter.drawable_filter_pages``); a curve of such a book
    is kept here and ``opju_curve_row_filter.apply_row_filters`` gives it the
    condition as its row subset (or leaves it out). Every curve of any other
    filtered book is omitted (``worksheet_filter``, ``filter_omits``) rather
    than drawn with all rows.
    Evidence (Origin 2026b COM, 2026-11-15): ``likelihood_profile.opju``
    Graph2 plots 6 books; the 5 with a filter report 48 / 5 / 2 / 16 / 290
    numeric rows of 3000 / 1010 / 1000 / 1000 / 1000, the unfiltered
    ``Book4`` all 1000; ``simulated-IFN-pretreatment-longer.opju`` 1549 of
    1600 on 5 filtered books. The corpus holds the tag in these 2 of 359
    files; every COM-checked curve on a filtered book differed, none other.
    """

    newly: frozenset[int]
    filtered_books: frozenset[str]
    drawable_filters: frozenset[str] = frozenset()

    def filter_omits(self, book: str) -> bool:
        """True when ``book``'s curves are left out for its worksheet filter."""
        return book in self.filtered_books and book not in self.drawable_filters


_FILTER_TAG = b"__STGCOLFILTER"


def filtered_books(b: bytes) -> frozenset[str]:
    """Book pages whose span stores a worksheet data filter (``SheetGates``)."""
    if _FILTER_TAG not in b:
        return frozenset()
    pages = span_pages(b, iter_opju_windows(b))  # = opju_figure_curves.opju_pages
    starts = [s for s, _name in pages]
    out: set[str] = set()
    at = b.find(_FILTER_TAG)
    while at >= 0:
        k = bisect_right(starts, at) - 1
        if k >= 0:
            out.add(pages[k][1])
        at = b.find(_FILTER_TAG, at + 1)
    return frozenset(out)


def sheet_map(b: bytes, table: ColumnIdTable) -> tuple[dict[int, str], SheetGates]:
    """``(off_sheet, gates)`` for ``opju_figure_curves.extract_curves_by_id``.

    ``off_sheet`` is the rank alignment (``off_sheet_ids``) with the unknown
    ids signal H or P proves filled in (``resolve_unknown_sheets``);
    ``gates`` is ``SheetGates``.
    """
    ids = {**table.ids, **table.z_ids}
    before = off_sheet_ids(b, ids)
    after = resolve_unknown_sheets(b, ids, table.x_partner, before)
    newly = frozenset(c for c, s in after.items() if s and not before.get(c))
    return after, SheetGates(newly, filtered_books(b), drawable_filter_pages(b))


# The token's plot-type tag (``opju_curve_style``'s ``8f 01 <type> 83``):
# Origin plot ids 200 line, 201 scatter, 202 line+symbol, 203 column -- the
# ones every newly placed, COM-checked curve carried. 219 (0xdb) is a
# histogram: rise-time Graph62 plots ``Book3_B`` binned (X axis -0.01..0.07
# spans B's values, Y 0..15 counts), never against ``H``.
_PLOT_STYLE = _STYLE_RE  # 8f 01 <type> 83
_DRAWN_PLOT_TYPES = frozenset({0xC8, 0xC9, 0xCA, 0xCB})

# A column id right before the Y designation marker: inside a curve token's
# record, an X the plot itself stores (`opju_curve_token_x` reads the one at offset 35).
_TOKEN_X = re.compile(rb"(?=(..)\x21\x61)", re.DOTALL)


def newly_proven_reason(
    b: bytes,
    cid: int,
    x_col: str,
    token_span: tuple[int, int],
    layer_span: tuple[int, int],
    ids: Mapping[int, tuple[str, str]],
    x_ids: Collection[int],
    own_x: bool = False,
) -> str:
    """Why a curve whose column only the second signal places is NOT drawn
    (``""`` = draw it), checked against Origin 2026b COM (plan item 67):

    * ``y_is_x_column``: the plotted column is itself X-designated and the record names no other
      column as its X (``own_x``; one that does is a plain curve: F-1663);
    * ``plot_type_not_drawn``: the token's plot-type tag is not a line /
      scatter / line+symbol / column plot (a histogram, say);
    * ``x_token_differs``: a ``<id> 21 61`` reference in the token's own
      record (``token_span``, up to the next curve token) -- or, when it
      names none, in another token of the layer (``layer_span``) -- names a
      column of the same book other than ``x_col``, the X the decoder
      settled on (``opju_curve_token_x`` included). Not asked where the record's typed X field
      names ``x_col`` itself (``own_x``): that field IS the X Origin draws against.

    On top of the token-X decode (#690), the COM data check of every newly
    drawn curve found 12 more drawn against the wrong X with both gates off
    (4 with only this one off) and 14 more identical; the gates keep the 12
    out at the cost of the 14. Curves the rank alignment proves are not
    subject to this check.

    A token inside an LZ4 ``_SEPD`` attachment (an embedded ``FitLine`` page) is judged on its
    unpacked record (``opju_packed_token``, F-811): the raw span there is compressed bytes.
    """
    views = unpacked_views(b, cid, token_span, layer_span)
    if not views:  # not packed, or no token of the column in the block: the raw bytes stand
        return _reason(b, cid, x_col, token_span, layer_span, ids, x_ids, own_x)
    for raw, span, layer in views:  # every token of the column: any one that differs withholds it
        if why := _reason(raw, cid, x_col, span, layer, ids, x_ids, own_x):
            return why
    return ""


def _reason(
    b: bytes,
    cid: int,
    x_col: str,
    token_span: tuple[int, int],
    layer_span: tuple[int, int],
    ids: Mapping[int, tuple[str, str]],
    x_ids: Collection[int],
    own_x: bool = False,
) -> str:
    """The gates of :func:`newly_proven_reason` on one byte string."""
    book, y_col = ids[cid]
    if cid in x_ids and not (own_x and x_col != y_col):
        return "y_is_x_column"

    def stored(span: tuple[int, int]) -> set[str]:
        out = set()
        for m in _TOKEN_X.finditer(b, *span):
            ref = int.from_bytes(m.group(1), "little")
            if ref in ids and ids[ref][0] == book:
                out.add(ids[ref][1])
        return out

    style = _PLOT_STYLE.search(b, *token_span)
    if style is not None and style.group(1)[0] not in _DRAWN_PLOT_TYPES:
        return "plot_type_not_drawn"
    own = stored(token_span)
    # A token storing no X of its own may still be drawn against one another
    # token of the layer stores (2x glass Epoxy Graph2 O/Q -> N@2): any
    # other X of this book stored in the layer withholds it too.
    if not own_x and (own - {x_col} or (not own and stored(layer_span) - {x_col})):
        return "x_token_differs"
    return ""
