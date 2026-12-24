"""Lake Shore VSM ``.csv``/``.dat`` parser. Port of MATLAB parser.importLakeShore.

Auto-detects the column-header row (first comma line with >50% non-numeric
fields), then defaults to Temperature (x) vs Moment (y).
"""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io._delimited_layout import _to_float
from quantized.io._fortran_float import parse_float
from quantized.io.base import NO_COLUMN, parse_col_header, read_head, read_text, resolve_column

__all__ = ["import_lake_shore", "is_lakeshore_file"]

_LS_SHORTHAND: dict[str, str] = {
    "temp": "Temperature",
    "temperature": "Temperature",
    "field": "Magnetic Field",
    "appliedfield": "Magnetic Field",
    "moment": "Moment",
}


def _is_nan_token(token: str) -> bool:
    try:
        parse_float(token)
        return False
    except ValueError:
        return True


def _data_follows(lines: Sequence[str], i: int) -> bool:
    """Is the next non-blank line a mostly-numeric row as wide as line ``i``?"""
    width = len(lines[i].strip().split(","))
    for raw in lines[i + 1 :]:
        if not raw.strip():
            continue
        parts = raw.strip().split(",")
        numeric = sum(1 for p in parts if not _is_nan_token(p.strip()))
        return len(parts) == width and numeric * 2 >= width
    return False


def _detect_header_row(lines: Sequence[str]) -> int:
    """The first line (of the first 100) with a comma and >50% non-numeric
    fields that has data right under it, else the first such line. A preamble
    line with commas ("Lake Shore 7400, VSM, run 2") is not the column row."""
    first = -1
    for i, raw in enumerate(lines[:100]):
        line = raw.strip()
        if not line or "," not in line:
            continue
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 2:
            continue
        text_count = sum(1 for p in parts if _is_nan_token(p))
        if text_count / len(parts) > 0.5:
            if _data_follows(lines, i):
                return i
            first = i if first < 0 else first
    return first


def import_lake_shore(
    filepath: str | Path,
    *,
    x_axis: str | int = "temp",
    y_axis: str | int | Sequence[str | int] = "moment",
) -> DataStruct:
    """Import a Lake Shore VSM file (Temperature vs Moment by default)."""
    path = Path(filepath)
    lines = read_text(path).splitlines()
    header_idx = _detect_header_row(lines)
    if header_idx < 0:
        raise ValueError(f"could not detect column-header row in {path.name}")

    raw_cols = [c.strip() for c in lines[header_idx].split(",")]
    n_cols = len(raw_cols)
    col_names: list[str] = []
    col_units: list[str] = []
    for cell in raw_cols:
        name, unit = parse_col_header(cell)
        col_names.append(name)
        col_units.append(unit)

    rows: list[list[float]] = []
    for raw in lines[header_idx + 1 :]:
        if not raw.strip():
            continue  # drop blank rows only (MATLAB parity)
        parts = raw.split(",")
        row = [float("nan")] * n_cols
        for c in range(min(len(parts), n_cols)):
            row[c] = _to_float(parts[c])
        rows.append(row)
    if not rows:
        raise ValueError(f"no data rows in {path.name}")
    matrix = np.asarray(rows, dtype=float)

    try:
        x_idx = resolve_column(x_axis, col_names, _LS_SHORTHAND, "x-axis")
    except KeyError as exc:  # e.g. a hysteresis loop has no Temperature column
        raise ValueError(f"{exc.args[0]} (in {path.name})") from exc
    if x_idx == NO_COLUMN:
        raise ValueError("x-axis column could not be resolved")
    if isinstance(y_axis, str) and y_axis.lower() == "all":
        y_idx = [c for c in range(n_cols) if c != x_idx]
    else:
        specs: list[str | int] = [y_axis] if isinstance(y_axis, (str, int)) else list(y_axis)
        # resolve_column raises KeyError for an unresolvable name and returns
        # NO_COLUMN (-1) for empty specs - the latter would silently index the
        # LAST column as the signal (latent while the parser was unregistered;
        # reachable via import_auto since MAIN #7). Normalize both to a clean
        # ValueError like every other unresolved-column path.
        y_idx = []
        unresolved: list[str] = []
        for spec in specs:
            try:
                idx = resolve_column(spec, col_names, _LS_SHORTHAND, "y-axis")
            except KeyError:
                unresolved.append(str(spec))
                continue
            if idx == NO_COLUMN:
                unresolved.append(str(spec))
            else:
                y_idx.append(idx)
        if unresolved:
            raise ValueError(
                "y-axis column(s) could not be resolved: " + ", ".join(unresolved)
            )
    if not y_idx:
        raise ValueError("no y-axis columns resolved")

    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_lake_shore",
        "x_column_name": col_names[x_idx],
        "x_column_unit": col_units[x_idx],
        "all_column_names": col_names,
        "all_column_units": col_units,
    }
    return DataStruct.create(
        matrix[:, x_idx],
        matrix[:, y_idx],
        labels=[col_names[i] for i in y_idx],
        units=[col_units[i] for i in y_idx],
        metadata=metadata,
    )


def is_lakeshore_file(path: Path) -> bool:
    """Content sniffer for ambiguous ``.csv``/``.dat``: True for a Lake Shore
    VSM export — the instrument writes a "Lake Shore" preamble line above the
    column-header row (see the module docstring). Tight on purpose: a generic
    CSV only matches if it self-identifies as Lake Shore in its first 2 KB.
    A sniffer must never raise; unreadable -> not Lake Shore."""
    try:
        text = read_head(path, 2048)
    except Exception:  # noqa: BLE001
        return False
    lower = text.lower()
    # Vendor marker must sit in the PREAMBLE (the instrument titles the file),
    # not merely appear anywhere - a generic CSV mentioning "Lake Shore" in a
    # comment or data column must NOT reroute away from import_csv. And the
    # header region must actually carry a resolvable instrument column.
    head_lines = [ln.strip().lower() for ln in lower.splitlines()[:3]]
    if not any("lake shore" in ln for ln in head_lines):
        return False
    return any(col in lower for col in ("temperature", "moment", "magnetic field"))
