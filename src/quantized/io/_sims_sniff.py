"""Is this .csv/.tsv/.txt/.xlsx a SIMS depth profile? (split from ``sims.py``).

A SIMS export shares its extensions with generic tables, so a WORD is never
enough ("SIMS pending" in a comment). The rule, on the file's first rows:

* a column-name row whose FIRST cell names the x axis (depth, sputter time or
  cycle), with numbers below it; and
* either a depth axis with concentration units (``atoms/cc``), or a vendor
  marker ("SIMS", "Evans Analytical", "Drawn Curves", "secondary ion") with
  species, ``CONC.`` or count-rate columns beside the axis.

Anything else goes to the next parser. Pure layer.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from pathlib import Path

from quantized.heavy_import import heavy_imports
from quantized.io import _delimited_layout as layout
from quantized.io._sims_header import _detect_time_axis, _is_cycle_axis, _unit_suffix
from quantized.io.base import read_head

__all__ = ["is_sims_file", "is_sims_sheet"]

_EXCEL_EXTS = {".xlsx", ".xls", ".xlsm", ".xlsb", ".ods"}
_HEAD_BYTES = 1 << 14
_HEAD_ROWS = 60

_MARKER_RE = re.compile(r"\bsims\b|evans analytical|drawn curves|secondary ion", re.IGNORECASE)
_DEPTH_RE = re.compile(r"(?<![a-z])depth", re.IGNORECASE)
#: A depth column named by its unit alone, under a species row.
_LENGTH_UNIT_RE = re.compile(r"^\s*\(\s*(?:nm|um|µm|μm|Å|A)\s*\)\s*$")
_CONC_UNIT_RE = re.compile(
    r"(?:atoms?|\bat)\s*[/.]\s*(?:cc\b|cm)|cm\s*(?:\^?\s*-\s*3|⁻³)", re.IGNORECASE
)
_COUNTS_RE = re.compile(r"\bcounts?\b|\bcps\b|\bc/s\b|^\s*conc", re.IGNORECASE)
_ELEMENT = (
    "(?:He|Li|Be|Ne|Na|Mg|Al|Si|Cl|Ar|Ca|Sc|Ti|Cr|Mn|Fe|Co|Ni|Cu|Zn|Ga|Ge|As|Se|Br|Kr|Rb|Sr|"
    "Zr|Nb|Mo|Tc|Ru|Rh|Pd|Ag|Cd|In|Sn|Sb|Te|Xe|Cs|Ba|La|Ce|Pr|Nd|Pm|Sm|Eu|Gd|Tb|Dy|Ho|Er|"
    "Tm|Yb|Lu|Hf|Ta|Re|Os|Ir|Pt|Au|Hg|Tl|Pb|Bi|Po|At|Rn|Fr|Ra|Ac|Th|Pa|U|Np|Pu|"
    "H|B|C|N|O|F|P|S|K|V|Y|I|W)"
)
#: "B", "11B", "As75", "Cs2", "SiN-", "Cu->".
_SPECIES_RE = re.compile(rf"^(?:\d{{0,3}}{_ELEMENT}\d{{0,3}}){{1,3}}[+\-]?(?:-+>)?$")


def _is_number(cell: str) -> bool:
    return layout._is_numeric_like(cell.strip().replace(",", "."))


def _is_species(cell: str) -> bool:
    text = cell.strip()
    suffix = _unit_suffix(text)
    name = suffix[0].strip() if suffix else text
    return bool(_SPECIES_RE.match(name) or _COUNTS_RE.search(text))


def _sims_structure(rows: Sequence[Sequence[str]], marker: bool) -> bool:
    numeric = [bool(r) and _is_number(r[0]) for r in rows]
    for i, row in enumerate(rows):
        if not row or numeric[i] or not any(numeric[i + 1 :]):
            continue
        first = row[0].strip().replace("_", " ")
        depth = bool(_DEPTH_RE.search(first) or _LENGTH_UNIT_RE.match(first))
        if not (depth or _detect_time_axis(first) is not None or _is_cycle_axis(first)):
            continue
        # The names row, a species row above it and units rows below it.
        near = [rows[j] for j in range(max(i - 1, 0), min(i + 3, len(rows))) if not numeric[j]]
        conc = any(_CONC_UNIT_RE.search(c) for r in near for c in r[1:])
        if depth and conc:
            return True
        if marker and (conc or any(_is_species(c) for r in near for c in r[1:])):
            return True
    return False


def _text_rows(path: Path) -> tuple[list[list[str]], bool]:
    head = read_head(path, _HEAD_BYTES)
    lines = [ln.strip() for ln in head.splitlines()]
    data = [ln for ln in lines if ln and ln[0] not in "#%"]
    marker = bool(_MARKER_RE.search(head[:4096]))
    if not data:
        return [], marker
    delim = layout._detect_delimiter(data[len(data) // 2 :])
    return [layout.split_row(ln, delim) for ln in data[:_HEAD_ROWS]], marker


def _excel_rows(path: Path, sheet: int) -> tuple[list[list[str]], bool]:
    """The first rows of ``sheet``, through the bounded ``io/excel.read_sheet``
    (owned handle, part and cell caps)."""
    with heavy_imports("quantized.io.excel"):
        from quantized.io.excel import read_sheet

    _, grid = read_sheet(path, sheet, max_rows=_HEAD_ROWS)
    rows = [["" if v is None else str(v) for v in row] for row in grid]
    marker = bool(_MARKER_RE.search(" ".join(c for r in rows for c in r)))
    return [r for r in rows if any(c.strip() for c in r)], marker


def is_sims_file(path: Path) -> bool:
    """Content sniffer for ambiguous extensions: True for a SIMS depth profile."""
    p = Path(path)
    try:
        excel = p.suffix.lower() in _EXCEL_EXTS
        return _sims_structure(*(_excel_rows(p, 0) if excel else _text_rows(p)))
    except Exception:  # noqa: BLE001 — a sniffer must never raise; unreadable -> not SIMS
        return False


def is_sims_sheet(path: Path, sheet: int) -> bool:
    """``is_sims_file`` for one worksheet of a workbook (``io/excel_sheets.py``)."""
    try:
        return _sims_structure(*_excel_rows(Path(path), sheet))
    except Exception:  # noqa: BLE001 — a sniffer must never raise; unreadable -> not SIMS
        return False
