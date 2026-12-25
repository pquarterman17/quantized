"""Bounded 2D least-squares surface fitting. Port of MATLAB ``fitting.surfaceFit``.

Fits a named 2D model (``calc/surface_models``) to scattered ``(x, y, z)`` data.
The MATLAB original minimises the sum of squared residuals with **fminsearch
(Nelder-Mead)** over a **bounded → unbounded parameter transform** (the same
idiosyncratic scheme ``curveFit`` uses), so this port replicates the transform
and uses scipy's Nelder-Mead rather than delegating to a different bounded
optimiser. Parameter errors come from the numerical Hessian of the cost at the
optimum, mapped back through the transform Jacobian.

Pure calc layer — ndarray in -> dict out; no fastapi/pydantic. ``p0`` (initial
guess) is required here; the MATLAB auto-guess (``surfaceAutoGuess``) is a
separate, still-to-port file.
"""

from __future__ import annotations

import sys
from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.optimize import minimize

from quantized.calc._polyfit_stable import centred_basis
from quantized.calc.fit_simplex import initial_simplex
from quantized.calc.surface_models import SurfaceModel, get_surface_model

__all__ = ["surface_fit", "surface_auto_guess"]

_EPS = sys.float_info.epsilon


def _weighted_centroid(
    xa: NDArray[np.float64], ya: NDArray[np.float64], za: NDArray[np.float64], z_min: float
) -> tuple[float, float]:
    """Intensity-weighted (x, y) centre (weights = z - z_min, clamped >= 0)."""
    wts = np.maximum(za - z_min, 0.0)
    w_sum = max(float(np.sum(wts)), _EPS)
    return float(np.sum(wts * xa) / w_sum), float(np.sum(wts * ya) / w_sum)


def surface_auto_guess(
    model: str | SurfaceModel,
    x: ArrayLike,
    y: ArrayLike,
    z: ArrayLike,
) -> NDArray[np.float64]:
    """Heuristic initial parameter guess for a 2D model. Port of
    ``fitting.surfaceAutoGuess``: linear models solve normal equations; peak
    models use ``z``-range amplitude, an intensity-weighted centroid, and
    range/4 widths."""
    mdl = get_surface_model(model) if isinstance(model, str) else model
    xa = np.asarray(x, dtype=float).ravel()
    ya = np.asarray(y, dtype=float).ravel()
    za = np.asarray(z, dtype=float).ravel()

    x_rng = max(float(xa.max() - xa.min()), _EPS)
    y_rng = max(float(ya.max() - ya.min()), _EPS)
    z_min = float(za.min())
    z_rng = max(float(za.max() - z_min), _EPS)
    z_mean = float(za.mean())

    name = mdl.name
    if name in _LINEAR_TERMS:
        terms = _LINEAR_TERMS[name]
        raw = np.column_stack([xa**i * ya**j for i, j in terms])
        try:
            raw_fit = np.asarray(np.linalg.lstsq(raw, za, rcond=None)[0], dtype=float)
            exact, _, z_fit, _ = _linear_solve(name, xa, ya, za)
        except np.linalg.LinAlgError:
            return np.asarray([z_mean if t == (0, 0) else 0.0 for t in terms])
        excess = np.sum((za - raw @ raw_fit) ** 2) - np.sum((za - z_fit) ** 2)
        # raw powers of offset x, y drop the constant term: use the centred solve
        return raw_fit if excess <= 1e-10 * np.sum((za - z_mean) ** 2) else exact
    if name in ("2D Gaussian", "2D Lorentzian", "2D Pseudo-Voigt"):
        amp = float(za.max()) - z_min
        x0, y0 = _weighted_centroid(xa, ya, za, z_min)
        guess = [amp, x0, x_rng / 4, y0, y_rng / 4, z_min]
        if name == "2D Pseudo-Voigt":
            guess.append(0.5)  # eta
        return np.asarray(guess, dtype=float)
    if name == "Exponential Decay 2D":
        return np.asarray([z_rng, x_rng / 3, y_rng / 3, z_min], dtype=float)

    # Generic fallback for any other model.
    out = np.ones(mdl.n_params, dtype=float)
    defaults = [
        z_rng,
        (float(xa.min()) + float(xa.max())) / 2,
        x_rng / 4,
        (float(ya.min()) + float(ya.max())) / 2,
        y_rng / 4,
        z_min,
    ]
    for i, val in enumerate(defaults[: mdl.n_params]):
        out[i] = val
    return out


def _move_off_bounds(
    p0: NDArray[np.float64],
    lb: NDArray[np.float64],
    ub: NDArray[np.float64],
    free: Sequence[int],
    guess: NDArray[np.float64],
) -> NDArray[np.float64]:
    """Move a free start that sits ON a bound (within a few ulp) just inside.

    There the transform is flat and the parameter can stay on the bound. The
    step is 0.1 % of the bound interval, or of the parameter's own scale (the
    bound, else the data-driven ``guess``) when there is no interval or it is
    over 10x wider than that scale. No absolute floor: a start of 1e-6 above a
    zero bound is an ordinary SI value and must not move.
    """
    out = p0.copy()
    for k in free:
        lo, hi = float(lb[k]), float(ub[k])
        width = hi - lo if np.isfinite(hi - lo) else 0.0
        on_lo = np.isfinite(lo) and out[k] - lo <= 4 * _EPS * max(abs(lo), width)
        on_hi = np.isfinite(hi) and hi - out[k] <= 4 * _EPS * max(abs(hi), width)
        if not (on_lo or on_hi):
            continue
        bound = lo if on_lo else hi
        scale = max(abs(bound), abs(float(guess[k]))) or width or 1.0
        if width and width <= 10 * scale:
            scale = width
        out[k] = bound + (1e-3 if on_lo else -1e-3) * scale
    return out


def _bound_to_free(pb: float, lo: float, hi: float) -> float:
    if lo == -np.inf and hi == np.inf:
        return pb
    if lo > -np.inf and hi == np.inf:
        return float(np.log(pb - lo + _EPS))
    if lo == -np.inf and hi < np.inf:
        return float(-np.log(hi - pb + _EPS))
    t = (pb - lo) / (hi - lo)
    t = max(min(t, 1 - _EPS), _EPS)
    return float(np.log(t / (1 - t)))


def _free_to_bound(pf: float, lo: float, hi: float) -> float:
    if lo == -np.inf and hi == np.inf:
        return pf
    if lo > -np.inf and hi == np.inf:
        return float(lo + np.exp(pf))
    if lo == -np.inf and hi < np.inf:
        return float(hi - np.exp(-pf))
    return float(lo + (hi - lo) / (1 + np.exp(-pf)))


def _bound_jacobian(pf: float, lo: float, hi: float) -> float:
    if lo == -np.inf and hi == np.inf:
        return 1.0
    if lo > -np.inf and hi == np.inf:
        return float(np.exp(pf))
    if lo == -np.inf and hi < np.inf:
        return float(np.exp(-pf))
    s = 1.0 / (1.0 + np.exp(-pf))
    return float((hi - lo) * s * (1 - s))


def _step_floors(
    name: str, x: NDArray[np.float64], y: NDArray[np.float64], z: NDArray[np.float64]
) -> NDArray[np.float64] | None:
    """Smallest Hessian step per parameter of a peak or decay model: MATLAB's 1e-6,
    reduced to 1e-4 of the data range the parameter lives in when that is smaller
    (x in metres made a 1e-6 step wider than the peak: wrong or missing errors)."""
    sx, sy, sz = (float(np.ptp(a)) for a in (x, y, z))
    if name == "Exponential Decay 2D":
        scales = [sz, sx, sy, sz]
    elif name in ("2D Gaussian", "2D Lorentzian", "2D Pseudo-Voigt"):
        scales = [sz, sx, sx, sy, sy, sz] + ([1.0] if name == "2D Pseudo-Voigt" else [])
    else:
        return None
    return np.asarray([min(1e-6, 1e-4 * v) if v > 0 else 1e-6 for v in scales])


def _numerical_hessian(
    fun: Any, x0: NDArray[np.float64], floor: NDArray[np.float64] | None = None
) -> NDArray[np.float64]:
    """Central-difference Hessian (the MATLAB step ``max(|x|·1e-4, 1e-6)``; see
    :func:`_step_floors` for data in small units)."""
    n = x0.size
    hess = np.zeros((n, n), dtype=float)
    f0 = fun(x0)
    h = np.maximum(np.abs(x0) * 1e-4, 1e-6 if floor is None else floor)
    for i in range(n):
        xp = x0.copy()
        xp[i] += h[i]
        xm = x0.copy()
        xm[i] -= h[i]
        hess[i, i] = (fun(xp) - 2 * f0 + fun(xm)) / h[i] ** 2
        for j in range(i + 1, n):
            xpp, xpm, xmp, xmm = x0.copy(), x0.copy(), x0.copy(), x0.copy()
            xpp[i] += h[i]
            xpp[j] += h[j]
            xpm[i] += h[i]
            xpm[j] -= h[j]
            xmp[i] -= h[i]
            xmp[j] += h[j]
            xmm[i] -= h[i]
            xmm[j] -= h[j]
            hess[i, j] = (fun(xpp) - fun(xpm) - fun(xmp) + fun(xmm)) / (4 * h[i] * h[j])
            hess[j, i] = hess[i, j]
    return hess


def _bounds(
    bound: Sequence[float] | None, n: int, default: float, name: str
) -> NDArray[np.float64]:
    if bound is None:
        return np.full(n, default, dtype=float)
    arr = np.asarray(bound, dtype=float)
    if arr.size != n:
        raise ValueError(f"{name} must have {n} elements, got {arr.size}")
    return arr


def surface_fit(
    x: ArrayLike,
    y: ArrayLike,
    z: ArrayLike,
    model: str | SurfaceModel,
    *,
    p0: Sequence[float] | None = None,
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    max_iter: int = 10000,
    linear: bool = False,
) -> dict[str, Any]:
    """Fit ``model`` to scattered ``(x, y, z)``.

    ``p0`` is the initial guess; when omitted it is derived via
    :func:`surface_auto_guess`. ``lower``/``upper`` bound each parameter
    (defaults ``-inf``/``+inf``); ``lower == upper`` holds that parameter fixed
    (excluded from the fit and the degrees of freedom), ``lower > upper`` is an
    error. ``linear=True`` solves the linear models (plane, paraboloid, poly2d)
    exactly by least squares when nothing is bounded or held. Returns a dict with ``params``,
    ``param_names``, ``errors`` (1-sigma, NaN if the Hessian is singular),
    ``residuals``, ``z_fit``, ``r2``, ``rmse``, ``chi_sq_red``, ``model_name``,
    ``n_points``, ``n_free`` (fitted parameters), ``fixed``, ``exit_flag``. When
    the exact solve's ``params`` cannot rebuild ``z_fit`` (offset x, y) it adds
    ``warnings``, ``xCenter``, ``xScale``, ``yCenter``, ``yScale`` and
    ``coeffsScaled``.
    """
    mdl = get_surface_model(model) if isinstance(model, str) else model
    xa = np.asarray(x, dtype=float).ravel()
    ya = np.asarray(y, dtype=float).ravel()
    za = np.asarray(z, dtype=float).ravel()
    n_pts = za.size
    n_p = mdl.n_params

    if p0 is None:
        p0_arr = surface_auto_guess(mdl, xa, ya, za)
    else:
        p0_arr = np.asarray(p0, dtype=float).ravel()
    if p0_arr.size != n_p:
        raise ValueError(f"p0 must have {n_p} elements for {mdl.name!r}, got {p0_arr.size}")
    lb = _bounds(lower, n_p, -np.inf, "lower")
    ub = _bounds(upper, n_p, np.inf, "upper")
    crossed = np.flatnonzero(lb > ub)
    if crossed.size:
        names = ", ".join(mdl.param_names[k] for k in crossed)
        raise ValueError(f"lower bound is above the upper bound for {names}")
    # lower == upper holds a parameter at that value (not fitted, no error).
    fixed = lb == ub
    free = np.flatnonzero(~fixed)
    n_f = int(free.size)

    unbounded = mdl.name in _LINEAR_TERMS and bool(np.isinf(lb).all() and np.isinf(ub).all())
    z_exact: NDArray[np.float64] | None = None
    if linear and unbounded:
        p_opt, errors_lin, z_exact, centred = _linear_solve(mdl.name, xa, ya, za)
        res_success = True
        p_free_opt = np.empty(0)
        cost = None
    else:
        p0_arr = np.asarray(np.clip(p0_arr, lb, ub), dtype=float)
        moved = _move_off_bounds(
            p0_arr, lb, ub, [int(k) for k in free], surface_auto_guess(mdl, xa, ya, za)
        )
        lbf, ubf = lb[free], ub[free]

        def expand(pf: NDArray[np.float64]) -> NDArray[np.float64]:
            full = np.where(fixed, lb, p0_arr)
            for j, k in enumerate(free):
                full[k] = _free_to_bound(float(pf[j]), float(lbf[j]), float(ubf[j]))
            return full

        def cost(p_free: NDArray[np.float64]) -> float:
            resid = za - mdl.func(expand(p_free), xa, ya).ravel()
            return float(np.sum(resid**2))

        def solve(start: NDArray[np.float64]) -> tuple[NDArray[np.float64], float, bool]:
            p_free0 = np.array(
                [_bound_to_free(float(start[k]), float(lb[k]), float(ub[k])) for k in free]
            )
            # A start mid-way between its bounds maps to ~0 in the free space,
            # where the default 5 % simplex step is nil and the parameter never
            # moved; fit_simplex gives such a coordinate an absolute step.
            bounded = [bool(np.isfinite(lb[k]) or np.isfinite(ub[k])) for k in free]
            res = minimize(
                cost,
                p_free0,
                method="Nelder-Mead",
                options={
                    "xatol": 1e-10,
                    "fatol": 1e-12,
                    "maxiter": max_iter,
                    "maxfev": max_iter * 2,
                    "initial_simplex": initial_simplex(p_free0, bounded),
                },
            )
            return np.asarray(res.x, dtype=float), float(res.fun), bool(res.success)

        if n_f:
            p_free_opt, best, res_success = solve(p0_arr)
            # A start on a bound can freeze there, but not always, and a moved
            # start can land in a worse basin: try both and keep the better.
            if not np.array_equal(moved, p0_arr):
                p_free_new, new, ok = solve(moved)
                if new < best or not np.isfinite(best):
                    p_free_opt, res_success = p_free_new, ok
        else:
            p_free_opt, res_success = np.empty(0), True
        p_opt = expand(p_free_opt)
        errors_lin = None
        if unbounded:  # offset x, y can leave the simplex far from the optimum
            # and a finite-difference Hessian there is mostly cancellation: exact errors
            p_lin, errors_lin, z_lin, centred = _linear_solve(mdl.name, xa, ya, za)
            total = float(np.sum((za - za.mean()) ** 2))
            if cost(p_free_opt) - float(np.sum((za - z_lin) ** 2)) > 1e-10 * total:
                p_opt, z_exact, res_success = p_lin, z_lin, True
    z_fit = z_exact
    if z_fit is None:
        z_fit = np.asarray(mdl.func(p_opt, xa, ya).ravel(), dtype=float)
    residuals = za - z_fit
    note: dict[str, Any] = {}
    if z_exact is not None:  # the listed parameters may not rebuild it (offset x, y)
        rebuilt = np.asarray(mdl.func(p_opt, xa, ya), dtype=float).ravel()
        # rounding of the values themselves is all the "range" a constant surface has
        near = max(1e-6 * float(np.ptp(z_fit)), 16 * _EPS * float(np.max(np.abs(za))))
        if not np.all(np.abs(rebuilt - z_fit) <= near):
            note = {"warnings": [_CANNOT_REBUILD], **centred}

    ss_res = float(np.sum(residuals**2))
    ss_tot = float(np.sum((za - za.mean()) ** 2))
    # Constant z (spread at rounding level of its own size) has no R^2. No absolute
    # floor: an epsilon floor read R^2 ~ 1 for any fit of small-magnitude z.
    flat = (4 * _EPS * float(np.max(np.abs(za), initial=0.0))) ** 2 * n_pts
    r2 = 1 - ss_res / ss_tot if ss_tot > flat else float("nan")
    dof = n_pts - n_f
    chi_sq_red = ss_res / max(dof, 1)
    rmse = float(np.sqrt(ss_res / n_pts))

    if errors_lin is not None:
        errors = errors_lin * (np.sqrt(chi_sq_red) if dof > 0 else np.nan)
    else:
        errors = np.full(n_p, np.nan, dtype=float)
        if n_f:
            floor = _step_floors(mdl.name, xa, ya, za)
            if floor is not None:  # a bounded parameter is searched in log space
                floor = np.where(np.isinf(lb) & np.isinf(ub), floor, 1e-6)[free]
            errors[free] = _param_errors(
                cost, p_free_opt, lb[free], ub[free], dof, chi_sq_red, n_f, floor
            )

    return {
        **note,
        "params": p_opt,
        "param_names": list(mdl.param_names),
        "errors": errors,
        "residuals": residuals,
        "z_fit": z_fit,
        "r2": r2,
        "rmse": rmse,
        "chi_sq_red": chi_sq_red,
        "model_name": mdl.name,
        "n_points": int(n_pts),
        "n_free": n_f,
        "fixed": [bool(f) for f in fixed],
        "exit_flag": 1 if res_success else 0,
    }


#: (power of x, power of y) per parameter, in catalog order.
_LINEAR_TERMS = {
    "Plane": ((1, 0), (0, 1), (0, 0)),
    "Paraboloid": ((2, 0), (0, 2), (1, 1), (1, 0), (0, 1), (0, 0)),
    "Polynomial 2D": ((0, 0), (1, 0), (0, 1), (2, 0), (1, 1), (0, 2)),
}


_CANNOT_REBUILD = (
    "the listed parameters cannot rebuild this surface at these X and Y values; "
    "use the centred coefficients"
)


def _linear_solve(
    name: str, x: NDArray[np.float64], y: NDArray[np.float64], z: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], dict[str, Any]]:
    """Exact least squares for the linear surface models, solved in centred,
    scaled x and y (raw powers of offset x, y lose the constant term to
    round-off). Returns ``(params, unit-variance standard errors, z_fit,
    centred)``: ``centred`` is the same surface in ``u = (x - xCenter) / xScale``
    and ``v`` likewise for y, ``coeffsScaled`` in parameter order."""
    terms = _LINEAR_TERMS[name]
    degree = max(i + j for i, j in terms)
    xd, x_centre, x_half, bx = centred_basis(x, degree)
    yd, y_centre, y_half, by = centred_basis(y, degree)
    amat = np.column_stack([xd[:, i] * yd[:, j] for i, j in terms])
    back = np.array([[bx[a, i] * by[b, j] for i, j in terms] for a, b in terms])
    coef, *_ = np.linalg.lstsq(amat, z, rcond=None)
    try:
        se = np.sqrt(np.diag(back @ np.linalg.inv(amat.T @ amat) @ back.T))
    except np.linalg.LinAlgError:
        se = np.full(len(terms), np.nan)
    centred = {
        "xCenter": x_centre,
        "xScale": x_half,
        "yCenter": y_centre,
        "yScale": y_half,
        "coeffsScaled": [float(c) for c in coef],
    }
    return (
        np.asarray(back @ coef, float),
        np.asarray(se, float),
        np.asarray(amat @ coef, float),
        centred,
    )


def _param_errors(
    cost: Any,
    p_free_opt: NDArray[np.float64],
    lb: NDArray[np.float64],
    ub: NDArray[np.float64],
    dof: int,
    chi_sq_red: float,
    n_p: int,
    floor: NDArray[np.float64] | None = None,
) -> NDArray[np.float64]:
    """1-sigma errors via the numerical Hessian, mapped through the transform Jacobian."""
    errors = np.full(n_p, np.nan, dtype=float)
    if dof <= 0:
        return errors
    hess = _numerical_hessian(cost, p_free_opt, floor)
    try:
        cov_free = np.linalg.inv(hess / 2) * chi_sq_red
    except np.linalg.LinAlgError:
        return errors
    diag = np.diag(cov_free)
    if np.all(diag >= 0):
        se_free = np.sqrt(diag)
        for k in range(n_p):
            errors[k] = se_free[k] * abs(_bound_jacobian(p_free_opt[k], lb[k], ub[k]))
    return errors
