"""Scoring one candidate phase against a peak list (see :mod:`quantized.calc.phase_match`).

Pure calc layer. The figure of merit, the shift refinement, the single-orientation
mode and the chance estimate are documented in the ``phase_match`` docstring; this
module implements them.
"""

from __future__ import annotations

import math
from collections.abc import Sequence, Set
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.xrd_search import window_coverage

__all__ = [
    "INTENSITY_WEIGHT", "MIN_SHIFT_LINES", "Family", "Peaks", "Settings", "family_cap",
    "plane_families", "score_candidate",
]  # fmt: skip

FloatArray = NDArray[np.float64]

#: The largest cut intensity disagreement can make to the FOM (texture makes it weak evidence).
INTENSITY_WEIGHT = 0.15
#: The largest cut a refined shift can make (at |shift| = max_shift).
SHIFT_WEIGHT = 0.10
#: A shift is one free parameter: it needs at least this many matched lines.
MIN_SHIFT_LINES = 3
#: Computed powder lines below this share of the strongest are too weak to look for.
VISIBLE_RELATIVE = 1e-3
MAX_MISSING = 20
#: At most this many reference lines (the strongest) travel with a scored candidate.
MAX_SHOWN_LINES = 300
#: Single-orientation work limit: plane families scored per ranking pass, shared out
#: among the candidates, each getting at least MIN_FAMILIES and at most MAX_FAMILIES.
FAMILY_BUDGET = 4_000
MIN_FAMILIES = 8
MAX_FAMILIES = 64
#: A family whose best possible FOM is below this share of the candidate's best found
#: can be neither its best nor a rival (phase_rivals' 80 %).
_FAMILY_RELEVANT = 0.8

Family = tuple[str, list[dict[str, Any]]]


@dataclass(frozen=True)
class Settings:
    tol: float
    lo: float
    hi: float
    strong_fraction: float
    chance_guard: bool
    shift_kind: str  # "none" | "zero" | "displacement"
    max_shift: float
    textured: bool
    max_families: int = MAX_FAMILIES  # scored per candidate, single orientation


@dataclass(frozen=True)
class Peaks:
    """The peaks being scored now, ascending in 2theta."""

    ids: list[int]
    tt: list[float]
    tol: list[float]
    weight: list[float | None]


def _shape(kind: str, tt: FloatArray) -> FloatArray:
    """d(2theta)/d(shift): constant for a zero error, cos(theta) for a displaced sample."""
    if kind == "displacement":
        return np.asarray(np.cos(np.radians(tt / 2.0)), dtype=float)
    return np.ones_like(tt)


def _pair(tt: FloatArray, tol: FloatArray, ref: FloatArray) -> list[tuple[int, int]]:
    """One-to-one (peak, line) pairs within each peak's window, closest first."""
    if tt.size == 0 or ref.size == 0:
        return []
    gap = np.abs(tt[:, None] - ref[None, :])
    pi, li = np.nonzero(gap <= tol[:, None])
    order = np.lexsort((li, pi, gap[pi, li]))
    used_p: set[int] = set()
    used_l: set[int] = set()
    pairs: list[tuple[int, int]] = []
    for i, j in zip(pi[order].tolist(), li[order].tolist(), strict=True):
        if i not in used_p and j not in used_l:
            used_p.add(i)
            used_l.add(j)
            pairs.append((i, j))
    return sorted(pairs)


def _find_shift(
    tt: FloatArray, tol: FloatArray, ref: FloatArray, weight: FloatArray, cfg: Settings
) -> float:
    """The shift that puts the most (strong) line weight on peaks, then least squares.

    A fixed grid (half a window apart, zero first) keeps it deterministic; a tie goes
    to the smallest |shift|. 0 when fewer than MIN_SHIFT_LINES lines would match."""
    shape = _shape(cfg.shift_kind, ref)
    step = max(cfg.tol / 2.0, cfg.max_shift / 40.0, 1e-3)
    n = math.floor(cfg.max_shift / step + 1e-9)
    trials = sorted((k * step for k in range(-n, n + 1)), key=lambda s: (abs(s), s))
    best, best_key = 0.0, (-1.0, 0.0)
    for s in trials:
        gap = np.abs(tt[:, None] - (ref + s * shape)[None, :])
        hit = gap <= tol[:, None]
        if not hit.any():
            continue
        lines = hit.any(axis=0)
        # closeness breaks ties between shifts that match the same lines
        key = (round(float(weight[lines].sum()), 9), -float(gap.min(axis=0)[lines].mean()))
        if key > best_key:
            best, best_key = s, key
    for _ in range(2):
        pairs = _pair(tt, tol, np.asarray(ref + best * shape, dtype=float))
        if len(pairs) < MIN_SHIFT_LINES:
            return 0.0
        p = [i for i, _j in pairs]
        q = [j for _i, j in pairs]
        g = shape[q]
        best = float(np.sum((tt[p] - ref[q]) * g) / np.sum(g * g))
        best = min(cfg.max_shift, max(-cfg.max_shift, best))
    return best


def _intensity_term(obs: list[float], ref: list[float]) -> float | None:
    if not obs or max(obs) <= 0 or max(ref) <= 0:
        return None
    a = [v / max(obs) for v in obs]
    b = [v / max(ref) for v in ref]
    return 1.0 - sum(abs(x - y) for x, y in zip(a, b, strict=True)) / len(a)


def chance_probability(n_peaks: int, n_matched: int, coverage: float) -> float:
    """P(at least n_matched of n_peaks uniformly random peaks fall in the windows)."""
    q = min(1.0, max(0.0, coverage))
    return min(
        1.0,
        sum(
            math.comb(n_peaks, k) * q**k * (1.0 - q) ** (n_peaks - k)
            for k in range(n_matched, n_peaks + 1)
        ),
    )


def _score_lines(
    lines: Sequence[dict[str, Any]],
    peaks: Peaks,
    hidden: Sequence[float],
    cfg: Settings,
    fixed_shift: float | None,
) -> dict[str, Any] | None:
    tt = np.array(peaks.tt, dtype=float)
    tol = np.array(peaks.tol, dtype=float)
    ref0 = np.array([ln["two_theta"] for ln in lines], dtype=float)
    raw = [ln["intensity"] for ln in lines]
    has_i = bool(raw) and all(v is not None for v in raw) and max(float(v) for v in raw) > 0
    inside = (ref0 >= cfg.lo) & (ref0 <= cfg.hi)
    if has_i:
        inten = np.array(raw, dtype=float)
        top = float(inten[inside].max()) if inside.any() else float(inten.max())
        strong = inten >= cfg.strong_fraction * top
        weight = np.sqrt(inten / top) if top > 0 else np.ones_like(inten)
    else:
        strong = np.ones(ref0.size, dtype=bool)
        weight = np.ones(ref0.size, dtype=float)
    weight = np.asarray(weight, dtype=float)

    shift = 0.0
    if fixed_shift is not None:
        shift = fixed_shift
    elif cfg.shift_kind != "none" and cfg.max_shift > 0:
        shift = _find_shift(tt, tol, ref0, np.asarray(weight * strong, dtype=float), cfg)
    ref = np.asarray(ref0 + shift * _shape(cfg.shift_kind, ref0), dtype=float)
    pairs = _pair(tt, tol, ref)
    if not pairs:
        return None
    matched = {j for _i, j in pairs}
    seen = np.zeros(ref.size, dtype=bool)
    seen[list(matched)] = True
    covered = np.zeros(ref.size, dtype=bool)
    if len(hidden):
        near = np.abs(ref[:, None] - np.asarray(hidden, dtype=float)[None, :]) <= cfg.tol
        covered = np.asarray(near.any(axis=1) & ~seen)
    counted = (inside | seen) & ~covered
    judged = counted & strong
    if not judged.any():
        judged = counted  # every strong line is hidden: judge on what is left
    coverage = window_coverage(ref.tolist(), float(np.mean(tol)), cfg.lo, cfg.hi)
    expected = len(peaks.tt) * coverage
    if cfg.chance_guard and not len(pairs) > expected:
        return None

    f_obs = len(pairs) / len(peaks.tt)
    f_ref = float(weight[judged & seen].sum() / weight[judged].sum()) if judged.any() else 0.0
    deltas = [peaks.tt[i] - float(ref[j]) for i, j in pairs]
    rel = [abs(d) / peaks.tol[i] if peaks.tol[i] > 0 else 0.0
           for d, (i, _j) in zip(deltas, pairs, strict=True)]  # fmt: skip
    pos = 1.0 - 0.5 * sum(rel) / len(rel)
    obs_w = [peaks.weight[i] for i, _j in pairs]
    agree: float | None = None
    if not cfg.textured and has_i and all(w is not None for w in obs_w):
        agree = _intensity_term(
            [float(w) for w in obs_w if w is not None], [float(raw[j]) for _i, j in pairs]
        )
    fom = f_obs * f_ref * pos
    if agree is not None:
        fom *= 1.0 - INTENSITY_WEIGHT * (1.0 - agree)
    if cfg.max_shift > 0:
        fom *= 1.0 - SHIFT_WEIGHT * min(1.0, abs(shift) / cfg.max_shift)
    missing: list[dict[str, Any]] = [
        {"two_theta": float(ref[j]), "label": str(lines[j]["label"]),
         "ref_intensity": None if raw[j] is None else float(raw[j])}
        for j in np.flatnonzero(judged & ~seen).tolist()
    ]  # fmt: skip
    missing.sort(key=lambda m: (-(m["ref_intensity"] or 0.0), m["two_theta"]))
    shown = np.flatnonzero(inside)
    if shown.size > MAX_SHOWN_LINES:
        shown = np.sort(shown[np.argsort(-weight[shown], kind="stable")[:MAX_SHOWN_LINES]])
    trials = 1.0
    if fixed_shift is None and cfg.shift_kind != "none" and cfg.tol > 0:
        trials += cfg.max_shift / cfg.tol
    return {
        "fom": fom,
        "f_obs": f_obs,
        "f_ref": f_ref,
        "position_term": pos,
        "intensity_term": agree,
        "shift": shift,
        "n_matched": len(pairs),
        "n_peaks": len(peaks.tt),
        "n_strong_lines": int(judged.sum()),
        "n_strong_observed": int((judged & seen).sum()),
        "n_reference_lines": int(counted.sum()),
        "n_hidden": int(((inside & strong) & covered).sum()),
        "expected_by_chance": expected,
        "chance": chance_probability(len(peaks.tt), len(pairs), coverage),
        "trials": trials,
        "mean_abs_delta": sum(abs(d) for d in deltas) / len(deltas),
        "missing_strong": missing[:MAX_MISSING],
        "lines": [
            {"two_theta": float(ref[j]), "label": str(lines[j]["label"]),
             "ref_intensity": None if raw[j] is None else float(raw[j])}
            for j in shown.tolist()
        ],  # fmt: skip
        "matches": [
            {
                "peak_index": peaks.ids[i],
                "two_theta": peaks.tt[i],
                "ref_two_theta": float(ref[j]),
                "delta": delta,
                "label": str(lines[j]["label"]),
                "obs_intensity": peaks.weight[i],
                "ref_intensity": None if raw[j] is None else float(raw[j]),
            }
            for delta, (i, j) in zip(deltas, pairs, strict=True)
        ],
    }


def family_cap(n_candidates: int) -> int:
    """Plane families scored per candidate: the pass's budget, shared out."""
    return max(MIN_FAMILIES, min(MAX_FAMILIES, FAMILY_BUDGET // max(1, n_candidates)))


def plane_families(lines: Sequence[dict[str, Any]]) -> list[Family]:
    """Lines regrouped by plane family: every order of one first-order spacing."""
    groups: dict[int, tuple[float, list[dict[str, Any]]]] = {}
    for ln in lines:
        for o in ln["orders"]:
            key = round(1e5 * math.log(float(o["d0"])))  # 1e-5 relative in d
            hit = next((k for k in (key, key - 1, key + 1) if k in groups), key)
            groups.setdefault(hit, (float(o["d0"]), []))[1].append(
                {"two_theta": ln["two_theta"], "intensity": o["intensity"],
                 "label": o["label"], "order": o["order"]}
            )  # fmt: skip
    return [(_family_name(rows[0]), rows) for _d0, rows in groups.values()]


def _family_name(row: dict[str, Any]) -> str:
    """'(004)' of order 4 -> '(001)'."""
    text = str(row["label"]).strip("()")
    idx = [int(t) for t in (text.split() if " " in text else text)]
    n = int(row["order"])
    prim = [str(v // n) for v in idx]
    return f"({''.join(prim) if all(len(p) == 1 for p in prim) else ' '.join(prim)})"


def _reachable(
    fams: Sequence[Family], peaks: Peaks, cfg: Settings, fixed_shift: float | None,
    skip: Set[int],
) -> list[tuple[float, int]]:  # fmt: skip
    """``(bound, family)`` of the families with a line any peak could pair with, most
    promising first. ``bound`` is the highest FOM the family could reach: the share of
    peaks it could explain (every other factor of the FOM is at most 1)."""
    kept = [k for k, (_name, rows) in enumerate(fams) if rows and k not in skip]
    if not kept:
        return []
    ref = np.array([ln["two_theta"] for k in kept for ln in fams[k][1]], dtype=float)
    starts = np.cumsum([0] + [len(fams[k][1]) for k in kept[:-1]])
    slack = 0.0
    if fixed_shift is not None:
        ref = np.asarray(ref + fixed_shift * _shape(cfg.shift_kind, ref), dtype=float)
    elif cfg.shift_kind != "none":
        slack = cfg.max_shift
    gap = np.abs(np.array(peaks.tt, dtype=float)[:, None] - ref[None, :])
    near = gap <= np.array(peaks.tol, dtype=float)[:, None] + slack + 1e-9
    n_peaks = np.logical_or.reduceat(near, starts, axis=1).sum(axis=0)
    n_lines = np.add.reduceat(near.any(axis=0).astype(np.int64), starts)
    closest = np.minimum.reduceat(gap.min(axis=0), starts)
    both = np.minimum(n_peaks, n_lines)
    order = np.lexsort((np.arange(len(kept)), closest, -n_lines, -both))
    return [(float(both[i]) / len(peaks.tt), kept[i]) for i in order.tolist() if both[i] > 0]


def _rank_key(s: dict[str, Any]) -> tuple[float, int, float]:
    return (-round(float(s["fom"]), 12), -int(s["n_matched"]), float(s["mean_abs_delta"]))


def score_candidate(
    cand: dict[str, Any],
    peaks: Peaks,
    hidden: Sequence[float],
    cfg: Settings,
    fixed_shift: float | None = None,
    skip: Set[int] = frozenset(),
    fams: Sequence[Family] | None = None,
    capped: set[str] | None = None,
) -> dict[str, Any] | None:
    """The candidate's score on these peaks, or None when it explains none of them.

    In single-orientation mode ``skip`` names the plane families already assigned, and
    the result carries the index of its own under ``"family"`` and the candidate's other
    matching families under ``"others"``. Only families that could matter are scored, at
    most ``cfg.max_families``; when that limit leaves one out, the candidate's name is
    added to ``capped``. ``fams`` is ``plane_families`` of its lines, if already made."""
    head = {k: v for k, v in cand.items() if k != "lines"}
    if not cfg.textured:
        lines = [
            ln for ln in cand["lines"]
            if cand["source"] == "pattern" or ln["intensity"] is None
            or ln["intensity"] >= 100.0 * VISIBLE_RELATIVE
        ]  # fmt: skip
        best = _score_lines(lines, peaks, hidden, cfg, fixed_shift)
        return None if best is None else {**head, "orientation": None, **best}
    fams = plane_families(cand["lines"]) if fams is None else fams
    scored: list[dict[str, Any]] = []
    top_fom = 0.0
    for tried, (bound, k) in enumerate(_reachable(fams, peaks, cfg, fixed_shift, skip)):
        if bound < _FAMILY_RELEVANT * top_fom - 1e-9:
            break  # sorted by bound: none of the rest can matter either
        if tried == cfg.max_families:
            if capped is not None:
                capped.add(str(cand["name"]))
            break
        name, rows = fams[k]
        s = _score_lines(rows, peaks, hidden, cfg, fixed_shift)
        if s is not None:
            scored.append({**s, "orientation": name, "family": k,
                           "trials": s["trials"] * len(fams)})  # fmt: skip
            top_fom = max(top_fom, float(s["fom"]))
    if not scored:
        return None
    best = min(scored, key=lambda s: (*_rank_key(s), s["orientation"], s["family"]))
    # The other families may account for another phase's peaks: rivals are found among them.
    return {**head, **best, "others": [{**head, **s} for s in scored if s is not best]}
