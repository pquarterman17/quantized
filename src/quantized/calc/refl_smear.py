r"""Resolution smearing the way refl1d does it by default, for comparing with refl1d.

Pure calc layer. The ordinary smearing of this app (``calc.reflectivity.gaussian_smear``)
evaluates the model on a fine grid around every data point. refl1d computes the model only at
the data points, joins them by straight lines, and integrates those lines against the Gaussian
of each point (with the area outside the data left out of the average). The two differ where
the curve bends between data points, by a fraction of an error bar on most points.

:func:`smear_linear` is that second way, as an exact integral of the piecewise-linear curve
against a Gaussian truncated at ``exp(-6.9)`` of its height, like refl1d's own. It is offered
only as a request option for comparing with refl1d; nothing in the app uses it unasked.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import ndtr

__all__ = ["CHUNK_CELLS", "smear_linear"]

#: Gaussian cut-off: where its height has fallen to exp(-6.9078) (refl1d's limit), in sigmas.
_CUT = math.sqrt(2.0 * 6.90775527898213703123)
#: Most (output point x segment) cells held at once.
CHUNK_CELLS = 2_000_000
_INV_SQRT_2PI = 1.0 / math.sqrt(2.0 * math.pi)


def smear_linear(nodes: ArrayLike, y: ArrayLike, centres: ArrayLike, sigma: ArrayLike
                 ) -> NDArray[np.float64]:
    """The straight-line curve through ``(nodes, y)`` averaged over a Gaussian at each centre.

    ``nodes`` are strictly increasing; ``y`` has them on its last axis (any number of rows);
    ``centres`` and ``sigma`` (>= 0) are one per output point. A point of width 0 reads the
    curve at its centre. Returns ``y``'s leading shape followed by the centres."""
    x = np.asarray(nodes, dtype=float)
    ya = np.asarray(y, dtype=float)
    c = np.asarray(centres, dtype=float).ravel()
    s = np.broadcast_to(np.asarray(sigma, dtype=float), c.shape)
    if x.size < 2 or np.any(np.diff(x) <= 0):
        raise ValueError("the curve needs at least two increasing points to be smeared")
    lead = ya.shape[:-1]
    rows = ya.reshape(-1, x.size)
    out = np.empty((rows.shape[0], c.size))
    for r in range(rows.shape[0]):
        out[r] = np.interp(c, x, rows[r])  # width 0, and the fallback below
    wide = np.flatnonzero(s > 0)
    step = max(1, CHUNK_CELLS // max(1, x.size - 1))
    for lo in range(0, wide.size, step):
        idx = wide[lo:lo + step]
        a, b, ok = _weights(x, c[idx], s[idx])
        keep = ok > 0
        for r in range(rows.shape[0]):
            num = a @ rows[r, :-1] + b @ rows[r, 1:]
            out[r, idx[keep]] = num[keep] / ok[keep]
    return np.asarray(out.reshape(*lead, c.size), dtype=float)


def _weights(x: NDArray[np.float64], c: NDArray[np.float64], s: NDArray[np.float64]
             ) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    """Weights of each segment's two end values, and the area of the truncated Gaussian."""
    n = x.size
    lim = s * _CUT
    first = np.maximum(np.searchsorted(x, c - lim, side="right") - 1, 0)
    last = np.minimum(np.searchsorted(x, c + lim, side="left"), n - 1)
    seg = np.arange(n - 1)[None, :]
    used = (seg >= first[:, None]) & (seg < last[:, None])
    x0, x1 = x[:-1][None, :], x[1:][None, :]
    za, zb = (x0 - c[:, None]) / s[:, None], (x1 - c[:, None]) / s[:, None]
    dphi = ndtr(zb) - ndtr(za)
    dpdf = _INV_SQRT_2PI * (np.exp(-0.5 * za**2) - np.exp(-0.5 * zb**2))
    h = x1 - x0
    t = (c[:, None] - x0) / h
    d = s[:, None] / h * dpdf
    a = np.where(used, (1.0 - t) * dphi - d, 0.0)
    b = np.where(used, t * dphi + d, 0.0)
    area = np.where(used, dphi, 0.0).sum(axis=1)
    return a, b, area
