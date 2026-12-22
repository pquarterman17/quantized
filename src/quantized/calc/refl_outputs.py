r"""One model evaluation and the records a reflectivity fit reports from it.

``channel_model`` evaluates one measured curve's model at a parameter vector;
``curve_records`` and ``profile_records`` turn that into the ``curves`` and
``sld_profiles`` of a fit's result. A fit (:func:`quantized.calc.refl_fit.fit_reflectivity`)
and a plain evaluation at fixed values
(:func:`quantized.calc.refl_fit.evaluate_reflectivity`) both build their output
here, so the two can never describe the same values differently.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_instrument import evaluate_curve
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_period import reflect_rows
from quantized.calc.refl_profile_grid import profile_points
from quantized.calc.refl_spin_model import spin_matrix_curve, warm_sections
from quantized.calc.sld_substrate import plateau_range_substrate, sld_profile_substrate

_TINY = 1e-300


def channel_model(ch: ReflChannel, params: ReflParams, v: NDArray[np.float64], stack: ReflStack,
                  m: NDArray[np.bool_]) -> NDArray[np.float64]:
    stack = stack.for_channel(ch)  # this curve's sample (calc.refl_sets)

    def curve(q: NDArray[np.float64], res: Any) -> NDArray[np.float64]:
        if stack.matrix and ch.spin:  # spin-flip or tilted magnetisation (calc.refl_spin_model)
            return spin_matrix_curve(ch, params, v, stack, m, (q, res))
        if stack.mixture is not None:
            return stack.mixture.reflect(ch, params, v, stack.compact(params, v, ch.spin), m,
                                         (q, res))
        return reflect_rows(
            q,
            *stack.compact(params, v, ch.spin),
            scale=params.get(v, ch.scale_name, 1.0),
            background=params.get(v, ch.background_name, 0.0),
            resolution=res,
        )

    return evaluate_curve(ch, params, v, m, curve)


def channel_residuals(ch: ReflChannel, model: NDArray[np.float64], m: NDArray[np.bool_],
                      weighting: str) -> NDArray[np.float64]:
    if weighting == "dr":
        assert ch.dr is not None
        return np.asarray((model - ch.r_all[m]) / ch.dr[m], dtype=float)
    return np.asarray(np.log10(np.maximum(model, _TINY)) - np.log10(ch.r_all[m]), dtype=float)


def curve_records(chans: list[ReflChannel], masks: list[NDArray[np.bool_]], params: ReflParams,
                  v: NDArray[np.float64], stack: ReflStack, weighting: str) -> list[dict[str, Any]]:
    """Per-channel ``curves`` (q, r, dr, model, residual on the usable points)."""
    curves = []
    warm_sections(chans, masks, params, v, stack)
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
    return curves


def set_records(curves: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One record per data set (``S1``, ``S2``, ...), in order of first appearance: its points
    and the sum of its curves' objective, so the fit can say which data set fits worse.

    ``chi2`` and ``reduced_chi2`` (``chi2 / n_points``, no free-parameter correction: the
    parameters are shared) for dr weighting, ``sum_sq_log`` and ``reduced_sum_sq_log`` for log."""
    out: dict[str, dict[str, Any]] = {}
    for c in curves:
        rec = out.setdefault(str(c["set"]), {"set": str(c["set"]), "chi2": 0.0 if c["chi2"]
                                             is not None else None, "sum_sq_log": 0.0
                                             if c["sum_sq_log"] is not None else None,
                                             "n_points": 0})
        rec["n_points"] += int(c["n_points"])
        for key in ("chi2", "sum_sq_log"):
            if rec[key] is not None:
                rec[key] += float(c[key])
    for rec in out.values():
        key = "chi2" if rec["chi2"] is not None else "sum_sq_log"
        rec["reduced_" + key] = rec[key] / rec["n_points"]
    return list(out.values())


def profile_records(chans: list[ReflChannel], params: ReflParams, v: NDArray[np.float64],
                    stack: ReflStack, sld_points: int) -> list[dict[str, Any]]:
    """One SLD profile per (sample, spin state) present in the data (and per stack of a mixture)."""
    profiles = []
    for sample, spin in sorted({(c.sample, c.spin) for c in chans}):
        shown = stack.for_sample(sample).profiles(params, v, spin)
        # The stacks of a mixture share one depth axis, so a bare substrate is a step drawn
        # against the film, not a separate short profile; it reaches every stack's ambient
        # and substrate plateau, a rough interface's tail included (calc.sld_substrate). The depth
        # is the distance from the substrate surface (calc.sld_substrate), the app's one convention.
        z_range = plateau_range_substrate([r for _, r in shown])
        # A short period needs a finer depth grid than the default (calc.refl_profile_grid).
        n_z = (profile_points([r for _, r in shown], sld_points, z_range[1] - z_range[0])
               if stack.has_repeats else sld_points)
        for name, rows in shown:
            z, sld = sld_profile_substrate(rows, n_points=n_z, d_range=z_range)
            profiles.append({"set": sample, "spin": {0: None, 1: "+", -1: "-"}[spin],
                             **({"stack": name} if name else {}),
                             "z": np.asarray(z).tolist(), "sld": np.asarray(sld).tolist()})
    return profiles
