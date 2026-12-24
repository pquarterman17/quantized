"""x far from zero relative to its span: ill-conditioning is not redundancy.

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``. A line against epoch seconds (x = 1.7e9 + 0..1 s) has
Jacobian columns that agree to 1e-10, which the rank test alone cannot tell from
two parameters with the same effect. Where the x values are offset like this,
the Jacobian is re-taken with difference steps chosen for accuracy and judged
against its own measured error (``refine``), and the question "is the model
redundant" is asked with x moved next to zero (``shifted_residual``).
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import RANK_TOL, rank_deficient, residual_jacobian
from .fit_degeneracy import determined_step

__all__ = ["OFFSET_NOTE", "large_offset", "refine", "refine_offset", "shifted_residual"]

Resid = Callable[[NDArray[np.float64]], NDArray[np.float64]]
Block = tuple[Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]],
              NDArray[np.float64]]

OFFSET_NOTE = (
    "the x values are far from zero compared with their spread -- subtract the offset "
    "from x and fit again"
)
_OFFSET_RATIO = 1e3  # |x| / span beyond which the conditioning of x is suspect
_STEPS = (6e-6, 1e-3, 1.0, 1e3)  # difference steps tried, relative to |p|
_FLOOR_TOL = 1e-13  # nothing below this is told from zero in double precision
_MAX_STEPS = 4


def large_offset(x: NDArray[np.float64]) -> bool:
    """Is ``x`` far from zero compared with its spread?"""
    finite = x[np.isfinite(x)]
    if finite.size < 2:
        return False
    span = float(np.ptp(finite))
    return bool(span > 0 and float(np.max(np.abs(finite))) > _OFFSET_RATIO * span)


def shifted_residual(blocks: Sequence[Block], sqrt_w: Sequence[NDArray[np.float64]]) -> Resid:
    """The weighted model values with every data set's x moved to ``[span, 2 span]``
    (positive, for logs and powers): only its derivatives are meant to be read."""
    moved = []
    for model, x in blocks:
        span = float(np.ptp(x)) or 1.0
        moved.append((model, x - float(np.min(x)) + span))

    def resid(p: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.concatenate([np.asarray(model(x, p), dtype=float) * w
                               for (model, x), w in zip(moved, sqrt_w, strict=True)])

    return resid


def _accurate_jacobian(
    resid: Resid, p: NDArray[np.float64], free: list[int],
    lower: NDArray[np.float64], upper: NDArray[np.float64], y_scale: float,
) -> tuple[NDArray[np.float64], float]:
    """``(jac, tol)``: each column from the step whose doubling changes it least;
    ``tol`` is the singular-value ratio that column error cannot be told from."""
    columns, errors = [], []
    for k in free:

        def central(h: float, k: int = k) -> NDArray[np.float64]:
            up, dn = p.copy(), p.copy()
            up[k] += h
            dn[k] -= h
            return np.asarray((resid(up) - resid(dn)) / (up[k] - dn[k]), dtype=float)

        best: tuple[float, NDArray[np.float64] | None] = (np.inf, None)
        for rel in _STEPS:
            h = rel * max(abs(float(p[k])), 1e-8)
            if p[k] - 2 * h < lower[k] or p[k] + 2 * h > upper[k]:
                continue
            col = central(h)
            size = float(np.linalg.norm(col))
            err = float(np.linalg.norm(col - central(2 * h))) / size if size > 0 else np.inf
            if err < best[0]:
                best = (err, col)
        if best[1] is None:  # a bound leaves no room: the ordinary difference, trusted less
            best = (RANK_TOL, residual_jacobian(resid, p, [k], lower, upper, y_scale)[:, 0])
        errors.append(best[0])
        columns.append(best[1])
    assert all(c is not None for c in columns)
    jac = np.column_stack([np.asarray(c, dtype=float) for c in columns])
    return jac, max(10 * float(np.linalg.norm(errors)), _FLOOR_TOL)


def refine(
    resid: Resid, p: NDArray[np.float64], free_idx: Sequence[int],
    lower: NDArray[np.float64], upper: NDArray[np.float64], y_scale: float,
) -> tuple[NDArray[np.float64], NDArray[np.float64], float, bool]:
    """``(point, jacobian, tol, converged)`` for a fit on offset x whose ordinary
    Jacobian looked rank deficient.

    When the accurate Jacobian has full rank at ``tol`` the parameters ARE
    determined; Gauss-Newton steps (each kept only if the cost falls) then finish
    what the simplex could not on such a narrow valley. Otherwise ``p`` is
    returned unmoved and ``converged`` is False.
    """
    free = list(free_idx)
    best = p
    jac, tol = _accurate_jacobian(resid, best, free, lower, upper, y_scale)
    r = np.asarray(resid(best), dtype=float)
    for _ in range(_MAX_STEPS):
        if not np.all(np.isfinite(jac)):
            return p, jac, tol, False
        norms = np.linalg.norm(jac, axis=0)
        if not np.all(norms > 0):
            return p, jac, tol, False
        sv = np.linalg.svd(jac / norms, compute_uv=False)
        if sv.size < len(free) or sv[-1] <= tol * sv[0]:
            return p, jac, tol, False
        cost = float(r @ r)
        step = determined_step(jac, r, tol)
        linear = r + jac @ step
        if cost - float(linear @ linear) <= 1e-6 * cost:
            return best, jac, tol, True
        for halving in range(8):
            trial = best.copy()
            trial[free] = np.clip(best[free] + step * 0.5**halving, lower[free], upper[free])
            r_new = np.asarray(resid(trial), dtype=float)
            if float(r_new @ r_new) < cost:
                best, r = trial, r_new
                break
        else:
            return best, jac, tol, True  # no step lowers the cost: round-off of the model
        jac, tol = _accurate_jacobian(resid, best, free, lower, upper, y_scale)
    return best, jac, tol, False


def refine_offset(
    resid: Resid, p: NDArray[np.float64], free_idx: Sequence[int],
    lower: NDArray[np.float64], upper: NDArray[np.float64], y_scale: float,
) -> tuple[NDArray[np.float64], tuple[NDArray[np.float64], float] | None, bool]:
    """``(point, (jacobian, tol) or None, converged)``: ``refine``, only where the
    ordinary Jacobian at ``p`` is rank deficient (call only on a ``large_offset``)."""
    try:
        if rank_deficient(residual_jacobian(resid, p, free_idx, lower, upper, y_scale)):
            point, jac, tol, done = refine(resid, p, free_idx, lower, upper, y_scale)
            return point, (jac, tol), done
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        pass  # a model undefined beside the solution: keep the ordinary verdict
    return p, None, False
