"""Column charts over TEXT categories: the grouped / stacked chart the Stat Stage draws (F-521).

A column plot (203) or a stacked one (213) whose X is a Text column draws one bar per category
at its text: ``cropsinsilico`` Figure4, ``RSOS_SC_micstruc`` RSOS_SC_BAR, the tilapia
``生化指标非线性`` pages, ``mobilebandwidth`` Figure_19. Origin puts a layer's column plots, one
plot group, side by side per category (``opju_bar_kinds``, F-104); the app has one chart for that,
the Stat Stage bar chart with its category axis, error columns, stacking and 100 % mode. Before
this module its gate asked for ONE numeric X column, so a text X was left out as
``x_not_imported`` (a plot of a sheet other than the first) or drew as lines (one sheet).

**The rule** (every part required, else the page is as before):

* the layer is the only one of its page, upright (``axes_exchanged`` read and clear), and every
  curve is the same column kind, at least two, one plot group (a head and its members);
* every curve's X is a Text column of its own book, with a non-blank cell per category (trailing
  blanks dropped), no row filter, no row range, no row-number X;
* the curve has a Y value only in rows that have a category cell (a value beside no category
  would be drawn by Origin where the chart has no slot);
* the categories JOIN (:func:`join_categories`): the text columns are one list, or each list
  has no repeated text and the chart's categories are their union in first-seen order. A repeated
  text in lists that differ has no proven meaning (two bars on one category, or two slots), so
  it is not joined.

The frontend builds the chart's one dataset from the live books by the same rule
(``lib/originCategoryJoin.ts``, pinned against this module by
``tests/fixtures/wire/category_join.json``): a bar of curve k over category c is the curve's value
in the row whose cell is c, never the row number, so a sheet in another order, with a missing
category, or from another book still sits under its own category. Error columns ride along: the
Stat Stage draws a column's error of a one-row category as its whisker.

The figure says ``bar_categories`` (the layer's X is joined text) and, as ever,
``bar_marks_not_decoded``: Origin's bar colours, patterns, widths and gaps are not drawn.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

__all__ = [
    "BAR_CATEGORIES",
    "CATEGORY_ERRORS_UNSUPPORTED",
    "CATEGORY_KINDS",
    "TEXT_X_BAR",
    "all_text_x",
    "category_curves",
    "category_layout",
    "join_series",
    "refuse_rich_errors",
    "join_categories",
    "text_cells",
    "text_x_bar",
]

# figure flag: the chart's categories are the curves' joined text X
BAR_CATEGORIES = "bar_categories"
CATEGORY_ERRORS_UNSUPPORTED = "category_error_bars_unsupported"  # asymmetric / X / band error bars
TEXT_X_BAR = "textXBar"  # provisional curve key: a text X admitted past ``x_not_imported``
CATEGORY_KINDS = frozenset({"column", "stacked_column"})
# keys of a curve that put its rows somewhere other than "row i is category i"
_ROW_KEYS = ("rowFilter", "xRows", "xStart", "xStep", "rowRange", "rows")
# error plots the Stat Stage cannot draw as one whisker (attached later, ``opju_error_bars``)
_NOT_SYMMETRIC = ("yErrPlus", "yErrMinus", "xErr", "xErrPlus", "xErrMinus", "errBand")


def _book(books: Sequence[Any], key: str) -> Any | None:
    return next((b for b in books if str(b.metadata.get("origin_book") or "") == key), None)


def text_cells(books: Sequence[Any], book: str, x: str) -> list[str] | None:
    """The categories of text column ``x`` of ``book``: its cells, trailing blanks dropped,
    ``None`` when ``x`` is not a Text column of the book or a cell inside the list is blank."""
    bk = _book(books, book)
    text = bk.metadata.get("origin_text_columns") if bk is not None else None
    cells = text.get(x) if isinstance(text, Mapping) else None
    if not isinstance(cells, list):
        return None
    out = [str(c).strip() for c in cells]
    while out and not out[-1]:
        out.pop()
    return out if out and all(out) else None


def text_x_bar(curve: Mapping[str, Any], columns: Mapping[str, Any]) -> bool:
    """``True`` for a curve that plots a column kind against a Text column designated X of a
    book with no numeric X (``columns``: ``opju_curve_sheets._book_columns``): the one X the
    sheet check admits past ``x_not_imported`` for the category chart."""
    entry = columns.get(str(curve.get("book")))
    return (
        entry is not None
        and curve.get("plotType") in CATEGORY_KINDS | {"bar", None}
        and bool(curve.get("x"))
        and curve.get("x") in entry[2]
    )


def join_categories(lists: Sequence[Sequence[str]]) -> list[str] | None:
    """The chart's categories for curves whose text X columns are ``lists``: the one list when
    all are equal (a repeated text is then its own slot per row, as the text-X overlay draws
    it), else the union in first-seen order when no list repeats a text; ``None`` otherwise."""
    if not lists:
        return None
    first = list(lists[0])
    if all(list(lst) == first for lst in lists):
        return first
    if any(len(set(lst)) != len(lst) for lst in lists):
        return None
    seen: dict[str, None] = {}
    for lst in lists:
        for cell in lst:
            seen.setdefault(cell)
    return list(seen)


def join_series(
    lists: Sequence[Sequence[str]], series: Sequence[Sequence[float]]
) -> tuple[list[str], list[list[float]]] | None:
    """The chart's categories and, per curve, its value under each (NaN: none): curve k's value
    for category c is ``series[k]`` at the row whose cell is c. The twin of
    ``lib/originCategoryJoin.ts``; ``tests/fixtures/wire/category_join.json`` pins both."""
    labels = join_categories(lists)
    if labels is None or len(lists) != len(series):
        return None
    out: list[list[float]] = []
    for cells, ys in zip(lists, series, strict=True):
        if list(cells) == labels:  # one list: row i is category i (a repeated text is its own slot)
            out.append([float(ys[i]) if i < len(ys) else float("nan") for i in range(len(labels))])
            continue
        row = {cell: i for i, cell in enumerate(cells)}
        out.append(
            [float(ys[row[c]]) if c in row and row[c] < len(ys) else float("nan") for c in labels]
        )
    return labels, out


def _values_have_a_category(books: Sequence[Any], curve: Mapping[str, Any], n: int) -> bool:
    """No finite Y below the category cells' rows ``n`` and beyond: a value Origin has no
    category for."""
    bk = _book(books, str(curve.get("book")))
    names = [str(c) for c in bk.metadata.get("origin_column_names") or []] if bk else []
    y = str(curve.get("y"))
    if bk is None or y not in names:
        return False
    col = np.asarray(np.asarray(bk.values, dtype=float)[:, names.index(y)], dtype=float)
    return not bool(np.any(np.isfinite(col[n:])))


def category_layout(
    curves: Sequence[Mapping[str, Any]],
    kind: str,
    layers: int,
    exchanged: object,
    grouped: bool,
    books: Sequence[Any],
) -> bool:
    """``True`` when the layer's ``curves`` (all of column kind ``kind``) are the text-category
    chart of the module docstring. ``grouped``: they are one plot group (head + members)."""
    if layers != 1 or exchanged is not False or len(curves) < 2 or not grouped:
        return False
    if any(c.get("plotType") != kind for c in curves):
        return False
    if any(c.get(k) for c in curves for k in _ROW_KEYS) or any(c.get("yErr") for c in curves):
        return False
    lists: list[list[str]] = []
    for c in curves:
        cells = text_cells(books, str(c.get("book")), str(c.get("x") or ""))
        if cells is None or not _values_have_a_category(books, c, len(cells)):
            return False
        lists.append(cells)
    return join_categories(lists) is not None


def all_text_x(curves: Sequence[Mapping[str, Any]], books: Sequence[Any]) -> bool:
    """``True`` when every curve plots against a Text column of its own book."""
    return bool(curves) and all(
        text_cells(books, str(c.get("book")), str(c.get("x") or "")) is not None for c in curves
    )


def refuse_rich_errors(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with every category chart whose curves carry an error bar the Stat Stage cannot
    draw as one whisker (asymmetric halves, X bars, a band: attached after the layout was decided,
    ``opju_error_bars``) turned back into left-out curves, reason ``CATEGORY_ERRORS_UNSUPPORTED``:
    half an error bar would be drawn as none."""
    out: list[dict[str, Any]] = []
    for fig in figs:
        curves = fig.get("curves") or []
        if not fig.get(BAR_CATEGORIES) or not any(c.get(k) for c in curves for k in _NOT_SYMMETRIC):
            out.append(fig)
            continue
        notes = list(fig.get("curve_sheet_omitted") or [])
        for c in curves:
            book = str(c.get("book", ""))
            notes.append(
                {
                    "book": book.rpartition("@")[0] or book,
                    "x": str(c.get("x", "")),
                    "y": str(c.get("y", "")),
                    "recorded": book,
                    "reason": CATEGORY_ERRORS_UNSUPPORTED,
                }
            )
        gone = (BAR_CATEGORIES, "bar_layout", "bar_marks_not_decoded")
        keep = {k: v for k, v in fig.items() if k not in gone}
        out.append({**keep, "curves": [], "legend_labels": [], "curve_sheet_omitted": notes})
    return out


def category_curves(curves: Sequence[Mapping[str, Any]]) -> list[int]:
    """Positions of the curves a text X was admitted for (``TEXT_X_BAR``)."""
    return [i for i, c in enumerate(curves) if c.get(TEXT_X_BAR)]
