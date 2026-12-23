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

__all__ = ["GradientObjective", "ValueAndGradient", "exact_jacobian"]

F64 = NDArray[np.float64]
_TINY = 1e-300
_LN10 = math.log(10.0)


class ValueAndGradient(NamedTuple):
    value: float
    gradient: F64  # (n_free,), in the bound-normalised free vector


class GradientObjective:
    """Objective, residuals and Jacobian of one fit request, with exact derivatives."""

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

    def prefer_differences(self) -> str | None:
        """Why finite differences are the cheaper way for this model, None when the exact
        Jacobian is.

        Measured on 69 fits (``docs/refl_gradient.md``): one exact Jacobian of the scalar engine
        costs 2 to 5 model evaluations, of the spin matrix engine about 1.2 per cross section
        read (the backward sweep is one per seed) per stack; a finite-difference Jacobian costs
        about 0.75 (free parameters + 1) evaluations (the section cache spares some). With few
        free parameters a spin-matrix model is cheaper to difference. The rule uses the model's
        shape only, so a fit is the same every run."""
        gm = self.model
        k_free = gm.n_free
        if not gm.wanted:
            return None
        seeds = max(len(v) for v in gm.wanted.values())
        calls = 2 if gm.stack.mixture is not None else 1
        cost = 1.2 * seeds * calls
        if cost <= 0.55 * (k_free + 1):
            return None
        return (f"the spin matrix engine with {seeds} cross section(s) and {k_free} free "
                f"parameter(s): differences cost less than the exact Jacobian below "
                f"{int(np.ceil(cost / 0.55)) - 1} free parameters")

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


def exact_jacobian(params: ReflParams, chans: list[ReflChannel], masks: list[NDArray[np.bool_]],
                   stack: ReflStack, x: F64) -> F64 | None:
    """The residual Jacobian (dr weighting) of a validated model at ``x``, a few evaluations'
    work instead of ``n_free`` of them; None where finite differences are cheaper
    (:meth:`GradientObjective.prefer_differences`) or the exact path cannot (the caller then
    differences)."""
    try:
        obj = GradientObjective.from_parts(params, chans, masks, stack, "dr")
        if obj.prefer_differences() is not None:
            return None
        jac = obj.residuals_and_jacobian(x)[1]
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        return None
    return jac if bool(np.all(np.isfinite(jac))) else None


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
