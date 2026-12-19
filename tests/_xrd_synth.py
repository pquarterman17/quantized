"""Synthetic powder-XRD patterns with known truth (counts-per-second scale).

A falling exponential background (the low-angle direct-beam / air scatter
tail), pseudo-Voigt Kalpha1 peaks (+ their Bragg-law Kalpha2 copies at half
height), an optional broad hump and Poisson counting noise. ``SCALE`` counts
per cps unit makes sigma(16 cps) ~ 1.5, the noise of the La2NiO4 scan.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.peak_ka2 import Ka2Spec, ka2_center

CU = Ka2Spec(1.540598, 1.544426, 0.5)
SCALE = 7.1


def _pv(x: np.ndarray, c: float, fw: float, eta: float = 0.6) -> np.ndarray:
    u = (x - c) / fw
    return eta / (1 + 4 * u * u) + (1 - eta) * np.exp(-4 * np.log(2) * u * u)


def pattern(
    peaks: list[tuple[float, float, float]], *, ka2: bool = True, hump=None,
    bg=(15.0, 60.0, 18.0), seed: int = 0, scale: float = SCALE,
    x0: float = 5.0, x1: float = 90.0, dx: float = 0.013,
) -> tuple[np.ndarray, np.ndarray]:
    """``peaks``: (Ka1 centre, FWHM, height) in cps. Returns (x, y)."""
    x = np.arange(x0, x1, dx)
    lam = bg[0] + bg[1] * np.exp(-(x - x0) / bg[2])
    for c, fw, h in peaks:
        lam = lam + h * _pv(x, c, fw)
        if ka2:
            lam = lam + CU.ratio * h * _pv(x, ka2_center(c, CU), fw)
    if hump:
        hc, hfw, ha = hump
        lam = lam + ha * np.exp(-4 * np.log(2) * ((x - hc) / hfw) ** 2)
    return x, np.random.default_rng(seed).poisson(lam * scale) / scale


def fwhm_at(c: float) -> float:
    return 0.10 + 0.0020 * (c - 20)


BASE = [(c, fwhm_at(c), h) for c, h in zip(
    (24, 28, 31.4, 32.8, 43, 47, 53.5, 57.6, 65.4, 76, 85),
    (150, 60, 400, 250, 120, 160, 25, 110, 45, 30, 20), strict=True)]
