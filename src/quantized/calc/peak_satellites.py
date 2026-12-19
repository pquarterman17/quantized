"""Satellite screen: weak copies of a strong reflection made by other source lines.

Pure calc layer. A strong reflection at K-alpha1 ``2theta`` has the SAME lattice
plane diffract every other line of the beam: the K-beta line, the tungsten L lines
of a worn tube, the lambda/2 harmonic. Each lands where Bragg's law puts it for
THAT parent's d-spacing,

    sin(theta_sat) = sin(theta_parent) * lambda_sat / lambda_parent

(no fixed offset), and each is a small fraction of the parent. On a 2e6-count
substrate peak those fractions (0.1-0.25 %) are far above the noise and would be
listed as phases. The screen removes a candidate only when it sits on such a
position AND is no stronger than ``SATELLITE_MAX_RATIO`` of the parent; a candidate
stronger than any satellite could be is a reflection of its own and is kept (fail
closed). Every removal is returned with its reason.
"""

from __future__ import annotations

import math
from typing import Any

__all__ = ["SATELLITE_MAX_RATIO", "satellite_center", "screen_satellites"]

#: A satellite is at most this fraction of its parent's height. Measured on the
#: sweep: Cu K-beta of a filtered beam 0.17-0.25 %, W L-alpha 0.06-0.11 %, lambda/2
#: 0.04-2.2 % (the 63.75 -> 30.63 deg pair of the Rigaku GGG scan, the strongest
#: seen); 3 % clears that with margin and still keeps a genuine phase 6.7 % of its
#: neighbour (BT86 24.64 deg). An UNFILTERED tube's K-beta (~20 %) exceeds it by
#: design: that is a different beam, and the candidate stays listed.
SATELLITE_MAX_RATIO = 0.03
#: Position tolerance: this fraction of the parent's FWHM, at least 3 samples.
_POS_FWHM = 0.5


def satellite_center(c_parent: float, l_parent: float, l_sat: float) -> float:
    """2theta of the line ``l_sat`` off the plane that gives ``c_parent`` at ``l_parent``."""
    s = math.sin(math.radians(0.5 * c_parent)) * l_sat / l_parent
    if not 0.0 < s < 1.0:
        return float("nan")
    return 2.0 * math.degrees(math.asin(s))


def screen_satellites(
    peaks: list[dict[str, Any]],
    lines: list[tuple[str, float]],
    l_parent: float,
    dx: float,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split ``peaks`` into reflections and satellites of a taller kept peak.

    Walking from the tallest peak down; a satellite is never a parent. Returns
    ``(kept, rejected)``, ``rejected`` sorted by centre.
    """
    order = sorted(range(len(peaks)), key=lambda i: -float(peaks[i]["height"]))
    kept_idx: list[int] = []
    gone: set[int] = set()
    rejected: list[dict[str, Any]] = []
    for i in order:
        p = peaks[i]
        c, h = float(p["center"]), float(p["height"])
        hit: tuple[dict[str, Any], str] | None = None
        for j in kept_idx:
            a = peaks[j]
            ha = float(a["height"])
            if not ha > 0 or h > SATELLITE_MAX_RATIO * ha:
                continue
            tol = max(_POS_FWHM * float(a["fwhm"]), 3.0 * dx)
            for label, lam in lines:
                sc = satellite_center(float(a["center"]), l_parent, lam)
                if math.isfinite(sc) and abs(c - sc) <= tol:
                    hit = (a, label)
                    break
            if hit:
                break
        if hit is None:
            kept_idx.append(i)
            continue
        gone.add(i)
        a, label = hit
        pc = float(a["center"])
        rejected.append({
            "center": c, "fwhm": float(p["fwhm"]), "height": h, "kind": "satellite",
            "parentCenter": pc, "line": label,
            "reason": f"{label} of the peak at {pc:.3f}: "
                      f"{h / float(a['height']):.2%} of its height",
        })
    kept = [p for i, p in enumerate(peaks) if i not in gone]
    rejected.sort(key=lambda r: r["center"])
    return kept, rejected
