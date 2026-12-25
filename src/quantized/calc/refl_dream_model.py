"""The sampled model of a reflectivity DREAM run and the Gaussian ball its chains start in.

Pure calc layer, the parts of :mod:`quantized.calc.refl_dream` that evaluate the model: the
bumps.dream model protocol, the stop it raises between evaluations and the start ball.
"""

from __future__ import annotations

import math
from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_fit import channel_model, channel_residuals
from quantized.calc.refl_grad import exact_jacobian
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_spin_model import warm_sections

__all__ = ["DreamStop", "Posterior", "start_ball"]

_JAC_STEP = 1e-6
_BALL_SD = (1e-6, 0.1)


class DreamStop(Exception):
    """Raised before a model evaluation once the deadline passed or a cancel came."""


class Posterior:
    """The bumps.dream model protocol: ``labels``, ``bounds`` and ``map``."""

    def __init__(self, params: ReflParams, chans: list[ReflChannel],
                 masks: list[NDArray[np.bool_]], stack: ReflStack) -> None:
        self.params, self.chans, self.masks, self.stack = params, chans, masks, stack
        n = len(params.free)
        self.labels = [params.names[i] for i in params.free]
        self.bounds = np.array([np.zeros(n), np.ones(n)])
        self.n_evaluations = 0
        #: Called before every evaluation; returns True to stop (raises DreamStop).
        self.should_stop: Callable[[], bool] | None = None

    def residuals(self, x: NDArray[np.float64]) -> NDArray[np.float64]:
        if self.should_stop is not None and self.should_stop():
            raise DreamStop
        self.n_evaluations += 1
        v = self.params.full(x)
        warm_sections(self.chans, self.masks, self.params, v, self.stack)
        return np.concatenate([
            channel_residuals(c, channel_model(c, self.params, v, self.stack, m), m, "dr")
            for c, m in zip(self.chans, self.masks, strict=True)
        ])

    def map(self, pop: NDArray[np.float64]) -> NDArray[np.float64]:
        out = np.empty(len(pop))
        for k, x in enumerate(np.atleast_2d(pop)):
            chi2 = float(np.sum(self.residuals(np.asarray(x, dtype=float)) ** 2))
            out[k] = -0.5 * chi2 if math.isfinite(chi2) else -math.inf
        return out


def start_ball(target: Posterior, x0: NDArray[np.float64], n_chains: int,
                stream: np.random.RandomState) -> NDArray[np.float64]:
    """``n_chains`` starting points about ``x0``, shaped by the Jacobian there."""
    if target.should_stop is not None and target.should_stop():
        raise DreamStop
    jac = exact_jacobian(target.params, target.chans, target.masks, target.stack, x0)
    if jac is None:  # a model the exact derivative cannot do: the finite differences of old
        r0 = target.residuals(x0)
        jac = np.empty((r0.size, x0.size))
        for k in range(x0.size):
            h = _JAC_STEP if x0[k] + _JAC_STEP <= 1.0 else -_JAC_STEP
            x = x0.copy()
            x[k] += h
            jac[:, k] = (target.residuals(x) - r0) / h
    _, s, vt = np.linalg.svd(jac, full_matrices=False)
    with np.errstate(divide="ignore"):
        sd = np.clip(1.0 / s, *_BALL_SD)
    z = stream.standard_normal((n_chains, x0.size))
    pop = np.asarray(x0 + (z * sd) @ vt, dtype=float)
    pop = 1.0 - np.abs(1.0 - np.abs(pop))  # reflect once off each bound
    pop = np.asarray(np.clip(pop, 0.0, 1.0), dtype=float)
    pop[0] = x0
    return pop
