"""One table for a grid of curves (a curve measured at every point of a scan).

Used by the Nanonis ``.3ds``, WSxM ``.gsi`` and Igor ``.ibw`` importers. The
table is LONG, like a multi-scan SPC file (``io/spc.py``): the curves follow
each other, the measured channels come first, then ``Point`` (1, 2, 3, ... in
file order) and whatever else is known per point (a position). One curve is one
value of ``Point``, picked with the data filter. A column per curve does not
scale (a 64 x 64 grid has 4096 of them) and each point may have its own sweep.

``point_table`` is the companion: one row per point, for what is measured once
per point (height, set point, ...).

Pure layer: arrays in, DataStruct out.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io._array_books import MAX_MAP_POINTS, table_datastruct

__all__ = ["check_grid_size", "curve_grid_datastruct", "point_table"]

Column = tuple[str, NDArray[Any], str]
_POINT = "Point"


def check_grid_size(points: int, samples: int) -> None:
    """Refuse a grid over the row limit; call it before the values are read."""
    if points < 1 or samples < 1:
        raise ValueError("the grid holds no curves")
    if points * samples > MAX_MAP_POINTS:
        raise ValueError(
            f"{points:,} curves of {samples:,} points make {points * samples:,} rows; "
            f"the limit is {MAX_MAP_POINTS:,}. Export a smaller part of the grid"
        )


def curve_grid_datastruct(
    sweep: NDArray[Any],
    channels: Sequence[Column],
    per_point: Sequence[Column],
    *,
    x_name: str,
    x_unit: str,
    metadata: Mapping[str, Any],
) -> DataStruct:
    """``channels`` are ``(points, samples)`` arrays; ``sweep`` is one shared
    axis ``(samples,)`` or one per point ``(points, samples)``; ``per_point``
    are ``(points,)`` arrays repeated along their curve."""
    if not channels:
        raise ValueError("the grid has no measured channel")
    points, samples = channels[0][1].shape
    check_grid_size(points, samples)
    columns: list[Column] = [(name, arr.reshape(-1), unit) for name, arr, unit in channels]
    index = np.arange(1, points + 1, dtype=float)
    for name, arr, unit in [(_POINT, index, ""), *per_point]:
        columns.append((name, np.repeat(np.asarray(arr, dtype=float), samples), unit))
    names = [name for name, _, _ in columns]
    if len(set(names)) != len(names):
        raise ValueError(f"the grid has two columns of the same name ({', '.join(names)})")
    notes = [
        f"{points:,} curves of {samples:,} points, one below the other. "
        "To see one curve, filter on the Point column (Data filter).",
        *metadata.get("notes", []),
    ]
    return table_datastruct(
        columns,
        x=np.broadcast_to(np.asarray(sweep, dtype=float), (points, samples)).reshape(-1),
        x_name=x_name,
        x_unit=x_unit,
        metadata={
            **metadata,
            "sheet_name": "Curves",
            "notes": notes,
            "curve_grid": True,
            "curve_grid_points": points,
            "curve_grid_samples": samples,
            "default_value_channels": [0],
            # the sweep restarts at every point: joined, the curves would be tied together
            "default_trace": "Dots",
        },
    )


def point_table(per_point: Sequence[Column], *, metadata: Mapping[str, Any]) -> DataStruct:
    """One row per point of the grid, against the same ``Point`` number."""
    n = len(per_point[0][1])
    return table_datastruct(
        per_point,
        x=np.arange(1, n + 1, dtype=float),
        x_name=_POINT,
        metadata={**metadata, "sheet_name": "Points"},
    )
