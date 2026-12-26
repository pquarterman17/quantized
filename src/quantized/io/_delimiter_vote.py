"""Delimiter detection for the delimited-text readers.

Split out of :mod:`quantized.io._delimited_layout` (which sat at 499 of its
500 lines) when the vote gained its empty-cell handling: the vote, its two
tie-break rules and the sample it votes on are one concern, and every
delimited reader (``delimited``, ``import_parse``, ``sims``, ``qd``,
``lakeshore``) reaches it through ``_delimited_layout._detect_delimiter``,
which re-exports it unchanged.

Decimal-comma rule: a comma win is handed to tab or whitespace
(`_blank_over_comma`) when EVERY data line, split at blanks, is nothing but
complete numbers -- decimal-comma, thousands-grouped, plain or a missing-value
spelling. ``0,5<TAB>1,25`` is two numbers, not a three-field comma row. A comma
file (``1,2``, ``1, 2``, ``1,2,3``) has no such line. Whether a comma then
means decimal or thousands is settled from the whole file, or refused, by
:mod:`quantized.io._decimal_comma`.

Pure layer: strings in -> a delimiter character out.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from quantized.io._grouped_number import is_us_grouped
from quantized.io._text_lines import (
    is_markdown_rule,
    logical_lines,
    normalize_pipe_line,
    strip_inline_comment,
)

#: Lines starting with one of these are preamble comments, never data. The
#: one definition :mod:`quantized.io.delimited` and the vote sample share.
COMMENT_CHARS = "#%"

# Shared across every delimited-text reader (delimited.py, sims.py, qd.py,
# lakeshore.py): a `,`/tab/`;`/space plurality vote over the first 10 lines.
_DELIM_CANDIDATES = (",", "\t", ";", " ")

#: A number written with a comma: a decimal comma ("1,5", "-0,25", "1,5E-3",
#: "1.234,5") or, indistinguishably, a thousands separator ("1,500").
_COMMA_NUMBER_RE = re.compile(r"^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d*),\d+(?:[eE][+-]?\d+)?$")


def vote_lines(text: str) -> list[str]:
    """The lines the delimiter vote samples: every non-blank, non-comment
    line, NOT stripped.

    Stripping before the vote erased a trailing EMPTY CELL: Excel copies
    ``"-500<TAB>-0.93<TAB>"`` for a blank last cell, and the stripped line
    had one tab where every other line had two. That single line made the
    tab count look ragged, the whitespace count won the vote, and every
    multi-word header ("Kerr Signal") fragmented into separate columns. The
    line terminators are already gone (``str.splitlines``), so nothing but
    real cell padding is left to count.

    A lone ``[Section]`` heading (`is_section_marker`) is skipped too: it is
    a heading with no cells, and its missing delimiter outvoted the real one.
    Below a data-section heading (``[DATA]``, `data_section_start`) only the
    table is sampled: the preamble above it is ``key<TAB>value`` lines.
    """
    lines = logical_lines(text.removeprefix("﻿"))
    out: list[str] = []
    for raw in lines[data_section_start(lines) :]:
        stripped = raw.strip()
        if not stripped or stripped[0] in COMMENT_CHARS:
            continue
        # A heading starts with "[", so only such a line pays for the regex:
        # running it on every row of a million-row file cost ~15% of the import.
        if stripped[0] == "[" and is_section_marker(stripped):
            continue
        out.append(strip_inline_comment(raw))
    return out


#: A lone INI-style section heading line: ``[DATA]`` (Nanonis), ``[Data]``,
#: ``[Header]``, ``[Measurement Settings]``. It is a heading, never a row of
#: cells, so it carries no delimiter -- counted in the vote, its zero tab
#: count disqualified tab for the whole file (worksheet audit #3: a Nanonis
#: spectroscopy file imported as one all-NaN column).
SECTION_MARKER_RE = re.compile(r"^\[[A-Za-z][A-Za-z0-9 _.\-]*\]$")

# A data-section heading: "[DATA]", "[Data]", "[Data Table]", "[Measurement
# Data]". Other headings ("[Header]", "[Settings]") are not where a table starts.
_MAX_HEADING = 256  # a section heading is short; the pattern is not linear
_DATA_HEADING_RE = re.compile(r"^\[\s*(?:[A-Za-z ]*\s)?data(?:\s[A-Za-z ]*)?\s*\]$", re.I)


def is_section_marker(line: str) -> bool:
    """Whether ``line`` is a lone ``[Section]`` heading (`SECTION_MARKER_RE`)."""
    return bool(SECTION_MARKER_RE.match(line.strip()))


def is_data_heading(line: str) -> bool:
    """Whether ``line`` is a lone data-section heading such as ``[DATA]``."""
    stripped = line.strip()
    if len(stripped) > _MAX_HEADING or not is_section_marker(stripped):
        return False
    return bool(_DATA_HEADING_RE.match(stripped))


def data_section_start(lines: Sequence[str]) -> int:
    """Index of the first line BELOW the last data-section heading in
    ``lines``, or 0 when there is none (the whole file is candidate data).

    Many instruments write an INI-style preamble and then the table under a
    lone heading -- Nanonis spectroscopy (``[DATA]``), other ``[Data]`` /
    ``[Measurement Data]`` exports. A preamble value pair such as
    ``Sweep range (V)<TAB>-1<TAB>1`` looks exactly like a numeric data row,
    so layout detection started the "data" in the preamble (worksheet audit
    #3). Origin starts the table below the heading; so do our readers.

    Only the first `_HEADING_SCAN_LINES` lines are searched: the heading
    ends a preamble, and scanning a million-row data block for one cost a
    full extra pass on every large import.
    """
    start = 0
    for i, line in enumerate(lines[:_HEADING_SCAN_LINES]):
        if line[:1] == "[" or line.lstrip()[:1] == "[":
            if is_data_heading(line):
                start = i + 1
    return start


#: How far into a file `data_section_start` looks for a ``[DATA]`` heading.
_HEADING_SCAN_LINES = 2000


def _delimiter_count(line: str, ch: str) -> int:
    """How many separators ``ch`` contributes to ``line``. A space separator
    is a RUN of whitespace (fixed-width exports pad to align columns), so it
    counts gaps between fields, not individual space characters."""
    if ch == " ":
        return max(len(line.split()) - 1, 0)
    return line.count(ch)


def _tab_over_space(lines: Sequence[str]) -> bool:
    """Whether a whitespace-voted sample is really tab-delimited.

    Every line carries at least one tab and the first line (the header) the
    most: a tab export whose text cells hold spaces ("Kerr Signal",
    "Smith, J") outvotes its own tabs when counted as whitespace runs, and a
    writer that drops trailing empty cells leaves some rows with fewer tabs
    than the header -- so neither an equal-count nor a per-line majority
    rule can see it. A whitespace-aligned file has no tabs on some line, or
    a header with fewer tabs than a data row, and keeps the space vote.
    """
    tabs = [ln.count("\t") for ln in lines]
    return bool(tabs) and min(tabs) >= 1 and tabs[0] == max(tabs)


#: How many leading lines `_detect_delimiter` may skip looking for a window
#: of lines that agrees on a delimiter.
_MAX_PREAMBLE_SKIP = 20


def _uniform_over_space(test: Sequence[str]) -> str:
    """A non-whitespace delimiter that splits EVERY line into the same field
    count, or ``""`` when there is none.

    Whitespace wins the plurality vote on a bigger mean count, but free text
    makes that count meaningless: ``Insufficient solder flux,21.98`` has two
    spaces and one comma, so a text-plus-number CSV imported split on spaces
    (``Col1..Col4``). A delimiter whose count is exactly the same on every
    line is far stronger evidence than a whitespace-run count that follows
    the wording of the text cells, so it outranks whitespace. A comma that
    only appears as a decimal comma inside whitespace-separated tokens
    (``1,5 2,5``) is not such a delimiter and leaves whitespace the winner.
    """
    for ch in (",", "\t", ";"):
        counts = {line.count(ch) for line in test}
        if len(counts) != 1 or 0 in counts:
            continue
        if ch == "," and all(
            _COMMA_NUMBER_RE.match(tok) for line in test for tok in line.split() if "," in tok
        ):
            continue
        return ch
    return ""


def _vote(test: Sequence[str]) -> tuple[str, float]:
    """The plurality vote over one window: (winner, its mean count); the
    comma default with score 0 when no candidate is on every line."""
    best_delim = ","
    best_score = 0.0
    for ch in _DELIM_CANDIDATES:
        counts = [_delimiter_count(line, ch) for line in test]
        if counts and all(c > 0 for c in counts):
            mean = sum(counts) / len(counts)
            std = (sum((c - mean) ** 2 for c in counts) / len(counts)) ** 0.5
            if std < mean * 0.5 and mean > best_score:
                best_score = mean
                best_delim = ch
    if best_delim == " ":
        stronger = _uniform_over_space(test)
        if stronger:
            return stronger, float(test[0].count(stronger))
    return best_delim, best_score


def _detect_delimiter(raw_lines: Sequence[str]) -> str:
    """Pick the delimiter whose per-line count is both present on every
    sampled line and least variable -- a plurality vote, not a strict
    majority, so a ragged preamble line doesn't disqualify the real
    delimiter by itself (see the ``std < mean * 0.5`` consistency check).
    Defaults to comma when nothing qualifies (e.g. every candidate is
    absent from at least one of the first 10 lines). A comma win is handed
    to ``;`` when the sample is ``;``-delimited decimal-comma data
    (`_semicolon_over_comma`), and a whitespace win to tab when the sample
    is a tab export with spaces inside its cells (`_tab_over_space`).

    When nothing qualifies, the window slides past up to
    `_MAX_PREAMBLE_SKIP` leading lines first: one free-text preamble line
    ("Junk line here" above a ``;`` table) lacks every delimiter, and used to
    send the whole file down the comma default as a single column."""
    test: Sequence[str] = raw_lines[:10]
    best_delim, best_score = ",", 0.0
    for start in range(min(_MAX_PREAMBLE_SKIP, max(len(raw_lines) - 1, 0)) + 1):
        test = raw_lines[start : start + 10]
        best_delim, best_score = _vote(test)
        if best_score > 0:
            break
    else:
        test = raw_lines[:10]
    if (best_score == 0 or best_delim == " ") and _pipe_table(test):
        return "|"
    if best_delim == "," and _semicolon_over_comma(test):
        return ";"
    if best_delim == ",":
        grouped = _grouped_comma_delimiter(test) or _blank_over_comma(test)
        if grouped:
            return grouped
    if best_delim == " " and _tab_over_space(test):
        return "\t"
    return best_delim


def _pipe_table(lines: Sequence[str]) -> bool:
    """Whether the sample is a pipe-delimited table (``a | b | c``, or a
    Markdown ``| a | b |`` over a ``|---|---|`` rule). Unambiguous only: at
    least two rows (rule rows aside) that all split into the same number
    (>= 2) of pipe cells. Asked only when no stronger delimiter won the vote
    (a whitespace win is just the spaces around the pipes)."""
    rows = [ln for ln in lines if not is_markdown_rule(ln)]
    counts = {len(normalize_pipe_line(ln).split("|")) for ln in rows}
    return len(rows) >= 2 and len(counts) == 1 and min(counts) >= 2


def _grouped_comma_delimiter(lines: Sequence[str]) -> str:
    """The tab, ``;`` or ``|`` that really delimits a sample whose commas are all
    thousands grouping (``1,000<TAB>1,000.5``), or ``""``.

    Without it a headerless grouped paste voted ``,``: one comma and one tab per
    line tie, and the comma comes first, so ``1,000.5`` split into ``1`` and
    ``000.5`` and the table imported as silently wrong numbers. Fail closed: the
    other delimiter must split EVERY line into the same field count, and every
    cell holding a comma must be a whole grouped number (`is_us_grouped`, the
    pattern the converter itself uses). Any other comma means a comma file.
    """
    if not lines or any('"' in ln for ln in lines):
        return ""
    for ch in ("\t", ";", "|"):
        if len({ln.count(ch) for ln in lines}) != 1 or ch not in lines[0]:
            continue
        cells = [c.strip() for ln in lines for c in ln.split(ch) if "," in c]
        if cells and all(is_us_grouped(c) for c in cells):
            return ch
    return ""


#: A cell of a data row that is not a comma number: plain, or missing.
_PLAIN_CELL_RE = re.compile(
    r"^(?:[+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|inf|nan)|na|n/a|-{1,2})$", re.I
)


def _is_number_cell(cell: str) -> bool:
    return bool(_COMMA_NUMBER_RE.match(cell) or _PLAIN_CELL_RE.match(cell)) or is_us_grouped(cell)


def _blank_over_comma(lines: Sequence[str]) -> str:
    """Tab or space when a comma-voted sample is really blank-separated
    decimal-comma (or grouped) numbers, else ``""`` (module docstring).

    Lines before the first all-number line are headers and are not judged;
    from there on every line must be all numbers. At least one such line needs
    two cells, one of them holding a comma. A short row does not veto: it is a
    missing cell, and reading the file as comma-delimited would be wrong.
    """
    rows: list[tuple[str, list[str]]] = []
    for line in lines:
        cells = line.split()
        if cells and all(_is_number_cell(c) for c in cells):
            rows.append((line, cells))
        elif rows:
            return ""
    wide = [(line, cells) for line, cells in rows if len(cells) > 1]
    if not any("," in c for _, cells in wide for c in cells):
        return ""
    return "\t" if all("\t" in line.strip() for line, _ in wide) else " "


def _semicolon_over_comma(lines: Sequence[str]) -> bool:
    """Whether a comma-voted sample is really ``;``-delimited decimal-comma data.

    A headerless ``"1,5;2,5"`` file has more commas than semicolons, so the
    plain vote picked ``","``. Narrow on purpose: every line needs the same
    nonzero ``;`` count and no quotes, and then either the comma counts vary
    line to line and some ``;``-cell is a comma number, or every ``;``-cell
    holding a comma is one. A file with no ``;`` returns at once.
    """
    first = lines[0].count(";") if lines else 0
    if first == 0 or any(ln.count(";") != first or '"' in ln for ln in lines):
        return False
    numbers = [
        bool(_COMMA_NUMBER_RE.match(cell.strip()))
        for ln in lines
        for cell in ln.split(";")
        if "," in cell
    ]
    if len({ln.count(",") for ln in lines}) > 1:
        return any(numbers)  # ragged alone is no evidence: "a, b;1" / "c, d, e;2"
    return all(numbers)


def tab_cell_lines(lines: Sequence[str]) -> list[str]:
    """Tab-delimited data lines with their EMPTY EDGE CELLS intact.

    ``lines`` are `vote_lines` output (unstripped). Stripping a tab line
    whole deleted a leading empty cell -- every value on that row then sat
    one column to the left, under the wrong header, with no warning -- and a
    trailing one, which on the first data row shortened the whole table by a
    column. Here only non-tab padding is stripped; leading tabs are kept, and
    trailing tabs are kept up to the file's effective width (the widest line
    once trailing tabs are ignored), so the trailing tab some writers put on
    EVERY line stays what it always was: padding, not an extra blank column.
    """
    pad = " \r\n\x0b\x0c"
    bare = [ln.strip(pad).rstrip("\t" + pad) for ln in lines]
    width = max((b.count("\t") for b in bare), default=0)
    out: list[str] = []
    for raw, b in zip(lines, bare, strict=True):
        kept = raw.strip(pad)
        trailing = kept[len(kept.rstrip("\t" + pad)) :].count("\t")
        out.append(b + "\t" * max(min(trailing, width - b.count("\t")), 0))
    return out
