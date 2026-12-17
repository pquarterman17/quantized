"""A fill between two curves that sit in DIFFERENT X blocks of one overlay (ledger F-1380).

The cells of trans ``sm_prediction_transition_changed`` ``Figure`` are bands between two plots that
each come from their own workbook. The overlay stacks one block of rows per book (``originOverlay``:
a curve holds values only inside its own block, NaN elsewhere), so the two columns share no row and
``fill_between(x, y, other)`` has nothing to fill. The partner is interpolated onto the curve's X
only inside the X range BOTH curves cover (no area is invented beyond either), and only for a curve
that is a clean run: finite rows with no gap, X strictly monotone. Anything else draws no band.

The screen paints the same polygons in ``frontend/src/lib/uplotCrossFill.ts``; keep the two in step.
Pure numpy: rows in, polygons out.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["Piece", "cross_pieces"]

# (the styled curve lies above its partner here, the polygon's (x, y) corners)
Piece = tuple[bool, list[tuple[float, float]]]


def _run(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]] | None:
    """The curve's points in ascending X, or ``None``: fewer than two points, a gap between its
    finite rows, or X not strictly monotone."""
    ok = np.isfinite(x) & np.isfinite(y)
    idx = np.flatnonzero(ok)
    if idx.size < 2 or idx[-1] - idx[0] + 1 != idx.size:
        return None
    xs, ys = x[idx], y[idx]
    step = np.diff(xs)
    if np.all(step > 0):
        return xs, ys
    if np.all(step < 0):
        return xs[::-1], ys[::-1]
    return None


def cross_pieces(
    xv: NDArray[np.float64], yv: NDArray[np.float64], other: NDArray[np.float64]
) -> list[Piece] | None:
    """``None`` when the two columns share a row (one block: ``fill_between`` draws it); else the
    pieces of the band between them (empty when it cannot be drawn)."""
    n = min(len(xv), len(yv), len(other))
    x, a, b = xv[:n], yv[:n], other[:n]
    if bool(np.any(np.isfinite(x) & np.isfinite(a) & np.isfinite(b))):
        return None
    ra, rb = _run(x, a), _run(x, b)
    if ra is None or rb is None:
        return []
    lo, hi = max(ra[0][0], rb[0][0]), min(ra[0][-1], rb[0][-1])
    if not lo < hi:
        return []
    inside = np.concatenate([ra[0], rb[0]])
    grid = np.unique(np.concatenate([[lo, hi], inside[(inside > lo) & (inside < hi)]]))
    ga, gb = np.interp(grid, *ra), np.interp(grid, *rb)
    out: list[Piece] = []
    for j in range(len(grid) - 1):
        x0, x1 = float(grid[j]), float(grid[j + 1])
        a0, a1, b0, b1 = float(ga[j]), float(ga[j + 1]), float(gb[j]), float(gb[j + 1])
        d0, d1 = a0 - b0, a1 - b1
        if d0 * d1 < 0:  # the curves cross inside the interval: two triangles
            xc = x0 + (x1 - x0) * d0 / (d0 - d1)
            yc = a0 + (a1 - a0) * (xc - x0) / (x1 - x0)
            out.append((d0 > 0, [(x0, a0), (xc, yc), (x0, b0)]))
            out.append((d1 > 0, [(xc, yc), (x1, a1), (x1, b1)]))
        elif d0 != 0 or d1 != 0:
            out.append((d0 + d1 > 0, [(x0, a0), (x1, a1), (x1, b1), (x0, b0)]))
    return out
