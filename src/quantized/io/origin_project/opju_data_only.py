"""Data-only books: the loose datasets a figure plots (owner decision 2026-12-11, F-914).

A loose dataset belongs to no worksheet window: its book was deleted or renamed (F-037 keeps such
datasets out of the Library on purpose). Origin still draws a graph that plots one, and F-911
reads WHICH dataset a plot names by its place among the file's dataset headers (verified against
Origin to 1e-12). Dropping those columns left the figure with nothing to bind.

The owner's rule: a loose dataset that a figure plots is imported into a HIDDEN, READ-ONLY "data
only" book (``metadata["origin_data_only"]``), named after the dataset's own book, that the
figure binds to through the usual binder. The Library hides it unless the user asks (it is
protected like any protected sheet); every other loose dataset stays out, as F-037 says.

This module only DECIDES which loose books are kept (``plotted_loose_keys``) and settles the
figures against the books that were built (``settle_data_only``): a plot of a loose book whose
column was not imported stays a ``loose_dataset`` note, never a curve of a book that is not there.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_curve_sheets import unbound_rebinds
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable, opju_pages
from quantized.io.origin_project.opju_ordinal_ids import ordinal_columns
from quantized.io.origin_project.opju_unresolved_columns import unresolved_ids

__all__ = [
    "DATA_ONLY_KEY",
    "loose_keys",
    "plotted_loose_keys",
    "prune_data_only",
    "settle_data_only",
]

DATA_ONLY_KEY = "origin_data_only"


def loose_keys(b: bytes, table: ColumnIdTable) -> frozenset[str]:
    """Every book key (``Book`` / ``Book@N``) of a loose dataset the file's ids can name."""
    ordinal = ordinal_columns(b, table)
    return frozenset(o.key for o in ordinal.ids.values() if o.loose) if ordinal else frozenset()


def plotted_loose_keys(b: bytes, table: ColumnIdTable) -> list[str]:
    """The loose book keys some graph page plots by an id the table does not hold, in file order.

    Page level: a layer that already draws other curves binds nothing (F-910 / F-911 act on a
    layer with no curve), so a key here can be one no figure ends up binding; the book is then
    hidden and unused, never wrong."""
    ordinal = ordinal_columns(b, table)
    if ordinal is None:
        return []
    keys = {cid: o.key for cid, o in ordinal.ids.items() if o.loose}
    if not keys:
        return []
    pages = opju_pages(b)
    bounds = [*pages, (len(b), "")]
    found: dict[str, None] = {}
    for (start, _n), (end, _m) in zip(bounds, bounds[1:], strict=False):
        for cid in unresolved_ids(b, start, end, table):
            if cid in keys:
                found.setdefault(keys[cid])
    return list(found)


def settle_data_only(
    figs: list[dict[str, Any]], books: Iterable[DataStruct], b: bytes, table: ColumnIdTable
) -> list[dict[str, Any]]:
    """``figs`` with every curve bound to a loose book that the imported ``books`` cannot draw
    (the book, its Y or its X was not imported) moved to ``curve_sheet_omitted``, as a re-bound
    sheet's curve is (``unbound_rebinds``, with the same reasons)."""
    keys = loose_keys(b, table)
    return unbound_rebinds(figs, books, also=keys) if keys else figs


def prune_data_only(books: list[DataStruct], figs: Iterable[dict[str, Any]]) -> list[DataStruct]:
    """``books`` without the data-only books no figure draws a curve from: a page-level reading
    keeps a loose book whose plot a later step leaves out (a map plot, an unproven sheet X), and
    a hidden book nothing binds to would only be clutter."""
    used = {str(c.get("book")) for f in figs for c in f.get("curves") or []}
    return [
        b
        for b in books
        if not b.metadata.get(DATA_ONLY_KEY) or str(b.metadata.get("origin_book")) in used
    ]
