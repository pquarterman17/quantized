"""Several M(H) loops in one worksheet: find them so branches are never mixed.

Pure calc layer. A measured file often holds more than one loop: the field is
swept at 2 K, then 4 K, then 6 K (a held column such as the temperature STEPS),
or the same loop is cycled several times (the field sweeps repeat). The loop
analysis picks one ascending and one descending branch from the whole file, so
on such a file it silently pairs branches measured under different conditions.

:func:`detect_loops` cuts the rows into one span per loop, by

* a **held column that steps** (plateaus at distinct levels, e.g. temperature), then
* **repeated full field sweeps** inside each span (4 or more sweeps of at least
  60 % of the field range = 2 or more complete loops).

:func:`count_full_sweeps` is the sweep count alone; ``hysteresis_analysis`` uses it
to refuse a multi-loop input instead of guessing.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = ["LoopDetection", "LoopSpan", "count_full_sweeps", "detect_loops"]

#: A sweep counts as a full one when it covers more than this share of the field range.
_FULL_SWEEP = 0.6
#: A field reversal smaller than this share of the range is noise, not a turning point.
_REVERSAL = 0.1
#: A held column that steps more often than this is not a held condition.
_MAX_LEVELS = 30


@dataclass(frozen=True)
class LoopSpan:
    """Rows ``[start, stop)`` of one loop, and how it was told apart."""

    start: int
    stop: int
    #: ``"single"`` (the whole input), ``"held"`` (a held column steps) or ``"sweeps"``
    how: str
    #: median level of each held column that steps, in this span
    held: dict[str, float] = field(default_factory=dict)
    #: cycle number inside a held level (1-based), 0 when not split by sweeps
    cycle: int = 0


@dataclass(frozen=True)
class LoopDetection:
    spans: list[LoopSpan]
    notes: list[str]


def _turning_points(h: NDArray[np.float64]) -> list[int]:
    """Indices of the field's turning points (zig-zag filter, reversals under 10 % ignored)."""
    n = h.size
    span = float(np.ptp(h))
    if n < 3 or span <= 0:
        return [0, n - 1]
    thr = _REVERSAL * span
    points = [0]
    direction = 0
    ext = 0
    for i in range(1, n):
        if direction == 0:
            if abs(h[i] - h[points[-1]]) > thr:
                direction = 1 if h[i] > h[points[-1]] else -1
                ext = i
        elif direction > 0:
            if h[i] >= h[ext]:
                ext = i
            elif h[ext] - h[i] > thr:
                points.append(ext)
                direction, ext = -1, i
        else:
            if h[i] <= h[ext]:
                ext = i
            elif h[i] - h[ext] > thr:
                points.append(ext)
                direction, ext = 1, i
    if ext != points[-1]:
        points.append(ext)
    if points[-1] != n - 1:
        points.append(n - 1)
    return points


def count_full_sweeps(h: ArrayLike) -> int:
    """Number of full field sweeps (each ascending or descending run across most of the range)."""
    hv = np.asarray(h, dtype=float).ravel()
    hv = hv[np.isfinite(hv)]
    if hv.size < 3:
        return 0
    tp = _turning_points(hv)
    span = float(np.ptp(hv))
    return sum(1 for a, b in zip(tp[:-1], tp[1:], strict=True) if abs(hv[b] - hv[a]) > _FULL_SWEEP * span)  # noqa: E501


#: Instrument housekeeping, never a condition a loop is measured at. A help only: the rule
#: that decides is the one on the data (every piece between steps must hold a whole loop).
_HOUSEKEEPING = re.compile(
    r"heat ?sink|system temp|pressure|\btime\b|time ?stamp|elapsed|\bdate\b|motor|vacuum|chamber",
    re.IGNORECASE,
)

#: A piece between two steps is a loop only when the field sweeps across it at least this often.
_MIN_PIECE_SWEEPS = 2


def _level_breaks(values: NDArray[np.float64], min_rows: int) -> list[int]:
    """Row indices where ``values`` jumps to a new plateau (empty if it only drifts or is noise)."""
    v = values.copy()
    ok = np.isfinite(v)
    if int(ok.sum()) < 2 * min_rows:
        return []
    idx = np.arange(v.size)
    v = np.interp(idx, idx[ok], v[ok])
    span = float(np.ptp(v))
    if span <= 0:
        return []
    d = np.abs(np.diff(v))
    med = float(np.median(d))
    sigma = 1.4826 * float(np.median(np.abs(d - med)))
    thr = max(8.0 * sigma, 5.0 * med, 0.05 * span)
    breaks = [int(i) + 1 for i in np.flatnonzero(d > thr)]
    if len(breaks) + 1 > _MAX_LEVELS:
        return []
    return breaks


def _whole_loops_only(
    hv: NDArray[np.float64], breaks: dict[int, list[str]], n: int
) -> dict[int, list[str]]:
    """Keep only the steps whose pieces each hold a whole loop (two or more full sweeps).

    A piece that is too short to hold a loop (a thermistor creeping to a new reading in the
    last 24 rows of a 400 row loop) is joined to its neighbour by dropping a step beside it.
    """
    cuts = dict(breaks)
    while cuts:
        bounds = [0, *sorted(cuts), n]
        pieces = list(zip(bounds[:-1], bounds[1:], strict=True))
        bad = next(
            (k for k, (a, b) in enumerate(pieces)
             if count_full_sweeps(hv[a:b]) < _MIN_PIECE_SWEEPS),
            None,
        )
        if bad is None:
            break
        del cuts[bounds[bad + 1] if bad == 0 else bounds[bad]]
    return cuts


def _merge_short(breaks: list[int], n: int, min_rows: int) -> list[int]:
    """Drop breaks that would leave a piece of fewer than ``min_rows`` rows."""
    kept: list[int] = []
    prev = 0
    for b in sorted(set(breaks)):
        if b - prev >= min_rows and n - b >= min_rows:
            kept.append(b)
            prev = b
    return kept


def detect_loops(
    h: ArrayLike,
    held: Mapping[str, ArrayLike] | None = None,
    *,
    min_points: int = 20,
) -> LoopDetection:
    """Cut the rows into one span per loop.

    ``held`` maps a held column's name (temperature, ...) to its values, one per
    row of ``h``. Rows with a non-finite field are the caller's to drop first.
    """
    hv = np.asarray(h, dtype=float).ravel()
    n = hv.size
    notes: list[str] = []
    cols: dict[str, NDArray[np.float64]] = {}
    for name, vals in (held or {}).items():
        arr = np.asarray(vals, dtype=float).ravel()
        if arr.size != n:
            raise ValueError(f"held column {name!r} must have one value per row")
        cols[name] = arr

    breaks: dict[int, list[str]] = {}
    for name, arr in cols.items():
        if _HOUSEKEEPING.search(name):
            continue
        for b in _level_breaks(arr, min_points):
            breaks.setdefault(b, []).append(name)
    firm = {b: breaks[b] for b in _merge_short(list(breaks), n, min_points)}
    kept = _whole_loops_only(hv, firm, n)
    cuts = sorted(kept)
    stepping = [name for name in cols if any(name in v for v in kept.values())]
    bounds = [0, *cuts, n]
    held_spans = len(bounds) > 2

    spans: list[LoopSpan] = []
    for s, e in zip(bounds[:-1], bounds[1:], strict=True):
        levels = {name: float(np.nanmedian(cols[name][s:e])) for name in stepping}
        spans.extend(_split_by_sweeps(hv, s, e, "held" if held_spans else "single", levels))
    if held_spans:
        names = ", ".join(stepping)
        notes.append(f"{len(bounds) - 1} loops, told apart by steps in {names}.")
    if any(sp.how == "sweeps" for sp in spans):
        notes.append("Repeated full field sweeps were split into separate loops.")
    return LoopDetection(spans, notes)


def _split_by_sweeps(
    hv: NDArray[np.float64], s: int, e: int, how: str, levels: dict[str, float]
) -> list[LoopSpan]:
    seg = hv[s:e]
    sweeps = count_full_sweeps(seg)
    if sweeps < 4:
        return [LoopSpan(s, e, how, levels)]
    tp = _turning_points(seg)
    span = float(np.ptp(seg))
    starts = [a for a, b in zip(tp[:-1], tp[1:], strict=True) if abs(seg[b] - seg[a]) > _FULL_SWEEP * span]  # noqa: E501
    loops = sweeps // 2
    out: list[LoopSpan] = []
    for k in range(loops):
        a = 0 if k == 0 else starts[2 * k]
        b = e - s if k == loops - 1 else starts[2 * (k + 1)]
        out.append(LoopSpan(s + a, s + b, "sweeps", levels, cycle=k + 1))
    return out
