"""Safe equation-string parser for custom fit models. Port of fitting.parseEquation.

Pure calc layer. Tokenizes an expression (e.g. ``a*exp(-x/b)+c``), converts to RPN
via the shunting-yard algorithm, and evaluates by **interpreting the RPN stack** —
NO eval/exec/str2func (per the no-eval rule; this is safer than the MATLAB source
which compiled via str2func). Parameters are the free identifiers (not x / known
functions / constants), returned in order of first appearance.

Tokenizing, the grammar check and shunting-yard live in
``calc.fit_equation_syntax`` (P2.7): Python ``**`` is accepted as ``^``, and
every syntax error is an ``EquationSyntaxError`` carrying the character span
it is about, so an editor can mark it inline.

``equation_model`` bridges a parsed equation into the standard bounded-NLLS
fit path (``calc.fitting.curve_fit``) for the custom fit-model builder
(GOTO #1); blank starting values come from ``calc.fit_equation_init``.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import erf, erfc, gamma, iv, jv, kv, voigt_profile, yv

from .fit_equation_syntax import (
    FUNCTION_ARITY,
    MAX_EQUATION_CHARS,
    EquationSyntaxError,
    parse_tokens,
)
from .fit_holds import check_start_rows

__all__ = [
    "EquationInfo",
    "EquationSyntaxError",
    "check_param_vectors",
    "describe_equation",
    "equation_model",
    "parse_equation",
    "positive_even_params",
]


def _coth(a: NDArray[np.float64]) -> NDArray[np.float64]:
    return np.asarray(1.0 / np.tanh(a), dtype=float)


def _matlab_round(a: NDArray[np.float64]) -> NDArray[np.float64]:
    return np.asarray(np.sign(a) * np.floor(np.abs(a) + 0.5), dtype=float)


def _heaviside(a: NDArray[np.float64]) -> NDArray[np.float64]:
    """Heaviside step with H(0) = 1/2 (the symmetric convention)."""
    return np.asarray(np.heaviside(a, 0.5), dtype=float)


def _step(a: NDArray[np.float64]) -> NDArray[np.float64]:
    """Unit step, 1 for a >= 0 and 0 below (Origin-style; H(0) = 1)."""
    return np.asarray(np.heaviside(a, 1.0), dtype=float)


def _voigt(x: Any, sigma: Any, gamma_: Any) -> NDArray[np.float64]:
    """Unit-area Voigt profile of the width MAGNITUDES: ``voigt(x, |sigma|,
    |gamma|)``. scipy's ``voigt_profile`` returns unphysical values for a
    negative width and a fit could converge on them (review item 6). Making
    the function even in each width keeps the optimizer's landscape smooth
    (a NaN wall at 0 trapped fits that started with a small width), and a
    fit never REPORTS a negative width: ``positive_even_params`` returns the
    positive representative of any parameter the model is even in."""
    return np.asarray(voigt_profile(x, np.abs(sigma), np.abs(gamma_)), dtype=float)


def _if(cond: Any, a: Any, b: Any) -> NDArray[np.float64]:
    """Element-wise conditional: ``a`` where ``cond`` is non-zero, else ``b``
    (``numpy.where``). Both branches are evaluated, as for any vector code."""
    return np.asarray(np.where(np.asarray(cond) != 0, a, b), dtype=float)


# Every built-in function; each takes FUNCTION_ARITY[name] arguments. Pure
# numpy/scipy callables -- the RPN interpreter never evaluates code text.
#   ln = natural log (an alias of log); gamma = Euler Gamma function;
#   voigt(x, sigma, gamma) = unit-area Voigt profile (Gaussian std sigma,
#   Lorentzian HWHM gamma; the Faddeeva function via scipy voigt_profile),
#   of the width magnitudes;
#   besselj/bessely/besseli/besselk(nu, x) = Bessel J/Y and modified I/K of
#   order nu (MATLAB argument order).
_FUNCS: dict[str, Callable[..., Any]] = {
    "exp": np.exp, "log": np.log, "ln": np.log, "log10": np.log10, "sqrt": np.sqrt,
    "abs": np.abs, "sin": np.sin, "cos": np.cos, "tan": np.tan, "asin": np.arcsin,
    "acos": np.arccos, "atan": np.arctan, "sinh": np.sinh, "cosh": np.cosh, "tanh": np.tanh,
    "coth": _coth, "erf": erf, "erfc": erfc, "sign": np.sign, "floor": np.floor,
    "ceil": np.ceil, "round": _matlab_round, "gamma": gamma, "heaviside": _heaviside,
    "step": _step, "min": np.minimum, "max": np.maximum, "if": _if, "voigt": _voigt,
    "besselj": jv, "bessely": yv, "besseli": iv, "besselk": kv,
}
if set(_FUNCS) != set(FUNCTION_ARITY):  # the grammar and the evaluator must agree
    raise RuntimeError("fit_equation: _FUNCS and FUNCTION_ARITY disagree")


_COMPARE: dict[str, Callable[[Any, Any], Any]] = {
    "<": np.less, "<=": np.less_equal, ">": np.greater, ">=": np.greater_equal,
    "==": np.equal, "!=": np.not_equal,
}


def _eval_rpn(rpn: list[dict[str, Any]], x: NDArray[np.float64], p: NDArray[np.float64]) -> Any:
    stack: list[Any] = []
    for tok in rpn:
        ttype = tok["type"]
        if ttype == "number":
            # numpy scalars, not Python floats: a negative base to a fractional
            # power is NaN, never a complex number (a constant one is refused at
            # parse, _check_real_powers), and 1/0 is inf, never ZeroDivisionError.
            stack.append(np.float64(tok["value"]))
        elif ttype == "x":
            stack.append(x)
        elif ttype == "param":
            stack.append(p[tok["value"]])
        elif ttype == "operator":
            b = stack.pop()
            a = stack.pop()
            op = tok["value"]
            if op in _COMPARE:
                stack.append(np.asarray(_COMPARE[op](a, b), dtype=float))
            elif op == "+":
                stack.append(a + b)
            elif op == "-":
                stack.append(a - b)
            elif op == "*":
                stack.append(a * b)
            elif op == "/":
                stack.append(a / b)
            else:  # ^
                stack.append(a**b)
        elif ttype == "unary":  # prefix minus after an operator ("3*-2", "2**-1")
            stack.append(-stack.pop())
        elif ttype == "function":
            n_args = FUNCTION_ARITY[tok["value"]]
            args = stack[-n_args:]
            del stack[-n_args:]
            stack.append(_FUNCS[tok["value"]](*args))
    return stack[0]


Rpn = list[dict[str, Any]]
EquationFcn = Callable[[ArrayLike, ArrayLike], NDArray[np.float64]]


def _compile(rpn: Rpn) -> EquationFcn:
    def fcn(x: ArrayLike, p: ArrayLike) -> NDArray[np.float64]:
        xv = np.asarray(x, dtype=float).ravel()
        pv = np.asarray(p, dtype=float).ravel()
        y = _eval_rpn(rpn, xv, pv)
        out = np.broadcast_to(np.asarray(y, dtype=float), xv.shape)
        return np.asarray(out, dtype=float).copy()

    return fcn


def _check_real_powers(eqn_str: str, rpn: Rpn) -> None:
    """Refuse a constant negative number raised to a fractional power.

    It has no real value, so a model holding one is NaN everywhere; say which
    term it is instead. A base or exponent that involves ``x`` or a parameter
    is left to evaluation (NaN there is a wall the fit goes around).
    """
    stack: list[tuple[int, bool]] = []  # per operand: its first RPN index, is it constant
    for i, tok in enumerate(rpn):
        kind = tok["type"]
        if kind in ("number", "x", "param"):
            stack.append((i, kind == "number"))
            continue
        if kind == "operator":
            n_args = 2
        elif kind == "function":
            n_args = FUNCTION_ARITY[tok["value"]]
        else:  # unary minus
            n_args = 1
        args = stack[-n_args:]
        del stack[-n_args:]
        constant = all(c for _, c in args)
        if kind == "operator" and tok["value"] == "^" and constant:
            split = args[1][0]
            with np.errstate(all="ignore"):
                base = np.float64(_eval_rpn(rpn[args[0][0]:split], np.empty(0), np.empty(0)))
                power = np.float64(_eval_rpn(rpn[split:i], np.empty(0), np.empty(0)))
            if base < 0 and np.isfinite(power) and power != np.floor(power):
                term = rpn[args[0][0]:i + 1]
                start = min(t["start"] for t in term)
                end = max(t["end"] for t in term)
                # Widen to the parentheses that belong to the term.
                depth = lowest = 0
                for ch in eqn_str[start:end]:
                    depth += (ch == "(") - (ch == ")")
                    lowest = min(lowest, depth)
                for _ in range(-lowest):  # a ")" whose "(" is left of the term
                    start = eqn_str.rindex("(", 0, start)
                for _ in range(depth - lowest):
                    end = eqn_str.index(")", end) + 1
                raise EquationSyntaxError(
                    f'"{eqn_str[start:end].strip()}" is a negative number to a fractional power, '
                    "which has no real value (for a real odd root write -(8^(1/3)))",
                    start, end,
                )
        stack.append((args[0][0], constant))


def parse_equation(
    eqn_str: str, max_chars: int = MAX_EQUATION_CHARS
) -> tuple[EquationFcn, list[str]]:
    """Parse ``eqn_str`` into ``(fcn, param_names)``. Port of fitting.parseEquation.

    ``fcn(x, p)`` evaluates the expression (``p`` indexed in ``param_names`` order).
    Strips a leading ``y =`` / ``f(x) =``. Safe: RPN is interpreted, never eval'd.
    """
    _, rpn, param_names, _ = parse_tokens(eqn_str, max_chars)
    _check_real_powers(eqn_str, rpn)
    return _compile(rpn), param_names


def _parse_model(eqn_str: str) -> tuple[Rpn, Rpn, list[str]]:
    """``parse_tokens`` plus the fit-model vetting of parameter names."""
    tokens, rpn, param_names, spans = parse_tokens(eqn_str)
    _check_real_powers(eqn_str, rpn)
    for name in param_names:
        if name.startswith("_"):
            raise EquationSyntaxError(
                f'invalid parameter name "{name}": parameters must start with a letter',
                *spans[name],
            )
    return tokens, rpn, param_names


# Names people give the independent variable (Q, time, temperature, angle ...). An equation that
# has none of x but one of these has no variable at all: the fit would be a constant, and the
# parameter count would disagree with the starting values the user typed (sweep S20, D2).
_VARIABLE_LIKE = frozenset({"q", "Q", "qz", "t", "T", "theta", "omega", "E", "H", "B", "z", "r",
                            "V", "f", "nu"})


def variable_problem(uses_x: bool, param_names: Sequence[str]) -> str | None:
    """Why a fit equation has no variable, in plain words; None when it is fine."""
    if uses_x:
        return None
    named = next((n for n in param_names if n in _VARIABLE_LIKE), None)
    if named is None:
        return None
    return (
        f'The equation never uses "x", and "{named}" was read as a fit parameter. '
        f'The variable of a fit equation is always called x: write x where you mean "{named}", '
        "then give starting values for the parameters that remain."
    )


def equation_model(eqn_str: str) -> tuple[EquationFcn, list[str]]:
    """Parse ``eqn_str`` and vet it as a *fit model*: ``(model_fcn, param_names)``.

    On top of ``parse_equation`` this rejects parameter names that start with
    an underscore (MATLAB identifiers cannot, and it shuts the door on dunder
    junk like ``__import__`` ever naming a parameter). The returned callable
    plugs straight into ``calc.fitting.curve_fit`` as ``model_fcn``.
    """
    tokens, rpn, param_names = _parse_model(eqn_str)
    problem = variable_problem(any(tok["type"] == "x" for tok in tokens), param_names)
    if problem:
        raise ValueError(problem)
    return _compile(rpn), param_names


@dataclass(frozen=True)
class EquationInfo:
    """What a fit equation is made of, for the before-run summary (P2.7).

    ``params`` are the free identifiers in order of first appearance (the fit
    parameters); ``uses_x`` says whether the independent variable ``x``
    appears at all; ``functions`` / ``constants`` are the recognised built-in
    names the equation uses, each in order of first appearance.
    """

    params: list[str]
    uses_x: bool
    functions: list[str]
    constants: list[str]


def describe_equation(eqn_str: str) -> EquationInfo:
    """Validate ``eqn_str`` exactly as ``equation_model`` does and report its
    parts. Raises the same ValueError on a bad equation."""
    tokens, _, param_names = _parse_model(eqn_str)
    functions: list[str] = []
    constants: list[str] = []
    for tok in tokens:
        if tok["type"] == "function" and tok["value"] not in functions:
            functions.append(tok["value"])
        const = tok.get("const")
        if const is not None and const not in constants:
            constants.append(const)
    uses_x = any(tok["type"] == "x" for tok in tokens)
    return EquationInfo(list(param_names), uses_x, functions, constants)


def check_param_vectors(
    names: Sequence[str],
    p0: Sequence[float],
    fixed: Sequence[bool] | None,
    lower: Sequence[float] | None,
    upper: Sequence[float] | None,
) -> None:
    """Vet the per-parameter vectors of an equation fit (P2.7): each must line
    up with ``names``, something must be left to fit, no bound pair may be
    inverted (the bounded solver cannot satisfy lower > upper at all), and a
    HELD parameter's value must sit inside its own bounds -- ``curve_fit``
    clips starts into the box, so a held value outside it would silently
    change instead of being kept. Raises ValueError naming the problem."""
    n = len(names)
    vectors = (("guesses", p0), ("fixed", fixed), ("lower", lower), ("upper", upper))
    for label, vec in vectors:
        if vec is not None and len(vec) != n:
            raise ValueError(f"expected {n} {label}, got {len(vec)}")
    held = list(fixed) if fixed is not None else [False] * n
    if n > 0 and all(held):
        raise ValueError("every parameter is held; nothing left to fit")
    lo = list(lower) if lower is not None else [-np.inf] * n
    hi = list(upper) if upper is not None else [np.inf] * n
    for k, name in enumerate(names):
        if lo[k] > hi[k]:
            raise ValueError(f'parameter "{name}": min is above max')
    check_start_rows(names, p0, held, lo, hi)


def positive_even_params(
    fcn: EquationFcn,
    x: ArrayLike,
    result: dict[str, Any],
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    fixed: Sequence[bool] | None = None,
) -> list[int]:
    """Report the positive representative of sign-ambiguous parameters.

    When the model is EVEN in a parameter (a width that only enters squared,
    ``voigt``'s widths, ``cos(w*x)``) the data cannot tell ``p`` from ``-p``
    and Nelder-Mead lands on either. A fitted ``sigma = -0.3`` is the same
    curve as ``0.3`` but reads as nonsense, so each negative parameter whose
    sign flip leaves the fitted curve unchanged (to 1e-9 of its scale) and
    stays inside its bounds is flipped in ``result`` IN PLACE (a held
    parameter keeps the value it was held at): ``params``,
    and the matching row and column of ``covar`` (the standard errors do not
    change). Returns the flipped indices.
    """
    xv = np.asarray(x, dtype=float).ravel()
    params = np.asarray(result["params"], dtype=float).copy()
    base = np.asarray(fcn(xv, params), dtype=float)
    tol = 1e-9 * max(float(np.max(np.abs(base))) if base.size else 0.0, 1e-300)
    flipped: list[int] = []
    for k in range(params.size):
        if not params[k] < 0 or (fixed is not None and fixed[k]):
            continue
        lo = -np.inf if lower is None else float(lower[k])
        hi = np.inf if upper is None else float(upper[k])
        if not lo <= -params[k] <= hi:
            continue
        trial = params.copy()
        trial[k] = -trial[k]
        with np.errstate(all="ignore"):
            alt = np.asarray(fcn(xv, trial), dtype=float)
        if bool(np.all(np.isfinite(alt))) and float(np.max(np.abs(alt - base))) <= tol:
            params = trial
            flipped.append(k)
    if flipped:
        result["params"] = params
        covar = result.get("covar")
        if covar is not None:
            cov = np.asarray(covar, dtype=float).copy()
            for k in flipped:
                cov[k, :] *= -1
                cov[:, k] *= -1
            result["covar"] = cov
    return flipped
