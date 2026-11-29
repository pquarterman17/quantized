"""The pure math of a broken linear Y axis: numpy only, no matplotlib.

``calc.axis_breaks`` draws the break on a matplotlib axes and re-exports these; a
module that only needs the math (a request validator, the statistics plots'
``calc.statplots_breaks``) imports it from here, so loading it never pulls
matplotlib into the app's startup (``tests/test_startup_imports.py``). The screen
half is ``frontend/src/lib/axisBreaks.ts``; both read
``tests/fixtures/wire/axis_breaks.json``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "BREAK_GAP_FRACTION",
    "BREAK_TARGET_TICKS",
    "MAX_AXIS_BREAKS",
    "Breaks",
    "auto_break_step",
    "break_auto_range",
    "break_backward",
    "break_forward",
    "break_gap",
    "break_ticks",
    "elide",
    "nice_break_step",
    "normalize_breaks",
    "unelide",
]

Breaks = Sequence[tuple[float, float]]

# The share of the KEPT data span one break's gap occupies.
BREAK_GAP_FRACTION = 0.04
# Major ticks aimed at across the kept span when no increment is typed.
BREAK_TARGET_TICKS = 6
MAX_AXIS_BREAKS = 4


def normalize_breaks(raw: Any) -> list[tuple[float, float]]:
    """``raw`` as a valid break list -- finite ``[lo, hi]`` pairs with
    ``lo < hi``, sorted and non-overlapping, at most :data:`MAX_AXIS_BREAKS`.
    An invalid entry is dropped, never repaired (``normalizeBreaks``)."""
    if not isinstance(raw, (list, tuple)):
        return []
    pairs: list[tuple[float, float]] = []
    for b in raw:
        if not isinstance(b, (list, tuple)) or len(b) != 2:
            continue
        if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in b):
            continue
        lo, hi = float(b[0]), float(b[1])
        if math.isfinite(lo) and math.isfinite(hi) and lo < hi:
            pairs.append((lo, hi))
    pairs.sort(key=lambda p: p[0])
    out: list[tuple[float, float]] = []
    for b in pairs:
        if len(out) < MAX_AXIS_BREAKS and (not out or b[0] >= out[-1][1]):
            out.append(b)
    return out


def elide(v: float, breaks: Breaks) -> float:
    """``v`` with every elided stretch below it removed (the gap not yet
    added): the coordinate along the KEPT axis."""
    out = v
    for lo, hi in breaks:
        out -= min(max(v - lo, 0.0), hi - lo)
    return out


def unelide(c: float, breaks: Breaks) -> float:
    """The inverse of :func:`elide`; a coordinate sitting exactly on a break
    maps to its LOWER edge."""
    out = c
    for lo, hi in breaks:
        if out > lo:
            out += hi - lo
    return out


def break_gap(breaks: Breaks, data_min: float, data_max: float) -> float:
    """The gap one break occupies, in data units: a fixed share of the kept
    span of the drawn data (1 when that span is degenerate)."""
    kept = elide(data_max, breaks) - elide(data_min, breaks)
    return BREAK_GAP_FRACTION * (kept if kept > 0 and math.isfinite(kept) else 1.0)


def break_forward(v: Any, breaks: Breaks, gap: float) -> NDArray[np.float64]:
    """Data value -> position along the broken axis: the kept coordinate plus
    ``gap`` per break passed; inside a break the value runs linearly across
    the gap. Vectorized (matplotlib hands arrays)."""
    arr = np.asarray(v, dtype=float)
    out = np.array(arr, dtype=float, copy=True)
    for lo, hi in breaks:
        out = out - np.minimum(np.maximum(arr - lo, 0.0), hi - lo)
        out = out + gap * np.clip((arr - lo) / (hi - lo), 0.0, 1.0)
    return np.asarray(out, dtype=float)


def break_backward(p: Any, breaks: Breaks, gap: float) -> NDArray[np.float64]:
    """The inverse of :func:`break_forward`: a position inside a gap maps back
    into the elided stretch."""
    pos = np.asarray(p, dtype=float)
    out = np.array(pos, dtype=float, copy=True)
    done = np.zeros(pos.shape, dtype=bool)
    shift = 0.0  # position minus value just below the break being tested
    for lo, hi in breaks:
        at = lo + shift
        below = ~done & (pos <= at)
        out = np.where(below, pos - shift, out)
        done |= below
        inside = ~done & (pos < at + gap)
        out = np.where(inside, lo + (pos - at) / gap * (hi - lo), out)
        done |= inside
        shift += gap - (hi - lo)
    return np.asarray(np.where(done, out, pos - shift), dtype=float)


def nice_break_step(span: float, target: int = BREAK_TARGET_TICKS) -> float:
    """A 1-2-5 step for ``span`` at about ``target`` intervals."""
    if not (span > 0) or not math.isfinite(span):
        return 1.0
    raw = span / target
    mag = 10.0 ** math.floor(math.log10(raw))
    residual = raw / mag
    return (1 if residual < 1.5 else 2 if residual < 3 else 5 if residual < 7 else 10) * mag


def _shortest_segment(lo: float, hi: float, breaks: Breaks) -> float:
    """The shortest visible stretch of ``[lo, hi]`` between breaks, or inf
    when none is cut (``shortestSegment``)."""
    shortest = math.inf
    start = lo
    for b_lo, b_hi in breaks:
        if b_hi <= lo or b_lo >= hi:
            continue
        if b_lo > start:
            shortest = min(shortest, b_lo - start)
        start = max(start, b_hi)
    if hi > start and shortest != math.inf:
        shortest = min(shortest, hi - start)
    return shortest


def auto_break_step(lo: float, hi: float, breaks: Breaks) -> float:
    """The automatic step of a broken axis (``autoBreakStep``): 1-2-5 for the
    KEPT span, finer when the shortest segment would get barely one tick, but
    never above about four times the usual tick count."""
    kept = elide(hi, breaks) - elide(lo, breaks)
    base = nice_break_step(kept)
    shortest = _shortest_segment(lo, hi, breaks)
    if not math.isfinite(shortest):
        return base
    finest = nice_break_step(kept, 4 * BREAK_TARGET_TICKS)
    return max(finest, min(base, nice_break_step(shortest, 3)))


def break_ticks(lo: float, hi: float, breaks: Breaks, step: float | None = None) -> list[float]:
    """Major ticks of a broken axis showing ``[lo, hi]``: whole multiples of
    the step (the typed increment, else :func:`auto_break_step`), never
    inside a break nor on its edge, where the break marks are drawn
    (``breakTicks``: a label there sat under the marks)."""
    if not (math.isfinite(lo) and math.isfinite(hi)) or not hi > lo:
        return []
    typed = step is not None and step > 0 and math.isfinite(step)
    st = float(step) if typed and step is not None else auto_break_step(lo, hi, breaks)
    first = math.ceil(lo / st - 1e-9)
    last = math.floor(hi / st + 1e-9)
    if last - first > 2000:
        return []
    out: list[float] = []
    for k in range(first, last + 1):
        v = float(f"{k * st:.12g}")
        if not any(b_lo <= v <= b_hi for b_lo, b_hi in breaks):
            out.append(v)
    return out


def break_auto_range(data_min: float, data_max: float, breaks: Breaks) -> tuple[float, float]:
    """The auto range of a broken axis: 10% of the KEPT span each side, never
    across zero (the canvas' soft zero)."""
    c_lo = elide(data_min, breaks)
    c_hi = elide(data_max, breaks)
    pad = ((c_hi - c_lo) if c_hi > c_lo else (abs(c_hi) or 1.0)) * 0.1
    lo = unelide(c_lo - pad, breaks)
    hi = unelide(c_hi + pad, breaks)
    return (0.0 if data_min >= 0 and lo < 0 else lo, 0.0 if data_max <= 0 and hi > 0 else hi)
