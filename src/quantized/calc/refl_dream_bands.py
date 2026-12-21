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
from quantized.calc.refl_fit import channel_model
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.sld import plateau_range, sld_profile

__all__ = ["PERCENTILES", "posterior_bands"]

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
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """R(Q) percentile bands per channel and SLD(z) bands per spin state."""
    models: list[list[NDArray[np.float64]]] = [[] for _ in chans]
    spins = sorted({c.spin for c in chans})
    Profile = tuple[NDArray[np.float64], NDArray[np.float64]]
    # One list per (spin, stack): a mixture of two stacks has two profiles per spin, named
    # stack 1 / stack 2 (the share of the area is the mix.fraction posterior): the first alone
    # is not the sample.
    profiles: dict[tuple[int, int], list[Profile]] = {}
    names: dict[tuple[int, int], str | None] = {}
    for j, x in enumerate(xs):
        if abort_check is not None and abort_check():
            raise DreamCancelled("cancelled while computing the bands")
        if progress_callback is not None and j % 20 == 0:
            progress_callback(0.95 + 0.04 * j / max(1, len(xs)))
        v = params.full(x)
        for c, m, acc in zip(chans, masks, models, strict=True):
            acc.append(channel_model(c, params, v, stack, m))
        for s in spins:
            shown = stack.profiles(params, v, s)
            # The stacks of a mixture share one depth axis, as in the fit result.
            z_range = plateau_range([r for _, r in shown]) if len(shown) > 1 else None
            for k, (name, rows) in enumerate(shown):
                z, sld = sld_profile(rows, n_points=sld_points, z_range=z_range)
                profiles.setdefault((s, k), []).append(
                    (np.asarray(z, dtype=float), np.asarray(sld, dtype=float)))
                names[(s, k)] = None if name is None else f"stack {k + 1}"
    r_bands = [{
        "label": c.label, "spin": c.spin_label,
        "q": c.q_all[m].tolist(), "r": c.r_all[m].tolist(),
        "dr": None if c.dr is None else c.dr[m].tolist(),
        **_percentile_rows(np.vstack(acc)),
    } for c, m, acc in zip(chans, masks, models, strict=True)]
    sld_bands = []
    for s, k in sorted(profiles):
        lo = min(float(z[0]) for z, _ in profiles[(s, k)])
        hi = max(float(z[-1]) for z, _ in profiles[(s, k)])
        grid = np.linspace(lo, hi, sld_points)
        # Outside a draw's own range its profile is flat (ambient / substrate),
        # which is exactly what np.interp's end-value hold gives.
        on_grid = np.vstack([np.interp(grid, z, sld) for z, sld in profiles[(s, k)]])
        sld_bands.append({"spin": {0: None, 1: "+", -1: "-"}[s],
                          **({"stack": names[(s, k)]} if names[(s, k)] else {}),
                          "z": grid.tolist(), **_percentile_rows(on_grid)})
    return r_bands, sld_bands
