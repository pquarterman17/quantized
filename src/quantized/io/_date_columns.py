"""Every date column of a direct CSV or Excel import, not only the X column.

``Date,Stamp,Value`` has a date for X; its ``Stamp`` column is a date too, and used to stay text (a
label). A column here is read by the same strict rule and the same parser as the X column
(``_date_column.date_column_epochs`` for text, the cell's own date for Excel): UTC epoch seconds,
written into the numeric matrix so it joins the data channels like any other number column, and
recorded as ``metadata["time_columns"][label] = "datetime"`` (the key the frontend's one column
reader, ``lib/columnKind.ts``, reads, as it does a clock column). Nothing is guessed: a column
that is
not mostly dates stays as it was, and a slash date is read month first, as for the X column (the
note
says so).

Pure ``io`` layer: no fastapi/pydantic.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Any

import numpy as np

from quantized.io._date_column import date_column_epochs

__all__ = ["DATETIME", "convert_date_columns", "describe_date_columns"]

#: The ``time_columns`` entry of a date column (a clock column's is ``"clock"``).
DATETIME = "datetime"
_SAMPLE = 64


def convert_date_columns(
    matrix: np.ndarray, data_tokens: Sequence[Sequence[str]], skip: int
) -> set[int]:
    """Convert each non-numeric date column (except column ``skip``, the X column, handled by the
    caller) in place; return the converted columns. A column that is mostly numbers is never
    inspected."""
    n_rows = matrix.shape[0]
    found: set[int] = set()
    for c in range(matrix.shape[1]):
        if c == skip or np.count_nonzero(np.isfinite(matrix[:, c])) > 0.1 * max(n_rows, 1):
            continue
        cells = [row[c] if c < len(row) else None for row in data_tokens]
        # told apart on a sample: parsing every cell of a long text column is slow
        sample = [t for t in cells if t and t.strip()][:_SAMPLE]
        if not sample or date_column_epochs(sample) is None:
            continue
        epochs = date_column_epochs(cells)
        if epochs is not None:
            matrix[:, c] = epochs
            found.add(c)
    return found


def describe_date_columns(
    found: Iterable[int],
    data_idx: Sequence[int],
    labels: Sequence[str],
    metadata: dict[str, Any],
    notes: list[str],
) -> None:
    """Record the date columns that became data channels: the ``time_columns`` entry and a note."""
    dates = set(found)
    for i, c in enumerate(data_idx):
        if c not in dates:
            continue
        columns = metadata.setdefault("time_columns", {})
        columns[labels[i]] = DATETIME
        notes.append(
            f"Column '{labels[i]}' was read as dates (UTC epoch seconds); a date with slashes "
            "is read month first."
        )
