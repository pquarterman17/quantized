"""What the high-field tails of a loop say about a linear background.

Pure calc layer. A closed loop whose moment keeps changing linearly with field has a
dia/paramagnetic background. It biases ``Ms`` (the tail level is ``Ms + chi * H``), and
through the zero crossings also ``Hc`` and ``Mr``. The old check only compared the change
ACROSS a tail with the tail level, so a slope that shifted the whole tail without changing
it much across (1e-8 emu/Oe at 5 kOe on a 1e-3 emu loop: +18 % on Ms) passed silently.
Here the size of ``slope * field`` against ``Ms`` is checked too, and the warning says
which way ``Ms`` is off. Nothing is subtracted.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

__all__ = ["BIAS_WARN", "check_background"]

_EPS = float(np.finfo(float).eps)
#: Share of ``Ms`` that slope * field may shift the tails by before it is called out.
BIAS_WARN = 0.02
#: The slope must exceed this many standard errors, or noise alone would raise the warning.
_SIGNIFICANT = 3.0


def _line(h: NDArray[np.float64], m: NDArray[np.float64]) -> tuple[float, float]:
    """Slope and its standard error of a straight-line fit."""
    slope, icpt = np.polyfit(h, m, 1)
    sxx = float(np.sum((h - h.mean()) ** 2))
    dof = h.size - 2
    if dof < 1 or sxx <= 0:
        return float(slope), float("inf")
    rss = float(np.sum((m - (slope * h + icpt)) ** 2))
    return float(slope), math.sqrt(rss / dof / sxx)


def check_background(
    h: NDArray[np.float64], m: NDArray[np.float64], sat_thresh: float, ms_mean: float
) -> tuple[float, list[str]]:
    """``(background slope or NaN, warnings)`` of a loop that is closed at the field ends."""
    slopes: list[float] = []
    errs: list[float] = []
    hbars: list[float] = []
    varying = False
    for tail in (h > sat_thresh, h < -sat_thresh):
        if int(tail.sum()) < 3:
            continue
        h_t, m_t = h[tail], m[tail]
        span = float(np.ptp(h_t))
        if span <= 0:
            continue
        slope, err = _line(h_t, m_t)
        slopes.append(slope)
        errs.append(err)
        hbars.append(float(np.mean(np.abs(h_t))))
        if abs(slope) * span / max(abs(float(np.mean(m_t))), _EPS) > 0.05:
            varying = True
    if not slopes:
        return float("nan"), []
    chi = float(np.mean(slopes))
    se = math.sqrt(sum(e * e for e in errs)) / len(errs)
    bias = chi * float(np.mean(hbars))
    frac = float("nan")
    if math.isfinite(ms_mean) and ms_mean - bias > 0:
        frac = bias / (ms_mean - bias)
    shifts = math.isfinite(frac) and abs(frac) > BIAS_WARN and abs(chi) > _SIGNIFICANT * se
    if not (varying or shifts):
        return float("nan"), []
    out = [
        f"M keeps changing linearly at high field (slope {chi:.3g} per unit field): "
        "a dia/paramagnetic background. Hc, Mr and Ms read from this raw loop are biased by it; "
        "subtract the linear background first."
    ]
    if shifts:
        way = "high" if bias > 0 else "low"
        kind = "paramagnetic" if bias > 0 else "diamagnetic"
        out.append(
            f"Ms read from the tails is about {abs(frac) * 100:.0f}% too {way} "
            f"(slope times field is {abs(bias):.3g}, a {kind} slope)."
        )
    return chi, out
