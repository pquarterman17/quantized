"""Powder-XRD peak search: detection plus the screens an XRD pattern needs.

Pure calc layer. ``find_xrd_peaks`` is ``find_peaks_robust`` in its XRD mode
(strict prominence, count-noise thresholds, neighbours resolved at the pattern's
own resolution) followed by four steps, each of which can only remove or add a
candidate with a stated reason:

1. ``screen_broad`` -- candidates far wider than the pattern's typical peak
   are background (the low-angle hump), not reflections;
2. ``screen_pedestal`` -- noise spikes riding on that hump are background too;
3. ``screen_ka2`` -- when the source's K-alpha1 / K-alpha2 lines are known, a
   candidate that is a taller peak's K-alpha2 copy is not a reflection;
4. ``add_residual_peaks`` -- a weak peak on the flank of a strong one has no
   valley of its own; it is found in the residual of a joint cluster fit.

The removed candidates are returned too (``rejected``), each with its reason, so
nothing leaves the list silently.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.ndimage import median_filter

from .peak_ka2 import Ka2Spec, screen_ka2
from .peak_noise import estimate_noise, poisson_noise_scale
from .peak_residual import add_residual_peaks
from .peak_screen import screen_broad, screen_pedestal
from .peaks import find_peaks_robust

__all__ = ["find_xrd_peaks"]

_MIN_SMOOTH_PTS = 4
_SIGNAL_SMOOTH = 9  # samples: the short window the count noise follows the signal over
_LEVEL_WIDTHS = 40  # the reference level is a running median this many peak widths wide


def _signal_sigma(y: NDArray[np.float64], smooth_pts: int) -> NDArray[np.float64]:
    """Per-sample noise sigma for count data, following the SIGNAL (a strong
    peak's top is noisier than the baseline): global sigma x
    ``max(1, sqrt(yhat / ref))`` with ``ref`` the running-median level."""
    g = estimate_noise(y)
    size = min(_LEVEL_WIDTHS * smooth_pts | 1, y.size | 1)
    ref = float(np.median(median_filter(np.maximum(y, 0.0), size=size, mode="nearest")))
    if not ref > 0:
        return np.full_like(y, g)
    pad = _SIGNAL_SMOOTH // 2
    yhat = np.convolve(np.pad(np.maximum(y, 0.0), pad, mode="edge"),
                       np.ones(_SIGNAL_SMOOTH) / _SIGNAL_SMOOTH, mode="valid")
    return np.asarray(g * np.maximum(1.0, np.sqrt(yhat / ref)), dtype=float)


def find_xrd_peaks(
    x: ArrayLike,
    y: ArrayLike,
    *,
    ka2: Ka2Spec | None = None,
    **find_kwargs: Any,
) -> tuple[list[dict[str, Any]], NDArray[np.float64], list[dict[str, Any]]]:
    """Find reflections in a powder pattern. Returns ``(peaks, background,
    rejected)``.

    ``ka2`` (both source lines known) enables the K-alpha2 screen and puts the
    K-alpha2 copies into the residual model. ``find_kwargs`` go to
    ``find_peaks_robust`` (``snr_threshold``, ``max_peaks``, ``bg_method`` ...)
    over the XRD-mode defaults. ``rejected`` entries carry ``center``,
    ``fwhm``, ``height``, ``kind`` (``"broad"`` | ``"pedestal"`` | ``"ka2"``) and ``reason``.
    """
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    opts: dict[str, Any] = {
        "strict_prominence": True, "resolve_neighbours": True, "noise_model": "poisson",
    }
    opts.update(find_kwargs)
    peaks, bg = find_peaks_robust(xv, yv, **opts)
    if not peaks:
        return peaks, bg, []
    peaks, rejected = screen_broad(peaks)
    dx = float(np.median(np.abs(np.diff(xv))))
    smooth = max(_MIN_SMOOTH_PTS, round(float(opts.get("min_width_deg", 0.01)) / dx))
    if peaks and bool(np.all(np.diff(xv) > 0)):
        # judged against the noise of the BASELINE: a candidate's own counts are not its noise
        base_sigma = estimate_noise(yv) * poisson_noise_scale(yv, _LEVEL_WIDTHS * smooth)
        peaks, humps = screen_pedestal(xv, yv - bg, base_sigma, peaks, smooth)
        rejected += humps
    if ka2 is not None:
        peaks, copies = screen_ka2(peaks, ka2, dx)
        rejected += copies
    if peaks and bool(np.all(np.diff(xv) > 0)):
        peaks = add_residual_peaks(
            xv, yv, bg, peaks, spec=ka2, sigma=_signal_sigma(yv, smooth), smooth_pts=smooth
        )
    rejected.sort(key=lambda r: r["center"])
    return peaks, bg, rejected
