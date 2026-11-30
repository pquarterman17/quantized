"""An Origin Pareto page, proven by its own numbers, as the Stat Stage Pareto mode (F-181).

Origin's ``plot_paretoraw`` builds a page of TWO layers from a raw category column: a derived
sheet ``Book@N`` of the same book holds the sorted counts (column B), the running percent with a
leading 0 (column D, the cumulative line of layer 2) and the category labels (a Text column A,
5 cells on a sheet of 6 rows: the sixth row exists only for the cumulative line's leading 0).
Layer 1 is a column plot (203) of B against A; layer 2's 202 line decodes to no curve at all
(F-167), so nothing in the file NAMES D as the cumulative line. The numbers do.

**The rule** (every part required, else the page stays as it was):

* the page has exactly two layers; layer 1's only curve is a ``column`` plot of ``Book@N``'s
  value column ``y`` against ``x``, a Text column of that sheet; layer 2 has no curve and
  nothing omitted, and the same X range;
* ``y`` holds one finite, non-negative number per category cell, then only blanks;
* the Stat Stage Pareto mode (``calc.statplots_pareto``) fed those categories and counts gives
  back the labels and counts in the same order (no repeated category, already descending), and
  another column of the sheet equals ``[0, cumulative percent]`` to rounding;
* the sheet's X is ``0.5, 1.5, ... n + 0.5`` (the bar's edges the line sits on).

The curve is then tagged ``plotType`` ``"pareto"`` (category ``x``, count ``y``): the frontend
opens the Pareto mode summing ``y`` per category. The Count / Percent / Cum % table is switched
on (``pareto_table``) only when a book named in the layer's text objects holds exactly the
mode's table cells. Not copied (F-169): the 80 % reference lines, the right axis title, the
plot title, Origin's colours.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.statplots_pareto import pareto_geometry, pareto_series

__all__ = ["PARETO_TABLE", "apply_pareto"]

PARETO_TABLE = "pareto_table"  # figure flag: Origin's table object holds the mode's cells


def _book(books: Sequence[Any], key: str) -> Any | None:
    return next((b for b in books if str(b.metadata.get("origin_book") or "") == key), None)


def _text_cells(book: Any, column: str) -> list[str] | None:
    text = book.metadata.get("origin_text_columns")
    cells = text.get(column) if isinstance(text, Mapping) else None
    if not isinstance(cells, list):
        return None
    return [str(c).strip() for c in cells]


def _proven(book: Any, x: str, y: str) -> tuple[list[str], np.ndarray] | None:
    """``(labels, counts)`` when ``book`` is a Pareto sheet of category ``x``, count ``y``."""
    cells = _text_cells(book, x)
    names = [str(n) for n in book.metadata.get("origin_column_names") or []]
    if not cells or any(not c for c in cells) or y not in names or len(names) < 2:
        return None
    n = len(cells)
    vals = np.asarray(book.values, dtype=float)
    if vals.shape[0] != n + 1 or not np.allclose(book.time, np.arange(n + 1) + 0.5):
        return None
    count = vals[:, names.index(y)]
    if (
        not np.all(np.isfinite(count[:n]))
        or np.any(np.isfinite(count[n:]))
        or np.any(count[:n] < 0)
    ):
        return None
    try:
        res = pareto_series(cells, count[:n])
    except ValueError:
        return None
    if res["labels"] != cells or not np.allclose(res["values"], count[:n]):
        return None
    line = np.concatenate([[0.0], res["cumulative"]])
    others = (vals[:, i] for i, c in enumerate(names) if c != y)
    if not any(np.allclose(col, line, rtol=1e-9, atol=1e-9) for col in others):
        return None
    return cells, count[:n]


def _table_book(
    layer: Mapping[str, Any], books: Sequence[Any], labels: list[str], count: np.ndarray
) -> bool:
    """Does a book named in the layer's text objects hold exactly the mode's table cells?"""
    cells = pareto_geometry(pareto_series(labels, count), table=True)["table"]["cells"]
    want = np.array(
        [[float(c) for c in row] for row in cells]
    ).T  # category by Count / Percent / Cum %
    for name in layer.get("annotations") or []:
        b = _book(books, str(name))
        if b is None:
            continue
        vals = np.asarray(b.values, dtype=float)
        if vals.ndim != 2 or vals.shape != (3, want.shape[0] - 1):
            continue
        got = np.column_stack(
            [np.asarray(b.time, dtype=float), vals]
        )  # rows: Count / Percent / Cum %
        if np.allclose(got, want.T, atol=1e-9):
            return True
    return False


def _one_page(layers: list[dict[str, Any]], books: Sequence[Any]) -> dict[str, Any] | None:
    if len(layers) != 2 or [f.get("layer") for f in layers] != [1, 2]:
        return None
    one, two = layers
    curves = one.get("curves") or []
    if (
        len(curves) != 1
        or two.get("curves")
        or two.get("curve_sheet_omitted")
        or one.get("curve_sheet_omitted")
    ):
        return None
    c = curves[0]
    if (
        c.get("plotType") != "column"
        or "@" not in str(c.get("book"))
        or not c.get("x")
        or not c.get("y")
    ):
        return None
    same_x = (one.get("x_from"), one.get("x_to")) == (two.get("x_from"), two.get("x_to"))
    if one.get("axes_exchanged") or two.get("axes_exchanged") or not same_x:
        return None
    book = _book(books, str(c["book"]))
    proof = _proven(book, str(c["x"]), str(c["y"])) if book is not None else None
    if proof is None:
        return None
    flag = {PARETO_TABLE: True} if _table_book(one, books, *proof) else {}
    return {
        **one,
        "curves": [{**{k: v for k, v in c.items() if k != "style"}, "plotType": "pareto"}],
        **flag,
    }


def apply_pareto(figs: list[dict[str, Any]], books: Sequence[Any]) -> list[dict[str, Any]]:
    """``figs`` with each proven Origin Pareto page folded into one tagged figure."""
    by_page: dict[str, list[dict[str, Any]]] = {}
    for f in figs:
        if f.get("name"):
            by_page.setdefault(str(f["name"]), []).append(f)
    folded = {
        n: one for n, layers in by_page.items() if (one := _one_page(layers, books)) is not None
    }
    if not folded:
        return figs
    out: list[dict[str, Any]] = []
    for f in figs:
        name = str(f.get("name") or "")
        if name not in folded:
            out.append(f)
        elif f.get("layer") == 1:
            out.append(folded[name])
    return out
