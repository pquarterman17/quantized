"""The density and violin strips of a marginal plot (plan item 53, S51).

A Gaussian kernel density of one axis's values, drawn beside the scatter as a filled curve
(``density``) or mirrored about the strip's centre line (``violin``). The kernel is scipy's
``gaussian_kde`` with Scott's rule (bandwidth = n^(-1/5) x the sample SD) evaluated on 96 points
spanning the data plus two bandwidths either side (``statplots.violin_kde``'s convention).
``frontend/src/lib/statMarginalKde.ts`` is the twin; ``tests/fixtures/wire/stat_marginal_kde.json``
pins both against scipy. Pure layer.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np

__all__ = ["DENSITY_PEAK", "VIOLIN_HALF", "kde_curve", "kde_peak", "kde_polygon"]

N_POINTS = 96
CUT = 2.0
DENSITY_PEAK = 0.9  # the tallest density reaches this much of the strip (like a histogram)
VIOLIN_HALF = 0.45  # a violin's half-width, of its slot of the strip's cross axis


def kde_curve(values: Sequence[float]) -> tuple[list[float], list[float]] | None:
    """``(grid, density)`` of ``values``, or ``None`` below two values or for a constant column."""
    v = np.asarray(values, dtype=float)
    v = v[np.isfinite(v)]
    if v.size < 2:
        return None
    sd = float(v.std(ddof=1))
    if sd == 0.0:
        return None
    bw = float(v.size) ** -0.2 * sd
    grid = np.linspace(float(v.min()) - CUT * bw, float(v.max()) + CUT * bw, N_POINTS)
    z = (grid[:, None] - v[None, :]) / bw
    density = np.exp(-0.5 * z * z).sum(axis=1) / (v.size * bw * np.sqrt(2.0 * np.pi))
    return [float(g) for g in grid], [float(d) for d in density]


def kde_peak(values: Sequence[float]) -> float:
    """The tallest density of ``values`` (0 when there is none): what a group split shares."""
    curve = kde_curve(values)
    return max(curve[1]) if curve else 0.0


def kde_polygon(
    kind: str, values: Sequence[float], slot: int = 0, n_slots: int = 1, peak: float | None = None,
) -> list[list[float]]:
    """The strip polygon ``[[along, across], ...]`` of a ``density`` or ``violin`` strip (empty
    when there is no density). ``peak`` is the tallest density of the strips drawn together (a
    group split shares it, so the groups stay comparable); ``None``: this column's own."""
    curve = kde_curve(values)
    if curve is None:
        return []
    grid, dens = curve
    top = (peak if peak is not None else max(dens)) or 1.0
    if kind == "density":
        rim = [[a, DENSITY_PEAK * d / top] for a, d in zip(grid, dens, strict=True)]
        return [[grid[0], 0.0], *rim, [grid[-1], 0.0]]
    centre, half = (slot + 0.5) / n_slots, VIOLIN_HALF / n_slots
    lower = [[a, centre - half * d / top] for a, d in zip(grid, dens, strict=True)]
    upper = [[a, centre + half * d / top] for a, d in zip(grid, dens, strict=True)]
    return [*lower, *reversed(upper)]
