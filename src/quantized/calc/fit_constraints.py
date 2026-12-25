"""Constraint expansion for linked/constrained curve-fit parameters.

Port of ``fitting.applyConstraints``. Pure: free-parameter values + per-parameter
constraint expressions → the full parameter vector. Constraint expressions are
evaluated with the safe equation parser (``calc.fit_equation.parse_equation``, no
``eval``). A parameter is *free* when its constraint string is empty, else it is
*computed* from the free parameters.

Within an expression, free parameters may be referenced as ``p1..pK`` (the 1-based
position among ALL parameters) or by name. A name wins over the positional
reading (a parameter literally called ``p1``).

Deliberate divergence from MATLAB (``applyConstraints`` bug, see
docs/fitting_statistics.md): it rewrote references in two passes, so the
positional pass rewrote what the named pass had just written, and it then
assigned values by order of appearance rather than by parameter. With b = 5 and
c = 7 free, ``a = "b + c"`` gave 10, ``a = "c"`` gave 5 and ``a = "c - b"`` gave 0.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .fit_equation import EquationSyntaxError, parse_equation
from .fitting import curve_fit

__all__ = ["active_ties", "apply_constraints", "compile_ties", "free_bounds", "tied_curve_fit"]

ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]
_PLACEHOLDER = r"(?<![A-Za-z0-9_])qzp\d+"


_REFERENCE = "_free"


def _rewrite_constraint_expr(expr: str, all_names: list[str], free_idx: list[int]) -> str:
    """Rewrite references to free parameters as ``_free<global index>``, in ONE
    pass so no replacement is rewritten again. Other names are left as typed."""
    refs = {f"p{gi + 1}": gi for gi in free_idx}
    refs.update({all_names[gi]: gi for gi in free_idx if all_names[gi]})  # names win
    if not refs:
        return expr
    alternatives = "|".join(re.escape(n) for n in sorted(refs, key=len, reverse=True))
    pattern = rf"(?<![\w.])(?:{alternatives})(?!\w)"
    return re.sub(pattern, lambda hit: f"{_REFERENCE}{refs[hit.group(0)]}", expr)


def apply_constraints(
    p_free: ArrayLike,
    constraints: list[str],
    all_param_names: list[str],
) -> tuple[NDArray[np.float64], list[int]]:
    """Expand free parameters to the full vector using constraint expressions.

    Port of ``fitting.applyConstraints``. ``constraints[i]`` is ``""`` for a free
    parameter or an expression for a computed one. Returns ``(p_full, free_idx)``
    where ``free_idx`` are the 0-based positions of the free parameters (MATLAB
    returns 1-based). Raises ``ValueError`` on size mismatch, when a constraint
    references another constrained parameter, or on parse/eval failure.
    """
    pf = np.asarray(p_free, dtype=float).ravel()
    m = len(constraints)
    if len(all_param_names) != m:
        raise ValueError("constraints and all_param_names must have the same length")

    is_constrained = [bool(c.strip()) for c in constraints]
    free_idx = [i for i in range(m) if not is_constrained[i]]
    k = len(free_idx)
    if k == 0 and pf.size:
        raise ValueError(
            f"all {m} parameters are constrained -- p_free must be empty when nothing is free"
        )
    if pf.size != k:
        raise ValueError(f"p_free has {pf.size} elements but {k} free parameters found")

    p_full = np.full(m, np.nan)
    for li, gi in enumerate(free_idx):
        p_full[gi] = pf[li]

    constrained_names = [all_param_names[i] for i in range(m) if is_constrained[i]]
    for kk in range(m):
        expr = constraints[kk].strip()
        if not expr:
            continue
        rewritten = _rewrite_constraint_expr(expr, all_param_names, free_idx)

        # A residual constrained-name reference means a constraint depends on a
        # non-free parameter — unsupported (would be circular).
        for nm in constrained_names:
            if not nm:
                continue
            if re.search(r"(?<![A-Za-z0-9_])" + re.escape(nm) + r"(?![A-Za-z0-9_])", rewritten):
                raise ValueError(
                    f'constraint for "{all_param_names[kk]}" references "{nm}" which is '
                    f"itself constrained; only free parameters may appear in constraints"
                )

        try:
            fcn, used = parse_equation(rewritten)
            unknown = [n for n in used if not n.startswith(_REFERENCE)]
            if unknown:
                raise ValueError(f'"{unknown[0]}" is not a free parameter')
            val = fcn(0.0, [p_full[int(n[len(_REFERENCE):])] for n in used])
        except Exception as exc:
            # A syntax error's column refers to the REWRITTEN text, not `expr`.
            why = exc.detail if isinstance(exc, EquationSyntaxError) else exc
            raise ValueError(
                f'failed to evaluate constraint for "{all_param_names[kk]}" ("{expr}"): {why}'
            ) from exc
        p_full[kk] = float(np.asarray(val, dtype=float).ravel()[0])

    return p_full, free_idx


# ── Ties in a fit (the curve-fit window) ───────────────────────────────────


def active_ties(constraints: Sequence[str] | None) -> list[str] | None:
    """The constraint list when at least one parameter is tied, else ``None``."""
    return list(constraints) if constraints and any(c.strip() for c in constraints) else None


def free_bounds(
    ties: Sequence[str] | None, bounds: Sequence[float] | None
) -> Sequence[float | None] | None:
    """``bounds`` with a tied parameter's side opened: it is neither started
    nor bounded, so the pre-fit start check must not read it."""
    if ties is None or bounds is None:
        return bounds
    return [None if t.strip() else b for t, b in zip(ties, bounds, strict=True)]


def compile_ties(
    constraints: Sequence[str], names: Sequence[str]
) -> tuple[Callable[[NDArray[np.float64]], NDArray[np.float64]], list[int]]:
    """``(expand, free_idx)`` for ties used in a fit.

    ``constraints[i]`` is ``""`` for a free parameter or an expression of free
    ones (by name, or ``p1..pK`` = the position among all parameters).
    ``expand(p_free)`` gives the full vector. Unlike :func:`apply_constraints`
    (MATLAB parity), every reference is resolved by identity, whatever order it
    appears in, and the expressions are parsed once. Raises ``ValueError`` for
    a syntax error, a reference to a tied or unknown name, or no free parameter.
    """
    m = len(names)
    if len(constraints) != m:
        raise ValueError(f"constraints must have {m} entries, one per parameter")
    tied = [bool(c.strip()) for c in constraints]
    free_idx = [i for i in range(m) if not tied[i]]
    if not free_idx:
        raise ValueError("every parameter is tied; at least one must be free")
    # Longest reference first, so "amp2" is not read as "amp" then "2".
    refs = sorted(
        {**{f"p{i + 1}": i for i in range(m)}, **{n: i for i, n in enumerate(names)}}.items(),
        key=lambda kv: len(kv[0]), reverse=True,
    )
    pattern = re.compile(
        r"(?<![A-Za-z0-9_])(" + "|".join(re.escape(n) for n, _ in refs) + r")(?![A-Za-z0-9_])")
    index = dict(refs)
    compiled: list[tuple[int, Callable[..., object], list[int]]] = []
    for k in range(m):
        expr = constraints[k].strip()
        if not expr:
            continue

        def token(match: re.Match[str], k: int = k) -> str:
            ref = index[match.group(1)]
            if tied[ref]:
                raise ValueError(
                    f'constraint for "{names[k]}" uses "{match.group(1)}", which is itself '
                    "tied; only free parameters may appear")
            return f"qzp{ref}"

        # ``qzp<i>`` is the rewrite's own placeholder: typed by hand it would skip the checks.
        typed = [t for t in re.findall(_PLACEHOLDER, expr) if t not in index]
        if typed:
            raise ValueError(
                f'constraint for "{names[k]}" uses unknown name "{typed[0]}" '
                f"(parameters: {', '.join(names)})")
        rewritten = pattern.sub(token, expr)
        if re.search(r"(?<![A-Za-z0-9_])x(?![A-Za-z0-9_])", rewritten):
            raise ValueError(f'constraint for "{names[k]}" may not depend on x')
        try:
            fcn, used = parse_equation(rewritten)
        except EquationSyntaxError as exc:
            raise ValueError(f'constraint for "{names[k]}" ("{expr}"): {exc.detail}') from exc
        unknown = [u for u in used if not re.fullmatch(r"qzp\d+", u)]
        if unknown:
            raise ValueError(
                f'constraint for "{names[k]}" uses unknown name "{unknown[0]}" '
                f"(parameters: {', '.join(names)})")
        compiled.append((k, fcn, [int(u[3:]) for u in used]))

    def expand(p_free: NDArray[np.float64]) -> NDArray[np.float64]:
        full = np.full(m, np.nan)
        full[free_idx] = p_free
        for k, fcn, used in compiled:
            val = fcn(0.0, np.asarray(full[used], dtype=float))
            full[k] = float(np.asarray(val, dtype=float).ravel()[0])
        return full

    return expand, free_idx


def _expand_covariance(
    jac: NDArray[np.float64], cov: NDArray[np.float64]
) -> NDArray[np.float64]:
    """``J C Jᵀ``, a NaN in ``C`` reaching only the entries that use it."""
    n = jac.shape[0]
    out = np.zeros((n, n))
    for a in range(n):
        for b in range(n):
            ia, ib = np.flatnonzero(jac[a]), np.flatnonzero(jac[b])
            out[a, b] = float(jac[a, ia] @ cov[np.ix_(ia, ib)] @ jac[b, ib])
    return out


def tied_curve_fit(
    x: ArrayLike,
    y: ArrayLike,
    model_fcn: ModelFn,
    p0: Sequence[float],
    constraints: Sequence[str],
    names: Sequence[str],
    *,
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    fixed: Sequence[bool] | None = None,
    **options: Any,
) -> dict[str, Any]:
    """:func:`calc.fitting.curve_fit` with tied parameters.

    Only the free parameters are fitted (``p0``/bounds of a tied one are not
    used), so the degrees of freedom count them alone. The result has the full
    parameter vector; a tied parameter's error is propagated from the free
    covariance (``J C Jᵀ``). A tied value outside its bounds is reported in
    ``warnings``: a tie cannot also be bounded.
    """
    expand, free_idx = compile_ties(constraints, names)
    held = list(fixed) if fixed is not None else [False] * len(names)
    for i, c in enumerate(constraints):
        if c.strip() and held[i]:
            raise ValueError(f'"{names[i]}" is both held and tied; choose one')

    def pick(v: Sequence[float] | None) -> list[float] | None:
        return None if v is None else [float(v[i]) for i in free_idx]

    def free_model(xx: NDArray[np.float64], pf: NDArray[np.float64]) -> NDArray[np.float64]:
        return model_fcn(xx, expand(pf))

    result = curve_fit(
        x, y, free_model, [float(p0[i]) for i in free_idx],
        lower=pick(lower), upper=pick(upper), fixed=[held[i] for i in free_idx], **options)
    pf = np.asarray(result["params"], dtype=float)
    full = expand(pf)
    if not np.all(np.isfinite(full)):
        bad = names[int(np.flatnonzero(~np.isfinite(full))[0])]
        raise ValueError(f'the constraint for "{bad}" is not finite at the fitted values')
    known = result["covar"] is not None  # None: the data do not determine every parameter
    free_cov = (np.asarray(result["covar"], dtype=float) if known
                else np.full((len(free_idx), len(free_idx)), np.nan))
    free_se = np.nan_to_num(np.sqrt(np.maximum(np.diag(free_cov), 0.0)))
    jac = np.zeros((len(names), len(free_idx)))
    for j in range(len(free_idx)):
        # The step follows the value's own size (its error near zero): a fixed
        # floor of 1e-9 was ten times a 100 ps lifetime, and 1/tau came out wrong.
        h = max(abs(pf[j]) * 1e-6, free_se[j] * 1e-4) or 1e-9
        step = np.zeros(len(free_idx))
        step[j] = h
        jac[:, j] = (expand(pf + step) - expand(pf - step)) / (2.0 * h)
    cov = _expand_covariance(jac, free_cov)
    result["params"] = full
    result["covar"] = cov if known else None
    errors = np.asarray(np.sqrt(np.maximum(np.diag(cov), 0.0)), dtype=float)
    errors[np.isnan(np.diag(cov))] = np.nan
    other = "errorsHessian" if result["covariance"] == "jtj" else "errorsJtj"
    unused = np.full(len(names), np.nan)
    unused[free_idx] = np.asarray(result[other], dtype=float)
    result["errors"] = errors
    result["errorsJtj" if result["covariance"] == "jtj" else "errorsHessian"] = errors
    result[other] = unused

    def renumber(match: re.Match[str]) -> str:
        return f"parameter {free_idx[int(match.group(1)) - 1] + 1}"

    warnings = [re.sub(r"parameter (\d+)", renumber, w) for w in result["warnings"]]
    for i, c in enumerate(constraints):
        lo = None if lower is None else lower[i]
        hi = None if upper is None else upper[i]
        if c.strip() and ((lo is not None and full[i] < lo) or (hi is not None and full[i] > hi)):
            warnings.append(f'tied parameter "{names[i]}" = {full[i]:.6g} is outside its bounds')
    result["warnings"] = warnings
    result["constraints"] = [c.strip() for c in constraints]
    return result
