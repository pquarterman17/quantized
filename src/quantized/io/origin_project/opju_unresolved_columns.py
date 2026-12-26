"""A plot whose column id names no worksheet column is named, not silently lost.

``opju_figure_curves.extract_curves_by_id`` binds a plot's id token through the
column-id table, which holds the columns of every worksheet WINDOW. A plot of
data that no window owns has an id the table does not hold, and the token was
skipped without a trace: a layer plotting only such data had no curves, no
omission and no source hint, so the import gate dropped it as "no bound curves
or source hint" while Origin draws the plot (the 2026-12-10 census of
``tools/plot_corpus/empty_pages_census.py`` read back in Origin:
``docs/origin_re/empty_pages_2026-12.md``). Two kinds were measured: loose
datasets (``[??]`` data references: no sheet, F-037) and analysis result sheets
(a fit curve, a Pareto bin table) whose columns the table never resolves.

Only a layer with no curve at all is touched (kept or omitted): where other
curves resolve, the layer already draws and its drawn set is unchanged. The note
carries no book or column (none is known): the reason names the loss.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN, token_id
from quantized.io.origin_project.opju_curves_allcols import in_style_holder
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable, extract_curves_by_id
from quantized.io.origin_project.opju_function_plots import FUNCTION_BOOK, XRange, bind_functions
from quantized.io.origin_project.opju_ordinal_ids import (
    OrdinalId,
    ordinal_columns,
    proven_functions,
)
from quantized.io.origin_project.opju_packed_layer import packed_layer_curves
from quantized.io.origin_project.opju_sheet_signals import SheetGates

__all__ = [
    "COLUMN_ID_UNRESOLVED",
    "LOOSE_DATASET",
    "extract_curves_noting_unresolved",
    "settle_unresolved",
    "unresolved_ids",
]

_DRAWN = ("curves", "map", "ternary", "data_marks", "stat_layer")

COLUMN_ID_UNRESOLVED = "column_id_unresolved"
LOOSE_DATASET = "loose_dataset"


def unresolved_ids(b: bytes, start: int, end: int, table: ColumnIdTable) -> list[int]:
    """Every plot-token column id of ``b[start:end)`` that names no column of the table, in token
    order, once each (a point's own look is not a plot)."""
    seen: dict[int, None] = {}
    for m in CURVE_TOKEN.finditer(b, start, end):
        cid = token_id(b, m)
        if (
            cid is None
            or cid in table.ids
            or cid in table.z_ids
            or in_style_holder(b, m.start() - 1)
        ):
            continue
        seen.setdefault(cid)
    return list(seen)


def extract_curves_noting_unresolved(
    b: bytes,
    start: int,
    end: int,
    table: ColumnIdTable,
    off_sheet: Mapping[int, str] | None,
    omitted: list[tuple[int, dict[str, str]]],
    gates: SheetGates | None,
    window: list[tuple[int, int]] | None,
    page: str = "",
    plots: list[tuple[str, str, str]] | None = None,
    x_range: XRange | None = None,
) -> list[dict[str, Any]]:
    """:func:`_layer_curves` with the layer's function plots among the curves, each at its place
    in plot order (F-1667, ``opju_function_plots``). ``x_range``: ``opju_function_plots``.

    A layer whose other plots are all without a record (a map under two functions) still reads
    those by their header's place, as it does without the functions: else they went unnamed."""
    named = proven_functions(b, table)
    unresolved = unresolved_ids(b, start, end, table)
    functions = {c: named[c] for c in unresolved if c in named}
    if functions:
        others = [c for c in unresolved if c not in named]
        if others and not _plots_a_column(b, start, end, table):
            placed = ordinal_columns(b, table)
            if placed and any(c in placed.ids for c in others):
                table, off_sheet = _with_places(table, off_sheet, placed.ids)
        ids = {c: (FUNCTION_BOOK, f.name) for c, f in functions.items()}
        table = table._replace(ids={**table.ids, **ids})
    where = (off_sheet, omitted, gates, window, page, plots)
    curves = _layer_curves(b, start, end, table, *where)
    return bind_functions(curves, omitted, functions, x_range) if functions else curves


def _plots_a_column(b: bytes, start: int, end: int, table: ColumnIdTable) -> bool:
    """Does any plot of the layer name a column the table records?"""
    return any(
        token_id(b, m) in table.ids and not in_style_holder(b, m.start() - 1)
        for m in CURVE_TOKEN.finditer(b, start, end)
    )


def _with_places(
    table: ColumnIdTable, off_sheet: Mapping[int, str] | None, placed: Mapping[int, OrdinalId]
) -> tuple[ColumnIdTable, dict[int, str]]:
    """The table and the sheets with every id that is read from its header's place."""
    ids = {**table.ids, **{c: (o.book, o.column) for c, o in placed.items()}}
    return table._replace(ids=ids), {**(off_sheet or {}), **{c: o.key for c, o in placed.items()}}


def _layer_curves(
    b: bytes,
    start: int,
    end: int,
    table: ColumnIdTable,
    off_sheet: Mapping[int, str] | None,
    omitted: list[tuple[int, dict[str, str]]],
    gates: SheetGates | None,
    window: list[tuple[int, int]] | None,
    page: str = "",
    plots: list[tuple[str, str, str]] | None = None,
) -> list[dict[str, str | float]]:
    """``extract_curves_by_id``, plus one ``column_id_unresolved`` note per unresolved plot id
    when the layer has no curve at all (module docstring). ``plots`` receives the key of every
    plot of the layer in plot order, a repeated column too, when the curves returned are the
    stored layer's own; it is left empty where they come from another reading."""
    kept = len(omitted)
    seen: list[tuple[str, str, str]] = []
    curves = extract_curves_by_id(b, start, end, table, off_sheet, omitted, gates, window, seen)
    if curves:
        # a layer inside a fit page's attachment whose raw search drew curves read them from
        # half-copied bytes (a missing fit curve, a wrong column, F-940): its own page replaces them
        packed_notes: list[tuple[int, dict[str, str]]] = []
        theirs: list[tuple[str, str, str]] = []
        packed = packed_layer_curves(b, start, page, table, off_sheet, packed_notes, gates, theirs)
        if packed:
            if plots is not None:
                plots.extend(theirs)
            del omitted[kept:]
            omitted.extend(packed_notes)
            return packed
    if curves or omitted:
        if plots is not None:
            plots.extend(seen)
        return curves
    curves = packed_layer_curves(b, start, page, table, off_sheet, omitted, gates, plots)  # F-916
    if curves or omitted:
        return curves
    left = unresolved_ids(b, start, end, table)
    ordinal = ordinal_columns(b, table) if left else None
    found = {c: ordinal.ids[c] for c in left if ordinal and c in ordinal.ids}
    if ordinal and found:
        where = (b, start, end, table, off_sheet, omitted, gates, window)
        curves = _by_place(*where, ordinal.ids, plots)
        left = [c for c in left if c not in found]
    notes = [_note(None) for c in left]
    if curves:  # a layer that draws names only what it proved (F-910 stays for empty layers)
        notes = []
    base = 1 + max((i for i, _ in omitted), default=-1)  # past every plot already left out
    omitted.extend((base + i, n) for i, n in enumerate(notes))
    return curves


def _note(_cid: object) -> dict[str, str]:
    return {"book": "", "x": "", "y": "", "recorded": "", "reason": COLUMN_ID_UNRESOLVED}


def _by_place(
    b: bytes,
    start: int,
    end: int,
    table: ColumnIdTable,
    off_sheet: Mapping[int, str] | None,
    omitted: list[tuple[int, dict[str, str]]],
    gates: SheetGates | None,
    window: list[tuple[int, int]] | None,
    placed: Mapping[int, OrdinalId],
    plots: list[tuple[str, str, str]] | None = None,
) -> list[dict[str, str | float]]:
    """The layer's curves with the ids read from their header's place added to the table. A
    dataset no window owns binds to its data-only book (``opju_data_only``, F-914); the importer
    then checks that book was built. Every placed id goes in, not only the plotted ones: a curve
    record names its X by id too."""
    table, sheets = _with_places(table, off_sheet, placed)
    rows: list[tuple[int, int]] | None = [] if window is not None else None
    curves = extract_curves_by_id(
        b, start, end, table, sheets, omitted, gates, rows, plots
    )
    if window is not None and rows:
        window.extend(rows)
    return curves


def settle_unresolved(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop the ``column_id_unresolved`` notes of a figure that draws after all: a map layer's
    token names its matrix (bound later, ``bind_map_books``), a stat layer or a mark layer draws
    without curves. The note stays only where nothing is drawn: it explains the empty page."""
    out = []
    for f in figs:
        notes = f.get("curve_sheet_omitted") or []
        named = (COLUMN_ID_UNRESOLVED, LOOSE_DATASET)
        only = bool(notes) and all(isinstance(n, dict) and n.get("reason") in named for n in notes)
        out.append(
            {**f, "curve_sheet_omitted": []} if only and any(f.get(k) for k in _DRAWN) else f
        )
    return out
