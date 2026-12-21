"""Plain checks on a small-angle fit before its curve is drawn.

Pure calc layer. A weighted least-squares fit can be exactly right for the errors it was given and
still be nowhere near the data: a few points with a tiny error (a count of 0 with error 1 beside
neighbours of 1e5) pull the curve to them. Such a curve is not drawn, and the cause is named.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike

__all__ = ["curve_describes_data", "dominant_error_note"]


def curve_describes_data(curve: ArrayLike, i: ArrayLike, factor: float = 3.0) -> bool:
    """Is the fitted curve positive and inside the data's spread (``factor`` either side of its
    smallest positive and largest value) at every fitted point?"""
    c = np.asarray(curve, dtype=float)
    y = np.asarray(i, dtype=float)
    pos = y[np.isfinite(y) & (y > 0)]
    if c.size == 0 or pos.size == 0:
        return False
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
