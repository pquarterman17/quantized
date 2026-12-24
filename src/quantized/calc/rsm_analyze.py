"""RSM peak extraction. Port of MATLAB ``fitting.rsmAnalyze``.

Finds the brightest peaks in a reciprocal-space map and fits each to a 2D peak
model, returning centres / FWHM in angle space (2theta, omega) and — when the
map carries Q-space grids — in reciprocal space (Qx, Qz). The two brightest are
labelled ``substrate`` / ``film`` so the result feeds ``calc/rsm.rsm_strain``.

Pipeline (matches the MATLAB method):
  1. Separable Gaussian smooth to suppress single-pixel noise.
  2. 3x3 non-max suppression above ``threshold * max`` with a greedy
     min-separation filter, brightest first.
  3. Per peak: extract a ``fit_window`` patch and fit it with
     the ``calc/surface_models`` peak shape on the angle grids; when Q grids are
     present, also refit there with a rotated peak (``_rsm_qfit``) and report the
     Q values of the better of the two.
  4. FWHM from the fit (Gaussian sigma -> 2.355 sigma; Lorentzian w -> 2w;
     Pseudo-Voigt -> eta-weighted blend).

Pure calc layer — ndarray/DataStruct in -> dict out; no fastapi/pydantic.
"""

from __future__ import annotations

import sys
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.optimize import least_squares
from scipy.signal import convolve2d

from quantized.calc._rsm_grid import grid_alignment
from quantized.calc._rsm_qfit import fit_q_peak
from quantized.calc.surface_models import get_surface_model
from quantized.datastruct import DataStruct

__all__ = ["rsm_analyze", "rsm_grids_from_datastruct"]

_EPS = sys.float_info.epsilon
_FIT_MODELS = ("2D Gaussian", "2D Lorentzian", "2D Pseudo-Voigt")


def _gaussian_smooth_2d(img: NDArray[np.float64], sigma: float) -> NDArray[np.float64]:
    """Separable 1D Gaussian smoothing (MATLAB ``conv2(k, k, I, 'same')``)."""
    r = max(1, int(np.ceil(3 * sigma)))
    x = np.arange(-r, r + 1, dtype=float)
    k = np.exp(-(x**2) / (2 * sigma**2))
    k = k / k.sum()
    kernel = np.outer(k, k)
    out = convolve2d(img, kernel, mode="same", boundary="fill", fillvalue=0.0)
    return np.asarray(out, dtype=float)


def _find_local_maxima(
    img: NDArray[np.float64], thresh: float, min_sep: int
) -> list[tuple[int, int]]:
    """3x3 non-max suppression (interior cells) + greedy min-separation, brightest first."""
    n, m = img.shape
    cands: list[tuple[float, int, int]] = []
    for r in range(1, n - 1):
        for c in range(1, m - 1):
            v = float(img[r, c])
            if v < thresh:
                continue
            if v >= float(img[r - 1 : r + 2, c - 1 : c + 2].max()):  # >= so plateaus give one peak
                cands.append((v, r, c))
    cands.sort(key=lambda t: -t[0])  # brightest first

    kept: list[tuple[int, int]] = []
    for _, r, c in cands:
        if all((r - rk) ** 2 + (c - ck) ** 2 >= min_sep**2 for rk, ck in kept):
            kept.append((r, c))
    return kept


def _patch_indices(shape: tuple[int, int], rc: int, cc: int, half: int) -> tuple[range, range]:
    n, m = shape
    rows = range(max(0, rc - half), min(n, rc + half + 1))
    cols = range(max(0, cc - half), min(m, cc + half + 1))
    return rows, cols


def _try_fit(
    model: str, xg: NDArray[np.float64], yg: NDArray[np.float64], zg: NDArray[np.float64]
) -> dict[str, Any] | None:
    """Fit a patch with patch-scoped guess + bounds (MATLAB ``tryFit``'s values).

    Solved with bounded trust-region least squares in coordinates relative to
    the starting pixel. ``surface_fit``'s bounded simplex maps a start in the
    middle of its bounds to ~0, where its initial step is nearly zero -- and a
    patch is centred on its brightest pixel, so centres could stay ON that
    pixel (an error of up to half a step, straight into the strain).
    """
    x = xg.ravel()
    y = yg.ravel()
    z = zg.ravel()
    idx = int(np.argmax(z))
    amp, bg = float(z.max()), float(z.min())
    a0 = max(amp - bg, _EPS)
    x0, y0 = float(x[idx]), float(y[idx])
    x_min, x_max = float(x.min()) - x0, float(x.max()) - x0
    y_min, y_max = float(y.min()) - y0, float(y.max()) - y0
    x_rng = max(x_max - x_min, _EPS)
    y_rng = max(y_max - y_min, _EPS)
    sx0, sy0 = x_rng / 6, y_rng / 6
    z_span = max(amp - bg, _EPS)

    p0 = [a0, 0.0, sx0, 0.0, sy0, bg]
    lb = [0.0, min(x_min, -_EPS), x_rng / 100, min(y_min, -_EPS), y_rng / 100, bg - 10 * z_span]
    ub = [10 * a0, max(x_max, _EPS), 2 * x_rng, max(y_max, _EPS), 2 * y_rng, bg + 10 * z_span]
    if model == "2D Pseudo-Voigt":
        p0, lb, ub = [*p0, 0.5], [*lb, 0.0], [*ub, 1.0]
    if z.size <= len(p0):
        return None
    func = get_surface_model(model).func
    dx, dy = x - x0, y - y0

    def residual(p: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray((func(p, dx, dy) - z) / z_span, dtype=float)

    try:
        sol = least_squares(
            residual, p0, bounds=(lb, ub), x_scale=[a0, x_rng, x_rng, y_rng, y_rng, z_span, 1.0][
                : len(p0)
            ], ftol=1e-12, xtol=1e-12, gtol=1e-12,
        )
    except (ValueError, np.linalg.LinAlgError):
        return None
    params = np.asarray(sol.x, dtype=float)
    params[1] += x0
    params[3] += y0
    return {"params": params, "ssr": float(np.sum(np.asarray(sol.fun) ** 2)) * z_span**2}


_FWHM_K = 2 * np.sqrt(2 * np.log(2))  # sigma -> FWHM


def _unpack_fit(fit: dict[str, Any], model: str) -> tuple[float, float, float, float, float, float]:
    """-> (cx, cy, fwx, fwy, amp, bg) with model-specific FWHM."""
    p = fit["params"]
    amp, cx, cy, bg = float(p[0]), float(p[1]), float(p[3]), float(p[5])
    wx, wy = abs(float(p[2])), abs(float(p[4]))
    if model == "2D Gaussian":
        return cx, cy, _FWHM_K * wx, _FWHM_K * wy, amp, bg
    if model == "2D Lorentzian":
        return cx, cy, 2 * wx, 2 * wy, amp, bg
    # Pseudo-Voigt: eta-weighted blend of Lorentzian (2w) and Gaussian (k·w).
    eta = min(max(float(p[6]), 0.0), 1.0)
    fwx = eta * (2 * wx) + (1 - eta) * (_FWHM_K * wx)
    fwy = eta * (2 * wy) + (1 - eta) * (_FWHM_K * wy)
    return cx, cy, fwx, fwy, amp, bg


def _to_q(
    q: NDArray[np.float64], dx: NDArray[np.float64], dy: NDArray[np.float64]
) -> tuple[float, float, float]:
    """(centre, dQ/d2theta, dQ/domega) of one Q component at the fitted angles.

    Q is a smooth exact function of the two angles, so a local quadratic over
    the patch evaluates it and its slopes at the fitted centre (``dx = dy = 0``).
    """
    x, y = dx.ravel(), dy.ravel()
    design = np.column_stack([np.ones_like(x), x, y, x * x, x * y, y * y])
    c, *_ = np.linalg.lstsq(design, q.ravel(), rcond=None)
    return float(c[0]), float(c[1]), float(c[2])


def _q_peak(
    model: str,
    qx: NDArray[np.float64],
    qz: NDArray[np.float64],
    z: NDArray[np.float64],
    dx: NDArray[np.float64],
    dy: NDArray[np.float64],
    fit: dict[str, Any],
    *,
    refit_in_q: bool,
) -> tuple[list[float], list[float]]:
    """(centre_Q, fwhm_Q), from whichever representation explains the patch better.

    The angle-space fit carried through the local Jacobian J (centre Q(angles),
    Sigma_Q = J Sigma J^T; the only one without ``refit_in_q``) is exact for a
    peak aligned in (2theta, omega); a
    rotated-peak fit in (Qx, Qz) (``_rsm_qfit``) is exact for one aligned or
    tilted in Q. The one with the smaller residual is reported.
    """
    p = fit["params"]
    qx0, ax, ay = _to_q(qx, dx, dy)
    qz0, bx, by = _to_q(qz, dx, dy)
    jac = np.array([[ax, ay], [bx, by]])
    cov = jac @ np.diag([float(p[2]) ** 2, float(p[4]) ** 2]) @ jac.T
    refit = fit_q_peak(model, qx, qz, z, (qx0, qz0), cov, float(p[0]), float(p[5])) if (
        refit_in_q) else None
    if refit is not None and refit[2] < fit["ssr"]:
        return list(refit[0]), list(refit[1])
    _, _, fwx, fwy, _, _ = _unpack_fit(fit, model)
    return [qx0, qz0], [float(np.hypot(jac[i, 0] * fwx, jac[i, 1] * fwy)) for i in (0, 1)]


def _classify(rank: int, n_requested: int) -> str:
    if n_requested >= 2 and rank == 1:
        return "substrate"
    if n_requested >= 2 and rank == 2:
        return "film"
    return "unknown"


def rsm_analyze(
    intensity: ArrayLike,
    axis1: ArrayLike,
    axis2: ArrayLike,
    *,
    qx: ArrayLike | None = None,
    qz: ArrayLike | None = None,
    n_peaks: int = 2,
    threshold: float = 0.01,
    smooth_sigma: float = 1.5,
    min_separation: int = 4,
    fit_window: int = 6,
    fit_model: str = "2D Gaussian",
    intensity_unit: str = "cps",
) -> dict[str, Any]:
    """Find + fit the brightest peaks in an RSM ``intensity`` grid.

    ``intensity`` is ``(N, M)`` with row axis ``axis1`` (omega, length N) and
    column axis ``axis2`` (2theta, length M); either may instead be a per-point
    ``(N, M)`` grid (snapshot / coupled maps). Optional ``qx``/``qz`` are ``(N, M)``
    reciprocal-space grids; when given, each peak is refit there too. Returns a
    dict with ``peaks`` (centre_angle ``[omega, 2theta]``, centre_Q ``[Qx, Qz]``,
    fwhm_angle, fwhm_Q, amplitude, background, classification, rank),
    ``n_peaks_found``, ``intensity_unit``, ``used_q_space``.
    """
    if fit_model not in _FIT_MODELS:
        raise ValueError(f"fit_model must be one of {_FIT_MODELS}, got {fit_model!r}")
    img = np.asarray(intensity, dtype=float)
    if img.ndim != 2:
        raise ValueError(f"intensity must be 2-D, got {img.ndim}-D")
    ax1 = np.asarray(axis1, dtype=float)
    ax2 = np.asarray(axis2, dtype=float)
    n, m = img.shape
    if ax1.shape != img.shape and ax1.size != n or ax2.shape != img.shape and ax2.size != m:
        raise ValueError(f"axis1/axis2 ({ax1.size}/{ax2.size}) must match intensity {n}x{m}")
    omega_all = ax1 if ax1.shape == img.shape else np.broadcast_to(ax1.reshape(n, 1), img.shape)
    tth_all = ax2 if ax2.shape == img.shape else np.broadcast_to(ax2.reshape(1, m), img.shape)
    has_q = qx is not None and qz is not None
    qx_g = np.asarray(qx, dtype=float) if qx is not None else None
    qz_g = np.asarray(qz, dtype=float) if qz is not None else None

    smoothed = _gaussian_smooth_2d(img, smooth_sigma)
    thresh = threshold * float(smoothed.max())
    maxima = _find_local_maxima(smoothed, thresh, min_separation)[:n_peaks]

    peaks: list[dict[str, Any]] = []
    for rc, cc in maxima:
        prows, pcols = _patch_indices(img.shape, rc, cc, fit_window)
        ix = np.ix_(list(prows), list(pcols))
        z_patch = img[ix]
        tth_grid, omega_grid = tth_all[ix], omega_all[ix]
        fit_a = _try_fit(fit_model, tth_grid, omega_grid, z_patch)
        if fit_a is None:
            continue
        cx, cy, fwx, fwy, amp, bg = _unpack_fit(fit_a, fit_model)

        centre_q = [float("nan"), float("nan")]
        fwhm_q = [float("nan"), float("nan")]
        if has_q and qx_g is not None and qz_g is not None:
            # A peak cut off by the map's edge leaves the rotated Q fit free to
            # extrapolate (5x6 snapshot frame: FWHM 0.085 for a half-max region 0.026).
            top_r, top_c = np.unravel_index(int(np.argmax(z_patch)), z_patch.shape)
            cut = prows[top_r] in (0, img.shape[0] - 1) or pcols[top_c] in (0, img.shape[1] - 1)
            centre_q, fwhm_q = _q_peak(
                fit_model, qx_g[ix], qz_g[ix], z_patch, tth_grid - cx, omega_grid - cy, fit_a,
                refit_in_q=not cut,
            )

        rank = len(peaks) + 1
        peaks.append(
            {
                "rank": rank,
                "centre_angle": [cy, cx],  # [omega, 2theta]
                "centre_Q": centre_q,
                "fwhm_angle": [fwy, fwx],
                "fwhm_Q": fwhm_q,
                "amplitude": amp,
                "background": bg,
                "classification": _classify(rank, n_peaks),
            }
        )

    return {
        "peaks": peaks,
        "n_peaks_found": len(peaks),
        "intensity_unit": intensity_unit,
        "used_q_space": has_q,
    }


def rsm_grids_from_datastruct(ds: DataStruct) -> dict[str, Any]:
    """Reshape a scattered RSM ``DataStruct`` (from ``io/xrdml`` 2D) back to grids.

    Returns ``{"intensity", "axis1", "axis2", "qx", "qz", "intensity_unit"}``
    ready for :func:`rsm_analyze`. Raises if the dataset is not a 2D RSM.
    """
    if not ds.metadata.get("is2D"):
        raise ValueError("DataStruct is not a 2D RSM (metadata.is2D is not set)")
    shape = ds.metadata.get("map_shape")
    if not shape or len(shape) != 2:
        raise ValueError("RSM DataStruct is missing a valid map_shape")
    n, m = int(shape[0]), int(shape[1])
    intensity = ds.column("Intensity").reshape(n, m)
    tt = ds.column("2Theta").reshape(n, m)
    axis1_name = str(ds.metadata.get("axis1_name", "Omega"))
    sec = ds.column(axis1_name).reshape(n, m)
    align = grid_alignment(tt, sec)
    # One vector per axis on a mesh; the full grid where a line is not one angle.
    axis2 = tt[0, :] if align["tt_by_column"] else tt
    axis1 = sec[:, 0] if align["sec_by_row"] else sec
    grids: dict[str, Any] = {
        "intensity": intensity,
        "axis1": axis1,
        "axis2": axis2,
        "qx": None,
        "qz": None,
        "intensity_unit": ds.units[ds.labels.index("Intensity")],
    }
    if "Qx" in ds.labels and "Qz" in ds.labels:
        grids["qx"] = ds.column("Qx").reshape(n, m)
        grids["qz"] = ds.column("Qz").reshape(n, m)
    return grids
