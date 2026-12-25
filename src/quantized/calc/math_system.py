"""A system of N equations in N unknowns (``scipy.optimize.root``).

Each equation is text in the fit-equation language, ``lhs = rhs`` (or a bare
expression meaning ``= 0``): ``x^2 + y^2 = 4`` and ``y = exp(-x)``. Every free
name that is not in ``constants`` is an unknown and needs a starting value in
``guess``; the number of equations must equal the number of unknowns (fewer or
more is refused, naming the unknowns). The result reports the point, the
residual of every equation, the residual 2-norm, and whether the solver
converged: ``converged`` needs the solver's own success flag, every residual
within ``1e-8`` of that equation's starting size (at least 1e-8), AND a
Newton step from the point that would remove what is left by barely moving, so
a solver that stops on a flat spot is not reported as a solution.
A root-finder is local: another starting point can reach another root.
When the Jacobian at the solution is rank deficient (central differences, SVD),
the equations do not pin the point down (``x + y = 3`` with ``2x + 2y = 6``): the
point is still reported, with a warning that the solution is not unique.
The rank is judged after the rows and columns of the Jacobian are scaled to
comparable size, so ``1e-9*(a+b) = 3e-9`` with ``1e6*(a-b) = 1e6`` is not
dependent. The line: a singular value of the scaled Jacobian counts as 0 at or
below 1e-7 of the largest (for ``x + y``, ``x + (1+d)y`` that is ``d`` up to
about 4e-7), or below the estimated error of the differenced derivatives. It is
judged twice, and either failure warns: with the derivatives as they are (a
rounding-only one is 0), and with those set to 0 that grow 100-fold when an
unknown moves by 1e-4 of its size, or by 500 times the distance the end point
may still be from the root if that is more and under half the size (a tangent or
double root). The size is the unknown's value at the end point; it is 1 where
that value cannot be told from 0 (at most 1e-100, or a further Newton step, or
rounding in the terms, could move it by more than 10 %). The starting value does
not enter this judgement, but it decides where the solver ends. So a root at
exactly 0 whose derivative changes that much within 1e-4
(``1e12*a + (1e12*a)^3 = 0``) is still called dependent, and at a point that is
not converged the warning describes only that point.
A solver that stops where every derivative is zero (``x^2 + 1 = 0`` at ``x = 0``)
says the Jacobian is singular there and that the system may have no real solution.

Pure layer; expressions never reach ``eval``.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Literal

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import root

from quantized.calc.math_relations import BIG, compile_relations, split_relation

__all__ = ["SystemResult", "solve_system"]

RESIDUAL_TOL = 1e-8


@dataclass(frozen=True)
class SystemResult:
    variables: list[str]
    point: list[float]
    residuals: list[float]
    residual_norm: float
    converged: bool
    message: str
    evaluations: int
    method: str
    warnings: list[str] = field(default_factory=list)


def _derivative(
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    point: NDArray[np.float64],
    k: int,
    terms: NDArray[np.float64] | float = 0.0,
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Column ``k`` of the Jacobian, with rounding noise reported as 0, and the
    disagreement of the two steps behind each entry (how far to trust it).

    A central difference is believed when a second, 2.7 times longer step agrees
    with it to 1 %: rounding does not. Of three step lengths the one that agrees
    best is used: one relative to the unknown (so its units do not matter), and
    two longer ones for an unknown near zero or a derivative small beside the
    equation's terms. NaN where no step gave a finite pair.
    """
    at = abs(float(point[k]))
    column = np.zeros(point.size)
    error = np.zeros(point.size)
    used = np.full(point.size, np.inf)
    best = np.full(point.size, np.inf)
    seen = np.zeros(point.size, dtype=bool)
    for h in (1e-6 * at, 1e-6 * max(1.0, at), 1e-3 * max(1.0, at)):
        if h == 0.0:
            continue
        pair = []
        for step in (h, 2.7 * h):
            up, down = point.copy(), point.copy()
            up[k] += step
            down[k] -= step
            high, low = evaluate(up), evaluate(down)
            finite = (np.abs(high) < BIG) & (np.abs(low) < BIG)
            pair.append(np.where(finite, (high - low) / (up[k] - down[k]), np.nan))
        near, far = pair
        usable = np.isfinite(near) & np.isfinite(far)
        peak = np.maximum(np.abs(near), np.abs(far))
        off = np.where(
            usable & (peak > 0), np.abs(near - far) / np.where(peak > 0, peak, 1), np.inf
        )
        take = (off <= 1e-2) & (off < best)
        column = np.where(take, near, column)
        error = np.where(take, np.abs(near - far), error)
        used = np.where(take, h, used)
        best = np.where(take, off, best)
        seen |= usable
    return np.where(seen, column, np.nan), error + 4 * np.finfo(float).eps * terms / used


def _equilibrate(
    matrix: NDArray[np.float64],
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    """Scale rows and columns so the non-zero entries are all as near 1 as they can be
    (least squares on their logarithms, Curtis and Reid). The result is the same
    whatever each row and column was multiplied by to begin with. Returned with the
    row and the column factors."""
    n = matrix.shape[0]
    i, j = np.nonzero(matrix)
    terms = np.zeros((i.size, 2 * n))
    terms[np.arange(i.size), i] = 1.0
    terms[np.arange(i.size), n + j] = 1.0
    size = np.log(np.abs(matrix[i, j]))
    shift = np.linalg.lstsq(terms, -size, rcond=None)[0]
    out = np.zeros_like(matrix)
    out[i, j] = np.sign(matrix[i, j]) * np.exp(size + terms @ shift)
    return out, np.exp(shift[:n]), np.exp(shift[n:])


def _solution_sizes(
    jac: NDArray[np.float64], point: NDArray[np.float64], resid: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """How large each unknown is at ``point``, for judging a vanishing derivative, and
    how far from ``point`` its true value could still be.

    Its value, or 1 where the value cannot be told from 0: a Newton step would still
    change it by more than 10 %, or rounding in the equations' terms leaves it that
    uncertain, as at a double root at 0, where the value left is only the solver's
    error. The starting value plays no part.
    """
    scaled, row, col = _equilibrate(jac)
    inverse = col[:, None] * np.linalg.pinv(scaled) * row[None, :]
    at = np.abs(point)
    rounding = 4 * np.finfo(float).eps * (np.abs(jac) @ at)
    unsure = np.abs(inverse @ resid) + np.abs(inverse) @ rounding
    return np.where((at <= 1e-100) | (unsure > 0.1 * at), 1.0, at), unsure


def _rank(jac: NDArray[np.float64], error: NDArray[np.float64]) -> int:
    """Independent rows of ``jac`` after equilibration. A singular value no larger than
    1e-7 of the largest, or than the derivatives' own ``error``, is not told from 0."""
    scaled, row, col = _equilibrate(jac)
    sv = np.linalg.svd(scaled, compute_uv=False)
    noise = np.linalg.norm(row[:, None] * error * col[None, :])
    return int(np.sum(sv > max(1e-7 * sv[0], noise)))


def _rank_warning(
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    point: NDArray[np.float64],
) -> str | None:
    """Warn when the Jacobian at ``point`` has fewer independent rows than unknowns.

    The rank is judged after equilibration, so the size of an equation or of an
    unknown does not count.
    """
    n = point.size
    columns = [_derivative(evaluate, point, k) for k in range(n)]
    jac = np.column_stack([c[0] for c in columns])
    # rounding in the equations' own terms, which the two steps may both miss
    terms = np.abs(jac) @ np.abs(point) + np.abs(evaluate(point))
    error = np.column_stack([_derivative(evaluate, point, k, terms)[1] for k in range(n)])
    if not np.all(np.isfinite(jac)):
        return None
    if not np.any(jac):
        return (
            "the Jacobian is singular at the end point (every derivative is zero there), "
            "so the solver cannot step on from it; the system may have no real solution"
        )
    if n == 1:
        return None
    # Equilibration would magnify a derivative that is vanishing (a tangent or a
    # double root): one that grows 100-fold when an unknown moves by 1e-4 of its
    # size (further if the point is not known that well) is counted as 0.
    size, unsure = _solution_sizes(jac, point, evaluate(point))
    move = np.where(unsure <= 1e-3 * size, np.maximum(1e-4 * size, 500 * unsure), 1e-4 * size)
    flat = np.zeros((n, n), dtype=bool)
    for m in range(n):
        moved = point.copy()
        moved[m] += move[m]
        near = np.column_stack([_derivative(evaluate, moved, k)[0] for k in range(n)])
        flat |= np.abs(near) > 100 * np.abs(jac)
    # with and without them: zeroing must not hide a dependence among what is left
    rank = min(_rank(jac, error), _rank(np.where(flat, 0.0, jac), np.where(flat, 0.0, error)))
    if rank == n:
        return None
    return (
        f"the equations are dependent at this point (Jacobian rank {rank} of {n}): "
        "the solution is not unique; other points satisfy them too"
    )


def _jacobian(
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    point: NDArray[np.float64],
    size: NDArray[np.float64],
) -> NDArray[np.float64]:
    """Central-difference Jacobian with steps relative to ``size``."""
    jac = np.empty((point.size, point.size))
    for k in range(point.size):
        h = 6e-6 * float(size[k])
        up, down = point.copy(), point.copy()
        up[k] += h
        down[k] -= h
        jac[:, k] = (evaluate(up) - evaluate(down)) / (2 * h)
    return jac


def _step_sizes(point: NDArray[np.float64], x0: NDArray[np.float64]) -> NDArray[np.float64]:
    return np.asarray(np.maximum(np.abs(point), 1e-6 * np.maximum(np.abs(x0), 1.0)), dtype=float)


def _polish(
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    point: NDArray[np.float64],
    x0: NDArray[np.float64],
    tol: NDArray[np.float64],
) -> NDArray[np.float64]:
    """Newton steps from a point the solver accepted while an equation is still outside
    its own tolerance. The solver stops on its step (1.5e-8 of the point), which in a steep
    equation of a smaller size is a larger residual than that equation may keep. A step is
    taken only when it lowers the worst residual."""
    worst = float(np.max(np.abs(evaluate(point)) / tol))
    for _ in range(5):
        if worst <= 1.0:
            break
        jac = _jacobian(evaluate, point, _step_sizes(point, x0))
        if not np.all(np.isfinite(jac)):
            break
        row = np.max(np.abs(jac), axis=1)
        row = np.where(row == 0, 1.0, row)
        step = np.linalg.lstsq(jac / row[:, None], evaluate(point) / row, rcond=1e-10)[0]
        trial = point - step
        left = float(np.max(np.abs(evaluate(trial)) / tol))
        if not left < worst:
            break
        point, worst = trial, left
    return point


def _settled(
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    point: NDArray[np.float64],
    x0: NDArray[np.float64],
    resid: NDArray[np.float64],
) -> bool:
    """True when a Newton step from ``point`` could remove the residual by moving
    almost nowhere. A small residual alone does not mean a solution:
    ``x^2 + 1e-10`` is small everywhere near 0 and has none."""
    if not np.any(resid):
        return True
    size = _step_sizes(point, x0)
    jac = _jacobian(evaluate, point, size)
    if not np.all(np.isfinite(jac)):
        return False
    # rounding in the equation's own terms is not a residual
    left = np.where(np.abs(resid) <= 1e-12 * (np.abs(jac) @ np.abs(point)), 0.0, resid)
    if not np.any(left):
        return True
    row = np.max(np.abs(jac), axis=1)
    if np.any((row == 0) & (left != 0)):
        return False
    row = np.where(row == 0, 1.0, row)
    a, b = jac / row[:, None], left / row
    step = np.linalg.lstsq(a, b, rcond=1e-10)[0]
    if np.linalg.norm(a @ step - b) > 1e-6 * np.linalg.norm(b):
        return False
    return bool(np.all(np.abs(step) <= 1e-4 * size))


def solve_system(
    equations: Sequence[str],
    guess: Mapping[str, float],
    constants: Mapping[str, float] | None = None,
    *,
    method: Literal["hybr", "lm"] = "hybr",
) -> SystemResult:
    """Solve ``equations`` (N of them) for their N unknowns from ``guess``."""
    if method not in ("hybr", "lm"):
        raise ValueError("method must be hybr or lm")
    eqs = [e for e in equations if e.strip() != ""]
    if not eqs:
        raise ValueError("enter at least one equation")
    rels = [split_relation(e, allow=("=",)) for e in eqs]
    comp = compile_relations(rels, constants)
    names = comp.variables
    if len(names) != len(rels):
        raise ValueError(
            f"{len(rels)} equation(s) but {len(names)} unknown(s) ({', '.join(names) or 'none'}); "
            "a system needs as many equations as unknowns. Give a value to any name that is fixed."
        )
    missing = [n for n in names if n not in guess]
    extra = [k for k in guess if k not in names]
    if missing:
        raise ValueError(f"give a starting value for: {', '.join(missing)}")
    if extra:
        raise ValueError(f"{', '.join(extra)} is not an unknown of these equations")
    x0 = np.array([float(guess[n]) for n in names])
    if not np.all(np.isfinite(x0)):
        raise ValueError("every starting value must be a finite number")
    at_start = comp.evaluate(x0)
    start = float(np.linalg.norm(at_start))
    if start >= BIG:
        raise ValueError("an equation is not finite at the starting point; choose another start")
    res = root(comp.evaluate, x0, method=method)
    point = np.asarray(res.x, dtype=float)
    # Each equation against its own starting size (one large equation must not
    # excuse another), and the solve must have nowhere left to go.
    tol = np.asarray(RESIDUAL_TOL * np.maximum(1.0, np.abs(at_start)), dtype=float)
    if res.success and np.all(np.isfinite(point)):
        point = _polish(comp.evaluate, point, x0, tol)
    resid = comp.evaluate(point)
    norm = float(np.linalg.norm(resid))
    ok = bool(res.success) and bool(np.all(np.isfinite(point))) and norm < BIG
    ok = ok and bool(np.all(np.abs(resid) <= tol))
    ok = ok and _settled(comp.evaluate, point, x0, resid)
    warning = _rank_warning(comp.evaluate, point) if np.all(np.isfinite(point)) else None
    return SystemResult(
        names,
        [float(v) for v in point],
        [float(v) for v in resid],
        norm,
        ok,
        "the solver stopped, but the equations are not satisfied there"
        if res.success and not ok
        else str(res.message),
        int(getattr(res, "nfev", 0)),
        method,
        [warning] if warning else [],
    )
