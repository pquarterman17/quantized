"""One depth column for a SIMS sheet, without losing a measured point.

MATLAB's ``importSIMS`` resampled files whose elements have their own depths
onto ``min:step:max``. Almost no measured depth lies on that grid, so peaks
were clipped, each element's first point was dropped and doses came out low.
Here the rows are the measured depths themselves.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.io._sims_header import _is_cycle_axis, _length_unit_in

Array = NDArray[np.float64]

_AXIS_WORD_RE = re.compile(
    r"depth|time|cycle|distance|^\s*(?:\(\s*)?(?:s|sec|min|å|a)\s*(?:\)\s*)?$", re.I
)
_UNNAMED_RE = re.compile(r"^\s*(?:Col\d+\s*)?$")


def _names_axis(header: str) -> bool:
    return bool(_AXIS_WORD_RE.search(header) or _length_unit_in(header) or _is_cycle_axis(header))


def detect_paired(matrix: Array, headers: Sequence[str]) -> bool:
    """Whether columns come as (depth, value) pairs, one pair per element.

    Columns 0, 2, 4 ... must rise steadily, and when the first header names an
    axis the others must too: in ``Depth, B, O, Si`` a steadily rising O is a
    concentration, not a second depth column."""
    n_cols = int(matrix.shape[1])
    if n_cols < 4 or n_cols % 2 != 0:
        return False
    if _names_axis(headers[0]) and not all(
        _names_axis(h) or _UNNAMED_RE.match(h) for h in headers[2::2]
    ):
        return False
    rising = 0
    for k in range(0, n_cols, 2):
        col = matrix[:, k]
        col = col[~np.isnan(col)]
        if col.size >= 2 and bool(np.all(np.diff(col) > 0)):
            rising += 1
    return rising / (n_cols // 2) >= 0.8


def shared_grid(depth: Array, values: Array) -> tuple[Array, Array]:
    """A shared-depth table as measured: its own rows, a blank stays blank."""
    keep = ~np.isnan(depth) & ~np.all(np.isnan(values), axis=1)
    return depth[keep], values[keep]


def paired_grid(
    depths: Sequence[Array], values: Sequence[Array]
) -> tuple[Array, Array, bool, int]:
    """``(grid, columns, interpolated, dropped)`` for elements with own depths.

    The grid is every measured depth, sorted. An element keeps its measured
    values exactly; on the others' rows it is on the straight line between its
    own neighbours (so a trapezoid dose is unchanged), and blank outside its
    range. ``dropped`` counts repeated depths within one element: a row holds
    one value, the first is kept."""
    ref = depths[0]
    tol = np.spacing(float(np.max(np.abs(ref)))) * 10 if ref.size else 0.0
    if ref.size and all(d.size == ref.size and np.all(np.abs(d - ref) <= tol) for d in depths):
        return ref.copy(), np.column_stack(list(values)), False, 0
    grid = np.unique(np.concatenate(list(depths)))
    out = np.full((grid.size, len(depths)), np.nan)
    dropped = 0
    for e, (d, v) in enumerate(zip(depths, values, strict=True)):
        if d.size == 0:
            continue
        own, first = np.unique(d, return_index=True)  # sorted, first of each repeat
        dropped += int(d.size - own.size)
        out[:, e] = np.interp(grid, own, v[first], left=np.nan, right=np.nan)
        out[np.searchsorted(grid, own), e] = v[first]  # exactly the measured value
    return grid, out, True, dropped


def paired_notes(rows: int, interpolated: bool, dropped: int) -> list[str]:
    """What the import did, in the user's words."""
    notes: list[str] = []
    if interpolated:
        notes.append(
            f"Each element has its own depths. The sheet has a row for every measured depth "
            f"({rows:,}); each element is drawn and measured through its own points only, "
            "and the rows between them are not points of it. Elements with few points show markers."
        )
    if dropped:
        notes.append(
            f"{dropped:,} repeated depth{'s' if dropped != 1 else ''} within one element: "
            "the first value at each depth was kept."
        )
    return notes
