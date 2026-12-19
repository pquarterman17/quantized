"""Cu K-alpha1 / K-alpha2 doublet geometry for powder XRD peak work.

Pure calc layer. A laboratory source emits two lines that Bragg's law places
at slightly different angles: for a reflection with K-alpha1 at ``2theta``,

    2theta2 = 2 asin( (lambda2 / lambda1) sin(theta) )

so the K-alpha2 copy sits ``~ 2 tan(theta) (lambda2 - lambda1) / lambda1``
higher (0.08 deg at 30 deg, 0.28 deg at 90 deg for Cu) with ``ratio`` times the
K-alpha1 intensity (0.5 for Cu unless the file says otherwise) and the same
width. Two consumers:

* ``screen_ka2`` -- a detected "peak" that is the Kα2 copy of a taller
  one is not a reflection and is removed from the candidate list (kept, with
  its reason, in the rejected list);
* ``doublet_eval`` -- wraps a single-peak model so that each peak is fitted as
  a tied K-alpha1 + K-alpha2 pair (position from Bragg's law, intensity
  ``ratio``, shared width): the reported centre is then the K-alpha1 one.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "DEFAULT_RATIO",
    "KA2_HEIGHT_TOL",
    "Ka2Spec",
    "doublet_eval",
    "ka2_center",
    "screen_ka2",
]

#: K-alpha2 / K-alpha1 intensity ratio when the file does not state one.
DEFAULT_RATIO = 0.5
#: A candidate is a K-alpha2 copy only if its height is within this factor of
#: ``ratio`` x the parent's: measured heights carry noise and the parent's tail.
KA2_HEIGHT_TOL = 2.0
#: ... and its centre within this many parent FWHM (at least 3 samples) of the
#: Bragg-predicted position.
_KA2_POS_FWHM = 0.4


@dataclass(frozen=True)
class Ka2Spec:
    """The two wavelengths (Angstrom) and the K-alpha2 / K-alpha1 ratio."""

    l1: float
    l2: float
    ratio: float = DEFAULT_RATIO

    @staticmethod
    def make(l1: Any, l2: Any, ratio: Any = None) -> Ka2Spec | None:
        """A spec when both wavelengths are usable (l2 > l1 > 0), else None."""
        try:
            a, b = float(l1), float(l2)
            r = DEFAULT_RATIO if ratio is None else float(ratio)
        except (TypeError, ValueError):
            return None
        if not (math.isfinite(a) and math.isfinite(b) and 0 < a < b < 1.5 * a):
            return None
        if not (math.isfinite(r) and 0 < r <= 1.0):
            r = DEFAULT_RATIO
        return Ka2Spec(a, b, r)


def ka2_center(c1: float, spec: Ka2Spec) -> float:
    """2theta of the Kα2 copy of a K-alpha1 reflection at ``c1`` (deg)."""
    s = math.sin(math.radians(0.5 * c1)) * spec.l2 / spec.l1
    if not 0.0 < s < 1.0:
        return float("nan")
    return 2.0 * math.degrees(math.asin(s))


def doublet_eval(
    evaluate: Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]],
    bg_index: int,
    spec: Ka2Spec,
) -> Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]:
    """``evaluate(p, x)`` plus its tied K-alpha2 copy.

    Parameter ``p[1]`` is the K-alpha1 centre and ``p[bg_index]`` the constant
    background (counted once); the copy has ``spec.ratio`` x the peak part, the
    same widths and shape, centred at ``ka2_center(p[1])``.
    """

    def total(p: NDArray[np.float64], x: NDArray[np.float64]) -> NDArray[np.float64]:
        y1 = evaluate(p, x)
        c2 = ka2_center(float(p[1]), spec)
        if not math.isfinite(c2):
            return y1
        q = np.array(p, dtype=float)
        q[1] = c2
        return np.asarray(y1 + spec.ratio * (evaluate(q, x) - float(p[bg_index])), dtype=float)

    return total


def screen_ka2(
    peaks: list[dict[str, Any]], spec: Ka2Spec, dx: float
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split ``peaks`` into reflections and K-alpha2 copies.

    Walking from the tallest peak down, a candidate that sits where a KEPT,
    taller peak's K-alpha2 copy must be (within ``_KA2_POS_FWHM`` of that
    peak's FWHM) and whose height is about ``ratio`` times the parent's
    (``KA2_HEIGHT_TOL`` either way) is rejected with its reason; a copy can
    never be a parent. Returns ``(kept, rejected)`` both in input order.
    """
    order = sorted(range(len(peaks)), key=lambda i: -float(peaks[i]["height"]))
    kept_idx: list[int] = []
    rejected: list[dict[str, Any]] = []
    gone: set[int] = set()
    for i in order:
        p = peaks[i]
        c, h = float(p["center"]), float(p["height"])
        parent = None
        for j in kept_idx:
            a = peaks[j]
            ha = float(a["height"])
            if ha <= h:
                continue
            c2 = ka2_center(float(a["center"]), spec)
            tol = max(_KA2_POS_FWHM * float(a["fwhm"]), 3.0 * dx)
            ratio_here = h / ha
            lo, hi = spec.ratio / KA2_HEIGHT_TOL, spec.ratio * KA2_HEIGHT_TOL
            if math.isfinite(c2) and abs(c - c2) <= tol and lo <= ratio_here <= hi:
                parent = a
                break
        if parent is None:
            kept_idx.append(i)
            continue
        gone.add(i)
        pc = float(parent["center"])
        rejected.append({
            "center": c, "fwhm": float(p["fwhm"]), "height": h, "kind": "ka2",
            "parentCenter": pc,
            "reason": (f"Kα2 copy of the peak at {pc:.3f}: {c - pc:+.3f} deg away, "
                       f"{h / float(parent['height']):.2f} of its height"),
        })
    kept = [p for i, p in enumerate(peaks) if i not in gone]
    rejected.sort(key=lambda r: r["center"])
    return kept, rejected
