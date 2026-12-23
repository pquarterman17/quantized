"""Background under a detector-strip ridge, from windows beside it.

The channels of the two side windows give a diffuse-background RATE DENSITY
(cps per degree of 2theta); the background under the band is that density
summed over the band's channels, so a window of 30 channels serves a band of
12 and uneven channel widths are handled. Either one mean density, or a
straight line across the band (it needs both sides to be a line).

Counting statistics, not Gaussian ones: the mean is the total counts over the
total exposure (unbiased at zero or one count; a window with no counts has
the error of ONE count, never zero) and the line is a Pearson-weighted
least-squares fit iterated to its own expected counts (no downward bias from
weighting by the observed counts). Every channel has its own exposure
``t / attenuation`` and dead-time factors, so a mid-strip attenuator change
or a dead-time correction is exact. If the window is not as smooth as the
fit says (reduced chi-squared well above 1 with enough counts), the error is
scaled up by sqrt(chi2) and the result is flagged: a Yoneda wing or a peak
beside the ridge is reported, not hidden. Pure numpy.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from quantized.calc.refl_map_strips import F

__all__ = ["Background", "estimate_background"]


@dataclass
class Background:
    total: float  # background summed over the band, cps
    var: float  # its variance
    density: float  # mean density (cps/deg) in the windows
    slope: float  # cps/deg per deg (0 for the mean model)
    model: str  # "mean" or "line"
    chi2: float
    nu: int
    smooth: bool  # False: the windows are not smooth at the level their counts allow
    scale: float  # factor the error was multiplied by (>= 1)


def _mean(n: F, expo: F, w: F, phi: float, x_b: F, w_b: F) -> Background:
    """Total counts over total exposure (cps/deg) times the band width."""
    d_exp = float(np.sum(w * expo))
    tot = float(np.sum(n))
    dens = tot / d_exp
    var_d = max(tot, 1.0) * phi / d_exp**2
    wb = float(np.sum(w_b))
    mu_model = dens * w * expo
    chi2 = float(np.sum((n - mu_model) ** 2 / np.maximum(mu_model, 1.0)))
    return Background(dens * wb, var_d * wb**2, dens, 0.0, "mean", chi2, int(n.size) - 1, True, 1.0)


def _line(n: F, expo: F, w: F, x: F, phi: float, x_b: F, w_b: F) -> Background | None:
    a = np.column_stack([w * expo, w * expo * x])
    base = _mean(n, expo, w, phi, x_b, w_b)
    beta = np.array([base.density, 0.0])
    for _ in range(12):
        mu = np.maximum(a @ beta, 0.0)
        wt = 1.0 / np.maximum(mu, 0.5)
        m = a.T @ (a * wt[:, None])
        try:
            new = np.linalg.solve(m, a.T @ (wt * n))
        except np.linalg.LinAlgError:
            return None
        if np.allclose(new, beta, rtol=1e-9, atol=1e-12):
            beta = new
            break
        beta = new
    if np.any(beta[0] + beta[1] * np.concatenate([x, x_b]) < 0):
        return None  # a negative density somewhere: the line is not a possible background
    mu = np.maximum(a @ beta, 0.0)
    wt = 1.0 / np.maximum(mu, 0.5)
    cov = np.linalg.inv(a.T @ (a * wt[:, None])) * phi
    c = np.array([float(np.sum(w_b)), float(np.sum(w_b * x_b))])
    chi2 = float(np.sum((n - mu) ** 2 / np.maximum(mu, 1.0)))
    return Background(
        float(c @ beta),
        float(c @ cov @ c),
        float(beta[0]),
        float(beta[1]),
        "line",
        chi2,
        int(n.size) - 2,
        True,
        1.0,
    )


def estimate_background(
    n: F, expo: F, w: F, x: F, x_b: F, w_b: F, *, model: str, phi: float = 1.0
) -> Background:
    """Background under the band.

    ``n`` counts, ``expo`` exposure per channel (rate per count scale is ``1/expo``), ``w`` channel
    widths and ``x`` positions (deg from the ridge) of the WINDOW channels; ``x_b``/``w_b`` the
    band's.
    ``model`` is "mean" or "line"; a line needs windows on both sides of the band and falls back
    to the mean if it cannot be a possible background. ``phi`` multiplies the variance (dead time).
    """
    if n.size < 2:
        raise ValueError("a background needs at least two channels")
    bg: Background | None = None
    if (
        model == "line"
        and n.size >= 6
        and float(np.min(x)) < float(np.min(x_b))
        and (float(np.max(x)) > float(np.max(x_b)))
    ):
        bg = _line(n, expo, w, x, phi, x_b, w_b)
    if bg is None:
        bg = _mean(n, expo, w, phi, x_b, w_b)
    # Only judge smoothness where counts are high enough for chi-squared to mean something.
    if bg.nu >= 3 and float(np.sum(n)) >= 30.0:
        red = bg.chi2 / bg.nu
        limit = 1.0 + 3.0 * float(np.sqrt(2.0 / bg.nu))
        if red > limit:
            bg.smooth = False
            bg.scale = float(np.sqrt(red))
            bg.var *= red
    return bg
