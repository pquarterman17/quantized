"""Critical edge of a reflectivity curve and the refraction correction for the FFT.

Inside the film the wave vector is sqrt(Q^2 - Qc^2), not Q, so fringes are
equally spaced in sqrt(Q^2 - Qc^2) and an FFT against Q reads a thickness 5 to
8 % high when the range starts near the critical edge. Above the edge the
correction is ``x = sqrt(Q^2 - Qc^2)`` with R rescaled by ``(Q / x)^4`` (so the
Q^4 normalisation still uses Q).

Qc is estimated from the data only when a total-reflection plateau is really
there: a flat run of the 5 lowest-Q points at the lowest Q, then a drop through half
the plateau that carries on falling (to under a tenth within 2.5 Qc). Otherwise
no edge is claimed and nothing is corrected. For a sharp edge R falls through
half its plateau within a few percent of Qc.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["apply", "estimate_critical_q", "keep_mask"]

_FloatArray = NDArray[np.float64]
MIN_PLATEAU = 5
FLAT_RATIO = 1.35  # the lowest-Q points of a plateau vary less than this (a Q^-4 decay does not)
EDGE_MARGIN = 1.05  # points within 5 % of Qc are dropped: sqrt(Q^2 - Qc^2) is not usable there


def estimate_critical_q(q: _FloatArray, r: _FloatArray) -> tuple[float | None, str]:
    """(Qc in 1/Angstrom or None, a plain sentence saying what was found)."""
    ok = np.isfinite(q) & np.isfinite(r) & (r > 0)
    order = np.argsort(q[ok], kind="stable")
    qs, rs = q[ok][order], r[ok][order]
    n = qs.size
    if n < 12:
        return None, "too few points to find a critical edge"
    k = MIN_PLATEAU
    plateau = float(np.median(rs[:k]))
    if not (float(np.max(rs[:k]) / np.min(rs[:k])) < FLAT_RATIO):
        return None, "no total-reflection plateau at the lowest Q (the first points are not flat)"
    sm = rs.copy()
    sm[1:-1] = np.median(np.stack([rs[:-2], rs[1:-1], rs[2:]]), axis=0)
    below = np.nonzero(sm[k:] < 0.5 * plateau)[0]
    if below.size == 0:
        return None, "R never falls below half its low-Q plateau: no critical edge in range"
    j = k + int(below[0])
    tail = sm[j : j + 3]
    if np.any(tail >= 0.5 * plateau):
        return None, "the drop below the plateau is not sustained: no clear critical edge"
    # Linear interpolation of Q at half height between the last point above and the first below
    a, b = float(sm[j - 1]), float(sm[j])
    qc = (
        float(qs[j - 1] + (qs[j] - qs[j - 1]) * (a - 0.5 * plateau) / (a - b))
        if a > b
        else float(qs[j])
    )
    window = (qs > qc) & (qs <= 2.5 * qc)
    if not np.any(window) or float(np.min(sm[window])) > 0.1 * plateau:
        return None, "R does not keep falling past the edge: no clear critical edge"
    return qc, f"the plateau (R about {plateau:.3g}) ends at Q = {qc:.4f} 1/Angstrom"


def keep_mask(q: _FloatArray, qc: float) -> NDArray[np.bool_]:
    return np.asarray(q > EDGE_MARGIN * qc, dtype=bool)


def apply(q: _FloatArray, r: _FloatArray, qc: float) -> tuple[_FloatArray, _FloatArray]:
    m = keep_mask(q, qc)
    x = np.sqrt(q[m] ** 2 - qc**2)
    return np.asarray(x, dtype=float), np.asarray(r[m] * (q[m] / x) ** 4, dtype=float)
