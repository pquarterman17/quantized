"""A designated X column that holds mostly TEXT cells and a few numbers is a text (category) X.

An ``.opju`` or ``.opj`` reader hands a Text & Numeric column over in two parts: its text cells
(``text_cols``, ``""`` in the rows that hold a number) and its numeric cells (``cols``, NaN in the
rows that hold text). A designated X column of that kind used to count as a decoded NUMERIC X whose
values are NaN in every text row, so the figure drew no point at all (Figure_15 ``Graph2``: the
categories "0-200" to "800-1000", then a cell 1000; Origin's saved picture prints all six labels
and draws the three curves at positions 1 to 6).

Origin plots a text X as a category axis, so such a column goes where every pure text X goes: the
numeric cells stay in the sheet as a value channel (nothing is lost), each of them also fills its
row of the text part as the number's text, and the book falls into the text-X path of
``_build_book`` (``.time`` = 1..N, category labels). Only a column with MORE text cells than
numeric ones is read this way: a numeric X with a stray text cell stays numeric (no change).

Pure layer: no fastapi/pydantic imports."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

Columns = list[tuple[str, NDArray[np.float64]]]
TextColumns = list[tuple[str, list[str]]]


def _cell(v: float) -> str:
    """A number as the text Origin shows for it (``1000.0`` is ``1000``)."""
    return f"{float(v):.15g}"


def merge_mixed_text_x(
    cols: Columns, text_cols: TextColumns | None, declared_x: str | None
) -> tuple[TextColumns | None, bool]:
    """``text_cols`` with a mostly-text designated X column's numbers filled in as text, and
    whether the X is such a column (the numeric ``cols`` are never changed).

    Unchanged (the very same list, False) unless ``declared_x`` is both a numeric and a text
    column and has more text cells than numeric ones."""
    if declared_x is None or not text_cols:
        return text_cols, False
    num_at = next((j for j, (c, _) in enumerate(cols) if c == declared_x), None)
    text_at = next((j for j, (c, _) in enumerate(text_cols) if c == declared_x), None)
    if num_at is None or text_at is None:
        return text_cols, False
    numbers = cols[num_at][1]
    cells = list(text_cols[text_at][1])
    n_text = sum(1 for t in cells if t != "")
    n_num = int(np.count_nonzero(np.isfinite(numbers)))
    if n_text <= n_num:
        return text_cols, False
    cells += [""] * (len(numbers) - len(cells))
    for i, v in enumerate(numbers):
        if np.isfinite(v) and cells[i] == "":
            cells[i] = _cell(v)
    return [(c, cells if j == text_at else rows) for j, (c, rows) in enumerate(text_cols)], True
