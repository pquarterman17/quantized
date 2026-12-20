"""A numbered first column is not the axis when the column beside it is a distance.

An EDAX line-scan CSV is ``Point, Distance (nm), C K, Fe K, ...``: ``Point`` counts
1, 2, 3 ... and ``Distance (nm)`` is where along the line each point was taken. Taken
by position, the importer made the counter the X axis and the distance one more curve.
Only that pattern is read: a first column that is exactly 1..N under a counter name and a
strictly monotone second column named as a length with a length unit. Pure ``io`` layer.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

import numpy as np

__all__ = ["distance_beside_counter", "promote_distance"]

_COUNTER = re.compile(r"^(point|points|pt|index|idx|no\.?|nr\.?|#|n|step|row)$", re.I)
_DISTANCE = re.compile(r"^(distance|position|length|depth|radius|offset)\b", re.I)
_LENGTH_UNIT = re.compile(r"\((nm|um|µm|μm|mm|cm|m|a|å|angstrom)\)\s*$", re.I)


def distance_beside_counter(headers: Sequence[str], matrix: np.ndarray) -> int | None:
    """The index (1) of the distance column when column 0 is a point counter, else ``None``."""
    if len(headers) < 3 or matrix.shape[1] < 3 or matrix.shape[0] < 2:
        return None
    if not _COUNTER.match(headers[0].strip()):
        return None
    second = headers[1].strip()
    if not (_DISTANCE.match(second) and _LENGTH_UNIT.search(second)):
        return None
    counter, dist = matrix[:, 0], matrix[:, 1]
    if not np.array_equal(counter, np.arange(1, counter.size + 1, dtype=float)):
        return None
    if not np.isfinite(dist).all():
        return None
    steps = np.diff(dist)
    return 1 if bool(np.all(steps > 0) or np.all(steps < 0)) else None


def promote_distance(
    time_column: int | str, data_columns: object, time_idx: int,
    headers: Sequence[str], matrix: np.ndarray,
) -> tuple[int, int]:
    """``(counter column, X column)``: ``(0, 1)`` for a counter beside a distance when the
    caller left the X column at its default, else ``(-1, time_idx)`` unchanged."""
    if time_column == 0 and data_columns is None and time_idx == 0:
        beside = distance_beside_counter(headers, matrix)
        if beside is not None:
            return 0, beside
    return -1, time_idx
