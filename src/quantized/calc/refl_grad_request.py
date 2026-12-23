"""A :class:`GradientObjective` from the body of a fit request.

Pure calc layer. Kept apart from ``calc.refl_grad`` so that module does not import
``calc.refl_fit`` (which imports it): this one is for callers outside the fit, a sampler or an
optimiser, that start from the request's ``parameters`` and ``channels``.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.refl_fit import residual_function
from quantized.calc.refl_grad import GradientObjective

__all__ = ["gradient_objective"]


def gradient_objective(parameters: list[dict[str, Any]], channels: list[dict[str, Any]], *,
                       weighting: str = "dr", graded: list[dict[str, Any]] | None = None,
                       repeats: list[dict[str, Any]] | None = None,
                       sparse: bool = True) -> GradientObjective:
    """Validate a fit request exactly as ``fit_reflectivity`` does (``ValueError`` for what it
    refuses) and return its objective with the exact gradient."""
    params, chans, masks, stack, _res, n_points = residual_function(
        parameters, channels, weighting, graded, repeats)
    out = GradientObjective.from_parts(params, chans, masks, stack, weighting, sparse=sparse)
    out.n_points = n_points
    return out
