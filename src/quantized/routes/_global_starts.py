"""Start vectors and held flags of a global-fit request (route glue).

A start entry may be ``null``: that parameter starts from the automatic
(data-driven) guess of its own dataset, exactly as when no ``p0`` is sent. The UI
needs this to hold ONE parameter at a typed value without turning every other
blank start into the registry default. ``typed`` reports whether the caller chose
a start for a FREE parameter: a held value is the caller's value, not a start the
fit could stall on, so it alone never triggers the stalled-start check.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

__all__ = [
    "check_held_shared_starts",
    "held_rows",
    "resolve_member_start",
    "resolve_start_rows",
    "spec_typed",
]


def held_rows(fixed: Sequence[Any] | None, k: int, n: int) -> list[list[bool]]:
    """``fixed`` as K rows of n flags (broadcast a single row); shape errors
    are left to ``held_slots`` -- this only feeds start derivation."""
    if fixed is None:
        return [[False] * n for _ in range(k)]
    if all(isinstance(v, list) for v in fixed):
        rows = [list(r) for r in fixed if isinstance(r, list)]
    else:
        rows = [[bool(v) for v in fixed if not isinstance(v, list)]] * k
    return [r if len(r) == n else [False] * n for r in rows[:k]] + [[False] * n] * (k - len(rows))


def resolve_start_rows(
    p0: Sequence[Any] | None,
    k: int,
    n: int,
    held: list[list[bool]],
    auto_rows: Callable[[], list[list[float]]],
) -> tuple[list[list[float]], bool]:
    """K start rows of n values from a ``p0`` (one vector or one per dataset, null =
    automatic) and whether the caller typed a start for any free parameter."""
    if p0 is None:
        return auto_rows(), False
    rows: list[list[float | None]]
    if all(isinstance(v, list) for v in p0):
        rows = [list(r) for r in p0 if isinstance(r, list)]
        if len(rows) != k:
            raise ValueError(f"p0 needs one start vector per dataset ({k}), got {len(rows)}")
    else:
        rows = [[v for v in p0 if not isinstance(v, list)]] * k
    for row in rows:
        if len(row) != n:
            raise ValueError(f"p0 must have {n} values (one per parameter), got {len(row)}")
    typed = any(
        v is not None and not held[i][j] for i, row in enumerate(rows) for j, v in enumerate(row)
    )
    auto = auto_rows() if any(v is None for row in rows for v in row) else []
    return [_fill(row, auto[i] if auto else []) for i, row in enumerate(rows)], typed


def _fill(row: Sequence[float | None], auto: Sequence[float]) -> list[float]:
    """``row`` with each null replaced by the automatic value at its position."""
    return [float(v) if v is not None else float(auto[j]) for j, v in enumerate(row)]


def resolve_member_start(
    p0: Sequence[float | None] | None, n: int, i: int, auto: Callable[[], Sequence[float]]
) -> list[float]:
    """One per-dataset model's start row (null entries automatic)."""
    if p0 is None:
        return [float(v) for v in auto()]
    if len(p0) != n:
        raise ValueError(f"dataset {i}: p0 must have {n} values (one per parameter), got {len(p0)}")
    return _fill(p0, auto() if any(v is None for v in p0) else [])


def spec_typed(spec: Any) -> bool:
    """Did this per-dataset spec give a start for any FREE parameter?"""
    if spec.p0 is None:
        return False
    held = spec.fixed or [False] * len(spec.p0)
    return any(v is not None and not (j < len(held) and held[j]) for j, v in enumerate(spec.p0))


def check_held_shared_starts(
    p0: Sequence[Any] | None,
    fixed: Sequence[Any] | None,
    groups: Sequence[dict[str, Any]],
    names: Sequence[str],
) -> None:
    """Refuse a HELD shared parameter whose typed starts differ between its datasets.

    A held value is the caller's value; a shared parameter has one slot, so two
    different typed starts have no single meaning (the fit used to hold their
    mean, a number nobody typed). One start for the whole parameter (a single
    ``p0`` vector, or the same value in every dataset's row) is accepted, and
    so is none at all (every row null).
    """
    if p0 is None or not groups or not all(isinstance(v, list) for v in p0):
        return
    k, n = len(p0), len(names)
    held = held_rows(fixed, k, n)
    for g in groups:
        j, ds = int(g["param_idx"]), [d for d in g["datasets"] if d < k]
        if not ds or not all(held[d][j] for d in ds):
            continue
        starts = [p0[d][j] if j < len(p0[d]) else None for d in ds]
        if any(v != starts[0] for v in starts):
            raise ValueError(
                f"{names[j]} is shared and held, but its start differs between datasets "
                f"({', '.join('blank' if v is None else f'{v:g}' for v in starts)}); "
                "give one value for it, since a held parameter keeps exactly the value you type"
            )
