"""Stable polynomial least squares, reported in the caller's x basis.

Pure calc layer, shared by ``stats.lin_regress`` and ``stats_band``. The normal
equations on a raw Vandermonde matrix square an already huge condition number:
x = 2000..2010 at degree 5, or timestamps near 1.7e9, gave wrong fits (a
departure from MATLAB ``linRegress``, which solves them). The fit is done by SVD
of the column-normalised design in ``u = (x - centre) / half_range`` (rank
deficiency handled as ``np.polyfit`` does: minimum norm, flagged) and the
coefficients, covariance included, are mapped back to powers of x. Fitted
values and leverage stay in ``u``, so
they do not suffer the cancellation the x-basis coefficients can.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

__all__ = ["RANK_DEFICIENT", "PolyFit", "centred_basis", "fit_polynomial"]

RANK_DEFICIENT = (
    "these x values cannot determine every term of the polynomial, "
    "so this is a reduced-rank least-squares fit"
)


def centred_basis(
    x: NDArray[np.float64], order: int
) -> tuple[NDArray[np.float64], float, float, NDArray[np.float64]]:
    """``(design, centre, half, basis)``: the Vandermonde matrix of
    ``u = (x - centre) / half`` (low to high power) and the matrix that maps
    coefficients in ``u`` to coefficients in powers of x."""
    k = order + 1
    centre = float(np.mean(x))
    half = float(np.max(np.abs(x - centre))) or 1.0
    u = np.asarray((x - centre) / half, dtype=float)
    design = np.asarray(np.vander(u, k, increasing=True), dtype=float)
    # u^j = (x - c)^j / h^j = sum_i C(j, i) x^i (-c)^(j - i) / h^j
    basis = np.zeros((k, k))
    for j in range(k):
        for i in range(j + 1):
            basis[i, j] = math.comb(j, i) * np.float64(-centre) ** (j - i) / np.float64(half) ** j
    return design, centre, half, basis


@dataclass(frozen=True)
class PolyFit:
    """A fitted polynomial; ``coeffs`` are ordered low to high power of x."""

    coeffs: NDArray[np.float64]
    y_fit: NDArray[np.float64]
    centre: float
    half: float
    coeffs_u: NDArray[np.float64]
    r_inv: NDArray[np.float64]  # W with W W' = (pseudo)inverse of X'X in u
    basis: NDArray[np.float64]  # maps u-basis coefficients to x-basis ones
    rank_deficient: bool = False

    def _design(self, x: NDArray[np.float64]) -> NDArray[np.float64]:
        u = (x - self.centre) / self.half
        return np.asarray(np.vander(u, self.coeffs_u.size, increasing=True), dtype=float)

    def predict(self, x: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray(self._design(x) @ self.coeffs_u, dtype=float)

    def leverage(self, x: NDArray[np.float64]) -> NDArray[np.float64]:
        """``v(x0) = x0 inv(X'X) x0'`` for each point of ``x``."""
        return np.asarray(np.sum((self._design(x) @ self.r_inv) ** 2, axis=1), dtype=float)

    def variances(self) -> NDArray[np.float64]:
        """Diagonal of ``inv(X'X)`` in the x basis."""
        return np.asarray(np.sum((self.basis @ self.r_inv) ** 2, axis=1), dtype=float)


def fit_polynomial(
    x: NDArray[np.float64], y: NDArray[np.float64], order: int, *, require_distinct: bool = True
) -> PolyFit:
    """Least-squares polynomial of ``order``. A rank-deficient x (clustered
    points and a far one) still fits, with ``rank_deficient`` set. Raises
    ``ValueError`` when x has too few distinct values, unless
    ``require_distinct`` is False (then that is rank deficiency too)."""
    k = order + 1
    if require_distinct and np.unique(x).size < k:
        raise ValueError(
            f"order-{order} regression is singular -- x has too few distinct values "
            f"or is collinear; use a lower order or more varied x"
        )
    design, centre, half, basis = centred_basis(x, order)
    rank = k
    if np.all(np.isfinite(design)):
        norms = np.linalg.norm(design, axis=0)
        norms[norms == 0] = 1.0
        left, s, vt = np.linalg.svd(design / norms, full_matrices=False)
        keep = s > s[0] * x.size * np.finfo(float).eps
        rank = int(np.count_nonzero(keep))
        r_inv = np.asarray((vt[keep].T / s[keep]) / norms[:, None], dtype=float)
        coeffs_u = np.asarray(r_inv @ (left[:, keep].T @ y), dtype=float)
    else:  # non-finite x: no fit to report, as NaN
        r_inv = np.full((k, k), np.nan)
        coeffs_u = np.full(k, np.nan)
    return PolyFit(
        coeffs=np.asarray(basis @ coeffs_u, dtype=float),
        y_fit=np.asarray(design @ coeffs_u, dtype=float),
        centre=centre,
        half=half,
        coeffs_u=coeffs_u,
        r_inv=r_inv,
        basis=basis,
        rank_deficient=rank < k,
    )
