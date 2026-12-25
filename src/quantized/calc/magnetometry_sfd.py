"""dM/dH helpers of the loop analysis: field de-duplication and the peak width.

Pure calc layer, split out of :mod:`quantized.calc.magnetometry` (module ceiling).
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

__all__ = ["compute_fwhm", "merge_close_fields", "sorted_unique"]

_EPS = float(np.finfo(float).eps)


def compute_fwhm(x: NDArray[np.float64], y: NDArray[np.float64], peak_idx: int) -> float:
    """FWHM of a peak by half-max crossings on both sides. Port of computeFWHM."""
    finite = np.isfinite(x) & np.isfinite(y)
    if not finite[peak_idx] or int(finite.sum()) < 3:
        return float("nan")
    half = y[peak_idx] / 2.0
    if not np.isfinite(half) or half <= 0:
        return float("nan")

    x_left = float("nan")
    for i in range(peak_idx - 1, -1, -1):
        if not finite[i]:
            continue
        if y[i] < half:
            denom = y[i + 1] - y[i]
            frac = 0.0 if abs(denom) < _EPS else (half - y[i]) / denom
            x_left = x[i] + frac * (x[i + 1] - x[i])
            break
    x_right = float("nan")
    for i in range(peak_idx + 1, y.size):
        if not finite[i]:
            continue
        if y[i] < half:
            denom = y[i - 1] - y[i]
            frac = 0.0 if abs(denom) < _EPS else (half - y[i]) / denom
            x_right = x[i] + frac * (x[i - 1] - x[i])
            break

    if math.isnan(x_left) and math.isnan(x_right):
        fw = float("nan")
    elif math.isnan(x_left):
        fw = 2.0 * abs(x_right - x[peak_idx])
    elif math.isnan(x_right):
        fw = 2.0 * abs(x[peak_idx] - x_left)
    else:
        fw = abs(x_right - x_left)
    return fw if np.isfinite(fw) else float("nan")


def sorted_unique(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """MATLAB unique('stable')+sort: sorted unique x with first-occurrence y."""
    xu, idx = np.unique(x, return_index=True)
    return xu, y[idx]


# Field readings closer than this fraction of the branch's median H step are one
# reading for dM/dH. A VSM settling at the sweep setpoint logs points ~0.3 Oe
# apart amid ~75 Oe steps; differentiating noise over that sliver put the SFD
# peak at -Hmax on real loops. Evenly stepped data never merges (golden-safe).
_SFD_MERGE_FRACTION = 0.1


def merge_close_fields(
    h: NDArray[np.float64], m: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Average runs of sorted ``h`` closer than ``_SFD_MERGE_FRACTION`` x median step."""
    if h.size < 3:
        return h, m
    step = float(np.median(np.diff(h)))
    if not np.isfinite(step) or step <= 0:
        return h, m
    tol = _SFD_MERGE_FRACTION * step
    group = np.concatenate([[0], np.cumsum(np.diff(h) >= tol)])
    if int(group[-1]) == h.size - 1:
        return h, m
    counts = np.bincount(group).astype(float)
    return (
        np.asarray(np.bincount(group, weights=h) / counts, dtype=float),
        np.asarray(np.bincount(group, weights=m) / counts, dtype=float),
    )
