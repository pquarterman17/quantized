"""Audit 2026-12-26 A2, A6, A9: statistics that must not depend on the unit of Y."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.stats import linregress, ttest_1samp, ttest_ind, ttest_rel

from quantized.app import create_app
from quantized.calc.electrical import hall_analysis
from quantized.calc.peak_multifit import fit_multi_peak
from quantized.calc.stats import lin_regress, t_test

SCALES = [1e-15, 1e-12, 1e-9, 1e-6, 1e-3, 1.0, 1e6, 1e9]
client = TestClient(create_app())

X = np.linspace(0.0, 10.0, 50)
_NOISE = np.random.default_rng(0).standard_normal(X.size)
LINE = 2.0 * X + 1.0 + _NOISE
DATA = {"line": LINE, "noise": _NOISE}


# ── A2: linear regression ───────────────────────────────────────────────────


@pytest.mark.parametrize("name", DATA)
@pytest.mark.parametrize("k", SCALES)
def test_regression_matches_scipy_at_every_scale(name: str, k: float) -> None:
    y = DATA[name]
    ref = linregress(X, y)  # at scale 1
    out = lin_regress(X, y * k, order=1)
    assert out["R2"] == pytest.approx(ref.rvalue**2, rel=1e-9)
    t = ref.slope / ref.stderr
    assert out["fStat"] == pytest.approx(t**2, rel=1e-9)
    assert out["fPvalue"] == pytest.approx(ref.pvalue, rel=1e-8)
    assert out["coeffs"] / k == pytest.approx([ref.intercept, ref.slope], rel=1e-9)
    assert out["se"] / k == pytest.approx([ref.intercept_stderr, ref.stderr], rel=1e-9)
    assert out["tStats"][1] == pytest.approx(t, rel=1e-9)
    assert out["pValues"][1] == pytest.approx(ref.pvalue, rel=1e-8)


def test_regression_route_at_a_small_scale() -> None:
    res = client.post("/api/stats/regression",
                      json={"x": X.tolist(), "y": (LINE * 1e-12).tolist(), "order": 1})
    assert res.status_code == 200, res.text
    assert res.json()["R2"] == pytest.approx(linregress(X, LINE).rvalue ** 2, rel=1e-9)


@pytest.mark.parametrize("value", [0.0, 0.1, 5e-12, 3e9])
def test_regression_of_constant_y_claims_nothing(value: float) -> None:
    out = lin_regress(X, np.full(X.size, value), order=1)
    assert np.isnan(out["R2"]) and np.isnan(out["fStat"]) and np.isnan(out["fPvalue"])
    res = client.post("/api/stats/regression",
                      json={"x": X.tolist(), "y": [value] * X.size, "order": 1})
    assert res.status_code == 200, res.text
    assert res.json()["R2"] is None


@pytest.mark.parametrize("k", SCALES)
def test_regression_of_an_exact_line_stays_significant(k: float) -> None:
    out = lin_regress(X, (2.0 * X + 1.0) * k, order=1)
    assert out["R2"] == pytest.approx(1.0, abs=1e-12)
    assert np.isfinite(out["fStat"]) and out["fStat"] > 1e20
    assert out["fPvalue"] < 1e-100 and out["pValues"][1] < 1e-100


# ── A6: t-test on constant data ─────────────────────────────────────────────


@pytest.mark.parametrize("k", SCALES)
@pytest.mark.parametrize("tail", ["both", "left", "right"])
@pytest.mark.parametrize(
    ("x", "y", "paired"),
    [
        ([5.0, 5.0, 5.0], None, False),
        ([0.1, 0.1, 0.1], None, False),  # np.std is 1.7e-17, not 0
        ([5.0, 5.0, 5.0], [3.0, 3.0, 3.0], False),
        ([1.1, 2.1, 3.1], [1.0, 2.0, 3.0], True),  # constant differences
    ],
)
def test_ttest_refuses_data_without_spread(
    x: list[float], y: list[float] | None, paired: bool, tail: str, k: float
) -> None:
    with pytest.raises(ValueError, match="no spread"):
        t_test(np.array(x) * k, None if y is None else np.array(y) * k, paired=paired, tail=tail)


@pytest.mark.parametrize("tail", ["both", "left", "right"])
def test_ttest_of_constant_data_equal_to_the_null_is_not_significant(tail: str) -> None:
    for out in (t_test(np.full(3, 0.1), mu=0.1, tail=tail),
                t_test(np.full(3, 0.1), np.full(7, 0.1), tail=tail)):
        assert out["pValue"] == 1.0 and out["reject"] is False


def test_ttest_of_a_tiny_constant_is_not_taken_for_zero() -> None:
    with pytest.raises(ValueError, match="no spread"):
        t_test(np.full(3, 1e-20))  # was p = 1


@pytest.mark.parametrize("k", SCALES)
def test_ttest_with_spread_matches_scipy_at_every_scale(k: float) -> None:
    a, b = _NOISE[:20] + 0.5, _NOISE[20:]
    for out, ref in (
        (t_test(a * k), ttest_1samp(a, 0.0)),
        (t_test(a * k, b * k), ttest_ind(a, b, equal_var=False)),
        (t_test(a[:20] * k, b[:20] * k, paired=True), ttest_rel(a[:20], b[:20])),
        (t_test(np.full(5, 2.0 * k), b * k), ttest_ind(np.full(5, 2.0), b, equal_var=False)),
    ):
        assert out["tStat"] == pytest.approx(ref.statistic, rel=1e-9)
        assert out["pValue"] == pytest.approx(ref.pvalue, rel=1e-8)


def test_ttest_route_refuses_constant_data_plainly() -> None:
    for body in ({"x": [5, 5, 5], "tail": "left"}, {"x": [5, 5, 5], "y": [3, 3, 3]},
                 {"x": [5e-9] * 3, "y": [3e-9] * 3}):
        res = client.post("/api/stats/ttest", json=body)
        assert res.status_code == 422, res.text
        assert "no spread" in res.json()["detail"]


# ── A9: R² of noise in small units ──────────────────────────────────────────


@pytest.mark.parametrize("k", SCALES)
def test_hall_sweep_r2_is_scale_invariant(k: float) -> None:
    for y in DATA.values():
        out = hall_analysis(list(X), list(y * k))
        assert out["fit_r2"] == pytest.approx(linregress(X, y).rvalue ** 2, rel=1e-9)


def test_hall_sweep_route_at_a_small_scale() -> None:
    res = client.post("/api/electrical/hall-sweep",
                      json={"field": X.tolist(), "hall_resistance": (_NOISE * 1e-9).tolist()})
    assert res.status_code == 200, res.text
    assert res.json()["fit_r2"] == pytest.approx(linregress(X, _NOISE).rvalue ** 2, rel=1e-9)


@pytest.mark.parametrize("value", [0.0, 0.1, 5e-12])
def test_hall_sweep_of_a_constant_signal_is_an_exact_flat_line(value: float) -> None:
    assert hall_analysis(list(X), [value] * X.size)["fit_r2"] == 1.0


@pytest.mark.parametrize("k", SCALES)
@pytest.mark.parametrize("polish", [False, True])
def test_multi_peak_r2_of_noise_is_scale_invariant(polish: bool, k: float) -> None:
    seeds = [{"center": 5.0, "fwhm": 1.0, "height": 1.0}]
    out = fit_multi_peak(X, _NOISE * k, [{**seeds[0], "height": k}], polish=polish)
    resid = _NOISE * k - _model(out, X)
    want = 1.0 - np.sum((resid / k) ** 2) / np.sum((_NOISE - _NOISE.mean()) ** 2)
    assert out["R2"] == pytest.approx(want, rel=1e-6)
    assert out["R2"] < 0.9


def _model(out: dict[str, Any], x: np.ndarray) -> np.ndarray:
    """The fitted Lorentzians + polynomial background, rebuilt from the result."""
    total = np.polyval(out["bgCoeffs"][::-1], x)
    for p in out["peaks"]:
        total = total + p["height"] / (1.0 + 4.0 * ((x - p["center"]) / p["fwhm"]) ** 2)
    return np.asarray(total)
