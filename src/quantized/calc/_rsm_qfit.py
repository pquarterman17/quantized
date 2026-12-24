"""Full-covariance peak fit in (Qx, Qz) for ``calc/rsm_analyze``.

A peak's Q widths cannot come from an axis-aligned fit in (2theta, omega): a
peak aligned with Qx / Qz (finite thickness, lateral correlation - the normal
film) is SHEARED in angle space, and the axis-aligned fit mixes its two widths.
So the patch is fitted again at its own (Qx, Qz) points with a peak that may be
rotated: ``r^2 = d^T M d`` with ``M = L L^T`` (always positive definite), seeded
from the angle fit carried through the local Jacobian, ``J Sigma J^T``. The
reported FWHM along an axis is the extent of the half-maximum ellipse on it,
``k * sqrt(inv(M)[i, i])``. Pure calc layer.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

__all__ = ["fit_q_peak"]

_Arr = NDArray[np.float64]
_K_GAUSS = 2.0 * float(np.sqrt(2.0 * np.log(2.0)))  # sigma -> FWHM
_K_LORENTZ = 2.0  # half-width -> FWHM
_MAX_ELEMENT = 1e3  # of L, in units of the seed widths
_MIN_DIAG = 1e-2


def fit_q_peak(
    model: str,
    qx: _Arr,
    qz: _Arr,
    z: _Arr,
    centre: tuple[float, float],
    cov: _Arr,
    amp: float,
    bg: float,
) -> tuple[tuple[float, float], tuple[float, float], float] | None:
    """``((Qx, Qz), (FWHM_Qx, FWHM_Qz), sum of squared residuals)`` of the
    patch's peak, or None when it cannot be fitted (degenerate Q grid, centre run
    off the patch, no solution).

    ``centre`` / ``cov`` seed the fit: the angle fit's centre in Q and its
    covariance (in the ``model``'s width units) carried into Q."""
    widths = np.sqrt(np.maximum(np.diag(cov), 0.0))
    qxv, qzv, zv = qx.ravel(), qz.ravel(), z.ravel()
    if not (np.all(np.isfinite(widths)) and np.all(widths > 0) and np.all(np.isfinite(zv))):
        return None
    u = (qxv - centre[0]) / widths[0]
    v = (qzv - centre[1]) / widths[1]
    if not (np.all(np.isfinite(u)) and np.all(np.isfinite(v))):
        return None
    rho = float(np.clip(cov[0, 1] / (widths[0] * widths[1]), -0.99, 0.99))
    chol = np.linalg.cholesky(np.linalg.inv(np.array([[1.0, rho], [rho, 1.0]])))
    span = max(float(zv.max() - zv.min()), float(np.finfo(float).tiny))
    pv = model == "2D Pseudo-Voigt"

    def residual(p: _Arr) -> _Arr:
        du, dv = u - p[1], v - p[2]
        r2 = (p[3] * du + p[4] * dv) ** 2 + (p[5] * dv) ** 2
        if model == "2D Lorentzian":
            shape = 1.0 / (1.0 + r2)
        elif pv:
            eta = p[7]
            shape = eta / (1.0 + r2) + (1.0 - eta) * np.exp(-0.5 * r2)
        else:
            shape = np.exp(-0.5 * r2)
        return np.asarray((p[0] * shape + p[6] - zv) / span, dtype=float)

    a0 = max(amp, span * 1e-3)
    p0 = [a0, 0.0, 0.0, chol[0, 0], chol[1, 0], chol[1, 1], bg]
    lb = [0.0, float(u.min()), float(v.min()), _MIN_DIAG, -_MAX_ELEMENT, _MIN_DIAG,
          bg - 10 * span]
    ub = [10 * a0, float(u.max()), float(v.max()), _MAX_ELEMENT, _MAX_ELEMENT, _MAX_ELEMENT,
          bg + 10 * span]
    scale = [a0, 1.0, 1.0, 1.0, 1.0, 1.0, span]
    if pv:
        p0, lb, ub, scale = [*p0, 0.5], [*lb, 0.0], [*ub, 1.0], [*scale, 1.0]
    if not (np.all(np.array(lb) < np.array(ub)) and zv.size > len(p0)):
        return None
    try:
        sol = least_squares(
            residual, np.clip(p0, lb, ub), bounds=(lb, ub), x_scale=scale,
            ftol=1e-12, xtol=1e-12, gtol=1e-12,
        )
    except (ValueError, np.linalg.LinAlgError):
        return None
    p = sol.x
    on_edge = any(min(p[i] - lb[i], ub[i] - p[i]) <= 1e-6 * (ub[i] - lb[i]) for i in (1, 2))
    if not sol.success or on_edge or p[0] <= 0:
        return None
    lower = np.array([[p[3], 0.0], [p[4], p[5]]])
    # r^2 = |L^T d|^2 with L lower-triangular, so inv(M) = inv(L L^T).
    sigma = np.linalg.inv(lower @ lower.T)
    eta = float(p[7]) if pv else (1.0 if model == "2D Lorentzian" else 0.0)
    k = eta * _K_LORENTZ + (1.0 - eta) * _K_GAUSS
    fwhm = k * widths * np.sqrt(np.diag(sigma))
    at = (centre[0] + float(p[1]) * float(widths[0]), centre[1] + float(p[2]) * float(widths[1]))
    ssr = float(np.sum(sol.fun**2)) * span**2
    return at, (float(fwhm[0]), float(fwhm[1])), ssr
