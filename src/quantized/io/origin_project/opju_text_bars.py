"""Column and bar plots over TEXT categories that the Stat Stage chart does not hold: XY bars.

``opju_category_bars`` draws ONE layer of two or more upright column plots, every curve in full,
as the Stat Stage's grouped chart. Origin draws more over text categories: a page of two layers (an
inset of the same chart, a bar layer under a line layer), one standalone column, horizontal bars,
and a column plot drawn through part of its rows (``rows``, ``opju_curve_window``). The app's XY
stage draws all of these from the same pieces it draws a column over numbers with: the text column
is the X at category positions 1..N with its cells as tick labels (``lib/originOverlay``), the plot
is a ``bars`` series, a plot group is a ``barSide`` group, a turned layer is a ``"horizontal"`` bar
series (``lib/uplotOrient``) and a curve's rows are its own window (``lib/curveRows``).

**The rule** (every part required, else the layer's text-X curves are left out as
``text_x_bars_not_drawn``; before this module they were left out, or drew as lines):

* every plot of the layer is a column / bar plot over a Text column of its own book, with a
  non-blank cell per category, no row filter, row-number X or X increment;
* the layer's text columns are ONE list (the axis has one set of categories), and a curve has a Y
  value only in rows that have a category cell, inside its own rows when it has them;
* a plot group (a head and its members, two or more plots) is drawn side by side (``barSide``) in an
  upright layer; plots that are each their own group overlap at one position, as Origin draws
  them; a turned layer keeps the standalone case and a grouped, unstacked one with a plain
  cluster (``opju_sideways_group``, F-895: the first plot lowest);
* the layer is not a stack (a 213 / 216 plot stays as ``opju_bar_kinds`` decides), except a
  STACKED turned layer of one plot group (``Stack/Offset`` 1, the tornado), whose plots carry
  ``barStack``: a signed stack, positives right of zero and negatives left of it (F-1100).

Origin's bar widths and gaps are not decoded: the figure says ``bar_marks_not_decoded``.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.io.origin_project.opju_category_bars import TEXT_X_BAR
from quantized.io.origin_project.opju_curve_sheets import without_captions, without_positions
from quantized.io.origin_project.opju_sideways_group import grouped_turned, stacked_turned

__all__ = ["BAR_SIDE", "BAR_STACK", "XY_BARS", "refuse_rows_on_panels", "text_bars_xy"]

BAR_SIDE = "barSide"  # curve: stands side by side with the other flagged bars of its layer
BAR_STACK = "barStack"  # curve: stacked on the flagged bars before it, negatives apart (F-1100)
XY_BARS = "xy_text_bars"  # figure: its bars are XY series over text categories
_KINDS = frozenset({"column", "bar"})
_ROW_KEYS = ("rowFilter", "xRows", "xStart", "xStep", "rowRange")


def _book(books: Sequence[Any], key: str) -> Any | None:
    return next((b for b in books if str(b.metadata.get("origin_book") or "") == key), None)


def _values_in_categories(books: Sequence[Any], curve: dict[str, Any], n: int) -> bool:
    """No finite Y of the curve's rows beyond the ``n`` category cells."""
    bk = _book(books, str(curve.get("book")))
    names = [str(c) for c in bk.metadata.get("origin_column_names") or []] if bk else []
    y = str(curve.get("y"))
    if bk is None or y not in names:
        return False
    col = np.asarray(np.asarray(bk.values, dtype=float)[:, names.index(y)], dtype=float)
    rows = curve.get("rows")
    last = int(rows["to"]) + 1 if isinstance(rows, dict) else len(col)
    first = int(rows["from"]) if isinstance(rows, dict) else 0
    return not bool(np.any(np.isfinite(col[max(first, n) : last])))


def _window_cells(books: Sequence[Any], curve: dict[str, Any]) -> list[str] | None:
    """The categories a curve draws: its text X's cells up to the last row it draws (all of them
    when it has no ``rows``), none blank; ``None`` when the column is no Text column or a drawn
    cell is blank. Cells below the curve's rows are other data of the sheet."""
    bk = _book(books, str(curve.get("book")))
    text = bk.metadata.get("origin_text_columns") if bk is not None else None
    raw = text.get(str(curve.get("x") or "")) if isinstance(text, dict) else None
    if not isinstance(raw, list):
        return None
    cells = [str(c).strip() for c in raw]
    while cells and not cells[-1]:
        cells.pop()
    rows = curve.get("rows")
    first = int(rows["from"]) if isinstance(rows, dict) else 0
    if isinstance(rows, dict):
        cells = cells[: int(rows["to"]) + 1]
    return cells if cells and all(cells[first:]) else None


def _xy_layer(fig: dict[str, Any], books: Sequence[Any]) -> bool:
    """``True`` when the layer's curves are the XY text-bar layer of the module docstring."""
    curves = fig.get("curves") or []
    if not curves or fig.get("axes_exchanged") is None or fig.get("bar_layout"):
        return False
    if any(c.get("plotType") not in _KINDS or any(c.get(k) for k in _ROW_KEYS) for c in curves):
        return False
    if len({c.get("plotType") for c in curves}) != 1:
        return False
    lists: list[list[str]] = []
    for c in curves:
        cells = _window_cells(books, c)
        if cells is None or not _values_in_categories(books, c, len(cells)):
            return False
        lists.append(cells)
    if any(lst != lists[0] for lst in lists):
        return False
    roles = [c.get("plotGroup") for c in curves]
    if fig.get("axes_exchanged") is True:  # a turned layer: one plot, standalone plots, or a group
        return (
            all(r == "standalone" for r in roles)
            or len(curves) == 1
            or grouped_turned(fig, curves)
            or stacked_turned(fig, curves)
        )
    grouped = len(curves) > 1 and roles[0] == "head" and all(r == "member" for r in roles[1:])
    return grouped or all(r == "standalone" for r in roles) or len(curves) == 1


def _xy_lines(fig: dict[str, Any], books: Sequence[Any]) -> bool:
    """``True`` when every plot of the layer is a line / scatter plot over ONE list of text
    categories (``lib/originOverlay``: category positions 1..N, the cells as tick labels)."""
    curves = fig.get("curves") or []
    if not curves or any(c.get("plotType") is not None or c.get("xRows") for c in curves):
        return False
    if any(c.get(k) for c in curves for k in _ROW_KEYS):
        return False
    lists = [_window_cells(books, c) for c in curves]
    return None not in lists and all(lst == lists[0] for lst in lists)


def text_bars_xy(fig: dict[str, Any], books: Sequence[Any]) -> dict[str, Any]:
    """``fig`` with its text-X column / bar plots marked for the XY stage when the layer proves
    (module docstring), and a layer of lines over text categories let through; else unchanged (the
    caller leaves the tagged ones out)."""
    curves = [dict(c) for c in fig.get("curves") or []]
    if curves and all(c.get(TEXT_X_BAR) and c.get("plotType") is None for c in curves):
        if _xy_lines(fig, books):
            kept = [{k: v for k, v in c.items() if k != TEXT_X_BAR} for c in curves]
            return {**fig, "curves": kept}
        return fig
    if not any(c.get("plotType") in _KINDS or c.get(TEXT_X_BAR) for c in curves):
        return fig
    if not _xy_layer(fig, books):
        return fig
    side = (
        (fig.get("axes_exchanged") is False or grouped_turned(fig, curves))
        and len(curves) > 1
        and curves[0].get("plotGroup") == "head"
    )
    stacked = fig.get("axes_exchanged") is True and stacked_turned(fig, curves)
    flag = BAR_STACK if stacked else BAR_SIDE
    marked = [{**c, flag: True} if (side or stacked) else c for c in curves]
    return {**fig, "curves": marked, XY_BARS: True, "bar_marks_not_decoded": True}


def refuse_rows_on_panels(figs: list[dict[str, Any]], reason: str) -> list[dict[str, Any]]:
    """``figs`` with the ``rows`` of a curve turned back to a left-out one (``reason``) where the
    app would draw it on rows Origin does not plot: on a page of SEVERAL layers (its panels draw
    every row), and in a layer of two or more column / bar plots that is no XY text-bar layer (the
    several-columns fallback draws them as lines, which a row span would only cut)."""
    layers: dict[str, int] = {}
    for f in figs:
        layers[str(f.get("name") or "")] = layers.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        curves = list(fig.get("curves") or [])
        gone = [i for i, c in enumerate(curves) if c.get("rows")]
        bars = [c for c in curves if c.get("plotType") in _KINDS]
        xy = fig.get(XY_BARS) or fig.get("xy_column_bars")
        lines = len(bars) > 1 and not (xy or fig.get("bar_layout"))
        if not gone or (layers[str(fig.get("name") or "")] < 2 and not lines):
            out.append(fig)
            continue
        if lines:  # only the column / bar plots: a line of the same layer keeps its rows
            gone = [
                i
                for i in gone
                if curves[i].get("plotType") in _KINDS or layers[str(fig.get("name") or "")] > 1
            ]
        notes = list(fig.get("curve_sheet_omitted") or [])
        for i in gone:
            c = curves[i]
            book = str(c.get("book", ""))
            notes.append(
                {
                    "book": book.rpartition("@")[0] or book,
                    "x": str(c.get("x", "")),
                    "y": str(c.get("y", "")),
                    "recorded": book,
                    "reason": reason,
                }
            )
        out.append(
            {
                **fig,
                "curves": without_positions(curves, gone),
                "legend_labels": without_captions(fig.get("legend_labels") or [], gone),
                "curve_sheet_omitted": notes,
            }
        )
    return out
