"""The number of an ``.opju`` worksheet cell that stores a formula (ledger F-1538).

A cell typed as ``=207/435`` or ``=(B3-B1)/B1`` is stored as that text only: the file keeps no
result, and Origin calculates it when the project opens. Read as text, the number Origin shows was
missing from the column, and a column of nothing but formulas was no data at all. Origin 2026b shows
a number in all 67 such cells of the public corpus (5 projects, COM read-back 2026-12-23), and the
results here equal them.

Read, by a small parser and never by evaluating code: numbers, ``+ - * / ^``, brackets, a cell of
the same sheet (``B3``: column short name and 1-based row) and a bare column (``C``: that column's
cell in the formula's own row, ``=C+D+E``). A cell that uses anything else, points at a blank, a
text or itself, divides by zero, or uses ``^`` where the order of work is a convention (``-a^b``,
``a^b^c``) keeps its text, as before.
"""

from __future__ import annotations

import dataclasses
import math
import re
from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.io.origin_project.opju_records import DatasetRecord

__all__ = ["with_formula_cells"]

_TOKEN = re.compile(
    r"\s*(?:(?P<num>(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(?![A-Za-z_.])"
    r"|(?P<ref>[A-Za-z]{1,3})(?P<row>\d{0,8})(?![\w.(!\[])|(?P<op>[-+*/^()]))"
)
_MAX_LENGTH = 1000
_MAX_DEPTH = 60  # cells through cells, and brackets in brackets


class _Unread(Exception):
    """The formula is not one this module reads: its cell keeps its text."""


def _tokens(text: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    pos, text = 0, text.rstrip()
    while pos < len(text):
        m = _TOKEN.match(text, pos)
        if m is None:
            raise _Unread
        kind = "num" if m["num"] else "ref" if m["ref"] else "op"
        out.append((kind, f"{m['ref']} {m['row']}" if kind == "ref" else m[kind]))
        pos = m.end()
    return out


class _Parser:
    def __init__(self, text: str, cell: Callable[[str, str], float]) -> None:
        self._items = [*_tokens(text), ("end", "")]
        self._at = 0
        self._depth = 0
        self._cell = cell

    def value(self) -> float:
        got = self._sum()
        if self._items[self._at][0] != "end" or not math.isfinite(got):
            raise _Unread
        return got

    def _take(self, ops: str) -> str:
        kind, text = self._items[self._at]
        if kind != "op" or text not in ops:
            return ""
        self._at += 1
        return text

    def _sum(self) -> float:
        got = self._product()
        while op := self._take("+-"):
            right = self._product()
            got = got + right if op == "+" else got - right
        return got

    def _product(self) -> float:
        got = self._signed()
        while op := self._take("*/"):
            right = self._signed()
            if op == "/" and right == 0:
                raise _Unread
            got = got * right if op == "*" else got / right
        return got

    def _signed(self) -> float:
        sign = self._take("+-")
        base = self._atom()
        if self._take("^"):
            if sign:
                raise _Unread
            power = self._atom()
            if self._take("^") or base < 0 or (base == 0 and power <= 0):
                raise _Unread
            try:
                base = math.pow(base, power)
            except OverflowError as e:
                raise _Unread from e
        return -base if sign == "-" else base

    def _atom(self) -> float:
        kind, text = self._items[self._at]
        self._at += 1
        if kind == "num":
            return float(text)
        if kind == "ref":
            name, _, row = text.partition(" ")
            return self._cell(name, row)
        self._depth += 1
        if text != "(" or self._depth > _MAX_DEPTH:
            raise _Unread
        got = self._sum()
        if not self._take(")"):
            raise _Unread
        self._depth -= 1
        return got


class _Sheet:
    """One sheet's columns by short name, and the formula cells worked out so far."""

    def __init__(self, columns: dict[str, DatasetRecord | None]) -> None:
        self._columns = columns
        self._done: dict[tuple[str, int], float | None] = {}

    def number(self, col: str, i: int, depth: int = 0) -> float:
        """The number in row ``i`` (0-based) of column ``col``."""
        rec = self._columns.get(col)  # None: no such column, or two of that name
        if rec is None or i < 0 or depth > _MAX_DEPTH:
            raise _Unread
        cell = rec.text[i] if rec.text is not None and i < len(rec.text) else ""
        if not cell:
            if rec.values is None or i >= rec.values.size or not math.isfinite(rec.values[i]):
                raise _Unread
            return float(rec.values[i])
        key = (col, i)
        if key not in self._done:
            self._done[key] = None  # a cell that leads back to itself stays unread
            if cell.startswith("=") and len(cell) <= _MAX_LENGTH:
                self._done[key] = self._work_out(cell[1:], i, depth)
        got = self._done[key]
        if got is None:
            raise _Unread
        return got

    def _work_out(self, formula: str, i: int, depth: int) -> float | None:
        def cell(name: str, row: str) -> float:
            if row and name + row in self._columns:
                raise _Unread  # a column is called ``B3`` too: which is meant is not known
            return self.number(name, int(row) - 1 if row else i, depth + 1)

        try:
            return _Parser(formula, cell).value()
        except _Unread:
            return None


def _place(name: str) -> tuple[str, str]:
    """``(sheet, column short name)`` of a dataset name (``Book_C@2``)."""
    book, _, col = name.rpartition("_")
    short, _, sheet = col.partition("@")
    return f"{book}@{sheet}", short


def with_formula_cells(records: Sequence[DatasetRecord]) -> tuple[list[DatasetRecord], list[str]]:
    """``records`` with every readable formula cell turned into its number, and the names of the
    columns that had one."""
    todo = [
        i
        for i, r in enumerate(records)
        if r.header.is_column and r.decoded and r.text and any(t[:1] == "=" for t in r.text)
    ]
    out = list(records)
    if not todo:
        return out, []
    sheets: dict[str, dict[str, DatasetRecord | None]] = {}
    for r in records:
        if r.header.is_column and r.decoded:
            sheet, short = _place(r.header.name)
            cols = sheets.setdefault(sheet, {})
            cols[short] = None if short in cols else r
    solved = {name: _Sheet(cols) for name, cols in sheets.items()}
    changed: list[str] = []
    for i in todo:
        rec = records[i]
        text = list(rec.text or [])
        values: NDArray[np.float64] = np.full(len(text), np.nan)
        if rec.values is not None:
            values = np.full(max(len(text), rec.values.size), np.nan)
            values[: rec.values.size] = rec.values
        sheet, short = _place(rec.header.name)
        hits = 0
        for k, cell in enumerate(text):
            if cell[:1] != "=":
                continue
            try:
                values[k] = solved[sheet].number(short, k)
            except _Unread:
                continue
            text[k] = ""
            hits += 1
        if hits:
            out[i] = dataclasses.replace(rec, values=values, text=text)
            changed.append(rec.header.name)
    return out, changed
