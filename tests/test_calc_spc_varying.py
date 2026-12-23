"""Unequal-size X-bar charts and Phase I / II limits (WORKBENCH gap audit 3.2 items 1-2).

FIXTURE (disclosable, hand-checked). Six subgroups, n = 3,5,4,5,2,4:

    g1 10 12 14          mean 12  R 4  s 2.000000
    g2  9 10 11 12 13    mean 11  R 4  s sqrt(2.5)=1.581139
    g3 11 13 14 14       mean 13  R 3  s sqrt(2)=1.414214
    g4 10 12 12 13 13    mean 12  R 3  s sqrt(1.5)=1.224745
    g5 14 16             mean 15  R 2  s sqrt(2)=1.414214
    g6  9 11 12 12       mean 11  R 3  s sqrt(2)=1.414214

Convention (see calc/spc_varying.py): w_i = n_i - 1 (sum 17); centre = sum n_i xbar_i /
sum n_i = (36+55+52+60+30+44)/23 = 277/23 = 12.043478; limits at 3 sigma of the plotted
statistic with the published constants (Montgomery App. VI): d2(2..5) = 1.128 1.693
2.059 2.326, c4(2..5) = .7979 .8862 .9213 .9400, d3(2..5) = .852 .888 .879 .864.

X-bar/R: sigma_hat = sum w_i R_i/d2(n_i) / 17
   = (2*4/1.693 + 4*4/2.326 + 3*3/2.059 + 4*3/2.326 + 1*2/1.128 + 3*3/2.059)/17
   = (4.72534+6.87876+4.37105+5.15907+1.77305+4.37105)/17 = 27.27832/17 = 1.604608
   X-bar half-width 3 sigma_hat/sqrt(n): n=2 3.403887, 3 2.779262, 4 2.406911, 5 2.152807
   R chart n=4: centre d2 sigma_hat = 3.303887
X-bar/S: sigma_hat = sum w_i s_i/c4(n_i) / 17
   = (4.51365+6.72825+4.60506+5.21168+1.77242+4.60506)/17 = 27.43612/17 = 1.613890
   half-width n=2 3.423576, 3 2.795339, 4 2.420834, 5 2.165260; S chart n=4: centre
   c4 sigma_hat = 1.486876

PHASE: baseline = g1..g4 (first four). centre = 203/17 = 11.941176;
sigma_hat (R) = (4.72534+6.87876+4.37105+5.15907)/13 = 21.13422/13 = 1.625709;
n=4 limits 11.941176 +/- 2.438563 = [9.502613, 14.379739].

Tolerance: 1e-5 absolute against the 6-decimal hand values (the hand sums carry 5
decimals); formula-level comparisons below recompute with plain ``math`` at 1e-9.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.spc_charts import control_chart
from quantized.calc.unit_convert import unit_convert

G = [
    [10, 12, 14],
    [9, 10, 11, 12, 13],
    [11, 13, 14, 14],
    [10, 12, 12, 13, 13],
    [14, 16],
    [9, 11, 12, 12],
]
D2 = {2: 1.128, 3: 1.693, 4: 2.059, 5: 2.326}
C4 = {2: 0.7979, 3: 0.8862, 4: 0.9213, 5: 0.9400}
TOL = 1e-5


def _f(g: list[list[float]]) -> list[list[float | None]]:
    return [[float(v) for v in x] for x in g]


def test_xbar_r_unequal_hand_values() -> None:
    r = control_chart("xbar-r", subgroups=_f(G))
    xb, rg = r["panels"]
    assert r["subgroup_sizes"] == [3, 5, 4, 5, 2, 4]
    assert r["limits_mode"] == "computed" and r["phases"] is None
    assert r["grand_mean"] == pytest.approx(277 / 23, abs=1e-9)
    assert r["sigma_within"] == pytest.approx(1.604608, abs=TOL)
    half = {2: 3.403887, 3: 2.779262, 4: 2.406911, 5: 2.152807}
    for i, n in enumerate(r["subgroup_sizes"]):
        assert xb["ucl"][i] == pytest.approx(277 / 23 + half[n], abs=TOL)
        assert xb["lcl"][i] == pytest.approx(277 / 23 - half[n], abs=TOL)
    assert rg["values"] == [4, 4, 3, 3, 2, 3]
    assert rg["center_line"][2] == pytest.approx(3.303887, abs=TOL)
    # independent formula recomputation (plain math, no module constants)
    sig = (
        sum(
            (n - 1) * R_ / D2[n]
            for n, R_ in zip([3, 5, 4, 5, 2, 4], [4, 4, 3, 3, 2, 3], strict=True)
        )
        / 17
    )
    d3 = {2: 0.852, 3: 0.888, 4: 0.879, 5: 0.864}
    assert r["sigma_within"] == pytest.approx(sig, abs=1e-9)
    for i, n in enumerate([3, 5, 4, 5, 2, 4]):
        assert rg["ucl"][i] == pytest.approx(D2[n] * sig + 3 * d3[n] * sig, abs=1e-3 * sig)
        assert rg["lcl"][i] == pytest.approx(
            max(0.0, D2[n] * sig - 3 * d3[n] * sig), abs=1e-3 * sig
        )


def test_xbar_s_unequal_hand_values() -> None:
    r = control_chart("xbar-s", subgroups=_f(G))
    xb, sc = r["panels"]
    assert r["sigma_within"] == pytest.approx(1.613890, abs=TOL)
    half = {2: 3.423576, 3: 2.795339, 4: 2.420834, 5: 2.165260}
    for i, n in enumerate(r["subgroup_sizes"]):
        assert xb["ucl"][i] == pytest.approx(277 / 23 + half[n], abs=TOL)
    assert sc["center_line"][2] == pytest.approx(1.486876, abs=TOL)
    sig = (
        sum(
            (n - 1) * math.sqrt(sum((v - sum(g) / n) ** 2 for v in g) / (n - 1)) / C4[n]
            for g in G
            for n in [len(g)]
        )
        / 17
    )
    assert r["sigma_within"] == pytest.approx(sig, abs=1e-9)
    # B4(n) c4(n) sigma = c4 sigma + 3 sigma sqrt(1-c4^2)
    assert sc["ucl"][2] == pytest.approx(
        C4[4] * sig + 3 * sig * math.sqrt(1 - C4[4] ** 2), abs=2e-3
    )


def test_equal_size_unchanged_byte_for_byte() -> None:
    """Fixture produced by the pre-change module (git HEAD before this feature)."""
    fx = json.loads(
        (Path(__file__).parent / "fixtures" / "spc_equal_size_regression.json").read_text()
    )
    for chart, case in fx.items():
        res = control_chart(
            chart, subgroups=case["subgroups"], rules=case["rules"], run_length=case["run_length"]
        )
        assert json.dumps(res, sort_keys=True) == json.dumps(case["result"], sort_keys=True)


def test_missing_observations_reduce_n() -> None:
    g: list[list[float | None]] = _f(G)
    g[1] = [9.0, None, 11.0, 12.0, float("nan")]  # n 5 -> 3
    r = control_chart("xbar-r", subgroups=g)
    assert r["subgroup_sizes"] == [3, 3, 4, 5, 2, 4]
    assert r["missing_observations"] == 2
    assert r["panels"][0]["values"][1] == pytest.approx(32 / 3)
    # an emptied subgroup is dropped; positions of the survivors are kept
    g2: list[list[float | None]] = _f(G)
    g2[2] = [None, None, None, None]
    r2 = control_chart("xbar-r", subgroups=g2)
    assert r2["n_subgroups"] == 5 and r2["subgroup_index"] == [0, 1, 3, 4, 5]


def test_missing_that_leaves_equal_sizes_uses_equal_path() -> None:
    g: list[list[float | None]] = [[1.0, 2.0, 3.0], [2.0, None, 6.0, 4.0], [3.0, 3.5, 3.0]]
    r = control_chart("xbar-r", subgroups=g)
    assert r["subgroup_size"] == 3 and "subgroup_sizes" not in r and r["missing_observations"] == 1


def test_singleton_subgroup() -> None:
    g = _f(G)
    g.insert(3, [12.0])
    r = control_chart("xbar-s", subgroups=g)
    base = control_chart("xbar-s", subgroups=_f(G))
    assert r["singleton_subgroups"] == [3]
    assert r["sigma_within"] == pytest.approx(
        base["sigma_within"], abs=1e-12
    )  # excluded from sigma
    xb, sc = r["panels"]
    assert sc["values"][3] is None or math.isnan(sc["values"][3])
    assert sc["ucl"][3] is None or math.isnan(sc["ucl"][3])
    assert xb["ucl"][3] - xb["center"] == pytest.approx(3 * r["sigma_within"], abs=1e-12)
    with pytest.raises(ValueError, match="single observation"):
        control_chart("xbar-r", subgroups=[[1.0], [2.0, None], [3.0]])


def test_chronological_order_kept_and_rules_use_varying_zones() -> None:
    g = _f(G)
    r = control_chart("xbar-r", subgroups=g, rules=["we1"])
    assert r["panels"][0]["values"] == [12, 11, 13, 12, 15, 11]
    # g5 (n=2, mean 15) is beyond its own wide limit? 12.043+3.404=15.447 -> no. Shift it:
    g[4] = [17.0, 18.0]  # mean 17.5 > 15.447
    r = control_chart("xbar-r", subgroups=g, rules=["we1"])
    assert r["panels"][0]["beyond_limits"] == [4]
    assert r["panels"][0]["violations"][0]["indices"] == [4]
    # mean 15 is inside at n=2 (above) but beyond at n=5: the limits scale with n_i
    assert (
        control_chart("xbar-r", subgroups=_f(G), rules=["we1"])["panels"][0]["beyond_limits"] == []
    )
    g[4] = [14.0, 15.0, 15.0, 15.0, 16.0]
    assert control_chart("xbar-r", subgroups=g, rules=["we1"])["panels"][0]["beyond_limits"] == [4]


def _follow_up() -> list[list[float | None]]:
    means = [12.5, 14.75, 13.0, 13.5, 13.25]  # n = 4, range 2 each
    return [[m - 1, m, m, m + 1] for m in means]


def test_baseline_freeze_then_phase_two_signals() -> None:
    data = _f(G[:4]) + _follow_up()
    r = control_chart(
        "xbar-r",
        subgroups=data,
        baseline=[0, 4],
        rules=["we1", "we4"],
        run_length=4,
        limit_source={"dataset_id": "ds1", "row_scope": "rows 1-17"},
    )
    ls = r["limit_set"]
    assert r["limits_mode"] == "baseline"
    assert ls["center"] == pytest.approx(203 / 17, abs=1e-9)
    assert ls["sigma_hat"] == pytest.approx(1.625709, abs=TOL)
    assert (
        ls["source"]["dataset_id"] == "ds1" and ls["baseline"]["stop"] == 4 and ls["revision"] == 1
    )
    assert r["phases"] == ["I"] * 4 + ["II"] * 5
    xb = r["panels"][0]
    for i in range(4, 9):  # n = 4 limits [9.502613, 14.379739] frozen over Phase II
        assert xb["ucl"][i] == pytest.approx(14.379739, abs=TOL)
        assert xb["lcl"][i] == pytest.approx(9.502613, abs=TOL)
    assert xb["beyond_limits"] == [5]
    runs = next(v for v in xb["violations"] if v["rule"] == "we4")["indices"]
    # Phase II is one run of five above the centre: flagged at its 4th and 5th points only;
    # Chaining across the boundary (g3 13 and g4 12 also sit above 11.94) would flag
    # index 5, the first Phase II point, so the exact [7, 8] proves the run restarts.
    assert runs == [7, 8]
    # frozen set applied to the follow-up alone: same limits, no recomputation
    f = control_chart(
        "xbar-r", subgroups=_follow_up(), frozen_limits=ls, rules=["we1", "we4"], run_length=4
    )
    assert f["limits_mode"] == "frozen" and f["phases"] == ["II"] * 5
    assert f["panels"][0]["ucl"][0] == pytest.approx(14.379739, abs=TOL)
    assert f["panels"][0]["beyond_limits"] == [1]
    assert f["limit_set"]["sigma_hat"] == ls["sigma_hat"]  # not recomputed
    assert f["sigma_within"] == ls["sigma_hat"]


def test_frozen_set_and_baseline_refusals() -> None:
    d = _f(G)
    ls = control_chart("xbar-r", subgroups=d, baseline=[0, 3])["limit_set"]
    with pytest.raises(ValueError, match="not both"):
        control_chart("xbar-r", subgroups=d, baseline=[0, 3], frozen_limits=ls)
    with pytest.raises(ValueError, match="not 'xbar-r'|frozen limit set is for"):
        control_chart("xbar-s", subgroups=d, frozen_limits=ls)
    with pytest.raises(ValueError, match="baseline must cover"):
        control_chart("xbar-r", subgroups=d, baseline=[2, 3])
    with pytest.raises(ValueError, match="baseline must cover"):
        control_chart("xbar-r", subgroups=d, baseline=[0, 99])
    with pytest.raises(ValueError, match="sigma_hat"):
        control_chart("xbar-r", subgroups=d, frozen_limits={**ls, "sigma_hat": -1})


def test_baseline_on_equal_size_data_matches_equal_path_limits() -> None:
    g = [[1.0, 2.0, 3.0], [2.0, 4.0, 6.0], [3.0, 3.0, 3.0], [1.0, 5.0, 6.0]]
    eq = control_chart("xbar-r", subgroups=g)
    ph = control_chart("xbar-r", subgroups=g, baseline=[0, 4])
    assert ph["panels"][0]["ucl"] == pytest.approx(eq["panels"][0]["ucl"], abs=1e-12)
    assert ph["panels"][1]["ucl"] == pytest.approx(eq["panels"][1]["ucl"], abs=1e-12)


def test_a_named_limit_set_states_what_it_measures_and_what_it_is_applied_to() -> None:
    d = [[1.0, 2.0, 3.0], [2.0, 3.0, 4.0], [3.0, 5.0]]
    ls = control_chart("xbar-r", subgroups=d, baseline=[0, 2])["limit_set"]
    nm = {"name": "thickness", "unit": "nm"}
    named = {**ls, "version": 2, "measured": nm, "applied_to": {**nm, "how": "same"}}
    out = control_chart("xbar-r", subgroups=d, frozen_limits=named)
    assert out["limit_set"] == named  # echoed whole, for the table, the chart and the export
    assert (
        out["panels"][0]["ucl"]
        == control_chart("xbar-r", subgroups=d, frozen_limits=ls)["panels"][0]["ucl"]
    )
    for key in ("measured", "applied_to"):
        with pytest.raises(ValueError, match="what was measured"):
            control_chart(
                "xbar-r", subgroups=d, frozen_limits={k: v for k, v in named.items() if k != key}
            )
    with pytest.raises(ValueError, match="unknown frozen"):
        control_chart("xbar-r", subgroups=d, frozen_limits={**named, "version": 3})


_UNITS = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "spc_limit_units.json").read_text("utf-8")
)["families"]
_PAIRS = [(a, b) for fam in _UNITS for a in fam.values() for b in fam.values() if a != b]
_KNOWN = {("nm", "um"): (1e-3, 0.0), ("Ang", "nm"): (0.1, 0.0), ("degC", "K"): (1.0, 273.15)}


@pytest.mark.parametrize(("src", "dst"), _PAIRS)
def test_limits_converted_with_the_data_flag_the_same_points(src: str, dst: str) -> None:
    """Every name lib/spcFrozenMatch sends to /api/reference/convert is known there, and the
    answer for 0, 1 and the center gives limits that judge converted data the same way."""
    d = [[10.0, 11.0, 12.0], [11.0, 12.0, 13.0], [15.0, 16.0, 17.0]]
    ls = control_chart("xbar-r", subgroups=d, baseline=[0, 2])["limit_set"]
    zero, one, center = np.asarray(unit_convert([0.0, 1.0, ls["center"]], src, dst)[0])
    k, shift = one - zero, zero
    if (src, dst) in _KNOWN:
        assert (k, shift) == pytest.approx(_KNOWN[src, dst])
    moved = {**ls, "center": float(center), "sigma_hat": float(ls["sigma_hat"] * k)}
    there = [np.asarray(unit_convert(g, src, dst)[0]).tolist() for g in d]
    a = control_chart("xbar-r", subgroups=d, frozen_limits=ls)["panels"][0]
    b = control_chart("xbar-r", subgroups=there, frozen_limits=moved)["panels"][0]
    assert a["beyond_limits"] == b["beyond_limits"] == [2]
    np.testing.assert_allclose(b["ucl"], k * np.array(a["ucl"]) + shift, rtol=1e-9)
