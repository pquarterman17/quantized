"""Plain checks on a small-angle fit before its curve is drawn.

Pure calc layer. A weighted least-squares fit can be exactly right for the errors it was given and
still be nowhere near the data: a few points with a tiny error (a count of 0 with error 1 beside
neighbours of 1e5) pull the curve to them. Such a curve is not drawn, and the cause is named.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike

__all__ = ["curve_describes_data", "dominant_error_note"]


def curve_describes_data(
    curve: ArrayLike, i: ArrayLike, factor: float = 3.0, di: ArrayLike | None = None
) -> bool:
    """Is the fitted curve positive and inside the data's spread (``factor`` either side of its
    smallest positive and largest value) at every fitted point?

    Data with errors that go below zero (a subtracted background) have a baseline at zero, where
    a correct curve may sit or dip just under: there the curve only has to stay above the lowest
    point everywhere, and reach 1/``factor`` of all but 2 % of the points that stand 5 errors
    above zero."""
    c = np.asarray(curve, dtype=float)
    y = np.asarray(i, dtype=float)
    pos = y[np.isfinite(y) & (y > 0)]
    if c.size == 0 or pos.size == 0:
        return False
    if di is not None and bool(np.any(y < 0)):
        d = np.asarray(di, dtype=float)
        clear = y > 5.0 * d
        return bool(
            np.all(np.isfinite(c))
            and np.all(c >= y.min())
            and np.all(c <= pos.max() * factor)
            # point by point, but a lone fringe minimum that an unsmeared model misses is allowed
            and (not clear.any() or np.mean(c[clear] < y[clear] / factor) <= 0.02)
        )
    return bool(
        np.all(np.isfinite(c))
        and np.all(c > 0)
        and np.all(c >= pos.min() / factor)
        and np.all(c <= pos.max() * factor)
    )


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
