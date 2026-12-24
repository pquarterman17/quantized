"""Stable polynomial least squares, reported in the caller's x basis.

Pure calc layer, shared by ``stats.lin_regress`` and ``stats_band``. The normal
equations on a raw Vandermonde matrix square an already huge condition number:
x = 2000..2010 at degree 5, or timestamps near 1.7e9, gave wrong fits (a
departure from MATLAB ``linRegress``, which solves them). The fit is done by QR
in ``u = (x - centre) / half_range`` and the coefficients, covariance included,
are mapped back to powers of x. Fitted values and leverage stay in ``u``, so
they do not suffer the cancellation the x-basis coefficients can.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

__all__ = ["PolyFit", "centred_basis", "fit_polynomial"]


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
    r_inv: NDArray[np.float64]  # inverse of R from the QR of the u design matrix
    basis: NDArray[np.float64]  # maps u-basis coefficients to x-basis ones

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


def fit_polynomial(x: NDArray[np.float64], y: NDArray[np.float64], order: int) -> PolyFit:
    """Least-squares polynomial of ``order``. Raises ``ValueError`` when x has too
    few distinct values to determine it."""
    k = order + 1
    singular = (
        f"order-{order} regression is singular -- x has too few distinct values "
        f"or is collinear; use a lower order or more varied x"
    )
    if np.unique(x).size < k:
        raise ValueError(singular)
    design, centre, half, basis = centred_basis(x, order)
    q, r = np.linalg.qr(design)
    diag = np.abs(np.diag(r))
    if np.min(diag) <= np.max(diag) * x.size * np.finfo(float).eps:
        raise ValueError(singular)
    r_inv = np.asarray(np.linalg.inv(r), dtype=float)
    coeffs_u = np.asarray(r_inv @ (q.T @ y), dtype=float)
    return PolyFit(
        coeffs=np.asarray(basis @ coeffs_u, dtype=float),
        y_fit=np.asarray(design @ coeffs_u, dtype=float),
        centre=centre,
        half=half,
        coeffs_u=coeffs_u,
        r_inv=r_inv,
        basis=basis,
    )
