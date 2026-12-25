"""Small-angle scattering form factors: sphere, spherical shell, cylinder.

Pure calc layer. Conventions follow SasView: Q in 1/Å, lengths in Å, scattering
length densities (SLD) in 1e-6 1/Å², intensity in 1/cm::

    I(Q) = scale * <|sum_k  drho_k V_k f_k(Q)|^2> / V_total * 1e-4 + background

``scale`` is the volume fraction of the particles (dilute, no structure factor),
``drho`` the contrast against the solvent. The factor 1e-4 turns
``(1e-6 1/Å²)² Å³`` into 1/cm. These models are NOT smeared by instrument
resolution.

* ``sphere``       uniform sphere, optional Gaussian spread of the radius
* ``shell``        core plus shell of thickness ``t`` (hollow when the core contrast is 0)
* ``cylinder``     uniform cylinder (radius, length), averaged over all orientations
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import j1

__all__ = ["cylinder_intensity", "shell_intensity", "sphere_intensity", "sphere_amplitude"]

F64 = NDArray[np.float64]
_UNITS = 1e-4  # (1e-6 1/A^2)^2 * A^3  ->  1/cm
_PHASE_PER_PANEL = 60.0  # max q * (radius range) one 61-node panel integrates
_MAX_PANELS = 100  # q * range up to 6000; bounds the cost of a stray trial radius


def sphere_amplitude(x: ArrayLike) -> F64:
    """``3 (sin x - x cos x) / x^3``: the normalised sphere amplitude (1 at x = 0)."""
    xa = np.asarray(x, dtype=float)
    out = np.ones_like(xa)
    big = np.abs(xa) > 1e-3
    xb = xa[big]
    out[big] = 3.0 * (np.sin(xb) - xb * np.cos(xb)) / xb**3
    xs = xa[~big]
    out[~big] = 1.0 - xs**2 / 10.0
    return out


def _vol_sphere(r: ArrayLike) -> F64:
    return np.asarray(4.0 / 3.0 * math.pi * np.asarray(r, dtype=float) ** 3, dtype=float)


def sphere_intensity(
    q: ArrayLike,
    scale: float,
    radius: float,
    contrast: float,
    pd: float = 0.0,
    background: float = 0.0,
) -> F64:
    """Uniform sphere; ``pd`` is the relative width (sigma / R) of a Gaussian radius spread (0 =
    one size)."""
    qa = np.asarray(q, dtype=float)
    if radius <= 0 or pd < 0:
        return np.full(qa.shape, np.nan)
    if pd == 0:
        v = float(_vol_sphere(radius))
        return np.asarray(
            scale * _UNITS * contrast**2 * v * sphere_amplitude(qa * radius) ** 2 + background,
            dtype=float,
        )
    # number-weighted Gaussian in R, 3 sigma either side (R > 0). Gauss-Legendre with 61 nodes per
    # panel: |F|^2 oscillates in R with period pi/q, and one panel resolves q * (hi - lo) up to ~60
    # (at 120 it was wrong by 11%), so wider ranges are split.
    lo, hi = max(radius * (1 - 3 * pd), radius * 1e-3), radius * (1 + 3 * pd)
    flat = qa.ravel()
    finite = np.abs(flat[np.isfinite(flat)])
    span = float(finite.max()) * (hi - lo) if finite.size else 0.0
    panels = int(min(max(math.ceil(span / _PHASE_PER_PANEL), 1), _MAX_PANELS))
    t, wt = np.polynomial.legendre.leggauss(61)
    edges = np.linspace(lo, hi, panels + 1)
    ends = list(zip(edges[:-1], edges[1:], strict=True))
    rr = np.concatenate([0.5 * (b - a) * t + 0.5 * (b + a) for a, b in ends])
    gl = np.concatenate([0.5 * (b - a) * wt for a, b in ends])
    w = gl * np.exp(-0.5 * ((rr - radius) / (pd * radius)) ** 2)
    vols = _vol_sphere(rr)
    num = np.empty(flat.shape)
    chunk = max(1, int(4e6 // rr.size))
    for start in range(0, flat.size, chunk):
        amp = sphere_amplitude(flat[start : start + chunk, None] * rr)
        num[start : start + chunk] = (w * vols**2 * amp**2).sum(axis=1)
    den = float((w * vols).sum())
    res = scale * _UNITS * contrast**2 * num / den + background
    return np.asarray(res.reshape(qa.shape), dtype=float)


def shell_intensity(
    q: ArrayLike,
    scale: float,
    radius: float,
    thickness: float,
    contrast_core: float,
    contrast_shell: float,
    background: float = 0.0,
) -> F64:
    """Core of radius ``radius`` and a shell of ``thickness``; contrasts are against the solvent."""
    qa = np.asarray(q, dtype=float)
    if radius < 0 or thickness <= 0:
        return np.full(qa.shape, np.nan)
    rt = radius + thickness
    vc, vt = float(_vol_sphere(radius)), float(_vol_sphere(rt))
    amp = contrast_core * vc * sphere_amplitude(qa * radius) + contrast_shell * (
        vt * sphere_amplitude(qa * rt) - vc * sphere_amplitude(qa * radius)
    )
    return np.asarray(scale * _UNITS * amp**2 / vt + background, dtype=float)


def cylinder_intensity(
    q: ArrayLike,
    scale: float,
    radius: float,
    length: float,
    contrast: float,
    background: float = 0.0,
) -> F64:
    """Uniform cylinder averaged over all orientations (``u = cos(angle to the axis)``,
    midpoint-free Gauss-Legendre in u)."""
    qa = np.asarray(q, dtype=float)
    if radius <= 0 or length <= 0:
        return np.full(qa.shape, np.nan)
    v = math.pi * radius**2 * length
    flat = np.abs(qa.ravel())  # I(-q) = I(q); the small-argument guards below assume q >= 0
    qmax = float(np.max(flat)) if flat.size else 0.0
    n = int(min(max(60, 1.3 * qmax * (length + radius) + 60), 3000))
    t, wt = np.polynomial.legendre.leggauss(n)
    u = 0.5 * (t + 1.0)  # [0, 1]
    w = 0.5 * wt
    s = np.sqrt(np.maximum(1.0 - u * u, 0.0))
    out = np.empty(flat.shape)
    chunk = max(1, int(4e6 // n))
    for a in range(0, flat.size, chunk):
        qq = flat[a : a + chunk, None]
        xr = qq * radius * s[None, :]
        xl = qq * length * u[None, :] / 2.0
        with np.errstate(divide="ignore", invalid="ignore"):
            rad = np.where(xr > 1e-8, 2.0 * j1(xr) / xr, 1.0)
            ax = np.where(xl > 1e-8, np.sin(xl) / xl, 1.0)
        out[a : a + chunk] = (w[None, :] * (rad * ax) ** 2).sum(axis=1)
    res = scale * _UNITS * contrast**2 * v * out + background
    return np.asarray(res.reshape(qa.shape), dtype=float)
