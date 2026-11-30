"""Stat Stage Q-Q options: reference line, confidence band, orientation (wire fixture).

Every number is checked against an independent computation (numpy / scipy written out here,
a Monte Carlo coverage for the band). Frontend half of the fixture: Stage/statQQParity.test.ts.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy import stats as sps

from quantized.app import app
from quantized.calc.figure_qq import qq_geometry
from quantized.calc.statplots import qq_plot
from quantized.calc.statplots_qq import wald_half_width

client = TestClient(app)
_FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_qq.json").read_text(encoding="utf-8")
)
FIX = _FIXTURE["cases"]
SAMPLE = np.array(_FIXTURE["data"])


def _blom(n: int) -> np.ndarray:
    return (np.arange(1, n + 1) - 0.375) / (n + 0.25)


def test_default_is_unchanged() -> None:
    res = qq_plot(SAMPLE)
    assert set(res) == {
        "theoretical_quantiles",
        "sample_quantiles",
        "slope",
        "intercept",
        "r_squared",
        "dist",
        "n",
    }
    theo = sps.norm.ppf(_blom(SAMPLE.size))
    fit = sps.linregress(theo, np.sort(SAMPLE))
    np.testing.assert_allclose([res["slope"], res["intercept"]], [fit.slope, fit.intercept])


@pytest.mark.parametrize("dist", ["norm", "logistic", "laplace"])
def test_quartile_line_is_numpy_q1_q3(dist: str) -> None:
    res = qq_plot(SAMPLE, dist=dist, line="quartile")
    rv = getattr(sps, dist)
    d1, d3 = np.quantile(np.sort(SAMPLE), [0.25, 0.75])  # numpy linear (type 7) quartiles
    t1, t3 = rv.ppf(0.25), rv.ppf(0.75)
    slope = (d3 - d1) / (t3 - t1)
    np.testing.assert_allclose(res["slope"], slope)
    np.testing.assert_allclose(res["intercept"], d1 - slope * t1)
    assert res["line"] == "quartile"
    # the line passes through both quartile points
    np.testing.assert_allclose(res["slope"] * np.array([t1, t3]) + res["intercept"], [d1, d3])


def test_quartile_line_matches_r_qqline() -> None:
    # R: quantile(c(1, 2, 4, 8, 16, 32, 64, 128), c(.25, .75)) = 3.5, 40 (type 7);
    # qqline slope = diff(y) / diff(qnorm(c(.25, .75))), intercept = y[1] - slope * x[1]
    res = qq_plot([1, 2, 4, 8, 16, 32, 64, 128], line="quartile")
    np.testing.assert_allclose(res["slope"], (40.0 - 3.5) / (2 * sps.norm.ppf(0.75)))
    np.testing.assert_allclose(res["intercept"], 21.75)


def test_moment_line_is_mean_and_sd() -> None:
    res = qq_plot(SAMPLE, line="moment")
    np.testing.assert_allclose(res["slope"], SAMPLE.std(ddof=1))
    np.testing.assert_allclose(res["intercept"], SAMPLE.mean())
    lg = qq_plot(SAMPLE, dist="logistic", line="moment")  # slope = sd / std(logistic)
    np.testing.assert_allclose(lg["slope"], SAMPLE.std(ddof=1) / (np.pi / np.sqrt(3)))
    un = qq_plot(SAMPLE, dist="uniform", line="moment")  # uniform(0, 1): mean 1/2, std sqrt(1/12)
    np.testing.assert_allclose(un["slope"], SAMPLE.std(ddof=1) * np.sqrt(12))
    np.testing.assert_allclose(un["intercept"], SAMPLE.mean() - un["slope"] * 0.5)


@pytest.mark.parametrize("dist", ["norm", "logistic", "laplace", "uniform"])
@pytest.mark.parametrize("line", ["ls", "quartile", "moment"])
def test_order_band_against_scipy(dist: str, line: str) -> None:
    level = 0.9
    res = qq_plot(SAMPLE, dist=dist, line=line, band="order", level=level)
    rv = getattr(sps, dist)
    n = SAMPLE.size
    for i in range(1, n + 1):  # written out one order statistic at a time
        lo_u = sps.beta(i, n - i + 1).ppf(0.05)
        hi_u = sps.beta(i, n - i + 1).ppf(0.95)
        lo = res["intercept"] + res["slope"] * rv.ppf(lo_u)
        hi = res["intercept"] + res["slope"] * rv.ppf(hi_u)
        np.testing.assert_allclose(res["band"]["lower"][i - 1], lo, rtol=1e-12, atol=1e-12)
        np.testing.assert_allclose(res["band"]["upper"][i - 1], hi, rtol=1e-12, atol=1e-12)
    assert res["band"]["method"] == "order" and res["band"]["level"] == level
    lower, upper = np.array(res["band"]["lower"]), np.array(res["band"]["upper"])
    assert np.all(lower < upper)
    assert np.all(np.diff(lower) >= 0) and np.all(np.diff(upper) >= 0)


def test_order_band_is_pointwise_95_percent_by_simulation() -> None:
    """No new wrong values: simulate the order statistics themselves (no beta in the check)."""
    n = 12
    # a standard-normal sample whose moment line is the identity is not available, so build the
    # band for the standard normal through the module with an exact N(0, 1) reference line:
    theo = sps.norm.ppf(_blom(n))
    res = qq_plot(theo, line="moment", band="order", level=0.95)  # sd of Blom z, mean 0
    slope, intercept = res["slope"], res["intercept"]
    assert abs(intercept) < 1e-12
    sims = np.sort(np.random.default_rng(7).standard_normal((40000, n)), axis=1) * slope
    lower, upper = np.array(res["band"]["lower"]), np.array(res["band"]["upper"])
    inside = ((sims >= lower) & (sims <= upper)).mean(axis=0)
    np.testing.assert_allclose(inside, 0.95, atol=0.01)


def _origin_vertical_band(t: np.ndarray, n: int, mean: float, sd: float, level: float):
    """Origin's band written out independently: y = t -/+ s * Z * sqrt(1/n + u**2 / (2n - 3)),
    a VERTICAL interval about y = x at the sample value t (sample on X)."""
    crit = sps.norm.ppf(0.5 + level / 2)
    u = (t - mean) / sd
    h = crit * sd * np.sqrt(1 / n + u**2 / (2 * n - 3))
    return t - h, t + h


def test_wald_band_is_origins_vertical_interval_at_each_sample_value() -> None:
    """The DRAWN curves (``qq_geometry``, data on X) equal Origin's band at the sample values, in
    the plot's own units. A horizontal interval at a fixed quantile is a different curve."""
    rng = np.random.default_rng(3)
    x = rng.normal(10.0, 3.0, 30)
    n, mean, sd = x.size, x.mean(), x.std(ddof=1)
    res = qq_plot(x, line="moment", band="wald", level=0.95)
    assert res["band"]["axis"] == "sample"
    geo = qq_geometry(res, "data")  # sample on X, z on Y
    t = np.array([v[0] for v in geo["lower"]])
    np.testing.assert_allclose(t, np.sort(x))  # one vertex per sample value
    lo, hi = _origin_vertical_band(t, n, mean, sd, 0.95)
    # the z axis is (expected value - mean) / sd
    np.testing.assert_allclose([v[1] for v in geo["lower"]], (lo - mean) / sd, rtol=1e-12)
    np.testing.assert_allclose([v[1] for v in geo["upper"]], (hi - mean) / sd, rtol=1e-12)
    # theory on X: the same curve, every vertex swapped
    swapped = qq_geometry(res, "theory")
    np.testing.assert_allclose(np.array(swapped["lower"]), np.array(geo["lower"])[:, ::-1])
    # and it is NOT the horizontal interval about the line at a fixed quantile
    z = sps.norm.ppf(_blom(n))
    horizontal_lo = mean + sd * z - wald_half_width(z, n, sd, 0.95)
    drawn_lo_at_z = np.interp(z, (lo - mean) / sd, t)  # where the drawn lower curve crosses z_i
    assert np.max(np.abs(drawn_lo_at_z - horizontal_lo)) > 0.05 * sd


def test_wald_half_width_formula() -> None:
    n, sd = SAMPLE.size, SAMPLE.std(ddof=1)
    z = sps.norm.ppf(_blom(n))
    half = 1.959963984540054 * sd * np.sqrt(1 / n + z**2 / (2 * n - 3))
    np.testing.assert_allclose(wald_half_width(z, n, sd, 0.95), half)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"band": "order", "level": 0.0},
        {"band": "order", "level": 1.0},
        {"band": "order", "level": 1.5},
        {"band": "order", "level": float("nan")},
        {"band": "wald", "dist": "logistic", "line": "moment"},
        {"band": "wald"},  # the default (least-squares) line
        {"band": "wald", "line": "quartile"},
        {"line": "median"},
        {"band": "bootstrap"},
    ],
)
def test_refusals(kwargs: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        qq_plot(SAMPLE, **kwargs)


def test_level_is_ignored_without_a_band() -> None:
    assert "band" not in qq_plot(SAMPLE, level=7.0)


def test_geometry_orientation_swaps_every_vertex() -> None:
    res = qq_plot(SAMPLE, line="quartile", band="order")
    a, b = qq_geometry(res, "theory"), qq_geometry(res, "data")
    assert a.keys() == b.keys() == {"points", "line", "lower", "upper"}
    for k in a:
        np.testing.assert_array_equal(np.array(b[k]), np.array(a[k])[:, ::-1])
    t = np.array(res["theoretical_quantiles"])
    np.testing.assert_allclose(a["line"][0], [t.min(), res["slope"] * t.min() + res["intercept"]])
    with pytest.raises(ValueError):
        qq_geometry(res, "sideways")


def _close(a: Any, b: Any) -> None:
    if isinstance(b, dict):
        assert a.keys() == b.keys()
        for k in b:
            _close(a[k], b[k])
    elif isinstance(b, list):
        assert len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _close(x, y)
    elif isinstance(b, float):
        np.testing.assert_allclose(a, b, rtol=1e-9, atol=1e-12)
    else:
        assert a == b


@pytest.mark.parametrize("case", sorted(FIX))
def test_fixture_response_geometry_and_route(case: str) -> None:
    c = FIX[case]
    r = client.post("/api/statplots/qq", json=c["stats_request"])
    assert r.status_code == 200, r.text
    _close(r.json(), c["response"])
    opts = c["export_request"]["dist3"]
    _close(qq_geometry(c["response"], opts["orientation"]), c["geometry"])


def _gid_points(svg: str, gid: str) -> list[tuple[float, float]]:
    """The path vertices of the SVG element with this gid."""
    root = ET.fromstring(svg)
    ns = "{http://www.w3.org/2000/svg}"
    for g in root.iter(ns + "g"):
        if g.get("id") == gid:
            d = [e.get("d") for e in g.iter(ns + "path") if e.get("d")]
            nums = [float(v) for v in " ".join(d).replace("M", " ").replace("L", " ").split()]
            return list(zip(nums[0::2], nums[1::2], strict=False))
    raise AssertionError(f"no element with gid {gid}")


@pytest.mark.parametrize("case", sorted(FIX))
def test_export_draws_the_fixture_geometry(case: str) -> None:
    c = FIX[case]
    r = client.post("/api/export/statplot-figure", json=c["export_request"])
    assert r.status_code == 200, r.text
    svg = r.text
    geo = c["geometry"]
    has_band = "lower" in geo
    assert ("qq-band-lower" in svg) is has_band and ("qq-band-upper" in svg) is has_band
    assert "qq-line" in svg and "qq-points" in svg
    # the drawn vertices are the geometry's, up to one affine map per axis (the axes' own scale)
    keys = [("line", "qq-line")] + (
        [("lower", "qq-band-lower"), ("upper", "qq-band-upper")] if has_band else []
    )
    for key, gid in keys:
        drawn = np.array(_gid_points(svg, gid))
        want = np.array(geo[key])
        assert drawn.shape == want.shape
        ay = np.polyfit(want[:, 1], drawn[:, 1], 1)
        np.testing.assert_allclose(np.polyval(ay, want[:, 1]), drawn[:, 1], atol=0.05)
        ax = np.polyfit(want[:, 0], drawn[:, 0], 1)
        np.testing.assert_allclose(np.polyval(ax, want[:, 0]), drawn[:, 0], atol=0.05)


def test_export_and_route_refuse_with_the_same_predicate() -> None:
    stats = {
        "data": [float(v) for v in SAMPLE],
        "dist": "logistic",
        "band": "wald",
        "line": "moment",
    }
    base = FIX["moment_wald_theory_x"]["export_request"]
    a = client.post("/api/statplots/qq", json=stats)
    b = client.post("/api/export/statplot-figure", json={**base, "dist": "logistic"})
    assert a.status_code == 422 and b.status_code == 422
    assert "Wald" in a.json()["detail"] and "Wald" in b.json()["detail"]
    for level in (0.0, 1.0):
        bad = {**base, "dist3": {**base["dist3"], "level": level}}
        assert client.post("/api/export/statplot-figure", json=bad).status_code == 422
        assert (
            client.post(
                "/api/statplots/qq", json={**stats, "dist": "norm", "level": level}
            ).status_code
            == 422
        )
    # options that name another kind are refused
    assert (
        client.post("/api/export/statplot-figure", json={**base, "kind": "histogram"}).status_code
        == 422
    )


def test_route_default_response_has_no_new_keys() -> None:
    r = client.post("/api/statplots/qq", json={"data": [float(v) for v in SAMPLE]})
    assert r.status_code == 200
    assert "band" not in r.json() and "line" not in r.json()


def test_another_plots_options_never_reach_a_qq() -> None:
    from quantized.calc.figure_statplots import render_statplot_figure

    with pytest.raises(ValueError, match="do not apply"):
        render_statplot_figure("qq", [1, 2, 3, 4], dist2={"ci": True})
    with pytest.raises(ValueError, match="do not apply"):
        render_statplot_figure("qq", [1, 2, 3, 4], dist2={"type": "paired"})
    base = FIX["default"]["export_request"]
    paired = {**base, "dist3": {"type": "paired", "ci": False}}
    assert client.post("/api/export/statplot-figure", json=paired).status_code == 422


def test_wald_needs_the_mean_and_sd_line_on_both_routes() -> None:
    """The half width is derived for the mean-and-SD line: one predicate refuses any other."""
    data = [float(v) for v in SAMPLE]
    base = FIX["moment_wald_theory_x"]["export_request"]
    for line in ("ls", "quartile"):
        a = client.post("/api/statplots/qq", json={"data": data, "band": "wald", "line": line})
        b = client.post(
            "/api/export/statplot-figure", json={**base, "dist3": {**base["dist3"], "line": line}}
        )
        assert a.status_code == b.status_code == 422
        assert "mean-and-SD" in a.json()["detail"] and "mean-and-SD" in b.json()["detail"]
    ok = client.post("/api/statplots/qq", json={"data": data, "band": "wald", "line": "moment"})
    assert ok.status_code == 200


def test_probability_kind_takes_qq_options_on_both_routes() -> None:
    """``calc`` accepts Q-Q options for the ``probability`` kind; the export route used to 422."""
    from quantized.calc.figure_statplots import render_statplot_figure

    base = FIX["quartile_order_data_x"]["export_request"]
    r = client.post("/api/export/statplot-figure", json={**base, "kind": "probability"})
    assert r.status_code == 200, r.text
    png = render_statplot_figure("probability", base["data"], fmt="png", dist2=base["dist3"])
    assert png[1:4] == b"PNG"
