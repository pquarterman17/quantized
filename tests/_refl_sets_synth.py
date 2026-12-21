"""Shared builders for the several-samples tests: an independent Parratt (written here,
not the app's function) and synthetic two-sample data."""

from __future__ import annotations

import numpy as np

Q = np.linspace(0.012, 0.3, 140)


def parratt(q: np.ndarray, rows: list[list[float]], spin: int = 0, msld: list[float] | None = None,
            ) -> np.ndarray:
    """R(Q) by the Parratt recursion with Nevot-Croce roughness. ``rows`` are
    [thickness, sld, isld (positive = absorption), roughness]; ambient first."""
    n = len(rows)
    rho = np.array([r[1] + (spin * msld[i] if msld else 0.0) - 1j * r[2]
                    for i, r in enumerate(rows)], dtype=complex)
    out = np.empty(q.size)
    for k, qq in enumerate(q):
        kz0sq = (qq / 2.0) ** 2
        kz = np.sqrt(kz0sq - 4.0 * np.pi * (rho - rho[0]) + 0j)
        refl = 0j
        for j in range(n - 2, -1, -1):
            sig = rows[j + 1][3]
            damp = np.exp(-2.0 * kz[j] * kz[j + 1] * sig**2)
            r = (kz[j] - kz[j + 1]) / (kz[j] + kz[j + 1]) * damp
            phase = np.exp(2j * kz[j + 1] * rows[j + 1][0]) if j + 1 < n - 1 else 1.0
            refl = (r + refl * phase) / (1 + r * refl * phase)
        out[k] = abs(refl) ** 2
    return out


def sample_rows(au: float, ni: float = 300.0) -> list[list[float]]:
    return [[0, 0, 0, 0], [ni, 9.4e-6, 0, 5.0], [au, 4.5e-6, 0, 4.0], [0, 2.07e-6, 0, 3.0]]
