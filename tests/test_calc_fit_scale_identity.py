"""Ordinary data are fitted as before the scale work (BUG-047).

Two halves. On data of ordinary size every unit is 1 and nothing extra is evaluated, so
the solve is the previous one bit for bit (``p * 1.0`` is exact). And the results of the
previous engine (main at c41c8975), recorded for every registered model whose automatic
fit does not hang on the last bits of ``exp``, are reproduced: parameters, errors and band.
A deliberate change of ordinary results re-records the file, with the reason.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from numpy.testing import assert_allclose

from _fit_scale_cases import FIT_MODELS, Arr, model_curve, noisy, ordinary_fits
from quantized.calc.fit_scaling import solver_units
from quantized.calc.fit_stats import fit_bands
from quantized.calc.fitting import curve_fit

RECORDED = json.loads(
    (Path(__file__).parent / "fixtures" / "fit_engine_ordinary.json").read_text("utf-8"))


def test_ordinary_curves_get_units_of_one_without_an_evaluation() -> None:
    def never(_p: Arr) -> Arr:
        raise AssertionError("the model was evaluated")

    curves = [c for c in map(model_curve, FIT_MODELS) if c is not None]
    assert len(curves) >= 195
    for x, y in curves:
        for start in (np.zeros(3), np.array([1e-9, 1.0, 1e9])):
            box = np.full(3, np.inf)
            units = solver_units(never, start, np.array([0, -np.inf, -np.inf]), box, [0, 1, 2],
                                 [(x, y, np.ones(x.size))])
            assert units.gain == 1 and np.all(units.unit == 1) and not units.scaled


@pytest.mark.parametrize("name", list(RECORDED))
def test_the_recorded_fits_are_reproduced(name: str) -> None:
    want, spec = RECORDED[name], FIT_MODELS[name]
    curve = model_curve(name)
    assert curve is not None
    x, y = curve[0], noisy(name, curve[1])
    out = curve_fit(x, y, spec["fcn"], want["start"], lower=spec["lb"], upper=spec["ub"])
    errors = np.array(want["errors"])
    assert out["exitFlag"] == 1
    assert np.max(np.abs(out["params"] - want["params"]) / errors) < 1e-5
    assert_allclose(out["errors"], errors, rtol=1e-5)
    band = fit_bands(x, spec["fcn"], out["params"], out["covar"], out["nPoints"], out["nFree"])
    half = (band["ciHi"] - band["yFit"])[[0, x.size // 2, -1]]
    assert_allclose(half, want["band"], rtol=1e-4)


def test_errors_of_a_nearly_undetermined_shape_are_no_longer_too_small() -> None:
    # The registered model whose errors on ordinary data moved for the better. Its fit ends
    # at d = 0.99999, where a step of 6e-6 in d is wide for the exponent 1 / (1 - d).
    # y = (a^e - z)^(1/e) with e = 1 - d and z = exp(-k (x - xc)), differentiated by hand.
    spec = FIT_MODELS["SRichards1"]
    x, y, p0 = next(f[1:] for f in ordinary_fits("SRichards1") if f[0] == "noisy/automatic")
    out = curve_fit(x, y, spec["fcn"], p0)
    a, xc, d, k = out["params"]
    e, z = 1 - d, np.exp(-k * (x - xc))
    w = 1 + (np.expm1(e * np.log(a)) - z)
    log_w = np.log1p(np.expm1(e * np.log(a)) - z)
    curve = np.exp(log_w / e)
    assert_allclose(curve, out["yFit"], rtol=1e-8)
    jac = curve[:, None] * np.stack([
        a ** (e - 1) / w, -k * z / (e * w), log_w / e**2 - a**e * np.log(a) / (e * w),
        (x - xc) * z / (e * w)], axis=1)
    norm = np.linalg.norm(jac, axis=0)
    _, sv, vt = np.linalg.svd(jac / norm, full_matrices=False)
    want = np.sqrt(np.sum((vt.T / sv) ** 2, axis=1) * out["chiSqRed"]) / norm
    assert want[1] > 1e4  # the previous engine said 1.0
    assert_allclose(out["errors"], want, rtol=0.2)
