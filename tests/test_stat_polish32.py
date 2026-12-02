"""Wave 32 polish: Q-Q on a sample with no spread, the R^2 of the drawn line, and a Pareto
total that overflows. Each refusal is checked on the screen and export routes."""

from __future__ import annotations

import json
import warnings
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy import stats as sps

from quantized.app import app
from quantized.calc.plots2_stats import pareto_table
from quantized.calc.statplots import qq_plot
from quantized.calc.statplots_pareto import pareto_series

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
QQ = json.loads((WIRE / "stat_qq.json").read_text(encoding="utf-8"))
PARETO = json.loads((WIRE / "stat_pareto.json").read_text(encoding="utf-8"))["cases"]
SAMPLE = np.array(QQ["data"])


@pytest.mark.parametrize(
    ("band", "line"), [("order", "ls"), ("order", "quartile"), ("wald", "moment")]
)
def test_a_constant_sample_band_is_refused_with_the_reason_and_no_warning(
    band: str, line: str
) -> None:
    with warnings.catch_warnings():
        warnings.simplefilter("error")  # a numpy divide warning would raise
        with pytest.raises(ValueError, match=r"no spread \(every value is 4\.5\)"):
            qq_plot([4.5] * 6, band=band, line=line)
        body = {"data": [4.5] * 6, "band": band, "line": line}
        screen = client.post("/api/statplots/qq", json=body)
        base = QQ["cases"]["moment_wald_theory_x"]["export_request"]
        dist3 = {**base["dist3"], "band": band, "line": line}
        export = client.post(
            "/api/export/statplot-figure", json={**base, "data": [4.5] * 6, "dist3": dist3}
        )
    for r in (screen, export):
        assert r.status_code == 422, r.text
        assert "the sample has no spread (every value is 4.5)" in r.text


def test_a_constant_sample_without_a_band_still_draws() -> None:
    assert qq_plot([2.0, 2.0, 2.0, 2.0])["slope"] == 0.0


@pytest.mark.parametrize("line", ["quartile", "moment"])
def test_r_squared_is_that_of_the_drawn_line(line: str) -> None:
    res = qq_plot(SAMPLE, line=line)
    theo = np.array(res["theoretical_quantiles"])
    y = np.array(res["sample_quantiles"])
    fitted = res["intercept"] + res["slope"] * theo
    expected = 1.0 - np.sum((y - fitted) ** 2) / np.sum((y - y.mean()) ** 2)
    np.testing.assert_allclose(res["r_squared"], expected, rtol=1e-12)
    ls = sps.linregress(theo, y).rvalue ** 2
    assert res["r_squared"] <= ls + 1e-12  # least squares is the best a line can do
    assert abs(res["r_squared"] - ls) > 1e-6  # and the drawn line is not it


def test_r_squared_of_the_least_squares_line_is_linregress() -> None:
    res = qq_plot(SAMPLE)
    theo = np.array(res["theoretical_quantiles"])
    np.testing.assert_allclose(res["r_squared"], sps.linregress(theo, np.sort(SAMPLE)).rvalue ** 2)


def test_a_pareto_total_past_the_float_limit_is_refused() -> None:
    with pytest.raises(ValueError, match="more than the largest number"):
        pareto_series(["a", "a", "b"], [1e308, 1e308, 1.0])
    with pytest.raises(ValueError, match="more than the largest number"):
        pareto_table(["a", "b"], [1e308, 1e308])
    ok = pareto_series(["a", "b"], [1e308, 1.0])  # a large but storable total still draws
    assert all(np.isfinite(ok["percent"])) and all(np.isfinite(ok["cumulative"]))


def test_the_overflow_is_a_422_on_the_screen_and_export_routes() -> None:
    req: dict[str, Any] = json.loads(json.dumps(PARETO["sum"]["request"]))
    labels = ["a", "a", "b"]
    req.update(labels=labels, data=[1e308, 1e308, 1.0])
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 422, r.text
    assert "more than the largest number" in r.text


@pytest.mark.parametrize("line", ["ls", "quartile", "moment"])
def test_a_constant_sample_has_no_r_squared_and_says_why(line: str) -> None:
    """The calc is the one place: the screen route returns what it returns, never NaN."""
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        res = qq_plot([2.0, 2.0, 2.0, 2.0], line=line)
    assert res["r_squared"] is None
    assert res["r_squared_reason"] == "no spread"
    r = client.post("/api/statplots/qq", json={"data": [2.0] * 4, "line": line})
    assert r.status_code == 200, r.text
    assert "NaN" not in r.text
    body = r.json()
    assert body["r_squared"] is None
    assert body["r_squared_reason"] == "no spread"


def test_a_sample_with_spread_has_no_reason_key() -> None:
    assert "r_squared_reason" not in qq_plot(SAMPLE)
