"""The expression part of a top X axis (``kind == "expr"``): its compiled function, the valid
monotonic stretch of the bottom axis, and the numeric inverse. Split out of ``calc.axis_top``
(500-line ceiling); a line-for-line port of the same helpers in ``frontend/src/lib/axisTop.ts``.
Pure.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping
from functools import lru_cache
from typing import Any

from quantized.calc.axis_expr import compile_expr

# An ``expr`` axis samples the bottom axis this many times to find its valid,
# monotonic stretch; mirrors EXPR_SAMPLES in axisTop.ts.
EXPR_SAMPLES = 400
# ... and trims a same-sign stretch to at most this change in magnitude (the end
# next to a pole is cut back), so ticks do not crowd where the value explodes.
EXPR_MAX_RATIO = 20.0
_EXPR_BISECT = 80


def expr_of(top: Mapping[str, Any]) -> Callable[[float], float] | None:
    src = top.get("expr")
    return _compiled(src) if isinstance(src, str) else None


@lru_cache(maxsize=64)
def _compiled(src: str) -> Callable[[float], float] | None:
    try:
        return compile_expr(src)
    except ValueError:
        return None


def expr_span(
    fn: Callable[[float], float], lo: float, hi: float, trim: bool = True
) -> tuple[float, float] | None:
    """The longest stretch of [lo, hi] (sampled) where ``fn`` is finite and
    strictly monotonic; a tie keeps the later one (the positive side of a pole). ``trim`` False
    keeps a pole-free stretch whole (a log axis spans many decades)."""
    if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo):
        return None
    n = EXPR_SAMPLES
    xs = [lo + (hi - lo) * i / (n - 1) for i in range(n)]
    ys = [fn(x) for x in xs]
    best: tuple[float, float] | None = None
    start, direction = 0, 0
    for i in range(1, n + 1):
        d = 0
        if i < n and math.isfinite(ys[i]) and math.isfinite(ys[i - 1]):
            d = (ys[i] > ys[i - 1]) - (ys[i] < ys[i - 1])
        if i < n and d != 0 and (direction in (0, d)):
            direction = d
            continue
        if i - 1 > start and (best is None or xs[i - 1] - xs[start] >= best[1] - best[0]):
            best = (xs[start], xs[i - 1])
        start, direction = (i - 1, d) if d != 0 else (i, 0)
    return (_trim_to_ratio(fn, best) if trim else best) if best else None


def _trim_to_ratio(fn: Callable[[float], float], span: tuple[float, float]) -> tuple[float, float]:
    lo, hi = span
    flo, fhi = fn(lo), fn(hi)
    if not flo * fhi > 0:
        return span
    big_is_lo = abs(flo) > abs(fhi)
    cap = EXPR_MAX_RATIO * min(abs(flo), abs(fhi))
    if max(abs(flo), abs(fhi)) <= cap:
        return span
    a, c = (lo, hi) if big_is_lo else (hi, lo)  # |f(a)| > cap >= |f(c)|
    for _ in range(_EXPR_BISECT):
        mid = (a + c) / 2
        if abs(fn(mid)) > cap:
            a = mid
        else:
            c = mid
    return (c, hi) if big_is_lo else (lo, c)


def expr_inverse(fn: Callable[[float], float], t: float, span: tuple[float, float]) -> float:
    lo, hi = span
    flo, fhi = fn(lo), fn(hi)
    if not (math.isfinite(t) and min(flo, fhi) <= t <= max(flo, fhi)):
        return math.nan
    rising = fhi > flo
    for _ in range(_EXPR_BISECT):
        mid = (lo + hi) / 2
        if (fn(mid) < t) == rising:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2
