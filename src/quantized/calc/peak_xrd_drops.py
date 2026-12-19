"""Candidates the XRD detector's filters removed, reported instead of lost.

Pure calc layer. ``find_peaks_robust`` can hand back every local maximum a filter
dropped (its ``dropped`` list). A maximum far above the noise that nonetheless
leaves the list is exactly what a user must be told about -- "the 22.5 deg peak
is missing" is a search failure, "the 22.5 deg candidate was not listed because
its width was 0.004 deg" is a decision they can overrule -- so those are
returned as ``kind="dropped"`` entries of the Not-listed list.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from .peak_ka2 import Ka2Spec, screen_ka2
from .peak_satellites import screen_satellites

__all__ = ["BUMP_CONTRAST", "DROP_REPORT_SNR", "bump_contrast", "report_dropped"]

#: A dropped candidate standing this many local sigma above its surroundings is
#: reported (never silent).
#: At 8 sigma a noise maximum is a ~1e-15 event; below it the filters' own
#: statistics decide and the list would fill with noise.
DROP_REPORT_SNR = 8.0
#: A dropped maximum within this many FWHM of a listed or already-rejected peak
#: is that peak's own top or flank, not a separate candidate.
_SAME_PEAK_FWHM = 0.75
#: A satellite is a bump with the parent's profile, so the data at its centre stand above the
#: chord between the points one parent-FWHM either side by about 0.8 (Lorentzian) to 0.94
#: (Gaussian) of its height. A candidate that clears at most this fraction of the height it
#: is credited with is a bend in a flank or a plateau shoulder, which a satellite label would
#: misdescribe (a smooth detector rise at 39.47 deg was "W L-alpha1 of the 41.2 peak" at 1.9 %).
BUMP_CONTRAST = 0.5


def report_dropped(
    dropped: list[dict[str, Any]],
    peaks: list[dict[str, Any]],
    rejected: list[dict[str, Any]],
    *,
    snr: float = DROP_REPORT_SNR,
    ka2: Ka2Spec | None = None,
    lines: list[tuple[str, float]] | None = None,
    wavelength: float | None = None,
    dx: float = 0.0,
    profile: tuple[NDArray[np.float64], NDArray[np.float64]] | None = None,
) -> list[dict[str, Any]]:
    """``kind="dropped"`` entries for the dropped candidates worth showing.

    ``profile`` is ``(x, y - background)``: with it a satellite explanation is given only
    to a candidate that is a bump of the data (``bump_contrast``).

    Each carries ``snr``: its prominence over the detector's own noise at that
    position (Poisson-scaled and floored at the scatter measured there).
    """
    known = [(float(p["center"]), float(p["fwhm"])) for p in (*peaks, *rejected)]
    out: list[dict[str, Any]] = []
    for d in dropped:
        if d["reason"].startswith("within "):
            continue  # a neighbour inside the minimum separation is the same peak
        c = float(d["center"])
        z = float(d["snr"])
        if z < snr:
            continue
        if any(abs(c - kc) <= _SAME_PEAK_FWHM * max(kf, 1e-9) for kc, kf in known):
            continue
        entry = {
            "center": c, "fwhm": float("nan"), "height": float(d["height"]), "kind": "dropped",
            "reason": f"candidate {z:.0f} sigma above its surroundings, not listed: {d['reason']}",
        }
        out.append(_explain(entry, peaks, ka2, lines or [], wavelength, dx, profile))
        known.append((c, 0.0))
    return out



def _explain(
    entry: dict[str, Any], peaks: list[dict[str, Any]], ka2: Ka2Spec | None,
    lines: list[tuple[str, float]], wavelength: float | None, dx: float,
    profile: tuple[NDArray[np.float64], NDArray[np.float64]] | None = None,
) -> dict[str, Any]:
    """A dropped candidate where a listed peak's K-alpha2 copy or satellite must be gets
    that reason instead of "a bend in a flank": a K-alpha2 shoulder has no bump of its
    own, so the filters drop it, but "Kα2 copy of the peak at 47.076" is the honest account.
    The same screens as for listed peaks, with the listed peaks as the parents."""
    probe = {"center": entry["center"], "fwhm": float("nan"), "height": entry["height"]}
    hits: list[dict[str, Any]] = []
    if ka2 is not None:
        hits += screen_ka2([*peaks, probe], ka2, dx)[1]
    if wavelength is not None:
        # an absorption edge leaves a step, not a bump: never the explanation of one
        lines = [ln for ln in lines if "edge" not in ln[0]]
        hits += screen_satellites([*peaks, probe], lines, wavelength, dx)[1]
    for r in hits:
        if r["center"] != probe["center"]:
            continue
        if r["kind"] == "satellite" and profile is not None:
            parent = next(p for p in peaks if float(p["center"]) == r["parentCenter"])
            if bump_contrast(*profile, probe["center"], float(parent["fwhm"])) < (
                BUMP_CONTRAST * probe["height"]
            ):
                return entry  # not a bump: the detector's own reason stands
        return {**entry, "kind": r["kind"], "reason": r["reason"],
                "parentCenter": r["parentCenter"]}
    return entry


def bump_contrast(x: NDArray[np.float64], r: NDArray[np.float64], c: float, w: float) -> float:
    """How far the data at ``c`` stand above the chord of the points ``w`` either side."""
    if not (np.isfinite(w) and w > 0 and x.size > 2):
        return float("inf")  # nothing to judge by: do not withhold the explanation
    lo, mid, hi = (float(np.interp(v, x, r)) for v in (c - w, c, c + w))
    return mid - 0.5 * (lo + hi)
