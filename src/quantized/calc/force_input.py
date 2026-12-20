"""Turn a request's columns into the approach and retract of one force curve. Pure.

Two layouts occur in files:

* ``trace``: one Z column and one deflection column in measured order (Asylum
  ``.ibw``, Bruker): the sweeps are found from Z's turn (``force_segments``).
* ``columns``: one deflection column per direction against a shared Z (WSxM
  forward and backward), or the retract with a Z of its own: no splitting, the
  rows are sorted by Z later.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from quantized.calc.force_segments import Split, split_at_turn

__all__ = ["Columns", "build_branches"]

Pair = tuple[np.ndarray, np.ndarray]


@dataclass(frozen=True)
class Columns:
    approach: Pair | None
    retract: Pair | None
    time_ordered: bool
    notes: tuple[str, ...]
    split: Split | None


def build_branches(
    z: Sequence[float],
    y: Sequence[float],
    *,
    layout: str = "trace",
    y_retract: Sequence[float] | None = None,
    z_retract: Sequence[float] | None = None,
    single_role: str = "approach",
    turn_row: int | None = None,
) -> Columns:
    za, ya = np.asarray(z, dtype=float), np.asarray(y, dtype=float)
    if za.shape != ya.shape:
        raise ValueError("Z and the deflection must have the same length")
    if layout == "columns":
        if y_retract is None and single_role == "approach":
            return Columns((za, ya), None, False, ("one direction only",), None)
        if y_retract is None:
            return Columns(None, (za, ya), False, ("one direction only",), None)
        yr = np.asarray(y_retract, dtype=float)
        zr = za if z_retract is None else np.asarray(z_retract, dtype=float)
        if yr.shape != zr.shape:
            raise ValueError("the retract deflection and its Z must have the same length")
        return Columns((za, ya), (zr, yr), False, (), None)
    # a trace: drop rows without numbers before looking for the turn, so Z is gap-free
    ok = np.isfinite(za) & np.isfinite(ya)
    zc, yc = za[ok], ya[ok]
    if turn_row is not None:  # the user's row counts rows of the original table
        turn_row = int(np.count_nonzero(ok[: turn_row + 1])) - 1
    sp = split_at_turn(zc, turn_row)
    notes = list(sp.notes)
    if sp.dropped_tail:
        notes.append(f"{sp.dropped_tail} rows at the end, where Z has stopped, are not used")
    if len(sp.runs) == 1:
        a, b = sp.runs[0]
        pair = (zc[a:b], yc[a:b])
        if single_role == "retract":
            return Columns(None, pair, True, tuple(notes), sp)
        return Columns(pair, None, True, tuple(notes), sp)
    (a0, a1), (r0, r1) = sp.runs[0], sp.runs[1]
    return Columns((zc[a0:a1], yc[a0:a1]), (zc[r0:r1], yc[r0:r1]), True, tuple(notes), sp)
