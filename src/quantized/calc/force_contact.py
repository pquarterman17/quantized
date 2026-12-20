"""Contact point, contact slope and saturation of a force-curve approach. Pure.

All arrays are one branch in far-first order, ``p`` the proximity coordinate in
nm (larger = nearer the sample), ``d`` the baseline-corrected deflection
(positive = repelled) in volts or nm.

Contact point methods, named as the AFM software names them:

* ``crossing``: the last place the deflection rises through two noise sigmas
  above the baseline before the maximum load. Works with a jump to contact (the
  dip below the baseline is skipped because the *last* crossing is taken) and
  needs no model. The one-sigma level, not zero, because runs of positive noise
  on the baseline would otherwise pull a crossing at zero tens of points early.
* ``line``: the contact part of the rise (25 to 90 percent of its height) is
  fitted with a straight line and extended down to the baseline. Right for a
  hard sample, whose contact is a straight line; on a soft one it lands past
  the true contact.
* ``typed``: the user's own value.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

__all__ = ["Contact", "ContactSlope", "find_contact", "contact_slope", "saturated_extreme"]

#: Largest excursion must exceed this many point-noise sigmas to count as contact.
CONTACT_SIGMAS = 6.0
#: The crossing level, in noise sigmas above the baseline.
CROSSING_SIGMAS = 2.0


@dataclass(frozen=True)
class Contact:
    ok: bool
    method: str
    p0: float
    se: float
    index: int  # approach row at or just after the contact point
    peak: float  # largest deflection reached (the top of the rise)
    reason: str | None = None


@dataclass(frozen=True)
class ContactSlope:
    """Slope of the contact rise, d(deflection)/dp, with its standard error and
    the ratio of the slopes of the two halves (1 = a straight line)."""

    ok: bool
    slope: float
    se: float
    halves: float
    n: int
    reason: str | None = None


def _mean3(d: NDArray[np.float64]) -> NDArray[np.float64]:
    k = np.ones(3) / 3.0
    m = np.convolve(d, k, mode="same")
    m[0], m[-1] = d[0], d[-1]
    return np.asarray(m)


def saturated_extreme(p: NDArray[np.float64], y: NDArray[np.float64], at: str = "max") -> int:
    """Length of a flat run at the maximum (or minimum) of ``y`` while ``p``
    keeps moving, or 0. Identical readings on a signal that is noisy
    everywhere else are a detector at its limit; a plateau where Z also stops
    (a dwell) is not saturation."""
    n = len(y)
    if n < 8:
        return 0
    span = float(np.max(y) - np.min(y))
    if span <= 0:
        return 0
    ext = float(np.max(y)) if at == "max" else float(np.min(y))
    flat = np.abs(y - ext) <= 1e-6 * span
    best = cur = 0
    start = 0
    best_start = 0
    for i in range(n):
        if flat[i]:
            if cur == 0:
                start = i
            cur += 1
            if cur > best:
                best, best_start = cur, start
        else:
            cur = 0
    if best < max(5, n // 100):
        return 0
    seg = p[best_start : best_start + best]
    moved = float(np.max(seg) - np.min(seg))
    prange = float(np.max(p) - np.min(p))
    return best if moved > 0.02 * prange else 0


def contact_slope(
    p: NDArray[np.float64], d: NDArray[np.float64], c_index: int, peak: float
) -> ContactSlope:
    """Straight-line slope of the rise between 25 and 90 percent of ``peak``."""
    seg_p, seg_d = p[c_index:], d[c_index:]
    sel = (seg_d >= 0.25 * peak) & (seg_d <= 0.9 * peak)
    # only the first pass up: a retreat after the turn is not in an approach
    if np.count_nonzero(sel) < 6:
        return ContactSlope(
            False,
            float("nan"),
            float("nan"),
            float("nan"),
            int(np.count_nonzero(sel)),
            "too few points in the contact rise",
        )
    x, y = seg_p[sel], seg_d[sel]
    ref = float(np.mean(x))
    slope, icpt = np.polyfit(x - ref, y, 1)
    resid = y - (icpt + slope * (x - ref))
    dof = max(len(x) - 2, 1)
    s2 = float(np.sum(resid**2)) / dof
    se = float(np.sqrt(s2 / np.sum((x - ref) ** 2)))
    h = len(x) // 2
    halves = float("nan")
    if h >= 3:
        s1 = np.polyfit(x[:h], y[:h], 1)[0]
        s2h = np.polyfit(x[h:], y[h:], 1)[0]
        halves = float(s2h / s1) if s1 != 0 else float("nan")
    return ContactSlope(True, float(slope), se, halves, len(x))


def find_contact(
    p: NDArray[np.float64],
    d: NDArray[np.float64],
    sigma: float,
    method: str = "crossing",
    typed_p0: float | None = None,
    wave: float = 0.0,
) -> Contact:
    """Contact point of an approach branch (see module doc)."""
    n = len(d)
    peak = float(np.max(d)) if n else float("nan")
    if method == "typed":
        if typed_p0 is None:
            return Contact(
                False, method, float("nan"), float("nan"), 0, peak, "no contact point given"
            )
        i = int(np.searchsorted(p, typed_p0))
        return Contact(True, method, float(typed_p0), 0.0, min(i, n - 1), peak)
    m = d  # unsmoothed: a mean over neighbours would pull the crossing a point early
    thr = CONTACT_SIGMAS * sigma + 3.0 * wave
    level = (
        CROSSING_SIGMAS * sigma + 3.0 * wave
    )  # runs of positive noise on the baseline stay below it
    if not (peak > thr):
        return Contact(
            False,
            method,
            float("nan"),
            float("nan"),
            0,
            peak,
            "the deflection never rises clear of the noise: no contact",
        )
    pos = m > level
    i = n - 1
    if not pos[i]:
        return Contact(
            False,
            method,
            float("nan"),
            float("nan"),
            0,
            peak,
            "the approach ends before the deflection rises above the baseline: no contact",
        )
    while i >= 0 and pos[i]:
        i -= 1
    if i < 0:
        return Contact(
            False,
            method,
            float("nan"),
            float("nan"),
            0,
            peak,
            "the deflection is above the baseline from the first point: the baseline "
            "does not reach the far end",
        )
    run_max = float(np.max(m[i + 1 :]))
    if run_max < thr or n - 1 - i < 3:
        return Contact(
            False,
            method,
            float("nan"),
            float("nan"),
            0,
            peak,
            "the last rise above the baseline is too small to be contact",
        )
    j = i + 1
    den = m[j] - m[i]
    p_cross = float(p[i] + (level - m[i]) * (p[j] - p[i]) / den) if den > 0 else float(p[j])
    slope = contact_slope(p, d, j, run_max)
    if method == "crossing":
        # the level sits CROSSING_SIGMAS above zero and the foot is sampled: both go into the error
        step = float(np.median(np.abs(np.diff(p)))) if n > 2 else 0.0
        se = float("nan")
        if slope.ok and slope.slope:
            se = float(
                np.sqrt(
                    ((1.0 + CROSSING_SIGMAS**2) ** 0.5 * sigma / abs(slope.slope)) ** 2
                    + (0.5 * step) ** 2
                    + (3.0 * wave / abs(slope.slope)) ** 2
                )
            )
        return Contact(True, method, p_cross, se, j, run_max)
    if not slope.ok or slope.slope <= 0:
        return Contact(
            False,
            method,
            float("nan"),
            float("nan"),
            j,
            run_max,
            "the contact rise is too short for a line",
        )
    seg_sel = (d[j:] >= 0.25 * run_max) & (d[j:] <= 0.9 * run_max)
    x, y = p[j:][seg_sel], d[j:][seg_sel]
    ref = float(np.mean(x))
    b, a = np.polyfit(x - ref, y, 1)
    p0 = ref - a / b
    # error of the intercept on the p axis from the point noise and the lever arm
    sxx = float(np.sum((x - ref) ** 2))
    var_a = sigma**2 / len(x)
    se = float(np.sqrt((sigma**2 / sxx) * (a / b) ** 2 / b**2 + var_a / b**2))
    return Contact(True, method, float(p0), se, j, run_max)
