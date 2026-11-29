"""The model a map-stack fit runs per pixel: a registry model or a user-defined equation.

A registry model (``calc.fit_models``) brings its own catalogue start, domain
bounds and per-curve ``auto_guess``. A user-defined model is an equation string
(``a*exp(-x/b)+c``) parsed by the SAFE equation parser (``calc.fit_equation``:
the expression is interpreted as RPN, never ``eval``'d), so it is the same
function Curve Fit's equation mode fits.

**Starts for an equation (fail closed).** An equation has no per-curve
``auto_guess``. A start the caller leaves blank is derived ONCE, by
``calc.fit_equation_init.auto_start``, on a representative curve: the pixel with
every layer finite and the largest range (the first such pixel on a tie), and
that one vector is every pixel's first try; a pixel that does not converge from it
retries from the last pixel that did, as for a registry model. With no pixel that
has every layer, the neutral 1.0 is used. A HELD parameter needs a start value of
its own. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_equation import check_param_vectors, equation_model
from quantized.calc.fit_equation_init import auto_start
from quantized.calc.fit_models import FIT_MODELS, evaluate, with_domain_bounds

__all__ = ["StackModel", "check_equation_request", "resolve_stack_model"]

ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]
GuessFn = Callable[[NDArray[np.float64], NDArray[np.float64]], list[float]]


@dataclass(frozen=True)
class StackModel:
    """Everything the per-pixel loop needs about the model."""

    name: str
    param_names: list[str]
    catalogue: list[float]
    fcn: ModelFn
    lower: list[float] | None
    upper: list[float] | None
    guess: GuessFn  # a full parameter vector for one pixel's curve


def _open(given: Sequence[float | None] | None, fill: float, n: int) -> list[float]:
    if given is None:
        return [fill] * n
    if len(given) != n:
        raise ValueError(f"expected {n} bounds, got {len(given)}")
    return [fill if v is None else float(v) for v in given]


def representative_curve(
    stack: NDArray[np.float64], xv: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]] | None:
    """The curve of the pixel with every layer finite and the widest range, or None."""
    full = np.all(np.isfinite(stack), axis=0)
    if not bool(full.any()):
        return None
    span = np.ptp(np.where(np.isfinite(stack), stack, 0.0), axis=0)
    span = np.where(full, span, -1.0)
    j, i = np.unravel_index(int(np.argmax(span)), span.shape)
    return xv, np.asarray(stack[:, j, i], dtype=float)


def _registry(
    model: str,
    lower: Sequence[float | None] | None,
    upper: Sequence[float | None] | None,
) -> StackModel:
    spec = FIT_MODELS.get(model)
    if spec is None:
        raise ValueError(f"unknown model: {model}")
    lo, hi = with_domain_bounds(model, lower, upper)
    return StackModel(
        model,
        [str(s) for s in spec["paramNames"]],
        [float(v) for v in spec["p0"]],
        lambda xx, pp: np.asarray(evaluate(model, xx, pp), dtype=float),
        lo,
        hi,
        lambda xs, ys: [float(v) for v in auto_guess(model, xs, ys)],
    )


def check_equation_request(
    equation: str,
    p0: Sequence[float | None] | None,
    lower: Sequence[float | None] | None,
    upper: Sequence[float | None] | None,
    fixed: Sequence[bool] | None,
) -> tuple[ModelFn, list[str], list[float | None], list[float], list[float], list[bool]]:
    """Parse and vet an equation request (the route calls this before queueing):
    ``(fcn, names, starts, lower, upper, held)``. Raises ValueError with the reason."""
    fcn, names = equation_model(equation)
    if not names:
        raise ValueError("the equation has no free parameters to fit")
    n = len(names)
    lo = _open(lower, -math.inf, n)
    hi = _open(upper, math.inf, n)
    held = [False] * n if fixed is None else [bool(v) for v in fixed]
    given: list[float | None] = (
        [None] * n if p0 is None else [None if v is None else float(v) for v in p0]
    )
    if len(given) != n or len(held) != n:
        raise ValueError(
            f"the equation has {n} parameters; got {len(given)} starts, {len(held)} held flags"
        )
    for k, name in enumerate(names):
        if held[k] and given[k] is None:
            raise ValueError(f"parameter {name!r} is held, so it needs a start value")
    check_param_vectors(names, [1.0 if g is None else g for g in given], held, lo, hi)
    return fcn, names, given, lo, hi, held


def resolve_stack_model(
    model: str,
    equation: str | None,
    p0: Sequence[float | None] | None,
    lower: Sequence[float | None] | None,
    upper: Sequence[float | None] | None,
    fixed: Sequence[bool] | None,
    stack: NDArray[np.float64],
    xv: NDArray[np.float64],
) -> StackModel:
    """The registry model ``model``, or (``equation`` given) the user-defined one."""
    if equation is None:
        return _registry(model, lower, upper)
    if model and model in FIT_MODELS:
        raise ValueError("give either a registry model or an equation, not both")
    fcn, names, given, lo, hi, held = check_equation_request(equation, p0, lower, upper, fixed)
    n = len(names)
    neutral = [1.0 if g is None else g for g in given]
    start = neutral
    curve = representative_curve(stack, xv) if any(g is None for g in given) else None
    if curve is not None:
        try:
            start = [float(v) for v in auto_start(
                fcn, names, curve[0], curve[1], given=given, lower=lo, upper=hi, fixed=held)]
        except Exception:  # an odd curve can defeat the search: neutral starts
            start = neutral
    return StackModel(
        f"equation: {equation.strip()}", names, [1.0] * n, fcn, lo, hi, lambda _xs, _ys: list(start)
    )
