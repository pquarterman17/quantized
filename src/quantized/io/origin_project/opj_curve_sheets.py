"""The sheet an ``.opj`` graph curve's column is on, and drawing it from there.

A curve anchor names the column it plots by a u16 object id
(``opj_curves.column_id_map``), and that map reports a column as
``(book, column letter)``: the WORKBOOK, which in the Library is the book's
sheet 1. The same object id sits at 0x04 of the column's property block, and
``opj_sheets`` binds those property blocks to the sheet ids the datasets
carry (``Book_A@N``). So the file records a sheet for every curve column.

A curve recorded on another sheet is bound to THAT sheet (owner decision
2026-12-24, replacing "report, do not re-bind" of 2026-11-13; Origin over COM
names the recorded sheet in 25 of 25 such curves,
``docs/origin_re/curve_bindings_opj.md``): its Y, its X (the record's own, or
the sheet's own preceding X column) and everything read from the columns. Only
where the import holds every column on that sheet: otherwise nothing is
guessed, the curve keeps the workbook binding and the figure carries a
``curve_sheet_notes`` entry. So it does where only the X is on another sheet
than the curve's Y (a binding names one sheet), marked ``axis: "x"``, and where
the column's sheet is one no dataset could be bound to (named by its place).
"""

from __future__ import annotations

from collections import ChainMap
from collections.abc import Mapping, MutableMapping, Sequence
from dataclasses import dataclass

from quantized.io.origin_project.opj_datasets import DatasetHeader, parse_dataset_header
from quantized.io.origin_project.opj_sheets import (
    WindowSheet,
    bind_worksheets,
    book_key,
    sole_sheet_books,
    window_sheets,
)
from quantized.io.origin_project.opju_curve_token_x import (
    bind_x,
    field_x_id,
    record_field,
)
from quantized.io.origin_project.opju_plot_kinds import rowless_kind

__all__ = [
    "RECORDED",
    "RECORDED_AXIS",
    "SheetColumns",
    "bind_curve",
    "curve_sheet_columns",
    "layer_sheet_notes",
]

# a curve's private key: the sheet the file records, when it could not be drawn from it
RECORDED = "_recorded"
# beside it, ``"x"``: it is the X column that is on that sheet, the Y is where the curve is
RECORDED_AXIS = "_recorded_axis"

_IdMap = Mapping[int, tuple[str, str]]
# windows.py's plot-designation enum (0=Y, 3=X, ...) -- see its `_DESIGNATION`.
_DESIGNATION_X = 3


@dataclass(frozen=True)
class SheetColumns:
    """The project's sheets, as a curve binding needs them."""

    keys: Mapping[int, str]  # column object id -> the book key of its sheet
    order: Mapping[str, list[tuple[str, int]]]  # book key -> (column, designation), 3 = X
    held: frozenset[tuple[str, str]]  # (book key, column) the import has data for

    def view(
        self, cid: int, id_map: _IdMap
    ) -> tuple[MutableMapping[int, tuple[str, str]], dict[str, list[tuple[str, int]]]] | None:
        """``(id map, column order)`` that bind column ``cid`` on its recorded
        sheet, or None: it is on the workbook's own sheet, or not imported."""
        info, key = id_map.get(cid), self.keys.get(cid)
        if info is None or key is None or key == info[0] or (key, info[1]) not in self.held:
            return None
        on_sheet = {
            i: (key, id_map[i][1])
            for i, k in self.keys.items()
            if k == key and i in id_map and (key, id_map[i][1]) in self.held
        }
        ids: ChainMap[int, tuple[str, str]] = ChainMap(on_sheet, dict(id_map))
        return ids, {key: self.order.get(key, [])}


def _importable(
    blocks: Sequence[tuple[int, bytes]],
) -> tuple[list[DatasetHeader], list[DatasetHeader]]:
    """``(every dataset header, those whose data block the reader can decode)``."""
    heads: list[DatasetHeader] = []
    good: list[DatasetHeader] = []
    for k, (size, payload) in enumerate(blocks):
        if not size or (h := parse_dataset_header(payload)) is None:
            continue
        heads.append(h)
        if h.kind is not None and k + 1 < len(blocks) and blocks[k + 1][0] == h.data_size:
            good.append(h)
    return heads, good


def curve_sheet_columns(blocks: Sequence[tuple[int, bytes]]) -> SheetColumns:
    """The sheets of the whole project.

    ``blocks`` is the FULL walk, NULL blocks included (``window_sheets``
    reads a NULL as "this column has no label"). A column whose sheet the
    dataset binding could not place has no entry: nothing is said about it.
    """
    heads, good = _importable(blocks)
    if not heads:
        return SheetColumns({}, {}, frozenset())
    sheets: dict[str, list[WindowSheet]] = window_sheets(blocks)
    bound, _unbound = bind_worksheets(heads, sheets)
    # The reader names a book that is down to one sheet as the book
    # (`opj.py`), so its curves are on the sheet their binding names.
    renamed = sole_sheet_books((h.name for h in heads), sheets)
    keys: dict[int, str] = {}
    order: dict[str, list[tuple[str, int]]] = {}
    for key, sheet in bound.items():
        name = renamed.get(key, key)
        order[name] = [
            (c, _DESIGNATION_X if m.designation == "X" else 0) for c, m in sheet.columns.items()
        ]
        for object_id in sheet.object_ids:
            keys[object_id] = name
    # A later window sheet no dataset sheet was bound to: its columns are still not on sheet 1,
    # which a curve on them would silently be drawn from. Named by its place; never `held`.
    placed = {id(sheet) for sheet in bound.values()}
    for window, found in sheets.items():
        for position, sheet in enumerate(found[1:], start=2):
            if id(sheet) not in placed:
                for object_id in sheet.object_ids:
                    keys.setdefault(object_id, f"sheet {position} of {window}")
    held = frozenset(
        (renamed.get(parsed[1], parsed[1]), h.name.partition("@")[0].rpartition("_")[2])
        for h in good
        if (parsed := book_key(h.name)) is not None
    )
    return SheetColumns(keys, order, held)


def layer_sheet_notes(curves: Sequence[dict[str, object]]) -> list[dict[str, str]]:
    """One note ``{book, x, y, recorded}`` per curve that could not be drawn
    from its recorded sheet, taking the private mark off the curve. Whether
    ``book`` reached the user's Library is not known here; the frontend words
    the note against the books it actually imported."""
    notes: list[dict[str, str]] = []
    for curve in curves:
        recorded = curve.pop(RECORDED, None)
        if recorded is None:
            continue
        note = {k: str(curve.get(k)) for k in ("book", "x", "y")} | {"recorded": str(recorded)}
        if axis := curve.pop(RECORDED_AXIS, None):
            note["axis"] = str(axis)
        if note not in notes:
            notes.append(note)
    return notes


def _record_x(
    record: bytes, book: str, inferred: str | None, id_map: Mapping[int, tuple[str, str]]
) -> tuple[str | None, str, bool]:
    """``(X column name, omit reason, recorded)`` for a curve of ``book``
    whose X was inferred as ``inferred``: the X id the anchor record itself
    stores at offsets 35-36 (``opju_curve_token_x.bind_x``, the same record
    the ``.opju`` token serializes) when its marker validates, else
    ``inferred``. ``recorded`` is True only for the record's own X -- the
    curve then carries ``xRecorded`` exactly like a ``.opju`` curve, so the
    frontend draws it against that X, never its nearest-preceding X (A2).

    A record X of 0 on a box / histogram plot keeps ``inferred`` (those were
    drawn before; ``opju_plot_kinds.rowless_kind``). See
    ``docs/origin_re/curve_bindings_opj.md`` for the evidence."""
    if not book:
        return inferred, "", False
    tx, reason = bind_x(field_x_id(record_field(record)), book, None, id_map)
    if reason and rowless_kind(reason, record) is not None:
        return inferred, "", False
    if tx is None:
        return inferred, reason, False
    return id_map[tx][1], "", True


def _nearest_preceding_x(order: Sequence[tuple[str, int]], y_short: str) -> str | None:
    """The X-designated column (byte ``3``) nearest-preceding ``y_short`` in
    worksheet column order, or ``None`` when ``y_short`` is not on this sheet
    or no X precedes it. Origin's real rule: a Y column plots against the
    closest X-designated column to its left."""
    prev_x: str | None = None
    for short, desig in order:
        if short == y_short:
            return prev_x
        if desig == _DESIGNATION_X:
            prev_x = short
    return None


def _bind(
    record: bytes,
    cid: int,
    id_map: Mapping[int, tuple[str, str]],
    x_columns: Mapping[str, str],
    col_order: Mapping[str, list[tuple[str, int]]] | None,
) -> tuple[str, str, str | None, str, bool]:
    """``(book, column, x, why the record's X is unusable, x recorded)`` of one curve."""
    book, col = id_map.get(cid, ("", ""))
    # Per-curve X: the nearest preceding X-designated column on the book's
    # sheet (Origin's real multi-X pairing); fall back to the book-level
    # designated X only when that can't be resolved.
    x: str | None = None
    if book and col_order is not None and book in col_order:
        x = _nearest_preceding_x(col_order[book], col)
    if book and x is None:
        x = x_columns.get(book)
    # The record's OWN X (offsets 35-38, opju_curve_token_x) outranks the
    # inference above, exactly as in `.opju` (module docstring).
    x, reason, recorded = _record_x(record, book, x, id_map)
    return book, col, x, reason, recorded


def bind_curve(
    record: bytes,
    cid: int,
    id_map: Mapping[int, tuple[str, str]],
    x_columns: Mapping[str, str],
    col_order: Mapping[str, list[tuple[str, int]]] | None,
    sheets: SheetColumns | None = None,
) -> tuple[
    str, str, str | None, str, bool, Mapping[str, list[tuple[str, int]]] | None, dict[str, str]
]:
    """``(book, column, x, why the record's X is unusable, x recorded, the column order used,
    the private marks of a curve that could NOT be drawn from a recorded sheet)`` of one anchor."""
    bound = _bind(record, cid, id_map, x_columns, col_order)
    book = bound[0]
    if sheets is None or not book:
        return (*bound, col_order, {})
    elsewhere = sheets.keys.get(cid, book)
    if elsewhere == book:  # the Y is where the binding says; is the record's X?
        xid = field_x_id(record_field(record)) if bound[4] else None
        x_sheet = sheets.keys.get(xid, book) if xid is not None else book
        marks = {RECORDED: x_sheet, RECORDED_AXIS: "x"} if x_sheet != book else {}
        return (*bound, col_order, marks)
    if view := sheets.view(cid, id_map):
        moved = _bind(record, cid, view[0], {}, view[1])
        if moved[2] is not None and not moved[3] and (elsewhere, moved[2]) in sheets.held:
            return (*moved, view[1], {})
    return (*bound, col_order, {RECORDED: elsewhere})
