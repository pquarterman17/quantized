"""Origin's older ParetoBin page (the MCM ``Graph1B`` / ``Graph2A`` layout) as the Stat Stage
Pareto mode with its opt-in layout (F-920; the booked gap of F-913).

The sheet is ``A`` text categories, ``B`` the counts and ``C`` the running percent, X = the row
index, with NO X edges and NO leading 0 (so ``opju_pareto``'s ParetoRaw proof does not apply).
Layer 1
is a column plot of ``B`` and layer 2 a line + symbol plot of ``C``, both against the text column,
on the same X range. Origin's read-back (COM, 2026-12-11, ``docs/origin_re/paretobin_2026-12.md``)
shows the line on the bar CENTRES from the first bar, the bars in SHEET order ("Other" last, even
when it outweighs the bar before it), the left axis a typed range (0 to 60) and the right axis 0 to
110 with ticks 0 to 100 %.

**The rule** (every part required, else the page stays as it was):

* two layers, same X range, no omission, neither exchanged; layer 1's only curve is a ``column``
  plot of ``Book@N``'s ``y`` against a Text column ``x``; layer 2's only curve is a line (or line +
  symbol) plot of ``Book@N``'s ``cum`` against the same ``x``, linear, from 0 to ``R`` >= 100;
* the categories are distinct, non-blank and one per row; ``y`` is finite and non-negative; the
  sheet's X is the row index ``0 .. n - 1`` (nothing else is plotted against it);
* ``cum`` equals the running percent of ``y`` in the SHEET's order (to 1e-6 percent);
* **the type-232 helper plot** (the read-back lists a second layer-2 plot whose X and Y are both the
  running percent) draws nothing: every one of its points has X >= the first running percent, and
  the layer's own X range ends below that (Origin clips to the layer), so no mark, line or bar of
  it can fall in the frame. The importer does not decode the plot itself (it is not among the
  layer's curves); the proof is the geometry, so the rule asks for ``x_to`` below every running
  percent.

Mapped: the stage's ``keepOrder`` (only when the sort would reorder the sheet), the line on the bar
centres, the right axis top ``R`` (only above 100) and the left range, which the page's own typed Y
range already seeds. NOT mapped (a look, never a value): the per-bar gradient fills, the data
labels on the bars and the line, and the square navy markers. A page of another shape is refused.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.statplots_pareto import pareto_series

__all__ = ["CENTRE_LINE", "KEEP_ORDER", "RIGHT_MAX", "legacy_proof"]

KEEP_ORDER = "pareto_keep_order"  # figure flag: the sort would reorder the sheet, keep its order
CENTRE_LINE = "pareto_centre_line"  # figure flag: the cumulative line sits on the bar centres
RIGHT_MAX = "pareto_right_max"  # figure number: the right axis top, when above 100
_LINE_STYLES = ("line", "line_symbol")


def _book(books: Sequence[Any], key: str) -> Any | None:
    return next((b for b in books if str(b.metadata.get("origin_book") or "") == key), None)


def legacy_proof(
    one: Mapping[str, Any], two: Mapping[str, Any], books: Sequence[Any]
) -> tuple[Any, list[str], np.ndarray, str, dict[str, Any]] | None:
    """``(book, labels, counts, cumulative column, flags)`` when layers ``one`` / ``two`` are an
    older ParetoBin page (module docstring), else ``None``."""
    if one.get("curve_sheet_omitted") or two.get("curve_sheet_omitted"):
        return None
    if one.get("axes_exchanged") or two.get("axes_exchanged") or two.get("y_log"):
        return None
    if (one.get("x_from"), one.get("x_to")) != (two.get("x_from"), two.get("x_to")):
        return None
    c1, c2 = (one.get("curves") or []), (two.get("curves") or [])
    if len(c1) != 1 or len(c2) != 1:
        return None
    a, b = c1[0], c2[0]
    if a.get("plotType") != "column" or b.get("plotType") not in (None, "line"):
        return None
    if b.get("style") not in _LINE_STYLES or "@" not in str(a.get("book")):
        return None
    if a.get("book") != b.get("book") or a.get("x") != b.get("x") or a.get("y") == b.get("y"):
        return None
    x, y, cum = str(a["x"]), str(a["y"]), str(b["y"])
    book = _book(books, str(a["book"]))
    if book is None:
        return None
    text = book.metadata.get("origin_text_columns")
    cells = text.get(x) if isinstance(text, Mapping) else None
    names = [str(n) for n in book.metadata.get("origin_column_names") or []]
    if not isinstance(cells, list) or y not in names or cum not in names:
        return None
    labels = [str(c).strip() for c in cells]
    n = len(labels)
    vals = np.asarray(book.values, dtype=float)
    if not n or any(not s for s in labels) or len(set(labels)) != n:
        return None
    if vals.shape[0] != n or not np.array_equal(np.asarray(book.time, dtype=float), np.arange(n)):
        return None
    count, line = vals[:, names.index(y)], vals[:, names.index(cum)]
    if not (np.all(np.isfinite(count)) and np.all(np.isfinite(line)) and np.all(count >= 0)):
        return None
    try:
        res = pareto_series(labels, count, keep_order=True)
    except ValueError:
        return None
    if res["labels"] != labels or not np.allclose(res["cumulative"], line, rtol=0, atol=1e-6):
        return None
    top = two.get("y_to")
    if two.get("y_from") != 0 or not isinstance(top, (int, float)) or not 100 <= top <= 1000:
        return None
    x_to = one.get("x_to")
    if not isinstance(x_to, (int, float)) or not x_to < float(np.min(line)):
        return None  # the helper plot (x = y = the running percent) would reach the frame
    flags: dict[str, Any] = {CENTRE_LINE: True}
    if pareto_series(labels, count)["labels"] != labels:
        flags[KEEP_ORDER] = True
    if top > 100:
        flags[RIGHT_MAX] = float(top)
    return book, labels, count, cum, flags
