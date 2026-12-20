"""One analysis per loop of a worksheet that holds several (Hc, Mr, Ms against the held level).

Pure calc layer. Splits with :func:`detect_loops`, runs ``hysteresis_analysis`` on each
span alone (so no branch pair ever mixes two loops) and returns one summary per loop.
A loop that cannot be analysed (too few points, no second branch) is reported with its
reason, never dropped.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .magnetometry import hysteresis_analysis, subtract_hysteresis_background
from .magnetometry_loops import detect_loops

__all__ = ["analyze_loops"]


def _f(v: Any) -> float | None:
    x = float(v)
    return x if math.isfinite(x) else None


def _summary(r: dict[str, Any]) -> dict[str, Any]:
    sfd = r["SFD"]
    return {
        "Hc": [_f(v) for v in r["Hc"]],
        "HcMean": _f(r["HcMean"]),
        "HShift": _f(r["HShift"]),
        "HcUncertainty": _f(r["HcUncertainty"]),
        "MShift": _f(r["MShift"]),
        "Mr": [_f(v) for v in r["Mr"]],
        "MrMean": _f(r["MrMean"]),
        "Ms": [_f(v) for v in r["Ms"]],
        "MsMean": _f(r["MsMean"]),
        "squareness": _f(r["squareness"]),
        "loopArea": _f(r["loopArea"]),
        "SFD": {"peakH": _f(sfd["peakH"]), "fwhm": _f(sfd["fwhm"])},
        "tailsOpen": bool(r["tailsOpen"]),
        "backgroundSlope": _f(r["backgroundSlope"]),
        "warnings": list(r["warnings"]),
    }


def analyze_loops(
    h: ArrayLike,
    m: ArrayLike,
    held: Mapping[str, ArrayLike] | None = None,
    *,
    analyse: bool = True,
    subtract_background: bool = False,
    min_points: int = 20,
    **kwargs: Any,
) -> dict[str, Any]:
    """Detect the loops in ``(h, m)`` and (when ``analyse``) analyse each on its own rows.

    Returns ``{"loops": [...], "notes": [...]}``; each loop has ``start``/``stop`` rows,
    ``n``, ``how``, ``held`` levels, ``cycle`` and either ``summary`` or ``error``.
    """
    hv = np.asarray(h, dtype=float).ravel()
    mv = np.asarray(m, dtype=float).ravel()
    if hv.size != mv.size:
        raise ValueError("h and m must be the same length")
    det = detect_loops(hv, held, min_points=min_points)
    loops: list[dict[str, Any]] = []
    for k, span in enumerate(det.spans):
        entry: dict[str, Any] = {
            "index": k,
            "start": span.start,
            "stop": span.stop,
            "n": span.stop - span.start,
            "how": span.how,
            "held": span.held,
            "cycle": span.cycle,
            "summary": None,
            "error": None,
        }
        if analyse:
            try:
                hs, ms = hv[span.start : span.stop], mv[span.start : span.stop]
                chi = None
                if subtract_background:
                    # each loop's OWN tails: susceptibility and centring differ per temperature
                    ms, chi_v, _off = subtract_hysteresis_background(hs, ms)
                    chi = chi_v
                entry["summary"] = _summary(hysteresis_analysis(hs, ms, **kwargs))
                entry["summary"]["chi"] = chi
            except ValueError as exc:
                entry["error"] = str(exc)
        loops.append(entry)
    return {"loops": loops, "notes": det.notes}
