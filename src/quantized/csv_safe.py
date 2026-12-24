"""CSV formula-injection guard for exported text cells (OWASP rule).

Exported CSVs carry labels, units, and names read from imported files, which
are untrusted. A spreadsheet treats a cell that starts with ``=``, ``+``,
``-``, or ``@`` (or tab / CR, which some apps strip first) as a formula, so a
label like ``=HYPERLINK("http://evil","x")`` would turn live on open. The
OWASP fix: prefix such a TEXT cell with a single quote ``'``.

Numeric cells are never passed through here, and a numeric literal that does
reach :func:`neutralize_formula` (a header like ``-1.5``) is left alone, so
negative numbers stay numbers. So is a complex literal (``-3 + 4i``, the text a
complex worksheet column is exported as): it holds only digits, signs and the
imaginary unit, so it cannot carry a formula, and a leading ``'`` would make the
cell unreadable as a number on re-import.

Pure library (stdlib only), shared by ``io/`` and ``calc/`` writers.
"""

from __future__ import annotations

import re

__all__ = ["csv_text_cell", "neutralize_formula", "safe_comment_line", "with_excel_bom"]

_TRIGGERS = ("=", "+", "-", "@", "\t", "\r")

# The number forms an export or a copy writes, ASCII digits only: the twin of
# ``lib/csvCell.ts``; tests/fixtures/csv_formula_guard.json pins both.
_EXP = r"(?:[eE][+-]?[0-9]+)?"
_MANTISSA = (
    r"(?:[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]*)?|[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]*)?"
    r"|[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)"
)
_NUMBER = re.compile(rf"[+-]?{_MANTISSA}{_EXP}(?: ?%)?")
_PART = rf"(?:[0-9]+\.?[0-9]*|\.[0-9]+){_EXP}"
_COMPLEX = re.compile(rf"[+-]? *{_PART} *[+-] *(?:{_PART})?[ij]|[+-]? *(?:{_PART})?[ij]")


def neutralize_formula(text: str) -> str:
    """``text`` with a leading ``'`` when it would start a spreadsheet formula.

    A number (``-1.5``, ``+2``, ``-3e-4``, ``-12%``, ``-1,234.5``, ``-3 + 4i``)
    is returned unchanged: it is a number, not a formula."""
    if (
        text.startswith(_TRIGGERS)
        and _NUMBER.fullmatch(text) is None
        and _COMPLEX.fullmatch(text) is None
    ):
        return "'" + text
    return text


def csv_text_cell(text: str, sep: str = ",") -> str:
    """One TEXT cell for a ``sep``-delimited file: neutralized, then quoted
    (RFC 4180, ``"`` doubled) when it holds ``sep``, a quote, or a newline."""
    cell = neutralize_formula(text)
    if sep in cell or any(ch in cell for ch in '"\n\r'):
        return '"' + cell.replace('"', '""') + '"'
    return cell


def safe_comment_line(line: str, sep: str = ",") -> str:
    """A free-text line (``# Sample: …``) that embeds file-derived text.

    A spreadsheet splits it on ``sep`` and on newlines, so embedded text could
    open a new cell or row that starts a formula. Newlines become spaces, and
    every ``sep``-split segment that would start a formula (a quoted one too,
    which a spreadsheet unwraps first) gets the ``'`` prefix. A line without
    those hazards is returned unchanged."""
    flat = line.replace("\r\n", " ").replace("\n", " ").replace("\r", " ")
    parts = flat.split(sep)
    safe = [neutralize_formula(parts[0])]
    for part in parts[1:]:
        quoted = part.startswith('"') and part.lstrip('"').startswith(_TRIGGERS)
        safe.append("'" + part if quoted else neutralize_formula(part))
    return sep.join(safe)


def with_excel_bom(text: str) -> str:
    """``text`` with a UTF-8 BOM in front when it holds a non-ASCII character.

    Excel on Windows reads a BOM-less CSV in the ANSI code page, which garbles
    ``Å``, ``⁻¹`` and ``µ``. ASCII-only text is returned unchanged, so plain
    exports (and the MATLAB goldens) stay byte-identical; a BOM already there
    is not doubled. Every in-repo reader drops a leading BOM."""
    if text.startswith("﻿") or text.isascii():
        return text
    return "﻿" + text
