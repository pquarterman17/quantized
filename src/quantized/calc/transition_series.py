"""Prepare an M(T) (or chi(T)) series for a transition-temperature search.

Pure calc layer. One job: turn the raw columns into temperature-sorted branches
(a warming run, a cooling run, a ZFC and an FC run ...) with the point-to-point
noise measured, so the smoother and the methods never see a repeated
temperature, a jittering readback or a stray non-finite row.

The temperature sweep is split where it turns, with the same jitter-proof rule the
hysteresis tool uses for the field (`magnetometry_branches.split_runs`): a readback
that wobbles by a few tenths of a kelvin does not cut a branch in two.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from quantized.calc.magnetometry_branches import split_runs

__all__ = [
    "Branch",
    "MIN_BRANCH_POINTS",
    "MIN_DISTINCT",
    "Prepared",
    "noise_sigma",
    "prepare_series",
]

#: A run with fewer points than this is not analysed (a settle after a turn, a stray row).
MIN_BRANCH_POINTS = 12
#: A branch with fewer distinct temperatures than this cannot place a transition.
MIN_DISTINCT = 20
#: ... nor one that covers less than this share of the whole temperature span.
_MIN_RUN_SPAN = 0.05


@dataclass(frozen=True)
class Branch:
    label: str
    direction: str  # "warming" | "cooling"
    t: NDArray[np.float64]  # ascending, repeated temperatures averaged
    m: NDArray[np.float64]
    n_rows: int  # rows of the run before repeated temperatures were averaged
    first_row: int  # position of the run's first row in the cleaned series


@dataclass(frozen=True)
class Prepared:
    branches: list[Branch]
    notes: list[str] = field(default_factory=list)
    n_dropped: int = 0  # rows with a non-finite temperature or value


def _collapse(
    t: NDArray[np.float64], m: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Sort by temperature and average rows that share one.

    Rows sharing a temperature to a billionth of the span are always averaged. When the
    file measures at a few set temperatures and repeats there (the median step is under a
    twentieth of the mean step), rows within a quarter of the mean step are one stop and
    are averaged too: a derivative over three readings at one stop is not a slope.
    """
    order = np.argsort(t, kind="stable")
    t, m = t[order], m[order]
    span = float(t[-1] - t[0])
    if span <= 0:
        return t, m
    gaps = np.diff(t)
    mean_gap = span / max(t.size - 1, 1)
    tol = span * 1e-9
    if t.size > 10 and float(np.median(gaps)) < mean_gap / 20.0:
        tol = max(tol, mean_gap / 4.0)
    start = np.flatnonzero(np.r_[True, gaps > tol])
    if start.size == t.size:
        return t, m
    stop = np.r_[start[1:], t.size]
    counts = (stop - start).astype(float)
    return np.add.reduceat(t, start) / counts, np.add.reduceat(m, start) / counts


def prepare_series(
    temperature: list[float] | NDArray[np.float64], value: list[float] | NDArray[np.float64]
) -> Prepared:
    """Split the series into its warming and cooling runs (each sorted by temperature)."""
    t_all = np.asarray(temperature, dtype=float)
    m_all = np.asarray(value, dtype=float)
    if t_all.shape != m_all.shape:
        raise ValueError("temperature and value must have the same length")
    keep = np.isfinite(t_all) & np.isfinite(m_all)
    t, m = t_all[keep], m_all[keep]
    dropped = int(t_all.size - t.size)
    notes: list[str] = []
    if dropped:
        notes.append(f"{dropped} row(s) with a missing temperature or value were left out.")
    if t.size < MIN_BRANCH_POINTS:
        return Prepared(
            [],
            [*notes, f"Only {t.size} usable rows; at least {MIN_BRANCH_POINTS} are needed."],
            dropped,
        )
    span = float(np.ptp(t))
    if span <= 0:
        return Prepared(
            [],
            [*notes, "The temperature does not change, so there is no curve to analyse."],
            dropped,
        )
    runs = split_runs(t)
    kept: list[tuple[int, int, str]] = []
    skipped = 0
    for a, b in runs:
        travel = float(t[b - 1] - t[a]) if b - a >= 2 else 0.0
        if b - a < MIN_BRANCH_POINTS or abs(travel) < _MIN_RUN_SPAN * span:
            skipped += 1
            continue
        kept.append((a, b, "warming" if travel > 0 else "cooling"))
    if skipped:
        notes.append(
            f"{skipped} short run(s) (a turn or a settle, under {MIN_BRANCH_POINTS} rows) were not analysed."  # noqa: E501
        )
    counts = {d: sum(1 for k in kept if k[2] == d) for d in ("warming", "cooling")}
    seen = {"warming": 0, "cooling": 0}
    branches: list[Branch] = []
    for a, b, direction in kept:
        seen[direction] += 1
        label = direction if counts[direction] == 1 else f"{direction} {seen[direction]}"
        ts, ms = _collapse(t[a:b], m[a:b])
        branches.append(Branch(label, direction, ts, ms, b - a, a))
    if len(branches) > 1:
        notes.append(
            "The file has more than one temperature sweep; each is analysed on its own and named by its direction "  # noqa: E501
            "and order. Which one is zero-field-cooled and which field-cooled is not in the numbers: read it from the file."  # noqa: E501
        )
    if not branches:
        notes.append("No temperature run is long enough to analyse.")
    return Prepared(branches, notes, dropped)


def noise_sigma(t: NDArray[np.float64], m: NDArray[np.float64]) -> float:
    """Point-to-point noise of M, robust to a step: MAD of each point's departure from the line through its neighbours."""  # noqa: E501
    if t.size < 5:
        return 0.0
    a = t[1:-1] - t[:-2]
    b = t[2:] - t[1:-1]
    ok = (a > 0) & (b > 0)
    if not np.any(ok):
        return 0.0
    a, b = a[ok], b[ok]
    res = m[1:-1][ok] - (m[:-2][ok] * b + m[2:][ok] * a) / (a + b)
    norm = np.sqrt(1.0 + (b / (a + b)) ** 2 + (a / (a + b)) ** 2)
    res = res / norm
    sigma = float(1.4826 * np.median(np.abs(res - np.median(res))))
    # Rounded or digitised readings: most neighbours are equal, so the median departure is 0 and
    # every last-digit step looked like a feature. The noise is at least the rounding itself.
    values = np.unique(m)
    if values.size < 0.5 * m.size and values.size > 1:
        sigma = max(sigma, float(np.min(np.diff(values))) / math.sqrt(12.0))
    return sigma
