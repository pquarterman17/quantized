"""Fixed-size SPC subgroups with gaps, against an independent calculation (SC2).

The groups come from ``tests/fixtures/wire/spc_subgroups.json``, the same file the frontend
test builds from a worksheet with blanks and exclusions. Everything expected here is worked
out in this file with plain ``math`` from the published constants (Montgomery, Appendix VI),
never with ``calc.spc_*``.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from quantized.calc.spc_charts import control_chart

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "spc_subgroups.json").read_text("utf-8")
)
GROUPS: list[list[float | None]] = FIX["groups"]
USED = [[v for v in g if v is not None] for g in GROUPS]
KEPT = [i for i, g in enumerate(USED) if g]
D2 = {2: 1.128, 3: 1.693}
C4 = {2: 0.7979, 3: 0.8862}
D4 = {2: 3.267, 3: 2.574}


def _sd(g: list[float]) -> float:
    m = sum(g) / len(g)
    return math.sqrt(sum((v - m) ** 2 for v in g) / (len(g) - 1))


def _limits(chart: str, positions: list[int]) -> tuple[float, float]:
    """(centre, sigma-hat) from the subgroups at ``positions``."""
    gs = [USED[i] for i in positions if USED[i]]
    centre = sum(sum(g) for g in gs) / sum(len(g) for g in gs)
    many = [g for g in gs if len(g) > 1]
    each = [
        (max(g) - min(g)) / D2[len(g)] if chart == "xbar-r" else _sd(g) / C4[len(g)] for g in many
    ]
    weight = [len(g) - 1 for g in many]
    return centre, sum(w * e for w, e in zip(weight, each, strict=True)) / sum(weight)


def test_the_plan_example_keeps_its_three_batches() -> None:
    r = control_chart("xbar-r", subgroups=[[10, None, 12], [20, None, 22], [30, None, 32]])
    assert r["panels"][0]["values"] == [11, 21, 31]
    assert r["missing_observations"] == 3


@pytest.mark.parametrize("chart", ["xbar-r", "xbar-s"])
def test_membership_centre_sigma_and_limits(chart: str) -> None:
    r = control_chart(chart, subgroups=GROUPS)
    xbar, disp = r["panels"]
    assert r["subgroup_index"] == KEPT == [0, 1, 3, 4, 5]
    assert r["subgroup_sizes"] == [2, 2, 3, 1, 2]
    assert xbar["values"] == pytest.approx([11, 21, 31, 40, 50.5])
    centre, sigma = _limits(chart, list(range(6)))
    assert r["grand_mean"] == pytest.approx(centre, abs=1e-12)
    assert r["sigma_within"] == pytest.approx(sigma, rel=1e-9)
    for j, i in enumerate(KEPT):
        half = 3 * sigma / math.sqrt(len(USED[i]))
        assert xbar["ucl"][j] == pytest.approx(centre + half, rel=1e-9)
        assert xbar["lcl"][j] == pytest.approx(centre - half, rel=1e-9)
    if chart == "xbar-r":
        assert disp["values"][:3] == [2, 2, 2]
        assert disp["ucl"][0] == pytest.approx(D4[2] * D2[2] * sigma, rel=1e-3)
        assert disp["ucl"][2] == pytest.approx(D4[3] * D2[3] * sigma, rel=1e-3)
    assert disp["values"][3] is None or math.isnan(disp["values"][3])  # one value: no spread


def test_baseline_counts_the_empty_subgroup_and_run_rules_stop_at_its_edge() -> None:
    # Phase I = subgroups 1-4 as the user counts them, the empty third one included.
    r = control_chart(
        "xbar-r", subgroups=GROUPS, baseline=[0, 4], rules=["we1", "we4"], run_length=2
    )
    centre, sigma = _limits("xbar-r", [0, 1, 2, 3])
    assert r["phases"] == ["I", "I", "I", "II", "II"]
    assert r["limit_set"]["baseline"]["start"] == 0 and r["limit_set"]["baseline"]["stop"] == 4
    assert r["grand_mean"] == pytest.approx(157 / 7, abs=1e-12) == pytest.approx(centre)
    assert r["sigma_within"] == pytest.approx(sigma, rel=1e-9)
    xbar = r["panels"][0]
    means = [sum(USED[i]) / len(USED[i]) for i in KEPT]
    beyond = [
        j
        for j, i in enumerate(KEPT)
        if abs(means[j] - centre) > 3 * sigma / math.sqrt(len(USED[i]))
    ]
    assert xbar["beyond_limits"] == beyond
    assert beyond  # the fixture must exercise the rule
    # below, below, above | above, above: a run of 2 ends at point 2 and at point 5. Chaining
    # across the phase edge would also have flagged point 4.
    run = next(v for v in xbar["violations"] if v["rule"] == "we4")
    assert run["indices"] == [1, 4]


def test_a_dropped_subgroup_keeps_the_others_positions_when_sizes_are_equal() -> None:
    full = [[10.0, 12.0], [None, None], [11.0, 14.0], [12.0, 13.0]]
    r = control_chart("xbar-r", subgroups=full)
    assert r["subgroup_index"] == [0, 2, 3]
    # and with nothing dropped the answer is unchanged
    assert "subgroup_index" not in control_chart("xbar-r", subgroups=[g for g in full if g[0]])
