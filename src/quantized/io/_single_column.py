"""Two import notes for plain delimited files: a lone numeric column, and ragged rows.

A file with ONE column has no x to read: its values are the data and the rows are
numbered 1..N (the wizard's result), instead of the file being refused. A data block
whose rows differ in field count is still read (short rows padded, extras kept as the
widest row needs), but the difference is said out loud. Pure layer: text in, notes out.
"""

from __future__ import annotations

from collections.abc import Sequence

from quantized.io import _delimited_layout as layout

__all__ = ["is_single_column", "single_column_note", "ragged_note"]

_SAMPLE_ROWS = 20000  # enough to see ragged rows without tokenizing a huge file twice


def is_single_column(
    time_idx: int, n_cols: int, time_column: int | str, data_columns: object
) -> bool:
    """True when the x was not chosen by the caller and the file has exactly one column."""
    return n_cols == 1 and time_idx == 0 and time_column == 0 and data_columns is None


def single_column_note(name: str) -> str:
    return (
        f"The file has a single column ('{name}'), so it is plotted as Y "
        "against the row number (1..N) as X."
    )


def ragged_note(raw_lines: Sequence[str], data_start: int, delim: str) -> str | None:
    """``rows have 3 to 4 fields; short rows padded`` when the data rows differ in width."""
    widths: set[int] = set()
    for line in raw_lines[data_start : data_start + _SAMPLE_ROWS]:
        if line.strip():
            widths.add(len(layout.split_row(line, delim)))
    if len(widths) < 2:
        return None
    return f"Rows have {min(widths)} to {max(widths)} fields; short rows padded."
