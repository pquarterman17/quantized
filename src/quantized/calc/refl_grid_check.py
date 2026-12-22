r"""A check of a fitted model on a much finer averaging grid.

Pure calc layer, used by :func:`quantized.calc.refl_fit.fit_reflectivity`. The resolution
average of a model curve (``calc.refl_quad``) is accurate to about 1e-4 of R for ordinary
stacks, but a feature narrower than its grid, a guided-mode dip, can be missed (the known limit
in that module's header). The fit cannot see that: it minimises the curve it computes. So after
the fit the final model is computed ONCE MORE on a grid :data:`FACTOR` times finer and compared
with the curve the fit used; where they differ by more than :data:`TOLERANCE` of the point's error
bar, the result carries a warning naming how many points moved and the largest shift.

Cost: one extra evaluation of every smeared curve, at about :data:`FACTOR` times the nodes of
an ordinary one (measured on the parity files 2026-12-22: 0.01 to 0.09 s after fits of 0.1 to
6 s, about three ordinary evaluations), and none for a model without a resolution (nothing is
averaged). Only the points with an error bar can be judged; a fit weighted without one makes no
check. It finds what the grid under-samples at a factor of four and the finer grid still
resolves; a feature narrower than that is not seen by it either (``calc.refl_quad`` header).
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_outputs import channel_model
from quantized.calc.refl_quad_grid import finer
from quantized.calc.refl_spin_model import warm_sections

__all__ = ["FACTOR", "TOLERANCE", "grid_check_notes"]

FACTOR = 4.0
TOLERANCE = 0.10


def _smeared(c: ReflChannel) -> bool:
    return c.resolution is not None or c.dq is not None or c.divergence is not None


def grid_check_notes(chans: list[ReflChannel], masks: list[NDArray[np.bool_]],
                     params: ReflParams, v: NDArray[np.float64], stack: ReflStack,
                     models: list[NDArray[np.float64]]) -> list[str]:
    """Warnings from one evaluation of the model on a grid :data:`FACTOR` times finer.
    ``models`` are the curves the fit reported (one per channel, on its points)."""
    todo = [i for i, c in enumerate(chans) if _smeared(c) and c.dr is not None]
    if not todo:
        return []
    moved = 0
    worst = 0.0
    where = ""
    with finer(FACTOR):
        warm_sections([chans[i] for i in todo], [masks[i] for i in todo], params, v, stack)
        for i in todo:
            c, m = chans[i], masks[i]
            fine = channel_model(c, params, v, stack, m)
            assert c.dr is not None
            dr = c.dr[m]
            ok = np.isfinite(dr) & (dr > 0)
            shift = np.zeros(fine.size)
            shift[ok] = np.abs(fine[ok] - models[i][ok]) / dr[ok]
            moved += int(np.count_nonzero(shift > TOLERANCE))
            k = int(np.argmax(shift)) if shift.size else 0
            if shift.size and shift[k] > worst:
                worst = float(shift[k])
                where = f"{c.label} at Q = {float(c.q_all[m][k]):.4g}"
    if not moved:
        return []
    return [f"the resolution average of the fitted model changes by more than "
            f"{TOLERANCE:.0%} of an error bar at {moved} point{'s' if moved != 1 else ''} when it "
            f"is computed on a {FACTOR:g} times finer grid (largest shift {worst:.2g} error bars, "
            f"{where}): a feature narrower than the averaging grid, such as a guided-mode "
            "dip, may be missing from the fit"]
