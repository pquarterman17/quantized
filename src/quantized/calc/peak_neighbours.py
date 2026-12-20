"""A band close beside a stronger one: the plain search with a resolution-sized separation.

The plain search keeps peaks at least 0.5 % of the x range apart (35 cm-1 on a 7000 cm-1 Raman
scan) however narrow the bands are, so a band 14 cm-1 from a stronger one (2924 beside 2938) was
suppressed as a shoulder of it. Here the separation is half the median width of the peaks the
first pass found, the resolution limit of THIS spectrum (what the powder-XRD search already does,
``resolve_neighbours`` in ``calc.peaks``). It only ever LOWERS the separation, so a second pass
finds everything the first did and the others are still held to the prominence, width and
matched-filter tests. A typed ``min_separation`` is left alone.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.peaks import find_peaks_robust

__all__ = ["find_peaks_close"]

DEFAULT_SEPARATION_FRAC = 0.005  # calc.peaks: x_span * 0.005


def find_peaks_close(
    x: ArrayLike, y: ArrayLike, **options: Any
) -> tuple[list[dict[str, Any]], NDArray[np.float64]]:
    """``find_peaks_robust`` followed, when it helps, by the same search at a finer separation."""
    peaks, background = find_peaks_robust(x, y, **options)
    if float(options.get("min_separation", 0.0)) > 0 or len(peaks) < 2:
        return peaks, background
    xv = np.asarray(x, dtype=float).ravel()
    step = float(np.median(np.abs(np.diff(xv)))) if xv.size > 1 else 0.0
    span = float(np.ptp(xv[np.isfinite(xv)])) if xv.size else 0.0
    finer = max(0.5 * float(np.median([p["fwhm"] for p in peaks])), 2.0 * step)
    if not 0.0 < finer < DEFAULT_SEPARATION_FRAC * span:
        return peaks, background
    return find_peaks_robust(x, y, **{**options, "min_separation": finer})
