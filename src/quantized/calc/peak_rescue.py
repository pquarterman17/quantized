"""Broad weak peaks on count data that the raw-sample prominence floor cannot see.

Pure calc layer. Every sample of a low-count pattern carries its own counting noise, so a
broad weak peak (Cu3Au (311): ~20 counts over a 13-count background, 17 samples wide) has
raw samples only 3-4 sigma above their neighbours and fails the 4-sigma prominence test
although the MEAN of its samples is far above the noise. ``rescue_broad`` takes the
candidates the detector dropped for prominence (3 sigma and up) and lists those whose mean
over 15 or 45 samples stands ``RESCUE_SNR`` sigma/sqrt(w) above the flanks and which sit at
the top of that mean (``smoothed_excess_snr``). It runs AFTER the screens, so a rescued peak
never moves the reference width the hump screen uses.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from .peak_noise import BROAD_SCALE, smoothed_excess_snr

__all__ = ["RESCUE_SNR", "rescue_broad"]

#: The mean over w samples must stand this many sigma/sqrt(w) above the flanks to be LISTED.
#: Cu3Au (311) is 16; the weak broad bumps of FeOOH are 12-14 and cannot be told from the
#: curvature of the baseline under a hump, so they are reported (from ``REPORT_SNR``), not listed.
RESCUE_SNR = 15.0
#: ... and this many to be reported in Not listed with the reason they were not listed.
REPORT_SNR = 8.0
#: ... and at least this fraction of the tallest listed peak: below it a broad weak bump is
#: indistinguishable from the curvature of a hump or of a strong peak's tail (nist_gonio
#: 70.9 deg at 0.02 % of the iron peak, 9 sigma and nothing more); Cu3Au (311) is 8 %.
MIN_REL_HEIGHT = 0.005
#: A rescued candidate is no nearer than this many FWHM to a listed peak (else it is
#: that peak's flank).
_NEAR_FWHM = 4.0


def rescue_broad(
    x: NDArray[np.float64], residual: NDArray[np.float64], sigma: NDArray[np.float64],
    dropped: list[dict[str, Any]], peaks: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """``(listed, reported)``: the dropped-for-prominence candidates that are broad, weak and
    significant, and the ones that are significant but not listed (with their reason)."""
    cand = [d for d in dropped if d["reason"].startswith("prominence") and d["snr"] >= 3.0]
    if not cand:
        return [], []
    idx = np.array([int(np.argmin(np.abs(x - d["center"]))) for d in cand], dtype=np.intp)
    z, scale = smoothed_excess_snr(residual, idx, sigma)
    out: list[dict[str, Any]] = []
    reported: list[dict[str, Any]] = []
    floor = MIN_REL_HEIGHT * max((float(p["height"]) for p in peaks), default=0.0)
    taken = [(float(p["center"]), float(p["fwhm"])) for p in peaks]
    for k in np.argsort(-z):
        if z[k] < REPORT_SNR or scale[k] < BROAD_SCALE:
            continue
        i, w = int(idx[k]), int(scale[k])
        m = np.convolve(np.pad(residual, w // 2, mode="edge"), np.ones(w) / w, mode="valid")
        h = float(m[i])
        half = h / 2.0
        lo, hi = i, i
        while lo > 0 and m[lo] > half:
            lo -= 1
        while hi < x.size - 1 and m[hi] > half:
            hi += 1
        fw = float(x[hi] - x[lo])
        c = float(x[i])
        if fw <= 0 or any(abs(c - tc) < _NEAR_FWHM * max(fw, tf) for tc, tf in taken):
            continue
        why = (
            f"below {MIN_REL_HEIGHT:.1%} of the tallest peak" if h < floor
            else f"below the {RESCUE_SNR:.0f} sigma a broad weak bump needs" if z[k] < RESCUE_SNR
            else ""
        )
        if why:
            reported.append({
                "center": c, "fwhm": fw, "height": h, "kind": "dropped",
                "reason": f"broad weak bump, {z[k]:.0f} sigma on its mean over "
                          f"{int(scale[k])} samples, not listed: {why}",
            })
            continue
        taken.append((c, fw))
        out.append({
            "center": c, "fwhm": fw, "height": h, "area": float("nan"), "xRange": [],
            "status": "auto", "bg": 0.0, "model": "", "eta": float("nan"), "prominence": h,
            "localSNR": float(z[k]),
        })
    return out, reported
