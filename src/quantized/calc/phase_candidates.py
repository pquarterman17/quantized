"""Candidate reference patterns for the phase matcher (:mod:`quantized.calc.phase_match`).

Pure calc layer. Three sources, one shape. Nothing is invented; every line is
computed from a cell or supplied by the caller:

* BUILT-IN phases (:mod:`quantized.calc.phase_database`), all of them. A phase with a
  tabulated basis gets positions AND intensities from
  :func:`quantized.calc.powder_pattern.powder_lines` (``intensity_basis``
  ``"computed"``). A phase without one gets positions only: the R-3c conditions for
  the corundum-type phases, else its lattice centering (``absences == "lattice"``:
  glide/screw absences are not applied, so some listed lines may not exist);
* STRUCTURES (an imported CIF, symmetry already expanded): positions and intensities
  from the atoms, or positions only when the atoms are unavailable;
* stick PATTERNS supplied as lines. Lines given as 2theta are converted through d to
  the scan wavelength; without a ``wavelength`` the pattern is ASSUMED to share the
  scan's (flagged ``wavelength_assumed``).

A line is ``{"two_theta", "intensity", "label", "orders"}``; ``orders`` splits it by
plane family (see ``powder_lines``) for the single-orientation mode. A supplied stick
has one only when its label is a readable (hkl).
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from functools import lru_cache
from typing import Any

from quantized.calc.phase_database import phase_database
from quantized.calc.powder_pattern import (
    CENTERING_RULES,
    HklRule,
    element_symbol,
    hkl_label,
    powder_lines,
)
from quantized.calc.xrd_index import phase_absences

__all__ = [
    "MAX_PATTERNS",
    "MAX_PATTERN_LINES",
    "MAX_STRUCTURES",
    "MAX_STRUCTURE_ATOMS",
    "build_candidates",
    "d_to_two_theta",
    "formula_counts",
    "keep_elements",
    "two_theta_to_d",
]

MAX_PATTERNS = 500
MAX_PATTERN_LINES = 2_000
MAX_STRUCTURES = 50
MAX_STRUCTURE_ATOMS = 2_000
#: Computed lines weaker than this share of the strongest are left out entirely.
MIN_RELATIVE = 1e-4

Candidate = dict[str, Any]


def finite_positive(value: float, what: str) -> float:
    v = float(value)
    if not (math.isfinite(v) and v > 0):
        raise ValueError(f"{what} must be positive and finite")
    return v


def d_to_two_theta(d: float, wavelength: float) -> float:
    s = wavelength / (2.0 * d)
    if not 0 < s < 1:
        raise ValueError(f"d = {d:g} A has no reflection at wavelength {wavelength:g} A")
    return 2.0 * math.degrees(math.asin(s))


def two_theta_to_d(tt: float, wavelength: float) -> float | None:
    if not 0 < tt < 180:
        return None
    return wavelength / (2.0 * math.sin(math.radians(tt / 2.0)))


def _rule_r3c(h: Any, k: Any, ll: Any) -> Any:
    """ITA R-3c / R3c, hexagonal axes, obverse: the array form of xrd_index's rule."""
    glide = (h == 0) | (k == 0) | (h + k == 0)
    return ((-h + k + ll) % 3 == 0) & (~glide | (ll % 2 == 0))


@lru_cache(maxsize=8)
def _builtin(wavelength: float, lo: float, hi: float) -> tuple[tuple[Any, ...], tuple[Any, ...]]:
    """(candidates, skipped) for the whole database. Cached: treat rows as read-only."""
    cands: list[Candidate] = []
    skipped: list[dict[str, str]] = []
    for p in phase_database():
        absences = phase_absences(p)
        rule: HklRule | None = None
        if absences == "space group":
            rule = _rule_r3c
        elif absences == "lattice":
            rule = CENTERING_RULES[str(p["centering"])]
        try:
            lines = powder_lines(
                p, p["basis"], wavelength=wavelength, two_theta_min=lo, two_theta_max=hi,
                rule=rule, min_relative=MIN_RELATIVE,
            )  # fmt: skip
        except ValueError as exc:
            skipped.append({"name": str(p["name"]), "reason": str(exc)})
            continue
        if lines:
            cands.append(
                {
                    "name": p["name"],
                    "source": "builtin",
                    "formula": p["formula"],
                    "absences": absences,
                    "intensity_basis": "computed" if p["basis"] else "none",
                    "wavelength_assumed": False,
                    "lines": lines,
                }
            )
    return tuple(cands), tuple(skipped)


def _structure(item: Mapping[str, Any], wavelength: float, lo: float, hi: float) -> Candidate:
    name = str(item.get("name", "")).strip()
    cell = item.get("cell")
    if not name or not isinstance(cell, Mapping):
        raise ValueError("each structure needs a name and a cell")
    atoms = list(item.get("atoms") or [])
    if len(atoms) > MAX_STRUCTURE_ATOMS:
        raise ValueError(f"structure {name!r} has more than {MAX_STRUCTURE_ATOMS} atoms per cell")
    centering = str(item.get("centering") or "P").upper()
    if centering not in CENTERING_RULES:
        raise ValueError(f"structure {name!r}: unknown lattice centering {centering!r}")
    try:
        lines = powder_lines(
            cell, atoms, wavelength=wavelength, two_theta_min=lo, two_theta_max=hi,
            rule=None if atoms else CENTERING_RULES[centering], min_relative=MIN_RELATIVE,
        )  # fmt: skip
    except ValueError as exc:
        raise ValueError(f"structure {name!r}: {exc}") from exc
    return {
        "name": name,
        "source": "structure",
        "formula": str(item.get("formula") or ""),
        "absences": "structure factor" if atoms else "lattice",
        "intensity_basis": "computed" if atoms else "none",
        "wavelength_assumed": False,
        "lines": lines,
    }


def _parse_hkl(label: str) -> list[int] | None:
    """(hkl) of a stick label: '(200)', '2 0 0', '-1 1 1', '(0 0 12)'; None if unclear."""
    text = label.strip().strip("()[]{}").replace(",", " ").strip()
    tokens = text.split()
    if len(tokens) == 1:
        tokens = re.findall(r"-?\d", text) if re.fullmatch(r"(?:-?\d){3}", text) else []
    if len(tokens) != 3 or not all(re.fullmatch(r"-?\d{1,2}", t) for t in tokens):
        return None
    hkl = [int(t) for t in tokens]
    return hkl if any(hkl) else None


def _pattern(pat: Mapping[str, Any], wavelength: float) -> Candidate:
    name = str(pat.get("name", "")).strip()
    raw = pat.get("lines")
    if not name or not isinstance(raw, Sequence) or len(raw) == 0:
        raise ValueError("each pattern needs a name and at least one line")
    if len(raw) > MAX_PATTERN_LINES:
        raise ValueError(f"pattern {name!r} has more than {MAX_PATTERN_LINES} lines")
    pw = pat.get("wavelength")
    src_wl = wavelength if pw is None else finite_positive(pw, f"pattern {name!r} wavelength")
    out: list[dict[str, Any]] = []
    for ln in raw:
        if ("d" in ln) == ("two_theta" in ln):
            raise ValueError(f"pattern {name!r}: each line needs exactly one of d or two_theta")
        if "d" in ln:
            d = finite_positive(ln["d"], "d")
        else:
            t0 = float(ln["two_theta"])
            if not (math.isfinite(t0) and 0 < t0 < 180):
                raise ValueError(f"pattern {name!r}: two_theta must be between 0 and 180")
            d = src_wl / (2.0 * math.sin(math.radians(t0 / 2.0)))
        inten = ln.get("intensity")
        if inten is not None and not (math.isfinite(float(inten)) and float(inten) >= 0):
            raise ValueError(f"pattern {name!r}: intensities must be finite and non-negative")
        try:
            tt = d_to_two_theta(d, wavelength)
        except ValueError:
            continue  # beyond the sphere of reflection at the scan wavelength
        value = None if inten is None else float(inten)
        label = str(ln.get("label") or "")
        hkl = _parse_hkl(label)
        n = 0 if hkl is None else math.gcd(*hkl)
        orders = (
            [] if hkl is None
            else [{"d0": n * d, "order": n, "label": hkl_label(hkl), "intensity": value}]
        )  # fmt: skip
        out.append({"two_theta": tt, "intensity": value, "label": label, "orders": orders})
    out.sort(key=lambda r: float(r["two_theta"]))
    has_i = bool(out) and all(ln["intensity"] is not None for ln in out)
    return {
        "name": name,
        "source": "pattern",
        "formula": str(pat.get("formula") or ""),
        "absences": "supplied",
        "intensity_basis": "reference" if has_i else "none",
        "wavelength_assumed": pw is None,
        "lines": out,
    }


def build_candidates(
    wavelength: float,
    lo: float,
    hi: float,
    *,
    patterns: Sequence[Mapping[str, Any]] = (),
    structures: Sequence[Mapping[str, Any]] = (),
    include_builtin: bool = True,
) -> tuple[list[Candidate], list[dict[str, str]]]:
    """Every candidate with its lines in ``[lo, hi]`` (deg 2theta), and the skipped ones."""
    if len(patterns) > MAX_PATTERNS:
        raise ValueError(f"at most {MAX_PATTERNS} patterns")
    if len(structures) > MAX_STRUCTURES:
        raise ValueError(f"at most {MAX_STRUCTURES} structures")
    if not include_builtin and not patterns and not structures:
        raise ValueError(
            "no phases to search: the built-in database is off and no patterns were supplied"
        )
    lo, hi = max(0.0, lo), min(180.0, hi)
    cands: list[Candidate] = []
    skipped: list[dict[str, str]] = []
    if include_builtin:
        found, missed = _builtin(wavelength, lo, hi)
        cands += found
        skipped += missed
    for item in structures:
        cand = _structure(item, wavelength, lo, hi)
        if cand["lines"]:
            cands.append(cand)
        else:
            skipped.append({"name": cand["name"], "reason": "no reflections in the 2theta range"})
    cands += [_pattern(pat, wavelength) for pat in patterns]
    if not cands:
        raise ValueError("no phases to search: no candidate has a reflection in this range")
    return cands, skipped


def formula_counts(text: str) -> dict[str, float] | None:
    """'Sr Ti O3' / 'SrTiO3' -> {Sr: 1, Ti: 1, O: 3}; None when it is not a formula."""
    compact = re.sub(r"\s+", "", text)
    parts = re.findall(r"([A-Z][a-z]?)(\d*\.?\d*)", compact)
    if not parts or "".join(a + b for a, b in parts) != compact:
        return None
    counts: dict[str, float] = {}
    for el, n in parts:
        try:
            symbol = element_symbol(el)
        except ValueError:
            return None  # "LSMO" is a nickname
        if symbol != el:
            return None
        counts[el] = counts.get(el, 0.0) + (float(n) if n not in ("", ".") else 1.0)
    return counts if min(counts.values()) > 0 else None


def keep_elements(
    cands: Sequence[Candidate], elements: Sequence[str]
) -> tuple[list[Candidate], int]:
    """(candidates made only of ``elements``, how many were left out). A candidate whose
    formula cannot be read is kept: it is not known to contain anything else."""
    allowed = {element_symbol(e) for e in elements}
    kept = [
        c for c in cands
        if (counts := formula_counts(str(c["formula"]))) is None or set(counts) <= allowed
    ]  # fmt: skip
    return kept, len(cands) - len(kept)
