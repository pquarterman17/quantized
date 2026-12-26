"""Audit 2026-12-26 A1: a peak fit must not depend on the unit Y is written in.

Multiplying Y by k multiplies heights, background and their errors by k and leaves
centres, widths and R^2 alone. The reference is the same fit at k = 1.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc._map_points import read_points
from quantized.calc.map_peaks import find_map_peaks
from quantized.calc.peak_model_fit import fit_peak_model
from quantized.calc.peak_multifit import fit_multi_peak
from quantized.datastruct import DataStruct

SCALES = [1e-12, 1e-11, 1e-9, 1e-8, 1e-6, 1e-4, 1e-3, 1.0, 1e6, 1e9]
RTOL = 1e-5
client = TestClient(create_app())


def _gauss(x: np.ndarray, h: float, c: float, w: float) -> np.ndarray:
    return np.asarray(h * np.exp(-4 * np.log(2) * ((x - c) / w) ** 2))


X = np.linspace(0.0, 10.0, 201)
Y = (_gauss(X, 1.0, 4.0, 0.8) + _gauss(X, 0.6, 6.0, 1.2) + 0.05
     + 0.005 * np.random.default_rng(1).standard_normal(X.size))


def _seeds(k: float) -> list[dict[str, float]]:
    return [{"center": 4.1, "fwhm": 0.6, "height": 0.9 * k},
            {"center": 5.8, "fwhm": 0.9, "height": 0.5 * k}]


def _multi(k: float, **kw: Any) -> dict[str, Any]:
    return fit_multi_peak(X, Y * k, _seeds(k), model="Gaussian", polish=True, **kw)


def _check_multi(out: dict[str, Any], ref: dict[str, Any], k: float) -> None:
    assert out["converged"] is True
    assert out["R2"] == pytest.approx(ref["R2"], rel=RTOL)
    assert out["R2"] > 0.99
    for got, want in zip(out["peaks"], ref["peaks"], strict=True):
        for key in ("center", "fwhm", "centerErr", "fwhmErr"):
            assert got[key] == pytest.approx(want[key], rel=1e-3 if "Err" in key else RTOL), key
        for key in ("height", "area", "heightErr", "areaErr"):
            assert got[key] / k == pytest.approx(want[key], rel=1e-3 if "Err" in key else RTOL), key


@pytest.mark.parametrize("k", SCALES)
def test_multi_peak_is_scale_invariant(k: float) -> None:
    ref, out = _multi(1.0), _multi(k)
    _check_multi(out, ref, k)
    assert out["rmse"] / k == pytest.approx(ref["rmse"], rel=RTOL)
    assert np.asarray(out["bgCoeffs"]) / k == pytest.approx(ref["bgCoeffs"], rel=1e-3, abs=1e-6)
    assert np.asarray(out["params"])[[1, 4]] == pytest.approx(
        np.asarray(ref["params"])[[1, 4]], rel=RTOL)


@pytest.mark.parametrize("k", [1e-9, 1e9])
def test_multi_peak_weighted_and_auto_background(k: float) -> None:
    ref = _multi(1.0, sigma=np.full(X.size, 0.005), bg_auto=True)
    out = _multi(k, sigma=np.full(X.size, 0.005 * k), bg_auto=True)
    assert out["bgDegree"] == ref["bgDegree"]
    assert out["chi2Red"] == pytest.approx(ref["chi2Red"], rel=RTOL)
    _check_multi(out, ref, k)


def _model_fit(k: float) -> dict[str, Any]:
    params: list[dict[str, Any]] = []
    for i, s in enumerate(_seeds(k)):
        params += [{"name": f"p{i}.{f}", "value": s[f], "vary": True}
                   for f in ("center", "height", "fwhm")]
    params += [{"name": f"bg.c{i}", "value": 0.0, "vary": True} for i in (0, 1)]
    return fit_peak_model(X, Y * k, ["gaussian", "gaussian"], params)


@pytest.mark.parametrize("k", SCALES)
def test_model_fit_is_scale_invariant(k: float) -> None:
    ref, out = _model_fit(1.0), _model_fit(k)
    assert out["success"] is True
    assert out["metrics"]["r_squared"] == pytest.approx(ref["metrics"]["r_squared"], rel=RTOL)
    for got, want in zip(out["peaks"], ref["peaks"], strict=True):
        for key in ("center", "fwhm"):
            assert got[key] == pytest.approx(want[key], rel=RTOL)
            assert got[f"{key}_stderr"] == pytest.approx(want[f"{key}_stderr"], rel=1e-3)
        for key in ("height", "area"):
            assert got[key] / k == pytest.approx(want[key], rel=RTOL)
            assert got[f"{key}_stderr"] / k == pytest.approx(want[f"{key}_stderr"], rel=1e-3)


def _map_ds(k: float) -> DataStruct:
    gx, gy = np.meshgrid(np.linspace(0, 10, 41), np.linspace(0, 10, 41))
    z = (np.exp(-((gx - 4.2) ** 2 / 1.3 + (gy - 5.7) ** 2 / 2.1)) + 0.1
         + 0.005 * np.random.default_rng(2).standard_normal(gx.shape))
    cols = np.column_stack([gx.ravel(), gy.ravel(), z.ravel() * k])
    return DataStruct.create(np.arange(gx.size), cols,
                             labels=["x", "y", "z"], units=["", "", ""], metadata={})


def _map(k: float) -> dict[str, Any]:
    return find_map_peaks(read_points(_map_ds(k), 0, 1, 2), n_peaks=1)["peaks"][0]


@pytest.mark.parametrize("k", SCALES)
def test_map_peak_is_scale_invariant(k: float) -> None:
    ref, out = _map(1.0), _map(k)
    assert out["ok"] is True and out["message"] == ""
    assert out["r2"] == pytest.approx(ref["r2"], rel=RTOL)
    for key in ("x0", "y0", "fwhm_x", "fwhm_y", "x0_err", "fwhm_x_err"):
        assert out[key] == pytest.approx(ref[key], rel=1e-3 if "err" in key else RTOL), key
    for key in ("amplitude", "volume", "background", "amplitude_err", "volume_err"):
        assert out[key] / k == pytest.approx(ref[key], rel=1e-3 if "err" in key else RTOL), key


def test_routes_at_a_small_scale() -> None:
    k = 1e-9
    body = {"x": X.tolist(), "y": (Y * k).tolist()}
    multi = client.post("/api/peaks/fit-multi",
                        json={**body, "peaks": _seeds(k), "model": "Gaussian"})
    assert multi.status_code == 200, multi.text
    assert [p["center"] for p in multi.json()["peaks"]] == pytest.approx([4.0, 6.0], abs=0.01)
    params: list[dict[str, Any]] = []
    for i, s in enumerate(_seeds(k)):
        params += [{"name": f"p{i}.{f}", "value": s[f], "vary": True}
                   for f in ("center", "height", "fwhm")]
    params += [{"name": f"bg.c{i}", "value": 0.0, "vary": True} for i in (0, 1)]
    model = client.post("/api/peaks/model-fit", json={
        **body, "shapes": ["gaussian", "gaussian"], "parameters": params})
    assert model.status_code == 200, model.text
    assert [p["center"] for p in model.json()["peaks"]] == pytest.approx([4.0, 6.0], abs=0.01)


def test_map_route_at_a_small_scale() -> None:
    res = client.post("/api/map-analysis/peaks", json={
        "dataset": _map_ds(1e-9).to_dict(), "x_col": 0, "y_col": 1, "z_col": 2, "n_peaks": 1})
    assert res.status_code == 200, res.text
    assert res.json()["values"][0][0] == pytest.approx(4.2, abs=0.01)
