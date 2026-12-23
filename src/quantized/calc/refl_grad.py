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

from quantized.calc.refl_grad_diff import SparseDifference
from quantized.calc.refl_grad_inputs import group_key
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
               stack: ReflStack, weighting: str, n_points: int, sparse: bool = True) -> None:
        self.params, self.chans, self.masks = params, chans, masks
        self.weighting, self.n_points = weighting, n_points
        self.model = GradModel(params, chans, masks, stack, sparse=sparse)
        self.names = [params.names[i] for i in params.free]
        self._residual = _residual_fn(weighting)
        self.fallbacks: list[str] = []
        self._fallback_evals = 0
        self._sparse: SparseDifference | None = None

    @classmethod
    def from_parts(cls, params: ReflParams, chans: list[ReflChannel],
                   masks: list[NDArray[np.bool_]], stack: ReflStack, weighting: str,
                   *, sparse: bool = True) -> GradientObjective:
        """The objective of a model already validated by ``refl_fit.residual_function``."""
        self = cls.__new__(cls)
        self._setup(params, chans, masks, stack, weighting, int(sum(int(m.sum()) for m in masks)),
                    sparse)
        return self

    def costs(self) -> tuple[float, float]:
        """``(exact, differences)``: the cost of one Jacobian of each kind in whole-model
        evaluations, from the model's shape alone (so a fit is the same every run).

        Measured on 69 fits plus 3 joint fits of 4 and 8 data sets (``docs/refl_gradient.md``).
        Scalar engine: an exact Jacobian is about 3 evaluations. Spin matrix engine: about 1.2
        per cross section read (one backward sweep per seed) per stack and data set, plus 0.15
        per column; a difference costs one data set's cross sections per parameter and data set
        it reaches, and the section cache makes that about 0.64 of its count."""
        gm = self.model
        x0 = self.params.x0()
        deps = gm.deps(x0)
        keys = {group_key(c, gm.stack.for_channel(c)) for c in gm.chans}
        spin = {k for k in keys if k[2]}
        n_samples = len({k[0] for k in spin})
        if not spin:
            width = max((deps[k].size for k in keys), default=0)
            return 3.0 + 0.1 * width, float(width + 1)
        calls = 2 if gm.stack.mixture is not None else 1
        exact = sum(1.2 * len(gm.wanted[k[0]]) * calls + 0.15 * deps[k].size for k in spin)
        reached = sum(int(sum(1 for k in spin if j in deps[k])) for j in range(gm.n_free))
        return exact / n_samples, 0.64 * (n_samples + reached) / n_samples

    def prefer_differences(self) -> str | None:
        """Why finite differences are the cheaper way for this model, None when the exact
        Jacobian is (:meth:`costs`; only a spin-matrix model can lose, with few free values)."""
        if not self.model.wanted:
            return None
        exact, diff = self.costs()
        if exact <= diff:
            return None
        return (f"the spin matrix engine with {self.model.n_free} free parameter(s): a "
                f"difference Jacobian costs about {diff:.1f} model evaluations, the exact one "
                f"{exact:.1f}")

    def difference_jacobian(self, residuals: Callable[[F64], F64]
                            ) -> tuple[Callable[[F64], F64], Callable[[F64], F64]] | None:
        """``(residuals, jac)`` for the solver: sparse forward differences
        (``calc.refl_grad_diff``) whose starting residuals are the ones the solver just
        computed; None when every channel depends on every parameter (the solver's own
        differences are then the same work). The evaluations are in :attr:`n_extra_evaluations`."""
        deps = self.model.deps(self.params.x0())
        if all(d.size == self.model.n_free for d in deps.values()):
            return None
        sd = SparseDifference(self.model, self.weighting)
        self._sparse = sd
        last: dict[str, Any] = {}

        def remembered(x: F64) -> F64:
            r = residuals(x)
            last["x"], last["r"] = np.array(x, dtype=float), r
            return r

        def jac(x: F64) -> F64:
            same = "x" in last and np.array_equal(last["x"], x)
            return sd.jacobian(x, last["r"] if same else None)

        return remembered, jac

    @property
    def n_extra_evaluations(self) -> int:
        """The work beyond the solver's own residual evaluations, in whole-model evaluations:
        differenced columns and fallbacks, sparse differences, and each exact Jacobian at the
        cost :meth:`costs` gives it."""
        n_ch = max(len(self.chans), 1)
        work = self.model.n_differenced / n_ch + self._fallback_evals
        if self._sparse is not None:
            work += self._sparse.equivalents
        if self.model.n_sweeps:
            work += self.model.n_sweeps * self.costs()[0]
        return int(math.ceil(work))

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
