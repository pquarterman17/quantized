"""Fit a SANS form-factor model (sphere, shell, cylinder) to I(Q), with resolution smearing.

Pure calc layer. The model is the one registered for Curve Fit (``fit_models_sans``); here it is
averaged over the resolution of every point before it meets the data: a Gaussian ``dQ`` per point
(pinhole) or a slit length ``dQl`` (USANS), see ``sans_resolution``. Without a resolution the
model is NOT smeared and ``smearing`` says "none". Without errors every point is weighted by its
own intensity (a fit on the log scale) and the parameter errors are scaled from the scatter;
points with ``I <= 0`` are then left out and counted in a warning.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any, cast

import numpy as np
from numpy.typing import NDArray

from .fit_autoguess import auto_guess
from .fit_guess_sans import SANS_MODELS
from .fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from .fitting import curve_fit
from .sans_fit_check import curve_describes_data, dominant_error_note
from .sans_resolution import pinhole_nodes, slit_nodes, smear

__all__ = ["fit_sans_model", "model_size", "smeared_curve"]

F64 = NDArray[np.float64]
# A smeared evaluation is costly; data with no particle in them would run to the default 5000.
_ITER_PER_PARAM = 150


def model_size(model: str, p: F64 | list[float]) -> float:
    """The longest length in the model (Å): sets how finely the smearing sum must sample."""
    if model == "SANS sphere":
        return float(p[1]) * (1.0 + 3.0 * max(float(p[3]), 0.0))
    if model == "SANS spherical shell":
        return float(p[1]) + float(p[2])
    return float(p[1]) + float(p[2])  # cylinder: radius + length


def smeared_curve(
    model: str, q: F64, p: F64 | list[float], dq: F64 | None = None, slit: float | None = None
) -> F64:
    """The model at ``q`` with parameters ``p``, averaged over the resolution when one is given."""
    fcn = FIT_MODELS[model]["fcn"]
    pa = np.asarray(p, dtype=float)
    size = model_size(model, pa)
    nodes = None
    if slit is not None:
        nodes = slit_nodes(q, slit, size)
    elif dq is not None and np.any(np.isfinite(dq) & (dq > 0)):
        nodes = pinhole_nodes(q, dq, size)
    if nodes is None:
        return np.asarray(fcn(q, pa), dtype=float)
    return smear(lambda t: np.asarray(fcn(t, pa), dtype=float), nodes)


def _scale_for_contrasts(
    model: str,
    names: list[str],
    guess: list[float],
    given: Sequence[float | None],
    q0: float,
) -> list[float]:
    """The automatic scale was worked out with the default contrasts; with other contrasts
    given it started off by their ratio squared, and the fit could end in a wrong minimum."""
    contrasts = [k for k, n in enumerate(names) if "contrast" in n and given[k] is not None]
    if not contrasts or given[0] is not None:
        return guess
    unit = list(guess)
    unit[0], unit[-1] = 1.0, 0.0
    mine = list(unit)
    for k in contrasts:
        mine[k] = float(cast(float, given[k]))
    at = np.array([q0])
    a = float(evaluate(model, at, np.array(unit))[0])
    b = float(evaluate(model, at, np.array(mine))[0])
    out = list(guess)
    if a > 0 and b > 0:
        out[0] = guess[0] * a / b
    return out


def fit_sans_model(
    model: str,
    q: F64,
    i: F64,
    di: F64 | None = None,
    dq: F64 | None = None,
    slit_length: float | None = None,
    q_min: float | None = None,
    q_max: float | None = None,
    p0: list[float | None] | None = None,
    fixed: list[bool] | None = None,
    lower: list[float | None] | None = None,
    upper: list[float | None] | None = None,
) -> dict[str, Any]:
    if model not in SANS_MODELS:
        raise ValueError(f"unknown small-angle model: {model}")
    q = np.asarray(q, dtype=float)
    i = np.asarray(i, dtype=float)
    d = None if di is None else np.asarray(di, dtype=float)
    r = None if dq is None else np.asarray(dq, dtype=float)
    if (
        q.shape != i.shape
        or (d is not None and d.shape != q.shape)
        or (r is not None and r.shape != q.shape)
    ):
        raise ValueError("q, I, dI and dQ must have the same length")
    # With an error column a point at or below zero is data like any other (a subtracted
    # background scatters about zero); dropping those biased the background upwards. Without
    # one the weights are 1/I^2, which such a point does not have.
    ok = np.isfinite(q) & np.isfinite(i) & (q > 0)
    if d is not None:
        ok &= np.isfinite(d) & (d > 0)
    if q_min is not None:
        ok &= q >= q_min
    if q_max is not None:
        ok &= q <= q_max
    n_nonpos = int(np.count_nonzero(ok & (i <= 0))) if d is None else 0
    if n_nonpos:
        ok &= i > 0
    idx = np.flatnonzero(ok)
    idx = idx[np.argsort(q[idx], kind="stable")]
    spec = FIT_MODELS[model]
    fix = default_fixed(model, fixed)
    n_free = spec["nParams"] - sum(bool(f) for f in (fix or []))
    if idx.size < n_free + 2:
        raise ValueError(
            f"only {idx.size} points in the range; {n_free} free parameters "
            f"need at least {n_free + 2}"
        )
    qv, iv = q[idx], i[idx]
    dv = None if d is None else d[idx]
    rv = None if r is None else r[idx]
    smearing = (
        "slit"
        if slit_length is not None
        else "pinhole"
        if rv is not None and np.any(np.isfinite(rv) & (rv > 0))
        else "none"
    )
    if p0 is not None and len(p0) != spec["nParams"]:
        raise ValueError(
            f"{model} has {spec['nParams']} parameters, {len(p0)} start values were given"
        )
    positive = iv > 0  # the start values are estimated on log scales
    guess = (
        auto_guess(model, qv[positive], iv[positive]) if positive.any() else list(spec["p0"])
    )
    names = [str(n) for n in spec["paramNames"]]
    given = [None] * len(names) if p0 is None else p0
    size = [k for k, n in enumerate(names) if "radius (" in n or "thickness" in n or "length" in n]
    no_size_start = all(given[k] is None and guess[k] == spec["p0"][k] for k in size)
    guess = _scale_for_contrasts(model, names, guess, given, float(qv[0]))
    # a missing start value (None) is the automatic one
    start = (
        guess
        if p0 is None
        else [g if v is None else float(v) for g, v in zip(guess, p0, strict=False)]
    )
    lo, hi = with_domain_bounds(model, lower, upper)
    weights = 1.0 / (dv**2 if dv is not None else iv**2)

    def fcn(x: F64, p: F64) -> F64:
        # x is the fitted Q; the resolution is that of the same points
        return smeared_curve(model, x, p, rv, slit_length)

    res = curve_fit(
        qv,
        iv,
        fcn,
        start,
        lower=lo,
        upper=hi,
        weights=weights,
        fixed=fix,
        scale_errors=dv is None,
        max_iter_per_param=_ITER_PER_PARAM,
    )
    curve = smeared_curve(model, qv, res["params"], rv, slit_length)
    unsmeared = smeared_curve(model, qv, res["params"]) if smearing != "none" else curve
    res = dict(res)
    notes = list(res.get("warnings", []))
    describes = curve_describes_data(curve, iv, di=dv)
    if n_nonpos:
        notes.append(
            f"{n_nonpos} point{'s' if n_nonpos != 1 else ''} with I at or below zero "
            f"{'were' if n_nonpos != 1 else 'was'} left out: without an error column they "
            "cannot be weighted."
        )
    if no_size_start:
        notes.append(
            "No Guinier region was found to estimate a start size, so the fit began at the "
            "model's default size and may have settled in a wrong minimum. Give a start radius."
        )
    note = dominant_error_note(dv)
    if note:
        notes.append(note)
    if not describes:
        notes.append(
            "The fitted curve leaves the range of the data, so this fit does not describe them. "
            "No curve is drawn."
        )
    res.update(
        warnings=notes,
        describes_data=describes,
    )
    res.update(
        {
            "paramNames": list(spec["paramNames"]),
            "fixed": [bool(f) for f in (fix or [False] * spec["nParams"])],
            "used_indices": [int(k) for k in idx],
            "curve": curve,
            "curve_unsmeared": unsmeared,
            "smearing": smearing,
            "weighted": dv is not None,
        }
    )
    return res
