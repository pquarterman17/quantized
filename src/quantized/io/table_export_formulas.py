"""Cell formulas of a worksheet export: which of them ``.xlsx`` carries as real Excel formulas.

The frontend (``worksheetFormulasWire.ts``) decides that Excel computes the worksheet's number,
because it knows both. This module is the writer's own guard, on the cells it is about to write:
a formula outside the closed grammar, or one that reads (or sits in) a cell the file does not hold
as a plain number, keeps the cell's value. A ``time`` cell is a fraction of a day and a
``datetime`` cell a day number in the file, a ``text`` cell is text, and a merged block keeps its
first cell only: read through any of them a formula would give a plausible wrong number.

Pure ``io`` layer.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Protocol

__all__ = ["ExportFormula", "live_formulas"]

#: Numbers, single-sheet references (``A1``, ``$B$2``, ``A1:A9``), ``+ - * / ^``, parentheses and
#: a closed set of functions every one of which Excel evaluates as the app does.
_FUNCTIONS = ("SUM", "AVERAGE", "MIN", "MAX", "ABS", "SQRT", "EXP", "SIN", "COS", "TAN")
_REF = r"\$?[A-Z]{1,3}\$?\d+"
_TOKEN = re.compile(
    rf"(?:{_REF})(?::(?:{_REF}))?|(?:{'|'.join(_FUNCTIONS)})(?=\()|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[-+*/^(),]"
)
_REF_ROW = re.compile(r"(\$?[A-Z]{1,3}\$?)(\d+)")
_REF_PARTS = re.compile(r"\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?\Z")


class _Column(Protocol):
    """The part of ``table_export.ExportColumn`` a formula's cells are judged on."""

    @property
    def kind(self) -> str: ...
    @property
    def cells(self) -> Sequence[float | str | None]: ...


@dataclass(frozen=True)
class ExportFormula:
    """A cell formula written into ``.xlsx`` as a real formula: ``row`` is the 0-based DATA row,
    ``col`` the 0-based exported column, ``text`` an Excel formula whose references number the
    DATA rows from 1 (the writer adds the header rows above). Only the closed grammar above, over
    plain numbers of the file, is written; anything else keeps the cell's value, never a formula
    Excel would read differently."""

    row: int
    col: int
    text: str


def _tokens(text: str) -> list[str] | None:
    """The tokens of ``text`` after its ``=``, or ``None`` outside the closed grammar above."""
    body = text[1:] if text.startswith("=") else ""
    if "**" in body or "//" in body:  # Python power and floor division: not Excel's
        return None
    pos = 0
    out: list[str] = []
    while pos < len(body):
        if body[pos] == " ":
            pos += 1
            continue
        m = _TOKEN.match(body, pos)
        if not m:
            return None
        out.append(m.group(0))
        pos = m.end()
    return out or None


def _shifted(token: str, above: int) -> str:
    """A reference moved down ``above`` rows; any other token as it is (``1E5`` is a number)."""
    if not _REF_PARTS.match(token):
        return token
    return _REF_ROW.sub(lambda r: f"{r.group(1)}{int(r.group(2)) + above}", token)


def _col_index(letters: str) -> int:
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n - 1


class _Held:
    """Which data cells the file holds as plain numbers. One running count per column, so a long
    range is one subtraction (a column of running sums reads every range from the top)."""

    def __init__(
        self, columns: Sequence[_Column], merges: Sequence[tuple[int, int, int, int]]
    ) -> None:
        self._columns = columns
        self._dropped = {
            (r, c)
            for r0, c0, r1, c1 in merges
            for r in range(r0, r1 + 1)
            for c in range(c0, c1 + 1)
            if (r, c) != (r0, c0)
        }
        self._counts: dict[int, list[int]] = {}

    def _count(self, col: int) -> list[int]:
        got = self._counts.get(col)
        if got is None:
            got = [0]
            for r, v in enumerate(self._columns[col].cells):
                number = isinstance(v, int | float) and math.isfinite(v)
                got.append(got[-1] + (number and (r, col) not in self._dropped))
            self._counts[col] = got
        return got

    def rows(self, first: int, last: int, col: int) -> bool:
        """Is every cell of rows ``first..last`` of ``col`` a plain number of the file?"""
        if not (0 <= col < len(self._columns) and self._columns[col].kind == "number"):
            return False
        count = self._count(col)
        return 0 <= first <= last < len(count) - 1 and count[last + 1] - count[first] == (
            last - first + 1
        )

    def reference(self, token: str) -> bool:
        """The same for every cell of a reference; true for any other token."""
        m = _REF_PARTS.match(token)
        if m is None:
            return True
        c1, r1, c2, r2 = m.groups()
        lo, hi = sorted((_col_index(c1), _col_index(c2 or c1)))
        top, bottom = sorted((int(r1) - 1, int(r2 or r1) - 1))
        return hi < len(self._columns) and all(
            self.rows(top, bottom, c) for c in range(lo, hi + 1)
        )


def live_formulas(
    formulas: Sequence[ExportFormula],
    columns: Sequence[_Column],
    merges: Sequence[tuple[int, int, int, int]],
    above: int,
) -> Iterator[tuple[ExportFormula, str]]:
    """Each formula the file can carry with its Excel text (``above`` header rows added); one whose
    own cell or any cell it reads is not a plain number of the file is left out."""
    if not formulas:
        return
    held = _Held(columns, merges)
    for fx in formulas:
        tokens = _tokens(fx.text)
        if tokens is None or not held.rows(fx.row, fx.row, fx.col):
            continue
        if all(held.reference(t) for t in tokens):
            yield fx, "=" + "".join(_shifted(t, above) for t in tokens)
