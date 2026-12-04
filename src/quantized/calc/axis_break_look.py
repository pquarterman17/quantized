"""How each break of an axis is drawn: gap, share of the axis, own step (numpy only).

Python twin of ``frontend/src/lib/axisBreakLook.ts``; both read
``tests/fixtures/wire/axis_break_look.json``. A break MODEL is a piecewise linear
map of data to position: the part before the first break has slope 1, the part
after break *i* a slope that gives it its typed share, a gap is ``gap`` position
units wide. A break without a typed value keeps ``axis_break_math``'s look, and
such an axis never comes through here.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.axis_break_math import (
    BREAK_GAP_FRACTION,
    Breaks,
    auto_break_step,
)

__all__ = [
    "BreakModel",
    "break_model",
    "model_auto_range",
    "model_backward",
    "model_forward",
    "model_ticks",
    "read_break_look",
]

MAX_BREAK_GAP = 30.0
MAX_BREAK_SHARE = 90.0
MAX_BREAK_TOTAL = 90.0

RowLook = dict[str, float]


def _pos(v: Any, cap: float | None = None) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0:
        return None
    return float(v) if cap is None or v <= cap else None


def read_break_look(raw: Any, breaks: Breaks) -> tuple[bool, list[RowLook | None]]:
    """``raw`` (an untrusted ``breakLook``) read against the valid ``breaks``: whether the X
    axis is one broken axis and, per break, its valid typed values (matched by its ``from``)."""
    src = raw if isinstance(raw, dict) else {}
    rows = src.get("rows")
    items = [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []
    out: list[RowLook | None] = []
    for lo, _hi in breaks:
        row = next(
            (r for r in items if r.get("at") == lo and not isinstance(r.get("at"), bool)), None
        )
        look: RowLook = {}
        if row is not None:
            for key, cap in (("gap", MAX_BREAK_GAP), ("share", MAX_BREAK_SHARE), ("step", None)):
                v = _pos(row.get(key), cap)
                if v is not None:
                    look[key] = v
        out.append(look or None)
    return src.get("one") is True, out


def moves_positions(rows: Sequence[RowLook | None]) -> bool:
    return any(r and ("gap" in r or "share" in r) for r in rows)


@dataclass(frozen=True)
class BreakModel:
    breaks: list[tuple[float, float]]
    gaps: list[float]
    slopes: list[float]
    steps: list[float | None]
    xs: list[float]
    ps: list[float]


def break_model(
    breaks: Breaks, rows: Sequence[RowLook | None], d_min: float, d_max: float
) -> BreakModel:
    """The model of ``breaks`` with ``rows`` for data over ``[d_min, d_max]`` (``breakModel``)."""
    brk = list(breaks)
    n = len(brk)
    length: list[float] = []
    for j in range(n + 1):
        a = d_min if j == 0 else brk[j - 1][1]
        b = d_max if j == n else brk[j][0]
        length.append(max(b - a, 0.0) if math.isfinite(b - a) else 0.0)
    kept = sum(length)
    usable = kept > 0
    share = [
        (rows[j - 1] or {}).get("share", 0.0) / 100 if usable and j > 0 and length[j] > 0 else 0.0
        for j in range(n + 1)
    ]
    gap = [((rows[i] or {}).get("gap", 0.0) / 100 if usable else 0.0) for i in range(n)]
    if sum(share) + sum(gap) >= MAX_BREAK_TOTAL / 100:
        share = [0.0] * (n + 1)
        gap = [0.0] * n
    typed = sum(share) + sum(gap)
    plain = sum(v for j, v in enumerate(length) if not share[j] > 0)
    n_gap = sum(1 for g in gap if g == 0)
    unit = kept if usable else 1.0
    total = (plain + BREAK_GAP_FRACTION * unit * n_gap) / (1 - typed)
    ok = total > 0 and math.isfinite(total)
    gaps = [g * total if ok and g > 0 else BREAK_GAP_FRACTION * unit for g in gap]
    slopes = [share[j] * total / length[j] if ok and share[j] > 0 else 1.0 for j in range(n + 1)]
    xs: list[float] = []
    ps: list[float] = []
    p = brk[0][0]
    for i in range(n):
        xs += [brk[i][0], brk[i][1]]
        ps += [p, p + gaps[i]]
        p += gaps[i]
        if i + 1 < n:
            p += slopes[i + 1] * (brk[i + 1][0] - brk[i][1])
    steps: list[float | None] = [None]
    steps += [(rows[i] or {}).get("step") for i in range(n)]
    return BreakModel(brk, gaps, slopes, steps, xs, ps)


def _interp(
    v: Any, xs: list[float], ys: list[float], slope_lo: float, slope_hi: float
) -> NDArray[np.float64]:
    arr = np.asarray(v, dtype=float)
    inner = np.interp(arr, xs, ys)
    out = np.where(arr < xs[0], ys[0] + slope_lo * (arr - xs[0]), inner)
    return np.asarray(np.where(arr > xs[-1], ys[-1] + slope_hi * (arr - xs[-1]), out), dtype=float)


def model_forward(v: Any, m: BreakModel) -> NDArray[np.float64]:
    """Data value -> position (vectorized: matplotlib hands arrays)."""
    return _interp(v, m.xs, m.ps, 1.0, m.slopes[-1])


def model_backward(p: Any, m: BreakModel) -> NDArray[np.float64]:
    return _interp(p, m.ps, m.xs, 1.0, 1.0 / m.slopes[-1])


def _f(v: float, m: BreakModel) -> float:
    return float(model_forward(v, m))


def _b(p: float, m: BreakModel) -> float:
    return float(model_backward(p, m))


def model_auto_range(d_min: float, d_max: float, m: BreakModel) -> tuple[float, float]:
    """10 % of the kept span each side, never across zero (``modelAutoRange``)."""
    span = _f(d_max, m) - _f(d_min, m)
    for (lo, hi), g in zip(m.breaks, m.gaps, strict=True):
        t1 = min(max((d_max - lo) / (hi - lo), 0.0), 1.0)
        t0 = min(max((d_min - lo) / (hi - lo), 0.0), 1.0)
        span -= g * (t1 - t0)
    p0, p1 = _f(d_min, m), _f(d_max, m)
    pad = (span if span > 0 else (abs(p1) or 1.0)) * 0.1
    lo_v, hi_v = _b(p0 - pad, m), _b(p1 + pad, m)
    return (0.0 if d_min >= 0 and lo_v < 0 else lo_v, 0.0 if d_max <= 0 and hi_v > 0 else hi_v)


def model_ticks(lo: float, hi: float, m: BreakModel, step: float | None = None) -> list[float]:
    """Majors in each part at multiples of its own step, else the axis' (``modelTicks``)."""
    if not (math.isfinite(lo) and math.isfinite(hi)) or not hi > lo:
        return []
    typed = step is not None and step > 0 and math.isfinite(step)
    base = float(step) if typed and step is not None else auto_break_step(lo, hi, m.breaks)
    out: list[float] = []
    n = len(m.breaks)
    for j in range(n + 1):
        a = max(lo, -math.inf if j == 0 else m.breaks[j - 1][1])
        b = min(hi, math.inf if j == n else m.breaks[j][0])
        if not b >= a:
            continue
        st = m.steps[j] or base
        first = math.ceil(a / st - 1e-9)
        last = math.floor(b / st + 1e-9)
        if last - first > 2000:
            return []
        for k in range(first, last + 1):
            v = float(f"{k * st:.12g}")
            if not any(b_lo <= v <= b_hi for b_lo, b_hi in m.breaks):
                out.append(v)
    return out
