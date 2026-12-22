"""SLD depth profiles measured from the substrate: the app's one depth convention.

Pure calc layer. The substrate surface is depth 0, the substrate lies at negative depth (the
left of a plot), and the distance grows towards the surface, so the ambient is at the far
end. ``calc.sld.sld_profile`` keeps its own direction (depth from the top of the stack, the
MATLAB original every golden is frozen from); this module evaluates the same error-function
profile on the other axis, which is the single place the two directions are tied together:
``d = total - z`` with ``total`` the summed thickness of the film layers, the position of the
substrate interface in ``sld_profile``'s own frame.

Both axes put the interfaces at the nominal layer boundaries (an interface's roughness is
symmetric about it), so a profile drawn here is the mirror image of ``sld_profile``'s and
nothing else changes.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .sld import plateau_range, sld_profile

__all__ = ["plateau_range_substrate", "sld_profile_substrate", "substrate_total"]


def substrate_total(layers: ArrayLike) -> float:
    """Summed film thickness of an ``(N, 4)`` stack: where the substrate surface lies in
    ``sld_profile``'s depth from the top, and the distance from the substrate to the ambient."""
    lay = np.asarray(layers, dtype=float)
    return float(np.sum(lay[1:-1, 0])) if lay.ndim == 2 and lay.shape[0] > 2 else 0.0


def sld_profile_substrate(
    layers: ArrayLike, *, n_points: int = 500, padding: float = 50.0,
    d_range: tuple[float, float] | None = None,
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Layer stack -> (distance from the substrate, SLD), ascending.

    ``d_range`` fixes the axis (so the stacks of a mixture share one); the default is the
    stack's own extent, ``padding`` into the substrate and ``padding`` beyond the surface."""
    total = substrate_total(layers)
    lo, hi = (-padding, total + padding) if d_range is None else d_range
    _, sld_from_top = sld_profile(layers, n_points=n_points, z_range=(total - hi, total - lo))
    return np.linspace(lo, hi, n_points), np.asarray(sld_from_top[::-1], dtype=float)


def plateau_range_substrate(
    stacks: Sequence[ArrayLike], *, padding: float = 50.0
) -> tuple[float, float]:
    """``calc.sld.plateau_range`` on the substrate axis: the distance range on which every
    stack is flat again at both ends, each stack's own reach measured from its own substrate."""
    lo, hi = -padding, padding
    for layers in stacks:
        lay = np.asarray(layers, dtype=float)
        if lay.ndim != 2 or lay.shape[0] < 1 or lay.shape[1] < 4:
            continue
        top_lo, top_hi = plateau_range([lay], padding=padding)
        total = substrate_total(lay)
        lo, hi = min(lo, total - top_hi), max(hi, total - top_lo)
    return lo, hi
