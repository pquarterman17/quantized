"""``/fit``'s tied parameters: which bounds the pre-fit check reads.

The ties themselves live in ``calc.fit_constraints``; this is request shaping.
"""

from __future__ import annotations

from collections.abc import Sequence


def active_ties(constraints: list[str] | None) -> list[str] | None:
    """The constraint list when at least one parameter is tied, else ``None``."""
    return constraints if constraints and any(c.strip() for c in constraints) else None


def free_bounds(
    ties: list[str] | None, bounds: Sequence[float] | None
) -> Sequence[float | None] | None:
    """``bounds`` with a tied parameter's side opened: it is neither started
    nor bounded, so the pre-fit check must not read it."""
    if ties is None or bounds is None:
        return bounds
    return [None if t.strip() else b for t, b in zip(ties, bounds, strict=True)]
