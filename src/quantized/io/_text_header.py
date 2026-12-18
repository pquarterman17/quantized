"""Is the first row of an ALL-TEXT table its header? (owner decision 2026-12-17)

A file with no number anywhere has no numeric row to mark where the header
ends, so the layout detectors used to read the first row as data and name the
columns ``Col1..``. A header is told apart by its KIND: a word row such as
``name,country,code`` above rows of capitalised names, upper-case codes or
code-like ids (``Bob,UK,A12``). The rule is conservative and fails closed: the
first row is a header only when

* at least {_MIN_BELOW} rows sit below it,
* some column is UNIFORM below in kind and differs from the first row's cell,
* and no column is uniform below in the SAME kind as the first row's cell
  (``x1,y1`` over ``x2,y2``, or ``Alice`` over ``Bob``, stay data).

Shared by direct import (`_delimited_layout._detect_layout`) and the wizard's
layout guess (`import_parse._guess_layout`), so the two always agree.
"""

from __future__ import annotations

from collections.abc import Sequence

_MIN_BELOW = 2
_SAMPLE_ROWS = 200


def _kind(cell: str) -> str:
    """lower / upper / cap / code (has a digit) / other: the cell's visual shape."""
    c = cell.strip()
    if not c:
        return "blank"
    if any(ch.isdigit() for ch in c):
        return "code"
    letters = [ch for ch in c if ch.isalpha()]
    if not letters:
        return "other"
    if all(ch.islower() for ch in letters):
        return "lower"
    if all(ch.isupper() for ch in letters):
        return "upper"
    if letters[0].isupper() and all(ch.islower() for ch in letters[1:]):
        return "cap"
    return "other"


def first_row_is_text_header(tokens: Sequence[Sequence[str]], n_rows: int) -> bool:
    """True when row 0 of the all-text table `tokens` (`n_rows` rows) is a header."""
    n = min(n_rows, _SAMPLE_ROWS)
    if n < _MIN_BELOW + 1:
        return False
    rows = [list(tokens[i]) for i in range(n)]
    width = len(rows[0])
    if width == 0 or any(len(r) != width for r in rows):
        return False  # ragged: ambiguous
    differs = False
    for c in range(width):
        first = _kind(rows[0][c])
        below = {_kind(r[c]) for r in rows[1:]}
        if first == "blank" or len(below) != 1:
            continue
        (kind,) = below
        if kind == "blank":
            continue
        if kind == first:
            return False
        differs = True
    return differs


def text_x_note(name: str) -> str:
    """The import note for a text first column: it IS the X axis (as categories),
    while the worksheet's rows stay numbered 1..N (the note used to say the rows
    were numbered for X, which the plot does not do)."""
    return (
        f"The first column ('{name}') holds text, so it is used as the X axis (as "
        "categories); the worksheet rows are numbered 1..N."
    )
