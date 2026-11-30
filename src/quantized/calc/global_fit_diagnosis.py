"""Why a global fit stopped without converging.

Pure calc layer. ``Fit did not converge`` used to be the whole message; the
optimizer knows why (iteration limit, a flat simplex) and the final parameters
show which ones are sitting on a bound, which is the usual cause (a start or a
bound that leaves no room, a bound the data wants to cross). Both are named here.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

__all__ = ["unconverged_reasons"]

_ON_BOUND = 1e-6  # relative: the logit/log transform saturates a hair inside the bound


def _on(value: float, bound: float, other: float, start: float) -> bool:
    """``value`` sits on ``bound``, judged on the parameter's OWN scale.

    The scale is the width of its box when both sides are finite, else the
    larger of its start and the bound. A fixed absolute window (the old
    ``max(1, |bound|)``) called a rate of 5e-7 "on its lower bound 0" although
    the true value was 3e-8: a parameter of small natural scale is never
    judged against 1.
    """
    if not math.isfinite(bound):
        return False
    width = abs(bound - other) if math.isfinite(other) else 0.0
    scale = width if width > 0 else max(abs(bound), abs(start))
    return abs(value - bound) <= _ON_BOUND * scale


def unconverged_reasons(
    message: str,
    names: Sequence[str],
    sp_opt: NDArray[np.float64],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    super_idx: NDArray[np.int_],
    shared_slots: int,
    slots: Sequence[int],
    start: NDArray[np.float64] | None = None,
) -> list[str]:
    """The optimizer's own message, then each free parameter that ended on a bound.

    ``sp_opt`` / ``lower`` / ``upper`` are per super-slot; the first ``shared_slots``
    slots are shared groups. ``start`` (per super-slot) sets the scale of a half-open box.
    A parameter on a bound in every series it is fitted in
    is reported once.
    """
    out = [f"optimizer stopped: {str(message).strip().rstrip('.')}"]
    free = set(slots)
    k, p = super_idx.shape
    for pi, name in enumerate(names):
        for side, bound, opp in (("lower", lower, upper), ("upper", upper, lower)):
            hit: list[int] = []
            value = math.nan
            for ki in range(k):
                s = int(super_idx[ki, pi])
                if s in free and _on(
                    float(sp_opt[s]), float(bound[s]), float(opp[s]),
                    float(sp_opt[s] if start is None else start[s]),
                ):
                    hit.append(ki)
                    value = float(bound[s])
            if not hit:
                continue
            shared = all(int(super_idx[ki, pi]) < shared_slots for ki in hit)
            where = "shared" if shared else "series " + ", ".join(str(ki + 1) for ki in hit)
            out.append(f"parameter {name} ({where}) ended on its {side} bound {value:g}: "
                       "widen that bound or start away from it")
    return out
