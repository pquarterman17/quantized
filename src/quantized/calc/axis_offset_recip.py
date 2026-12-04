"""Origin's "Offset reciprocal" scale on export: a value ``v`` sits at ``-1 / (v + c)``.

The twin of ``frontend/src/lib/axisOffsetRecip.ts``, pinned from both sides by
``tests/fixtures/wire/axis_offset_recip.json``. ``c`` is typed (``AxisFormat.recipOffset``; the
offset Origin stores is not read from a file). The domain is ``v + c > 0``: a value outside it
is not drawn and a typed limit outside it is dropped to auto. Pure apart from the matplotlib
objects it is handed.
"""

from __future__ import annotations

import math
import weakref
from typing import TYPE_CHECKING, Any

import numpy as np
from matplotlib.ticker import FuncFormatter, NullFormatter, NullLocator

from quantized.calc.axis_prob_thin import PROB_MIN_GAP_PX
from quantized.calc.axis_scales import (
    _axis_room_px,
    _FuncLocator,
    _p12,
    nice_step,
    plain_label,
)

if TYPE_CHECKING:
    from numpy.typing import NDArray

__all__ = [
    "apply_offset_recip",
    "in_recip_domain",
    "recip_auto_range",
    "recip_backward",
    "recip_forward",
    "recip_offset_of",
    "recip_ticks",
]

_EPS = 1e-9
_RECIP_AXES: weakref.WeakKeyDictionary[Any, float] = weakref.WeakKeyDictionary()


def recip_offset_of(axis: Any) -> float | None:
    """The offset ``apply_offset_recip`` made ``axis`` an Offset reciprocal axis with, else None."""
    return _RECIP_AXES.get(axis)


def in_recip_domain(v: float, c: float) -> bool:
    return math.isfinite(v) and v + c > 0


def recip_forward(v: float, c: float) -> float:
    return -1.0 / (v + c) if in_recip_domain(v, c) else math.nan


def recip_backward(z: float, c: float) -> float:
    return -1.0 / z - c if z < 0 else math.nan


def recip_auto_range(lo: float | None, hi: float | None, c: float) -> tuple[float, float]:
    """The auto range over in-domain data: out to the nearest nice values, never past the domain."""
    if lo is None or hi is None:
        return _p12(1 - c), _p12(10 - c)
    step = nice_step((hi - lo) / 5)
    a = _p12(math.floor(lo / step + _EPS) * step)
    b = _p12(math.ceil(hi / step - _EPS) * step)
    if not in_recip_domain(a, c):
        a = lo
    return (a, b) if b > a else (a, _p12(a + step))


def recip_ticks(vmin: float, vmax: float, c: float, room: float | None = None) -> list[float]:
    """The majors in ``[vmin, vmax]``: 1-2-5 steps of the value, thinned from the stretched (low)
    end so no two sit closer than ``PROB_MIN_GAP_PX`` on an axis ``room`` px long."""
    lo, hi = min(vmin, vmax), max(vmin, vmax)
    if not hi > lo:
        return []
    step = nice_step((hi - lo) / 6)
    allv: list[float] = []
    n = math.ceil(lo / step - _EPS)
    while n <= math.floor(hi / step + _EPS) and len(allv) < 200:
        v = _p12(n * step)
        if in_recip_domain(v, c):
            allv.append(v)
        n += 1
    if room is None or not room > 0 or len(allv) < 3:
        return allv
    span = abs(recip_forward(hi, c) - recip_forward(lo, c))
    if not span > 0:
        return allv
    kept: list[float] = []
    for v in allv:
        z = recip_forward(v, c)
        if all(
            abs(z - recip_forward(k, c)) * (room / span) >= PROB_MIN_GAP_PX - 1e-9 for k in kept
        ):
            kept.append(v)
    return kept


def apply_offset_recip(ax: Any, which: str, axis: Any, c: float) -> None:
    """Make ``ax``'s ``which`` axis an Offset reciprocal one (positions, range, majors)."""
    data = ax.get_lines()
    vals: list[float] = []
    for line in data:
        arr = np.asarray(line.get_xdata() if which == "x" else line.get_ydata(), dtype=float)
        vals.extend(float(v) for v in arr if in_recip_domain(float(v), c))
    lo, hi = recip_auto_range(min(vals) if vals else None, max(vals) if vals else None, c)

    def fwd(v: Any) -> NDArray[np.float64]:
        arr = np.asarray(v, dtype=float)
        ok = arr + c > 0
        return np.asarray(np.where(ok, -1.0 / np.where(ok, arr + c, 1.0), np.nan), dtype=float)

    def bwd(z: Any) -> NDArray[np.float64]:
        arr = np.asarray(z, dtype=float)
        ok = arr < 0
        return np.asarray(np.where(ok, -1.0 / np.where(ok, arr, -1.0) - c, np.nan), dtype=float)

    (ax.set_xscale if which == "x" else ax.set_yscale)("function", functions=(fwd, bwd))
    axis.set_major_locator(_FuncLocator(lambda a, b: recip_ticks(a, b, c, _axis_room_px(axis))))
    axis.set_major_formatter(FuncFormatter(lambda v, _p=None: plain_label(v)))
    axis.set_minor_locator(NullLocator())
    axis.set_minor_formatter(NullFormatter())
    (ax.set_xlim if which == "x" else ax.set_ylim)(lo, hi)
    _RECIP_AXES[axis] = c
