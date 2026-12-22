"""A finite-difference slope of the averaged curve is right where a coarse average used to jump.

The fit differences its model with a step of 1.5e-8 of the bound range. The first version of
the refined resolution average (2026-12-22) put its fine grids where the curve looked rough,
so the curve jumped by up to ~1e-5 whenever a decision flipped (5 to 7 % of all windows of width
2e-4 along a fitted value); a flip inside one step made that slope wrong by a factor of
hundreds to thousands. The refinement now sits on the critical edges of the stack
(``calc.refl_edges``, ``calc.refl_quad_anchor``) and never looks at the curve.

The points below were found by scanning a fitted value for jumps of that first version and
bisecting to 1e-10 (the substrate SLD, ``L2.sld``, moves the edge), four films with a sharp edge
(thickness 300/300/900/60 A, substrate SLD 2.07e-6..6e-6, resolution 3e-4..1.2e-3) and two
points each; there the old slope was off by 5e2 to 1e5 times. The converged slope is a central
difference over 2e-6 of the same average with five levels at every edge.
"""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray

import quantized.calc.refl_quad_anchor as anchor
from quantized.calc.refl_fit import residual_function

STEP = 1.5e-8  # what scipy's 2-point Jacobian uses on the fit's [0, 1] variables


def _p(name: str, value: float, vary: bool = False, lo: float | None = None,
       hi: float | None = None) -> dict[str, object]:
    return {"name": name, "value": value, "vary": vary, "min": lo, "max": hi}


def _model(case: int, shift: float = 0.0) -> tuple[object, NDArray[np.float64]]:
    edge = (2.07e-6, 4.5e-6, 6.0e-6, 4.5e-6)[case]
    t = (300, 300, 900, 60)[case]
    q = np.linspace(0.004, 0.12, 110)
    dq = np.full(110, (3e-4, 8e-4, 4e-4, 1.2e-3)[case])
    ps = [_p("L0.sld", shift), _p("L1.thickness", t, True, t * 0.8, t * 1.2),
          _p("L1.sld", 6.5e-6 + shift, True, 5e-6 + shift, 8e-6 + shift),
          _p("L1.roughness", 4.0, True, 0.0, 12.0),
          _p("L2.sld", edge + shift, True, (edge * 0.9) + shift, (edge * 1.1) + shift),
          _p("L2.roughness", 3.0)]
    chans = [{"q": q.tolist(), "r": [0.1] * 110, "dr": [1.0] * 110, "dq": dq.tolist()}]
    params, _, _, _, res, _ = residual_function(ps, chans, "dr", None, None)  # type: ignore[arg-type]
    return res, params.x0()


POINTS = [
    (0, 3, [0.462804791278567, 0.4515714535725253, 0.3031920562802659, 0.49299031857222514]),
    (0, 3, [0.5471985964628266, 0.48731773856868704, 0.3704140985574524, 0.5384471422504044]),
    (1, 3, [0.49824441735583036, 0.47575505441395854, 0.3212953130923743, 0.501631649674198]),
    (1, 3, [0.5123389999046558, 0.45634982470684676, 0.33842887227761076, 0.5163366770997131]),
    (2, 3, [0.49360775828552894, 0.5485870083728158, 0.340382016667758, 0.5573758629256854]),
    (2, 3, [0.5146719872314323, 0.5128525030225982, 0.2834179068946256, 0.5187599074833309]),
    (3, 3, [0.5308247648210158, 0.4703792137675667, 0.298646490202393, 0.4837307790970615]),
    (3, 3, [0.49774826221087715, 0.4653083060252991, 0.2920190432567236, 0.46407017388993826]),
]


@pytest.mark.parametrize("case,k,x", POINTS)
def test_the_slope_at_the_old_jumps_is_the_converged_slope(
        monkeypatch: pytest.MonkeyPatch, case: int, k: int, x: list[float]) -> None:
    res, _ = _model(case)
    v = np.array(x)
    e = np.zeros(v.size)
    e[k] = 1.0
    start = v - 0.5 * STEP * e  # the step crosses the point where the old average jumped
    small = (res(start + STEP * e) - res(start)) / STEP  # type: ignore[operator]
    monkeypatch.setattr(anchor, "LEVELS", 5)
    monkeypatch.setattr(anchor, "WEAK_LEVELS", 5)
    anchor.clear_geometries()
    big = (res(start + 1e-6 * e) - res(start - 1e-6 * e)) / 2e-6  # type: ignore[operator]
    assert float(np.linalg.norm(small - big) / np.linalg.norm(big)) < 1e-4


def test_a_kept_geometry_never_changes_a_result() -> None:
    """The cache holds only a function of the data and the edges: the value is the same warm,
    cold, and after other work, which is what makes fits and previews independent of order."""
    res, x0 = _model(1)
    x = np.clip(x0 + 0.01, 0.0, 1.0)
    anchor.clear_geometries()
    cold = res(x)  # type: ignore[operator]
    res(np.clip(x0 - 0.02, 0.0, 1.0))  # type: ignore[operator]
    np.testing.assert_array_equal(res(x), cold)  # type: ignore[operator]
    anchor.clear_geometries()
    np.testing.assert_array_equal(res(x), cold)  # type: ignore[operator]


def test_a_dense_incident_medium_changes_neither_the_curve_nor_its_slopes() -> None:
    """The same film under silicon (2.07e-6 added to every SLD, the incident one too): the
    wave numbers use SLD differences, so the smeared curve and the slopes are those of the
    film under air, and the edges (``calc.refl_edges``) are measured from the incident medium."""
    res0, _ = _model(1)
    res1, _ = _model(1, shift=2.07e-6)
    k, x = POINTS[2][1], np.array(POINTS[2][2])
    e = np.zeros(x.size)
    e[k] = 1.0
    start = x - 0.5 * STEP * e
    r0, r1 = res0(start), res1(start)  # type: ignore[operator]
    np.testing.assert_allclose(r1, r0, rtol=1e-6, atol=1e-9)
    s0 = (res0(start + STEP * e) - r0) / STEP  # type: ignore[operator]
    s1 = (res1(start + STEP * e) - r1) / STEP  # type: ignore[operator]
    assert float(np.linalg.norm(s1 - s0) / np.linalg.norm(s0)) < 1e-4
