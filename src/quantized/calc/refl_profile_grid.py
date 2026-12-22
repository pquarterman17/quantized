r"""How many depth points an SLD profile needs to show a short period without aliasing.

Pure calc layer, used by :mod:`quantized.calc.refl_fit` and :mod:`quantized.calc.refl_dream_bands`
for a model with repeat blocks (``calc.refl_repeat``). The profile's default grid is a fixed
count of points over the whole depth, so a 20 x (30 + 15) A stack (900 A) drawn on 400 points
puts 2.25 A between points: a 15 A layer gets six, its 3 A interfaces one or two, and the
periods come out aliased. Here the spacing follows the thinnest layer and the sharpest
interface: at most an eighth of the thinnest film layer and at most half the smallest
roughness (the profile's own 0.5 A floor applies), within ``[base, MAX_POINTS]``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from numpy.typing import ArrayLike

__all__ = ["MAX_POINTS", "profile_points"]

MAX_POINTS = 8000
_PER_LAYER = 8.0
_PER_ROUGHNESS = 2.0
_FLOOR_SIGMA = 0.5  # calc.sld.sld_profile never draws an interface sharper than this


def profile_points(
    stacks: Sequence[ArrayLike], base: int, span: float | None = None, padding: float = 50.0
) -> int:
    """The point count for profiles of ``stacks`` (each ``(N, 4)`` engine rows): ``base`` or
    more, never above ``MAX_POINTS``. ``span`` is the depth range drawn (default: the thickest
    stack plus ``padding`` at each end)."""
    dz = math.inf
    depth = 0.0
    for rows in stacks:
        lay = np.asarray(rows, dtype=float)
        film = lay[1:-1, 0]
        film = film[film > 0]
        if film.size:
            dz = min(dz, float(film.min()) / _PER_LAYER)
        sigma = np.maximum(np.nan_to_num(lay[1:, 3], nan=_FLOOR_SIGMA), _FLOOR_SIGMA)
        if sigma.size:
            dz = min(dz, float(sigma.min()) / _PER_ROUGHNESS)
        depth = max(depth, float(np.sum(lay[1:-1, 0])))
    if not math.isfinite(dz):
        return int(base)
    total = span if span is not None else depth + 2.0 * padding
    need = int(math.ceil(total / max(dz, 1e-3))) + 1
    return int(min(MAX_POINTS, max(base, need)))
