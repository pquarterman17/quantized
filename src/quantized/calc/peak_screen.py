"""Post-detection screens for powder-XRD candidates (pure calc layer).

``screen_broad`` removes candidates far wider than the pattern's own peaks:
the low-angle hump (air scatter, direct-beam tail, amorphous holder) is
background, not a reflection. ``screen_pedestal`` removes the noise spikes a
baseline leaves riding on such a hump: a candidate that stands out of the
residual only because the residual itself is raised there. The width rule is
relative -- a robust median of the candidates' widths -- so it follows the
instrument and the sample instead of a constant tuned to one file, and it
fails closed: with too few candidates to define "typical", nothing is removed.
Every removal is returned with its reason; nothing is hidden.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "BROAD_WIDTH_FACTOR",
    "MIN_REFERENCE_PEAKS",
    "PEDESTAL_SNR",
    "screen_broad",
    "screen_pedestal",
]

#: A candidate wider than this multiple of the typical (median) candidate width
#: is treated as background. Resolution broadening, strain and size effects
#: move real reflections by well under 2x across a pattern; an unresolved pair
#: reads ~1.5-2x; the hump is 5x and more.
BROAD_WIDTH_FACTOR = 2.5
#: Fewer candidates than this cannot define a typical width: screen nothing.
MIN_REFERENCE_PEAKS = 4


def screen_broad(
    peaks: list[dict[str, Any]], *, factor: float = BROAD_WIDTH_FACTOR
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split ``peaks`` into reflections and broad background candidates.

    The reference is the median FWHM of the candidates that are not themselves
    over the limit, iterated to a fixed point (a few broad ones cannot drag
    the median up and shelter each other). Returns ``(kept, rejected)``.
    """
    if len(peaks) < MIN_REFERENCE_PEAKS:
        return list(peaks), []
    widths = np.array([float(p["fwhm"]) for p in peaks])
    ok = np.isfinite(widths) & (widths > 0)
    if int(ok.sum()) < MIN_REFERENCE_PEAKS:
        return list(peaks), []
    member = ok.copy()
    typical = float(np.median(widths[member]))
    for _ in range(5):
        member = ok & (widths <= factor * typical)
        if int(member.sum()) < MIN_REFERENCE_PEAKS:
            return list(peaks), []
        new = float(np.median(widths[member]))
        if math.isclose(new, typical, rel_tol=1e-9):
            break
        typical = new
    kept: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    for p, w, in_ok in zip(peaks, widths, ok, strict=True):
        if in_ok and w > factor * typical:
            rejected.append({
                "center": float(p["center"]), "fwhm": float(w), "height": float(p["height"]),
                "kind": "broad",
                "reason": f"treated as background: width {w:.2g} deg is {w / typical:.1f}x "
                          f"the typical {typical:.2g} deg",
            })
        else:
            kept.append(p)
    return kept, rejected


#: A candidate must rise this many (smoothed-noise) sigma above the residual
#: AROUND it, not just above the baseline, to count as a peak.
PEDESTAL_SNR = 5.0
#: The surroundings are the annulus from this many to ``_RING_OUT`` FWHM.
_RING_IN, _RING_OUT = 4.0, 12.0
_MIN_RING_PTS = 8


def screen_pedestal(
    x: NDArray[np.float64], residual: NDArray[np.float64], sigma: NDArray[np.float64],
    peaks: list[dict[str, Any]], smooth_pts: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split ``peaks`` into reflections and spikes riding on a broad feature.

    For each candidate the pedestal is the median ``residual`` in the rings
    4-12 FWHM either side (the LOWER of the two sides, so a strong neighbour
    on one side cannot hide a real peak; one side suffices at a data edge).
    The candidate must stand ``PEDESTAL_SNR`` x ``sigma / sqrt(smooth_pts)``
    above it. On a flat or well-subtracted baseline the pedestal is ~0 and
    nothing changes; on a hump the baseline only partly follows, a noise
    maximum on its top rises by nothing relative to the surroundings.
    """
    w = max(3, int(smooth_pts) | 1)
    kept: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    smooth = np.convolve(np.pad(residual, w // 2, mode="edge"), np.ones(w) / w, mode="valid")
    for p in peaks:
        c, f = float(p["center"]), max(float(p["fwhm"]), 1e-9)
        near = np.abs(x - c)
        sides = []
        for sign in (-1.0, 1.0):
            d = sign * (x - c)
            ring = (d >= _RING_IN * f) & (d <= _RING_OUT * f)
            if int(ring.sum()) >= _MIN_RING_PTS:
                sides.append(float(np.median(residual[ring])))
        i = int(np.argmin(near))
        top = float(np.max(smooth[max(0, i - w // 2) : i + w // 2 + 1]))
        pedestal = max(0.0, min(sides)) if sides else 0.0
        need = PEDESTAL_SNR * float(sigma[i]) / math.sqrt(w)
        if top - pedestal >= need:
            kept.append(p)
            continue
        rejected.append({
            "center": c, "fwhm": float(p["fwhm"]), "height": float(p["height"]),
            "kind": "pedestal",
            "reason": f"treated as background: sits on a broad feature, rising only "
                      f"{max(top - pedestal, 0.0):.2g} above its surroundings",
        })
    return kept, rejected
