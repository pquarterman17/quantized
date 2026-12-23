r"""Finite differences that evaluate only the channels a parameter can change.

Pure calc layer. The solver's own differences (scipy ``2-point``) evaluate the whole model once
per free parameter. In a joint fit of several data sets a data set's own values (its scale, its
magnetic SLDs, its cells of a second stack) change only its own channels, so most of those
evaluations recompute curves that cannot move. :class:`SparseDifference` takes the dependence map
of ``calc.refl_grad_deps`` and, for each parameter, evaluates the model again on the channels
that depend on it, with the step of the solver's differences (forward, ``sqrt(eps)`` in the
bound-normalised coordinate, backward at the upper bound): the same numbers as the solver would
get, from less work. The columns of channels that do not depend on a parameter are 0 exactly.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_grad_inputs import group_key
from quantized.calc.refl_grad_model import GradModel
from quantized.calc.refl_model import ReflChannel
from quantized.calc.refl_outputs import channel_model, channel_residuals

__all__ = ["SparseDifference"]

F64 = NDArray[np.float64]
STEP = math.sqrt(np.finfo(float).eps)


class SparseDifference:
    """The residual Jacobian by forward differences on the channels each parameter reaches."""

    def __init__(self, gm: GradModel, weighting: str) -> None:
        self.gm = gm
        self.weighting = weighting
        self.channel_evaluations = 0

    @property
    def equivalents(self) -> float:
        """Channel evaluations in units of one whole-model evaluation."""
        return self.channel_evaluations / max(len(self.gm.chans), 1)

    def _res(self, c: ReflChannel, m: NDArray[np.bool_], v: F64) -> F64:
        gm = self.gm
        return channel_residuals(c, channel_model(c, gm.params, v, gm.stack, m), m, self.weighting)

    def jacobian(self, x: F64, base: F64 | None = None) -> F64:
        """The Jacobian at ``x``; ``base`` (the residuals there, if the caller has them) saves
        the evaluation of the starting point."""
        gm = self.gm
        x = np.asarray(x, dtype=float)
        deps = gm.deps(x)
        keys = [group_key(c, gm.stack.for_channel(c)) for c in gm.chans]
        v0 = gm.params.full(x)
        sizes = [int(m.sum()) for m in gm.masks]
        offsets = np.concatenate([[0], np.cumsum(sizes)])
        if base is not None and base.size == offsets[-1]:
            first = [base[offsets[i]:offsets[i + 1]] for i in range(len(sizes))]
        else:
            first = [self._res(c, m, v0) for c, m in zip(gm.chans, gm.masks, strict=True)]
            self.channel_evaluations += len(gm.chans)
        out = np.zeros((int(offsets[-1]), x.size))
        for k in range(x.size):
            reach = [i for i, key in enumerate(keys) if k in deps[key]]
            if not reach:
                continue
            h = STEP if x[k] + STEP <= 1.0 else -STEP
            xp = x.copy()
            xp[k] += h
            vp = gm.params.full(xp)
            h = float(xp[k] - x[k])  # the step actually taken
            for i in reach:
                c, m = gm.chans[i], gm.masks[i]
                r = self._res(c, m, vp)
                out[offsets[i]:offsets[i + 1], k] = (r - first[i]) / h
            self.channel_evaluations += len(reach)
        return out
