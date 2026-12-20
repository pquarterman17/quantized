"""Detector pixels a canSAS file gives no position.

NCNR's VSANS reduction writes ``Q = (0, 0)`` for the pixels it did not map
(most of each panel: 3840 of 6144 pixels; some of them have counts, some none).
Placed on a map or
scatter plot those pixels sit at the origin, and the regridder interpolates
fans of streaks from them to every real pixel.

A pixel has no position when its Q is not finite, or when it is exactly
(0, 0) AND at least one other pixel is too: one pixel at (0, 0) is a legal beam
centre, two or more cannot be. ``ShadowFactor == 0`` alone says nothing about a
position and is never used.

If the positioned pixels form a full block of rows x columns, that block is
imported; otherwise every pixel is kept and the unpositioned ones get a blank
(NaN) Q, which the plot and the regridder skip. Either way the note names how
many pixels have counts but no Q, and where.

Pure layer.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

__all__ = ["Positioned", "position_pixels"]

_Arr = NDArray[np.float64]


@dataclass(frozen=True)
class Positioned:
    """The grids after unpositioned pixels were handled."""

    qx: _Arr
    qy: _Arr
    z: _Arr
    extras: list[tuple[str, _Arr, str]]
    count: int  # pixels without a position in the file
    with_counts: int  # of those, the ones whose intensity is > 0
    note: str  # "" when every pixel had one
    blanked: bool  # unpositioned pixels kept with NaN Q (no full block)


def _ranges(idx: NDArray[np.intp]) -> str:
    """``0-3, 7`` for the sorted indices."""
    out: list[str] = []
    start = prev = int(idx[0])
    for v in (int(i) for i in idx[1:]):
        if v != prev + 1:
            out.append(f"{start}-{prev}" if prev > start else str(start))
            start = v
        prev = v
    out.append(f"{start}-{prev}" if prev > start else str(start))
    return ", ".join(out)


def unpositioned(qx: _Arr, qy: _Arr) -> NDArray[np.bool_]:
    """Mask of pixels with no position (see the module doc)."""
    bad = ~(np.isfinite(qx) & np.isfinite(qy))
    zero = (qx == 0) & (qy == 0) & ~bad
    if int(zero.sum()) >= 2:
        bad |= zero
    return bad


def position_pixels(
    where: str, qx: _Arr, qy: _Arr, z: _Arr, extras: list[tuple[str, _Arr, str]]
) -> Positioned:
    """Drop (full block) or blank the pixels the file gives no position."""
    bad = unpositioned(qx, qy)
    n = int(bad.sum())
    counted = int((bad & (z > 0)).sum())
    if n == 0:
        return Positioned(qx, qy, z, extras, 0, 0, "", False)
    good = ~bad
    if not good.any():
        raise ValueError(f"{where}: no pixel has a position (Q is 0 or not finite everywhere)")
    rows = np.flatnonzero(good.any(axis=1))
    cols = np.flatnonzero(good.any(axis=0))
    head = (
        f"{where}: {n} of {bad.size} pixels have no Q in the file "
        f"(Qx = Qy = 0 or not finite); {counted} of them have counts"
    )
    has_row, has_col = good.any(axis=1), good.any(axis=0)
    if bool(np.array_equal(good, np.outer(has_row, has_col))):
        gone_r = np.flatnonzero(~good.any(axis=1))
        gone_c = np.flatnonzero(~good.any(axis=0))
        parts = []
        if gone_c.size:
            parts.append(f"columns {_ranges(gone_c)}")
        if gone_r.size:
            parts.append(f"rows {_ranges(gone_r)}")
        ix = np.ix_(rows, cols)
        return Positioned(
            qx[ix], qy[ix], z[ix], [(nm, a[ix], u) for nm, a, u in extras], n, counted,
            f"{head}: {' and '.join(parts)}; not placed on the map, "
            f"the {len(rows)} x {len(cols)} positioned block is imported.",
            False,
        )
    br = np.flatnonzero(bad.any(axis=1))
    bc = np.flatnonzero(bad.any(axis=0))
    qx2, qy2 = qx.copy(), qy.copy()
    qx2[bad] = np.nan
    qy2[bad] = np.nan
    return Positioned(
        qx2, qy2, z, extras, n, counted,
        f"{head}, within rows {_ranges(br)} and columns {_ranges(bc)}: kept with a blank Q, "
        "so they are not drawn or interpolated.",
        True,
    )
