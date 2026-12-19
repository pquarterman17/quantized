"""Resolution screen: a weak candidate cannot be narrower than the instrument allows.

Pure calc layer. Every reflection of a pattern is at least as wide as the instrument's
resolution at that angle, so a WEAK candidate far narrower than the strongest peaks is not
a reflection: it is a noise spike, or the edge of a detector step (Rigaku GGG scan, 39.65 deg:
a 0.034 deg "peak" beside strong 0.07-0.09 deg lines, the top edge of an attenuator change
on a 0.8 deg wide substrate peak). Only candidates under ``WEAK_FRACTION`` of the tallest
peak are judged, against the NARROWEST of the ``_N_STRONG`` tallest peaks (so instrument
broadening growing with angle never makes a wide reference), and only with at least
``MIN_REFERENCE`` strong peaks to define the resolution (fail closed). Wider-than-expected
weak peaks are NOT screened here: size and strain broaden real reflections without bound.
Every removal is returned with its reason.
"""

from __future__ import annotations

from typing import Any

__all__ = ["MIN_REFERENCE", "NARROW_FRACTION", "WEAK_FRACTION", "screen_narrow"]

WEAK_FRACTION = 0.05
#: Narrower than this fraction of the narrowest strong peak is below the resolution limit.
NARROW_FRACTION = 0.5
MIN_REFERENCE = 3
_N_STRONG = 5


def screen_narrow(
    peaks: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split ``peaks`` into reflections and weak candidates below the resolution limit."""
    if len(peaks) <= MIN_REFERENCE:
        return list(peaks), []
    ranked = sorted(peaks, key=lambda p: -float(p["height"]))
    top = float(ranked[0]["height"])
    strong = [p for p in ranked[:_N_STRONG] if float(p["height"]) >= WEAK_FRACTION * top]
    if len(strong) < MIN_REFERENCE:
        return list(peaks), []
    limit = NARROW_FRACTION * min(float(p["fwhm"]) for p in strong)
    kept: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    for p in peaks:
        w, h = float(p["fwhm"]), float(p["height"])
        if h < WEAK_FRACTION * top and w < limit:
            rejected.append({
                "center": float(p["center"]), "fwhm": w, "height": h, "kind": "narrow",
                "reason": f"weak candidate {w:.3g} deg wide, under half the {limit * 2:.3g} deg "
                          "of the narrowest strong peak: below the instrument resolution "
                          "(noise spike or detector step)",
            })
        else:
            kept.append(p)
    return kept, rejected
