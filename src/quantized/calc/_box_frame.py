"""The ROI's own frame for ``calc.boxcut``: rotation, periodic axes, and the
way back to map coordinates. Package-internal (split for the module ceiling)."""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

from quantized.calc._rsm_grid import wrap_mask

__all__ = ["axis_mask", "into_turn", "rotate"]


def rotate(
    xs: NDArray[np.float64],
    ys: NDArray[np.float64],
    x_min: float,
    x_max: float,
    y_min: float,
    y_max: float,
    angle: float,
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Rotate points by ``-angle`` degrees about the ROI's own centre.

    The cut-ruler backend: a box rotated by ``angle`` in the ORIGINAL frame
    is an axis-aligned box in a frame rotated by ``-angle``, so rotating the
    data (not the box) lets the rest of the cloud path run unmodified.
    """
    if angle == 0.0:
        return xs, ys
    cx, cy = (x_min + x_max) / 2.0, (y_min + y_max) / 2.0
    rad = math.radians(-angle)
    c, s = math.cos(rad), math.sin(rad)
    dx, dy = xs - cx, ys - cy
    xr = cx + dx * c - dy * s
    yr = cy + dx * s + dy * c
    return np.asarray(xr, dtype=float), np.asarray(yr, dtype=float)


def into_turn(value: float, coords: NDArray[np.float64]) -> float:
    """``value`` mod 360 on the data's own branch: [-180, 180) or [0, 360)."""
    lo = -180.0 if np.nanmin(coords) < 0 else 0.0
    return float((value - lo) % 360.0 + lo)


def axis_mask(
    coord: NDArray[np.float64], lo: float, hi: float, wrapped: bool
) -> tuple[NDArray[np.bool_], NDArray[np.float64], float]:
    """One axis's selection mask + the coordinate to bin against -> ``(mask,
    coord_for_binning, span)``.

    Non-wrapped: a plain ``[lo, hi]`` range mask, coordinate unchanged,
    ``span = hi - lo``. Wrapped: :func:`quantized.calc._rsm_grid.wrap_mask`'s
    rebase -- the REBASED coordinate (in ``[0, span)``) is what gets
    returned/binned, the same trick ``chi_profile`` uses to keep a wrapping
    axis monotonic across the seam instead of jumping from 360 back to 0
    mid-profile.
    """
    if wrapped:
        mask, span, rebased = wrap_mask(coord, lo, hi)
        return mask, rebased, span
    mask = np.asarray((coord >= lo) & (coord <= hi), dtype=bool)
    return mask, coord, hi - lo
