"""US thousands-grouped numbers (``1,000.5``) in a non-comma-delimited file.

In a tab / semicolon / whitespace file a cell such as ``1,000.5`` or
``2,500.25`` can only be a US-grouped number, yet the decimal-comma path never
recognised it and the cell read as missing. A comma-DELIMITED file with quotes
is handled by :mod:`quantized.io._quoted_numbers`; this is its sibling.

Fail closed. A column is converted only when ALL of these hold:

* every non-blank cell is a US-grouped number (``[1-9]\\d{0,2}(,\\d{3})+`` with
  an optional fraction), a plain number, or a missing-value spelling -- so
  one decimal-comma cell (``1,5``, ``0,500``) or text cell keeps the old
  reading of the whole column;
* the column PROVES US grouping: a grouped cell with a point fraction
  (``1,000.5``) or with two or more groups (``1,234,567``), or a grouped cell
  beside a plain point-decimal cell (``2.5``). A column of bare ``12,345`` /
  ``1,000`` cells could be 12.345 / 1.0 in a decimal-comma locale, so it
  stays with the decimal-comma path (which refuses or settles it as today).

Pure layer: strings in, floats out. No fastapi/pydantic imports.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

import numpy as np

from quantized.io._delimited_layout import _MISSING_TOKENS, _is_numeric_like

__all__ = ["is_us_grouped", "ungroup_us_columns"]

_GROUPED = re.compile(r"^(?P<sign>[+-]?)(?P<num>[1-9]\d{0,2}(?:,\d{3})+(?P<frac>\.\d+)?)$")


def is_us_grouped(cell: str) -> bool:
    """Whether ``cell`` is a US-grouped number (``1,000.5``, ``12,345``)."""
    return _GROUPED.match(cell) is not None


def _column_value(cells: Sequence[str]) -> list[float] | None:
    """The column's values when it is a provable US-grouped column, else None."""
    values: list[float] = []
    grouped = proof = point_plain = False
    for cell in cells:
        if not cell or cell.lower() in _MISSING_TOKENS:
            values.append(np.nan)
            continue
        m = _GROUPED.match(cell)
        if m:
            grouped = True
            proof = proof or bool(m["frac"]) or m["num"].count(",") >= 2
            values.append(float(m["sign"] + m["num"].replace(",", "")))
        elif "," not in cell and _is_numeric_like(cell):
            point_plain = point_plain or "." in cell
            values.append(float(cell))
        else:
            return None
    if not grouped or not (proof or point_plain):
        return None
    return values


def ungroup_us_columns(
    col_headers: Sequence[str],
    matrix: np.ndarray,
    data_tokens: Sequence[Sequence[str]],
) -> list[str]:
    """Convert provable US-grouped columns of ``matrix`` in place; return notes."""
    names: list[str] = []
    for c, header in enumerate(col_headers):
        if c >= matrix.shape[1] or not np.isnan(matrix[:, c]).any():
            continue
        cells = [row[c].strip() if c < len(row) else "" for row in data_tokens]
        cells = cells[: matrix.shape[0]]
        values = _column_value(cells)
        if values is None or len(values) != matrix.shape[0]:
            continue
        matrix[:, c] = values
        names.append(header)
    if not names:
        return []
    listed = ", ".join(f"'{n}'" for n in names)
    return [f"Column(s) {listed} write numbers with thousands separators; read as numbers."]
