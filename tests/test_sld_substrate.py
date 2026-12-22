"""The depth convention: the distance from the substrate surface (calc/sld_substrate.py).

Independent evidence, not the code agreeing with itself. Every interface is an error function
centred on its nominal position, so wherever the roughness, the profile at an interface equals
the MEAN of the two SLDs it separates. The nominal positions are computed here from the stated
thicknesses (summed from the substrate up), never from the code under test. Stacks: not
symmetric, a rough substrate, a superlattice with drift, two stacks of a mixture, a graded layer.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.sld import sld_profile
from quantized.calc.sld_substrate import (
    plateau_range_substrate,
    sld_profile_substrate,
    substrate_total,
)

SUB, AIR = 2.07e-6, 0.0
Q = np.linspace(0.01, 0.2, 40).tolist()
CHAN = [{"q": Q, "r": [1e-3] * len(Q), "dr": [1e-4] * len(Q)}]


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _layers(films: list[tuple[float, float, float]], sub_rough: float) -> list[list[float]]:
    """Engine rows, ambient first: (thickness, SLD, roughness of the interface above)."""
    rows = [[0.0, AIR, 0.0, 0.0]] + [[t, s, 0.0, r] for t, s, r in films]
    return [*rows, [0.0, SUB, 0.0, sub_rough]]


def _at(d: np.ndarray, sld: np.ndarray, where: float) -> float:
    return float(np.interp(where, d, sld))


def test_interfaces_sit_at_the_summed_thickness_from_the_substrate() -> None:
    # not symmetric: three different films, an unequal roughness at every interface
    films = [(60.0, 3e-6, 4.0), (140.0, 7e-6, 9.0), (25.0, -1e-6, 2.0)]  # top first
    rows = _layers(films, sub_rough=5.0)
    d, sld = sld_profile_substrate(rows, n_points=4000)
    assert substrate_total(rows) == 225.0
    # from the substrate up: -1e-6 (25 A), 7e-6 (140 A), 3e-6 (60 A), then the ambient
    edges = np.cumsum([0.0, 25.0, 140.0, 60.0])
    levels = [SUB, -1e-6, 7e-6, 3e-6, AIR]
    for k, e in enumerate(edges):
        assert _at(d, sld, e) == pytest.approx((levels[k] + levels[k + 1]) / 2, rel=2e-3, abs=2e-9)
    # the middle of each film sits at its layer's own SLD
    assert _at(d, sld, 25 + 70.0) == pytest.approx(7e-6, rel=1e-3)
    assert d[0] < 0 < d[-1] and np.all(np.diff(d) > 0)


def test_it_is_the_profile_from_the_top_read_the_other_way_round() -> None:
    rows = _layers([(80.0, 5e-6, 6.0), (30.0, 1e-6, 3.0)], sub_rough=3.0)
    d, sld = sld_profile_substrate(rows, n_points=500, padding=40.0)
    z, top = sld_profile(rows, n_points=500, padding=40.0)
    np.testing.assert_allclose(d, 110.0 - z[::-1], atol=1e-9)
    np.testing.assert_allclose(sld, top[::-1], rtol=1e-12, atol=1e-18)


def test_a_rough_substrate_still_has_its_surface_at_zero() -> None:
    rows = _layers([(120.0, 6e-6, 3.0)], sub_rough=30.0)
    lo, hi = plateau_range_substrate([rows])
    assert lo < -50.0  # the substrate's tail reaches far into it
    d, sld = sld_profile_substrate(rows, n_points=6000, d_range=(lo, hi))
    assert _at(d, sld, 0.0) == pytest.approx((SUB + 6e-6) / 2, rel=2e-3)
    assert sld[0] == pytest.approx(SUB, rel=1e-3) and sld[-1] == pytest.approx(AIR, abs=2e-9)


def _evaluated(parameters: list[dict[str, Any]], **kw: Any) -> dict[str, Any]:
    return evaluate_reflectivity(parameters, CHAN, sld_points=3000, **kw)


def test_a_drifting_superlattice_keeps_the_substrate_at_zero_and_the_surface_at_the_total() -> None:
    # 12 x (30 + 15) with thickness drift: the periods differ, the mean period is the one listed
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 30.0), _p("L1.sld", 4e-6), _p("L1.roughness", 3.0),
          _p("L2.thickness", 15.0), _p("L2.sld", 1e-6), _p("L2.roughness", 2.0),
          _p("L3.sld", SUB), _p("L3.roughness", 3.0), _p("repeat1.thickness_drift", 0.2)]
    out = _evaluated(ps, repeats=[{"first": 1, "last": 2, "count": 12}])
    (prof,) = out["sld_profiles"]
    d, sld = np.array(prof["z"]), np.array(prof["sld"])
    total = 12 * 45.0  # the drift is centred: it does not change the summed thickness
    # the first film above the substrate is the 15 A layer
    assert _at(d, sld, 0.0) == pytest.approx((SUB + 1e-6) / 2, rel=3e-2)
    assert _at(d, sld, total) == pytest.approx((AIR + 4e-6) / 2, rel=3e-2)
    assert np.all(np.diff(d) > 0) and d[0] < 0 and d[-1] > total


def test_two_stacks_of_a_mixture_share_one_axis_and_each_has_its_substrate_at_zero() -> None:
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 300.0), _p("L1.sld", 6e-6), _p("L1.roughness", 5.0),
          _p("L2.sld", SUB), _p("L2.roughness", 3.0), _p("B.L0.sld", 0.0),
          _p("B.L1.thickness", 180.0),
          _p("B.L1.sld", 4e-6), _p("B.L1.roughness", 5.0), _p("B.L2.sld", SUB),
          _p("B.L2.roughness", 3.0), _p("mix.fraction", 0.4)]
    out = _evaluated(ps)
    first, second = out["sld_profiles"]
    assert first["z"] == second["z"]
    d = np.array(first["z"])
    a, b = np.array(first["sld"]), np.array(second["sld"])
    assert _at(d, a, 0.0) == pytest.approx((SUB + 6e-6) / 2, rel=2e-3)
    assert _at(d, b, 0.0) == pytest.approx((SUB + 4e-6) / 2, rel=2e-3)
    assert _at(d, a, 300.0) == pytest.approx(3e-6, rel=2e-3)
    assert _at(d, b, 180.0) == pytest.approx(2e-6, rel=2e-3)


def test_a_graded_layer_spans_its_own_thickness_from_the_substrate() -> None:
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 100.0), _p("L1.roughness", 2.0),
          _p("L1.knot0.sld", 2e-6), _p("L1.knot1.sld", 6e-6),
          _p("L2.thickness", 50.0), _p("L2.sld", 3e-6), _p("L2.roughness", 2.0),
          _p("L3.sld", SUB), _p("L3.roughness", 2.0)]
    out = _evaluated(ps, graded=[{"layer": 1, "slices": 40}])
    (prof,) = out["sld_profiles"]
    d, sld = np.array(prof["z"]), np.array(prof["sld"])
    # from the substrate: the 50 A film at 3e-6, then the graded layer (its first knot is its
    # TOP, 2e-6; its last knot, 6e-6, touches the film), then the ambient at 150 A
    assert _at(d, sld, 25.0) == pytest.approx(3e-6, rel=1e-3)
    assert _at(d, sld, 50.0) == pytest.approx((3e-6 + 6e-6) / 2, rel=2e-2)
    # 40 slices: the top slice is not exactly the first knot
    assert _at(d, sld, 150.0) == pytest.approx((AIR + 2e-6) / 2, rel=5e-2)
    assert sld[-1] == pytest.approx(AIR, abs=2e-9) and sld[0] == pytest.approx(SUB, rel=1e-3)
