"""Local-quadratic smoother and derivative as linear operators, for M(T) transitions.

Pure calc layer. A value and a first derivative are fitted at each point of an
evaluation grid by a tricube-weighted local quadratic over a window of half-width
``h`` kelvin. The window grows where the data are sparse so it always holds at least
``MIN_WINDOW_POINTS`` rows (uneven spacing, a gap, a coarse sweep). Because the
result is a sparse matrix applied to M, the same operator serves the data, a noisy
copy of it (error bootstrap) and the noise propagation, at the cost of one build.

The window is chosen by leave-one-out cross-validation of the value (``choose_window``);
the derivative then uses ``DERIVATIVE_WIDEN`` times that, because a derivative needs a
wider window than the value does.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy import sparse

__all__ = [
    "DERIVATIVE_WIDEN",
    "MIN_WINDOW_POINTS",
    "Operators",
    "build_operators",
    "choose_window",
    "median_spacing",
]

MIN_WINDOW_POINTS = 11
DERIVATIVE_WIDEN = 1.5


@dataclass(frozen=True)
class Operators:
    h: float
    grid: NDArray[np.float64]
    value: sparse.csr_matrix
    deriv: sparse.csr_matrix


def median_spacing(t: NDArray[np.float64]) -> float:
    step = np.diff(t)
    step = step[step > 0]
    return float(np.median(step)) if step.size else 0.0


def _window(t: NDArray[np.float64], t0: float, h: float) -> tuple[int, int, float]:
    n = t.size
    lo = int(np.searchsorted(t, t0 - h, side="left"))
    hi = int(np.searchsorted(t, t0 + h, side="right"))
    k = min(MIN_WINDOW_POINTS, n)
    while hi - lo < k:
        left = t0 - t[lo - 1] if lo > 0 else np.inf
        right = t[hi] - t0 if hi < n else np.inf
        if left <= right:
            lo -= 1
        else:
            hi += 1
    far = max(abs(t[lo] - t0), abs(t[hi - 1] - t0))
    return lo, hi, max(h, far * 1.05)


def _rows(
    t: NDArray[np.float64], t0: float, h: float
) -> tuple[int, NDArray[np.float64], NDArray[np.float64]]:
    """Value and derivative weights of the local quadratic at ``t0`` over its window."""
    lo, hi, hw = _window(t, t0, h)
    u = (t[lo:hi] - t0) / hw
    w = (1.0 - np.abs(u) ** 3) ** 3
    x = np.vstack([np.ones_like(u), u, u * u])
    gram = (x * w) @ x.T
    try:
        a = np.linalg.solve(gram, x * w)
    except np.linalg.LinAlgError:
        a = np.linalg.pinv(gram) @ (x * w)
    return lo, a[0], a[1] / hw


def build_operators(t: NDArray[np.float64], h: float, grid: NDArray[np.float64]) -> Operators:
    n = t.size
    vi: list[int] = []
    vj: list[int] = []
    vv: list[float] = []
    dv: list[float] = []
    for r, g in enumerate(grid):
        lo, wv, wd = _rows(t, float(g), h)
        vi.extend([r] * wv.size)
        vj.extend(range(lo, lo + wv.size))
        vv.extend(wv.tolist())
        dv.extend(wd.tolist())
    shape = (grid.size, n)
    value = sparse.csr_matrix((vv, (vi, vj)), shape=shape)
    deriv = sparse.csr_matrix((dv, (vi, vj)), shape=shape)
    return Operators(h, grid, value, deriv)


def _loo_score(
    t: NDArray[np.float64], m: NDArray[np.float64], h: float, probe: NDArray[np.int64]
) -> float:
    res = []
    for i in probe:
        lo, wv, _ = _rows(t, float(t[i]), h)
        pos = int(i) - lo
        fit = float(wv @ m[lo : lo + wv.size])
        leverage = float(wv[pos]) if 0 <= pos < wv.size else 0.0
        if leverage >= 0.999:
            continue
        res.append((m[i] - fit) / (1.0 - leverage))
    if not res:
        return np.inf
    r = np.asarray(res)
    # the mean of squares, so the points of a steep step weigh in and a window that blurs it loses
    return float(np.mean(r * r))


def choose_window(t: NDArray[np.float64], m: NDArray[np.float64]) -> float:
    """Window half-width (K) that predicts a left-out point best (cross-validation)."""
    span = float(t[-1] - t[0])
    step = median_spacing(t)
    if span <= 0 or step <= 0:
        return max(span / 4, 1e-9)
    h_lo = max(step * (MIN_WINDOW_POINTS - 1) / 2.0, span / 200.0)
    h_hi = max(span * 0.25, h_lo * 1.5)
    cands = np.geomspace(h_lo, h_hi, 12)
    probe = np.unique(np.linspace(0, t.size - 1, min(t.size, 240)).astype(np.int64))
    scores = np.array([_loo_score(t, m, float(h), probe) for h in cands])
    best = scores.min()
    if not np.isfinite(best):
        return float(h_lo)
    return float(cands[int(np.argmin(scores))])
