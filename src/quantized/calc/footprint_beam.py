"""Beam footprint (spill-over) for a finite sample, top-hat or Gaussian beam.

The fraction of the incident beam that strikes a sample of length ``L`` at
grazing angle theta. ``beam_width`` is the full width of a top-hat beam, or
the FWHM of a Gaussian one (both measured across the beam). Any length unit
works, only ``L / w`` enters.

    top-hat:  F = min(1, L sin(theta) / w)
    Gaussian: F = erf( L sin(theta) / (2 sqrt(2) sigma) ),  sigma = FWHM / 2.3548

The Gaussian fraction never reaches exactly 1; the correction divides by it.
Pure numpy/scipy; no web imports.
"""

from __future__ import annotations

import math
from typing import Any, Literal

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import erf

from quantized.calc.backgrounds import footprint_factor

Profile = Literal["tophat", "gaussian"]
XMode = Literal["theta", "two_theta", "q"]

_FWHM_PER_SIGMA = 2.0 * math.sqrt(2.0 * math.log(2.0))


def incidence_angle_deg(
    x: ArrayLike, mode: XMode, wavelength: float | None = None
) -> NDArray[np.float64]:
    """Incidence angle theta (deg) from theta, 2theta (deg) or Q (1/A).

    Q needs the wavelength (A): theta = asin(Q lambda / 4 pi).
    """
    xv = np.asarray(x, dtype=float).ravel()
    if mode == "theta":
        return xv
    if mode == "two_theta":
        return np.asarray(xv / 2.0, dtype=float)
    if mode == "q":
        if wavelength is None or not wavelength > 0:
            raise ValueError("a wavelength is needed to turn Q into an angle")
        s = np.clip(xv * wavelength / (4.0 * math.pi), -1.0, 1.0)
        return np.asarray(np.degrees(np.arcsin(s)), dtype=float)
    raise ValueError(f"unknown x mode {mode!r}")


def beam_fraction(
    theta_deg: ArrayLike,
    *,
    beam_width: float,
    sample_length: float,
    profile: Profile = "tophat",
) -> NDArray[np.float64]:
    """Illuminated fraction F(theta) in (0, 1]; points with sin(theta) <= 0 get 1."""
    if profile == "tophat":
        return footprint_factor(theta_deg, beam_width=beam_width, sample_length=sample_length)
    if profile != "gaussian":
        raise ValueError(f"unknown beam profile {profile!r}")
    if beam_width <= 0 or sample_length <= 0:
        raise ValueError("beam width and sample length must be positive")
    th = np.asarray(theta_deg, dtype=float).ravel()
    s = np.sin(np.radians(th))
    sigma = beam_width / _FWHM_PER_SIGMA
    frac = erf(sample_length * s / (2.0 * math.sqrt(2.0) * sigma))
    out = np.where(s <= 0, 1.0, np.maximum(frac, 1e-12))
    return np.asarray(out, dtype=float)


def reflected_footprint(
    theta_deg: ArrayLike,
    net: ArrayLike,
    sigma_deg: float,
    *,
    beam_width: float,
    sample_length: float,
    profile: Profile = "tophat",
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """``(footprint, relative uncertainty)`` of a REFLECTED strip, beam of spread ``sigma_deg``.

    A strip measures the beam average of ``R F``, a fit computes the beam average of ``R``: the
    divisor is the average of ``F`` weighted by ``R``. On a falling curve that favours the rays at
    low angle, so ``F`` at the mean angle is too large (the point comes out low). The weight is
    taken from the measured curve's own local slope ``k = d ln R / d theta``, which moves the
    beam's mean by ``sigma^2 k``. The uncertainty is half of what the slopes to the left and to
    the right disagree by: nothing on a smooth curve, a fraction of a percent at a kink such as
    the critical edge.
    """
    th = np.asarray(theta_deg, dtype=float).ravel()
    kw: dict[str, Any] = {"beam_width": beam_width, "sample_length": sample_length}
    plain = beam_fraction(th, profile=profile, **kw)
    r = np.asarray(net, dtype=float).ravel() / plain
    ok = r > 0
    x, first = np.unique(th[ok], return_index=True)
    if not sigma_deg > 0 or x.size < 3:
        return plain, np.zeros(th.size)
    y = np.log(r[ok][first])
    step = np.diff(y) / np.diff(x)
    slopes = (np.gradient(y, x), np.r_[step[0], step], np.r_[step, step[-1]])
    nodes, weights = np.polynomial.hermite_e.hermegauss(9)

    def seen(slope: NDArray[np.float64]) -> NDArray[np.float64]:
        shift = np.clip(sigma_deg**2 * np.interp(th, x, slope), -sigma_deg, sigma_deg)
        at = np.maximum(th[:, None] + shift[:, None] + sigma_deg * nodes[None, :], 1e-6)
        part = beam_fraction(at, profile=profile, **kw).reshape(at.shape)
        return np.asarray(part @ (weights / weights.sum()), dtype=float)

    mid, left, right = (seen(k) for k in slopes)
    return mid, 0.5 * np.maximum(np.abs(left - mid), np.abs(right - mid)) / mid
