"""A LOG top X axis (item 54): the tick values of a log top axis.

A line-for-line port of ``frontend/src/lib/axisTopLog.ts``. Ticks are decades (1 x 10^k), then 2 and
5, then the other digits, instead of the evenly spaced nice numbers of a linear axis. Only the
choice of tick VALUES changes: where a value sits is still the inverse of the top axis' own map, so
every label stays the true value of the formula. Both renderers read
``tests/fixtures/wire/axis_top_own.json``. Pure.
"""

from __future__ import annotations

import math

__all__ = ["LOG_DIGITS", "log_label", "log_ranked"]

LOG_DIGITS: tuple[tuple[int, ...], ...] = ((1,), (2, 5), (3, 4, 6, 7, 8, 9))


def log_ranked(lo: float, hi: float, ranks: int) -> dict[float, int]:
    """Every ``d x 10^k`` inside [lo, hi] (lo > 0) for a digit of the first ``ranks`` sets, with
    its rank (0 = the decade itself)."""
    out: dict[float, int] = {}
    if not (lo > 0 and hi > lo and math.isfinite(hi)):
        return out
    for k in range(math.floor(math.log10(lo)) - 1, math.ceil(math.log10(hi)) + 1):
        for rank in range(min(ranks, len(LOG_DIGITS))):
            for d in LOG_DIGITS[rank]:
                v = float(f"{d * 10.0**k:.12g}")
                if lo * (1 - 1e-9) <= v <= hi * (1 + 1e-9):
                    out[v] = rank
    return out


def log_label(v: float) -> str:
    """The label of a log tick: plain up to 100000 and down to 0.0001, else ``m e k``."""
    e = math.floor(math.log10(abs(v)) + 1e-9)
    if e >= 6 or e <= -5:
        return f"{float(f'{v / 10.0**e:.3g}'):g}e{e}"
    return f"{float(f'{v:.6g}'):g}"
