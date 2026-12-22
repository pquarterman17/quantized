r"""Fit a specular-reflectivity layer model to measured data (audit P2.2).

Pure calc layer. Builds on :func:`quantized.calc.reflectivity.parratt_refl`
(golden vs MATLAB ``parrattRefl``); MATLAB has no reflectivity *fitter*, so
this module is new capability, verified by recovering the known truth of
synthetic data and by invariants, never by golden parity. Graded (spline)
layers fit their knots through the same parameter vector
(:mod:`quantized.calc.refl_graded`).

Model and conventions live in :mod:`quantized.calc.refl_model`: named
parameters ``L{i}.{thickness|sld|isld|roughness|msld}`` plus scale/background
(per-channel names allowed), each with ``value``, ``vary``, ``min``/``max`` and
an optional ``tie``; one channel per measured curve with a spin of none, ``+``
or ``-`` so a PNR ++/-- pair is fitted jointly. Free parameters are fitted in
bound-normalised space ``x = (p - min)/(max - min)`` because SLDs (~1e-6) and
thicknesses (~1e2) differ by eight decades.

Objective
---------
``weighting="dr"`` minimises chi2 = sum(((R_model - R)/dR)^2) and needs
finite positive dR. ``"log"`` minimises the sum of squared log10 residuals,
the usual choice for XRR data with no error column; that sum is NOT a
chi-square, so it is reported as ``sum_sq_log`` and ``chi2`` is None, and the
errors it yields assume equal scatter in log R.

Optimiser and uncertainty
-------------------------
scipy's bounded trust-region-reflective ``least_squares`` — a LOCAL method: a
fit started far from the truth can settle in a neighbouring fringe minimum,
so starting values matter. ``max_nfev`` bounds TRF's function evaluations;
each Jacobian costs ``n_free`` more, and ``n_evaluations`` reports the true
model-evaluation count. ``deadline_s`` stops the fit at a wall-clock budget
and returns the best point seen (``success`` False, with a warning).

Standard errors come from the Jacobian covariance scaled by the reduced
objective (lmfit's convention; refl1d does not scale — scaling shrinks errors
when the fit is better than dR predicts). A parameter on a bound, or one the
data do not determine (a zero or degenerate Jacobian direction, which a
pseudo-inverse would silently report as error 0), gets ``stderr`` None and a
warning. A tied parameter reports its target's error.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc._bounded_lsq import solve_bounded
from quantized.calc.refl_domain import (
    moment_notes,
    share_correlation_notes,
    sign_notes,
    swap_notes,
)
from quantized.calc.refl_errors import reflectivity_errors
from quantized.calc.refl_fit_verdict import fit_verdict
from quantized.calc.refl_graded import ReflStack, model_stack
from quantized.calc.refl_magnetic_profile import magnetic_profiles
from quantized.calc.refl_mixture import mixture_summary
from quantized.calc.refl_model import (
    ReflChannel,
    ReflParams,
    layer_field,
)
from quantized.calc.refl_period import reflect_rows
from quantized.calc.refl_profile_grid import profile_points
from quantized.calc.refl_spin_model import field_line_angles, spin_matrix_curve
from quantized.calc.sld import plateau_range, sld_profile

__all__ = ["channel_model", "check_model", "channel_residuals", "fit_reflectivity", "model_curves"]

_WEIGHTINGS = ("dr", "log")
_TINY = 1e-300
# Singular value / largest below which a direction counts as undetermined.
# Measured 2026-09-24: an exactly degenerate pair (two same-SLD layers) sits at
# 3.6e-9 (finite-difference noise), the weakest direction of a healthy 9-param
# bilayer fit at 8.8e-3; 1e-6 leaves ~3 decades of margin on both sides.
_DEGENERATE = 1e-6


def channel_model(ch: ReflChannel, params: ReflParams, v: NDArray[np.float64], stack: ReflStack,
           m: NDArray[np.bool_]) -> NDArray[np.float64]:
    stack = stack.for_channel(ch)  # this curve's sample (calc.refl_sets)
    if stack.matrix and ch.spin:  # spin-flip or tilted magnetisation (calc.refl_spin_model)
        return spin_matrix_curve(ch, params, v, stack, m)
    if stack.mixture is not None:
        return stack.mixture.reflect(ch, params, v, stack.compact(params, v, ch.spin), m)
    res: Any = ch.dq[m] if ch.dq is not None else ch.resolution
    return reflect_rows(
        ch.q_all[m],
        *stack.compact(params, v, ch.spin),
        scale=params.get(v, ch.scale_name, 1.0),
        background=params.get(v, ch.background_name, 0.0),
        resolution=res,
    )


def channel_residuals(ch: ReflChannel, model: NDArray[np.float64], m: NDArray[np.bool_],
           weighting: str) -> NDArray[np.float64]:
    if weighting == "dr":
        assert ch.dr is not None
        return np.asarray((model - ch.r_all[m]) / ch.dr[m], dtype=float)
    return np.asarray(np.log10(np.maximum(model, _TINY)) - np.log10(ch.r_all[m]), dtype=float)


def residual_function(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]], weighting: str,
    graded: list[dict[str, Any]] | None, repeats: list[dict[str, Any]] | None = None,
) -> tuple[ReflParams, list[ReflChannel], list[NDArray[np.bool_]], ReflStack,
           Callable[[NDArray[np.float64]], NDArray[np.float64]], int]:
    """Validate a fit's inputs and build its residual function of the
    bound-normalised free vector (shared with ``calc.refl_multistart``'s
    screening). Returns ``(params, channels, masks, stack, residuals, n_points)``."""
    if weighting not in _WEIGHTINGS:
        raise ValueError(f"weighting must be one of {_WEIGHTINGS}")
    if not channels:
        raise ValueError("need at least one data channel")
    stack = model_stack(parameters, channels, graded, repeats)
    params = ReflParams(parameters)
    chans = [ReflChannel(c, i) for i, c in enumerate(channels)]
    masks = [c.points(weighting) for c in chans]
    n_points = int(sum(int(m.sum()) for m in masks))
    n_free = len(params.free)
    if n_points <= n_free:
        raise ValueError(f"{n_points} usable points cannot constrain {n_free} free parameters")

    def residuals(x: NDArray[np.float64]) -> NDArray[np.float64]:
        v = params.full(x)
        return np.concatenate([
            channel_residuals(c, channel_model(c, params, v, stack, m), m, weighting)
            for c, m in zip(chans, masks, strict=True)
        ])

    return params, chans, masks, stack, residuals, n_points


def check_model(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                graded: list[dict[str, Any]] | None = None,
                repeats: list[dict[str, Any]] | None = None) -> None:
    """Refuse a model that cannot mean what it says (``ValueError``) without fitting:
    names, expressions, samples, graded layers. Lets a queued job fail as a 422 up front."""
    model_stack(parameters, channels, graded, repeats)
    ReflParams(parameters)


def fit_reflectivity(
    parameters: list[dict[str, Any]],
    channels: list[dict[str, Any]],
    *,
    weighting: str = "dr",
    max_nfev: int = 200,
    deadline_s: float | None = None,
    sld_points: int = 400,
    graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None,
    abort_check: Callable[[], bool] | None = None,
    on_evaluation: Callable[[int], None] | None = None,
) -> dict[str, Any]:
    """Fit a layer model to one or more reflectivity curves.

    ``abort_check`` / ``on_evaluation`` are the job queue's hooks (cancel and a
    progress count, ``calc._bounded_lsq``); both default to None and neither
    changes the result.

    ``graded`` declares graded (spline) layers, whose knots are parameters
    like any slab field (``calc.refl_graded``); ``repeats`` declares repeat blocks
    (superlattices, ``calc.refl_repeat``).

    Returns ``parameters`` (value, stderr or None, vary, tie, at_bound),
    the objective (``chi2``/``reduced_chi2`` for dr weighting,
    ``sum_sq_log``/``reduced_sum_sq_log`` for log), ``n_points``/``n_free``,
    ``success``/``message``/``n_evaluations`` (the optimiser stopped normally,
    NOT that the model fits: that is ``verdict``, ``calc.refl_fit_verdict``),
    per-channel ``curves`` (q, r,
    dr, model, residual on the fitted points), ``sld_profiles`` (one per spin
    state present), ``correlation`` among free parameters, and ``warnings``.
    """
    params, chans, masks, stack, residuals, n_points = residual_function(
        parameters, channels, weighting, graded, repeats)
    n_free = len(params.free)

    warnings: list[str] = []
    fit = solve_bounded(residuals, params.x0(), (0.0, 1.0), max_nfev=max_nfev,
                        deadline_s=deadline_s, abort_check=abort_check,
                        on_evaluation=on_evaluation)
    x, success, message, jac = fit.x, fit.success, fit.message, fit.jac
    if fit.status == "not_converged":
        hint = ""
        if "maximum number" in str(message).lower():  # the evaluation budget, not a flat minimum
            hint = (f". It used all {max_nfev} evaluations it was allowed: raise Max. iterations "
                    "and run again, or start closer to the answer")
        warnings.append(f"the optimiser stopped without converging: {message}{hint}")
    elif fit.status == "deadline":
        warnings.append(f"the fit {message}; the best point found is reported")
    resid = fit.residuals(x)
    obj = float(np.sum(resid**2))
    red = obj / (n_points - n_free)

    v = params.full(x)
    n_all = len(params.names)
    errs = np.full(n_all, np.nan)
    at_bound = np.zeros(n_all, dtype=bool)
    undetermined = np.zeros(n_all, dtype=bool)
    corr: list[list[float | None]] = []
    not_determined = np.zeros(n_all, dtype=bool)
    if n_free and jac is not None:
        err = reflectivity_errors(jac, x, red, degenerate_ratio=_DEGENERATE)
        cov = err.cov_x * np.outer(params.span, params.span)
        for k, i in enumerate(params.free):
            at_bound[i] = err.at_bound[k]
            undetermined[i] = err.degenerate[k]
            not_determined[i] = err.too_wide[k]
        sd = np.sqrt(np.clip(np.diag(cov), 0.0, None))
        for k, i in enumerate(params.free):
            errs[i] = sd[k]
        with np.errstate(invalid="ignore", divide="ignore"):
            c = cov / np.outer(sd, sd)
        corr = [[_finite(val) for val in r] for r in c]
        for flag, text in (
            (at_bound, "parameters ended on a bound (no error reported)"),
            (not_determined, "parameters the data do not determine (their error would exceed "
                             "the allowed range; no error reported, held at their fitted value "
                             "while the other errors were computed)"),
            (undetermined, "the data do not determine these parameters independently (no error "
                           "reported; fix or tie some of them)"),
        ):
            if np.any(flag):
                warnings.append(text + ": " + ", ".join(
                    params.names[i] for i in params.free if flag[i]))

    warnings.extend(sign_notes(params, v))
    # What the data cannot say about two domains: no error bar for those parameters
    # (calc.refl_domain). The exact family of angles and share subsumes the stack swap.
    note, idx = moment_notes(params, v, stack)
    if not note:
        note, idx = swap_notes(params, v, stack)
    for i in idx:
        undetermined[i] = True
    warnings.extend(note)
    warnings.extend(share_correlation_notes(params, corr))

    on_line = field_line_angles(params, v, errs, at_bound | undetermined | not_determined)
    for i in on_line:
        undetermined[i] = True
    if on_line:
        warnings.append("the data are consistent with the magnetisation lying along the guide "
                        "field, where its angle has no measurable effect (no error reported): "
                        + ", ".join(params.names[i] for i in on_line))

    def stderr(i: int) -> float | None:
        j = params.root[i]
        if (params.expr[i] is not None or j not in params.free or at_bound[j]
                or undetermined[j] or not_determined[j]):
            return None
        return _finite(errs[j])

    out_params = [{
        "name": n,
        "value": float(v[i]),
        "stderr": stderr(i),
        "vary": i in params.free,
        "tie": params.tie[i],
        "at_bound": bool(at_bound[i]),
        # True: the data do not determine it (error beyond its allowed range, or a
        # degenerate direction); no error is reported and the other errors were
        # computed with it held (calc.refl_errors).
        "not_determined": bool(not_determined[params.root[i]] or undetermined[params.root[i]]),
        # A derived parameter (calc.refl_expr): its value is what the expression gives at the
        # fitted point, and it has no error bar of its own.
        "derived": params.expr[i] is not None,
        "expr": params.expr[i],
    } for i, n in enumerate(params.names)]

    curves = []
    for c, m in zip(chans, masks, strict=True):
        model = channel_model(c, params, v, stack, m)
        resid_c = channel_residuals(c, model, m, weighting)
        curves.append({
            "set": c.sample,
            # chi2 only where the objective is one (dr weighting); the log objective is not a
            # chi-square, so a curve then carries its own sum of squared log residuals.
            "chi2": float(np.sum(resid_c**2)) if weighting == "dr" else None,
            "sum_sq_log": None if weighting == "dr" else float(np.sum(resid_c**2)),
            "n_points": int(m.sum()),
            "label": c.label,
            "spin": c.spin_label,
            "q": c.q_all[m].tolist(),
            "r": c.r_all[m].tolist(),
            "dr": None if c.dr is None else c.dr[m].tolist(),
            "model": model.tolist(),
            "residual": resid_c.tolist(),
        })

    profiles = []
    # One profile per (sample, spin state) present in the data (and per stack of a mixture).
    for sample, spin in sorted({(c.sample, c.spin) for c in chans}):
        shown = stack.for_sample(sample).profiles(params, v, spin)
        # The stacks of a mixture share one depth axis, so a bare substrate is a step drawn
        # against the film, not a separate short profile; it reaches every stack's ambient
        # and substrate plateau, a rough interface's tail included (calc.sld.plateau_range).
        z_range = plateau_range([r for _, r in shown])
        # A short period needs a finer depth grid than the default (calc.refl_profile_grid).
        n_z = (profile_points([r for _, r in shown], sld_points, z_range[1] - z_range[0])
               if stack.has_repeats else sld_points)
        for name, rows in shown:
            z, sld = sld_profile(rows, n_points=n_z, z_range=z_range)
            profiles.append({"set": sample, "spin": {0: None, 1: "+", -1: "-"}[spin],
                             **({"stack": name} if name else {}),
                             "z": np.asarray(z).tolist(), "sld": np.asarray(sld).tolist()})

    # A tilted or spin-flip model also reports nuclear SLD, magnetic SLD and angle (additive).
    magnetic = magnetic_profiles(stack, params, v, chans, n_points=sld_points)
    extra_mag = {"magnetic_profiles": magnetic} if magnetic else {}

    is_chi = weighting == "dr"
    n_thickness = sum(1 for i in params.free
                      if (lf := layer_field(params.names[i])) and lf[1] == "thickness")
    extra = ({"mixture": mixture_summary(params, v, stderr)} if stack.mixture is not None else {})
    return {
        **extra,
        "verdict": fit_verdict(chi2=obj if is_chi else None, n_points=n_points,
                               n_free=n_free, thickness_free=n_thickness),
        "parameters": out_params,
        "free": [params.names[i] for i in params.free],
        "correlation": corr,
        "chi2": obj if is_chi else None,
        "reduced_chi2": red if is_chi else None,
        "sum_sq_log": None if is_chi else obj,
        "reduced_sum_sq_log": None if is_chi else red,
        "n_points": n_points,
        "n_free": n_free,
        "success": success,
        "message": message,
        "n_evaluations": fit.n_evaluations,
        "weighting": weighting,
        "curves": curves,
        "sld_profiles": profiles,
        **extra_mag,
        "warnings": warnings,
    }


def model_curves(
    parameters: list[dict[str, Any]], q: list[float], spins: list[str | None],
    *, resolution: float | None = None, graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None,
) -> list[NDArray[np.float64]]:
    """Evaluate the model (no fitting) on a Q grid for each spin state."""
    fixed = [{**p, "vary": False} for p in parameters]
    qa = np.asarray(q, dtype=float)
    chans = [{"q": qa, "r": np.ones_like(qa), "spin": s, "resolution": resolution} for s in spins]
    stack = model_stack(fixed, chans, graded, repeats)
    params = ReflParams(fixed)
    v = params.full(np.zeros(0))
    out = []
    for i, spec in enumerate(chans):
        ch = ReflChannel(spec, i)
        out.append(channel_model(ch, params, v, stack, np.ones(qa.size, dtype=bool)))
    return out


def _finite(x: float) -> float | None:
    return float(x) if math.isfinite(float(x)) else None
