"""Plain checks on a small-angle fit before its curve is drawn.

Pure calc layer. A weighted least-squares fit can be exactly right for the errors it was given and
still be nowhere near the data: a few points with a tiny error (a count of 0 with error 1 beside
neighbours of 1e5) pull the curve to them. Such a curve is not drawn, and the cause is named.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = ["curve_describes_data", "dominant_error_note"]


def curve_describes_data(
    curve: ArrayLike, i: ArrayLike, factor: float = 3.0, di: ArrayLike | None = None
) -> bool:
    """Is the fitted curve positive and inside the data's spread (``factor`` either side of its
    smallest positive and largest value) at every fitted point?

    Data with errors that go below zero (a subtracted background) have a baseline at zero, where
    a correct curve may sit or dip just under: there the curve only has to stay above the lowest
    point everywhere, and reach 1/``factor`` of most of the points that stand 5 errors above zero
    and of most of the strongest ones (within ``factor`` of the largest). Like the test above it
    catches a curve that is nowhere near the data, not a poor model: a sphere of one size misses
    the filled-in minima of a real sample and its curve is still worth seeing."""
    c = np.asarray(curve, dtype=float)
    y = np.asarray(i, dtype=float)
    pos = y[np.isfinite(y) & (y > 0)]
    if c.size == 0 or pos.size == 0:
        return False
    if di is not None and bool(np.any(y < 0)):
        d = np.asarray(di, dtype=float)
        clear = y > 5.0 * d
        strong = clear & (y >= pos.max() / factor)
        return bool(
            np.all(np.isfinite(c))
            and np.all(c >= y.min())
            and np.all(c <= pos.max() * factor)
            and _reaches_most(c, y, clear, factor)
            and (strong.sum() < 3 or _reaches_most(c, y, strong, factor))
        )
    return bool(
        np.all(np.isfinite(c))
        and np.all(c > 0)
        and np.all(c >= pos.min() / factor)
        and np.all(c <= pos.max() * factor)
    )


def _reaches_most(c: NDArray[np.float64], y: NDArray[np.float64], sel: Any, factor: float) -> bool:
    """Does the curve reach 1/``factor`` of the data at half or more of the selected points?"""
    return not sel.any() or bool(np.mean(c[sel] < y[sel] / factor) <= 0.5)


def dominant_error_note(di: ArrayLike | None) -> str | None:
    """Words for points with an error a thousandth of the typical one (they dominate a fit)."""
    if di is None:
        return None
    d = np.asarray(di, dtype=float)
    d = d[np.isfinite(d) & (d > 0)]
    if d.size < 3:
        return None
    k = int(np.sum(d < 1e-3 * np.median(d)))
    if k == 0:
        return None
    return (
        f"{k} point{'s' if k != 1 else ''} ha{'ve' if k != 1 else 's'} an error a thousandth of "
        "the typical one (a zero count with error 1, for example). In a weighted fit they count "
        "far more than the rest and can pull the curve away from the data. Leave them out of "
        "the range or give them a realistic error."
    )
