"""Kaplan-Meier median when survival is exactly one half, in both tools.

The expected median is worked out in exact fractions, so no rounding of the
product-limit estimate can decide it.
"""

from __future__ import annotations

from fractions import Fraction

import numpy as np
import pytest

from quantized.calc.stats_life import fit_life


def _exact_median(time: list[int], failed: list[int]) -> float:
    """First failure time with S(t) <= 1/2 in exact arithmetic; inf if never."""
    surv = Fraction(1)
    for t in sorted({t for t, f in zip(time, failed, strict=True) if f}):
        at_risk = sum(u >= t for u in time)
        deaths = sum(u == t and f == 1 for u, f in zip(time, failed, strict=True))
        surv *= Fraction(at_risk - deaths, at_risk)
        if surv <= Fraction(1, 2):
            return float(t)
    return float("inf")


_SAMPLES: list[tuple[list[int], list[int]]] = [
    (list(range(1, n + 1)), [1] * n) for n in (10, 18, 20, 21, 22, 24, 28, 30, 40, 200)
]
# with censoring and ties; the last one never reaches one half
_SAMPLES += [
    ([1, 2, 3, 4, 5, 6, 7, 8], [1, 1, 0, 0, 1, 1, 1, 1]),
    ([1, 1, 2, 3, 3, 4, 6, 6, 9, 12], [1, 0, 1, 1, 1, 0, 1, 1, 1, 0]),
    ([1, 2, 3, 4, 5, 6], [1, 1, 0, 0, 0, 0]),
]


@pytest.mark.parametrize(("time", "failed"), _SAMPLES)
def test_both_kaplan_meier_tools_give_the_exact_median(time: list[int], failed: list[int]) -> None:
    """20 units failing at 1..20 have S(10) = 1/2, so the median is 10. The
    Survival test reported 11 (its product was 0.5 plus a rounding error)."""
    pytest.importorskip("lifelines", minversion="0.27")
    from quantized.calc.stats_survival import kaplan_meier

    want = _exact_median(time, failed)
    t, f = np.array(time, float), np.array(failed, float)
    assert kaplan_meier(t, f)["medianSurvival"] == want
    life = fit_life(t, 1.0 - f)["kaplan_meier"]["median"]
    assert life == (None if np.isinf(want) else want)
