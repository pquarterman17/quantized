"""The spin-matrix recursion as it was written before the element-wise rewrite (``numpy``
stacks of 2x2 matrices and ``@``), kept as the reference the fast one is compared with."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_spinflip import _FOUR_PI, _K_FLOOR, _inv2, _root, _spinors
from quantized.calc.reflectivity import relative_sld


def _sharp(q: NDArray[np.float64], lay: NDArray[np.float64], msld: NDArray[np.float64],
           angle: NDArray[np.float64], roughness: bool) -> NDArray[np.float64]:
    """(4, N) cross sections ``++, +-, -+, --`` at the points ``q``, no resolution."""
    n_pts, n_lay = q.size, lay.shape[0]
    d, sigma = lay[:, 0], lay[:, 3]
    sld = relative_sld(lay)  # Q is measured in the incident medium (refl1d's rule)
    q2 = (q / 2.0) ** 2
    floor = _K_FLOOR * np.maximum(q / 2.0, 1e-30)
    ks: list[NDArray[np.complex128]] = []
    for j in range(n_lay):
        k = np.stack([_root(q2 - _FOUR_PI * (sld[j] + s * msld[j])) for s in (1.0, -1.0)], axis=1)
        ks.append(np.where(np.abs(k) < floor[:, None], floor[:, None] + 0j, k))
    spin = [np.eye(2, dtype=complex) if j == 0 else _spinors(angle[j]) for j in range(n_lay)]
    rho = np.zeros((n_pts, 2, 2), dtype=complex)
    for j in range(n_lay - 2, -1, -1):
        up, lo = ks[j], ks[j + 1]  # (N, 2): upper wave a, lower wave b
        t = spin[j + 1].conj().T @ spin[j]  # (2, 2), rows b, columns a
        g = t[None] * up[:, None, :] / lo[:, :, None]
        minus = 0.5 * (t[None] - g)
        if roughness and sigma[j + 1] > 0:
            minus = minus * np.exp(-2.0 * lo[:, :, None] * up[:, None, :] * sigma[j + 1] ** 2)
        plus = 0.5 * (t[None] + g)
        x = _inv2(plus - rho @ minus) @ (rho @ plus - minus)
        if j > 0 and d[j] > 0:
            e = np.exp(1j * up * d[j])  # (N, 2)
            x = e[:, :, None] * x * e[:, None, :]
        rho = x
    r = np.abs(rho) ** 2  # [outgoing, incident]
    return np.stack([r[:, 0, 0], r[:, 1, 0], r[:, 0, 1], r[:, 1, 1]])
