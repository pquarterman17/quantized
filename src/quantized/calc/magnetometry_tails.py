"""Is the loop closed at the field ends? The check behind every tail-based number.

Pure calc layer. The background slope, the centring offset and ``Ms`` are all read
from the high-field tails, which is only right where the ascending and descending
branches have merged. On a loop still open at the field ends the tails carry
remanent switching: the "background" then eats real moment (``Ms`` falls to noise
level, ``Mr`` exceeds it, squareness would exceed 1).

The measure is the mean opening ``|M_asc(H) - M_desc(H)|`` over each tail, as a
share of the largest opening anywhere in the loop. Measured on seven real VSM
loops: 0.02 to 0.16 where the loop closes, 0.41 to 0.45 where it does not.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .magnetometry_loops import _turning_points

__all__ = ["OPEN_TAIL_RATIO", "TailCheck", "check_tails"]

#: Opening ratio above which the tails are called open (between 0.16 and 0.41 measured).
OPEN_TAIL_RATIO = 0.25


@dataclass(frozen=True)
class TailCheck:
    #: worst tail's mean opening / the loop's largest opening; NaN when not measurable
    ratio: float
    open: bool
    message: str


def _branch(h: NDArray[np.float64], m: NDArray[np.float64], a: int, b: int) -> tuple[NDArray[np.float64], NDArray[np.float64]]:  # noqa: E501
    hh, mm = h[a : b + 1], m[a : b + 1]
    order = np.argsort(hh)
    hh, mm = hh[order], mm[order]
    keep = np.concatenate([[True], np.diff(hh) > 0])
    return hh[keep], mm[keep]


def check_tails(h: ArrayLike, m: ArrayLike, *, hi_fraction: float = 0.7) -> TailCheck:
    """Measure whether the two branches have merged in the tails ``|H| > hi_fraction * max|H|``."""
    hv = np.asarray(h, dtype=float).ravel()
    mv = np.asarray(m, dtype=float).ravel()
    ok = np.isfinite(hv) & np.isfinite(mv)
    hv, mv = hv[ok], mv[ok]
    nan = TailCheck(float("nan"), False, "")
    if hv.size < 20 or float(np.ptp(hv)) <= 0:
        return nan
    tp = _turning_points(hv)
    span = float(np.ptp(hv))
    sweeps = [(a, b) for a, b in zip(tp[:-1], tp[1:], strict=True) if abs(hv[b] - hv[a]) > 0.6 * span]  # noqa: E501
    if len(sweeps) < 2:
        return nan
    h1, m1 = _branch(hv, mv, *sweeps[0])
    h2, m2 = _branch(hv, mv, *sweeps[1])
    if h1.size < 3 or h2.size < 3:
        return nan
    lo, hi = max(h1[0], h2[0]), min(h1[-1], h2[-1])
    if hi <= lo:
        return nan
    grid = np.linspace(lo, hi, 400)
    opening = np.abs(np.interp(grid, h1, m1) - np.interp(grid, h2, m2))
    widest = float(opening.max())
    if widest <= 0:
        return nan
    hmax = float(np.abs(grid).max())
    ratios = [
        float(opening[side * grid > hi_fraction * hmax].mean()) / widest
        for side in (1, -1)
        if bool(np.any(side * grid > hi_fraction * hmax))
    ]
    if not ratios:
        return nan
    ratio = max(ratios)
    if ratio > OPEN_TAIL_RATIO:
        return TailCheck(
            ratio,
            True,
            f"The loop is still open at the field ends (the branches differ by {ratio * 100:.0f}% of the "  # noqa: E501
            "loop width there), so a background or saturation read from those tails is not reliable. "  # noqa: E501
            "Measure to a higher field.",
        )
    return TailCheck(ratio, False, "")
