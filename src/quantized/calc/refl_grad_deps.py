r"""Which free parameters each channel of a fit depends on.

Pure calc layer. A joint fit of several data sets has many channels and parameters, and a
data set's own values (its scale, its magnetic SLDs, its cells of a second stack) touch only its
own channels; the shared ones touch all. Building the kernel inputs, the derivative columns and
the resolution averages of every parameter for every channel multiplies the work by the number
of data sets for nothing. The map built here says, per channel group, which columns can be
nonzero, and the exact Jacobian (``calc.refl_grad_model``) and the differences
(``calc.refl_grad_diff``) both compute only those.

How it is found: by PROBING the model's own builders (``calc.refl_grad_inputs.gather``, everything
a curve reads: rows, magnetic SLDs, angles, scale, background, share, instrument values), never
from parameter names, so ties, expressions (an expression depends on whatever it names, across
data sets too), groups, graded layers, repeats and drift are all covered as the builders cover
them. Each free value is moved in turn from two points (the start, and a fixed pseudo-random
one) and a channel group depends on it if anything it reads changes bit for bit, or its
structure changes. A change that exists at neither point (a dependence that is conditional on the
values: ``min`` or ``max`` in an expression) would be missed, and a missed one is a slope of 0
where the fit needs one. A model whose expressions use them is therefore not probed (every column
is kept), nor is one with a single group; ``tests/test_refl_grad_sparse.py`` compares the sparse
path with the full one for every feature.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_grad_inputs import gather, group_key
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams

__all__ = ["dependencies"]

F64 = NDArray[np.float64]
#: Size of the probing step (normalised units) and the seed of the second probing point.
STEP = 0.08
SEED = 20261224
_CONDITIONAL = re.compile(r"\b(min|max)\b")


def dependencies(params: ReflParams, chans: list[ReflChannel], stack: ReflStack, x: F64
                 ) -> dict[Any, NDArray[np.intp]]:
    """``{group key: indices of the free parameters its channels depend on}``."""
    n = len(params.free)
    reps: dict[Any, tuple[ReflChannel, ReflStack]] = {}
    for c in chans:
        st = stack.for_channel(c)
        reps.setdefault(group_key(c, st), (c, st))
    everything = np.arange(n, dtype=np.intp)
    conditional = any(e and _CONDITIONAL.search(e) for e in params.expr)
    if len(reps) <= 1 or n == 0 or conditional:
        return {k: everything for k in reps}
    rng = np.random.default_rng(SEED)
    points = [np.clip(np.asarray(x, dtype=float), 0.1, 0.9), rng.uniform(0.15, 0.85, n)]
    hit = {k: np.zeros(n, dtype=bool) for k in reps}
    for pt in points:
        v0 = params.full(pt)
        base = {k: gather(c, params, v0, st) for k, (c, st) in reps.items()}
        for j in range(n):
            todo = [k for k in reps if not hit[k][j]]
            if not todo:
                continue
            q = pt.copy()
            q[j] += STEP if pt[j] + STEP <= 1.0 else -STEP
            vq = params.full(q)
            for k in todo:
                c, st = reps[k]
                g = gather(c, params, vq, st)
                b = base[k]
                if g.signature != b.signature or not np.array_equal(g.vec, b.vec):
                    hit[k][j] = True
    return {k: np.flatnonzero(h).astype(np.intp) for k, h in hit.items()}
