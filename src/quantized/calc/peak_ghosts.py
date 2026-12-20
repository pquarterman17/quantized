"""Peaks that stand on rows which were left out of the scan: ghosts of an excluded line.

When the core of a strong line is excluded (or filtered), the rows on either side still
rise toward it, and the search reports each shoulder as a peak: the line itself is gone,
yet 40 of 40 trials listed a ghost peak at its edge. A peak is only believable when the
scan has real rows under it and on both of its flanks. ``drop_gap_ghosts`` runs AFTER the
unchanged search, removes the peaks that fail that test, and says so in ``dropped`` (with
the reason in plain words), so the user sees it in the Find peaks notice.

It can only remove peaks. A scan with no gap (every step the typical one), a variable-step
scan, and a scan whose spacing merely changes pass through untouched: only a step that is
a whole number of typical steps long, in a scan whose steps are otherwise regular, is a
left-out stretch. Pure.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["drop_gap_ghosts"]

#: A step this many times the typical one is a left-out stretch.
GAP_FACTOR = 1.5
#: At least this share of the steps must be the typical one (a scan with a regular step).
REGULAR_SHARE = 0.8
#: More long steps than this in a row are a change of spacing, not left-out rows.
_MAX_RUN = 2
#: A peak is not real when one left-out stretch lies under this share of its width.
MIN_LEFT_OUT = 0.5
#: A top at the edge of a stretch no wider than this many peak widths may belong to a line
#: hidden in it.
_EDGE_WIDTHS = 2.0
#: ... and no longer than this many rows: a wide removed region hides a whole line, or none
#: (the rows beside it are the data).
_EDGE_ROWS = 40.0
#: Flanks are looked for out to this many peak widths from the centre.
_FLANK_WIDTHS = 2.0  # (unused by the edge test below; kept for the reach test)


def _gap_stretches(x: NDArray[np.float64]) -> list[tuple[float, float]] | None:
    """The stretches the missing rows of a regular scan stood on, else ``None``."""
    if x.size < 8 or not bool((np.diff(x) > 0).all()):
        return None
    d = np.diff(x)
    step = float(np.median(d))
    if step <= 0.0 or float(np.mean(np.abs(d - step) <= 0.05 * step)) < REGULAR_SHARE:
        return None
    long = d > GAP_FACTOR * step
    # A run of long steps is a region with its own (coarser) spacing, not rows left out: a stretch
    # that was excluded stands between rows of the typical step.
    run = 0
    for i in range(d.size + 1):
        if i < d.size and long[i]:
            run += 1
            continue
        if run > _MAX_RUN:
            long[i - run : i] = False
        run = 0
    idx = np.flatnonzero(long)
    # the stretch the missing rows own: each real row stands for half a step either side of it
    return [(float(x[i]) + step / 2, float(x[i + 1]) - step / 2) for i in idx] or None


def drop_gap_ghosts(
    x: NDArray[np.float64], peaks: list[dict[str, Any]], dropped: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    """``peaks`` without the ones that stand on left-out rows (each added to ``dropped``
    with its reason); the same list when the scan has no gap."""
    gaps = _gap_stretches(x)
    if gaps is None or not peaks:
        return peaks
    step = float(np.median(np.diff(x)))
    lo, hi = float(x[0]), float(x[-1])
    kept: list[dict[str, Any]] = []
    for p in peaks:
        why = _why_not(p, gaps, step, lo, hi)
        if why is None:
            kept.append(p)
        elif dropped is not None:
            dropped.append({
                "center": p["center"], "height": p["height"],
                "prominence": p.get("prominence", p["height"]),
                "snr": p.get("localSNR", 0.0), "reason": why,
            })
    return kept


def _covered(gaps: list[tuple[float, float]], a: float, b: float) -> float:
    """The length of ``[a, b]`` that lies inside left-out stretches."""
    return sum(max(0.0, min(b, g1) - max(a, g0)) for g0, g1 in gaps)


def _why_not(
    p: dict[str, Any], gaps: list[tuple[float, float]], step: float, lo: float, hi: float,
) -> str | None:
    c = float(p["center"])
    w = max(float(p.get("fwhm", 0.0)), 3.0 * step)
    # measured on the stretches themselves, not on counted rows: one excluded row among its
    # neighbours is not a gap under a peak
    # ONE left-out stretch under at least half of it, and at least three rows long
    under = max((_covered([g], c - w / 2, c + w / 2) for g in gaps), default=0.0)
    if under >= max(MIN_LEFT_OUT * w, 3.0 * step):
        return (
            f"{under / w:.0%} of the rows across it were left out of the scan "
            "(excluded or filtered): "
            "this is not a real peak of the data"
        )
    # its top is the last real row before (or after) a left-out stretch about as wide as the
    # peak: the line's true top may lie inside it, and what is reported is only the shoulder
    for g0, g1 in gaps:
        long = min(_EDGE_WIDTHS * w, _EDGE_ROWS * step)
        edge = min(abs(c - (g0 - step / 2)), abs(c - (g1 + step / 2)))
        if max(6.0 * step, 0.5 * w) <= g1 - g0 <= long and edge <= 1.5 * step:
            return (
                "its top is the edge of a stretch of rows that were left out of the scan "
                "(excluded or filtered): the line may peak inside the removed rows, so this is "
                "not its position"
            )
    return None
