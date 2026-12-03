"""The finite groups of a box / violin / strip request, with their row indices (split out of
``figure_statplots`` to keep that module under its ceiling)."""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike

__all__ = ["clean_groups_with_indices"]


def clean_groups_with_indices(
    data: list[ArrayLike], row_indices: list[list[int]] | None,
) -> tuple[list[np.ndarray], list[list[int]]]:
    """Like the plain finite filter but keeps each surviving value's row index
    aligned (masks both by the SAME finite mask) -- ``show_points``'s jitter
    needs the ORIGINAL dataset row index, not a point's position after
    dropping non-finite values. A missing/length-mismatched ``row_indices``
    entry degrades to a plain ``0..n-1`` sequence for that group (never
    raises -- jitter identity with the screen is best-effort, not load-
    bearing for the plot to render).

    A group with no finite value is kept, EMPTY, at its position (P2.6 box
    2: its slot stays on the axis with an ``n=0`` marker); only a request in
    which EVERY group is empty is refused."""
    groups: list[np.ndarray] = []
    idxs: list[list[int]] = []
    for i, g in enumerate(data):
        v = np.asarray(g, dtype=float).ravel()
        mask = np.isfinite(v)
        groups.append(v[mask])
        raw_idx = row_indices[i] if row_indices is not None and i < len(row_indices) else None
        if raw_idx is not None and len(raw_idx) == v.size:
            idx_arr = np.asarray(raw_idx, dtype=int)[mask]
            idxs.append([int(x) for x in idx_arr])
        else:
            idxs.append(list(range(int(mask.sum()))))
    if not any(g.size for g in groups):
        raise ValueError("at least one group must have a finite value")
    return groups, idxs
