"""A fit does not depend on the units of x and y (BUG-047).

The same data in 25 combinations of units must give the unit-scale result,
transformed: parameters, errors, the whole covariance, R², flag, statistics.
"""

from __future__ import annotations

import itertools
import math
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from _fit_scale_cases import FIT_MODELS, SCALED, SCALES, Arr, ScaledCase
from _frozen_fit_engine.fitting import curve_fit as frozen_curve_fit
from quantized.calc.fit_scaling import is_ordinary, solver_units
from quantized.calc.fit_stats import fit_bands
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit

P_TOL = 1e-4  # of a standard error (worst seen 1e-5)
E_TOL = 1e-6  # relative (worst seen 2.3e-7)


def _fit(case: ScaledCase, x: Arr, y: Arr, p0: Arr, **k: Any) -> dict[str, Any]:
    spec = FIT_MODELS[case.name]
    return curve_fit(x, y, spec["fcn"], list(p0), lower=spec["lb"], upper=spec["ub"], **k)


@pytest.mark.parametrize("case", SCALED, ids=lambda c: c.name)
def test_every_result_transforms_with_the_units(case: ScaledCase) -> None:
    x, y = case.data()
    start = np.array(case.start, dtype=float)
    n = x.size
    dy = 0.02 * np.ptp(y) * (1 + 0.5 * np.sin(np.arange(n)))
    variants: list[dict[str, Any]] = [{}, {"weights": 1 / dy**2, "scale_errors": False}]
    for options in variants:
        ref = _fit(case, x, y, start, **options)
        assert ref["exitFlag"] == 1
        for sx, sy in itertools.product(SCALES, SCALES):
            opts = dict(options)
            if "weights" in opts:
                opts["weights"] = opts["weights"] / sy**2
            out = _fit(case, sx * x, sy * y, case.to_scale(sx, sy, start)[0], **opts)
            want, jac = case.to_scale(sx, sy, ref["params"])
            cov = jac @ ref["covar"] @ jac.T
            se = np.sqrt(np.diag(cov))
            assert out["exitFlag"] == 1 and out["warnings"] == [], (sx, sy)
            assert np.max(np.abs(out["params"] - want) / se) < P_TOL, (sx, sy)
            assert_allclose(out["errors"], se, rtol=E_TOL)
            assert_allclose(out["covar"] / np.outer(se, se), cov / np.outer(se, se), atol=E_TOL)
            if np.count_nonzero(jac) == len(jac):  # a pure change of units
                assert_allclose(out["errorsHessian"], np.diag(jac) * ref["errorsHessian"],
                                rtol=0.02)
            assert_allclose(out["R2"], ref["R2"], atol=1e-9)
            assert_allclose(out["yFit"], sy * ref["yFit"], atol=1e-6 * sy * np.ptp(y))
            assert_allclose(out["residuals"], sy * y - out["yFit"], rtol=1e-12)
            unit = 1.0 if options else sy**2
            assert_allclose(out["chiSq"], unit * ref["chiSq"], rtol=1e-7)
            assert_allclose(out["chiSqRed"], unit * ref["chiSqRed"], rtol=1e-7)
            assert_allclose(out["MSE"], sy**2 * ref["MSE"], rtol=1e-7)
            assert_allclose([out["RMSE"], math.sqrt(out["SSR"])],
                            [sy * ref["RMSE"], sy * math.sqrt(ref["SSR"])], rtol=1e-6)
            for key in ("AIC", "AICc", "BIC"):  # -2 ln L shifts by 2 n ln(sy)
                assert_allclose(out[key], ref[key] + 2 * n * math.log(sy), atol=1e-6)
            if options:
                assert_allclose(out["obsVar"], sy**2 * ref["obsVar"], rtol=1e-7)


# Sharing C of a power law or b of a logarithm is another problem in other x units.
PURE = [c for c in SCALED if c.name not in ("Power Law", "Logarithmic")]


@pytest.mark.parametrize("case", PURE, ids=lambda c: c.name)
def test_bands_and_global_fits_transform_with_the_units(case: ScaledCase) -> None:
    spec, (x, y) = FIT_MODELS[case.name], case.data()
    start = np.array(case.start, dtype=float)
    names, grid = spec["paramNames"], np.linspace(x[0], x[-1], 30)
    shared = [{"param_name": names[-1], "datasets": [0, 1]}]

    second = y + 0.01 * np.ptp(y) * np.random.default_rng(1).normal(size=y.size)

    def both(sx: float, sy: float) -> tuple[dict[str, Any], dict[str, Any]]:
        p0 = list(case.to_scale(sx, sy, start)[0])
        joint = global_curve_fit([(sx * x, sy * y), (sx * x, sy * second)], spec["fcn"],
                                 names, shared, init_guess=[p0, p0], lower=spec["lb"],
                                 upper=spec["ub"])
        one = _fit(case, sx * x, sy * y, np.array(p0))
        band = fit_bands(sx * grid, spec["fcn"], one["params"], one["covar"], x.size, len(p0),
                         mse=one["MSE"])
        return joint, band

    ref, ref_band = both(1.0, 1.0)
    for sx, sy in ((1e-9, 1e-9), (1e-9, 1e9), (1e9, 1e-9), (1e9, 1e9), (1.0, 1e-9), (1e-6, 1.0)):
        out, band = both(sx, sy)
        for i in (0, 1):
            want, jac = case.to_scale(sx, sy, np.array(ref["params"][i]))
            assert np.max(np.abs(np.array(out["params"][i]) - want)
                          / np.array(out["errors"][i])) < 1e-3
            assert_allclose(out["errors"][i], np.diag(jac) * ref["errors"][i], rtol=1e-5)
        assert out["exitFlag"] == ref["exitFlag"] == 1
        assert_allclose(out["R2"], ref["R2"], atol=1e-9)
        assert_allclose(out["chiSqRed"], sy**2 * ref["chiSqRed"], rtol=1e-7)
        assert_allclose(out["shared"][0]["value"], out["params"][0][-1], rtol=0)
        for key in ("ciLo", "ciHi", "piLo", "piHi"):
            width, ref_width = band[key] - band["yFit"], ref_band[key] - ref_band["yFit"]
            assert_allclose(width / sy, ref_width, rtol=1e-3, atol=1e-12)


def _peak(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-((x - p[1]) ** 2) / (2 * p[2] ** 2)) + p[3], dtype=float)


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


@pytest.mark.parametrize("shift", [1550.0, 1e4, 1e5, 1e6])
@pytest.mark.parametrize("bounded", [False, True])
def test_a_narrow_peak_far_from_zero(shift: float, bounded: bool) -> None:
    u = np.linspace(-1, 1, 80)
    y = _peak(u, np.array([20, 0.02, 0.05, 3.0])) + 0.5 * np.random.default_rng(3).normal(size=80)
    lower = [0, -np.inf, 0, -np.inf] if bounded else None
    ref = curve_fit(u, y, _peak, [18, 0, 0.06, 2.5], lower=lower)
    out = curve_fit(u + shift, y, _peak, [18, shift, 0.06, 2.5], lower=lower)
    old = frozen_curve_fit(u + shift, y, _peak, [18, shift, 0.06, 2.5], lower=lower)
    assert (out["exitFlag"], out["nIter"]) == (old["exitFlag"], old["nIter"])  # solve untouched
    moved = ref["params"] + np.array([0, shift, 0, 0])
    assert np.max(np.abs(out["params"] - moved) / ref["errors"]) < 1e-3
    assert_allclose(out["errors"], ref["errors"], rtol=1e-3)
    assert_allclose(out["errorsHessian"], ref["errorsHessian"], rtol=0.05)
    band, want = (fit_bands(u + s, _peak, r["params"], r["covar"], 80, 4, mse=r["MSE"])
                  for s, r in ((shift, out), (0.0, ref)))
    assert_allclose(band["ciHi"] - band["yFit"], want["ciHi"] - want["yFit"], rtol=2e-3)


@pytest.mark.parametrize("span", [1.0, 30.0, 86400.0])
def test_a_line_against_epoch_seconds(span: float) -> None:
    u = np.linspace(0, span, 150)
    y = 3 + 2 * u / span + 0.02 * np.random.default_rng(0).normal(size=150)
    ref = curve_fit(u, y, _line, [2 / span, 3])
    out = curve_fit(1.7e9 + u, y, _line, [2.1 / span, 3 - 2.1 / span * 1.7e9])
    joint = global_curve_fit([(1.7e9 + u, y)], _line, ["m", "b"], [],
                             init_guess=[[2.1 / span, 3 - 2.1 / span * 1.7e9]])
    assert abs(out["params"][0] - ref["params"][0]) < 0.02 * ref["errors"][0]
    assert_allclose(out["errors"][0], ref["errors"][0], rtol=1e-3)
    assert_allclose(out["errors"][1], 1.7e9 * ref["errors"][0], rtol=1e-3)
    assert_allclose(joint["errors"][0], out["errors"], rtol=1e-3)
    # the band is a difference of terms (x / span)^2 times larger: NaN, never made up
    band = fit_bands(1.7e9 + u, _line, out["params"], out["covar"], 150, 2, mse=out["MSE"])
    want = fit_bands(u, _line, ref["params"], ref["covar"], 150, 2, mse=ref["MSE"])
    known = np.isfinite(band["ciHi"])
    assert known.all() if span == 86400 else not known.all()
    assert_allclose((band["ciHi"] - band["yFit"])[known], (want["ciHi"] - want["yFit"])[known],
                    rtol=0.05)


def test_units_are_one_on_ordinary_data_and_the_model_is_not_evaluated() -> None:
    def never(_p: Arr) -> Arr:
        raise AssertionError("the model was evaluated")

    x, y, w = np.linspace(0, 10, 20), np.linspace(1, 3, 20), np.ones(20)
    box = np.full(2, np.inf)
    units = solver_units(never, np.array([1e-9, 0.0]), -box, box, [0, 1], [(x, y, w)])
    assert units.gain == 1 and not units.scaled


def test_what_counts_as_ordinary() -> None:
    x, w = np.linspace(0, 10, 20), np.ones(20)
    wave = np.sin(x)
    assert is_ordinary(x, wave, w) and is_ordinary(1e4 * x, 1e4 * wave, w)
    assert not is_ordinary(1e-9 * x, wave, w) and not is_ordinary(1e9 * x, wave, w)
    assert not is_ordinary(x, 1e-6 * wave, w) and not is_ordinary(x, 1e6 * wave, w)
    assert is_ordinary(x, np.full(20, 0.1), w)  # constant to round-off, not tiny
    used = w.copy()
    used[0] = 0
    assert is_ordinary(x, np.r_[1e12, wave[1:]], used)  # an unused point does not count


@pytest.mark.parametrize("sy", [1e-9, 1e9])
def test_tiny_data_against_epoch_seconds(sy: float) -> None:
    u = np.linspace(0, 3600, 150)
    y = 3 + u / 1800 + 0.02 * np.random.default_rng(0).normal(size=150)
    ref = curve_fit(u, y, _line, [1 / 1800, 3])
    m = 1.05 / 1800
    out = curve_fit(1.7e9 + u, sy * y, _line, [m * sy, (3 - m * 1.7e9) * sy])
    assert abs(out["params"][0] / sy - ref["params"][0]) < 0.02 * ref["errors"][0]
    assert_allclose(out["errors"][0] / sy, ref["errors"][0], rtol=1e-3)
    assert_allclose(out["R2"], ref["R2"], atol=1e-6)
