"""Entirely blank columns of a delimited file: named in an import note.

A trailing delimiter (``a,b,``) or an empty spreadsheet column is padding, not data, and the
reader leaves it out of the dataset. Dropping it without a word left the user counting columns
(``is a channel missing?``), so the import note says which ones were skipped.
Pure layer: strings in, strings out.
"""

from __future__ import annotations

from collections.abc import Collection, Sequence

__all__ = ["blank_column_names", "blank_columns_note"]


def blank_column_names(
    n_cols: int,
    used: Collection[int],
    col_headers: Sequence[str],
    data_tokens: Sequence[Sequence[str]],
    cut_headers: Sequence[str] = (),
) -> list[str]:
    """Names of the columns outside ``used`` whose data cells are all blank (an unnamed one reads
    ``column N``), then ``cut_headers``: the header cells past the data's effective width."""
    names: list[str] = []
    for c in range(n_cols):
        if c in used:
            continue
        if any(c < len(row) and row[c].strip() for row in data_tokens):
            continue
        head = col_headers[c].strip() if c < len(col_headers) else ""
        names.append(head or f"column {c + 1}")
    names += [h.strip() or f"column {n_cols + k + 1}" for k, h in enumerate(cut_headers)]
    return names


def blank_columns_note(names: Sequence[str]) -> str:
    """``1 empty column skipped: V`` / ``2 empty columns skipped: a, b``."""
    return f"{len(names)} empty column{'s' if len(names) != 1 else ''} skipped: {', '.join(names)}."
