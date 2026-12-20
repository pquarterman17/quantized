"""Hertz (sphere) and Sneddon (cone) fits of a force-curve approach. Pure.

For a rigid tip pressed into a flat elastic sample, with F in nN, lengths in nm
and the reduced modulus E* = E / (1 - nu^2) in GPa:

* sphere (Hertz):  F = (4/3) E* sqrt(R) delta^1.5
* cone (Sneddon):  F = (2/pi) E* tan(alpha) delta^2

The indentation is delta = (p - p0) - d, the base travel past the contact
point minus the lever's own bending, so the contact point ``p0`` is fitted too
(it is the number a soft sample hides from a threshold). The radius, the cone
half-angle and Poisson's ratio are the user's; none is assumed. The fit
refuses when the sample does not indent by more than the noise (a hard
contact has no modulus to read) and says when the model does not follow the
data.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

__all__ = ["Mechanics", "fit_mechanics"]

WIDEN = 1.5


@dataclass(frozen=True)
class Mechanics:
    ok: bool
    model: str
    modulus_mpa: float  # Young's modulus E (not E*)
    modulus_se_mpa: float
    p0: float
    p0_se: float
    max_indent_nm: float
    n: int
    rms: float  # rms residual, nN
    reason: str | None = None


def _fail(model: str, why: str, max_indent: float = float("nan"), n: int = 0) -> Mechanics:
    nan = float("nan")
    return Mechanics(False, model, nan, nan, nan, nan, max_indent, n, nan, why)


def fit_mechanics(
    p: NDArray[np.float64],
    d_nm: NDArray[np.float64],
    k: float,
    sigma_nm: float,
    p0_guess: float,
    model: str,
    tip_radius_nm: float | None,
    half_angle_deg: float | None,
    poisson: float | None,
    start: int,
    max_indent_nm: float | None = None,
) -> Mechanics:
    """Fit the approach (far-first) from row ``start`` to its end.

    ``p`` and ``d_nm`` are baseline-corrected; ``max_indent_nm`` stops the fit
    at that indentation (soft samples are not Hertzian when pressed deeply)."""
    if poisson is None or not 0.0 <= poisson < 0.5 + 1e-9:
        return _fail(model, "give Poisson's ratio (0 to 0.5)")
    if model == "hertz":
        if not tip_radius_nm or tip_radius_nm <= 0:
            return _fail(model, "give the tip radius (nm)")
        power, geom = 1.5, (4.0 / 3.0) * np.sqrt(tip_radius_nm)
    elif model == "sneddon":
        if not half_angle_deg or not 0 < half_angle_deg < 90:
            return _fail(model, "give the cone half-angle (degrees, between 0 and 90)")
        power, geom = 2.0, (2.0 / np.pi) * np.tan(np.deg2rad(half_angle_deg))
    else:
        return _fail(model, "no contact model chosen")
    pp, dd = p[start:], d_nm[start:]
    if len(pp) < 12:
        return _fail(model, "too few points after the contact point")
    f_nn = k * dd
    sigma_f = k * sigma_nm

    def indent(p0: float) -> NDArray[np.float64]:
        return np.asarray((pp - p0) - dd)

    def resid(x: NDArray[np.float64], sel: NDArray[np.bool_]) -> NDArray[np.float64]:
        p0, a = x
        ind = np.clip(indent(p0), 0.0, None)
        return np.asarray((f_nn - a * geom * ind**power)[sel])

    # the rise ends at the peak; a typed maximum indentation cuts it earlier
    imax = int(np.argmax(dd))
    sel = np.zeros(len(pp), dtype=bool)
    sel[: imax + 1] = True
    if max_indent_nm:
        sel &= indent(p0_guess) <= max_indent_nm * 1.2 + 1e-9
    if np.count_nonzero(sel) < 12:
        return _fail(model, "too few points inside the indentation limit")
    # a rough modulus guess from the deepest point
    ind_end = max(float(np.max(indent(p0_guess)[sel])), 1e-3)
    a0 = max(float(np.max(f_nn[sel])) / (geom * ind_end**power), 1e-9)
    best = None
    span = max(float(np.ptp(pp[sel])), 1.0)
    for shift in (0.0, -0.05 * span, 0.05 * span, -0.15 * span):
        try:
            r = least_squares(
                resid,
                [p0_guess + shift, a0],
                args=(sel,),
                x_scale=[span * 0.1, a0],
                bounds=([p0_guess - 0.6 * span, 0.0], [p0_guess + 0.6 * span, a0 * 1e4 + 1.0]),
            )
        except ValueError:
            continue
        if best is None or r.cost < best.cost:
            best = r
    if best is None:
        return _fail(model, "the fit did not run")
    p0, a = float(best.x[0]), float(best.x[1])
    ind = indent(p0)[sel]
    max_ind = float(np.max(ind))
    n = int(np.count_nonzero(sel))
    if max_ind < 10.0 * sigma_nm:
        return _fail(
            model,
            f"the sample indents by only {max_ind:.3g} nm, too little against the noise "
            f"({sigma_nm:.3g} nm): too hard to read a modulus",
            max_ind,
            n,
        )
    rms = float(np.sqrt(np.mean(best.fun**2)))
    dof = max(n - 2, 1)
    s2 = float(np.sum(best.fun**2)) / dof
    try:
        cov = np.linalg.inv(best.jac.T @ best.jac) * s2
        # The noise of the deflection sits in the force and in the indentation at once, which
        # the plain least-squares covariance ignores: 20-seed simulations scatter 1.3 to 1.5
        # times wider, so widen by 1.5.
        p0_se = WIDEN * float(np.sqrt(abs(cov[0, 0])))
        a_se = WIDEN * float(np.sqrt(abs(cov[1, 1])))
    except np.linalg.LinAlgError:
        return _fail(
            model,
            "the fit is degenerate (the contact point and the modulus cannot be told apart)",
            max_ind,
            n,
        )
    if a_se > 0.5 * a:
        return _fail(
            model,
            "the modulus is not determined by this curve (its error is more than half its value)",
            max_ind,
            n,
        )
    e_mpa = a * (1.0 - poisson**2) * 1000.0
    se_mpa = a_se * (1.0 - poisson**2) * 1000.0
    reason = None
    if rms > 3.0 * sigma_f:
        reason = (
            f"the {model} model leaves {rms:.3g} nN rms against {sigma_f:.3g} nN of noise: "
            "it does not follow the data well"
        )
    return Mechanics(True, model, e_mpa, se_mpa, p0, p0_se, max_ind, n, rms, reason)
