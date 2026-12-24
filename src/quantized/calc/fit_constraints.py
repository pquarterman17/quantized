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

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .fit_equation import EquationSyntaxError, parse_equation

__all__ = ["apply_constraints"]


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
