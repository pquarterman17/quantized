"""Delimited-file parsing internals shared by the Import Wizard's preview and
its final parse (:mod:`quantized.io.import_preview`).

Split out of that module (P1.6): it had reached its 500-line ceiling, and two
stacked slices in a row bought room by deleting explanatory comments and
folding imports — shaving the reasoning a reader needs in order to keep a
line count, which is the opposite of what the ceiling is for. These are the
low-level pieces (delimiter resolution, tokenization, the resolved
names/units/roles/label-override views over a parsed file). Preamble-comment
retention and its structured `key: value` parse live in
:mod:`quantized.io.import_metadata` instead -- a merge of this split with a
sibling P1.6 slice that had already carved that concern out on its own, so
there is exactly one implementation rather than two. The module this all
came from keeps the public shape (`ImportSettings`, `guess_settings`,
`preview_import`, `parse_import`).

Pure, like everything under `io/`: no fastapi/pydantic/starlette, no I/O of
its own — callers hand in text.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

import numpy as np

from quantized.io import _column_kind as ck
from quantized.io import _decimal_comma as dc
from quantized.io import _delimited_layout as layout
from quantized.io import _quoted_numbers as qn
from quantized.io import _time_of_day as tod
from quantized.io._comment_header import comment_header
from quantized.io._date_column import date_column_epochs
from quantized.io._delimiter_vote import (
    _COMMA_NUMBER_RE,
    COMMENT_CHARS,
    data_section_start,
    vote_lines,
)
from quantized.io._origin_ascii_header import origin_ascii_rows
from quantized.io._text_header import first_row_is_text_header
from quantized.io._text_lines import normalize_pipe_line
from quantized.io._us_grouped import ungroup_us_columns
from quantized.io.delimited import _extract_units, _split_lines

if TYPE_CHECKING:  # ImportSettings lives in import_preview, which imports THIS
    from quantized.io.import_preview import ImportSettings

#: The roles a column can carry (mirrored by `import_preview.DATA_ROLES`,
#: which re-exports this as the public name).
DATA_ROLES = ("x", "y", "error", "label", "ignore", "categorical")

# Preamble/metadata concerns (the comment-line cap, header-field parsing)
# live in `import_metadata` -- see `MAX_PREAMBLE_COMMENTS` there for the
# cap rationale; this module owns only tokenization and the resolved
# names/units/roles/label-override views.

# friendly delimiter aliases -> how to split
_NAMED_DELIMS = {"auto": "auto", "comma": ",", "tab": "\t", "\\t": "\t",
                 "semicolon": ";", "pipe": "|", "space": " ", "whitespace": " "}

@dataclass
class _Parsed:
    lines: list[str]
    delim: str
    names: list[str]
    units: list[str]
    roles: list[str]
    matrix: np.ndarray  # (n_rows, n_cols) float
    data_start: int
    # Raw string cells per data row (n_rows entries, each up to n_cols wide),
    # BEFORE `_to_float` conversion -- the P1.4 "label"/"categorical" roles
    # need the original text, which the numeric `matrix` has already erased.
    data_tokens: list[list[str]]
    # Every line, delimiter-split (P1.6: label_line lookup + preamble capture
    # both need lines ABOVE data_start, which `data_tokens` excludes).
    all_tokens: list[list[str]]
    # Raw column indices read with a decimal comma (`_decimal_comma`).
    decimal_columns: list[int] = field(default_factory=list)
    # Worksheet audit #21: decimal-comma cells left NaN in a point-decimal
    # column, one sentence per column (`_decimal_comma.stray_comma_notes`).
    decimal_notes: list[str] = field(default_factory=list)
    # Ambiguous columns read as decimal comma on the file's evidence; the
    # note is written once the dataset's column names are known.
    decimal_evidence: list[dc.FileEvidence] = field(default_factory=list)
    # Time-only columns (`_time_of_day`): each raw column's kind ("clock" /
    # "duration" / None) and the format applied ("text" unless converted).
    time_kinds: list[str | None] = field(default_factory=list)
    time_formats: list[str] = field(default_factory=list)


def _split(line: str, delim: str) -> list[str]:
    """Tokenize one line exactly as ``import_csv`` does (`layout.split_row`):
    a quoted cell is one cell with its quotes removed, so the wizard and the
    direct import agree on quoted files. A whitespace delimiter splits on
    runs; other delimiters keep a line's leading empty cells (no strip)."""
    if delim == "|":  # outer pipes of a Markdown/ASCII table are not cells
        line = normalize_pipe_line(line)
    if delim in (" ", "whitespace"):
        return layout.split_row(line.strip(), " ") or [""]
    return layout.split_row(line, delim)


def _effective_ncols(rows: list[list[str]]) -> int:
    """Column count ignoring trailing empty tokens (a trailing-delimiter row
    like ``"1,2,"`` is 2 columns, not 3), while preserving empty *interior*
    cells (``"1,,3"`` stays 3). Mirrors ``import_csv``'s trailing-column guard.
    """
    best = 0
    for row in rows:
        # Only a cell past the widest so far can raise it: look from the end.
        for k in range(len(row) - 1, best - 1, -1):
            if row[k].strip():
                best = k + 1
                break
    return best


def _scoring_rows(text: str, tokens: list[list[str]], delim: str) -> Sequence[Sequence[str]]:
    """The rows `guess_settings` scores: comma numbers count as numbers
    (`decimal="auto"`), so a European file's header is not taken for data."""
    if dc.uses_decimal_path("auto", delim, "," in text):
        return dc.layout_rows(tokens)
    if delim == "," and '"' in text:  # quoted grouped numbers (`_quoted_numbers`)
        return qn.scoring_rows(tokens)
    return tokens


def _uncommented(lines: list[str], index: int | None) -> int | None:
    """``index`` unless it points at a comment line (`delimited._split_lines`):
    the wizard never takes one for a header or units row; import drops them."""
    if index is None or not _split_lines(lines[index])[1]:
        return index
    return None


def _resolve_delim(lines: list[str], setting: str) -> str:
    d = _NAMED_DELIMS.get(setting.lower(), setting)
    if d != "auto":
        return d
    # The same sample direct import votes on (blank and comment lines
    # skipped, NOT stripped -- `vote_lines`), so the wizard and `import_csv`
    # pick one delimiter.
    sample = vote_lines("\n".join(lines))
    return layout._detect_delimiter(sample) if sample else ","


def _resolve_names(tokens: list[list[str]], header_line: int | None, n_cols: int) -> list[str]:
    if header_line is not None and 0 <= header_line < len(tokens):
        raw = [c.strip() for c in tokens[header_line]]
    else:
        raw = []
    names = [raw[k] if k < len(raw) and raw[k] else f"Col{k + 1}" for k in range(n_cols)]
    return names


def _numberish(cell: str) -> bool:
    return bool(
        layout._is_data_cell(cell)
        or _COMMA_NUMBER_RE.match(cell)
        or qn.grouped_value(cell) is not None
    )


def _guess_roles(
    data_rows: list[list[str]], n_cols: int, numeric: frozenset[int] = frozenset()
) -> list[str]:
    """Default role per column: a TEXT column -- by direct import's own rule,
    shared through `_column_kind.numeric_column` so the two never disagree
    (a "NaN" is number-like, a missing token is not filled) -- is ``label``,
    kept as a text column like direct import keeps it, never a NaN-filled
    ``y``; the first numeric column is ``x``, the rest ``y``. A file with no
    numeric column keeps the plain ``x, y, …`` start. A ``numeric`` column
    (a time-only column read as numbers, `_time_of_day`) counts as numeric."""
    sample = data_rows[:64]
    text: list[bool] = []
    for c in range(n_cols):
        if c in numeric:
            text.append(False)
            continue
        cells = [r[c].strip() for r in sample if c < len(r)]
        # A comma number is a number too: a decimal comma ("2,5", converted by
        # `_decimal_comma`) or a quoted grouped one ("1,234.5", `_quoted_numbers`).
        n_real, n_like, n_filled = ck.column_counts(cells, _numberish)
        text.append(n_filled > 0 and not ck.numeric_column(n_real, n_like, n_filled, len(sample)))
    if all(text):
        return ["x"] + ["y"] * (n_cols - 1) if n_cols else []
    first_numeric = text.index(False)
    return ["label" if t else ("x" if c == first_numeric else "y") for c, t in enumerate(text)]


def _guess_layout(
    text: str,
) -> tuple[int | None, int | None, int, list[str], list[str], list[str | None] | None]:
    """``guess_settings``' layout guess: (header_line, units_line,
    data_start_line, column names, default roles, time formats) for ``text``
    under an auto delimiter. A time-only column is proposed as a number
    (`_time_of_day.DEFAULT_FORMAT`), so it takes a numeric role.

    Origin's own ASCII export (Long Name / Units / Comments above the data,
    `_origin_ascii_header`) is recognised first; otherwise a units row just
    above the data with a header above that, else a header directly above.
    """
    lines = text.removeprefix("\ufeff").splitlines()  # a BOM is not cell text
    delim = _resolve_delim(lines, "auto")
    tokens = [_split(ln, delim) for ln in lines]
    scored = _scoring_rows(text, tokens, delim)
    # Direct import's chunk-vectorised form of `_numeric_score` per row.
    scores = [
        s if ln.strip() else 0.0
        for s, ln in zip(layout._iter_row_scores(scored), lines, strict=True)
    ]
    # Below a `[DATA]` heading only (`data_section_start`): its key/value
    # preamble can score like data.
    section = data_section_start(lines)
    data_start = next((i for i, s in enumerate(scores) if i >= section and s > 0.5), None)
    # Leading data rows with an empty cell ("1<TAB>" in a 2-column paste)
    # score exactly 0.5; extend over them as direct import does
    # (`_walk_back_gappy_rows`), or the first row -- and the header above it
    # -- were lost.
    if data_start is None:
        # No numeric-majority row (as many text columns as numbers): the
        # header is LESS numeric than the data under it -- direct import's
        # fallback (`_detect_layout`), so the two paths agree.
        data_start = next(
            (i for i, s in enumerate(scores) if i > section and s > scores[section] and s > 0),
            section,
        )
    else:
        data_start = max(layout._walk_back_gappy_rows(scored, data_start), section)

    header_line: int | None = None
    units_line: int | None = None
    all_text = data_start == section == 0 and not any(scores)
    if all_text and first_row_is_text_header(tokens, len(tokens)):
        data_start, header_line = 1, 0  # an all-text table: the word row on top is its header
    data_rows = [t for t in tokens[data_start:] if any(c.strip() for c in t)]
    n_cols = _effective_ncols(data_rows)
    origin = origin_ascii_rows(scored, data_start, n_cols)
    if origin is not None:
        header_line, units_line = origin.header, origin.units
    # a units row just above the data, and a header above that
    elif (
        data_start >= section + 2
        and scores[data_start - 1] < 0.5
        and layout._looks_like_units_row(tokens[data_start - 1], n_cols)
    ):
        units_line = data_start - 1
        header_line = data_start - 2 if scores[data_start - 2] < 0.5 else None
    elif data_start >= section + 1 and scores[data_start - 1] < 0.5:
        header_line = data_start - 1
    header_line, units_line = (_uncommented(lines, i) for i in (header_line, units_line))
    names = _resolve_names(tokens, header_line, n_cols)
    # A header written as a comment ("# Qz (1/A)  R"): direct import's rule
    # (`_comment_header`), offered as the column names -- the wizard still
    # never takes a comment line as its header row.
    if header_line is None and units_line is None and origin is None:
        above = lines[section:data_start]
        if all(not ln.strip() or ln.strip()[0] in COMMENT_CHARS for ln in above):
            promoted = comment_header(text, delim, n_cols)
            names = promoted.names_with_units() if promoted else names
    formats = tod.guess_time_formats(tod.time_column_kinds(data_rows, n_cols), data_rows)
    roles = _guess_roles(data_rows, n_cols, _numeric_time_columns(formats))
    return header_line, units_line, data_start, names, roles, formats


def _numeric_time_columns(formats: list[str | None] | list[str] | None) -> frozenset[int]:
    """The raw columns a numeric time format reads as numbers."""
    return frozenset(
        k for k, f in enumerate(formats or []) if f in tod.NUMERIC_TIME_FORMATS
    )


def _numeric_matrix(rows: list[list[str]], n_cols: int) -> np.ndarray:
    """``layout._to_float`` of every cell; NaN past a short row's end. A row of
    plain numbers converts whole, any other cell by cell."""
    matrix = np.full((len(rows), n_cols), np.nan, dtype=float)
    for i, row in enumerate(rows):
        cells = row[:n_cols]
        try:
            matrix[i, : len(cells)] = list(map(float, cells))
        except ValueError:
            matrix[i, : len(cells)] = [layout._to_float(c) for c in cells]
    return matrix


def _parse_core(text: str, settings: ImportSettings) -> _Parsed:
    lines = text.removeprefix("\ufeff").splitlines()  # a BOM is not cell text
    delim = _resolve_delim(lines, settings.delimiter)
    tokens = [_split(ln, delim) for ln in lines]
    ds = max(0, settings.data_start_line)
    data_tokens = [t for t in tokens[ds:] if any(c.strip() for c in t)]
    n_cols = _effective_ncols(data_tokens)
    if settings.column_names:
        names = [settings.column_names[k] if k < len(settings.column_names) else f"Col{k + 1}"
                 for k in range(n_cols)]
    else:
        names = _resolve_names(tokens, settings.header_line, n_cols)
    # split any "Name (unit)" embedded units out of the header names
    units = [""] * n_cols
    for k in range(n_cols):
        u, lbl = _extract_units(names[k])
        names[k], units[k] = lbl, u
    # an explicit units row overrides
    if settings.units_line is not None and 0 <= settings.units_line < len(tokens):
        urow = [c.strip().strip("()[]{}") for c in tokens[settings.units_line]]
        for k in range(min(n_cols, len(urow))):
            if urow[k]:
                units[k] = urow[k]
    # No roles given (a fresh file, or the wizard re-splitting under a new
    # delimiter): the same per-column default `guess_settings` offers, so a
    # text column stays a ``label`` instead of an all-NaN ``y``.
    # Time-only columns: the formats chosen, or -- on a fresh guess (no
    # roles) -- proposed; recorded roles without formats (a filter saved
    # before the option) keep today's text reading.
    time_kinds = tod.time_column_kinds(data_tokens, n_cols)
    chosen = settings.time_formats
    if chosen is None and not settings.roles:
        chosen = tod.guess_time_formats(time_kinds, data_tokens)
    time_formats = tod.resolve_formats(chosen, time_kinds)
    roles = (
        _resolve_roles(settings.roles, n_cols)
        if settings.roles
        else _guess_roles(data_tokens, n_cols, _numeric_time_columns(time_formats))
    )

    matrix = _numeric_matrix(data_tokens, n_cols)
    time_notes: list[str] = []
    for k, fmt in enumerate(time_formats):
        if fmt == "date":  # a date column: direct import's rule and parser (`_date_column`)
            epochs = date_column_epochs([r[k] if k < len(r) else None for r in data_tokens])
            if epochs is not None:
                matrix[:, k] = epochs
                time_notes.append(
                    f"Column '{names[k]}' was read as dates (UTC epoch seconds); "
                    "a date with slashes is read month first."
                )
        elif fmt != "text":
            kind = time_kinds[k] or "clock"
            cells = [r[k] if k < len(r) else "" for r in data_tokens]
            col = tod.convert_time_column(cells, fmt, kind, settings.unwrap_midnight)
            matrix[:, k] = col.values
            units[k] = tod.converted_unit(units[k])
            time_notes += tod.time_notes(names[k], col, settings.unwrap_midnight, kind)
    decimal = dc.check_decimal(settings.decimal, delim)
    comma_cols: list[int] = []
    notes: list[str] = []
    found: list[dc.FileEvidence] = []
    if dc.uses_decimal_path(decimal, delim, "," in text):
        if decimal == "auto":  # provable US thousands grouping (`_us_grouped`)
            notes = ungroup_us_columns(names, matrix, data_tokens)
        comma_cols = dc.resolve_decimal_columns(
            "this file", names, matrix, data_tokens, decimal=decimal, delim=delim, evidence=found
        )
        notes += dc.stray_comma_notes(names, matrix, data_tokens, converted=comma_cols)
    elif delim == "," and '"' in text:  # quoted grouped numbers (`_quoted_numbers`)
        notes = qn.ungroup_columns(names, matrix, data_tokens)
        notes += dc.stray_comma_notes(names, matrix, data_tokens, separator_choice=False)
    # Text cells read as NaN in a numeric column are named, as direct import does.
    numeric = [k for k in range(n_cols) if roles[k] in ("x", "y", "error")]
    # A date X column is read as dates by `parse_import`, so its text cells are
    # not "read as missing": say it was read as dates instead of a false NaN note.
    for k in [k for k in numeric if roles[k] == "x" and time_formats[k] == "text"]:
        if _date_epochs(matrix, data_tokens, k) is not None:
            numeric.remove(k)
            time_notes.append(
                f"Column '{names[k]}' was read as dates (UTC epoch seconds); "
                "a date with slashes is read month first."
            )
    notes += ck.dropped_text_notes(names, matrix, data_tokens, numeric) + time_notes
    return _Parsed(
        lines, delim, names, units, roles, matrix, ds, data_tokens, tokens, comma_cols, notes,
        found, time_kinds, time_formats,
    )


def _label_row_overrides(p: _Parsed, settings: ImportSettings, n_cols: int) -> list[str] | None:
    """P1.6: the `label_line` row's per-column cells, aligned to RAW COLUMN
    POSITION (0..n_cols-1) like `header_line`/`units_line` -- `None` when
    `label_line` isn't set or is out of range (no override, unchanged
    behavior).

    Review round P2-1: when `label_line` COINCIDES with `header_line` (or
    `units_line`), reuse the already `_extract_units`-split `p.names` (or
    `p.units`) rather than re-reading the raw token row -- the raw row still
    has an embedded "Name (unit)" suffix that `_extract_units` already
    stripped out of `p.names`, so reading it again would silently
    reintroduce the unit text into the label."""
    ll = settings.label_line
    if ll is None:
        return None
    if ll == settings.header_line:
        return list(p.names)
    if ll == settings.units_line:
        return list(p.units)
    if not (0 <= ll < len(p.all_tokens)):
        return None
    row = p.all_tokens[ll]
    return [row[k].strip() if k < len(row) else "" for k in range(n_cols)]


def _effective_names(p: _Parsed, label_overrides: list[str] | None, n_cols: int) -> list[str]:
    """P1-5 DEFECT 2: the name each column's DataStruct channel/label will
    ACTUALLY carry -- `label_overrides[k]` when set (P1.6 `label_line`),
    else the header-derived `p.names[k]` unchanged. This is the SAME rule
    `parse_import`'s local `label_for` applies; factored out here so
    `preview_import` can report it too (`columns[k].effective_name`)
    instead of only ever offering the raw header name, which a wizard
    classifying error-role suggestions against would otherwise be matching
    a name the final dataset never carries whenever `label_line` is set."""
    return [
        label_overrides[k] if label_overrides and label_overrides[k] else p.names[k]
        for k in range(n_cols)
    ]


def _decimal_names(p: _Parsed, effective_names: list[str]) -> list[str]:
    """The decimal-comma columns, named as the parsed dataset shows them: the
    x column keeps its header name (`x_column_name`); every other column
    carries its effective (label-row) name."""
    shown = _shown_names(p, effective_names)
    return [shown[k] for k in p.decimal_columns]


def _shown_names(p: _Parsed, effective_names: list[str]) -> list[str]:
    """Every column named as the parsed dataset shows it (`_decimal_names`)."""
    return [p.names[k] if p.roles[k] == "x" else effective_names[k] for k in range(len(p.names))]


def _decimal_fields(p: _Parsed, effective_names: list[str]) -> dict[str, object]:
    """The parsed dataset's decimal-comma metadata: the converted columns'
    keys + note, then one note per column whose stray decimal-comma cells
    were left NaN (worksheet audit #21 -- never a silent NaN). Empty when
    neither applies."""
    fields: dict[str, object] = {}
    notes: list[str] = []
    if p.decimal_columns:
        decimal_meta, decimal_note = dc.decimal_metadata(_decimal_names(p, effective_names))
        fields.update(decimal_meta)
        notes.append(decimal_note)
    notes.extend(e.note(_shown_names(p, effective_names)) for e in p.decimal_evidence)
    notes.extend(p.decimal_notes)
    if notes:
        fields["notes"] = notes
    return fields


def _resolve_roles(roles: list[str] | None, n_cols: int) -> list[str]:
    if not roles:
        return (["x"] + ["y"] * (n_cols - 1)) if n_cols else []
    out = [roles[k] if k < len(roles) and roles[k] in DATA_ROLES else "y" for k in range(n_cols)]
    return out


def _datetime_x(p: _Parsed, col: int) -> np.ndarray | None:
    """Column ``col`` as UTC epoch seconds when it is a timestamp column --
    direct import's rule (`delimited.import_csv`): under 10% numeric, and a
    date column by `_date_column` (blank cells are missing values). ``None``
    otherwise.

    The wizard read a date X column with ``float()`` alone, so a file that
    direct import showed against dates came through the wizard as an
    all-NaN X (worksheet audit #7)."""
    return _date_epochs(p.matrix, p.data_tokens, col)


def _date_epochs(matrix: np.ndarray, data_tokens: list[list[str]], col: int) -> np.ndarray | None:
    """`_datetime_x`'s rule on a bare matrix + tokens (usable before `_Parsed`)."""
    n_rows = matrix.shape[0]
    if np.count_nonzero(np.isfinite(matrix[:, col])) / max(n_rows, 1) >= 0.1:
        return None
    return date_column_epochs([r[col] if col < len(r) else None for r in data_tokens])
