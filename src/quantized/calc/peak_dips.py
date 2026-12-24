"""Peaks that point down: absorption bands of a transmittance spectrum, a dip.

Pure calc layer. The finders, fitters and the integrator look for maxima on a
non-negative curve. A dip is searched as a maximum of ``top - y`` (``top`` = the
largest y; plain ``-y`` is negative, which the SNIP background reads as zero) and
turned back here.

A dip's ``height`` and ``area`` are NEGATIVE, so ``bg + height`` is its lowest
point exactly as it is the apex of a peak, and ``bg + height * shape`` draws it.
``prominence`` and ``localSNR`` stay positive: they rank.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, Literal

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = ["Direction", "find_directed", "fit_directed", "flip_seeds", "integrate_directed"]

Direction = Literal["up", "down"]
Finder = Callable[..., tuple[list[dict[str, Any]], NDArray[np.float64]]]


def _flip(y: ArrayLike) -> tuple[NDArray[np.float64], float]:
    yv = np.asarray(y, dtype=float).ravel()
    finite = yv[np.isfinite(yv)]
    top = float(finite.max()) if finite.size else 0.0
    return top - yv, top


def _restore(peak: dict[str, Any], top: float) -> dict[str, Any]:
    """One found, fitted or integrated peak of the flipped curve, as the dip it is."""
    out = dict(peak)
    for key in ("height", "area"):
        if out.get(key) is not None:
            out[key] = -out[key]
    if out.get("bg") is not None:
        out["bg"] = top - out["bg"]
    return out


def find_directed(
    finder: Finder, x: ArrayLike, y: ArrayLike, direction: Direction, **options: Any
) -> tuple[list[dict[str, Any]], NDArray[np.float64]]:
    """``finder(x, y, **options)`` for peaks, or for dips (negative heights).

    The finders search a trace that is not ascending in ascending order and hand its
    background back in the order it came in (calc.ascending_x), so a dip search of an
    infrared or XPS axis that runs high to low agrees with the same data reversed."""
    if direction == "up":
        return finder(x, y, **options)
    flipped, top = _flip(y)
    peaks, background = finder(x, flipped, **options)
    return [_restore(p, top) for p in peaks], top - background


def flip_seeds(seeds: list[dict[str, Any]], direction: Direction) -> list[dict[str, Any]]:
    """Fit seeds as the fitter wants them; a dip must be seeded with a negative height."""
    wrong = [s for s in seeds if (s["height"] > 0) is (direction == "down") and s["height"]]
    if wrong:
        word = "dips need negative" if direction == "down" else "peaks need positive"
        raise ValueError(f"{word} seed heights; found one at {wrong[0]['center']:g} the other way")
    return seeds if direction == "up" else [{**s, "height": -s["height"]} for s in seeds]


def fit_directed(
    fitter: Callable[..., dict[str, Any]],
    x: ArrayLike, y: ArrayLike, *args: Any, direction: Direction,
    snip_bg: ArrayLike | None = None, **options: Any,
) -> dict[str, Any]:
    """A single- or multi-peak fit of ``y``, or of its dips.

    The fit statistics are those of the flipped curve, which has the same
    residuals. ``params`` (the raw solver vector, flipped) is emptied."""
    if snip_bg is not None:
        options["snip_bg"] = snip_bg
    if direction == "up":
        return fitter(x, y, *args, **options)
    flipped, top = _flip(y)
    if snip_bg is not None:
        options["snip_bg"] = top - np.asarray(snip_bg, dtype=float)
    out = _restore(fitter(x, flipped, *args, **options), top)
    out["params"] = []
    if "peaks" in out:
        out["peaks"] = [_restore(p, top) for p in out["peaks"]]
    for key in ("bgCoeffs", "bgCoeffsScaled"):
        if out.get(key):
            coeffs = [-c for c in out[key]]
            coeffs[0] += top
            out[key] = coeffs
    return out


def integrate_directed(
    integrator: Callable[..., dict[str, Any]],
    x: ArrayLike, y: ArrayLike, regions: list[tuple[float, float]],
    *, baseline: str, direction: Direction,
) -> dict[str, Any]:
    """Integrate regions holding peaks, or dips (negative area and height)."""
    if direction == "up":
        return integrator(x, y, regions, baseline=baseline)
    if baseline == "none":
        raise ValueError("a dip is measured from a baseline; choose linear or tangent")
    flipped, top = _flip(y)
    out = integrator(x, flipped, regions, baseline=baseline)
    out["peaks"] = [_restore(p, top) for p in out["peaks"]]
    out["total_area"] = -out["total_area"]
    return out
