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

__all__ = ["DROP_REPORT_SNR", "report_dropped"]

#: A dropped candidate standing this many local sigma above its surroundings is
#: reported (never silent).
#: At 8 sigma a noise maximum is a ~1e-15 event; below it the filters' own
#: statistics decide and the list would fill with noise.
DROP_REPORT_SNR = 8.0
#: A dropped maximum within this many FWHM of a listed or already-rejected peak
#: is that peak's own top or flank, not a separate candidate.
_SAME_PEAK_FWHM = 0.75


def report_dropped(
    dropped: list[dict[str, Any]],
    peaks: list[dict[str, Any]],
    rejected: list[dict[str, Any]],
    *,
    snr: float = DROP_REPORT_SNR,
) -> list[dict[str, Any]]:
    """``kind="dropped"`` entries for the dropped candidates worth showing.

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
        out.append({
            "center": c, "fwhm": float("nan"), "height": float(d["height"]), "kind": "dropped",
            "reason": f"candidate {z:.0f} sigma above its surroundings, not listed: {d['reason']}",
        })
        known.append((c, 0.0))
    return out
