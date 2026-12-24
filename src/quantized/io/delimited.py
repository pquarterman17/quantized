"""Generic delimited-text (CSV/TSV) parser. Port of MATLAB parser.importCSV.

Auto-detects delimiter, comment lines, the header row, an optional units row,
and the data start. By default the first column is the x-axis (time) and the
remaining numeric columns are values. Named ``delimited`` to avoid shadowing
the stdlib ``csv`` module.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io import _clock_columns as cc
from quantized.io import _column_kind as ck
from quantized.io import _date_columns as dtc
from quantized.io import _decimal_comma as dc
from quantized.io import _delimited_layout as layout
from quantized.io import _quoted_numbers as qn
from quantized.io import _single_column as sc
from quantized.io import _time_of_day as tod
from quantized.io._blank_columns import blank_column_names, blank_columns_note
from quantized.io._column_marker import MARKER, apply_marker, find_marker
from quantized.io._comma_reject import reject_comma_numbers
from quantized.io._comment_header import comment_header
from quantized.io._data_section import _split_lines as _split_lines  # re-export
from quantized.io._data_section import strip_sep_hint
from quantized.io._date_column import date_column_epochs
from quantized.io._delimited_fast import (
    LazyTokenRows,
    _DeferredDataTokens,
    _tokens_to_columns,
    try_fast_parse_matrix,
)
from quantized.io._delimiter_vote import COMMENT_CHARS, tab_cell_lines, vote_lines
from quantized.io._header_units import _extract_units as _extract_units  # re-export
from quantized.io._index_axis import promote_distance
from quantized.io._origin_ascii_header import (
    AMBIGUOUS_HEADER_NOTE,
    OriginAsciiRows,
    origin_ascii_ambiguous,
    origin_ascii_rows,
)
from quantized.io._prose_reject import reject_numberless, reject_prose
from quantized.io._space_header import regroup_space_header
from quantized.io._text_header import text_x_note
from quantized.io._text_lines import is_markdown_rule, normalize_pipe_line
from quantized.io._us_grouped import ungroup_us_columns
from quantized.io.base import read_text, resolve_column

__all__ = ["import_csv"]

_COMMENT_CHARS = COMMENT_CHARS


def _read_raw_lines(text: str) -> list[str]:
    return _split_lines(text)[0]


def _convert_column(cells: Sequence[str]) -> np.ndarray:
    """Vectorized ``str`` -> ``float64`` conversion matching ``_to_float``'s
    per-cell semantics (an NA token or anything ``float()`` rejects becomes
    NaN; conversion never raises) while staying at C speed for the common
    case of an already-clean numeric column.

    ``np.asarray(cells, dtype=float)`` parses every cell in one C-level pass
    -- but it RAISES on the first cell it can't parse (including any NA
    spelling like "na", "-", or "n/a" -- anything but the "nan"/"inf"
    spellings numpy's own parser already accepts), so a column with even one
    stray NA token or typo falls back to the exact old element-by-element
    ``_to_float`` loop. That fallback only runs on the (rare) messy column,
    never on the file as a whole, so a clean numeric file -- the common
    case, including the P0.4 1M-row benchmark -- takes the fast path for
    every column.
    """
    try:
        return np.asarray(cells, dtype=np.float64)
    except (ValueError, TypeError):
        return np.asarray([layout._to_float(c) for c in cells], dtype=np.float64)


def _label_row_role(i: int, header: int, units: int, origin: OriginAsciiRows | None) -> str:
    """A preserved descriptive row's role in ``metadata["label_rows"]``."""
    if i == header:
        return "header"
    if i == units:
        return "units"
    return "comment" if origin is not None and i == origin.comments else "label"


_WIDTH_SAMPLE_ROWS = 64


def _numeric_column(
    values: np.ndarray, tokens: Sequence[Sequence[str]], c: int, n_rows: int
) -> bool:
    """A data column holds NUMBERS, by the rule the Import Wizard shares
    (`_column_kind.numeric_column`): more than a tenth of its rows hold a
    number, and number-like cells (a "NaN" too) are most of its filled ones.
    A text column with the odd number-looking cell ("r1, r2, 7, r4") is text."""
    n_num = int(np.count_nonzero(~np.isnan(values)))
    if n_num == n_rows and n_rows:
        return True  # every row parsed: no need to look at the text
    if n_num <= 0.1 * max(n_rows, 1):
        return False
    n_nan, n_filled = ck.nan_words_and_filled(row[c].strip() for row in tokens if c < len(row))
    return ck.numeric_column(n_num, n_num + n_nan, n_filled, n_rows)


def _sample_width(tokens: Sequence[Sequence[str]], data_start: int) -> int:
    """Widest data row among the first `_WIDTH_SAMPLE_ROWS`, ignoring
    trailing empty cells (a trailing delimiter is padding, not a column)."""
    width = 0
    for i in range(data_start, min(len(tokens), data_start + _WIDTH_SAMPLE_ROWS)):
        row = tokens[i]
        last = max((k + 1 for k, cell in enumerate(row) if cell.strip()), default=0)
        width = max(width, last)
    return width or len(tokens[data_start])


def import_csv(
    filepath: str | Path,
    *,
    time_column: int | str = 0,
    data_columns: Sequence[int | str] | None = None,
    decimal: str = "auto",
    _force_slow: bool = False,
) -> DataStruct:
    """Import a generic delimited text file (first column = x-axis by default).

    ``decimal`` is the decimal separator: ``"auto"``, ``"."`` or ``","`` (see
    :mod:`quantized.io._decimal_comma`).

    ``_force_slow`` is an internal, test-only escape hatch (P0.4-perf4):
    skips the `_delimited_fast` bulk-parse attempt and always takes the
    original tokenize/transpose/convert path, so parity tests can assert
    the fast and slow paths agree bit-for-bit on the same file. Production
    callers never need it -- `try_fast_parse_matrix` already falls back on
    its own for any file it isn't confident about. This is the ONLY switch;
    there is no environment-variable equivalent.
    """
    path = Path(filepath)
    text = strip_sep_hint(read_text(path))
    raw_lines, comment_lines = _split_lines(text)
    if not raw_lines:
        raise ValueError(f"file empty or only comments: {path.name}")
    # Voted on UNSTRIPPED lines: a trailing empty cell's tab is real evidence.
    voted = vote_lines(text)
    delim = layout._detect_delimiter(voted)
    if delim == "\t":  # keep a tab row's empty edge cells (`tab_cell_lines`)
        raw_lines = tab_cell_lines(voted)
    elif delim == "|":  # a pipe table: outer pipes off, a Markdown `---|---` rule row out
        raw_lines = [normalize_pipe_line(ln) for ln in raw_lines if not is_markdown_rule(ln)]
    comma_path = dc.uses_decimal_path(dc.check_decimal(decimal, delim), delim, "," in text)

    # P0.4-perf4: layout detection scores rows in fixed-size chunks
    # (`_delimited_layout._SCORE_CHUNK_ROWS`, 4096) and stops at the first
    # numeric-majority row, so in the near-universal case (the
    # header/preamble, then a numeric-majority data row within the first
    # chunk) it tokenizes at most one scoring chunk of leading rows --
    # `LazyTokenRows` tokenizes on demand instead of the old eager
    # `[line.split(delim) for line in raw_lines]` over the WHOLE file
    # (measured ~2.8s of a 7.3s import on a 1M-row file) just to find
    # where the header ends.
    lazy_tokens = LazyTokenRows(raw_lines, delim)
    scoring_rows = dc.layout_rows(lazy_tokens) if comma_path else lazy_tokens
    try:  # (quoted grouped numbers: the comma-aware layout where sound, `qn`)
        rows3 = qn.detect(scoring_rows, layout._detect_layout, text, delim)
        header_row, data_start, units_row = rows3
    except ValueError as exc:  # header-only file
        raise ValueError(f"{exc} ({path.name})") from exc
    # The data's EFFECTIVE width over its leading rows (the wizard's
    # `_effective_ncols` rule): a short first data row ("1<TAB>2" in a
    # 3-column file) must not drop the columns the rows below fill.
    n_data_cols = _sample_width(lazy_tokens, data_start)
    # Origin's own ASCII export: Long Name / Units / Comments above the data.
    origin_rows = origin_ascii_rows(scoring_rows, data_start, n_data_cols)
    if origin_rows is not None:
        header_row, units_row = origin_rows.header, origin_rows.units
    header_unclear = origin_ascii_ambiguous(scoring_rows, data_start, n_data_cols)
    # A header written as a comment ("# Qz (1/A)  R", `_comment_header`).
    promoted = None
    if header_row < 0 and data_start == 0 and origin_rows is None:
        promoted = comment_header(text, delim, n_data_cols)
    if header_row >= 0:
        col_headers = [c.strip() for c in lazy_tokens[header_row]]
    else:
        col_headers = promoted.names if promoted else [f"Col{k + 1}" for k in range(n_data_cols)]
    if delim == " " and header_row >= 0 and len(col_headers) > n_data_cols:
        col_headers = regroup_space_header(raw_lines[header_row], n_data_cols) or col_headers
    cut_headers = col_headers[n_data_cols:]  # past the data's width
    if len(col_headers) < n_data_cols:
        col_headers += [f"Col{k + 1}" for k in range(len(col_headers), n_data_cols)]
    elif len(col_headers) > n_data_cols:
        col_headers = col_headers[:n_data_cols]
    col_headers = [h if h.strip() else f"Col{k + 1}" for k, h in enumerate(col_headers)]
    n_cols = len(col_headers)

    row_units: list[str] = list(promoted.units) if promoted else []
    if units_row >= 0:
        utok = [u.strip() for u in lazy_tokens[units_row]]
        for k in range(n_cols):
            cell = utok[k] if k < len(utok) else ""
            row_units.append(re.sub(r"^\s*[(\[](.*?)[)\]]\s*$", r"\1", cell))

    n_rows = len(raw_lines) - data_start
    fast_matrix = (
        None if _force_slow else try_fast_parse_matrix(raw_lines, data_start, n_cols, delim)
    )
    data_tokens: Sequence[Sequence[str]]
    if fast_matrix is not None:
        # The whole data block parsed cleanly straight from text -- no
        # per-row token list was ever built. Every downstream use of
        # `data_tokens` below is a RARE-branch fallback (a near-all-NaN
        # time column needing a datetime re-parse, an all-text data set,
        # a `text_columns`/label-row sidecar) that a fully-numeric bulk
        # parse essentially never reaches, so tokenizing is deferred to
        # the first (if any) access instead of paid unconditionally.
        matrix = fast_matrix
        data_tokens = _DeferredDataTokens(raw_lines, data_start, delim)
    else:
        data_tokens_list = [layout.split_row(line, delim) for line in raw_lines[data_start:]]
        columns_str = _tokens_to_columns(data_tokens_list, n_cols)
        matrix = np.empty((n_rows, n_cols), dtype=np.float64)
        for c in range(n_cols):
            matrix[:, c] = _convert_column(columns_str[c])
        # Already the exact row-token list `_DeferredDataTokens` would have
        # built lazily -- assign it directly rather than wrapping it, since
        # it is already a `Sequence[Sequence[str]]`.
        data_tokens = data_tokens_list
    auto_us = comma_path and decimal == "auto"  # `_us_grouped`
    us_notes = ungroup_us_columns(col_headers, matrix, data_tokens) if auto_us else []
    comma_cols: list[int] = []
    dc_found: list[dc.FileEvidence] = []
    if comma_path:
        comma_cols = dc.resolve_decimal_columns(
            path.name, col_headers, matrix, data_tokens, decimal=decimal, delim=delim,
            evidence=dc_found)
    elif delim != ",":  # with a comma delimiter, "1,5" is already two cells
        reject_comma_numbers(path.name, col_headers, matrix, data_tokens)
    reject_prose(path.name, text, delim, matrix, data_tokens)
    args = ((header_row, data_start, units_row), delim, text, comma_path, comma_cols)
    comma_notes = qn.import_notes(col_headers, matrix, data_tokens, lazy_tokens, *args)
    neg = isinstance(time_column, int) and time_column < 0
    time_idx = -1 if neg else resolve_column(time_column, col_headers)
    single = sc.is_single_column(time_idx, n_cols, time_column, data_columns)
    time_idx = -1 if single else time_idx  # one column: X is the row number
    # a point counter beside a distance column (io/_index_axis.py): the distance is X
    counter_col, time_idx = promote_distance(
        time_column, data_columns, time_idx, col_headers, matrix)

    time_is_datetime = False
    # P1.4 (f1): a resolved time column that is neither numeric nor a
    # datetime is TEXT, not a broken time axis -- the old behaviour silently
    # left `time_vec` all-NaN. `time_promoted` marks that this column will
    # re-enter below as an ordinary categorical channel instead of vanishing.
    time_promoted = False
    clock = None
    if time_idx < 0:
        time_vec = np.arange(1, n_rows + 1, dtype=float)
    else:
        time_vec = matrix[:, time_idx]
        if np.count_nonzero(np.isfinite(time_vec)) / max(n_rows, 1) < 0.1:
            date_cells = [row[time_idx] if time_idx < len(row) else None for row in data_tokens]
            dates = date_column_epochs(date_cells)
            clock = None if dates is not None else tod.clock_axis(date_cells, col_headers[time_idx])
            if dates is not None:
                time_vec = dates
                time_is_datetime = True
            elif clock is not None:  # a time of day: the wizard's `clock` format
                time_vec = clock.values
            else:
                time_promoted = True
                time_vec = np.arange(1, n_rows + 1, dtype=float)

    # a second date column, read before the clocks
    date_cols = dtc.convert_date_columns(matrix, data_tokens, time_idx)
    clock_cols = cc.convert_clock_columns(matrix, data_tokens, col_headers, time_idx)
    categorical_idx: list[int] = []
    if data_columns is None:
        reserved = set() if time_promoted else {time_idx, counter_col}
        candidates = [c for c in range(n_cols) if c not in reserved]
        numeric_idx = [
            c for c in candidates if _numeric_column(matrix[:, c], data_tokens, c, n_rows)
        ]
        data_idx = numeric_idx
        # P1.4 (f2): a trailing-text-only file used to raise here once
        # `numeric_idx` came up empty. Rather than lose the file, admit the
        # text candidates (non-blank, sub-threshold numeric ratio -- same
        # test the `text_columns` sidecar loop below already applies) as
        # categorical channels. Only fires on the actual failure mode: a
        # normal file with at least one real numeric data column is
        # completely unaffected (those text columns stay sidecar-only, as
        # before -- see the `text_columns` loop's `used` guard).
        if not numeric_idx:
            for c in candidates:
                cells = [row[c].strip() if c < len(row) else "" for row in data_tokens]
                # A column of only "NaN" words has no levels (`encode_categorical`
                # reads them as missing), so `any(cells)` alone would admit it
                # and trip `DataStruct`'s non-empty-levels invariant.
                if ck.levels_only(cells):
                    categorical_idx.append(c)
    else:
        data_idx = [resolve_column(s, col_headers) for s in data_columns]
    # Unconditional (not just the `data_columns is None` branch above): the
    # f1 note below always promises the promoted time column was imported as
    # categorical, so it must actually happen regardless of how the OTHER
    # data columns were selected.
    #
    # D6 (2026-08-27 bug hunt): guarded by `any(time_cells)` like the f2 branch above and
    # the `text_columns` loop below, so an entirely BLANK x column (a leading delimiter, e.g.
    # an Origin export whose first column is empty) is dropped as padding, not promoted to a
    # categorical channel with ZERO levels (an empty `cat_levels[i]` failed `DataStruct.create`
    # and made the whole file unimportable). Time already fell back to the 1..N row index.
    if time_promoted:
        time_cells = [row[time_idx].strip() if time_idx < len(row) else "" for row in data_tokens]
        if ck.levels_only(time_cells):
            categorical_idx = sorted({time_idx, *categorical_idx})
    if not data_idx and not categorical_idx:
        raise ValueError(f"no valid data columns in {path.name}")
    if data_columns is None and not data_idx:
        reject_numberless(path, has_numeric_x=time_idx >= 0 and not time_promoted)
    labels: list[str] = []
    units: list[str] = []
    for c in data_idx:
        unit, label = _extract_units(col_headers[c])
        labels.append(label)
        units.append(unit)
    if row_units:
        for i, c in enumerate(data_idx):
            if c < len(row_units) and row_units[c]:
                units[i] = row_units[c]

    # P1.4: categorical channels are appended AFTER the numeric ones, in
    # column order, regardless of which failure mode (or neither) admitted
    # them -- one predictable channel ordering rule instead of two.
    cat_levels: dict[int, tuple[str, ...]] = {}
    if categorical_idx:
        cat_code_columns = []
        for c in categorical_idx:
            unit, label = _extract_units(col_headers[c])
            if row_units and c < len(row_units) and row_units[c]:
                unit = row_units[c]
            cells = [row[c].strip() if c < len(row) else "" for row in data_tokens]
            codes, levels = ck.encode_categorical(cells)
            cat_levels[len(labels)] = levels
            labels.append(label)
            units.append(unit)
            cat_code_columns.append(codes)
        cat_matrix = np.column_stack(cat_code_columns)
    else:
        cat_matrix = np.empty((n_rows, 0), dtype=np.float64)

    if time_idx >= 0 and not time_promoted:
        x_unit, x_name = _extract_units(col_headers[time_idx])
        if not x_name:
            x_name = col_headers[time_idx]
        if row_units and time_idx < len(row_units) and row_units[time_idx]:
            x_unit = row_units[time_idx]
    else:
        x_name, x_unit = "Sample Index", ""

    # MAIN_PLAN #33: a file can carry SEVERAL descriptive rows above the data (name, units,
    # sample id, applied field...). Layout detection consumes two; keep them all, aligned to
    # the data columns, so the UI can offer them as legend-label sources (`role` marks the
    # two that layout detection already used).
    label_rows: list[dict[str, Any]] = []
    if data_start >= 2:  # only a real choice is worth recording
        for i in range(data_start):
            raw_cells = [c.strip() for c in lazy_tokens[i]]
            if not any(raw_cells):
                continue

            # Named `at`, not `cell`: a `cell` str already exists in this
            # function's scope (the units-row parse above) and shadowing it
            # makes mypy — rightly — call the redefinition a type error.
            def at(col: int, row: list[str] = raw_cells) -> str:
                return row[col] if 0 <= col < len(row) else ""

            # Aligned to the VALUE CHANNELS, not the raw columns, so a consumer
            # can index a row by channel with no knowledge of which column
            # became x or which were dropped as text.
            label_rows.append(
                {
                    "index": i,
                    "role": _label_row_role(i, header_row, units_row, origin_rows),
                    "x": at(time_idx) if time_idx >= 0 and not time_promoted else "",
                    # Aligned to the FINAL channel order (numeric, then any
                    # P1.4 categorical channels appended after) -- same
                    # invariant as `labels`/`units` above.
                    "cells": [at(c) for c in (*data_idx, *categorical_idx)],
                }
            )

    # columns that failed the numeric test are TEXT columns —
    # sample ids, operator names, run labels. They used to be dropped, which is
    # why generic imports could not drive legends, grouping, or faceting the way
    # an Origin or SQLite import could. Same `text_columns` metadata shape those
    # two already emit, so the worksheet renders them with no frontend change.
    # A column PROMOTED to categorical (P1.4) is excluded via `used` so it is
    # never duplicated into this sidecar.
    used = {time_idx, *data_idx, *categorical_idx}
    text_columns: dict[str, list[str]] = {}
    for c in range(n_cols):
        if c in used:
            continue
        if data_columns is not None and _numeric_column(matrix[:, c], data_tokens, c, n_rows):
            continue  # a numeric column the caller did not select: not text
        cells = [row[c].strip() if c < len(row) else "" for row in data_tokens]
        if any(cells):  # an entirely blank column is padding, not data
            text_columns[col_headers[c]] = cells

    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_csv",
        "x_column_name": x_name,
        "x_column_unit": x_unit,
        "delimiter": delim,
        "all_column_names": col_headers,
    }
    if text_columns:
        metadata["text_columns"] = text_columns
    if comment_lines:
        metadata["comments"] = comment_lines
    if len(label_rows) >= 2:
        metadata["label_rows"] = label_rows
    if time_is_datetime:
        metadata.update({"time_is_datetime": True, "time_timezone": "UTC"})
    notes: list[str] = []
    if clock is not None:  # the wizard's `clock` conversion, same keys and notes
        metadata.update({"time_is_clock": True, "time_columns": {x_name: "clock"}})
        metadata["x_column_unit"] = tod.converted_unit(x_unit)
        notes += tod.time_notes(x_name, clock, True, "clock")
    dtc.describe_date_columns(date_cols, data_idx, labels, metadata, notes)
    cc.describe_clock_columns(clock_cols, data_idx, labels, units, metadata, notes)
    if promoted:
        notes.append(f"Column names read from the comment line '{promoted.lines[0]}'.")
    if header_unclear:  # say so: the rows were read conservatively
        notes.append(AMBIGUOUS_HEADER_NOTE.format(names=header_row + 1, units=units_row + 1))
    if comma_cols:
        # Named as the dataset shows them: the header with its unit split off.
        shown = [_extract_units(col_headers[c])[1] for c in comma_cols]
        decimal_meta, decimal_note = dc.decimal_metadata(shown)
        metadata.update(decimal_meta)
        notes.append(decimal_note)
    shown_all = [_extract_units(h)[1] or h for h in col_headers]
    notes.extend([*(e.note(shown_all) for e in dc_found), *us_notes, *comma_notes])
    if data_columns is None:  # text cells in a column judged numeric (X too): never silent
        x_num = [] if time_idx < 0 or time_promoted or time_is_datetime or clock else [time_idx]
        notes.extend(ck.dropped_text_notes(shown_all, matrix, data_tokens, [*x_num, *data_idx]))
    if time_promoted:
        if time_idx in categorical_idx:
            notes.append(text_x_note(col_headers[time_idx]))
        else:
            # D6: the column was blank (not merely non-numeric text), so it
            # was dropped as padding rather than promoted -- see the
            # `time_cells` guard above.
            notes.append(
                f"The first column ('{col_headers[time_idx]}') is blank, so rows are numbered "
                "1..N for the X axis and that column was left out."
            )
    other_categorical = [c for c in categorical_idx if not (time_promoted and c == time_idx)]
    if other_categorical:
        names = ", ".join(col_headers[c] for c in other_categorical)
        notes.append(f"Text column(s) imported as categorical channel(s): {names}.")
    if blank := blank_column_names(n_cols, used, col_headers, data_tokens, cut_headers):
        notes.append(blank_columns_note(blank))  # padding, but never dropped silently
    if text_columns:
        # Say so: they are not curves, and used to vanish without a word.
        text_names = ", ".join(f"'{n}'" for n in text_columns)
        notes.append(
            f"Text column{'s' if len(text_columns) > 1 else ''} {text_names} kept as text "
            "(shown in the worksheet, usable for labels and grouping), not plotted."
        )
    if single:
        notes.append(sc.single_column_note(col_headers[0]))
    if ragged := sc.ragged_note(raw_lines, data_start, delim):
        notes.append(ragged)
    if notes:
        metadata["notes"] = notes
    marker = find_marker(comment_lines)  # a converted Origin book's column roles
    if marker is not None:
        metadata["comments"] = [c for c in comment_lines if not c.startswith(MARKER.strip())]
        if not metadata["comments"]:
            del metadata["comments"]
        apply_marker(metadata, labels, marker)
    values_matrix = np.hstack([matrix[:, data_idx], cat_matrix])
    return DataStruct.create(
        time_vec,
        values_matrix,
        labels=labels,
        units=units,
        metadata=metadata,
        cat_levels=cat_levels or None,
    )
