"""A broad band when the automatic width limit leaves nothing to list.

Pure calc layer. The automatic maximum width of a peak search is a tenth of the x range
(``calc.peaks.resolve_max_width``): wider than that is background to a diffraction
pattern. For a UV-vis or fluorescence spectrum a Gaussian band 47 nm wide on a 400 nm scan
is the signal, and the search listed nothing. So when -- and only when -- the automatic
limit leaves NO peak, the search is repeated once with the limit raised to
``BROAD_SPAN_FRACTION`` of the x range (and the background window with it, which would
otherwise eat the band), and what it lists is kept only if each band is WIDER than the
old limit, has both half-height edges inside the data and a flank to fall to on each
side. A typed limit is never touched, and powder-diffraction searches
(``strict_prominence``) never come here: a hump there is background.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .peaks import resolve_max_width

__all__ = ["BROAD_SPAN_FRACTION", "find_peaks_widening"]

#: The raised limit, as a fraction of the x range. A band wider than this is not told
#: from a curved background.
BROAD_SPAN_FRACTION = 0.3

Finder = Callable[..., tuple[list[dict[str, Any]], NDArray[np.float64]]]


def _is_band(
    x: NDArray[np.float64], y: NDArray[np.float64], peak: dict[str, Any], floor: float
) -> bool:
    """A band wider than ``floor`` with both half-height edges inside the data, the data at
    each edge no higher than half the band (a flank to fall to on both sides)."""
    c, w = float(peak["center"]), float(peak["fwhm"])
    if not (np.isfinite(w) and w > floor):
        return False
    lo, hi = c - 0.5 * w, c + 0.5 * w
    if lo < float(x.min()) or hi > float(x.max()):
        return False
    top, bg = float(np.interp(c, x, y)), float(peak["bg"])
    rise = top - bg
    if rise <= 0:
        return False
    half = bg + 0.5 * rise
    slack = 0.1 * rise  # the half-height edges come from a smoothed width, not the samples
    return bool(np.interp(lo, x, y) <= half + slack and np.interp(hi, x, y) <= half + slack)


def find_peaks_widening(
    finder: Finder, x: ArrayLike, y: ArrayLike, widened: list[dict[str, float]] | None = None,
    **options: Any,
) -> tuple[list[dict[str, Any]], NDArray[np.float64]]:
    """``finder(x, y, **options)``; when it lists nothing under the automatic width limit,
    once more with the limit raised. ``widened`` (an empty list) receives
    ``{"from": old limit, "to": new limit}`` when the second search is the answer."""
    peaks, background = finder(x, y, **options)
    if peaks or options.get("strict_prominence") or float(options.get("max_width_deg", 0.0)) > 0:
        return peaks, background
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    ok = np.isfinite(xv) & np.isfinite(yv)
    if int(ok.sum()) < 5:
        return peaks, background
    span = float(np.ptp(xv[ok]))
    old = resolve_max_width(0.0, span)
    new = BROAD_SPAN_FRACTION * span
    if new <= old:
        return peaks, background
    dropped = options.get("dropped")
    again = {**options, "max_width_deg": new,
             "max_window_deg": max(float(options.get("max_window_deg", 2.0)), new)}
    if isinstance(dropped, list):
        saved = list(dropped)
        dropped.clear()
    wide, wide_bg = finder(x, y, **again)
    order = np.argsort(xv[ok])
    xs, ys = xv[ok][order], yv[ok][order]
    kept = [p for p in wide if _is_band(xs, ys, p, old)]
    if not kept:
        if isinstance(dropped, list):
            dropped[:] = saved
        return peaks, background
    if widened is not None:
        widened.append({"from": old, "to": new})
    return kept, wide_bg
