"""Q resolution of a curve cut from a detector strip.

Which incidence angles one band holds. A ray that meets the sample at
``omega - eps`` leaves at a 2theta shifted by ``-eps``: the ridge profile in
2theta IS the angular spread ``eps`` of the beam, one degree for one degree.
Integrating the channels of a band keeps the part of that spread inside the
band, so the angular spread of the curve is the standard deviation of the
ridge profile TRUNCATED to the band, less the pixel box (a channel of width
``c`` adds ``c^2/12`` to the variance but not to the incidence angle).
``sigma_Q = (4 pi / lambda) cos(theta) sigma_theta``.

Where the profile comes from, in order of trust: the pooled ridge of the
map itself (measured, includes every optic); a Gaussian spread the user
gives; the divergence slit's geometric opening if the file states it
(top-hat). A measured ridge also contains any sample curvature or mosaic, so
it is an upper bound on the instrument resolution. The wavelength spread is
NOT included. Pure numpy.
"""

from __future__ import annotations

import math

import numpy as np

from quantized.calc.refl_map_strips import F

__all__ = ["gauss_profile", "q_sigma", "sigma_theta_deg", "tophat_profile"]


def _grid(half: float, step: float) -> F:
    n = int(math.ceil(half / step))
    return np.asarray(np.arange(-n, n + 1) * step, dtype=float)


def _with_pixel(x: F, p: F, pixel: float) -> F:
    """The profile as a detector sees it: smeared by one channel (a box)."""
    step = float(x[1] - x[0])
    k = max(int(round(pixel / step)), 1)
    return np.asarray(np.convolve(p, np.ones(k) / k, mode="same"), dtype=float)


def gauss_profile(sigma_deg: float, pixel: float, step: float) -> tuple[F, F]:
    x = _grid(max(6.0 * sigma_deg, 2.0 * pixel), step)
    p = np.exp(-0.5 * (x / max(sigma_deg, 1e-9)) ** 2)
    p = _with_pixel(x, p, pixel)
    return x, np.asarray(p / (np.sum(p) * step), dtype=float)


def tophat_profile(width_deg: float, pixel: float, step: float) -> tuple[F, F]:
    x = _grid(width_deg + 2.0 * pixel, step)
    p = (np.abs(x) <= 0.5 * width_deg).astype(float)
    p = _with_pixel(x, p, pixel)
    return x, np.asarray(p / (np.sum(p) * step), dtype=float)


def sigma_theta_deg(x: F, p: F, band_half: float, pixel: float) -> float:
    """Spread of the incidence angle (deg, 1 sigma) of a band of half width ``band_half``."""
    sel = np.abs(x) <= band_half
    w = np.maximum(p[sel], 0.0)
    if not float(np.sum(w)) > 0:
        return float("nan")
    xs = x[sel]
    mean = float(np.sum(w * xs) / np.sum(w))
    var = float(np.sum(w * (xs - mean) ** 2) / np.sum(w))
    return math.sqrt(max(var - pixel**2 / 12.0, 0.0))


def q_sigma(theta_deg: F, sigma_theta: float | F, wavelength: float) -> F:
    """1-sigma Q resolution (1/A) at incidence angles ``theta_deg``."""
    return np.asarray(
        4.0 * math.pi / wavelength * np.cos(np.radians(theta_deg)) * np.radians(sigma_theta),
        dtype=float,
    )
