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
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_period import reflect_rows
from quantized.calc.refl_profile_grid import profile_points
from quantized.calc.refl_spin_model import spin_matrix_curve
from quantized.calc.sld_substrate import plateau_range_substrate, sld_profile_substrate

_TINY = 1e-300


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


def curve_records(chans: list[ReflChannel], masks: list[NDArray[np.bool_]], params: ReflParams,
                  v: NDArray[np.float64], stack: ReflStack, weighting: str) -> list[dict[str, Any]]:
    """Per-channel ``curves`` (q, r, dr, model, residual on the usable points)."""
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
    return curves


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
