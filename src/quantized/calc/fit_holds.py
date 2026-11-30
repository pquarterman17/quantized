"""Held-parameter guard shared by every fit route that accepts ``fixed``.

Pure calc layer. ``calc.fitting.curve_fit`` (the golden-locked port of
MATLAB ``fitting.curveFit``) clips EVERY start into its bounds, held ones
included, so a held value outside its box would silently move while the
result still called it held. ``curve_fit`` is deliberately left as it is
(``calc.batch_fit`` relies on that clipping for auto-guessed starts it may
hold); the route boundaries that take ``fixed`` from a user --
``/api/fitting/fit`` and ``/api/fitting/equation/fit`` -- refuse it instead,
through this one helper.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

__all__ = [
    "check_collapsed_bounds",
    "check_held_starts",
    "check_start_rows",
    "check_vector_lengths",
]


def check_vector_lengths(
    model: str,
    names: Sequence[str],
    **vectors: Sequence[object] | None,
) -> None:
    """Refuse a per-parameter vector whose length is not the model's parameter count.

    ``vectors`` maps a request field (``p0``, ``lower``, ``upper``, ``fixed``) to
    its value (None = not given). Raises ValueError naming the model, its parameter
    count and names, and the offending field and length: a longer or shorter
    vector would otherwise be zipped, broadcast or clipped against the wrong
    parameters.
    """
    for label, vec in vectors.items():
        if vec is not None and len(vec) != len(names):
            raise ValueError(
                f"{model} has {len(names)} parameters ({', '.join(names)}); "
                f"{label} has {len(vec)} values"
            )


def check_held_starts(
    names: Sequence[str] | None,
    p0: Sequence[float],
    fixed: Sequence[bool] | None,
    lower: Sequence[float | None] | None,
    upper: Sequence[float | None] | None,
) -> None:
    """Raise ValueError when a HELD start lies outside its own bounds.

    ``None`` bounds (or ``None`` entries) are open sides. ``names`` labels
    the parameter in the message (``p{k}`` when absent or too short).
    Vector-length problems are left to the caller / ``curve_fit``.
    """
    if fixed is None:
        return
    for k, held in enumerate(fixed):
        if not held or k >= len(p0):
            continue
        lo = lower[k] if lower is not None and k < len(lower) else None
        hi = upper[k] if upper is not None and k < len(upper) else None
        lo_v = -math.inf if lo is None else lo
        hi_v = math.inf if hi is None else hi
        if not lo_v <= p0[k] <= hi_v:
            name = names[k] if names is not None and k < len(names) else f"p{k}"
            raise ValueError(
                f'parameter "{name}" is held at {p0[k]:g}, outside its bounds'
            )


def check_collapsed_bounds(
    names: Sequence[str] | None,
    lower: Sequence[float | None] | None,
    upper: Sequence[float | None] | None,
    fixed: Sequence[bool] | None = None,
) -> None:
    """Raise ValueError when a FREE parameter has min equal to max.

    A zero-width box leaves the bounded solver nothing to move (its transform
    divides by the width), so the fit used to end in a non-finite residual or an
    unexplained non-convergence. Say what to do instead: tick Hold. A held
    parameter is left alone (its start is checked by ``check_held_starts``).
    The UI refuses the same row with the same words (``lib/paramRowCheck``).
    """
    if lower is None or upper is None:
        return
    for k, (lo, hi) in enumerate(zip(lower, upper, strict=False)):
        if lo is None or hi is None or lo != hi or not math.isfinite(lo):
            continue
        if fixed is not None and k < len(fixed) and fixed[k]:
            continue
        name = names[k] if names is not None and k < len(names) else f"p{k}"
        raise ValueError(
            f"{name}: min equals max ({lo:g}), which leaves nothing to fit; "
            "tick Hold to hold it at that value, or widen the range"
        )


def check_start_rows(
    names: Sequence[str] | None,
    p0: Sequence[float],
    fixed: Sequence[bool] | None,
    lower: Sequence[float | None] | None,
    upper: Sequence[float | None] | None,
) -> None:
    """The one pre-fit check of a single parameter row: collapsed range, then held start.

    Every single-dataset fit entry point (``/fit``, ``/equation/fit``, the
    batch and per-level fits, the map-stack fit) calls this instead of the two
    predicates separately, so a free row with min equal to max is refused
    everywhere the global panel refuses it, in the same words.
    """
    check_collapsed_bounds(names, lower, upper, fixed)
    check_held_starts(names, p0, fixed, lower, upper)
