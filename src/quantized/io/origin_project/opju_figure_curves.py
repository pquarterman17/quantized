"""``.opju`` (CPYUA) figure->curve binding via the global column-id table.

**The discovery (2026-07-05, the Hc2 per-graph rework).** The two curve-token
"families" ``opju_curves.py`` / ``opju_curves_allcols.py`` decode by *counting
columns* (``<flag> 01 01 01 80 03 <y_ord> 00`` and ``… 80 01 <val>``) are in
fact ONE encoding, and the value is not an ordinal to count at all: it is the
plotted column's own **global, project-wide, creation-order serial id** — the
exact CPYUA analogue of the ``.opj`` curve-anchor id ``opj_curves.py`` decodes.
The token's id field is a tagged variable-width little-endian integer:

```
<flag:1> 01 01 01 80 <width:01|03> <payload>
    width 0x01 -> payload = <id:u8>
    width 0x03 -> payload = <id:u16 LE> <flag:1>   (3rd byte varies: 01/09/0b/
                                                    0c/11/21 observed; not id)
```

The old ``0x03``-family regex required the byte after the id byte to be
``0x00`` — that byte is really the u16 id's HIGH byte, so the old reader
worked only on projects with < 256 columns and silently aliased ids mod 256
on larger ones (measured on ``Hc2 data.opju``: 1251+ allocated columns, 12 of
14 decoded bindings wrong before this rework). The counting conventions the
old modules validated were an artifact: in a never-edited project, creation
order equals current layout order, so the cumulative all-columns ordinal
happens to equal the stored id. ``Hc2 data`` (heavily edited: columns added
to early books after later books existed, e.g. the ``Derivative Y1`` column
``AH`` of the first Lockin book carrying id 132) breaks the count and proves
the id semantics.

**The id table.** Every worksheet column's own windows-section record stores
that id. Two record forms exist (both validated against the per-column
designation-marker runs ``windows_opju.py`` independently decodes):

```
form A:  80 <serial> 01 10 80 03 <id:u16 LE> <pb> <fields…>
form B:  80 <serial> 07 10 01 00 00 <id:u16 LE> <pb> <fields…>
form A1: 80 <serial> 01 10 80 01 <id:u8> <fields…>          (no <pb>)
form B1: 80 <serial> 05 10 01 00 00 <id:u8> <fields…>       (no <pb>)
```

Forms A1/B1 are A/B with the curve token's own u8 id width (``80 01 <id>``):
54 records corpus-wide (53 A1 + 1 B1), all in
``pedotpss_IV_2019-08-01.opju`` (``Book1`` B..AB of two sheets), the
columns Origin plots in its Graph2/Graph7 (plan item 68); every other corpus
match of those bytes fails the field walk.

``<pb>`` is one uninterpreted byte (``03/09/0b/0c`` observed). ``<fields…>``
is a run of tagged fields ``<tag:0x80-0x9f> <len:u8> <payload:len>``:

* the column's **short name**: payload = optional designation prefix byte
  (offset-17 code: ``03`` X, ``02`` Y-error, ``06`` X-error) + the name;
  identified as the first alnum-payload field whose *next* field's payload
  opens with ``0x09``;
* a fixed ``<tag> 01 09`` separator field;
* the field carrying the 2-byte **plot-designation marker** as its payload
  tail — ``21 51`` X / ``21 61`` Y / ``30 61`` Y-error, the same markers
  ``windows_opju.py`` anchors label runs on; a Y column's marker field is
  exactly 4 bytes — ``<x_partner_id:u16 LE> 21 61`` — giving the column's own
  designated **X partner column id** (validated: Hc2's ``Derivative Y1``
  column AH, id 132, carries partner id 131 = its sibling ``Derivative X1``
  column AG, not the sheet's column A).

Records are attributed to their book by the containing **page span**: the
``0a``-framed page headers ``tree_opju._OPJU_WIN_RE`` already enumerates
(byte-exact vs live COM on 5 corpus files) mark every window's start; a
column record belongs to the page (workbook) whose span it falls in.

**Form B semantics are unknown** beyond carrying the same id+fields: it is
rare (RockingCurve ``NbAu!D``/``NbAl!B``, UnpolPlots ``PrNiO3STOprof!B``/
``PrNiO3STOrefl!I`` — exactly the four bindings the form-A-only table
missed) and never overlaps form A ids (checked corpus-wide: 0 overlaps in
28 files). Both forms parse identically after the id.

**Validation (2026-07-05).**

* File-level ``plots.json`` oracle (7 stems, 36 unique pairs): 36/36 decoded,
  0 wrong — same aggregate as the shipped counting decoders, now via ids.
* Per-graph ``index.json`` oracle (``Hc2 data``, the first stem whose export
  populated ``graphs[].layers[].plots``): decoded figures are matched to
  oracle graphs by their *page name* (see ``figures_opju.py``); 7 of the 8
  oracle graphs that exist as real graph pages bind exactly (Graph1/2/4/6/8/
  10/11 — every ``(book, column)`` set identical to the oracle, including
  u16 ids > 255 and the id-132 later-added column). 0 wrong bindings.
* ``Graph5`` (single-curve, [A6221LockinD3]!I) is a **documented negative**:
  its page span contains no curve token at all — its two DataPlot-magic
  objects carry no recognisable id field (a diffed/duplicate-window form,
  byte-dumped in the RE log). It decodes with ``curves == []`` (missing,
  never guessed). Do NOT be tempted by the ``90 00 80 <tag> 01 89`` bytes in
  its ``_202``/``_232`` sub-objects: that shape occurs in EVERY graph page of
  the corpus with the constant 0x89 (and 0x02) regardless of what is plotted
  — a style-boilerplate coincidence that happens to equal Graph5's true
  column id 137, chased and refuted during this rework.
* Embedded fit-report graphs (the oracle's ``FitLine*``/``Residual*`` pages, NOT ``0a``-framed
  pages): their report-sheet spans (Book2/Book3) carry one canonical token per embedded layer
  anchor, resolving to the fitted source column (Book2!C/D/E) — in-oracle, but with no page
  name, so they ship on unnamed figures only. The fit-CURVE overlays (``FitNLCurveN!B`` etc.)
  are not token-encoded anywhere and are honestly missing.

A project with no column record reads its ids from the dataset headers when its plots prove them
(``opju_header_ids``, F-1660); else the old counting decoders (``figures_opju``) read it.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from collections.abc import Mapping
from typing import NamedTuple

from quantized.io.origin_project.curve_style_color import apply_increment_colors, style_fields
from quantized.io.origin_project.curve_style_drawless import drawless_reason, with_drop_lines
from quantized.io.origin_project.opj_plot3d import plot_3d_reason, z_column_read
from quantized.io.origin_project.opju_attached_axis import attached_fields
from quantized.io.origin_project.opju_codec import curve_plot_style
from quantized.io.origin_project.opju_column_fixed import fixed_column_record, record_code
from quantized.io.origin_project.opju_column_interval import INTERVAL_UNREAD, interval_fields
from quantized.io.origin_project.opju_column_records import X_ERROR_CODE, parse_column_record
from quantized.io.origin_project.opju_curve_objects import apply_curve_objects, link_fill_partners
from quantized.io.origin_project.opju_curve_range import range_reason
from quantized.io.origin_project.opju_curve_sheets import (
    curve_sheet,
    missing_x_reason,
    sheet_x_names,
)
from quantized.io.origin_project.opju_curve_token import (
    CURVE_TOKEN,
    column_id_records,
    is_shipped_form,
    token_id,
)
from quantized.io.origin_project.opju_curve_token_x import (
    HIDDEN_IN_ORIGIN,
    token_hidden,
    token_x,
    token_x_id,
)
from quantized.io.origin_project.opju_curve_window import RANGED, keep_curve_rows, layer_window
from quantized.io.origin_project.opju_curves_allcols import in_style_holder
from quantized.io.origin_project.opju_data_labels import apply_data_labels
from quantized.io.origin_project.opju_embedded_pages import span_pages
from quantized.io.origin_project.opju_error_bars import error_link, link_error_plots
from quantized.io.origin_project.opju_float_vector import apply_mark_modifiers
from quantized.io.origin_project.opju_header_ids import header_ids
from quantized.io.origin_project.opju_memo import last_call
from quantized.io.origin_project.opju_offset_proof import offset_proof_fields
from quantized.io.origin_project.opju_packed_token import token_at
from quantized.io.origin_project.opju_pair_look import with_look
from quantized.io.origin_project.opju_plot_gates import error_bar_reason
from quantized.io.origin_project.opju_plot_kinds import (
    X_FREE,
    X_NOT_A_COLUMN,
    apply_marker_modifiers,
    apply_plot_kind,
    rowless_kind,
    stat_x_reason,
    token_modifiers,
)
from quantized.io.origin_project.opju_plot_numbers import Key, plot_key, settle, spare
from quantized.io.origin_project.opju_sheet_signals import SheetGates, newly_proven_reason
from quantized.io.origin_project.opju_style_record import opju_style_record
from quantized.io.origin_project.opju_unread_x import (
    X_COLUMN_NOT_IMPORTED,
    dotted_columns,
    dotted_datasets,
    has_unread_column,
)
from quantized.io.origin_project.tree_opju import iter_opju_windows

__all__ = ["ColumnIdTable", "column_id_table", "extract_curves_by_id", "opju_pages"]

# The unified curve token: <flag> 01 01 01 80 <width> <id…> (module docstring).
_Z_PLOTS = frozenset({"box", "violin", "strip"})
_CURVE_TOKEN = re.compile(rb"\x01\x01\x01\x80([\x01\x03])", re.DOTALL)

class ColumnIdTable(NamedTuple):
    """The decoded global column-id table of one ``.opju`` byte stream.

    ``ids``: column id -> ``(book page name, column short name)``.
    ``x_partner``: a Y column's id -> its designated X partner column's id.
    ``book_x``: book -> its first X-designated column's short name.
    ``book_pages``: page names that own >= 1 column record (i.e. workbook /
    report-table pages — used by ``figures_opju`` to tell a graph page from
    a book page when attaching window names to figures).
    ``x_ids``: every X-designated column id, in scan order (the per-sheet
    X of a re-bound curve with no stored partner: ``opju_curve_sheets``).
    """

    ids: dict[int, tuple[str, str]]
    x_partner: dict[int, int]
    book_x: dict[str, str]
    book_pages: frozenset[str]
    x_ids: tuple[int, ...] = ()
    yerr_ids: frozenset[int] = frozenset()  # Y-error-designated column ids
    z_ids: Mapping[int, tuple[str, str]] = {}  # Z column id -> (book, name)


def opju_pages(b: bytes) -> list[tuple[int, str]]:
    """Every ``0a``-framed page header as ``(offset, name)``, file order.

    Reuses the exact enumeration ``tree_opju`` validated byte-exact against
    live COM (first occurrence per name; the ``namelen+2`` length prefix
    drives the name span, so arbitrary-length window names enumerate — a
    missed header here would attribute every column in its span to the
    previous page). Embedded report-graph headers are left out: they sit
    inside their host workbook and do not end its span
    (``opju_embedded_pages``).
    """
    return span_pages(b, iter_opju_windows(b))  # embedded report graphs don't end a book


@last_call
def column_id_table(b: bytes, pages: list[tuple[int, str]]) -> ColumnIdTable:
    """Scan every page span for column records and build the global id table.

    A record whose fields don't resolve is skipped; an id claimed twice with
    *different* ``(book, column)`` is poisoned (removed entirely) — fail
    closed, never guess. Records outside any page span cannot be attributed
    to a book and are ignored. A record the field walk rejects is read at its
    fixed offsets (``opju_column_fixed``: a column whose format is not Text &
    Numeric); such records only add ids the field walk did not resolve.
    """
    ids: dict[int, tuple[str, str]] = {}
    poisoned: set[int] = set()
    x_partner: dict[int, int] = {}
    book_x: dict[str, str] = {}
    x_ids: list[int] = []
    yerr: set[int] = set()
    book_pages: set[str] = set()
    bounds = [*pages, (len(b), "")]
    walked: list[tuple[str, int, tuple[str, str | None, int | None]]] = []
    fixed: list[tuple[str, int, tuple[str, str | None, int | None]]] = []
    for (start, book), (end, _next) in zip(bounds, bounds[1:], strict=False):
        for off, cid, fields in column_id_records(b, start, end):
            parsed = parse_column_record(b, fields - 1)  # it skips one <pb> byte
            if parsed is not None:
                if parsed[1] == "Y-error" and record_code(b, off) == X_ERROR_CODE:
                    parsed = (parsed[0], "X-error", None)  # `30 61` marks both
                walked.append((book, cid, parsed))
            elif (got := fixed_column_record(b, off, dotted_columns(b).get(book, ()))) is not None:
                fixed.append((book, cid, got))  # a non-Text&Numeric column
    # the fixed-offset records only ADD ids: one the field walk already
    # resolved (or poisoned) is never touched by them (opju_column_fixed)
    walked_ids = {cid for _book, cid, _p in walked}
    added = [rec for rec in fixed if rec[1] not in walked_ids]
    z_ids: dict[int, tuple[str, str]] = {}
    for book, cid, (name, desig, partner) in [*walked, *added]:
        if desig == "Z":  # kept apart: only a box-family plot draws it (opju_column_records)
            z_ids[cid] = (book, name)
            continue
        if cid in ids and ids[cid] != (book, name):
            poisoned.add(cid)
            continue
        ids[cid] = (book, name)
        book_pages.add(book)
        if partner is not None:
            x_partner[cid] = partner
        if desig == "Y-error":
            yerr.add(cid)
        if desig == "X":
            x_ids.append(cid)
            book_x.setdefault(book, name)
    if not walked and not added:
        ids = header_ids(b, pages)  # every book deleted: no record at all
    for cid in poisoned:
        ids.pop(cid, None)
        x_partner.pop(cid, None)
    kept_x = tuple(dict.fromkeys(c for c in x_ids if c in ids))
    z_kept = {c: v for c, v in z_ids.items() if c not in ids and c not in poisoned}
    pages_set = frozenset(book_pages)
    return ColumnIdTable(ids, x_partner, book_x, pages_set, kept_x, frozenset(yerr), z_kept)


def _yerr_x_unproven(
    m: re.Match[bytes],
    cid: int,
    partner: int | None,
    table: ColumnIdTable,
    prev: tuple[str, str] | None,
    this: tuple[str, str],
) -> bool:
    """A Y-error column plotted with no X of its own (no token X, no stored
    partner) through a newly read id-chunk width (``opju_curve_token``):
    Origin draws it against the X of the Y it decorates, the curve before it
    (COM: optimal_MOI Graph5 ``Book29_D`` against ``Book29_B``, where the
    book's first X is ``A``). When the previous curve is on the same sheet
    against another X than the fallback, the X is unproven; a first curve,
    or one after another sheet's, keeps the fallback (PerceivedRisk Graph35
    ``Book1DAA_B@3`` -- COM-identical against ``A``)."""
    if partner is not None or cid not in table.yerr_ids or is_shipped_form(m):
        return False
    return prev is not None and prev[0] == this[0] and prev[1] != this[1]


def extract_curves_by_id(
    b: bytes,
    start: int,
    end: int,
    table: ColumnIdTable,
    off_sheet: Mapping[int, str] | None = None,
    omitted: list[tuple[int, dict[str, str]]] | None = None,
    gates: SheetGates | None = None,
    window: list[tuple[int, int]] | None = None,
    plots: list[tuple[str, str, str]] | None = None,
) -> list[dict[str, str | float]]:
    """Every curve binding in ``b[start:end)`` via the unified id token.

    ``y`` resolves through ``table.ids`` (a token whose id is unknown is
    dropped, never guessed). ``x`` is the X the token's own record stores
    (``opju_curve_token_x``; a record X that names no column, an unknown
    column or another book's omits the curve), else the Y column's stored
    X-partner when its record carried one, else the book's first
    X-designated column, else ``"A"`` (the documented structural fallback). Deduped on
    ``(book, y)`` in first-seen (token) order; ``style`` is attached when
    ``opju_codec.curve_plot_style`` finds the ``8f 01 <style> 83`` tag
    (falling back to the reconstructed record's own style byte), and
    ``color``/``symbol`` when the token's sparse style record decodes
    (``curve_style_color.py`` -- oracle-verified on the ``Hc2 data``/
    ``RockingCurve``/``UnpolPlots`` ``curve_style.json`` oracle; auto/
    undecodable fields stay absent, never defaulted).

    ``off_sheet`` (``opju_curve_sheets.off_sheet_ids``) names the sheet of
    every column id not on its book's first sheet. A curve on sheet N binds
    to the importer's pseudo-book ``Book@N`` (``opju_curve_sheets.curve_sheet``
    decides; ``x`` keeps its column NAME, which the frontend looks up in that
    pseudo-book). A curve whose sheet is not proven is left out -- after
    colour resolution, so the kept curves keep their plot-order colours --
    and appended to ``omitted`` as ``(plot index, {book, x, y, recorded, reason})``; the
    index is the curve's position in plot order, the order ``legend_labels`` follows. ``gates``
    (``opju_sheet_signals.sheet_map``) omits the same way an unproven-filter book's curve
    (``worksheet_filter``, ``SheetGates.filter_omits``) and a curve placed only by the second
    sheet signal when ``newly_proven_reason`` gives a reason, or when the layer plots it again
    (``plotted_twice``). Dedup is per ``(book, y, sheet)`` and recorded X (``plot_key``), so
    a layer plotting ``B`` of two sheets, or against two X columns, keeps both.
    A plot Origin HIDES (``token_hidden``) is omitted the same way, ``hidden_in_origin``.
    ``window`` (one-layer page): the ``(first, last)`` of ONE window, else each curve's ``rows``.
    """
    off = off_sheet or {}
    dotted = dotted_datasets(b)
    out: list[dict[str, str | float]] = []
    records: list[bytes | None] = []
    notes: list[dict[str, str]] = []  # per curve: its sheet note (reason "" = kept)
    cids: list[int] = []  # per curve: its column id (opju_error_bars links)
    unhidden: list[str] = []  # per curve: its reason were it not hidden
    seen: dict[tuple[str, ...], int] = {}  # key -> its curve's index
    plots = [] if plots is None else plots  # the key of every plot in layer order (F-1561)
    again: set[int] = set()  # indices of curves the layer plots a second time (row-range parts)
    placed: set[int] = set()  # indices of curves the second/third sheet signal placed
    sheet_x: dict[str, str] | None = None  # built on first need
    prev: tuple[str, str] | None = None  # the previous curve's (sheet, X)
    tokens = list(CURVE_TOKEN.finditer(b, start, end))  # every id-chunk width
    token_starts = [t.start() for t in tokens] + [end]  # a token's record runs to the next token
    # the forms read before (opju_curve_token): one naming the same id keeps the shipped curve
    shipped = {token_id(b, t) for t in tokens if is_shipped_form(t)}
    # plots Origin HIDES (record offset 38, opju_curve_token_x.token_hidden): left out as
    # `hidden_in_origin`; an id another token of the layer does not mark hidden stays drawn
    flags = [(token_id(b, t), token_hidden(b, t.start() + 3)) for t in tokens]
    hidden = {c for c, h in flags if h} - {c for c, h in flags if not h}
    for m in tokens:
        cid = token_id(b, m)
        if cid is None or in_style_holder(b, m.start() - 1):
            continue  # not a plot (a plot-style template's column reference)
        z_col = cid not in table.ids and cid in table.z_ids
        info = table.z_ids[cid] if z_col else table.ids.get(cid)
        if info is None or (not is_shipped_form(m) and cid in shipped):
            spare(plots, b, m, cid, info is not None, is_shipped_form(m))  # still numbered
            continue
        book, y_col = info
        partner = table.x_partner.get(cid)
        rb, rp = token_at(b, m, cid)  # the record's own X id: unpacked where LZ4-packed (F-811)
        # the token's own X (record offset 35) outranks the Y's designated X
        partner, x_reason = token_x(b, m.start() + 3, book, partner, table.ids)
        recorded_x = token_x_id(rb, rp + 3)  # the record's own X id, if written
        partner_info = table.ids.get(partner) if partner is not None else None
        x_unread = partner is not None and partner_info is None and has_unread_column(book, dotted)
        if partner_info is not None and partner_info[0] == book:
            x_col = partner_info[1]
        else:
            partner = None  # no same-book partner: the book's X name stands in
            x_col = table.book_x.get(book, "A")
        sheet, reason = curve_sheet(cid, book, partner, off)
        if partner is None and not reason and sheet != book:
            # re-bound with no stored partner: sheet N's own first X column
            if sheet_x is None:
                sheet_x = sheet_x_names(table.ids, table.x_ids, off)
            x_col = sheet_x.get(sheet, x_col)
            reason = "" if sheet in sheet_x else missing_x_reason(book, table.ids, table.x_ids, off)
        # the token IS the sparse .opj record; its 0x80 tag sits 3 bytes in
        stat_record = opju_style_record(rb, rp + 3)
        if not x_reason and recorded_x is None and (z_col or cid in table.x_ids):
            # a 206 plot with no X field: Origin's x is `_A` (COM, OverallError C, penguins A)
            if rowless_kind(X_NOT_A_COLUMN, stat_record, b, m.start() + 3) == "box":
                x_reason = X_NOT_A_COLUMN
        # a box / histogram plot has no X column: drawn from its Y alone
        stat = rowless_kind(x_reason, stat_record, b, m.start() + 3)
        # F-801: a row-less plot needs no sheet X (``xFree``: opju_x_free_boxes judges the box)
        reason = "" if (free := bool(stat) and reason == "sheet_x_not_found") else reason
        if z_col and stat not in _Z_PLOTS and not z_column_read(stat_record, recorded_x):
            spare(plots, b, m, -1, False, True)  # numbered: no column
            continue  # a Z column of a plot type not decoded here (F-1537)
        # X id 0 on a plain XY plot = Origin's "Row Numbers" X, 1..n (COM): F-483
        rows_x = x_reason == X_NOT_A_COLUMN and not stat
        reason = stat_x_reason(stat, stat_record, reason or ("" if stat or rows_x else x_reason))
        if not reason and x_unread:  # its X is a column the reader cannot import (F-485)
            reason = X_COLUMN_NOT_IMPORTED
        if not reason and gates is not None and gates.filter_omits(book):
            reason = "worksheet_filter"  # rows Origin filters out (opju_sheet_signals)
        newly = gates.newly if gates is not None else frozenset()
        if not reason and stat not in X_FREE and (cid in newly or partner in newly):
            span = (m.end(), token_starts[bisect_right(token_starts, m.start())])
            ids = {**table.ids, **table.z_ids}
            reason = newly_proven_reason(b, cid, x_col, span, (start, end), ids, table.x_ids)
        itself = x_col == y_col and partner is None and not stat and not rows_x  # never its own X
        this = (sheet or book, x_col)
        if not reason and (itself or _yerr_x_unproven(m, cid, partner, table, prev, this)):
            reason = "x_unproven"
        own_x = partner is not None and partner == recorded_x  # the record names this X itself
        key = plot_key(seen, out, (book, y_col, sheet), x_col, own_x)
        plots.append(Key(key, cid, token_hidden(b, m.start() + 3)))
        if key in seen:
            # Origin plots the same column again (row-range parts, SOP_meas Graph12 x3):
            # undecoded, so a curve only the new sheet signals place is withheld (item 67)
            k = seen[key]
            again.add(k)
            if notes[k]["reason"] == HIDDEN_IN_ORIGIN and cid not in hidden:
                # fail closed: another id shows the same (book, Y, sheet): not "hidden" after all
                notes[k]["reason"] = unhidden[k]
            if k in placed and not notes[k]["reason"]:
                notes[k]["reason"] = "plotted_twice"
            continue
        seen[key] = len(out)
        if cid in newly or partner in newly:
            placed.add(len(out))
        curve: dict[str, str | float] = {"book": sheet or book, "x": x_col, "y": y_col}
        curve.update({"xFree": True} if free else {})
        if rows_x:
            curve["x"] = ""
            curve["xRows"] = True  # drawn against the row number, or x0 + i * dx (F-483, F-484)
            ivf = interval_fields(b, sheet or book, y_col)
            if ivf is None:  # an interval that cannot be read: never row numbers for it
                reason = reason or INTERVAL_UNREAD
            else:
                curve.update(ivf)
        elif own_x:  # the frontend lets it win over nearest-preceding-X (A2)
            curve["xRecorded"] = True
        record = stat_record
        curve.update(attached_fields(rb, rp + 3))  # F-1600: on the layer's second Y axis
        if record is not None:
            curve.update(style_fields(record))
            curve.update(offset_proof_fields(record))  # transient tag (opju_offset_proof)
        if not reason:  # a plot of part of its column: no row-range binding
            reason = range_reason(b, record, sheet or book, y_col)
        # an error-bar DataPlot is never a line: its bars go on the curve it
        # decorates where proven (opju_error_bars), else it stays left out
        reason = error_bar_reason(record) or plot_3d_reason(record or b"") or reason
        reason = reason or drawless_reason(record)
        unhidden.append(reason)
        if cid in hidden:  # Origin does not draw it: no other reason applies
            reason = HIDDEN_IN_ORIGIN
        style = curve_plot_style(rb, rp)
        if style:
            curve["style"] = style
        # area / step / column, or a row-less box / histogram; step style withheld
        apply_plot_kind(curve, record, stat)
        # row numbers draw a line / scatter only: a bar, area, error bar or histogram stays left out
        if rows_x and ("plotType" in curve or "style" not in curve) and not reason:
            reason = unhidden[-1] = X_NOT_A_COLUMN
        nxt = token_starts[bisect_right(token_starts, m.start())]
        # a bubble / colour-mapped scatter's size / colour column (modifier block)
        mods = token_modifiers(b, m.end(), nxt)
        apply_marker_modifiers(curve, mods, record)
        apply_mark_modifiers(curve, mods, record)  # floating column width, vector ends
        apply_curve_objects(curve, b, m.start(), nxt)  # fill target (F-950), gradient map (F-1360)
        apply_data_labels(curve, record, b, m.start(), nxt)  # Origin's data labels (F-1250)
        out.append(with_drop_lines(curve, record))  # vertical drop lines draw as sticks (F-1068)
        prev = (sheet or book, x_col)
        records.append(record)
        cids.append(cid)
        notes.append({"book": book, "x": x_col, "y": y_col, "recorded": sheet, "reason": reason})
    # auto/increment placeholders resolve by group role + plot order
    # (curve_style_color.apply_increment_colors, pixel-oracle-verified)
    settle(plots)  # opju_plot_numbers
    link_fill_partners(out, plots)  # a band names its target plot, repeats included
    apply_increment_colors(out, records)
    rows = None  # one window, else each ranged curve keeps its own rows (before error plots link)
    if window is not None and gates is not None:
        rows = layer_window(b, out, records, [n["reason"] for n in notes], gates.filtered_books)
        if rows is None:
            keep_curve_rows(b, out, records, notes, gates.filtered_books, again)
    # an error plot's note names its curve (opju_error_bars); all token ids, skipped ones too
    layer_ids = {i for t in tokens if (i := token_id(b, t)) is not None}
    link_error_plots(notes, cids, [error_link(r) for r in records], layer_ids)
    if window is not None and rows is not None:
        window.append(rows)
        for n in notes:
            n["reason"] = "" if n["reason"] == RANGED else n["reason"]
    kept = [c for c, n in zip(out, notes, strict=True) if not n["reason"]]
    if omitted is not None:  # unique: `seen` already deduped the key
        left = [(i, n, c) for i, (c, n) in enumerate(zip(out, notes, strict=True)) if n["reason"]]
        omitted.extend((i, with_look(n, c, window is not None)) for i, n, c in left)
    return kept
