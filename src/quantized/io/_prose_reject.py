"""Refuse text that is not a table, instead of importing its words as categories.

A ``readme.txt`` or a lab note used to open as a table of category codes (word 1
of every line, word 2, ...), and a Molecular Vista / ANFATEC scan header as a
table of its settings. Both look like an import that worked. Pure.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Sequence
from pathlib import Path

import numpy as np

from . import _delimited_layout as layout
from ._time_of_day import parse_time_of_day

__all__ = ["reject_numberless", "reject_prose"]

_ANFATEC = ";ANFATEC Parameterfile"
#: Share of rows with the commonest number of words below which rows are sentences.
_ALIGNED = 0.7
#: A cell that opens with a number, after any sign, currency, bracket or
#: comparison mark: a quantity written as text ("10 mT", "45%", "(12.5)",
#: "<0.01", "3.905(2)"). Longer cells are sentences, not quantities.
_QUANTITY = re.compile(r"[\s(\[<>=~\u2248\u2264\u2265\u00b1+\-\u2212$\u20ac\u00a3\u00a5]*[.,]?\d")
_QUANTITY_CHARS = 24


def reject_prose(
    name: str, text: str, delim: str, matrix: np.ndarray, rows: Sequence[Sequence[str]]
) -> None:
    """Raise when ``text`` is an ANFATEC header, or when it is prose: separated
    by spaces only, no column with numbers in half of its rows, and lines of
    differing word counts. Two aligned columns of words are still a table."""
    if text.lstrip("\ufeff \t\r\n").startswith(_ANFATEC):
        raise ValueError(
            f"{name} is the header of a PiFM scan (Molecular Vista / ANFATEC): it holds "
            "settings, and the data is in the .int files beside it, which Quantized does not "
            "read yet. Export the spectra from the instrument software as text"
        )
    if delim != " " or matrix.size == 0:
        return
    if bool((np.isfinite(matrix).mean(axis=0) >= 0.5).any()):
        return
    words = Counter(len(row) for row in rows)
    total = sum(words.values())
    if total >= 3 and max(words.values()) < _ALIGNED * total:
        raise ValueError(f"{name} reads as plain text, not as a table of numbers; not imported")


def _is_value(cell: str) -> bool:
    text = cell.strip()
    return (
        layout._is_numeric(text.replace(",", ".", 1))  # "9,2" is a number too
        or layout._datetime_epoch(text) is not None
        or parse_time_of_day(text) is not None
        or (len(text) <= _QUANTITY_CHARS and _QUANTITY.match(text) is not None)
    )


def reject_numberless(path: Path, rows: Sequence[Sequence[str]]) -> None:
    """UX-011: a ``.csv`` with no number, date or time anywhere in its data rows
    (prose, junk, a list of words) is refused. One such cell keeps the file, so
    a sparse number column or a header the layout missed still imports, and so
    do numbers written with units or symbols (read as categories). Only
    ``.csv``: a ``.txt`` table of words still opens as categories."""
    if path.suffix.lower() != ".csv":
        return
    if not any(_is_value(cell) for row in rows for cell in row):
        raise ValueError(
            f"{path.name}: no column holds numbers, so there is nothing to plot; not imported"
        )
