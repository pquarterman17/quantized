"""The stalled-start check for a global fit (same predicate as ``/fit``).

Pure calc layer. :func:`flag_stalled_global` runs
``fit_start_fallback.flag_stalled_user_start`` on a global fit made from the
caller's own start rows: when the fit is poor against the POOLED noise floor of
every dataset and the automatic or catalogue start reaches a residual at least
``STALL_FACTOR`` times lower, the result keeps the caller's parameters but is
reported unconverged (``exitFlag`` 0) with a warning. Nothing is replaced.

A parameter the caller held keeps the caller's value in every alternative start
(as ``/fit`` does), so the comparison is between fits of the same problem.
Starts are datasets x parameters matrices; ``present`` marks the slots a
dataset's own model has (per-dataset models fit over the union of names).
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .fit_metrics import exact_fit_ss
from .fit_start_fallback import FitRun, flag_stalled_user_start, pooled_fit_is_poor

__all__ = ["flag_stalled_global", "held_mask"]

Rows = Sequence[Sequence[float]]


def held_mask(held: Any, k: int, p: int) -> np.ndarray:
    """``held`` (one flag vector for every dataset, or one per dataset) as k x p."""
    if held is None:
        return np.zeros((k, p), dtype=bool)
    arr = np.asarray(held, dtype=bool)
    return np.array(np.broadcast_to(arr, (k, p)) if arr.ndim == 1 else arr, dtype=bool)


def _held_builder(
    build: Callable[[], Rows], keep_held: Callable[[Rows], Rows]
) -> Callable[[], Rows]:
    return lambda: keep_held(build())


def flag_stalled_global(
    run: FitRun,
    result: dict[str, Any],
    auto_start: Callable[[], Rows],
    p0_catalogue: Sequence[float] | Rows | None,
    series: Sequence[tuple[ArrayLike, ArrayLike]],
    *,
    weighted: bool = False,
    held: Any = None,
    user_rows: Rows | None = None,
    present: ArrayLike | None = None,
    extra_starts: Sequence[tuple[str, Callable[[], Rows]]] = (),
) -> dict[str, Any]:
    """``result`` (from ``run(user rows)``) with ``exitFlag`` 0 if it stalled.

    ``p0_catalogue`` is one row (every dataset's model is the same) or one row per
    dataset, or None for a model with no catalogue start (a custom equation): the
    automatic start is then the only alternative. ``user_rows``
    (the caller's own start) is needed when ``held`` flags anything and as the
    scale of the runaway test when there is no catalogue. ``extra_starts`` are further
    ``(label, rows())`` alternatives, built only when the fit is poor (held values still kept).
    """
    k = len(series)
    scale_rows: Any = p0_catalogue if p0_catalogue is not None else user_rows
    if scale_rows is None:
        raise ValueError("a fit with no catalogue start needs the caller's start rows")
    p = int(np.asarray(scale_rows, dtype=float).shape[-1])
    mask = held_mask(held, k, p)
    if bool(mask.any()):
        if user_rows is None:
            raise ValueError("a held parameter needs the caller's start rows")
        own = np.asarray(user_rows, dtype=float)

        def keep_held(rows: Rows) -> list[list[float]]:
            got = np.asarray(rows, dtype=float)
            return np.where(mask, own, got).tolist()  # type: ignore[no-any-return]
    else:

        def keep_held(rows: Rows) -> list[list[float]]:
            return [[float(v) for v in r] for r in rows]

    catalogue: list[list[float]] = []
    if p0_catalogue is not None:
        cat = np.asarray(p0_catalogue, dtype=float)
        catalogue = keep_held([cat.tolist()] * k if cat.ndim == 1 else cat.tolist())
    empty = np.empty(0)
    exact = 0.0 if weighted else sum(exact_fit_ss(ys) for _, ys in series)
    return flag_stalled_user_start(
        lambda start: run(keep_held(start)), result, lambda: keep_held(auto_start()),
        catalogue, empty, empty, weighted=weighted, use_catalogue=p0_catalogue is not None,
        extra_starts=[(label, _held_builder(build, keep_held)) for label, build in extra_starts],
        is_poor=lambda r: float(np.sum(r["chiSq"])) > exact and pooled_fit_is_poor(
            r, scale_rows, series, weighted=weighted, present=present),
    )
