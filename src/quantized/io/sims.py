"""SIMS depth-profile parser (.csv/.tsv/.xlsx). Port of parser.importSIMS.

Handles two layouts:
  * shared-depth — column 0 is the depth axis, columns 1.. are concentrations;
  * paired — each element has its own (depth, concentration) column pair.

A shared-depth table keeps its rows; a blank cell stays blank. Paired elements
with their own depths share one column of every measured depth (``_sims_grid``;
MATLAB resampled them onto an even grid, which lost the measured points).
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.heavy_import import heavy_imports
from quantized.io import _decimal_comma as dc
from quantized.io import _delimited_layout as layout
from quantized.io._sims_grid import detect_paired, paired_grid, paired_notes, shared_grid
from quantized.io._sims_header import (
    _BARE_UNIT_RE,
    _detect_depth_unit,
    _detect_time_axis,
    _is_cycle_axis,
    _numeric_score,
    _two_row_header,
    _unit_suffix,
)
from quantized.io.base import read_head, read_text
from quantized.sims_depths import OWN_DEPTHS_KEY

__all__ = ["import_sims", "is_sims_file", "is_sims_sheet"]

_COMMENT_CHARS = "#%"
_EXCEL_EXTS = {".xlsx", ".xls", ".xlsm", ".xlsb", ".ods"}

# SIMS exports share .csv/.tsv/.xlsx with generic tables, so detect them by a
# vendor banner ("SIMS", "Evans Analytical", "Drawn Curves") or, failing that,
# the structural fingerprint of a depth axis carrying concentration units.
_SIMS_WORD_RE = re.compile(r"\bsims\b", re.IGNORECASE)
_SIMS_PHRASE_MARKERS = ("evans analytical", "drawn curves", "secondary ion")


def _sims_signals(text: str) -> bool:
    if _SIMS_WORD_RE.search(text):
        return True
    low = text.lower()
    if any(m in low for m in _SIMS_PHRASE_MARKERS):
        return True
    return "depth" in low and ("atoms/cc" in low or "atoms/cm" in low)


def _excel_preview_text(path: Path, max_rows: int = 8, sheet: int = 0) -> str:
    """First few rows of ``sheet`` (default 0) flattened to a string (for content sniffing).
    Read through ``io/excel.read_sheet`` (owned handle, part and cell caps),
    stopping after ``max_rows`` so the sniffer stays cheap on a big sheet."""
    with heavy_imports("quantized.io.excel"):
        from quantized.io.excel import read_sheet

    _, grid = read_sheet(Path(path), sheet, max_rows=max_rows)
    return " ".join(str(v) for row in grid for v in row if v is not None)


def is_sims_file(path: Path) -> bool:
    """Content sniffer for ambiguous .csv/.tsv/.xlsx: True for a SIMS depth profile."""
    p = Path(path)
    try:
        if p.suffix.lower() in _EXCEL_EXTS:
            text = _excel_preview_text(p)
        else:
            text = read_head(p, 4096)
    except Exception:  # noqa: BLE001 — a sniffer must never raise; unreadable -> not SIMS
        return False
    return _sims_signals(text)


def is_sims_sheet(path: Path, sheet: int) -> bool:
    """``is_sims_file`` for one worksheet of a workbook (``io/excel_sheets.py``)."""
    try:
        return _sims_signals(_excel_preview_text(Path(path), sheet=sheet))
    except Exception:  # noqa: BLE001 — a sniffer must never raise; unreadable -> not SIMS
        return False


def _read_raw_lines(text: str) -> list[str]:
    out: list[str] = []
    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped or stripped[0] in _COMMENT_CHARS:
            continue
        out.append(stripped)
    return out


def _detect_layout(tokens: Sequence[Sequence[str]]) -> tuple[int, int]:
    """0-based (header_row, data_start); header walks back past blank rows.

    SIMS-specific twin of ``_delimited_layout._detect_layout``, not a
    byte-for-byte duplicate: this format has no units row (units live in
    the header cells themselves, see ``_clean_element_names``) so there is
    no 3rd return value to detect, and an Excel-sourced sheet (unlike a
    text file, whose blank raw lines are already dropped by
    `_read_raw_lines`) can carry a genuinely blank row between the vendor
    preamble and the header -- the walk-back below skips past it, which
    the shared version's single-row look-back does not do.
    """
    scores = [_numeric_score(r) for r in tokens]
    first_data = next((i for i, s in enumerate(scores) if s > 0.5), 0)
    header_row = -1
    if first_data > 0:
        cand = first_data - 1
        while cand >= 0:
            if any(t.strip() for t in tokens[cand]) and scores[cand] < 0.5:
                break
            cand -= 1
        header_row = cand
    return header_row, first_data


_CONC_RE = re.compile(r"^\s*(?:conc(?:entration)?)\s+", re.IGNORECASE)
_MASS_PREFIX_RE = re.compile(r"^\d+([A-Z][a-z]?)")
_MASS_LAST_RE = re.compile(r"^([A-Z][a-z]?)(\d{2,3})$")  # As75: the same species as 75As
_MASS_TRAIL_RE = re.compile(r"^([A-Z][a-z]?)\d+[+\-]?$")


def _clean_element_names(headers: Sequence[str]) -> tuple[list[str], list[str]]:
    names: list[str] = []
    units: list[str] = []
    full: list[str] = []  # each name with its mass number still on
    for header in headers:
        h = header.strip()
        bare = _BARE_UNIT_RE.match(h)
        if bare:
            names.append("")
            full.append("")
            units.append(bare.group(1).strip())
            continue
        unit = ""
        suffix = _unit_suffix(h)
        if suffix:
            h, unit = suffix[0].strip(), suffix[1].strip()
        h = _CONC_RE.sub("", h)
        full.append(h.rstrip("+-"))
        mass_prefix = _MASS_PREFIX_RE.match(h)
        if mass_prefix:
            h = mass_prefix.group(1)
        mass_trail = _MASS_TRAIL_RE.match(h)
        if mass_trail:
            h = mass_trail.group(1)
        h = h.rstrip("+-")
        names.append(h)
        units.append(unit)
    # Two isotopes of one element (10B, 11B) must stay tellable apart: where dropping the
    # mass number would give two different species one name, it stays. One isotope in two
    # columns (counts and concentration) is one species: its name does not change.
    species: dict[str, set[str]] = {}
    for n, f in zip(names, full, strict=True):
        species.setdefault(n, set()).add(_MASS_LAST_RE.sub(r"\2\1", f))
    names = [f if n and len(species[n]) > 1 else n for n, f in zip(names, full, strict=True)]
    return names, units


def _clean_vendor_element(raw: str) -> str:
    name = re.sub(r"-+>$", "", raw).strip()
    if name and name.isalpha():
        name = name[0].upper() + name[1:].lower()
    return name


def _read_text_tokens(path: Path) -> tuple[list[list[str]], bool]:
    """Token rows, and whether decimal-comma numbers may need reading.

    The delimiter is voted on the rows after the vendor banner (the second
    half of the file): a ``;`` export's banner line has no ``;`` in it and
    used to hand the vote to ``,``, splitting every ``0,5`` in two.
    """
    raw_lines = _read_raw_lines(read_text(path))
    if not raw_lines:
        raise ValueError(f"file empty or only comments: {path.name}")
    delim = layout._detect_delimiter(raw_lines[len(raw_lines) // 2 :])
    comma = dc.uses_decimal_path("auto", delim, any("," in ln for ln in raw_lines))
    return [layout.split_row(line, delim) for line in raw_lines], comma


def _read_excel_tokens(path: Path, sheet: int | str) -> list[list[str]]:
    with heavy_imports("quantized.io.excel"):
        from quantized.io.excel import read_sheet

    # The shared bounded reader (owned handle, part and cell caps). It trims
    # each row's trailing blanks; pad back to a rectangle (rows x widest row,
    # within its cap), the shape the delimited layout detection expects.
    _, grid = read_sheet(Path(path), sheet)
    width = max((len(r) for r in grid), default=0)
    tokens: list[list[str]] = []
    for row in (r + [None] * (width - len(r)) for r in grid):
        cells: list[str] = []
        for v in row:
            if isinstance(v, str):
                cells.append(v)
            elif isinstance(v, bool) or v is None:
                cells.append("")
            elif isinstance(v, (int, float)):
                cells.append(f"{v:.15g}")
            else:
                cells.append(str(v))
        tokens.append(cells)
    return tokens


def import_sims(
    filepath: str | Path,
    *,
    depth_unit: str = "auto",
    sheet: int | str = 0,
) -> DataStruct:
    """Import a SIMS depth profile (paired or shared-depth layout)."""
    path = Path(filepath)
    is_excel = path.suffix.lower() in {".xlsx", ".xls", ".xlsm", ".xlsb", ".ods"}
    if is_excel:
        tokens, comma = _read_excel_tokens(path, sheet), False
    else:
        tokens, comma = _read_text_tokens(path)

    header_row, data_start = _detect_layout(dc.layout_rows(tokens) if comma else tokens)
    data_rows = tokens[data_start:]
    n_data_cols = max(len(r) for r in data_rows)
    if header_row >= 0:
        col_headers = [c.strip() for c in tokens[header_row]]
    else:
        col_headers = []
    if len(col_headers) < n_data_cols:
        col_headers += [f"Col{k + 1}" for k in range(len(col_headers), n_data_cols)]
    elif len(col_headers) > n_data_cols:
        col_headers = col_headers[:n_data_cols]
    col_headers = [h if h.strip() else f"Col{k + 1}" for k, h in enumerate(col_headers)]
    merged = _two_row_header(tokens, header_row)
    if merged is not None:
        merged = (merged + [""] * n_data_cols)[:n_data_cols]
        merged = [h if h.strip() else col_headers[k] for k, h in enumerate(merged)]

    header_meta: list[str] = []
    if header_row > 0:
        header_meta = [" ".join(t.strip() for t in tokens[mi]) for mi in range(header_row)]

    n_cols = len(col_headers)
    matrix = np.full((len(data_rows), n_cols), np.nan)
    for r, row in enumerate(data_rows):
        for c in range(min(len(row), n_cols)):
            matrix[r, c] = layout._to_float(row[c])
    if comma:  # ';'-delimited "0,5" cells, read column by column (fails closed)
        dc.resolve_decimal_columns(path.name, col_headers, matrix, data_rows, decimal="auto")

    empty_mask = np.all(np.isnan(matrix), axis=0)
    matrix = matrix[:, ~empty_mask]
    col_headers = [h for h, drop in zip(col_headers, empty_mask, strict=True) if not drop]
    n_cols = matrix.shape[1]
    if n_cols < 2:
        raise ValueError(f"need >=2 non-empty columns in {path.name}")

    is_paired = detect_paired(matrix, col_headers)
    if merged is not None and not is_paired:
        # Shared layout under a names + units header pair (paired files keep
        # their established bare-units-row recovery, _recover_paired_names).
        col_headers = [h for h, drop in zip(merged, empty_mask, strict=True) if not drop]
    depths: list[np.ndarray] = []
    concs: list[np.ndarray] = []
    elem_headers: list[str] = []
    if is_paired:
        for p in range(n_cols // 2):
            d_col, c_col = matrix[:, 2 * p], matrix[:, 2 * p + 1]
            valid = ~np.isnan(d_col) & ~np.isnan(c_col)
            depths.append(d_col[valid])
            concs.append(c_col[valid])
            elem_headers.append(col_headers[2 * p + 1])
    else:
        elem_headers = list(col_headers[1:])

    elem_names, conc_units = _clean_element_names(elem_headers)
    if is_paired and any(not n for n in elem_names) and header_row > 0:
        _recover_paired_names(elem_names, tokens, header_row, empty_mask)

    notes: list[str] = []
    interpolated = False
    if is_paired:
        depth, values, interpolated, dropped = paired_grid(depths, concs)
        notes = paired_notes(depth.size, interpolated, dropped)
    else:
        depth, values = shared_grid(matrix[:, 0], matrix[:, 1:])
    if depth_unit != "auto":
        resolved_unit = depth_unit
    else:
        resolved_unit = _detect_depth_unit(col_headers, header_meta)

    x_name = "Depth"
    time_axis = _detect_time_axis(col_headers[0]) if depth_unit == "auto" else None
    if time_axis is not None:
        # A raw sputter-TIME profile (P2.3): never label its x as a depth in nm.
        x_name, resolved_unit = "Time", time_axis
    elif depth_unit == "auto" and _is_cycle_axis(col_headers[0]):
        x_name, resolved_unit = "Cycle", ""

    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_sims",
        "x_column_name": x_name,
        "x_column_unit": resolved_unit,
        "is_paired_layout": is_paired,
    }
    if notes:
        metadata["notes"] = notes
    if interpolated and len(set(elem_names)) == len(elem_names):
        metadata[OWN_DEPTHS_KEY] = {
            n: np.unique(d).tolist() for n, d in zip(elem_names, depths, strict=True)
        }
    return DataStruct.create(
        depth, values, labels=elem_names, units=conc_units, metadata=metadata
    )


def _recover_paired_names(
    elem_names: list[str],
    tokens: Sequence[Sequence[str]],
    header_row: int,
    empty_mask: np.ndarray,
) -> None:
    n_e = len(elem_names)
    width = empty_mask.size
    for mi in range(header_row - 1, -1, -1):
        row = list(tokens[mi])
        row = (row + [""] * width)[:width]
        parts = [cell for cell, drop in zip(row, empty_mask, strict=True) if not drop]
        parts = (parts + [""] * (2 * n_e))[: 2 * n_e]
        odd = [p.strip() for p in parts[0::2]]
        even = [p.strip() for p in parts[1::2]]
        n_even_blank = sum(1 for p in even if not p)
        n_odd_text = sum(1 for p in odd if p and not layout._is_numeric(p))
        if n_even_blank >= n_e // 2 and n_odd_text >= n_e // 2:
            for p in range(n_e):
                if not elem_names[p] and odd[p]:
                    elem_names[p] = _clean_vendor_element(odd[p])
            return
