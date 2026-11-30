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


def _on(value: float, bound: float) -> bool:
    return math.isfinite(bound) and abs(value - bound) <= _ON_BOUND * max(1.0, abs(bound))


def unconverged_reasons(
    message: str,
    names: Sequence[str],
    sp_opt: NDArray[np.float64],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    super_idx: NDArray[np.int_],
    shared_slots: int,
    slots: Sequence[int],
) -> list[str]:
    """The optimizer's own message, then each free parameter that ended on a bound.

    ``sp_opt`` / ``lower`` / ``upper`` are per super-slot; the first ``shared_slots``
    slots are shared groups. A parameter on a bound in every series it is fitted in
    is reported once.
    """
    out = [f"optimizer stopped: {str(message).strip().rstrip('.')}"]
    free = set(slots)
    k, p = super_idx.shape
    for pi, name in enumerate(names):
        for side, bound in (("lower", lower), ("upper", upper)):
            hit: list[int] = []
            value = math.nan
            for ki in range(k):
                s = int(super_idx[ki, pi])
                if s in free and _on(float(sp_opt[s]), float(bound[s])):
                    hit.append(ki)
                    value = float(bound[s])
            if not hit:
                continue
            shared = all(int(super_idx[ki, pi]) < shared_slots for ki in hit)
            where = "shared" if shared else "series " + ", ".join(str(ki + 1) for ki in hit)
            out.append(f"parameter {name} ({where}) ended on its {side} bound {value:g}: "
                       "widen that bound or start away from it")
    return out
