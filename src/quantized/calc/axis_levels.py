"""A category axis of a picked column on export (item 54, P6).

The twin of ``frontend/src/lib/catLevels.ts`` and of the payload mapping in ``lib/plotdata.ts``:
the screen sends the levels of the axis' column (codes or values, in axis order) and their labels.
Every value of that axis becomes its level's POSITION 0, 1, 2 ... (a value that is not a level, and
a missing one, is not drawn) and the axis is labelled with the level texts at those positions
(``calc.axis_categories``). Notes, limits and steps are in those positions, as on the screen.
Pure: numpy only.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

__all__ = ["apply_levels", "map_levels"]


def map_levels(values: Any, levels: Sequence[float]) -> Any:
    """``values`` as positions in ``levels`` (NaN where the value is no level)."""
    pos = {float(v): float(i) for i, v in enumerate(levels)}
    arr = np.asarray(values, dtype=float)
    return np.array([pos.get(float(v), np.nan) for v in arr.ravel()], dtype=float).reshape(
        arr.shape
    )


def apply_levels(
    x: Any,
    series: list[tuple[str, Any]],
    y2_mask: Sequence[bool],
    x_cat: Mapping[str, Any] | None,
    y_cat: Mapping[str, Any] | None,
    y2_cat: Mapping[str, Any] | None = None,
    extra: Sequence[tuple[Sequence[bool], Mapping[str, Any] | None]] = (),
) -> tuple[Any, list[tuple[str, Any]]]:
    """``x`` and the ``series`` with their category axes mapped to positions: ``y_cat`` the left
    axis, ``y2_cat`` the second Y axis (the ``y2_mask`` series). ``extra``: one ``(mask, cat)``
    per Y3+ axis, its series and its levels (None = a plain axis); those series are on neither
    the left axis nor Y2."""
    if x_cat:
        x = map_levels(x, x_cat["values"])
    off_left = [on_y2 or any(m[i] for m, _ in extra) for i, on_y2 in enumerate(y2_mask)]
    if y_cat:
        series = [
            (name, v if off else map_levels(v, y_cat["values"]))
            for (name, v), off in zip(series, off_left, strict=True)
        ]
    for mask, cat in extra:
        if cat:
            series = [
                (name, map_levels(v, cat["values"]) if on else v)
                for (name, v), on in zip(series, mask, strict=True)
            ]
    if y2_cat:
        series = [
            (name, map_levels(v, y2_cat["values"]) if on_y2 else v)
            for (name, v), on_y2 in zip(series, y2_mask, strict=True)
        ]
    return x, series
