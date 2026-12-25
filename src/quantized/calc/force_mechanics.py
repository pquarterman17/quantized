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
from scipy.optimize import OptimizeResult, least_squares

from quantized.calc.force_indent import deflection, deflection_slopes

__all__ = ["Mechanics", "fit_mechanics"]

#: The stated errors are widened by this much. The fit puts the noise in the deflection, where
#: it is, but the contact point is also tied to the first points after the pull-in, which the
#: noise picks. Over 1,340 simulated fits in two seed sets (modulus 1 to 100 MPa, tip radius
#: 20 to 500 nm, adhesion 0 to 10 nN, noise 0.1 and 0.5 nm) the error / stated error had an
#: rms of 1.24 without it (1.37 and 1.05 in the two sets).
WIDEN = 1.25
#: Most windows tried to place an indentation limit.
MAX_WINDOWS = 24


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
    adhesion_nn: float | None = None  # DMT only: the force pulling the tip in
    adhesion_se_nn: float | None = None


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

    ``dmt`` is Hertz with the adhesion force that pulled the tip in (fitted).

    ``p`` and ``d_nm`` are baseline-corrected; ``max_indent_nm`` stops the fit
    at that indentation (soft samples are not Hertzian when pressed deeply)."""
    if poisson is None or not 0.0 <= poisson < 0.5 + 1e-9:
        return _fail(model, "give Poisson's ratio (0 to 0.5)")
    if model == "hertz":
        if not tip_radius_nm or tip_radius_nm <= 0:
            return _fail(model, "give the tip radius (nm)")
        power, geom = 1.5, (4.0 / 3.0) * np.sqrt(tip_radius_nm)
    elif model == "dmt":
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
    imax = int(np.argmax(dd))  # the rise ends at the peak; a typed maximum cuts it earlier
    sel = np.zeros(len(pp), dtype=bool)
    sel[: imax + 1] = True
    dmt = model == "dmt"
    dip_note = None
    if dmt:
        # the tip jumps in to the bottom of the dip; from there on it stays on the sample
        dip = int(np.argmin(dd[: imax + 1]))
        if dd[dip] < -5.0 * sigma_nm:
            sel[:dip] = False
            p0_guess = float(pp[dip] - dd[dip])  # at the bottom of the dip the indentation is 0
        else:
            dmt = False
            dip_note = "no pull-in seen: the adhesion is not fitted, so this is a Hertz modulus."
    base = sel
    if max_indent_nm:
        sel = base & ((pp - p0_guess) - dd <= max_indent_nm)
    if np.count_nonzero(sel) < 12:
        return _fail(model, "too few points inside the indentation limit")
    n_par = 3 if dmt else 2
    ind0 = np.clip((pp - p0_guess) - dd, 0.0, None)[sel]
    fa0 = max(-float(np.min(dd[sel])) * k, 1e-6) if dmt else 0.0
    ind_end = max(float(np.max(ind0)), 1e-3)
    a0 = max((float(np.max(k * dd[sel])) + fa0) / (geom * ind_end**power), 1e-9)
    span = max(float(np.ptp(pp[sel])), 1.0)
    x_scale = [span * 0.1, a0] + ([max(fa0, 0.1)] if dmt else [])

    def resid(x: NDArray[np.float64]) -> NDArray[np.float64]:
        fa = float(x[2]) if dmt else 0.0
        return np.asarray(dd[sel] - deflection(pp[sel] - x[0], k, x[1] * geom, fa, power))

    def jac(x: NDArray[np.float64]) -> NDArray[np.float64]:
        fa = float(x[2]) if dmt else 0.0
        by_q, by_a, by_fa = deflection_slopes(pp[sel] - x[0], k, x[1] * geom, fa, power)
        return np.column_stack([by_q, -geom * by_a] + ([-by_fa] if dmt else []))

    def solve(centre: float, quick: bool = False) -> OptimizeResult | None:
        """Best fit over the starts; ``quick`` for the many trial windows."""
        best = None
        how = {"jac": jac, "max_nfev": 60} if quick else {}
        for shift in (0.0, -0.05 * span, 0.05 * span, -0.15 * span):
            lo = [p0_guess - 0.6 * span, 0.0] + ([0.0] if dmt else [])
            hi = [p0_guess + 0.6 * span, a0 * 1e4 + 1.0]
            hi += [max(fa0, 0.1) * 1e3] if dmt else []
            x0 = [min(max(centre + shift, lo[0]), hi[0]), a0] + ([fa0] if dmt else [])
            try:
                r = least_squares(resid, x0, x_scale=x_scale, bounds=(lo, hi), **how)
            except ValueError:
                continue
            if best is None or r.cost < best.cost:
                best = r
        return best

    if max_indent_nm:
        deepest = max_indent_nm

        def limit_end(fit: OptimizeResult) -> float:
            """Base travel at which the fitted model reaches the limit (not each point's own
            noisy indentation: that keeps the upward noise there and raises the modulus)."""
            a_fit, fa = float(fit.x[1]) * geom, float(fit.x[2]) if dmt else 0.0
            origin = float(fit.x[0])
            if dmt:
                # the jump-in lands between zero indentation and that of zero force
                zero_force = (fa / max(a_fit, 1e-12)) ** (1.0 / power)
                origin = min(max(origin, p0_guess - zero_force), p0_guess)
            return float(origin + deepest + (a_fit * deepest**power - fa) / k)

        def determined(fit: OptimizeResult, n_fit: int) -> bool:
            a_fit = float(fit.x[1])
            try:
                cov = np.linalg.inv(fit.jac.T @ fit.jac) * (2.0 * fit.cost / max(n_fit - n_par, 1))
            except np.linalg.LinAlgError:
                return False
            return bool(a_fit > 0 and WIDEN * np.sqrt(abs(cov[1, 1])) <= 0.5 * a_fit)

        def trial(end: float) -> tuple[NDArray[np.bool_], bool] | None:
            """(window, does its fit say the window stays inside the limit), or None when the
            window holds too little to say."""
            nonlocal sel
            sel = base & (pp <= end)
            n_fit = int(np.count_nonzero(sel))
            fit = solve(p0_guess, quick=True) if n_fit >= 12 else None
            if fit is None or not determined(fit, n_fit):
                return None
            return sel, limit_end(fit) >= end

        # The window must end no later than where the fit to that very window reaches the limit.
        # A deep window over data the model does not follow can satisfy that too (its contact
        # point comes out late), so look from the shallow end up and stop at the first window
        # that runs past; then halve between the two.
        top = float(np.max(pp[base]))
        lo = min(p0_guess, top)
        hi, found = None, None
        for end in lo + (top - lo) * np.linspace(0.0, 1.0, MAX_WINDOWS)[1:] ** 2:
            got = trial(float(end))
            if got is None:
                continue
            if got[1]:
                found, lo = got, float(end)
            else:  # even when it is the first one that says anything: deeper cannot be trusted
                hi = float(end) if found is not None else None
                break
        if found is None:
            return _fail(
                model,
                "no window inside the indentation limit determines the modulus: raise the limit",
            )
        for _ in range(60 if hi is not None else 0):  # bounded: repeated Z never separates
            if hi is None or np.count_nonzero(base & (pp > lo) & (pp <= hi)) <= 1:
                break
            mid = 0.5 * (lo + hi)
            got = trial(mid)
            if got is not None and got[1]:
                found, lo = got, mid
            else:
                hi = mid
        sel = found[0]
    best = solve(p0_guess)
    if best is None:
        return _fail(model, "the fit did not run")
    p0, a = float(best.x[0]), float(best.x[1])
    fa_fit = float(best.x[2]) if dmt else 0.0
    ind = ((pp - p0) - dd)[sel]
    max_ind = float(np.max(ind))
    n = int(np.count_nonzero(sel))
    if max_ind < 10.0 * sigma_nm:
        return _fail(
            model,
            f"indents only {max_ind:.3g} nm against {sigma_nm:.3g} nm of noise: too hard for "
            "a modulus; try a higher load.",
            max_ind,
            n,
        )
    res_nm = best.fun
    rms = float(np.sqrt(np.mean(res_nm**2))) * k
    dof = max(n - n_par, 1)
    s2 = float(np.sum(res_nm**2)) / dof
    try:
        cov = np.linalg.inv(best.jac.T @ best.jac) * s2
        p0_se = WIDEN * float(np.sqrt(abs(cov[0, 0])))
        a_se = WIDEN * float(np.sqrt(abs(cov[1, 1])))
        fa_se = WIDEN * float(np.sqrt(abs(cov[2, 2]))) if dmt else None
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
            "the modulus is not determined (error over half its value): try a higher load"
            + (" or a deeper indentation limit" if max_indent_nm else "")
            + ", or DMT if the tip is attracted.",
            max_ind,
            n,
        )
    e_mpa = a * (1.0 - poisson**2) * 1000.0
    se_mpa = a_se * (1.0 - poisson**2) * 1000.0
    reason = dip_note
    sigma_f = k * sigma_nm
    if dmt and rms > 5.0 * sigma_f:
        return _fail(
            model,
            f"DMT leaves {rms:.3g} nN rms against {sigma_f:.3g} nN noise: no modulus given.",
            max_ind,
            n,
        )
    if rms > 3.0 * sigma_f:
        reason = (
            f"the {model} model leaves {rms:.3g} nN rms against {sigma_f:.3g} nN of noise: "
            "it does not follow the data well"
        )
    return Mechanics(
        True, model, e_mpa, se_mpa, p0, p0_se, max_ind, n, rms, reason,
        fa_fit if dmt else None, fa_se,
    )  # fmt: skip
