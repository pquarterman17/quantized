"""The numbers of a box under each quantile and whisker rule, held to
``tests/fixtures/wire/box_rule.json`` (shared with ``frontend/src/lib/boxRule.test.ts``):
Origin's own percentile read-back, and the whisker rules."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.box_rule import check_rule, default_k, percentile
from quantized.calc.statplots import box_stats

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "box_rule.json"
FIX = json.loads(FIXTURE.read_text(encoding="utf-8"))
NAMES = ("avg", "nearest", "edf", "weibull", "np")


@pytest.mark.parametrize("row", FIX["quantile"], ids=lambda r: f"n{len(r['values'])}")
def test_percentiles_equal_origins_read_back(row: dict) -> None:
    v = np.array(row["values"], float)
    for nm in NAMES:
        got = [percentile(v, p, nm) for p in row["percents"]]
        assert got == pytest.approx(row["origin"][nm], rel=1e-9, abs=1e-12), nm
    linear = [percentile(v, p, "linear") for p in row["percents"]]
    assert linear == pytest.approx(row["linear"], rel=1e-12)


def _case_id(c: dict) -> str:
    return f"n{len(c['values'])}-{json.dumps(c['rule'], sort_keys=True)}"


@pytest.mark.parametrize("case", FIX["boxes"], ids=_case_id)
def test_box_stats_under_each_rule(case: dict) -> None:
    b = box_stats(np.array(case["values"], float), rule=case["rule"] or None)
    e = case["expect"]
    for k in ("q1", "median", "q3", "whislo", "whishi", "mean"):
        assert b[k] == pytest.approx(e[k], rel=1e-9, abs=1e-12), k
    assert b["n"] == e["n"]
    assert b["fliers"] == pytest.approx(e["fliers"])


def test_no_rule_and_the_default_rule_are_the_same_numbers() -> None:
    """A user's own data keep today's numbers: linear quartiles, 1.5 x IQR whiskers."""
    v = np.array([1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048.0])
    a, b = box_stats(v), box_stats(v, rule={})
    for k in ("q1", "median", "q3", "whislo", "whishi", "fliers", "mean"):
        assert a[k] == b[k], k
    assert (a["q1"], a["q3"]) == (float(np.percentile(v, 25)), float(np.percentile(v, 75)))
    assert "rule" not in a


def test_origins_default_draws_the_q3_numpy_does_not() -> None:
    """The 12-value column of F-603: Origin's Q3 is 384, numpy's linear rule gives 320."""
    v = np.array([1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048.0])
    assert box_stats(v, rule={"quantile": "avg"})["q3"] == 384.0
    assert box_stats(v)["q3"] == 320.0


BAD_RULES = [
    {"quantile": "x"}, {"whisker": "x"}, {"k": -1}, {"lo": 90, "hi": 10}, {"k": float("nan")},
]


@pytest.mark.parametrize("rule", BAD_RULES)
def test_a_wrong_rule_is_an_error(rule: dict) -> None:
    with pytest.raises(ValueError):
        check_rule(rule)


def test_a_mean_sd_or_se_rule_without_a_coefficient_is_one_not_one_and_a_half() -> None:
    """The default coefficient depends on the whisker kind (1.5 x IQR, 1 x SD, 1 x SE)."""
    assert check_rule({"whisker": "sd"})["k"] == 1.0
    assert check_rule({"whisker": "se"})["k"] == 1.0
    assert check_rule({"whisker": "iqr"})["k"] == 1.5
    assert check_rule(None)["k"] == 1.5
    assert default_k("sd") == 1.0 and default_k("iqr") == 1.5
    a = np.array([1, 2, 3, 4, 5, 6, 7, 20], dtype=float)  # mean 6, sample SD 6
    sd = float(a.std(ddof=1))
    b = box_stats(a, rule={"whisker": "sd"})
    assert (b["whislo"], b["whishi"]) == pytest.approx((6 - sd, 6 + sd), abs=1e-12)
    b = box_stats(a, rule={"whisker": "sd", "k": 1.5})
    assert (b["whislo"], b["whishi"]) == pytest.approx((6 - 1.5 * sd, 6 + 1.5 * sd), abs=1e-12)
