"""XRD phase identification (search/match): observed peaks -> ranked phases and mixtures.

Pure calc layer (lists/floats in, plain dicts out; no web framework). This module
orchestrates; :mod:`~quantized.calc.phase_candidates` builds the reference lines,
:mod:`~quantized.calc.phase_screen` sets substrate and K-alpha2 peaks aside and
:mod:`~quantized.calc.phase_score` scores one phase.

WHAT IT CAN AND CANNOT CONCLUDE. It ranks the phases IT WAS GIVEN by how well their
lines account for the observed peaks. It cannot name a phase that is not in the
candidate set, it does not quantify amounts, and it does not refine a lattice: a
strained or alloyed film whose lines sit outside the tolerance is not found. A good
score means "consistent with", never "is".

MATCHING. Each peak has its own window ``w = min(3 tol, hypot(tol, 3 sigma))`` (deg
2theta): ``tol`` is the systematic part (calibration, lattice differences), ``sigma``
the fitted position error when given; without one the window is ``tol``. Peaks and
lines pair one-to-one, closest first.

FIGURE OF MERIT (this app's FOM, provisional, owner to confirm; NOT a published figure
of merit and not claimed to equal any commercial or MATLAB score)::

    FOM = f_obs * f_ref * position * intensity * shift        (0 to 1)

* ``f_obs`` = matched peaks / peaks scored.
* ``f_ref`` = the matched share of the STRONG reference lines in the measured range,
  each weighted by sqrt(I_ref): a missing strong line costs the most, a missing weak
  one nothing. Strong = at least ``strong_fraction`` (10 %) of the strongest line in
  the range. A phase with no intensities counts every line, equally.
* ``position`` = ``1 - 0.5 mean(|delta| / w)``.
* ``intensity`` = ``1 - 0.15 (1 - agreement)``: at most a 15 % cut, because texture makes
  intensities unreliable; 1 when either side has none. It breaks ties, no more.
* ``shift`` = ``1 - 0.10 |s| / max_shift`` when a shift is refined.

SHIFT (``shift="zero"`` or ``"displacement"``, default none). One parameter s:
``2theta_obs = 2theta_ref + s`` or ``+ s cos(theta)``, bounded by ``max_shift``. A shift
always fits one or two lines, so fewer than three matched lines get none. It is a
property of the measurement, not of a phase: the first accepted phase sets it and
later phases must fit with the same value.

ELEMENTS (``elements``, default any). Only phases made entirely of the listed elements are
searched: what the sample can contain is the strongest evidence there is. A phase whose
formula cannot be read stays in. ``n_filtered`` counts the phases left out.

TEXTURED FILMS (``texture="single_family"``). Each phase is judged on ONE family of
planes at a time, e.g. only (00l), and reports its best as ``orientation``. The other
lines are not expected, so their absence says nothing. This is weak evidence: orders of
one family measure ONE spacing, which unrelated phases can share. Confidence is
therefore never above "tentative". In a mixture an accepted phase gives up only that
family: the same phase can be accepted again for a second orientation. Every family
of another phase counts as a possible rival, not only the family it scores best with.
The work is bounded: a family that could not reach 80 % of the phase's best is not scored,
and with many candidates only so many families of each are (``phase_score.family_cap``);
``notes`` then says for which phases, since an orientation may have been missed.

SUBSTRATE. Lines of named substrates, their K-beta/tungsten copies, K-alpha2 copies and
user-marked peaks are set aside (``excluded``), not scored. A reference line under one of
them counts as hidden, not absent; ``n_hidden`` says how many, since a film whose lines
lie under the substrate's cannot be confirmed.

MIXTURES. The top phase is accepted when ``FOM >= min_fom`` and it matches at least
``min_matched`` peaks; its peaks are removed and the rest is ranked again, up to
``max_phases``. Lines under explained peaks are hidden, as above. ``unexplained`` lists
what is left. ``ranked`` is the first pass: every phase scored on all peaks.

CHANCE. ``expected_by_chance`` is the number of peaks a phase's windows would catch if the
peaks were placed at random; with ``chance_guard`` a phase must beat it. ``chance`` is the
binomial probability of matching this many peaks by luck, multiplied by the number of
candidates (and shift trials / plane families) that had the opportunity.

CONFIDENCE of an accepted phase (``confidence``, with ``reasons`` in words):

* ``cannot_discriminate``: one peak matched. Any phase with a line there does as well.
* ``ambiguous``: other candidates account for the same peaks within the windows.
  ``alternatives`` are those covering at least 80 % of the peaks and reaching 80 % of the
  FOM, either as it stands or with the position term divided out (a line anywhere inside
  the window is a match, so a calibration offset cannot hide a rival); ``ties`` are those
  within 0.02 in FOM on exactly the same peaks. The same STRUCTURE twice (a CIF and the
  built-in entry: same formula and same lines over the scan) is reported under
  ``duplicates`` instead; a polymorph is an alternative.
* ``tentative``: fewer than three lines, under half of the strong lines, a chance match
  not excluded (> 1 %), or a single orientation.
* ``supported``: none of the above.

FAIL CLOSED: a wavelength is always required; empty, non-finite or out-of-range input is
refused with a message. Same input, same answer: no randomness, no dependence on the
order of the peaks.
"""

from __future__ import annotations

import logging
import math
from collections.abc import Sequence
from typing import Any

from quantized.calc.phase_candidates import (
    MAX_PATTERN_LINES,
    MAX_PATTERNS,
    MAX_STRUCTURE_ATOMS,
    MAX_STRUCTURES,
    build_candidates,
    d_to_two_theta,
    finite_positive,
    keep_elements,
    two_theta_to_d,
)
from quantized.calc.phase_rivals import confidence, peak_set, rivals_of
from quantized.calc.phase_score import (
    MIN_SHIFT_LINES,
    Family,
    Peaks,
    Settings,
    family_cap,
    plane_families,
    score_candidate,
)
from quantized.calc.phase_screen import screen_peaks
from quantized.calc.xrd_search import MAX_SEARCH_PEAKS

__all__ = [
    "MAX_PATTERNS",
    "MAX_PATTERN_LINES",
    "MAX_STRUCTURES",
    "MAX_STRUCTURE_ATOMS",
    "SHIFT_KINDS",
    "TEXTURES",
    "match_phases",
]

DEFAULT_STRONG_FRACTION = 0.10
DEFAULT_MIN_FOM = 0.2
DEFAULT_MAX_SHIFT = 0.2
MAX_RANKED = 25
SHIFT_KINDS = ("none", "zero", "displacement")
TEXTURES = ("powder", "single_family")
#: Widest a peak's own error can make its window, in tolerances.
_WINDOW_CAP = 3.0

Scored = dict[str, Any]

_log = logging.getLogger(__name__)


def _check_settings(
    tolerance: float, lo: float, hi: float, max_phases: int, min_fom: float,
    strong_fraction: float, min_matched: int, shift: str, max_shift: float, texture: str,
) -> None:  # fmt: skip
    if not (math.isfinite(tolerance) and 0 <= tolerance <= 5):
        raise ValueError("tolerance must be between 0 and 5 degrees 2theta")
    if not (math.isfinite(lo) and math.isfinite(hi) and 0 <= lo < hi <= 180):
        raise ValueError("2theta range must satisfy 0 <= min < max <= 180 deg")
    if not (isinstance(max_phases, int) and 1 <= max_phases <= 10):
        raise ValueError("max_phases must be an integer from 1 to 10")
    if not (math.isfinite(min_fom) and 0 <= min_fom <= 1):
        raise ValueError("min_fom must be between 0 and 1")
    if not (math.isfinite(strong_fraction) and 0 <= strong_fraction <= 1):
        raise ValueError("strong_fraction must be between 0 and 1")
    if not (isinstance(min_matched, int) and 1 <= min_matched <= 10):
        raise ValueError("min_matched must be an integer from 1 to 10")
    if shift not in SHIFT_KINDS:
        raise ValueError(f"shift must be one of {', '.join(SHIFT_KINDS)}")
    if not (math.isfinite(max_shift) and 0 <= max_shift <= 2):
        raise ValueError("max_shift must be between 0 and 2 degrees 2theta")
    if texture not in TEXTURES:
        raise ValueError(f"texture must be one of {', '.join(TEXTURES)}")


def _read_peaks(
    peaks: Sequence[float], unit: str, wavelength: float,
    intensities: Sequence[float] | None, sigmas: Sequence[float | None] | None, tol: float,
) -> tuple[list[float], list[float | None], list[float]]:  # fmt: skip
    """2theta, intensity and matching window of every peak, or a refusal."""
    if unit not in ("two_theta", "d"):
        raise ValueError("peak_unit must be 'two_theta' or 'd'")
    if len(peaks) == 0:
        raise ValueError("phase matching needs at least one peak position")
    if len(peaks) > MAX_SEARCH_PEAKS:
        raise ValueError(f"phase matching accepts at most {MAX_SEARCH_PEAKS} peaks")
    if intensities is not None and len(intensities) != len(peaks):
        raise ValueError("intensities must have one value per peak")
    if sigmas is not None and len(sigmas) != len(peaks):
        raise ValueError("sigmas must have one value per peak")
    tts: list[float] = []
    windows: list[float] = []
    for i, p in enumerate(peaks):
        v = float(p)
        if not (math.isfinite(v) and v > 0):
            raise ValueError("peak positions must be positive and finite")
        tt = v if unit == "two_theta" else d_to_two_theta(v, wavelength)
        tts.append(tt)
        raw = None if sigmas is None else sigmas[i]
        sig = 0.0 if raw is None else float(raw)
        if not (math.isfinite(sig) and sig >= 0):
            raise ValueError("peak position errors must be finite and non-negative")
        if unit == "d":
            sig = 2.0 * math.degrees(math.tan(math.radians(tt / 2.0))) * sig / v
        windows.append(min(_WINDOW_CAP * tol, math.hypot(tol, 3.0 * sig)))
    if intensities is None:
        return tts, [None] * len(tts), windows
    out: list[float | None] = []
    for value in intensities:
        f = float(value)
        if not (math.isfinite(f) and f >= 0):
            raise ValueError("peak intensities must be finite and non-negative")
        out.append(f)
    return tts, out, windows


def match_phases(
    peaks: Sequence[float],
    *,
    wavelength: float,
    two_theta_min: float,
    two_theta_max: float,
    peak_unit: str = "two_theta",
    intensities: Sequence[float] | None = None,
    sigmas: Sequence[float | None] | None = None,
    tolerance: float = 0.2,
    patterns: Sequence[dict[str, Any]] = (),
    structures: Sequence[dict[str, Any]] = (),
    include_builtin: bool = True,
    max_phases: int = 3,
    min_fom: float = DEFAULT_MIN_FOM,
    min_matched: int = 1,
    strong_fraction: float = DEFAULT_STRONG_FRACTION,
    chance_guard: bool = True,
    shift: str = "none",
    max_shift: float = DEFAULT_MAX_SHIFT,
    texture: str = "powder",
    substrates: Sequence[str] = (),
    exclude_peaks: Sequence[int] = (),
    ka2_wavelength: float | None = None,
    elements: Sequence[str] = (),
) -> dict[str, Any]:
    """Rank phases for the observed peaks and pick a multi-phase explanation.

    Method, figure of merit and confidence levels: module docstring. ``peaks`` are
    2theta (deg) or d (Angstrom) per ``peak_unit``, ``sigmas`` their 1-sigma errors in
    the same unit; ``wavelength`` is required either way. Returns ``ranked`` (first
    pass, best first), ``phases`` (accepted, in order), ``unexplained``, ``excluded``,
    ``skipped`` and ``notes`` (limits that were reached).

    >>> r = match_phases([28.44, 47.30, 56.12], wavelength=1.5406,
    ...                  two_theta_min=20, two_theta_max=80)
    >>> r["phases"][0]["name"]
    'Silicon'
    """
    wl = finite_positive(wavelength, "wavelength (Angstrom)")
    tol, lo, hi = float(tolerance), float(two_theta_min), float(two_theta_max)
    _check_settings(
        tol, lo, hi, max_phases, min_fom, strong_fraction, min_matched, shift, max_shift, texture
    )
    slack = float(max_shift) if shift != "none" else 0.0
    tts, ws, windows = _read_peaks(peaks, peak_unit, wl, intensities, sigmas, tol)
    if not any(lo <= t <= hi for t in tts):
        raise ValueError("no peak lies inside the 2theta range")
    cands, skipped = build_candidates(
        wl, lo - tol - slack, hi + tol + slack,
        patterns=patterns, structures=structures, include_builtin=include_builtin,
    )  # fmt: skip
    n_filtered = 0
    if elements:
        cands, n_filtered = keep_elements(cands, elements)
        if not cands:
            raise ValueError("no candidate phase is made only of the chosen elements")
    excluded = screen_peaks(
        tts, ws, windows, wavelength=wl, lo=lo, hi=hi, substrates=substrates,
        marked=exclude_peaks, ka2_wavelength=ka2_wavelength, extra=slack,
    )  # fmt: skip
    in_range = sorted((i for i, t in enumerate(tts) if lo <= t <= hi), key=lambda i: (tts[i], i))
    if texture == "single_family":
        for c in cands:
            if not any(ln["orders"] for ln in c["lines"]):
                skipped.append({"name": c["name"], "reason": "its lines carry no readable (hkl)"})
    cfg = Settings(
        tol=tol, lo=lo, hi=hi, strong_fraction=strong_fraction, chance_guard=chance_guard,
        shift_kind=shift, max_shift=slack, textured=texture == "single_family",
        max_families=family_cap(len(cands)),
    )  # fmt: skip
    families: list[list[Family]] = (
        [plane_families(c["lines"]) for c in cands] if cfg.textured else []
    )
    capped: set[str] = set()

    def rank(ids: Sequence[int], hidden: Sequence[float], fixed: float | None) -> list[Scored]:
        now = Peaks(
            ids=list(ids), tt=[tts[i] for i in ids], tol=[windows[i] for i in ids],
            weight=[ws[i] for i in ids],
        )  # fmt: skip
        out = []
        for order, c in enumerate(cands):
            if order in used:
                continue
            s = score_candidate(
                c, now, hidden, cfg, fixed, retired.get(order, set()),
                families[order] if cfg.textured else None, capped,
            )  # fmt: skip
            if s is not None:
                s["chance"] = min(1.0, s["chance"] * s.pop("trials") * len(cands))
                out.append((order, s))
        out.sort(
            key=lambda t: (
                -round(t[1]["fom"], 12), -t[1]["n_matched"], t[1]["mean_abs_delta"], t[0]
            )
        )  # fmt: skip
        for order, s in out:
            s["_order"] = order
        return [s for _o, s in out]

    lines_of: dict[str, list[list[dict[str, Any]]]] = {}  # names need not be unique
    for c in cands:
        lines_of.setdefault(str(c["name"]), []).append(c["lines"])
    used: set[int] = set()  # phases taken (powder mode)
    retired: dict[int, set[int]] = {}  # plane families taken (single-orientation mode)
    hidden = [tts[i] for i in in_range if i in excluded]
    remaining = [i for i in in_range if i not in excluded]
    n_scored = len(remaining)
    accepted: list[Scored] = []
    first: list[Scored] = []
    fixed: float | None = None
    for step in range(max_phases):
        if not remaining:
            break
        scored = rank(remaining, hidden, fixed)
        if step == 0:
            first = scored
        pick = next(
            (k for k, s in enumerate(scored)
             if s["fom"] >= min_fom and s["n_matched"] >= min_matched), None,
        )  # fmt: skip
        if pick is None:
            break
        top = dict(scored[pick])
        top.pop("others", None)
        order = int(top["_order"])
        if cfg.textured:  # the same phase may still explain peaks with another orientation
            retired.setdefault(order, set()).add(int(top.pop("family")))
        else:
            used.add(order)
        ties, alternatives, duplicates = rivals_of(
            top, [s for s in scored if s is not scored[pick]],
            cands[order]["lines"], lines_of, lo, hi,
        )  # fmt: skip
        top |= {"step": step + 1, "ties": ties, "alternatives": alternatives,
                "duplicates": duplicates}  # fmt: skip
        rivals = [
            f["mean_abs_delta"] for s in scored for f in (s, *s.get("others", ()))
            if s is not scored[pick] and f["name"] in alternatives
            and peak_set(f) & peak_set(top)
        ]  # fmt: skip
        # The rivals sit clearly further off: the window is what lets them in.
        top["finer"] = bool(rivals) and min(rivals) > 2.0 * top["mean_abs_delta"] + 0.01
        top["confidence"], top["reasons"] = confidence(top)
        del top["finer"]
        accepted.append(top)
        if fixed is None and shift != "none" and top["n_matched"] >= MIN_SHIFT_LINES:
            fixed = float(top["shift"])
        got = peak_set(top)
        hidden = hidden + [tts[i] for i in remaining if i in got]
        remaining = [i for i in remaining if i not in got]
    notes: list[str] = []
    if capped:
        names = sorted(capped)
        shown = ", ".join(names[:5]) + (f" and {len(names) - 5} more" if len(names) > 5 else "")
        notes.append(
            f"Only {cfg.max_families} plane families of each phase were tried, so another "
            f"orientation may be missed for: {shown}. Search fewer phases to try them all."
        )
        _log.info("phase matching: %s", notes[-1])
    for s in (*first, *accepted):
        s.pop("_order", None)
        s.pop("family", None)
        s.pop("others", None)
    return {
        "wavelength": wl,
        "tolerance": tol,
        "two_theta_min": lo,
        "two_theta_max": hi,
        "peak_unit": peak_unit,
        "min_fom": min_fom,
        "texture": texture,
        "shift_kind": shift,
        "n_peaks": n_scored,
        "n_peaks_outside": len(tts) - len(in_range),
        "ranked": first[:MAX_RANKED],
        "n_candidates": len(first),
        "n_searched": len(cands),
        "n_filtered": n_filtered,
        "phases": accepted,
        "unexplained": [
            {"index": i, "two_theta": tts[i], "d": two_theta_to_d(tts[i], wl), "intensity": ws[i]}
            for i in remaining
        ],
        "excluded": [
            {"index": i, "two_theta": tts[i], "reason": excluded[i]} for i in in_range
            if i in excluded
        ],  # fmt: skip
        "skipped": skipped,
        "notes": notes,
    }
