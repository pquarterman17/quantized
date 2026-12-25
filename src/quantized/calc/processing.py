"""Pure data-processing utilities. Ports of MATLAB +utilities functions.

Column-wise operations on 1-D vectors or 2-D (samples x channels) arrays.
Pure layer — no fastapi/pydantic imports.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from scipy import integrate

from .repeated_readings import group_means, reading_groups

__all__ = [
    "cumulative_integral",
    "derivative",
    "log_derivative",
    "normalize",
    "smooth_data",
]


def _as_columns(y: NDArray[np.float64]) -> tuple[NDArray[np.float64], bool]:
    arr = np.asarray(y, dtype=float)
    if arr.ndim == 1:
        return arr.reshape(-1, 1), True
    return arr, False


def normalize(
    y: NDArray[np.float64],
    *,
    method: str = "range",
    out_range: tuple[float, float] = (0.0, 1.0),
) -> NDArray[np.float64]:
    """Per-column normalization. method = 'range' | 'peak' | 'zscore'.

    Port of utilities.normalize (zscore uses sample std, ddof=1).
    """
    if method not in ("range", "peak", "zscore"):
        raise ValueError(f"method must be range/peak/zscore, got {method!r}")
    mat, was_1d = _as_columns(y)
    out = np.full(mat.shape, np.nan)
    lo_out, hi_out = out_range
    for c in range(mat.shape[1]):
        col = mat[:, c]
        if col.size == 0:  # empty column: nothing to normalize (np.nanmin would raise)
            out[:, c] = col
            continue
        if method == "range":
            lo = np.nanmin(col)
            hi = np.nanmax(col)
            span = hi - lo
            out[:, c] = lo_out if span == 0 else lo_out + (col - lo) / span * (hi_out - lo_out)
        elif method == "peak":
            pk = np.nanmax(np.abs(col))
            out[:, c] = col if pk == 0 else col / pk
        else:  # zscore
            mu = np.nanmean(col)
            sg = np.nanstd(col, ddof=1)
            out[:, c] = (col - mu) if sg == 0 else (col - mu) / sg
    return out.ravel() if was_1d else out


def _matlab_gradient(f: NDArray[np.float64], x: NDArray[np.float64]) -> NDArray[np.float64]:
    """Replicate MATLAB ``gradient(F, X)`` exactly (simple central differences).

    Interior: (f[i+1]-f[i-1])/(x[i+1]-x[i-1]); ends: one-sided. (numpy.gradient
    uses a different non-uniform formula, so it is NOT used here.)
    """
    n = f.size
    g = np.empty(n)
    if n == 0:
        return g
    if n == 1:
        g[0] = 0.0
        return g
    g[0] = (f[1] - f[0]) / (x[1] - x[0])
    g[-1] = (f[-1] - f[-2]) / (x[-1] - x[-2])
    if n > 2:
        g[1:-1] = (f[2:] - f[:-2]) / (x[2:] - x[:-2])
    return g


def _grouped_gradient(f: NDArray[np.float64], x: NDArray[np.float64]) -> NDArray[np.float64]:
    """``_matlab_gradient`` of group means; where a sweep turns round on a repeated x (the two
    neighbours are then the same x) the slope is one-sided, never 0/0."""
    g = _matlab_gradient(f, x)
    turn = np.flatnonzero(np.diff(np.sign(np.diff(x)))) + 1
    g[turn] = (f[turn] - f[turn - 1]) / (x[turn] - x[turn - 1])
    return g


def derivative(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    order: int = 1,
    pre_smooth: int = 0,
) -> NDArray[np.float64]:
    """Numerical derivative dy/dx (order 1 or 2). Port of utilities.derivative.

    With ``pre_smooth > 0`` the signal is gaussian-smoothed (window = pre_smooth)
    before differentiating, matching the MATLAB ``PreSmooth`` option.
    """
    if order not in (1, 2):
        raise ValueError("order must be 1 or 2")
    xv = np.asarray(x, dtype=float).ravel()
    mat, was_1d = _as_columns(y)
    if xv.size != mat.shape[0]:
        raise ValueError(f"x length ({xv.size}) must match y rows ({mat.shape[0]})")
    if pre_smooth > 0:
        smoothed = smooth_data(mat, method="gaussian", window=pre_smooth)
        mat = smoothed if smoothed.ndim == 2 else smoothed.reshape(-1, 1)
    out = np.zeros(mat.shape)
    # Repeated readings at one x (several moments per set temperature): differentiate the mean
    # reading at each x and show it on every row of its group, not noise over an almost-zero dx.
    gid = reading_groups(xv)
    for c in range(mat.shape[1]):
        if gid is None:
            d = _matlab_gradient(mat[:, c], xv)
            if order == 2:
                d = _matlab_gradient(d, xv)
        else:
            xm = group_means(xv, gid)
            d = _grouped_gradient(group_means(mat[:, c], gid), xm)
            if order == 2:
                d = _grouped_gradient(d, xm)
            d = d[gid]
        out[:, c] = d
    return out.ravel() if was_1d else out


def cumulative_integral(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> NDArray[np.float64]:
    """Cumulative trapezoidal integral (leading 0). Port of utilities.cumulativeIntegral.

    NaNs are treated as 0 during integration and restored as NaN in the output.
    """
    xv = np.asarray(x, dtype=float).ravel()
    mat, was_1d = _as_columns(y)
    if xv.size != mat.shape[0]:
        raise ValueError(f"x length ({xv.size}) must match y rows ({mat.shape[0]})")
    out = np.zeros(mat.shape)
    for c in range(mat.shape[1]):
        col = mat[:, c].copy()
        nan_mask = np.isnan(col)
        col[nan_mask] = 0.0
        out[:, c] = integrate.cumulative_trapezoid(col, xv, initial=0.0)
        out[nan_mask, c] = np.nan
    return out.ravel() if was_1d else out


def log_derivative(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> NDArray[np.float64]:
    """Logarithmic derivative (x/y)·dy/dx. Port of utilities.logDerivative.

    NaN where x<=0 or y<=0 (log undefined). PreSmooth not yet supported.
    """
    xv = np.asarray(x, dtype=float).ravel()
    mat, was_1d = _as_columns(y)
    if xv.size != mat.shape[0]:
        raise ValueError(f"x length ({xv.size}) must match y rows ({mat.shape[0]})")
    out = np.full(mat.shape, np.nan)
    gid = reading_groups(xv)  # repeated readings at one x: as in ``derivative``
    for c in range(mat.shape[1]):
        col = mat[:, c]
        xm, ym = (xv, col) if gid is None else (group_means(xv, gid), group_means(col, gid))
        dydx = (_matlab_gradient if gid is None else _grouped_gradient)(ym, xm)
        valid = (xm > 0) & (ym > 0)
        ratio = np.full(xm.size, np.nan)
        ratio[valid] = (xm[valid] / ym[valid]) * dydx[valid]
        out[:, c] = ratio if gid is None else ratio[gid]
    return out.ravel() if was_1d else out


def check_savgol_window(n: int, half_width: int) -> None:
    """Refuse a Savitzky-Golay window longer than the data (``2*half_width + 1 > n``).

    The one predicate every smoothing entry point calls: the window used to be clamped
    silently, so the values came back unsmoothed while the run read "completed"."""
    if 2 * half_width + 1 > n:
        raise ValueError(
            f"Savitzky-Golay window ({2 * half_width + 1} points) is longer than the data "
            f"({n} points): use a smaller smoothing window"
        )


def smooth_data(
    y: NDArray[np.float64],
    *,
    method: str = "moving",
    window: int = 5,
    poly_order: int = 2,
) -> NDArray[np.float64]:
    """Column-wise smoothing. Port of utilities.smoothData.

    ``window`` is the half-width (full window = ``2*window + 1``). Methods:

    - ``'moving'``: boxcar average, reflect-padded at the edges.
    - ``'gaussian'``: Gaussian kernel (sigma = hw/2), reflect-padded.
    - ``'savitzky-golay'``: SG convolution interior + per-point polynomial fits
      over the boundary window at each edge (matches MATLAB's edge handling).

    The moving/gaussian half-width is clamped to ``n-1`` per column; columns shorter
    than 2 are returned unchanged. A Savitzky-Golay window longer than a column
    raises ``ValueError`` (:func:`check_savgol_window`) instead of being clamped.
    """
    if method not in ("moving", "gaussian", "savitzky-golay"):
        raise ValueError("method must be moving/gaussian/savitzky-golay")
    hw = window
    if method == "savitzky-golay" and poly_order >= 2 * hw + 1:
        raise ValueError(f"poly_order ({poly_order}) must be < window width ({2 * hw + 1})")

    mat, was_1d = _as_columns(y)
    out = np.full(mat.shape, np.nan)
    for c in range(mat.shape[1]):
        col = mat[:, c]
        n = col.size
        if method == "savitzky-golay" and n >= 2:
            check_savgol_window(n, hw)
        hwc = min(hw, n - 1)
        if hwc < 1:
            out[:, c] = col
            continue

        if method == "savitzky-golay":
            out[:, c] = _savgol_column(col, hwc, min(poly_order, 2 * hwc))
        else:
            w_len = 2 * hwc + 1
            if method == "moving":
                kernel = np.ones(w_len) / w_len
            else:  # gaussian
                sigma = hwc / 2.0
                t = np.arange(-hwc, hwc + 1, dtype=float)
                kernel = np.exp(-(t**2) / (2.0 * sigma**2))
                kernel = kernel / kernel.sum()
            left = col[1 : hwc + 1][::-1]
            right = col[n - 1 - hwc : n - 1][::-1]
            padded = np.concatenate([left, col, right])
            out[:, c] = np.convolve(padded, kernel, mode="valid")[:n]
    return out.ravel() if was_1d else out


def savgol_basis(half_width: int, poly_ord: int) -> NDArray[np.float64]:
    """Orthonormal basis ``Q`` of the polynomials up to ``poly_ord`` on the
    ``2*half_width + 1`` window rows: ``Q @ Q.T @ y`` is the least-squares fit.

    Legendre columns on [-1, 1] plus QR. The normal equations on raw offsets lose
    every digit for a wide window or a high order (500 rows, order 5: off by a
    third of the signal)."""
    t = np.linspace(-1.0, 1.0, 2 * half_width + 1)
    q, _ = np.linalg.qr(np.polynomial.legendre.legvander(t, poly_ord))
    return np.asarray(q, dtype=float)


def _savgol_column(col: NDArray[np.float64], hwc: int, poly_ord: int) -> NDArray[np.float64]:
    """One column of Savitzky-Golay smoothing (interior kernel + polynomial edges).

    The column holds at least one window (:func:`check_savgol_window`)."""
    n = col.size
    w_len = 2 * hwc + 1
    q = savgol_basis(hwc, poly_ord)
    int_kernel = q @ q[hwc]
    out = np.convolve(col, int_kernel[::-1], mode="same")
    # Edges: one polynomial fit over the boundary window, evaluated per point.
    out[:hwc] = q[:hwc] @ (q.T @ col[:w_len])
    out[n - hwc :] = q[hwc + 1 :] @ (q.T @ col[n - w_len :])
    return np.asarray(out, dtype=float)
