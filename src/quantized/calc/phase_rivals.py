"""Which other phases an accepted one must be named beside, and how sure that leaves it.

Pure calc layer, used by :mod:`quantized.calc.phase_match`, whose docstring defines
``alternatives``, ``ties``, ``duplicates`` and the confidence levels.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.phase_candidates import formula_counts

__all__ = ["confidence", "peak_set", "rivals_of"]

_TIE_FOM = 0.02
_ALTERNATIVE_FOM = 0.80
_ALTERNATIVE_PEAKS = 0.80
_CHANCE_LIMIT = 0.01
#: Identical structures: every line has a partner this close (relative, in d).
_SAME_D = 0.002
#: ... among those of at least this share of the strongest (weaker ones depend on the model).
_SAME_STRONG = 0.01
#: With positions only, the share of its lines the other side must have (a lattice-only
#: list holds lines a structure factor removes).
_SAME_SHARE = 0.8

Scored = dict[str, Any]


def _sin(two_theta: float) -> float:
    return math.sin(math.radians(two_theta / 2.0))


def _covers(
    have: Sequence[dict[str, Any]], want: Sequence[dict[str, Any]], lo: float, hi: float
) -> bool:
    """Every line of ``want`` (the strong ones, when it has intensities) is in ``have``."""
    rows = [ln for ln in want if lo <= ln["two_theta"] <= hi]
    need = 1.0
    if rows and all(ln["intensity"] is not None for ln in rows):
        floor = _SAME_STRONG * max(float(ln["intensity"]) for ln in rows)
        rows = [ln for ln in rows if ln["intensity"] >= floor]
    else:
        need = _SAME_SHARE
    at = [_sin(ln["two_theta"]) for ln in have]
    found = sum(any(abs(s / _sin(ln["two_theta"]) - 1.0) <= _SAME_D for s in at) for ln in rows)
    return bool(rows) and found >= need * len(rows)


def _same_structure(
    a: Sequence[dict[str, Any]], b: Sequence[dict[str, Any]], lo: float, hi: float
) -> bool:
    """The same line pattern over the whole scan. Polymorphs share a formula, not this."""
    return _covers(a, b, lo, hi) and _covers(b, a, lo, hi)


def _formula_key(text: str) -> tuple[tuple[str, float], ...] | None:
    """The same key for 'Sr Ti O3' and 'SrTiO3'; None when it is not a plain formula."""
    counts = formula_counts(text)
    if counts is None:
        return None
    least = min(counts.values())
    return tuple(sorted((el, round(n / least, 3)) for el, n in counts.items()))


def peak_set(s: Scored) -> set[int]:
    return {int(m["peak_index"]) for m in s["matches"]}


def _coverage(s: Scored) -> float:
    """The FOM with the position term divided out (it is between 0.5 and 1)."""
    return float(s["fom"]) / float(s["position_term"])


def rivals_of(
    top: Scored,
    others: Sequence[Scored],
    mine_lines: Sequence[dict[str, Any]],
    lines_of: Mapping[str, Sequence[Sequence[dict[str, Any]]]],
    lo: float,
    hi: float,
) -> tuple[list[str], list[str], list[str]]:
    """(ties, alternatives, duplicates) of the accepted phase; ties are alternatives too.

    ``mine_lines`` are the accepted candidate's reference lines and ``lines_of`` those of
    every candidate by name, all in ``[lo, hi]``: only an identical structure is a duplicate.
    """
    mine = peak_set(top)
    key = _formula_key(str(top["formula"]))
    ties: list[str] = []
    alternatives: list[str] = []
    duplicates: list[str] = []
    for o in (f for c in others for f in (c, *c.get("others", ()))):
        if o["name"] in alternatives or o["name"] in duplicates:
            continue  # named already, through its better family
        theirs = peak_set(o)
        # A line inside the window is a match: how far inside it sits (a calibration
        # offset looks exactly like that) must not be what removes a rival.
        if (o["fom"] < _ALTERNATIVE_FOM * top["fom"]
                and _coverage(o) < _ALTERNATIVE_FOM * _coverage(top)):  # fmt: skip
            continue
        if len(mine & theirs) < _ALTERNATIVE_PEAKS * len(mine):
            continue
        same = key is not None and mine == theirs and _formula_key(str(o["formula"])) == key
        if same and all(_same_structure(mine_lines, x, lo, hi) for x in lines_of[o["name"]]):
            duplicates.append(o["name"])
            continue
        alternatives.append(o["name"])
        if mine == theirs and abs(o["fom"] - top["fom"]) <= _TIE_FOM:
            ties.append(o["name"])
    return ties, alternatives, duplicates


def confidence(s: Scored) -> tuple[str, list[str]]:
    reasons: list[str] = []
    if s["n_matched"] == 1:
        return "cannot_discriminate", [
            "Only one peak matches: any phase with a line there fits as well."
        ]
    level = "supported"
    if s["orientation"]:
        level = "tentative"
        reasons.append(
            f"Orders of {s['orientation']} only: they measure one lattice spacing, "
            "which other phases can share."
        )
    if s["n_matched"] < 3:
        level = "tentative"
        reasons.append("Fewer than three lines match.")
    if s["f_ref"] < 0.5:
        level = "tentative"
        reasons.append("More than half of the strong reference lines are absent.")
    if s["chance"] > _CHANCE_LIMIT:
        level = "tentative"
        reasons.append("A match this good can happen by chance with this many candidates.")
    if s["n_hidden"]:
        n = s["n_hidden"]
        reasons.append(
            f"{n} strong line{'' if n == 1 else 's'} would lie under a peak that is already "
            "explained or set aside, so could not be checked."
        )
    if s["alternatives"]:
        level = "ambiguous"
        if s["finer"]:
            reasons.insert(0, "Its lines are the closest: if the 2θ calibration is good, "
                              "a smaller tolerance may settle it.")  # fmt: skip
    return level, reasons
