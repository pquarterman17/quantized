"""refl1d output ``.dat`` parser (profile / refl / slabs / steps).

Port of MATLAB parser.importRefl1dDat. ``#``-prefixed header with optional
``key: value`` metadata lines and one column-name line ("z (A) rho (1e-6/A2)
..."); first column -> time, the rest -> values. A layer table (``*-slabs.dat``)
has no axis column: its rows are numbered and every column is kept as a value.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io._fortran_float import parse_float
from quantized.io._refl_columns import angstrom_unit, refl_fit_role_metadata
from quantized.io._row_width import modal_width
from quantized.io.base import read_head, read_text

__all__ = ["import_refl1d_dat", "is_refl1d_dat"]

_KV_RE = re.compile(r"^(\w[\w\s]*\w|\w+):\s*(.+)$")
_TOKEN_RE = re.compile(r"\S+(?:\s*\([^)]*\))?")


def _tokens(line: str) -> list[str]:
    """``_TOKEN_RE.findall(line)`` in linear time: after the last ``)`` no
    parenthesised part can close, so plain words are taken there instead of
    searching to the end of the line at each one."""
    cut = line.rfind(")") + 1
    while cut < len(line) and not line[cut].isspace():
        cut += 1
    return _TOKEN_RE.findall(line[:cut]) + line[cut:].split()


def _split_unit(token: str) -> tuple[str, str]:
    """``"name (unit)"`` as ``(name, unit)``; ``(token, "")`` when it is not
    that. The unit opens at the first ``(`` after any earlier ``)`` (a plain
    scan: the equivalent regex is quadratic)."""
    if token.endswith(")"):
        open_at = token.find("(", max(token.rfind(")", 0, -1) + 1, 1))
        if 0 < open_at < len(token) - 2:
            return token[:open_at].strip(), token[open_at + 1 : -1].strip()
    return token, ""


# Column-header signals, matched on word boundaries so a prose comment like
# "rhodium thermometer" or "quick readout" no longer false-positives (the bare
# substrings "rho"/"q"+"r" did — mis-routing PPMS files into this parser).
_RHO_RE = re.compile(r"\brho\b")
_Z_COL_RE = re.compile(r"\bz\s*\(")
_Q_COL_RE = re.compile(r"\bq\b")
_R_COL_RE = re.compile(r"\br\b")


def _names_axis(comment: str) -> bool:
    """Does this comment look like the column line of a refl1d export?"""
    low = comment.lower()
    if _RHO_RE.search(low) or _Z_COL_RE.search(low) or low.startswith("thickness"):
        return True
    return bool(_Q_COL_RE.search(low) and _R_COL_RE.search(low))


def is_refl1d_dat(path: Path) -> bool:
    """Sniff a ``.dat`` as refl1d output: a ``#``-comment column header naming a
    profile (``z``/``rho``) or reflectivity (``Q``/``R``) axis, and not a QD
    ``[Header]`` file. The column header may follow other ``#`` metadata lines
    (e.g. ``# intensity:`` / ``# background:`` in refl-fit exports), so scan every
    comment line rather than only the first non-empty one."""
    head = read_head(path, 512)
    if "[header]" in head.lower():
        return False
    for line in head.splitlines():
        stripped = line.strip()
        if not stripped.startswith("#"):
            continue
        low = stripped.lower()
        if (
            _RHO_RE.search(low)
            or _Z_COL_RE.search(low)
            or (_Q_COL_RE.search(low) and _R_COL_RE.search(low))
        ):
            return True
    return False


def import_refl1d_dat(filepath: str | Path) -> DataStruct:
    path = Path(filepath)
    lines = read_text(path).splitlines()

    header_meta: dict[str, Any] = {}
    comments: list[str] = []
    data_start = len(lines)
    for i, raw in enumerate(lines):
        stripped = raw.strip()
        if not stripped.startswith("#"):
            data_start = i
            break
        content = stripped[1:].strip()
        if not content:
            continue
        kv = _KV_RE.match(content)
        if kv:
            key, val = kv.group(1), kv.group(2)
            try:
                header_meta[key] = parse_float(val)
            except ValueError:
                header_meta[key] = val
        else:
            comments.append(content)

    rows: list[list[float]] = []
    for raw in lines[data_start:]:
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        try:
            rows.append([parse_float(t) for t in stripped.split()])
        except ValueError:
            continue
    if not rows:
        raise ValueError(f"no numeric data in {path.name}")
    width = modal_width(rows)
    # The column line is the comment naming one column per value; else the
    # last comment (a trailing remark used to relabel and truncate the table).
    # A comment naming a profile / reflectivity axis beats any prose remark.
    headers = [c for c in comments if _names_axis(c)] or comments
    named = [c for c in headers if len(_tokens(c)) == width]
    column_line = (named or headers or [""])[-1]

    labels_all: list[str] = []
    units_all: list[str] = []
    for tok in _tokens(column_line):
        label, unit = _split_unit(tok.strip())
        labels_all.append(label)
        units_all.append(unit)

    # Data wider than the header names keeps its extra columns, unnamed.
    if labels_all and width > len(labels_all):
        units_all += [""] * (width - len(labels_all))
        labels_all += [f"Col{j + 1}" for j in range(len(labels_all), width)]
    # Pad/truncate ragged rows to the column count (header if known, else the
    # widest row), filling gaps with NaN — mirrors MATLAB textscan, which yields
    # NaN for missing fields rather than failing on a truncated/disk-cut file.
    target = len(labels_all) if labels_all else max(len(r) for r in rows)
    if any(len(r) != target for r in rows):
        rows = [(r + [float("nan")] * (target - len(r)))[:target] for r in rows]
    matrix = np.asarray(rows, dtype=float)
    n_cols = matrix.shape[1]
    if n_cols < 2:
        raise ValueError(
            f"refl1d .dat needs at least 2 columns (found {n_cols}) in {path.name}"
        )

    if not labels_all:
        labels_all = [f"Col{j + 1}" for j in range(n_cols)]
        units_all = [""] * n_cols

    if labels_all[0] == "thickness":
        # A layer table. Thickness is a property of a layer, not an axis: it
        # repeats and is not sorted, so curves against it mean nothing.
        labels_all, units_all = ["Layer", *labels_all], ["", *units_all]
        matrix = np.column_stack([np.arange(1.0, matrix.shape[0] + 1.0), matrix])
        n_cols += 1
        layer_table = {"default_trace": "Scatter"}
    else:
        layer_table = {}

    header_units = units_all
    units_all = [angstrom_unit(u) for u in units_all]
    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_refl1d_dat",
        "x_column_name": labels_all[0],
        "x_column_unit": units_all[0],
        "header_units": header_units,  # the header's ASCII; units_all spell Å
        **layer_table,
        **header_meta,
    }
    if labels_all[0] == "Q":
        # A reflectivity export (`*-refl.dat`): the same R + theory curves and
        # dR/dQ error roles as the NCNR `.datA` it mirrors.
        metadata.update(refl_fit_role_metadata(labels_all[1:n_cols]))
    else:
        # An SLD profile/steps/slabs export: plot the SLDs. theta (the magnetic
        # angle in degrees) and the slab interface width would swamp them.
        slds = [j for j, lab in enumerate(labels_all[1:n_cols]) if lab in ("rho", "irho", "rhoM")]
        if slds:
            metadata["default_value_channels"] = slds
    return DataStruct.create(
        matrix[:, 0],
        matrix[:, 1:],
        labels=labels_all[1:n_cols],
        units=units_all[1:n_cols],
        metadata=metadata,
    )
