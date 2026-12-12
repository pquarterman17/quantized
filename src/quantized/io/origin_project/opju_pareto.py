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
mode's table cells.

Mapped from the file's text objects (F-195, F-196), each only on its own proof:

* ``plot_title``: layer 1's text objects name the template ``%(1X,@LA)`` (the first X column's
  long name); the category column's own long name (``A`` in the specimen) is then the title;
* ``pareto_right_title`` (the Stat Stage's right axis title): the long name of the column the
  numbers proved to be the cumulative line (``Cumulative Frequency``), which layer 2's ``%(?Y)``
  title template shows.

NOT mapped: the 80 % reference level and its dashed lines. The picture draws them but the file
stores no reference level (no 80 or 0.8 double anywhere in the page; the template's own objects
are not in the file), so the frontend's opt-in cut-off keeps its own 80 % default (F-197).
Origin's bar fill and line colour are read separately, when the user changed them
(``opju_pareto_colors``, F-320 to F-324).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.statplots_pareto import pareto_geometry, pareto_series
from quantized.io.origin_project.opju_paretobin import legacy_proof
from quantized.io.origin_project.opju_text_frames import layer_text

__all__ = ["PARETO_TABLE", "apply_pareto"]

PARETO_TABLE = "pareto_table"  # figure flag: Origin's table object holds the mode's cells
PARETO_RIGHT_TITLE = "pareto_right_title"  # figure text: the proven cumulative column's long name
TITLE_TEMPLATE = "%(1X,@LA)"  # layer 1's plot title: the first X column's long name


def _book(books: Sequence[Any], key: str) -> Any | None:
    return next((b for b in books if str(b.metadata.get("origin_book") or "") == key), None)


def _text_cells(book: Any, column: str) -> list[str] | None:
    text = book.metadata.get("origin_text_columns")
    cells = text.get(column) if isinstance(text, Mapping) else None
    if not isinstance(cells, list):
        return None
    return [str(c).strip() for c in cells]


def _proven(book: Any, x: str, y: str) -> tuple[list[str], np.ndarray, str] | None:
    """``(labels, counts, cumulative column)`` when ``book`` is a Pareto sheet of category ``x``,
    count ``y``; the third is the name of the column proven equal to ``[0, cumulative %]``."""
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
    cum = next(
        (
            c
            for i, c in enumerate(names)
            if c != y and np.allclose(vals[:, i], line, rtol=1e-9, atol=1e-9)
        ),
        None,
    )
    if cum is None:
        return None
    return cells, count[:n], cum


def _long_name(book: Any, column: str) -> str:
    """The column's long name as the file stores it, ``""`` when it has none."""
    names = [str(n) for n in book.metadata.get("origin_column_names") or []]
    labels = book.metadata.get("origin_column_labels") or []
    if column in names and len(labels) == len(names):
        return str(labels[names.index(column)] or "").strip()
    return ""


def _texts(one: Mapping[str, Any], book: Any, x: str, cum: str) -> dict[str, Any]:
    """The proven titles (module docstring); nothing for a title the file does not prove."""
    out: dict[str, Any] = {}
    cat = book.metadata.get("origin_text_column_labels")
    cat = cat.get(x) if isinstance(cat, Mapping) else None
    title = str(cat.get("long_name") or "").strip() if isinstance(cat, Mapping) else ""
    if title and TITLE_TEMPLATE in layer_text(one) and not one.get("plot_title"):
        out["plot_title"] = title
    right = _long_name(book, cum)
    if right and right != cum:  # no long name reads back as the short name: not a title
        out[PARETO_RIGHT_TITLE] = right
    return out


def _table_book(
    layer: Mapping[str, Any], books: Sequence[Any], labels: list[str], count: np.ndarray
) -> bool:
    """Does a book named in the layer's text objects hold exactly the mode's table cells?"""
    cells = pareto_geometry(pareto_series(labels, count), table=True)["table"]["cells"]
    want = np.array(
        [[float(c) for c in row] for row in cells]
    ).T  # category by Count / Percent / Cum %
    for name in layer_text(layer):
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
    if two.get("curves"):  # layer 2 draws a plot: Origin's older ParetoBin layout (F-920)
        old = legacy_proof(one, two, books)
        if old is None:
            return None
        book, _labels, _count, cum, flags = old
        c = curves[0]
        return {
            **one,
            "curves": [{**{k: v for k, v in c.items() if k != "style"}, "plotType": "pareto"}],
            **flags,
            **_texts(one, book, str(c["x"]), cum),
        }
    if (
        len(curves) != 1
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
    flag = {PARETO_TABLE: True} if _table_book(one, books, proof[0], proof[1]) else {}
    return {
        **one,
        "curves": [{**{k: v for k, v in c.items() if k != "style"}, "plotType": "pareto"}],
        **flag,
        **_texts(one, book, str(c["x"]), proof[2]),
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
