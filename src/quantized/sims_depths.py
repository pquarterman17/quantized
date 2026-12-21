"""Which rows of a SIMS sheet each element was really measured at.

A paired SIMS export gives every element its own depths; a sheet has one x
column, so ``io.sims`` uses every measured depth as a row and fills an
element's other rows on the straight line between its own neighbours. The
element's own depths are recorded in the metadata, so a tool that counts
points (smoothing) can work on the measured ones.

Depths are stored, not row numbers: the match then survives deleted or sorted
rows, and a sheet whose x was changed some other way simply no longer matches.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["OWN_DEPTHS_KEY", "measured_masks", "measured_values"]

#: ``metadata`` key: element label -> the depths it was measured at.
OWN_DEPTHS_KEY = "sims_own_depths"


def measured_masks(
    metadata: Mapping[str, Any], labels: Sequence[str], x: NDArray[np.float64]
) -> dict[int, NDArray[np.bool_]]:
    """Column index -> its measured rows, for the columns the record still fits.

    A column is left out (every row then counts as a point) when it has no
    record, its label is not unique, or most recorded depths within the sheet's
    range are gone (a changed x can still hit a few by accident)."""
    own = metadata.get(OWN_DEPTHS_KEY)
    if not isinstance(own, Mapping):
        return {}
    finite = x[np.isfinite(x)]
    out: dict[int, NDArray[np.bool_]] = {}
    for c, label in enumerate(labels):
        depths = own.get(label)
        if not isinstance(depths, Sequence) or list(labels).count(label) > 1:
            continue
        want = np.asarray(depths, dtype=float)
        if not finite.size or not want.size:
            continue
        in_range = want[(want >= finite.min()) & (want <= finite.max())]
        found = int(np.isin(in_range, finite).sum())
        mask = np.isin(x, want)
        if found >= 2 and 2 * found > in_range.size:
            out[c] = mask
    return out


def measured_values(
    metadata: Mapping[str, Any],
    labels: Sequence[str],
    x: NDArray[np.float64],
    values: NDArray[np.float64],
) -> tuple[NDArray[np.float64], dict[int, NDArray[np.bool_]]]:
    """``(values, masks)``: ``values`` with every cell that is on the sheet only
    because the elements' depths were merged set to NaN, and the masks it used.

    A calculation that counts points (a dose, a mean, a background level) reads
    this, so a row that no instrument ever measured for that element never
    counts. Columns without a record come back untouched."""
    masks = measured_masks(metadata, labels, x)
    if not masks:
        return values, masks
    out = np.array(values, dtype=float, copy=True)
    for c, m in masks.items():
        out[~m, c] = np.nan
    return out, masks
