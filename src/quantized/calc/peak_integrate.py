"""Integrate-only peak analysis: areas / centroid / FWHM without a fit.

ORIGIN_GAP_PLAN #32 backend — per-region trapezoidal integration over a
local shoulder-to-shoulder linear baseline (or none), plus the %-area
deconvolution table. Wizard page 5's "integrate instead of fit" path.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.peak_tangent import tangent_baseline

__all__ = ["integrate_peaks", "integrate_windows"]


def _fwhm(xm: NDArray[np.float64], net: NDArray[np.float64], height: float) -> float:
    """Full width at half the (net) maximum via linear-interp crossings."""
    if height <= 0:
        return float("nan")
    half = height / 2.0
    above = net >= half
    if not above.any():
        return float("nan")
    i = int(np.argmax(above))
    j = int(len(above) - 1 - np.argmax(above[::-1]))
    # left crossing between i-1 and i (exact when the edge point sits on half)
    if i == 0:
        left = float(xm[0])
    else:
        f = (half - net[i - 1]) / (net[i] - net[i - 1])
        left = float(xm[i - 1] + f * (xm[i] - xm[i - 1]))
    if j == len(net) - 1:
        right = float(xm[-1])
    else:
        f = (half - net[j + 1]) / (net[j] - net[j + 1])
        right = float(xm[j + 1] - f * (xm[j + 1] - xm[j]))
    return right - left


def _kept_sorted(
    x: ArrayLike, y: ArrayLike, baseline: str
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Validate the call and return the finite (x, y) pairs sorted by x."""
    if baseline not in ("linear", "none", "tangent"):
        raise ValueError(f'baseline must be "linear", "none" or "tangent", got "{baseline}"')
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    if xv.size != yv.size:
        raise ValueError("x and y must have the same length")
    finite = np.isfinite(xv) & np.isfinite(yv)
    xv, yv = xv[finite], yv[finite]
    order = np.argsort(xv, kind="stable")
    return xv[order], yv[order]


def _moment_net(xm: NDArray[np.float64], ym: NDArray[np.float64]) -> NDArray[np.float64]:
    """The signal the centroid weighs under a linear baseline: the line through the
    mean of the outer 5 % of samples at each end (at least one). The two single
    end samples tilt the baseline by their noise, and a signed first moment feels
    every bit of that tilt."""
    k = max(1, xm.size // 20)
    x0, x1 = float(np.mean(xm[:k])), float(np.mean(xm[-k:]))
    y0, y1 = float(np.mean(ym[:k])), float(np.mean(ym[-k:]))
    slope = (y1 - y0) / (x1 - x0) if x1 != x0 else 0.0
    return np.asarray(ym - (y0 + slope * (xm - x0)), dtype=float)


def _integrate_window(
    xm: NDArray[np.float64], ym: NDArray[np.float64], lo: float, hi: float, baseline: str
) -> dict[str, Any]:
    """One window's net area, centroid, height, position and FWHM (>= 3 points)."""
    if baseline == "tangent":
        base, _ = tangent_baseline(xm, ym)
    elif baseline == "linear":
        slope = (ym[-1] - ym[0]) / (xm[-1] - xm[0]) if xm[-1] != xm[0] else 0.0
        base = ym[0] + slope * (xm - xm[0])
    else:
        base = np.zeros_like(ym)
    net = ym - base
    area = float(np.trapezoid(net, xm))
    # First moment of the SIGNED net signal: noise averages out. (Weighting by |net|
    # rectified it and pulled the centroid towards the middle of the window.)
    weight = _moment_net(xm, ym) if baseline == "linear" else net
    total = float(np.trapezoid(weight, xm))
    centroid = float(np.trapezoid(xm * weight, xm) / total) if total != 0 else float("nan")
    if not xm[0] <= centroid <= xm[-1]:
        centroid = float("nan")  # positive and negative lobes cancel: no centroid
    i_max = int(np.argmax(net))
    height = float(net[i_max])
    return {
        "region": [lo, hi],
        "area": area,
        "centroid": centroid,
        "height": height,
        "position": float(xm[i_max]),
        "fwhm": _fwhm(xm, net, height),
        "n_points": int(xm.size),
    }


def integrate_peaks(
    x: ArrayLike,
    y: ArrayLike,
    regions: list[tuple[float, float]],
    *,
    baseline: str = "linear",
) -> dict[str, Any]:
    """Integrate each x-region of a trace without fitting a model.

    ``baseline='linear'`` subtracts the straight line through the region's
    endpoints (shoulder-to-shoulder — standard manual peak integration);
    ``'none'`` integrates the raw trace; ``'tangent'`` subtracts the line tangent
    to the data on both flanks of the peak (calc.peak_tangent: the lower
    convex hull edge spanning the apex; a window without an interior apex is
    refused). Per region: net area (trapezoid),
    centroid (first moment of the signed net signal; NaN when that falls outside
    the region; under ``'linear'`` its baseline runs through the average of the
    outer 5 % of samples at each end, so end-sample noise does not move it), net
    height + its position, FWHM of the net signal, and the percent of the summed
    area (the deconvolution table).
    """
    if not regions:
        raise ValueError("integrate_peaks needs at least one region")
    xv, yv = _kept_sorted(x, y, baseline)

    peaks: list[dict[str, Any]] = []
    for k, (r0, r1) in enumerate(regions):
        lo, hi = (r0, r1) if r0 <= r1 else (r1, r0)
        mask = (xv >= lo) & (xv <= hi)
        if int(mask.sum()) < 3:
            raise ValueError(f"region {k} [{lo:g}, {hi:g}] contains fewer than 3 points")
        try:
            peaks.append(_integrate_window(xv[mask], yv[mask], lo, hi, baseline))
        except ValueError as exc:
            raise ValueError(f"region {k} [{lo:g}, {hi:g}]: {exc}") from exc

    total = sum(p["area"] for p in peaks)
    for p in peaks:
        p["area_pct"] = 100.0 * p["area"] / total if total != 0 else float("nan")
    return {"peaks": peaks, "total_area": total, "baseline": baseline}


def integrate_windows(
    x: ArrayLike,
    y: ArrayLike,
    regions: list[tuple[float, float]],
    *,
    baseline: str = "linear",
) -> dict[str, Any]:
    """Like :func:`integrate_peaks`, but each window stands alone.

    A window that cannot be integrated (no kept point in it, fewer than 3, a
    tangent without an apex) comes back as ``{"ok": False, "error": ..., "n_points": n}``
    with NaN numbers, and every other window is still integrated. ``area_pct``
    and ``total_area`` cover the windows that integrated. The window number in
    a message is 1-based, as the window list on screen is.
    """
    if not regions:
        raise ValueError("integrate_windows needs at least one region")
    xv, yv = _kept_sorted(x, y, baseline)
    nan = float("nan")
    peaks: list[dict[str, Any]] = []
    for k, (r0, r1) in enumerate(regions):
        lo, hi = (r0, r1) if r0 <= r1 else (r1, r0)
        n = int(((xv >= lo) & (xv <= hi)).sum())
        entry: dict[str, Any] = {"region": [lo, hi], "n_points": n}
        try:
            if n == 0:
                raise ValueError("no kept points in the window")
            if n < 3:
                noun = "point" if n == 1 else "points"
                raise ValueError(f"only {n} kept {noun} in the window, 3 are needed")
            mask = (xv >= lo) & (xv <= hi)
            entry |= _integrate_window(xv[mask], yv[mask], lo, hi, baseline)
            entry["ok"] = True
        except ValueError as exc:
            entry |= {"ok": False, "error": f"window {k + 1} [{lo:g}, {hi:g}]: {exc}",
                      "area": nan, "centroid": nan, "height": nan, "position": nan,
                      "fwhm": nan}
        peaks.append(entry)
    total = sum(p["area"] for p in peaks if p["ok"])
    for p in peaks:
        p["area_pct"] = (100.0 * p["area"] / total) if p["ok"] and total != 0 else nan
    return {"peaks": peaks, "total_area": total if any(p["ok"] for p in peaks) else nan,
            "baseline": baseline}
