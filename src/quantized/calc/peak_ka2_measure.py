"""Is there a K-alpha2 in this pattern? Measured, not assumed (pure calc layer).

A source that declares K-alpha1 and K-alpha2 does not guarantee the DATA carry
both: a monochromated beam (Ge(220), a Goebel mirror with a slit) removes K-alpha2
and the file still names it. Fitting every peak as a tied K-alpha1 + 0.5 K-alpha2
pair then puts a doublet's second component under a peak that has none: on a
monochromated pattern the doublet fit was 25 % too tall with 9x the residual of a
single peak, and the K-alpha2 screen would delete a real weak peak at ~0.5 of a
taller one.

``measure_ka2`` fits the strongest ISOLATED peaks as K-alpha1 + r K-alpha2 (r free)
and returns the median r: the pattern's own K-alpha2/K-alpha1 ratio.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

from .peak_ka2 import Ka2Spec, ka2_center

__all__ = ["ABSENT_BELOW", "Ka2Measure", "measure_ka2"]

#: A measured K-alpha2 / K-alpha1 below this is "no K-alpha2": a quarter of the
#: nominal 0.5 is five times what a monochromator leaves and well above the 1-2 %
#: of a residual tail, and the doublet's own fit error at these peaks is ~0.03.
ABSENT_BELOW = 0.12
#: Parents: the tallest isolated peaks, at least this many local sigma high.
_MAX_PARENTS = 6
_MIN_SNR = 40.0
#: The fit window runs this many FWHM beyond the K-alpha1 / K-alpha2 centres.
_PAD_FWHM = 3.0
_MIN_POINTS = 14


@dataclass(frozen=True)
class Ka2Measure:
    """``ratio`` is the median measured K-alpha2/K-alpha1 height ratio over ``n``
    isolated peaks (None when none could be measured); ``present`` is None then."""

    ratio: float | None
    n: int

    @property
    def present(self) -> bool | None:
        return None if self.ratio is None else self.ratio >= ABSENT_BELOW


def _pv(x: NDArray[np.float64], c: float, fw: float, eta: float) -> NDArray[np.float64]:
    u = (x - c) / fw
    return np.asarray(eta / (1 + 4 * u * u) + (1 - eta) * np.exp(-4 * math.log(2) * u * u))


def _fit_ratio(x: NDArray[np.float64], y: NDArray[np.float64], p: dict[str, Any],
               spec: Ka2Spec) -> float | None:
    c0, fw0, h0 = float(p["center"]), float(p["fwhm"]), float(p["height"])
    c2 = ka2_center(c0, spec)
    if not (math.isfinite(c2) and fw0 > 0 and h0 > 0):
        return None
    m = (x >= c0 - _PAD_FWHM * fw0) & (x <= c2 + _PAD_FWHM * fw0)
    if int(m.sum()) < _MIN_POINTS:
        return None
    xs, ys = x[m], y[m]
    a0 = float(np.percentile(ys, 5))

    def model(q: NDArray[np.float64]) -> NDArray[np.float64]:
        h, c, fw, eta, a, b, r = q
        c2q = ka2_center(float(c), spec)
        base = h * _pv(xs, c, fw, eta)
        if math.isfinite(c2q):
            base = base + r * h * _pv(xs, c2q, fw, eta)
        return np.asarray(a + b * (xs - c0) + base)

    q0 = np.array([h0, c0, fw0, 0.5, a0, 0.0, 0.3])
    lo = np.array([0.0, c0 - 0.5 * fw0, 0.3 * fw0, 0.0, -np.inf, -np.inf, 0.0])
    hi = np.array([3 * h0, c0 + 0.5 * fw0, 3.0 * fw0, 1.0, np.inf, np.inf, 1.5])
    try:
        # sqrt-count weighting: the tall top of a strong peak does not own the fit
        w = 1.0 / np.sqrt(np.maximum(ys, 1.0))
        sol = least_squares(lambda q: (model(q) - ys) * w, q0, bounds=(lo, hi), max_nfev=200)
    except (ValueError, FloatingPointError):
        return None
    return float(sol.x[6]) if sol.success or sol.status > 0 else None


def measure_ka2(x: NDArray[np.float64], y: NDArray[np.float64], peaks: list[dict[str, Any]],
                spec: Ka2Spec) -> Ka2Measure:
    """The pattern's K-alpha2/K-alpha1 ratio from its strongest isolated peaks."""
    strong = sorted(
        (p for p in peaks if float(p.get("localSNR", 0.0)) >= _MIN_SNR),
        key=lambda p: -float(p["height"]),
    )
    ratios: list[float] = []
    for p in strong:
        if len(ratios) >= _MAX_PARENTS:
            break
        c, fw = float(p["center"]), float(p["fwhm"])
        c2 = ka2_center(c, spec)
        if not math.isfinite(c2):
            continue
        lo, hi = c - _PAD_FWHM * fw, c2 + _PAD_FWHM * fw
        # isolated: no other candidate in the window beyond the K-alpha2 copy itself
        others = [
            q for q in peaks
            if q is not p and lo <= float(q["center"]) <= hi
            and abs(float(q["center"]) - c2) > max(0.5 * fw, 1e-3)
        ]
        if others:
            continue
        r = _fit_ratio(x, y, p, spec)
        if r is not None:
            ratios.append(r)
    if not ratios:
        return Ka2Measure(None, 0)
    return Ka2Measure(float(np.median(ratios)), len(ratios))
