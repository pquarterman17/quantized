"""European decimal-comma reading for delimited text (the ``decimal`` option).

Shared by the one-shot delimited parser (:mod:`quantized.io.delimited`) and
the Import Wizard engine (:mod:`quantized.io.import_parse`). Pure layer:
strings in -> floats/column indices out. No fastapi/pydantic/
``quantized.routes`` imports.

``decimal`` takes three values:

* ``"."`` -- the old behaviour, exactly. The caller does not enter this
  module beyond :func:`check_decimal`.
* ``","`` -- every column is read the European way: ``","`` is the decimal
  mark and ``"."`` groups thousands (``"1.234,5"`` -> 1234.5). Needs a
  non-comma delimiter, since with a comma delimiter ``"1,5"`` is two cells.
* ``"auto"`` (the default) -- column by column. A column is converted only
  when the delimiter is not a comma, every cell is a comma number (or a
  value that reads the same in both locales: an integer, a NaN/Inf spelling,
  a blank or missing-value spelling), and the reading is unambiguous. A
  column like ``"1,500"`` -- exactly three digits after the comma and no
  other evidence -- could be 1.5 or 1500. The file does not say which, so
  it fails closed and the error names the Import Wizard's decimal-separator
  control -- unless the FILE settles it (`_settled_by_file`): with a ``;``
  or tab delimiter, a column that proves the decimal comma and no point
  decimal anywhere make the ambiguous ones decimal-comma too, with a note
  (``2,000;0,00527``). All-ambiguous files (``2,000;3,500``) and files with
  a point decimal (``10.5<TAB>1,234``) still fail closed. That holds with plain integers mixed
  in too; only a column with a text cell keeps the old reading.

A pure US file never reaches the per-column work here: the callers skip it
entirely unless the text contains a comma and the delimiter is not one.
"""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, overload

import numpy as np

from quantized.io._delimited_layout import _MISSING_TOKENS, _is_numeric_like, _to_float
from quantized.io._us_grouped import is_us_grouped

__all__ = [
    "DECIMAL_CHOICES",
    "FileEvidence",
    "check_decimal",
    "decimal_metadata",
    "stray_comma_notes",
    "layout_rows",
    "resolve_decimal_columns",
    "uses_decimal_path",
]

DECIMAL_CHOICES = ("auto", ".", ",")

#: A comma-written number. Same shape as ``_delimited_layout._COMMA_NUMBER_RE``
#: (the fail-closed check for ``decimal="."``), with named groups.
_COMMA_RE = re.compile(
    r"^(?P<sign>[+-]?)(?P<int>\d{1,3}(?:\.\d{3})+|\d*),(?P<frac>\d+)(?P<exp>[eE][+-]?\d+)?$"
)
#: "1.234" / "12.345.678": a whole number with "." thousands groups. Only the
#: forced ``","`` mode reads it as thousands; auto never sees it as comma data.
_THOUSANDS_RE = re.compile(r"^[+-]?\d{1,3}(?:\.\d{3})+$")


def check_decimal(decimal: str, delim: str) -> str:
    """Validate ``decimal`` against the resolved delimiter; return it."""
    if decimal not in DECIMAL_CHOICES:
        raise ValueError(
            f"decimal separator must be one of 'auto', '.', ',' (got {decimal!r})"
        )
    if decimal == "," and delim == ",":
        raise ValueError(
            "a ',' decimal separator needs a non-comma delimiter (semicolon, tab or "
            "whitespace); with a comma delimiter '1,5' is two cells"
        )
    return decimal


def uses_decimal_path(decimal: str, delim: str, text_has_comma: bool) -> bool:
    """Whether to take the decimal-comma path for this file.

    Always for a forced ``","``. Under ``"auto"``, never for a comma
    delimiter or for text with no comma in it -- every pure US file -- so
    those take exactly the old code path.
    """
    return decimal == "," or (decimal == "auto" and delim != "," and text_has_comma)


def _comma_value(match: re.Match[str]) -> float:
    whole = match["int"].replace(".", "") or "0"
    return float(f"{match['sign']}{whole}.{match['frac']}{match['exp'] or ''}")


def _european_value(cell: str) -> float:
    """``cell`` read with ``","`` as the decimal mark and ``"."`` as thousands."""
    match = _COMMA_RE.match(cell)
    if match:
        return _comma_value(match)
    if _THOUSANDS_RE.match(cell):
        return float(cell.replace(".", ""))
    if "." in cell:
        return math.nan  # "1.5" is not a number in this locale
    return _to_float(cell)


def _is_neutral(cell: str) -> bool:
    """A cell that reads the same with either decimal mark: a blank or
    missing-value spelling, an integer, a NaN/Inf spelling."""
    if cell.lower() in _MISSING_TOKENS:
        return True
    return "." not in cell and "," not in cell and _is_numeric_like(cell)


def _unambiguous(match: re.Match[str]) -> bool:
    """A comma number that cannot be a US thousands-grouped integer."""
    whole = match["int"]
    return (
        len(match["frac"]) != 3
        or match["exp"] is not None
        or "." in whole
        or whole in ("", "0")
        or len(whole) > 3
    )


class _CommaAwareRows(Sequence[Sequence[str]]):
    """Token rows in which every comma number reads as ``"0"``.

    Layout detection scores rows by how many cells ``float()`` accepts, and
    it rejects ``"1,5"``. A European file's data rows then looked like text,
    so the header was taken for data. Only the scoring sees this view; the
    real cells are converted later, column by column.
    """

    __slots__ = ("_rows",)

    def __init__(self, rows: Sequence[Sequence[str]]) -> None:
        self._rows = rows

    def __len__(self) -> int:
        return len(self._rows)

    @staticmethod
    def _mapped(row: Sequence[str]) -> list[str]:
        return ["0" if _COMMA_RE.match(c.strip()) or is_us_grouped(c.strip()) else c for c in row]

    @overload
    def __getitem__(self, index: int) -> list[str]: ...
    @overload
    def __getitem__(self, index: slice) -> list[list[str]]: ...
    def __getitem__(self, index: int | slice) -> list[str] | list[list[str]]:
        if isinstance(index, slice):
            return [self._mapped(row) for row in self._rows[index]]
        return self._mapped(self._rows[index])


def layout_rows(rows: Sequence[Sequence[str]]) -> Sequence[Sequence[str]]:
    """The view of ``rows`` that layout detection should score."""
    return _CommaAwareRows(rows)


def _column_cells(data_tokens: Sequence[Sequence[str]], c: int) -> list[str]:
    return [row[c].strip() if c < len(row) else "" for row in data_tokens]


def _ambiguous_error(header: str, file_label: str, example: str) -> ValueError:
    return ValueError(
        f"Column '{header}' in {file_label} writes numbers like '{example}', where the comma "
        "could be a decimal or a thousands separator ('1,500' is 1.5 or 1500); open it with "
        '"Import with options…" (the Import Wizard) and pick the decimal separator '
        "(Point or Comma)."
    )


def _auto_column(cells: list[str], numeric_ratio: float) -> tuple[bool, str | None]:
    """``(convert, ambiguous_example)`` for one column under ``"auto"``."""
    non_blank = [cell for cell in cells if cell]
    matches = [_COMMA_RE.match(cell) for cell in non_blank]
    hits = [m for m in matches if m]
    if not hits:
        return False, None
    # non_blank[0] may be the header itself (a file with no recognisable
    # number); the fail-closed check below has always tolerated that.
    rest = zip(non_blank[1:], matches[1:], strict=True)
    if not all(m or _is_neutral(cell) for cell, m in rest):
        return False, None
    if any(_unambiguous(m) for m in hits):
        return True, None
    # Ambiguous. Refuse where decimal="." has always refused (a non-numeric
    # column that is entirely comma numbers, bar a possible header cell), and
    # also where integers are mixed in: every cell is then a comma number or
    # neutral, and keeping today's reading would turn the comma cells into
    # NaN without a word. A column with any text cell is never refused.
    if numeric_ratio <= 0.1 and all(m for m in matches[1:]):
        return False, hits[0].group(0)
    if matches[0] or _is_neutral(non_blank[0]):
        return False, hits[0].group(0)
    return False, None


def resolve_decimal_columns(
    file_label: str,
    col_headers: Sequence[str],
    matrix: np.ndarray,
    data_tokens: Sequence[Sequence[str]],
    *,
    decimal: str,
    delim: str = "",
    evidence: list[FileEvidence] | None = None,
) -> list[int]:
    """Convert decimal-comma columns of ``matrix`` in place; return their indices.

    ``decimal`` is ``"auto"`` or ``","`` (the caller handles ``"."``).
    Raises ``ValueError`` on an ambiguous ``"auto"`` column -- unless the
    FILE settles it (`_settled_by_file`): in a ``;`` or tab file, a column
    that can only be a decimal comma, and no point decimal anywhere, make
    the ambiguous ones decimal-comma too; the `FileEvidence` is appended to
    ``evidence`` for the caller's note. Every ambiguous column is checked
    before any is converted, so a refusal leaves ``matrix`` untouched.
    """
    n_rows = max(matrix.shape[0], 1)
    pending: list[tuple[int, list[str]]] = []
    ambiguous: list[tuple[int, list[str], str]] = []
    for c in range(len(col_headers)):
        if decimal == "auto" and not np.isnan(matrix[:, c]).any():
            continue  # every cell already parsed: no comma number in it
        cells = _column_cells(data_tokens, c)
        if decimal == ",":
            pending.append((c, cells))
            continue
        numeric_ratio = np.count_nonzero(~np.isnan(matrix[:, c])) / n_rows
        convert, example = _auto_column(cells, numeric_ratio)
        if example is not None:
            ambiguous.append((c, cells, example))
        elif convert:
            pending.append((c, cells))
    if ambiguous:
        proof = _settled_by_file(delim, pending, data_tokens)
        if not proof:
            c, _, example = ambiguous[0]
            raise _ambiguous_error(col_headers[c], file_label, example)
        if evidence is not None:
            found = FileEvidence(tuple(c for c, _, _ in ambiguous), proof, ambiguous[0][2], delim)
            evidence.append(found)
        pending = sorted([*pending, *((c, cells) for c, cells, _ in ambiguous)])
    converted: list[int] = []
    for c, cells in pending:
        values = [_european_value(cell) for cell in cells]
        # Forced mode visits every column; record (and rewrite) only the ones
        # where a "," or "." cell actually read as a European number.
        pairs = zip(cells, values, strict=True)
        if any(("," in cell or "." in cell) and not math.isnan(v) for cell, v in pairs):
            matrix[:, c] = values
            converted.append(c)
        elif decimal == ",":
            matrix[:, c] = values  # "1.5" is not a number in this locale
    return converted


#: Delimiters that say "European locale" on their own: with ``;`` or tab the
#: comma is free to be the decimal mark, and a ``;`` CSV is Excel's export
#: under a decimal-comma locale.
_LOCALE_DELIMS = (";", "\t")


def _strong(cells: Sequence[str]) -> bool:
    """Whether a converted column PROVES the decimal comma.

    Unambiguous is not enough: ``"1,1"`` / ``"2,0"`` (a pair, a version, a
    plate position) is a one-digit comma value too. Proof is a value no
    label is written like: a leading ``0,`` / ``,5``, two or more fraction
    digits (bar exactly three), a ``.`` thousands group or an exponent.
    """
    for cell in cells:
        m = _COMMA_RE.match(cell)
        if m is None or not _unambiguous(m):
            continue
        whole, frac = m["int"], m["frac"]
        if whole in ("", "0") or "." in whole or m["exp"] or (len(frac) >= 2 and len(frac) != 3):
            return True
    return False


def _point_decimal(cell: str) -> bool:
    """A number written with a ``.`` and no ``,`` (``"10.5"``, ``"1.5e-3"``,
    and ``"1.234"`` too).

    ``"1.234"`` COULD be a European grouped integer, but ``auto`` reads it
    point-style (it parses), so declaring the file European beside it would
    leave that column 1000x off. A European file with dot-grouped integers
    therefore fails closed and asks for the separator."""
    return "." in cell and "," not in cell and _is_numeric_like(cell)


def _settled_by_file(
    delim: str,
    converted: Sequence[tuple[int, list[str]]],
    data_tokens: Sequence[Sequence[str]],
) -> tuple[int, ...]:
    """The columns that settle ambiguous ``"1,500"`` columns as decimal
    comma, or ``()`` when the file does not (UX audit 8, finding 7).

    ``2,000;0,00527``: the temperature column alone could be 2.0 or 2000,
    but the resistance beside it is a decimal comma, and one file is written
    in one number locale. That holds only when

    * the delimiter is ``;`` or tab (with ``,`` the comma is a delimiter,
      and whitespace says nothing about locale);
    * some converted column PROVES the decimal comma (`_strong`); and
    * no cell ANYWHERE is a dotted number (`_point_decimal`): ``10.5``
      beside ``1,234`` means the comma is US thousands grouping, and a
      ``1.234`` column would stay point-read beside a European one -- either
      way some column would be 1000x off.

    Every data row is inspected, so evidence at the end of a file counts as
    much as at the start. A ``;`` file whose ``1,234`` column sits beside
    ``0,5`` with no point decimal anywhere reads 1.234 -- one locale per file
    -- with a note; the Import Wizard's Point choice overrides it.
    """
    if delim not in _LOCALE_DELIMS:
        return ()
    proof = tuple(c for c, cells in converted if _strong(cells))
    if not proof:
        return ()
    if any(_point_decimal(cell.strip()) for row in data_tokens for cell in row):
        return ()
    return proof


@dataclass(frozen=True)
class FileEvidence:
    """Ambiguous columns read as decimal comma on the file's evidence."""

    ambiguous: tuple[int, ...]
    proof: tuple[int, ...]
    example: str
    delim: str

    def note(self, names: Sequence[str]) -> str:
        """One sentence, columns named by ``names`` (indexed by raw column)."""
        listed = ", ".join(f"'{names[c]}'" for c in self.ambiguous)
        proof = ", ".join(f"'{names[c]}'" for c in self.proof)
        sep = "semicolon" if self.delim == ";" else "tab"
        return (
            f"Column(s) {listed} only hold values like '{self.example}', where the comma "
            f"could be a decimal or a thousands separator; they were read with a decimal "
            f"comma because column(s) {proof} in this {sep}-delimited file use one and no "
            "column uses a decimal point. Pick the decimal separator in the Import Wizard "
            "if that is wrong."
        )


def decimal_metadata(column_names: Sequence[str]) -> tuple[dict[str, Any], str]:
    """Metadata keys and one note for the columns read with a decimal comma."""
    names = list(column_names)
    note = f"Column(s) read with ',' as the decimal separator: {', '.join(names)}."
    return {"decimal_separator": ",", "decimal_comma_columns": names}, note


#: "1,234" / "1,234.5" / "12,345,678.9e3": US thousands grouping.
_US_GROUPED_RE = re.compile(r"^[+-]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?(?:[eE][+-]?\d+)?$")


def _comma_kind(cell: str) -> str | None:
    """How a comma-bearing cell that read as NaN is written, or ``None``."""
    match = _COMMA_RE.match(cell)
    if match and _unambiguous(match):
        return "decimal"
    if _US_GROUPED_RE.match(cell):
        # "1,234" fits both readings; "1,234.5" only the grouped one.
        return "ambiguous" if match else "grouped"
    return None


_KIND_TEXT = {
    "decimal": "written with a decimal comma (e.g. '{example}') among point-decimal numbers",
    "ambiguous": (
        "written like '{example}', where the comma could be a thousands separator or a "
        "decimal comma"
    ),
    "grouped": "written with thousands separators (e.g. '{example}')",
    "other": "holding a comma but no number it reads as (e.g. '{example}')",
}


def stray_comma_notes(
    col_headers: Sequence[str],
    matrix: np.ndarray,
    data_tokens: Sequence[Sequence[str]],
    *,
    converted: Sequence[int] = (),
    separator_choice: bool = True,
) -> list[str]:
    """Notes for comma-written cells left blank (NaN) in NUMERIC columns.

    Worksheet audit #21: a column of point decimals with one ``"2,5"`` in it
    is not a European column (``"auto"`` converts only all-comma columns), so
    that cell read as NaN without a word. Converting it would guess the
    locale cell by cell; this says so instead, naming the column, how many
    cells and an example -- and how they are written, because the three
    shapes need different fixes: a decimal comma (``"2,5"``), US thousands
    grouping (``"1,234.5"``), or a cell that fits both (``"1,234"``).

    Only a numeric column is reported, by the importer's own rule (more than
    10% of its rows hold a number): a text column (``abc / 1,5 / def``) is
    imported as text, intact, and nothing in it was blanked. Any other comma
    cell left blank in a numeric column (``"(2,5)"``) is reported too. Only
    columns with a NaN are inspected, so a clean file pays nothing.
    ``separator_choice=False`` (a comma-delimited file, where the decimal
    separator cannot be a comma) drops the Import Wizard hint.
    """
    fix = ", or pick the decimal separator in the Import Wizard" if separator_choice else ""
    skip = set(converted)
    notes: list[str] = []
    for c, header in enumerate(col_headers):
        if c in skip or c >= matrix.shape[1] or not np.isnan(matrix[:, c]).any():
            continue
        cells = _column_cells(data_tokens, c)[: matrix.shape[0]]
        # The importer's own rule for a numeric column (delimited.py: more
        # than 10% of its rows hold a number). One stray text cell ("ERR")
        # used to make the whole column count as text and hide every note.
        if np.count_nonzero(~np.isnan(matrix[:, c])) <= 0.1 * max(matrix.shape[0], 1):
            continue
        stray: dict[str, list[str]] = {}
        for r, cell in enumerate(cells):
            if "," not in cell or not np.isnan(matrix[r, c]):
                continue
            stray.setdefault(_comma_kind(cell) or "other", []).append(cell)
        for kind, found in stray.items():
            count = len(found)
            noun = "cell" if count == 1 else "cells"
            how = _KIND_TEXT[kind].format(example=found[0])
            notes.append(
                f"Column '{header}' has {count} {noun} {how}; "
                f"{'it was' if count == 1 else 'they were'} left blank (NaN). Fix the "
                f"{noun}{fix}."
            )
    return notes
