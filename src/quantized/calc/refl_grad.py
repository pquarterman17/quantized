r"""Chi-squared of a reflectivity model and its exact gradient.

Pure calc layer. :class:`GradientObjective` is built from the body of a fit request (the
same ``parameters``, ``channels``, ``weighting``, ``graded`` and ``repeats``) and answers, at a
point of the bound-normalised free vector ``x`` (``x = (p - min) / (max - min)``, the fit's own
coordinates), the objective and its derivative in ``x`` for a cost of a few plain model
evaluations, whatever the number of free parameters. It is the function a gradient-based
sampler (NUTS) or optimiser needs. How the derivatives are computed, and what is differenced
instead, is in ``docs/refl_gradient.md`` and ``calc.refl_grad_model``.

The objective is ``sum(((model - R) / dR)^2)`` for ``weighting="dr"`` (chi-squared) and the
sum of squared log10 residuals for ``"log"``. :meth:`residuals_and_jacobian` is the pair the
least-squares solver uses. ``report()`` says which columns were differenced rather than exact.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any, NamedTuple

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_grad_model import GradModel
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams

__all__ = ["GradientObjective", "ValueAndGradient"]

F64 = NDArray[np.float64]
_TINY = 1e-300
_LN10 = math.log(10.0)


class ValueAndGradient(NamedTuple):
    value: float
    gradient: F64  # (n_free,), in the bound-normalised free vector


class GradientObjective:
    """Objective, residuals and Jacobian of one fit request, with exact derivatives."""

    def __init__(self, parameters: list[dict[str, Any]], channels: list[dict[str, Any]], *,
                 weighting: str = "dr", graded: list[dict[str, Any]] | None = None,
                 repeats: list[dict[str, Any]] | None = None) -> None:
        from quantized.calc.refl_fit import residual_function

        params, chans, masks, stack, _res, n_points = residual_function(
            parameters, channels, weighting, graded, repeats)
        self._setup(params, chans, masks, stack, weighting, n_points)

    def _setup(self, params: ReflParams, chans: list[ReflChannel], masks: list[NDArray[np.bool_]],
               stack: ReflStack, weighting: str, n_points: int) -> None:
        self.params, self.chans, self.masks = params, chans, masks
        self.weighting, self.n_points = weighting, n_points
        self.model = GradModel(params, chans, masks, stack)
        self.names = [params.names[i] for i in params.free]
        self._residual = _residual_fn(weighting)
        self.fallbacks: list[str] = []
        self._fallback_evals = 0

    @classmethod
    def from_parts(cls, params: ReflParams, chans: list[ReflChannel],
                   masks: list[NDArray[np.bool_]], stack: ReflStack, weighting: str
                   ) -> GradientObjective:
        """The objective of a model already validated by ``refl_fit.residual_function``."""
        self = cls.__new__(cls)
        self._setup(params, chans, masks, stack, weighting, int(sum(int(m.sum()) for m in masks)))
        return self

    @property
    def n_extra_evaluations(self) -> int:
        """Model evaluations spent on differenced columns and on fallbacks."""
        return self.model.n_differenced + self._fallback_evals

    def solver_jacobian(self, residuals: Callable[[F64], F64]) -> Callable[[F64], F64]:
        """The ``jac`` for ``solve_bounded``. A point where the exact path raises or returns
        a non-finite number is differenced on ``residuals`` instead (recorded in
        ``fallbacks``): a slope is never silently wrong."""
        def jac(x: F64) -> F64:
            try:
                _r, j = self.residuals_and_jacobian(x)
                if np.all(np.isfinite(j)):
                    return j
                why = "a derivative was not finite"
            except (ValueError, FloatingPointError, ArithmeticError, np.linalg.LinAlgError) as e:
                why = f"{type(e).__name__}: {e}"
            self.fallbacks.append(why)
            return self._forward_difference(residuals, x)

        return jac

    def _forward_difference(self, residuals: Callable[[F64], F64], x: F64) -> F64:
        r0 = residuals(x)
        out = np.empty((r0.size, x.size))
        for k in range(x.size):
            h = 1e-7 if x[k] + 1e-7 <= 1.0 else -1e-7
            xp = x.copy()
            xp[k] += h
            out[:, k] = (residuals(xp) - r0) / h
        self._fallback_evals += x.size + 1
        return out

    @property
    def x0(self) -> F64:
        """The start values as a normalised free vector."""
        return self.params.x0()

    def residuals_and_jacobian(self, x: F64) -> tuple[F64, F64]:
        """``(residuals, d residuals / d x)`` of every usable point of every channel."""
        models, jacs = self.model.jacobian(np.asarray(x, dtype=float))
        res, jac = [], []
        for c, m, model, j in zip(self.chans, self.masks, models, jacs, strict=True):
            r, scale = self._residual(c, m, model)
            res.append(r)
            jac.append(j * scale[:, None])
        return np.concatenate(res), np.concatenate(jac, axis=0)

    def value_and_gradient(self, x: F64) -> ValueAndGradient:
        """The objective at ``x`` and its gradient (``2 J^T r``)."""
        r, j = self.residuals_and_jacobian(x)
        return ValueAndGradient(float(r @ r), 2.0 * (j.T @ r))

    def report(self) -> dict[str, Any]:
        """Which method the derivatives came from and which columns were differenced."""
        cols = self.model.columns
        return {"method": "mixed" if cols or self.fallbacks else "exact",
                "differenced": {k: sorted(v) for k, v in sorted(cols.items())}}


def _residual_fn(weighting: str) -> Any:
    def dr(c: ReflChannel, m: NDArray[np.bool_], model: F64) -> tuple[F64, F64]:
        assert c.dr is not None
        w = 1.0 / c.dr[m]
        return (model - c.r_all[m]) * w, w

    def log(c: ReflChannel, m: NDArray[np.bool_], model: F64) -> tuple[F64, F64]:
        live = model > _TINY
        r = np.log10(np.maximum(model, _TINY)) - np.log10(c.r_all[m])
        return r, np.where(live, 1.0 / (np.where(live, model, 1.0) * _LN10), 0.0)

    return dr if weighting == "dr" else log
