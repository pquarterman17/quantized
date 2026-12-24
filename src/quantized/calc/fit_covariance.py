"""Parameter covariance for the least-squares fitters: (JᵀWJ)⁻¹ and Hessian.

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``.

Two estimators, both selectable (fitting audit, finding 3):

* ``"jtj"`` -- ``cov = (JᵀWJ)⁻¹ · s²``, with ``J`` the model Jacobian in the
  *bounded* parameters (central differences). This is the Gauss-Newton
  covariance that Origin, scipy ``curve_fit`` (``pcov``) and statsmodels
  report. Default for every fit.
* ``"hessian"`` -- ``cov = (H/2)⁻¹ · s²`` from a central-difference Hessian of
  the weighted SSR in the *free* (transformed) parameters, mapped back through
  the bound transform's Jacobian. This is MATLAB ``fitting.curveFit``'s method;
  the golden parity tests pin it explicitly. It adds the residual-curvature
  term the Gauss-Newton form drops, so the two agree for small residuals and
  differ for poor fits.

``s²`` is the reduced chi-square when the errors are scaled (Origin's
"Scale Error with sqrt(Reduced Chi-Sqr)", on by default, and always on for an
unweighted fit, where there is no other variance estimate) and 1 when not
(scipy ``absolute_sigma=True``: the weights are taken as true 1/sigma²).
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "COVARIANCE_METHODS",
    "RANK_TOL",
    "UNDETERMINED_WARNING",
    "hessian_covariance",
    "jtj_covariance",
    "rank_deficient",
    "residual_jacobian",
]

COVARIANCE_METHODS = ("jtj", "hessian")
_EPS = float(np.finfo(float).eps)

#: Smallest / largest singular value of the column-normalised Jacobian at or
#: below which the data do not determine the parameters. Well above the
#: round-off of the differences on an exact degeneracy, far below an ordinary
#: ill-conditioned fit (a line against time stamps is ~1e-7).
RANK_TOL = 1e-10
UNDETERMINED_WARNING = (
    "the parameters are not determined by the data (some can change together without "
    "changing the fit) -- hold one of them, or try another start value or a simpler model"
)


def rank_deficient(jac: NDArray[np.float64], tol: float = RANK_TOL) -> bool:
    """True when ``jac``'s columns, each scaled to unit length, are linearly
    dependent to within ``tol`` (an all-zero column included). A
    non-finite Jacobian says nothing either way and is False."""
    if jac.ndim != 2 or jac.shape[1] == 0 or not np.all(np.isfinite(jac)):
        return False
    norms = np.linalg.norm(jac, axis=0)
    if jac.shape[0] < jac.shape[1] or not np.all(norms > 0):
        return True
    sv = np.linalg.svd(jac / norms, compute_uv=False)
    return bool(sv[-1] <= tol * sv[0])


# A step grows until its effect stands this far above the round-off of the data
# (derivative good to ~1e-9 or better), and a curved one shrinks no further than this.
_RESOLVED = 1e10 * _EPS
_FLOOR = 1e5 * _EPS
# Central differences whose second difference exceeds this share of the first are too wide.
_CURVED = 1e-2


def _resolved_step(
    resid: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    p: NDArray[np.float64],
    k: int,
    r0: NDArray[np.float64],
    ref: float,
    sign: float,
    two_sided: bool,
) -> float:
    """Difference step for ``p[k]``: ``eps^(1/3)·|p|``, grown x10 until the
    residual change it causes is resolved above round-off (``1e10·eps·ref``),
    then shrunk x10 while the model visibly curves across it.

    A step proportional to ``|p|`` collapses for a parameter that merely
    happens to sit near zero (a slope of 4e-6 on unit-scale data): the
    residual then changes by less than its own round-off and the standard
    error came out 1.7e-3 wrong (review item 14). It is far too WIDE for a
    position much larger than the feature it locates (a 1 kHz line at 5 GHz:
    ``6e-6·|p|`` is 30 line widths), which the curvature check catches. The
    target follows round-off, not the data's size: asking the change to be
    ``eps^(1/3)`` of the data made a peak on a 1e6 baseline report errors of
    1e-8 of their value.
    """
    step = _EPS ** (1 / 3)
    h = float(step * abs(float(p[k])) if p[k] != 0 else step * 1e-8)
    target = _RESOLVED * ref

    def change(by: float) -> NDArray[np.float64]:
        trial = p.copy()
        trial[k] += by
        return np.asarray(np.asarray(resid(trial), dtype=float) - r0, dtype=float)

    def curved(up: NDArray[np.float64], dn: NDArray[np.float64]) -> bool:
        first = float(np.linalg.norm(up - dn))
        second = float(np.linalg.norm(up + dn))
        return second > _CURVED * first and max(first, second) > 20 * _FLOOR * ref

    for _ in range(24):
        diff = change(sign * h)
        if not np.all(np.isfinite(diff)) or float(np.linalg.norm(diff)) >= target:
            break
        # A target out of reach (a small feature on a huge baseline) must not
        # carry the step past the feature: stop as soon as the model curves.
        if two_sided and float(np.linalg.norm(diff)) > 10 * _FLOOR * ref:
            back = change(-sign * h)
            if np.all(np.isfinite(back)) and curved(diff, back):
                break
        h *= 10.0
    for _ in range(12 if two_sided else 0):
        up, dn = change(h), change(-h)
        if not (np.all(np.isfinite(up)) and np.all(np.isfinite(dn))) or not curved(up, dn):
            break
        h /= 10.0
    return h


def residual_jacobian(
    resid: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    p: NDArray[np.float64],
    idx: Sequence[int],
    lower: NDArray[np.float64] | None = None,
    upper: NDArray[np.float64] | None = None,
    scale: float = 0.0,
) -> NDArray[np.float64]:
    """Finite-difference Jacobian of ``resid(p)`` w.r.t. ``p[idx]``.

    Central differences with the step of ``_resolved_step``, resolved against
    the round-off of ``max(|resid|, scale)`` (``scale`` = the norm of the
    weighted data, so a perfect fit, whose residual is ~0, still has a
    reference). A parameter within one step of its ``lower``/``upper`` bound
    uses a one-sided difference that stays inside the box, so a model only
    defined there (``sqrt(w)`` with ``w >= 0``) is never evaluated outside it.
    """
    p = np.asarray(p, dtype=float)
    r0 = np.asarray(resid(p), dtype=float)
    jac = np.zeros((r0.size, len(idx)))
    ref = max(float(np.linalg.norm(r0)), float(scale), np.finfo(float).tiny)
    for j, k in enumerate(idx):
        lo = -np.inf if lower is None else float(lower[k])
        hi = np.inf if upper is None else float(upper[k])
        probe = _EPS ** (1 / 3) * max(abs(float(p[k])), 1e-300)
        sign = -1.0 if p[k] + probe > hi else 1.0
        inside = bool(p[k] - probe >= lo and p[k] + probe <= hi)
        h = _resolved_step(resid, p, k, r0, ref, sign, inside)
        up, dn = p.copy(), p.copy()
        up[k] += h
        dn[k] -= h
        if up[k] > hi and dn[k] >= lo:  # backward difference
            jac[:, j] = (r0 - np.asarray(resid(dn), dtype=float)) / h
        elif dn[k] < lo and up[k] <= hi:  # forward difference
            jac[:, j] = (np.asarray(resid(up), dtype=float) - r0) / h
        else:
            jac[:, j] = (
                np.asarray(resid(up), dtype=float) - np.asarray(resid(dn), dtype=float)
            ) / (2 * h)
    return jac


def jtj_covariance(jac: NDArray[np.float64], s2: float) -> NDArray[np.float64] | None:
    """``(JᵀJ)⁻¹ · s2`` via the SVD of ``J`` (``J`` already carries ``√w``).

    ``None`` when ``J`` is rank deficient (a parameter the data cannot
    constrain) -- the errors are then undefined, not huge. Columns are
    normalised first, so parameters in very different units (a 1e6 Hz centre
    beside a 1e-9 amplitude) are not mistaken for a rank deficiency.
    """
    if jac.size == 0 or not np.all(np.isfinite(jac)):
        return None
    norms = np.linalg.norm(jac, axis=0)
    if not np.all(norms > 0):
        return None
    _, sv, vt = np.linalg.svd(jac / norms, full_matrices=False)
    if sv.size == 0 or sv[-1] <= _EPS * max(jac.shape) * sv[0]:
        return None
    vs = vt.T / sv / norms[:, None]
    return np.asarray(vs @ vs.T * s2, dtype=float)


def hessian_covariance(
    hess: NDArray[np.float64], s2: float, bound_jac: NDArray[np.float64]
) -> NDArray[np.float64] | None:
    """MATLAB curveFit covariance: ``inv(H/2) · s2`` in free space, mapped to
    bounded space with the diagonal bound-transform Jacobian. ``None`` when the
    Hessian is singular or yields a negative variance."""
    try:
        cov_free = np.asarray(np.linalg.inv(hess / 2) * s2, dtype=float)
    except np.linalg.LinAlgError:
        return None
    if not np.all(np.diag(cov_free) >= 0):
        return None
    jmat = np.diag(bound_jac)
    return np.asarray(jmat @ cov_free @ jmat.T, dtype=float)
