"""SIMS header reading: row scoring, the x-axis name/unit, a names + units pair.

Split out of :mod:`quantized.io.sims` (module ceiling). Pure: strings in,
strings/floats out.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from quantized.io import _delimited_layout as layout
from quantized.io.base import split_trailing_unit
from quantized.time_units import TIME_UNIT_CANON

_BARE_UNIT_RE = re.compile(r"^\(([^)]+)\)$")


def _unit_suffix(header: str) -> tuple[str, str] | None:
    """``(name, unit)`` of a ``name (unit)`` or ``name [unit]`` header."""
    return split_trailing_unit(header) or split_trailing_unit(header, "[", "]")



def _numeric_score(row: Sequence[str]) -> float:
    """Fraction of ``row``'s cells that are numeric -- SIMS-specific twin of
    ``_delimited_layout._numeric_score``, not a byte-for-byte duplicate:

    * shares the D5 fix (``_is_numeric_like``, so a "nan" cell counts as
      numeric rather than silently mis-scoring the row it's in -- the same
      class of bug, now fixed here too);
    * but deliberately does NOT also try ``_datetime_epoch`` the way the
      shared version does. A SIMS vendor preamble routinely carries a bare
      date line (``"03/18/2026"``, see ``tests/fixtures/sims_barrier.csv``)
      several rows above the real header; scoring that single-cell row as
      100% "numeric" via datetime detection would make `_detect_layout`
      mistake the preamble for the data region. Delimited lab-instrument
      exports legitimately have date/time X columns and want that credit;
      a depth-profile preamble never should.
    """
    if not row:
        return 0.0
    return sum(1 for t in row if layout._is_numeric_like(t.strip())) / len(row)


# Whole words only: a bare substring test read the "um" in a vendor banner's
# "Num of Cycles" line as micrometres, labelling an nm profile 1000x off.
_UM_RE = re.compile(r"(?<![a-z])(?:um|µm|μm|microns?|micromet(?:er|re)s?)(?![a-z])")
_NM_RE = re.compile(r"(?<![a-z])(?:nm|nanomet(?:er|re)s?)(?![a-z])")


def _length_unit_in(text: str) -> str | None:
    low = text.lower()
    if _UM_RE.search(low):
        return "um"
    if _NM_RE.search(low):
        return "nm"
    if "angstrom" in low or "Å" in text:
        return "A"
    return None


# Units only trusted inside the depth column's own "( )" / "[ ]": a bare "A"
# elsewhere in a header is not a length.
_DEPTH_HEADER_UNITS = {"a": "A", "ang": "A", "angs": "A", "å": "A", "mm": "mm", "cm": "cm"}
_DEPTH_HEADER_UNITS |= {"m": "m", "pm": "pm"}
#: A banner line about the size of something (raster, spot, crater, "250 x 250 um"):
#: its length unit says nothing about the depth column.
_SIZE_LINE_RE = re.compile(
    r"\b(?:raster(?:ed|ing)?|area|region|spot|beam|aperture|diameter|field|crater|size)\b"
    r"|\d\s*(?:(?:um|µm|μm|nm)\s*)?(?:[x×]|by)\s*\d+\s*(?:um|µm|μm|nm)\b",
    re.IGNORECASE,
)
#: A statement of the depth's own unit, or a line that opens with the table's or the x
#: axis's unit ("Units: um, area 60 %"; not "Raster 250, units: um"): kept even from such
#: a line.
_DEPTH_UNIT_RE = re.compile(
    r"(?:^\s*(?:(?:x[\s-]?)?axis(?:\s+units?)?|x(?:\s+units?)?|units?|profile)|\bdepths?"
    # "Depth measured in microns", but not "Depth of crater in um"
    r"(?:(?:\s+(?!(?:of|and|or|raster|area|region|spot|beam|crater|size)\b)[a-z]+){1,3}(?=\s+in\b))?)"
    r"(?:\s+(?:scale|axis|units?|values?|step(?:\s+size)?))?"
    r"(?:\s*(?:[-:=,/(\[]|\b(?:is|are|in)\b))*\s*"
    r"(?:um|µm|μm|nm|microns?|Å|angstroms?|micromet(?:er|re)s?|nanomet(?:er|re)s?)(?![a-z])",
    re.IGNORECASE,
)


def _unit_words(line: str) -> str:
    """What of a banner line may name the depth unit."""
    words = re.sub(r"(?<=[a-z])(?=[A-Z][a-z])|_", " ", line)  # RasterSize, Raster_Size
    if not _SIZE_LINE_RE.search(words):
        return line
    return " ".join(m.group(0) for m in _DEPTH_UNIT_RE.finditer(line))


def _depth_header_unit(x_header: str) -> str | None:
    m = _unit_suffix(x_header.strip())
    if m is None or "depth" not in m[0].lower():
        return None
    return _DEPTH_HEADER_UNITS.get(m[1].strip().lower())


def _detect_depth_unit(col_headers: Sequence[str], header_meta: Sequence[str]) -> str:
    """The column headers' own unit wins over a word in the vendor banner."""
    own = _depth_header_unit(col_headers[0]) if col_headers else None
    if own is not None:
        return own
    banner = " ".join(_unit_words(line) for line in header_meta)
    for text in (" ".join(col_headers), banner):
        unit = _length_unit_in(text)
        if unit is not None:
            return unit
    return "nm"


_UNIT_WORDS = {"counts", "cps", "c/s", "arb", "a.u.", "au", "nm", "um", "s", "sec", "min"}


def _is_unit_cell(cell: str) -> bool:
    c = cell.strip()
    return bool(_BARE_UNIT_RE.match(c)) or "/" in c or "%" in c or c.lower() in _UNIT_WORDS


def _two_row_header(tokens: Sequence[Sequence[str]], header_row: int) -> list[str] | None:
    """Merge a names row and the units row under it into ``"name (unit)"`` cells.

    Raw-count exports put species on one row and ``counts/sec`` (or ``(nm)``)
    on the next; the units row alone then stood in for the names. ``None`` when
    the header row is not a units-only row under a multi-cell names row.
    """
    if header_row < 1:
        return None
    units, names = list(tokens[header_row]), list(tokens[header_row - 1])
    filled = [u for u in units if u.strip()]
    if not filled or not all(_is_unit_cell(u) for u in filled):
        return None
    if sum(1 for n in names if n.strip()) < max(2, len(filled)) or _numeric_score(names) >= 0.5:
        return None
    names = (names + [""] * len(units))[: len(units)]
    out: list[str] = []
    for name, unit in zip(names, units, strict=True):
        bare = _BARE_UNIT_RE.match(unit.strip())
        u = bare.group(1).strip() if bare else unit.strip()
        n = name.strip()
        out.append(f"{n} ({u})" if n and u else n or unit.strip())
    return out


#: A cycle-count x axis ("Cycle", "Cycles", "Cycle #"): never a depth.
_CYCLE_NAME_RE = re.compile(r"^\s*cycles?(?:\s*(?:no\.?|number|#))?\s*$", re.IGNORECASE)


def _is_cycle_axis(x_header: str) -> bool:
    m = _unit_suffix(x_header.strip())
    return bool(_CYCLE_NAME_RE.match(m[0] if m else x_header))


#: The header NAME (with any unit stripped) must be time-like -- "time",
#: bare "t", or "sputter time" (any amount of whitespace), case-insensitive.
#: Without this, any first header ending in a recognized time unit's
#: parenthesized/bracketed spelling -- "Cycle (s)", "Scan(s)" -- was read as
#: a raw sputter-TIME axis just because "(s)" parses as seconds; a depth
#: profile whose header happens to end in "(s)" for an unrelated reason (a
#: cycle count, a scan number) must NOT be mislabelled "Time".
_TIME_NAME_RE = re.compile(r"^\s*(?:t|time|sputter\s+time)\s*$", re.IGNORECASE)


def _detect_time_axis(x_header: str) -> str | None:
    """The x axis's time unit when its header names sputter TIME, else None.

    Not in MATLAB's ``importSIMS`` (which only reads depth-axis profiles and
    labels any x "Depth" in nm): a quantized extension so a raw time-axis
    export reaches depth calibration labelled as what it is. ``"Time (s)"`` /
    ``"Sputter time [min]"`` / ``"t (s)"`` give their unit; a bare ``"Time"``
    gives ``""`` (unit unknown -- calibration then asks for it rather than
    guessing seconds). The header NAME itself must be time-like -- a unit
    alone is not enough, so ``"Cycle (s)"`` or ``"Scan(s)"`` are never
    mistaken for a time axis just because seconds happens to parse.
    """
    h = x_header.strip()
    unit = ""
    m = _unit_suffix(h)
    if m:
        h, unit = m[0].strip(), m[1].strip()
    if not _TIME_NAME_RE.match(h):
        return None
    if not unit:
        return ""
    return TIME_UNIT_CANON.get(unit.lower())
