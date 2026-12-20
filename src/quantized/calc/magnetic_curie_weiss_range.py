"""The linear high-temperature part of 1/chi: the default Curie-Weiss fit range.

Pure calc layer. A Curie-Weiss law holds only well above any ordering: 1/chi(T) is
a straight line there and bends away below. The old default fitted every point at
and above the temperature where 1/chi peaks, which on a normal paramagnet is the
last two or three points (the peak is at the HOTTEST end), so a perfectly good
sweep gave a fit through a handful of noisy points.

:func:`linear_high_t_mask` grows a window down from the hottest points for as long
as each next-lower point stays on the line fitted so far.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["linear_high_t_mask"]

#: Fewest points the window starts from (and the least it ever returns).
MIN_POINTS = 5
#: A point joins the window when it is within this many rms residuals of the line...
_SIGMAS = 4.0
#: ...or within this fraction of the line's value (so a noiseless line still admits rounding).
_REL_TOL = 0.01


def linear_high_t_mask(t: NDArray[np.float64], inv_chi: NDArray[np.float64]) -> NDArray[np.bool_]:
    """Mask of the points forming the linear high-T part of ``inv_chi(t)`` (all points if there are few)."""  # noqa: E501
    n = t.size
    keep = np.zeros(n, dtype=bool)
    if n <= MIN_POINTS:
        keep[:] = True
        return keep
    order = np.argsort(t, kind="stable")[::-1]  # hottest first
    start = max(MIN_POINTS, n // 5)
    members = list(order[:start])
    for idx in order[start:]:
        x, y = t[members], inv_chi[members]
        if np.unique(x).size < 2:
            break
        slope, intercept = np.polyfit(x, y, 1)
        resid = y - (slope * x + intercept)
        rms = float(np.sqrt(np.mean(resid**2)))
        pred = slope * t[idx] + intercept
        if abs(inv_chi[idx] - pred) > max(_SIGMAS * rms, _REL_TOL * abs(pred)):
            break
        members.append(idx)
    keep[members] = True
    return keep


def linearity_note(range_min: float, linear_from: float) -> str:
    """Compare a chosen range's lower end with where 1/chi stops being straight ("" when they agree)."""  # noqa: E501
    span = max(abs(linear_from), 1.0)
    if range_min < linear_from - 0.02 * span:
        return (
            f"1/chi is not a straight line below about {linear_from:.4g} K (an ordering or crossover), "  # noqa: E501
            f"but the fit range starts at {range_min:.4g} K: C, the moment and theta from this range "  # noqa: E501
            f"are not Curie-Weiss values. Start the range at {linear_from:.4g} K or higher."
        )
    if range_min > linear_from + 0.02 * span:
        return (
            f"1/chi stays straight down to about {linear_from:.4g} K; the range starts at {range_min:.4g} K, "  # noqa: E501
            "so more points could be used."
        )
    return ""
