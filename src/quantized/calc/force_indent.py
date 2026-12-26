"""Indentation of a spring-loaded tip into an elastic sample, solved exactly. Pure.

The base travels ``q = p - p0`` past the point where the tip touches. The lever
bends by ``d`` and the sample is indented by ``ind = q - d``. Force balance,
with ``A ind**power`` the contact force and ``fa`` the adhesion pulling the tip
in (DMT; zero for plain Hertz or Sneddon)::

    k d = A ind**power - fa      so      A ind**power + k ind = k q + fa

The left side grows with ``ind``, so the indentation is the one root, found by
bisection for a whole array at once. Fitting ``d`` against ``p`` with this
model puts the noise where it is (in the deflection only); fitting the force
against the indentation puts it in both and biases the modulus.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["indentation", "deflection", "deflection_slopes"]


def indentation(
    q: NDArray[np.float64], k: float, a: float, fa: float, power: float
) -> NDArray[np.float64]:
    """Indentation ``ind >= 0`` at base travel ``q`` (0 where the balance is not positive)."""
    rhs = k * q + fa
    lo = np.zeros_like(rhs)
    hi = np.clip(rhs, 0.0, None) / k  # a*ind**power >= 0, so ind <= rhs / k
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        up = a * mid**power + k * mid - rhs < 0.0
        lo = np.where(up, mid, lo)
        hi = np.where(up, hi, mid)
    return np.asarray(0.5 * (lo + hi))


def deflection(
    q: NDArray[np.float64], k: float, a: float, fa: float, power: float
) -> NDArray[np.float64]:
    """Lever deflection (nm, positive = pushed back) at base travel ``q``."""
    ind = indentation(q, k, a, fa, power)
    return np.asarray(np.where(k * q + fa > 0.0, q - ind, 0.0))


def deflection_slopes(
    q: NDArray[np.float64], k: float, a: float, fa: float, power: float
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    """Derivatives of :func:`deflection` by ``q``, ``a`` and ``fa``, from the force balance
    (``a * power * ind**(power - 1) + k`` is how the left side grows with ``ind``)."""
    ind = indentation(q, k, a, fa, power)
    touching = k * q + fa > 0.0
    grow = np.where(touching, a * power * ind ** (power - 1.0) + k, 1.0)
    parts = (1.0 - k / grow, ind**power / grow, -1.0 / grow)
    by_q, by_a, by_fa = (np.asarray(np.where(touching, v, 0.0)) for v in parts)
    return by_q, by_a, by_fa
