"""Curie-Weiss with a temperature-independent term, and the errors of the straight-line fit.

Pure calc layer. A measured susceptibility is ``chi(T) = C / (T - theta) + chi0``: ``chi0``
collects the diamagnetic core, Van Vleck and Pauli terms and the sample holder. The plain
1/chi line has no place for it, so a ``chi0`` of 1e-3 emu/mol/Oe on a C = 1 sample moved
theta from -20 K to -64 K and C by 48 %. Fitting ``chi0`` too (off by default, so saved
results stay) removes that, and :func:`curvature_note` says in plain words when the plain
line is bent enough that ``chi0`` or the chosen range changes theta by more than its error.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import curve_fit
from scipy.stats import t as student_t

__all__ = ["curvature_note", "fit_with_chi0", "line_errors"]

_NAN = float("nan")


def line_errors(t: NDArray[np.float64], inv_chi: NDArray[np.float64]) -> dict[str, float]:
    """Standard errors of C and theta from the covariance of the 1/chi straight-line fit."""
    n = t.size
    a = np.vstack([t, np.ones(n)]).T
    coef = np.linalg.lstsq(a, inv_chi, rcond=None)[0]
    if n < 4:
        return {"C_err": _NAN, "theta_err": _NAN}
    s2 = float(np.sum((inv_chi - a @ coef) ** 2)) / (n - 2)
    cov = s2 * np.linalg.inv(a.T @ a)
    slope, icpt = float(coef[0]), float(coef[1])
    c_err = math.sqrt(cov[0, 0]) / slope**2
    # theta = -b / a
    g = np.array([icpt / slope**2, -1.0 / slope])
    theta_err = math.sqrt(max(float(g @ cov @ g), 0.0))
    return {"C_err": c_err, "theta_err": theta_err}


def fit_with_chi0(
    t: NDArray[np.float64], chi: NDArray[np.float64], c0: float, theta0: float
) -> dict[str, float]:
    """Fit ``C / (T - theta) + chi0`` (equal relative weights); NaN when it does not converge."""
    tmin = float(t.min())
    fail = {k: _NAN for k in ("C", "theta", "chi0", "C_err", "theta_err", "chi0_err")}

    def model(x: NDArray[np.float64], c: float, theta: float, chi0: float) -> Any:
        return c / (x - theta) + chi0

    try:
        popt, pcov = curve_fit(
            model, t, chi, p0=[c0, min(theta0, tmin - 1.0), 0.0], sigma=np.abs(chi),
            bounds=([0.0, -np.inf, -np.inf], [np.inf, tmin - 1e-6, np.inf]), maxfev=20000,
        )
    except (RuntimeError, ValueError):
        return fail
    err = np.sqrt(np.diag(pcov)) if np.all(np.isfinite(pcov)) else np.full(3, _NAN)
    return {
        "C": float(popt[0]), "theta": float(popt[1]), "chi0": float(popt[2]),
        "C_err": float(err[0]), "theta_err": float(err[1]), "chi0_err": float(err[2]),
    }


#: Chance, for a straight 1/chi line, that either test below fires (two-sided, each test).
#: Three sigma would be 0.3 %, but the shift is not independent of the fit, and with a handful
#: of points the error estimate is itself uncertain: 0.1 % from Student's t keeps the two tests
#: together under 1 % on simulated straight lines (20-500 points, 0.1-3 % noise).
_FALSE_ALARM = 0.001


def _t_crit(dof: int) -> float:
    return float(student_t.ppf(1.0 - _FALSE_ALARM / 2.0, max(dof, 1)))


def curvature_note(
    theta: float,
    theta_err: float,
    with_chi0: dict[str, float],
    hot_half: tuple[float, float],
    *,
    n_fit: int = 0,
    n_hot: int = 0,
) -> str:
    """Plain note when the 1/chi line is bent ("" when it is straight within its noise).

    Two tests, each calibrated to a 0.1 % false alarm on a straight line (measured on
    simulated lines, 20-500 points, 0.1-3 % noise; the old fixed 3-sigma rule fired on
    2-3 % of the short ones). First, chi0 is itself significant (Wald t with ``n_fit - 3``
    degrees of freedom) AND moves theta by more than its error. Second, the hotter half
    gives a theta that differs by more than a t-quantile times the combined error
    (``n_hot - 2`` degrees of freedom).
    """  # noqa: E501
    moves: list[str] = []

    def beyond(other: float, other_err: float, crit: float) -> bool:
        """The shift exceeds ``crit`` times the combined error of the two thetas."""
        e = math.hypot(theta_err if math.isfinite(theta_err) else 0.0,
                       other_err if math.isfinite(other_err) else 0.0)
        return math.isfinite(other) and abs(other - theta) > crit * e

    t0 = with_chi0["theta"]
    chi0, chi0_err = with_chi0["chi0"], with_chi0["chi0_err"]
    significant = (
        math.isfinite(chi0) and math.isfinite(chi0_err) and chi0_err > 0
        and abs(chi0) / chi0_err > _t_crit(n_fit - 3 if n_fit else 10**6)
    )
    if significant and beyond(t0, with_chi0["theta_err"], 3.0):
        moves.append(
            f"with a temperature-independent term (chi0 = {chi0:.3g} emu/mol/Oe) "
            f"theta would be {t0:.4g} K"
        )
    if beyond(*hot_half, _t_crit(n_hot - 2 if n_hot else 10**6)):
        moves.append(f"over the hotter half of the range theta would be {hot_half[0]:.4g} K")
    if not moves:
        return ""
    return (
        f"1/chi is curved over this range: theta is {theta:.4g} K here, but " + " and ".join(moves)
        + ". Switch on chi0 or change the range before reading theta and C."
    )
