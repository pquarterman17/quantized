"""Credible bands for a reflectivity posterior (audit P2.2, used by
:mod:`quantized.calc.refl_dream`).

Pure calc layer. Given posterior draws of the bound-normalised free vector,
the R(Q) band of each channel on its fitted points and the SLD(z) band of
each spin state on one common z grid (each draw's ``sld_profile``
interpolated onto it): the ``PERCENTILES`` over the draws. Stops only for a
cancel (``abort_check``); the caller bounds the cost through the draw count.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.refl_dream_magnetic import MagneticBands
from quantized.calc.refl_fit import channel_model
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_profile_grid import MAX_POINTS, profile_points
from quantized.calc.refl_spin_model import warm_sections
from quantized.calc.sld_substrate import plateau_range_substrate, sld_profile_substrate

__all__ = ["PERCENTILES", "derived_posteriors", "posterior_bands"]

#: The band percentiles, low to high.
PERCENTILES = (2.5, 16.0, 50.0, 84.0, 97.5)
_BAND_KEYS = ("lo95", "lo68", "median", "hi68", "hi95")

ProgressFn = Callable[[float], None]
AbortFn = Callable[[], bool]


def _percentile_rows(stack: NDArray[np.float64]) -> dict[str, list[float]]:
    rows = np.percentile(stack, PERCENTILES, axis=0)
    return {key: np.asarray(row, dtype=float).tolist()
            for key, row in zip(_BAND_KEYS, rows, strict=True)}


def posterior_bands(
    params: ReflParams, chans: list[ReflChannel], masks: list[NDArray[np.bool_]], stack: ReflStack,
    xs: NDArray[np.float64], sld_points: int, progress_callback: ProgressFn | None,
    abort_check: AbortFn | None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """R(Q) percentile bands per channel, SLD(z) bands per spin state, and (tilted or
    spin-flip models only, else empty) nuclear / magnetic / angle bands per stack."""
    magnetic = MagneticBands()
    models: list[list[NDArray[np.float64]]] = [[] for _ in chans]
    # One band per (sample, spin): a joint fit of several samples draws each one's own.
    spins = sorted({(c.sample, c.spin) for c in chans})
    Profile = tuple[NDArray[np.float64], NDArray[np.float64]]
    # One list per (spin, stack): a mixture of two stacks has two profiles per spin, named
    # stack 1 / stack 2 (the share of the area is the mix.fraction posterior): the first alone
    # is not the sample.
    profiles: dict[tuple[str, int, int], list[Profile]] = {}
    names: dict[tuple[str, int, int], str | None] = {}
    n_z = sld_points  # a repeat block needs a finer depth grid (calc.refl_profile_grid)
    for j, x in enumerate(xs):
        if abort_check is not None and abort_check():
            raise DreamCancelled("cancelled while computing the bands")
        if progress_callback is not None and j % 20 == 0:
            progress_callback(0.95 + 0.04 * j / max(1, len(xs)))
        v = params.full(x)
        warm_sections(chans, masks, params, v, stack)
        for c, m, acc in zip(chans, masks, models, strict=True):
            acc.append(channel_model(c, params, v, stack, m))
        magnetic.add(stack, params, v, chans, sld_points)
        for sample, s in spins:
            shown = stack.for_sample(sample).profiles(params, v, s)
            # The stacks of a mixture share one depth axis, as in the fit result.
            z_range = plateau_range_substrate([r for _, r in shown]) if len(shown) > 1 else None
            if stack.has_repeats and j == 0 and (sample, s) == spins[0]:
                # The grid is fixed from the first draw (margin: a draw may be thicker).
                n_z = min(MAX_POINTS, profile_points([r for _, r in shown], sld_points) * 5 // 4)
            for k, (name, rows) in enumerate(shown):
                z, sld = sld_profile_substrate(rows, n_points=n_z, d_range=z_range)
                profiles.setdefault((sample, s, k), []).append(
                    (np.asarray(z, dtype=float), np.asarray(sld, dtype=float)))
                names[(sample, s, k)] = None if name is None else f"stack {k + 1}"
    r_bands = [{
        "set": c.sample, "label": c.label, "spin": c.spin_label,
        "q": c.q_all[m].tolist(), "r": c.r_all[m].tolist(),
        "dr": None if c.dr is None else c.dr[m].tolist(),
        **_percentile_rows(np.vstack(acc)),
    } for c, m, acc in zip(chans, masks, models, strict=True)]
    sld_bands = []
    for sample, s, k in sorted(profiles):
        lo = min(float(z[0]) for z, _ in profiles[(sample, s, k)])
        hi = max(float(z[-1]) for z, _ in profiles[(sample, s, k)])
        grid = np.linspace(lo, hi, n_z)
        # Outside a draw's own range its profile is flat (ambient / substrate),
        # which is exactly what np.interp's end-value hold gives.
        on_grid = np.vstack([np.interp(grid, z, sld) for z, sld in profiles[(sample, s, k)]])
        sld_bands.append({"set": sample, "spin": {0: None, 1: "+", -1: "-"}[s],
                          **({"stack": names[(sample, s, k)]} if names[(sample, s, k)] else {}),
                          "z": grid.tolist(), **_percentile_rows(on_grid)})
    return r_bands, sld_bands, magnetic.result()


_DERIVED_DRAWS = 4000


def derived_posteriors(
    params: ReflParams, pool: NDArray[np.float64], best_x: NDArray[np.float64]
) -> list[dict[str, Any]]:
    """The posterior of each derived (expression) parameter: its expression evaluated
    on the draws. No R-hat of its own: the free parameters it is built from carry it."""
    idx = [i for i, e in enumerate(params.expr) if e is not None]
    if not idx or not pool.shape[0]:
        return []
    take = np.unique(np.linspace(0, pool.shape[0] - 1, min(_DERIVED_DRAWS, pool.shape[0]))
                     .astype(int))
    vals = np.vstack([params.full(pool[k]) for k in take])
    at_best = params.full(best_x)
    out = []
    for i in idx:
        col = vals[:, i]
        out.append({
            "name": params.names[i], "tie": None, "derived": True, "expr": params.expr[i],
            "median": float(np.median(col)),
            "interval68": [float(x) for x in np.percentile(col, [16.0, 84.0])],
            "interval95": [float(x) for x in np.percentile(col, [2.5, 97.5])],
            "map": float(at_best[i]), "rhat": None, "rhat_flag": False, "at_bound": False,
        })
    return out
