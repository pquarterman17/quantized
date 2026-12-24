"""Loaded-data preparation for a physically meaningful Curie--Weiss fit.

The legacy calculator accepts an already-normalized molar susceptibility.  A
real MPMS temperature sweep normally contains total moment and applied field
instead.  This module owns the otherwise easy-to-get-wrong conversion

``chi_molar = (moment / field) / moles``

and keeps the assumptions explicit: total moment needs sample mass and molar
mass, mass-normalized moment needs molar mass, and an already-molar response is
accepted unchanged.  Sample quantities are treated as exact; response
uncertainty is propagated through both divisions, and an optional applied-field
uncertainty joins it in quadrature (``chi = y K / H`` so
``sigma_chi^2 = (K sigma_y / H)^2 + (chi sigma_H / H)^2``, ``y`` and ``H``
independent).
"""

from __future__ import annotations

import math
from typing import Any, Literal

import numpy as np

from .magnetic import _mu_eff_from_C, curie_weiss_fit
from .magnetic_curie_weiss_chi0 import curvature_note, fit_with_chi0, line_errors
from .magnetic_curie_weiss_range import linear_high_t_mask, linearity_note
from .magnetometry_units import field_factor

ResponseBasis = Literal["molar_susceptibility", "total_moment", "mass_moment"]


def curie_weiss_data_fit(
    temperature: list[float],
    response: list[float],
    *,
    response_basis: ResponseBasis,
    fit_range: tuple[float, float],
    field: list[float] | None = None,
    field_unit: str = "Oe",
    sample_mass_g: float | None = None,
    molar_mass_g_mol: float | None = None,
    response_errors: list[list[float]] | None = None,
    field_errors: list[list[float]] | None = None,
    include_chi0: bool = False,
) -> dict[str, Any]:
    """Convert a loaded M(T)/chi(T) series and fit its Curie--Weiss regime.

    Returned series remain row-aligned with the request.  Non-positive molar
    susceptibility and zero-field rows are represented by NaN and excluded
    from the fit.  At least three valid points must lie inside the explicit fit
    range; unlike the MATLAB auto-range fallback, this workflow never silently
    substitutes a different range from the one shown in the GUI.
    """
    t = np.asarray(temperature, dtype=float).ravel()
    y = np.asarray(response, dtype=float).ravel()
    if t.size < 3:
        raise ValueError("need at least 3 data points")
    if y.size != t.size:
        raise ValueError("temperature and response must be the same length")
    lo, hi = (float(fit_range[0]), float(fit_range[1]))
    if not (math.isfinite(lo) and math.isfinite(hi) and lo < hi):
        raise ValueError("fit range must contain two finite values with minimum < maximum")

    errors = [np.asarray(values, dtype=float).ravel() for values in (response_errors or [])]
    if any(values.size != t.size for values in errors):
        raise ValueError("every response-error series must match the data length")
    h_errors = [np.asarray(values, dtype=float).ravel() for values in (field_errors or [])]
    if any(values.size != t.size for values in h_errors):
        raise ValueError("every applied-field uncertainty series must match the data length")
    if h_errors and response_basis == "molar_susceptibility":
        raise ValueError(
            "applied-field uncertainty does not apply to an already-molar susceptibility "
            "(the field is not used)")

    if response_basis == "molar_susceptibility":
        chi = y.copy()
        scales = np.ones(t.size, dtype=float)
    else:
        if field is None:
            raise ValueError("applied field is required to derive molar susceptibility")
        h = np.asarray(field, dtype=float).ravel()
        if h.size != t.size:
            raise ValueError("temperature, response, and field must be the same length")
        h_factor, supported, reason = field_factor(field_unit, "Oe")
        if not supported:
            raise ValueError(reason)
        h_oe = np.asarray(h * h_factor, dtype=float)
        sigma_h_oe = np.zeros(t.size, dtype=float)
        for values in h_errors:
            sigma_h_oe = np.asarray(np.sqrt(sigma_h_oe**2 + (values * h_factor) ** 2), dtype=float)
        if molar_mass_g_mol is None or not math.isfinite(molar_mass_g_mol) or molar_mass_g_mol <= 0:
            raise ValueError("a positive finite molar mass is required")
        if response_basis == "total_moment":
            if sample_mass_g is None or not math.isfinite(sample_mass_g) or sample_mass_g <= 0:
                raise ValueError("a positive finite sample mass is required for total moment")
            numerator = molar_mass_g_mol / sample_mass_g
        elif response_basis == "mass_moment":
            numerator = molar_mass_g_mol
        else:
            raise ValueError(f'unsupported response basis "{response_basis}"')
        with np.errstate(divide="ignore", invalid="ignore"):
            scales = np.asarray(numerator / h_oe, dtype=float)
            chi = np.asarray(y * scales, dtype=float)
        invalid_field = ~np.isfinite(h_oe) | (h_oe == 0)
        chi[invalid_field] = np.nan
        scales[invalid_field] = np.nan

    finite_t = np.isfinite(t)
    positive = np.isfinite(chi) & (chi > 0)
    fit_mask = finite_t & positive & (t >= lo) & (t <= hi)
    n_fit = int(np.count_nonzero(fit_mask))
    if n_fit < 3:
        raise ValueError(
            f"fit range contains only {n_fit} finite positive-susceptibility "
            "points; need at least 3"
        )
    if np.unique(t[fit_mask]).size < 2:
        raise ValueError("fit range needs at least two distinct temperature values")

    # The legacy helper considers ``+inf > 0`` valid and would therefore turn
    # an overflowed susceptibility into an inverse value of zero.  Feed it the
    # exact finite-positive population counted above so the reported mask and
    # the fitted rows cannot diverge.
    fit_chi = chi.copy()
    fit_chi[~positive] = np.nan
    result = curie_weiss_fit(t.tolist(), fit_chi.tolist(), fit_range=(lo, hi))
    slope, intercept = result["fit_line"]
    fit_values = np.full(t.size, np.nan, dtype=float)
    in_range = finite_t & (t >= lo) & (t <= hi)
    fit_values[in_range] = slope * t[in_range] + intercept
    plain, fitted, note = _chi0_block(t[fit_mask], chi[fit_mask], result)
    errs = dict(plain)
    used = False
    if include_chi0 and math.isfinite(fitted["chi0"]):
        used, note, errs = True, "", fitted
        result = {**result, "theta_cw": fitted["theta"], "C": fitted["C"],
                  "mu_eff": _mu_eff_from_C(fitted["C"]),
                  "fit_line": [1.0 / fitted["C"], -fitted["theta"] / fitted["C"]]}
        with np.errstate(divide="ignore", invalid="ignore"):
            fit_values[in_range] = 1.0 / (
                fitted["C"] / (t[in_range] - fitted["theta"]) + fitted["chi0"])
        # R2 of the model reported, on the same 1/chi rows as the plain line's.
        inv = 1.0 / chi[fit_mask]
        total = float(np.sum((inv - inv.mean()) ** 2))
        left = float(np.sum((inv - fit_values[fit_mask]) ** 2))
        result["r2"] = 1.0 - left / total if total > 0 else float("nan")
    elif include_chi0:
        note = "The fit with chi0 did not converge on these points; the plain fit is shown."

    # Relative applied-field contribution |chi sigma_H / H| (0 without a field error).
    field_part = np.zeros(t.size, dtype=float)
    if h_errors:
        with np.errstate(divide="ignore", invalid="ignore"):
            field_part = np.asarray(np.abs(chi * sigma_h_oe / h_oe), dtype=float)
    series = list(errors) if errors else ([np.zeros(t.size)] if h_errors else [])
    chi_errors: list[list[float]] = []
    inverse_errors: list[list[float]] = []
    for values in series:
        propagated = np.asarray(
            np.sqrt((values * scales) ** 2 + field_part**2), dtype=float)
        inverse = np.full(t.size, np.nan, dtype=float)
        usable = positive & np.isfinite(propagated)
        inverse[usable] = propagated[usable] / np.square(chi[usable])
        chi_errors.append(propagated.tolist())
        inverse_errors.append(inverse.tolist())

    # Is the range the user chose the straight part of 1/chi? Said in words, never changed.
    usable = finite_t & positive
    auto = linear_high_t_mask(t[usable], 1.0 / chi[usable])
    linear_from = float(t[usable][auto].min())
    return {
        **result,
        "linear_from_k": linear_from,
        "range_note": linearity_note(float(t[fit_mask].min()), linear_from),
        "chi0_used": used,
        "chi0": errs.get("chi0", float("nan")) if used else None,
        "chi0_err": errs.get("chi0_err", float("nan")) if used else None,
        "C_err": errs["C_err"],
        "theta_err": errs["theta_err"],
        "mu_eff_err": _mu_err(float(result["mu_eff"]), float(result["C"]), errs["C_err"]),
        "curvature_note": note,
        "susceptibility_molar": chi.tolist(),
        "susceptibility_errors_molar": chi_errors,
        "inverse_errors": inverse_errors,
        "fit_inv_chi": fit_values.tolist(),
        "fit_mask": fit_mask.tolist(),
        "n_fit": n_fit,
        "fit_range_used": [lo, hi],
        "excluded_nonpositive": int(np.count_nonzero(np.isfinite(chi) & (chi <= 0))),
    }


def _mu_err(mu: float, c: float, c_err: float) -> float:
    return 0.5 * mu * c_err / c if math.isfinite(c_err) and c > 0 else float("nan")


def _chi0_block(
    t: np.ndarray, chi: np.ndarray, result: dict[str, Any]
) -> tuple[dict[str, float], dict[str, float], str]:
    """Errors of the plain fit, the chi0 fit, and the note on a bent 1/chi (on the fit rows)."""
    inv = 1.0 / chi
    plain = line_errors(t, inv)
    fitted = fit_with_chi0(t, chi, float(result["C"]), float(result["theta_cw"]))
    hot = t >= (float(t.min()) + float(t.max())) / 2.0  # the hotter half, fitted the plain way
    hot_half = (float("nan"), float("nan"))
    if int(hot.sum()) >= 4 and np.unique(t[hot]).size >= 3:
        slope, icpt = np.polyfit(t[hot], inv[hot], 1)
        if slope > 0:
            hot_half = (float(-icpt / slope), line_errors(t[hot], inv[hot])["theta_err"])
    note = curvature_note(
        float(result["theta_cw"]), plain["theta_err"], fitted, hot_half,
        n_fit=int(t.size), n_hot=int(hot.sum()),
    )
    return plain, fitted, note
