"""The cell search of the Pawley refinement (``calc.pawley``).

``descend`` is the adaptive grid search: step every free axis by plus or minus
a fraction of its starting value, move on the first improvement, halve the step
when nothing improves. ``start_search`` runs it first on a broadened profile
(the chi-squared surface of a narrow profile has a basin about as wide as a
peak, so a start 1-2 % off in a cell with peaks every degree falls into the
neighbouring wrong minimum) and from a few uniformly scaled cells, and hands
the best cell on to the real profile.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

__all__ = ["axes_for", "descend", "start_search"]

Cell = list[float]


def axes_for(tie: str) -> list[int]:
    """The axes a search moves: ``abc`` a only, ``ab`` a and c, else all three."""
    return {"abc": [0], "ab": [0, 2]}.get(tie, [0, 1, 2])


def _trial(cell: Cell, ax: int, value: float, tie: str) -> Cell:
    if tie == "abc":
        return [value, value, value, *cell[3:6]]
    if tie == "ab" and ax == 0:
        return [value, value, cell[2], *cell[3:6]]
    out = list(cell)
    out[ax] = value
    return out


def descend(
    chi2: Callable[[Cell], float],
    cell: Cell,
    tie: str,
    max_iter: int,
    *,
    step_fraction: float = 0.02,
    tol: float = 1e-5,
) -> tuple[Cell, bool, int]:
    """(cell, converged, iterations): the step shrank below ``tol`` (converged)
    or ``max_iter`` ran out."""
    axes = axes_for(tie)
    cell = list(cell)
    step = [step_fraction * cell[i] for i in range(3)]
    for it in range(max_iter):
        base = chi2(cell)
        improved = False
        for ax in axes:
            for sign in (1, -1):
                trial = _trial(cell, ax, cell[ax] + sign * step[ax], tie)
                if chi2(trial) < base:
                    cell, improved = trial, True
                    break
        if not improved:
            step = [s / 2 for s in step]
            if max(abs(s) for s in step) < tol:
                return cell, True, it + 1
    return cell, False, max_iter


def start_search(
    chi2_stages: Sequence[Callable[[Cell], float]],
    cell: Cell,
    tie: str,
    max_iter: int,
    scales: tuple[float, ...] = (0.98, 0.99, 1.0, 1.01, 1.02),
) -> Cell:
    """The cell to start the real refinement from. ``chi2_stages`` run from the
    broadest profile to the real one: each uniformly scaled start is descended
    stage by stage (coarse to fine) and the one with the lowest final
    chi-squared wins."""
    best, best_chi = list(cell), float("inf")
    for s in scales:
        found = [cell[0] * s, cell[1] * s, cell[2] * s, *cell[3:6]]
        for chi2 in chi2_stages:
            found, _conv, _n = descend(chi2, found, tie, max_iter, step_fraction=0.01, tol=1e-4)
        chi = chi2_stages[-1](found)
        if chi < best_chi:
            best, best_chi = found, chi
    return best
