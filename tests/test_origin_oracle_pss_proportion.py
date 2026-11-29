"""Proportion power and sample size: OriginPro's own engine, frozen (oracle case
``pss_proportion_engine``, ``tests/fixtures/origin_oracle/pss_proportion.json``).

The menu commands are LabTalk-less and call no ``ocmath_*`` function, but the plain routines
behind them (``OriginLab\\report_utils.c``: ``pss_one_sample_proportion_test_power``,
``pss_two_sample_proportion_test_power``, ``pss_proportion_test_samplesize``) are callable from
Origin C. The formulas are re-implemented here from that shipped source, independently of
quantized, and must equal the frozen answers; quantized's own ``proportion_power`` (Cohen's h
arcsine) is a DIFFERENT, documented convention and is pinned as such."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from scipy.stats import norm

from quantized.calc.stats_power import cohens_h, proportion_power

DOC: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "origin_oracle" / "pss_proportion.json").read_text(
        encoding="utf-8"
    )
)
STEPS: list[dict[str, Any]] = DOC["steps"]
ALPHA = DOC["alpha"]
OK_STEPS = [s for s in STEPS if s["codes"] == [0, 0, 0]]


def origin_power(kind: int, p_null: float, p_alt: float, tail: int, n: float) -> float:
    """The shipped formulas (tail 0 two-sided, 1 less, 2 greater), unpooled variance."""
    if kind == 1:  # one-sample: dP1 = alternative, dP2 = null
        p1, p2 = p_alt, p_null
        s1, s2 = np.sqrt(p1 * (1 - p1) / n), np.sqrt(p2 * (1 - p2) / n)
        if tail == 0:
            z = abs(norm.ppf(ALPHA / 2))
            return float(1 - norm.cdf((p2 - p1 + z * s2) / s1) + norm.cdf((p2 - p1 - z * s2) / s1))
        z = abs(norm.ppf(ALPHA))
        if tail == 1:
            return float(norm.cdf((p2 - p1 - z * s2) / s1))
        return float(1 - norm.cdf((p2 - p1 + z * s2) / s1))
    p1, p2 = p_null, p_alt  # two-sample: group 1 = null, group 2 = alternative
    pc = (p1 + p2) / 2
    sc = np.sqrt(2 * pc * (1 - pc) / n)
    s12 = np.sqrt(p1 * (1 - p1) / n + p2 * (1 - p2) / n)
    if tail == 0:
        z = abs(norm.ppf(ALPHA / 2))
        return float(1 - norm.cdf((p1 - p2 + z * sc) / s12) + norm.cdf((p1 - p2 - z * sc) / s12))
    z = abs(norm.ppf(ALPHA))
    if tail == 1:
        return float(1 - norm.cdf((p1 - p2 + z * sc) / s12))
    return float(norm.cdf((p1 - p2 - z * sc) / s12))


def test_seven_steps_six_valid_one_refused() -> None:
    assert [s["tag"] for s in STEPS] == list("abcdefg")
    assert len(OK_STEPS) == 6
    g = STEPS[-1]  # two-sample "less" with group 1 above group 2: no sample size exists
    assert g["codes"] == [0, 2870, 0]
    assert g["size_for_power"][:5] == [0, 0, 0, 0, 0]
    assert all(v is None for v in g["actual_power"][:5])


@pytest.mark.parametrize("step", OK_STEPS, ids=lambda s: s["tag"])
def test_power_at_size_matches_the_shipped_formula(step: dict[str, Any]) -> None:
    got = [
        origin_power(step["kind"], step["null"], step["alt"], step["tail"], n)
        for n in DOC["sizes"]
    ]
    np.testing.assert_allclose(got, step["power_at_size"], rtol=0, atol=1e-13)


@pytest.mark.parametrize("step", OK_STEPS, ids=lambda s: s["tag"])
def test_sample_size_is_the_smallest_n_that_reaches_the_power(step: dict[str, Any]) -> None:
    def power(n: int) -> float:
        return origin_power(step["kind"], step["null"], step["alt"], step["tail"], n)

    for target, n, actual in zip(
        DOC["powers"], step["size_for_power"][:5], step["actual_power"][:5], strict=True
    ):
        n = int(n)
        assert power(n) >= target > power(n - 1)
        assert actual == pytest.approx(power(n), abs=1e-13)


def test_quantized_uses_a_different_convention_and_the_gap_is_pinned() -> None:
    """Cohen's h (arcsine) is not Origin's unpooled-normal approximation: quantized's
    ``proportion_power`` differs from Origin's frozen answer by about 0.01 at n = 50."""
    step = next(s for s in OK_STEPS if s["tag"] == "a")  # one sample, 0.5 against 0.65, two-sided
    i = DOC["sizes"].index(50)
    origin = step["power_at_size"][i]
    ours = proportion_power(cohens_h(0.65, 0.5), 50, alpha=ALPHA, tails=2)
    assert origin == pytest.approx(0.567169, abs=1e-6)
    assert ours == pytest.approx(0.57714, abs=1e-4)
    assert abs(ours - origin) > 0.005
