"""Power-law / Porod fit of small-angle scattering: ``I(Q) = P * Q^-n + B``.

Pure calc layer. The exponent ``n`` and the constant ``P`` come with errors from
the fit covariance; the flat background ``B`` is fitted, held at a given value,
or (``background=0``) left out. ``n_fixed=4`` is the classic Porod fit.

Weights come from ``dI`` (absolute sigma). Without errors the fit is done on
``ln I`` (every point counts alike in relative terms) and the errors are scaled
from the scatter of the residuals; points with ``I <= 0`` have no logarithm and
are left out of that fit, with a warning that counts them.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

from .sans_fit_check import curve_describes_data, dominant_error_note
from .sans_resolution import pinhole_nodes, slit_nodes, smear

__all__ = ["power_law_fit", "exponent_reading"]

F64 = NDArray[np.float64]


def exponent_reading(n: float, n_err: float) -> str:
    """A hedged plain-words reading of an exponent. Several structures give the same slope."""
    if not (n == n) or not (n_err == n_err):
        return ""
    if abs(n - 4.0) <= 2 * n_err + 0.15:
        return (
            "A slope near −4 is what a sharp, smooth boundary between two phases "
            "gives (Porod). Other things can give it too."
        )
    if 3.0 < n < 4.0:
        return (
            "A slope between −3 and −4 can come from a rough or fractal surface. "
            "It can also be a smooth surface plus something else."
        )
    if 1.0 < n <= 3.0:
        return (
            "A slope between −1 and −3 can come from a mass-fractal or network "
            "structure, flat sheets (−2) or polymer coils. It does not pick one."
        )
    if n <= 1.0:
        return "A slope near −1 can come from rod-like or stiff objects. It does not prove it."
    return (
        "A slope steeper than −4 can mean a diffuse interface or a gradual "
        "change of density. It can also mean the background is wrong."
    )


def power_law_fit(
    q: F64,
    i: F64,
    di: F64 | None = None,
    q_min: float | None = None,
    q_max: float | None = None,
    n_fixed: float | None = None,
    background: float | None = None,
    fit_background: bool = True,
    dq: F64 | None = None,
    slit_length: float | None = None,
) -> dict[str, Any]:
    """Fit ``P * Q^-n + B`` over ``[q_min, q_max]``.

    ``dq`` (the Gaussian sigma of each point, pinhole) or ``slit_length`` (USANS, dQl) make the
    fit use the power law AVERAGED over that resolution, so ``n`` is the sample's and not the
    smeared curve's (a slit-smeared power law is about one power shallower at Q far below the
    slit length). The result's ``smearing`` says which was done.

    ``background`` is the value to hold (or the start when ``fit_background``);
    ``fit_background=False`` with
    ``background=None`` holds B at zero. ``n_fixed`` holds the exponent (4 = Porod).
    Points with ``I <= B`` are kept when B is fitted (they are data); they are
    left out only of the log-log start guess. The one exception is a fit without
    errors, where ``I <= 0`` cannot go on the log scale: those are left out.
    """
    q = np.asarray(q, dtype=float)
    i = np.asarray(i, dtype=float)
    d = None if di is None else np.asarray(di, dtype=float)
    if q.shape != i.shape or (d is not None and d.shape != q.shape):
        raise ValueError("q, I and dI must have the same length")
    dqa = None if dq is None else np.asarray(dq, dtype=float)
    if dqa is not None and dqa.shape != q.shape:
        raise ValueError("q and dQ must have the same length")
    ok = np.isfinite(q) & np.isfinite(i) & (q > 0)
    if d is not None:
        ok &= np.isfinite(d) & (d > 0)
    if q_min is not None:
        ok &= q >= q_min
    if q_max is not None:
        ok &= q <= q_max
    # Without errors the fit is on ln I, which a point with I <= 0 does not have. Such a point
    # used to be given ln(1e-300) = -691, and one of them decided the whole fit (a clean Q^-4
    # curve with one negative point read an exponent of 22). They are left out, and counted.
    n_nonpos = int(np.count_nonzero(ok & (i <= 0))) if d is None else 0
    if n_nonpos:
        ok &= i > 0
    idx = np.flatnonzero(ok)
    idx = idx[np.argsort(q[idx], kind="stable")]
    free_b = bool(fit_background)
    n_free = 2 + (1 if free_b else 0) - (1 if n_fixed is not None else 0)
    if idx.size < n_free + 2:
        raise ValueError(
            f"only {idx.size} points in the range; this fit has {n_free} free parameters and "
            f"needs at least {n_free + 2}"
        )
    qv, iv = q[idx], i[idx]
    dv = None if d is None else d[idx]
    nodes = None
    smearing = "none"
    if slit_length is not None:
        nodes, smearing = slit_nodes(qv, float(slit_length)), "slit"
    elif dqa is not None and np.any(np.isfinite(dqa[idx]) & (dqa[idx] > 0)):
        nodes, smearing = pinhole_nodes(qv, dqa[idx]), "pinhole"
    if qv[-1] / qv[0] < 1.5:
        raise ValueError("the Q range is too narrow (less than a factor of 1.5) for a power law")
    b_hold = 0.0 if background is None else float(background)
    # start values from a log-log line through the points above the background
    pos = iv - b_hold > 0
    if pos.sum() >= 3:
        slope, icpt = np.polyfit(np.log(qv[pos]), np.log(iv[pos] - b_hold), 1)
    else:
        slope, icpt = -2.0, float(np.log(max(float(np.nanmax(iv)), 1e-300)))
    n0 = float(n_fixed) if n_fixed is not None else float(np.clip(-slope, 0.1, 6.0))
    ln_p0 = float(icpt)
    if n_fixed is not None:
        ln_p0 = (
            float(np.median(np.log(np.maximum(iv[pos] - b_hold, 1e-300)) + n0 * np.log(qv[pos])))
            if pos.any()
            else 0.0
        )
    scale_i = float(np.median(np.abs(iv))) or 1.0
    b0 = b_hold

    def unpack(theta: F64) -> tuple[float, float, float]:
        k = 0
        lp = float(theta[k])
        k += 1
        n = float(n_fixed) if n_fixed is not None else float(theta[k])
        if n_fixed is None:
            k += 1
        b = float(theta[k]) * scale_i if free_b else b_hold
        return lp, n, b

    def model(theta: F64) -> F64:
        lp, n, b = unpack(theta)
        if nodes is None:
            return np.asarray(np.exp(lp) * qv ** (-n) + b, dtype=float)
        return np.asarray(smear(lambda t: np.exp(lp) * t ** (-n), nodes) + b, dtype=float)

    def resid(theta: F64) -> F64:
        m = model(theta)
        if dv is not None:
            return np.asarray((m - iv) / dv, dtype=float)
        with np.errstate(all="ignore"):
            r = np.log(np.maximum(m, 1e-300)) - np.log(np.maximum(iv, 1e-300))
        return np.asarray(r, dtype=float)

    theta0 = [ln_p0]
    if n_fixed is None:
        theta0.append(n0)
    if free_b:
        theta0.append(b0 / scale_i)
    sol = least_squares(resid, np.asarray(theta0), method="lm", max_nfev=4000 * len(theta0))
    jac = sol.jac
    dof = idx.size - len(theta0)
    chi2 = float((sol.fun**2).sum())
    chi2_red = chi2 / dof if dof > 0 else float("nan")
    try:
        cov = np.linalg.inv(jac.T @ jac)
    except np.linalg.LinAlgError as exc:
        raise ValueError(
            "the fit is degenerate (parameters cannot be told apart in this range)"
        ) from exc
    s2 = 1.0 if dv is not None else chi2_red
    cov = cov * s2
    lp, n, b = unpack(sol.x)
    k = 0
    se_lp = math.sqrt(max(cov[0, 0], 0.0))
    k = 1
    se_n = 0.0
    if n_fixed is None:
        se_n = math.sqrt(max(cov[k, k], 0.0))
        k += 1
    se_b = math.sqrt(max(cov[k, k], 0.0)) * scale_i if free_b else 0.0
    p = math.exp(lp)
    # covariance of ln P and n separately matters for the constant: report P error from ln P
    warnings: list[str] = []
    if n_nonpos:
        warnings.append(
            f"{n_nonpos} point{'s' if n_nonpos != 1 else ''} with I at or below zero "
            f"{'were' if n_nonpos != 1 else 'was'} left out: without an error column the fit "
            "is on ln I, which they do not have. Give an error column to keep them."
        )
    span = float(np.log10(qv[-1] / qv[0]))
    if span < 1.0:
        warnings.append(
            f"The range covers {span:.2f} decades in Q. A power law over less than one decade is "
            f"weakly determined."
        )
    if n_fixed is None and free_b:
        warnings.append(
            "Exponent and background are correlated: a different background changes the "
            "exponent. Fix the background if you know it."
        )
    if chi2_red == chi2_red and dv is not None and chi2_red > 3.0:
        warnings.append(
            f"Reduced χ² is {chi2_red:.1f}: a single power law does not describe this range "
            f"within the errors."
        )
    if free_b and b < 0:
        warnings.append(
            "The fitted background is negative, which is not physical. Narrow the range or hold "
            "it at zero."
        )
    if (n_fixed is None) and (n < 0 or n > 6):
        warnings.append("The exponent is outside 0 to 6; check the range.")
    curve_out = model(sol.x)
    describes = curve_describes_data(curve_out, iv, di=dv)
    note = dominant_error_note(dv)
    if note:
        warnings.append(note)
    if not describes:
        warnings.append(
            "The fitted curve leaves the range of the data, so this fit does not describe them. "
            "No curve is drawn."
        )
    return {
        "describes_data": describes,
        "exponent": n,
        "exponent_err": se_n,
        "exponent_fixed": n_fixed is not None,
        "constant": p,
        "constant_err": p * se_lp,
        "background": b,
        "background_err": se_b,
        "background_fitted": free_b,
        "q_first": float(qv[0]),
        "q_last": float(qv[-1]),
        "n_points": int(idx.size),
        "decades": span,
        "chi2_red": chi2_red if dv is not None else None,
        "weighted": dv is not None,
        "reading": exponent_reading(n, se_n) if n_fixed is None else "",
        "used_indices": [int(k2) for k2 in idx],
        "curve": [float(v) for v in curve_out],
        "smearing": smearing,
        "warnings": warnings,
    }
