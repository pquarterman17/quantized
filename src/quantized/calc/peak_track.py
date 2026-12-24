"""Track a peak across a series of datasets. Port of fitting.trackPeak.

Pure calc layer. Starting from a seed x-position, fits the nearest peak in each
dataset within a search window; with ``follow=True`` the window recenters on each
fitted position so a drifting peak (e.g. a Bragg reflection shifting with
temperature) stays in view. Uses the bounded single-peak ``curve_fit`` (Gaussian
or Lorentzian) and keeps a fit only when its R² exceeds 0.5.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct

from .fitting import curve_fit

__all__ = ["track_peak"]

_FWHM_PER_SIGMA = 2.355  # MATLAB trackPeak uses the rounded constant, not 2*sqrt(2 ln 2)


def _gaussian(x: NDArray[np.float64], p: NDArray[np.float64]) -> NDArray[np.float64]:
    return np.asarray(p[0] * np.exp(-((x - p[1]) ** 2) / (2.0 * p[2] ** 2)), dtype=float)


def _lorentzian(x: NDArray[np.float64], p: NDArray[np.float64]) -> NDArray[np.float64]:
    return np.asarray(p[0] / (1.0 + ((x - p[1]) / p[2]) ** 2), dtype=float)


def _subtract_end_line(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> NDArray[np.float64]:
    """``y`` minus the line through the mean of the points at each end of ``x``."""
    order = np.argsort(x, kind="stable")
    k = max(1, x.size // 20)
    lo, hi = order[:k], order[-k:]
    x0, y0 = float(np.mean(x[lo])), float(np.mean(y[lo]))
    x1, y1 = float(np.mean(x[hi])), float(np.mean(y[hi]))
    slope = (y1 - y0) / (x1 - x0) if x1 != x0 else 0.0
    return np.asarray(y - (y0 + slope * (x - x0)), dtype=float)


def _fit_window(
    x_data: NDArray[np.float64],
    y_data: NDArray[np.float64],
    position: float,
    hw: float,
    model: Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]],
    min_height: float,
    baseline: str,
) -> tuple[dict[str, Any] | None, str]:
    """One bounded peak fit in ``position ± hw``: the fit, or ``None`` and why."""
    mask = (x_data >= position - hw) & (x_data <= position + hw)
    x_seg, y_seg = x_data[mask], y_data[mask]
    if x_seg.size < 5:
        return None, "fewer than 5 points in the search window"
    if baseline == "linear":
        scale = float(np.max(np.abs(y_seg)))
        y_seg = _subtract_end_line(x_seg, y_seg)
        # What is left of a flat or straight scan is rounding noise, which a
        # peak shape can "fit" well: not a peak.
        if float(np.max(y_seg)) <= 1e-9 * scale:
            return None, "nothing rises above the linear baseline"

    peak_idx = int(np.argmax(y_seg))
    peak_h, peak_x = float(y_seg[peak_idx]), float(x_seg[peak_idx])
    if peak_h < min_height:
        return None, "highest point in the window is below the minimum height"
    # Without a baseline, an all-zero or constant window "fits" a vanishing or
    # pinned shape with R² near 1 at the window edge, which Follow would chase.
    if baseline == "none" and (peak_h <= 0 or float(np.ptp(y_seg)) <= 1e-9 * peak_h):
        return None, "nothing rises above zero: the window is empty or flat"

    p0 = [peak_h, peak_x, hw / 3.0]
    lower = [0.0, position - hw, 0.0]
    upper = [math.inf, position + hw, hw]
    try:
        r = curve_fit(x_seg, y_seg, model, p0, lower=lower, upper=upper)
    except (ValueError, FloatingPointError, np.linalg.LinAlgError):
        return None, "the fit failed"
    if r["R2"] <= 0.5:
        return None, "no peak-like shape in the window (R² ≤ 0.5)"
    return r, ""


def _extract_xy(
    ds: DataStruct | tuple[Any, Any] | list[Any], channel: int
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Pull (x, y) from a DataStruct (time / values[:, channel]) or an (x, y) pair."""
    if isinstance(ds, DataStruct):
        x = np.asarray(ds.time, dtype=float).ravel()
        values = np.asarray(ds.values, dtype=float)
        ch = min(channel, values.shape[1] - 1) if values.ndim == 2 else 0
        y = values[:, ch] if values.ndim == 2 else values.ravel()
        return x, np.asarray(y, dtype=float).ravel()
    if isinstance(ds, (tuple, list)) and len(ds) >= 2:
        return (
            np.asarray(ds[0], dtype=float).ravel(),
            np.asarray(ds[1], dtype=float).ravel(),
        )
    return np.empty(0), np.empty(0)


def track_peak(
    datasets: list[Any],
    seed_position: float,
    *,
    channel: int = 0,
    window: float = 0.0,
    shape: str = "gaussian",
    min_height: float = 0.0,
    follow: bool = True,
    baseline: str = "none",
) -> dict[str, Any]:
    """Track a peak across ``datasets`` from ``seed_position``. Port of trackPeak.

    Each dataset is a ``DataStruct`` or an ``(x, y)`` pair. ``window`` is the
    search half-width in x-units (0 → auto, 5% of the x-range). ``shape`` is
    ``"gaussian"`` or ``"lorentzian"``. Returns per-dataset ``center``/``height``/
    ``fwhm``/``area``/``R2`` (NaN where no acceptable peak was found), ``found``
    flags, and ``nDatasets``. ``channel`` is 0-based (MATLAB's is 1-based).

    ``baseline="linear"`` (default ``"none"``, MATLAB's behaviour) subtracts the
    straight line through the two ends of each search window before fitting, so
    a peak on a sloping or raised background is measured above it; ``height``,
    ``area`` and ``R2`` are then of the subtracted data. ``centerErr`` is the
    fit's 1-sigma on the position and ``reason`` says why a dataset has none.
    """
    if shape not in ("gaussian", "lorentzian"):
        raise ValueError(f'shape must be "gaussian" or "lorentzian", got "{shape}"')
    if baseline not in ("none", "linear"):
        raise ValueError(f'baseline must be "none" or "linear", got "{baseline}"')
    n = len(datasets)
    nan = float("nan")
    center = [nan] * n
    height = [nan] * n
    fwhm = [nan] * n
    area = [nan] * n
    r2 = [nan] * n
    found = [False] * n
    center_err = [nan] * n
    reason = [""] * n

    current_pos = float(seed_position)
    model = _gaussian if shape == "gaussian" else _lorentzian

    for i in range(n):
        x_data, y_data = _extract_xy(datasets[i], channel)
        if x_data.size < 5:
            reason[i] = "fewer than 5 points"
            continue

        hw = window if window > 0 else 0.05 * (float(np.max(x_data)) - float(np.min(x_data)))
        r, why = _fit_window(x_data, y_data, current_pos, hw, model, min_height, baseline)
        if r is not None and baseline == "linear":
            # A peak off the window's centre has a tail under one end, which tilts
            # the end line. Fit once more in a window centred on what was found.
            again, _ = _fit_window(
                x_data, y_data, float(r["params"][1]), hw, model, min_height, baseline)
            r = again or r
        if r is None:
            reason[i] = why
            continue

        params = r["params"]
        center[i] = float(params[1])
        height[i] = float(params[0])
        w = abs(float(params[2]))
        if shape == "gaussian":
            fwhm[i] = _FWHM_PER_SIGMA * w
            area[i] = float(params[0]) * w * math.sqrt(2.0 * math.pi)
        else:
            fwhm[i] = 2.0 * w
            area[i] = float(params[0]) * math.pi * w
        r2[i] = float(r["R2"])
        found[i] = True
        center_err[i] = float(r["errors"][1])
        if follow:
            current_pos = center[i]

    return {
        "center": center,
        "height": height,
        "fwhm": fwhm,
        "area": area,
        "R2": r2,
        "found": found,
        "centerErr": center_err,
        "reason": reason,
        "nDatasets": n,
    }
