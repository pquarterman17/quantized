"""Q resolution of a curve cut from a detector strip.

Which incidence angles one band holds. A ray that meets the sample at
``omega - eps`` leaves at a 2theta shifted by ``-eps``: the profile of the
ridge in 2theta IS the angular spread ``eps`` of the beam, one degree for one
degree, when it is read at fixed exit angle (calc/refl_map_offset.py; in a
strip of one sample angle the falling curve narrows it). A band counts whole
channels, so it holds that part of the beam: its standard deviation, less the
pixel box (a channel of width ``c`` adds ``c^2/12`` to the variance but not
to the incidence angle), is ``sigma_theta``; its mean moves the incidence
angle; and its share of the beam divides R (:func:`band_beam`).
``sigma_Q = (4 pi / lambda) cos(theta) sigma_theta``.

A fit smears with a Gaussian. For a Gaussian beam and a band holding it, the
saved dQ is within 1 % of the best such width (3 % when the beam is narrower
than half a channel). It is up to 5 % off for a band cut at two sigma, and
7 to 15 % for a flat-topped beam wider than a channel and a half: neither is a
Gaussian, and the saved value is then its standard deviation.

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

__all__ = [
    "band_beam",
    "beam_skew",
    "gauss_profile",
    "q_sigma",
    "sigma_theta_deg",
    "tophat_profile",
]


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


def _peak_only(m: F) -> F:
    """The profile's one peak: from its top outwards until it is under a thousandth of the top or
    rises again. What lies beyond is background that a straight line did not take out."""
    top = int(np.argmax(m))
    out = np.zeros_like(m)
    out[top] = m[top]
    for step in (-1, 1):
        j, last = top + step, float(m[top])
        while 0 <= j < m.size and 1e-3 * m[top] < m[j] <= 1.2 * last + 2e-3 * m[top]:
            out[j] = last = float(m[j])
            j += step
    return out


def beam_skew(x: F, m: F) -> float:
    """The third standardised moment of the beam profile: 0 for a symmetric beam. Shares under
    1 % of the top are left out: where noise alone decides them, so does the third moment."""
    m = _peak_only(m)
    m = np.where(m > 0.01 * np.max(m), m, 0.0)
    total = float(np.sum(m))
    d = x - float(np.sum(m * x)) / total
    var = float(np.sum(m * d**2)) / total
    return float(np.sum(m * d**3)) / total / var**1.5 if var > 0 else 0.0


def band_beam(
    x: F,
    m: F,
    half: float,
    pixel: float,
    gap: float = math.inf,
    win: float = 0.0,
    blur: float = 0.0,
) -> tuple[float, float, float]:
    """``(spread, mean, share)`` of the rays a band of half width ``half`` holds.

    ``(x, m)`` is the beam profile per channel (channel centres about the ridge, any level). The
    band counts whole channels, those whose centre lies within ``half``. ``share`` is their part
    of the beam (R is divided by it) less what the background windows (``gap`` beyond the band,
    ``win`` wide) take out of its tails, ``mean`` where their rays sit about the ridge (it moves the
    incidence angle) and ``spread`` their 1-sigma width (deg). The width of the whole profile is
    its channel variance less the pixel box and
    ``blur`` (deg^2, added by interpolation); what the band cuts off is read from the profile
    rebuilt inside each channel (a parabola that keeps the channel's content).
    """
    if not (m.size and float(np.max(m)) > 0):
        return float("nan"), 0.0, 1.0
    m = _peak_only(m)
    total = float(np.sum(m))
    sel = np.abs(x) <= half
    if not total > 0 or not float(np.sum(m[sel])) > 0:
        return float("nan"), 0.0, 1.0
    mid = float(np.sum(m * x)) / total
    whole = float(np.sum(m * (x - mid) ** 2)) / total - pixel**2 / 12.0 - blur
    left, right = np.r_[0.0, m[:-1]], np.r_[m[1:], 0.0]
    t = (np.arange(16) + 0.5) / 16.0 - 0.5
    part = (
        m[:, None]
        + 0.5 * (right - left)[:, None] * t
        + 0.5 * (right - 2.0 * m + left)[:, None] * (t**2 - 1.0 / 12.0)
    )
    part = np.maximum(part, 0.0)
    part *= (m / np.maximum(part.sum(axis=1), 1e-30))[:, None]
    at = x[:, None] + pixel * t

    def moments(rows: np.ndarray) -> tuple[float, float]:
        w = part[rows]
        mean = float(np.sum(w * at[rows]) / np.sum(w))
        return mean, float(np.sum(w * (at[rows] - mean) ** 2) / np.sum(w))

    mean_all, var_all = moments(np.ones(m.size, dtype=bool))
    mean_band, var_band = moments(sel)
    var = max(whole, 0.0) * var_band / max(var_all, 1e-30)
    flanks = [
        (float(np.mean(x[f])), float(np.mean(m[f])))
        for f in (
            (x < -half - gap) & (x >= -half - gap - win),
            (x > half + gap) & (x <= half + gap + win),
        )
        if f.any()
    ]
    under = np.zeros(int(sel.sum()))
    if len(flanks) == 2:
        under = np.interp(x[sel], [flanks[0][0], flanks[1][0]], [flanks[0][1], flanks[1][1]])
    elif flanks:
        under += flanks[0][1]
    share = min(float(np.sum(m[sel] - under)) / total, 1.0)
    return math.sqrt(var), mean_band - mean_all, share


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
