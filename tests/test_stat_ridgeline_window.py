"""The ridgeline's opt-in value window, density extension, fill opacity and outline.

The numbers: cutting a density's tails or windowing the axis only chooses what is SHOWN; every
density is ``scipy.stats.gaussian_kde`` at the same bandwidth, never renormalised. The look is
pinned screen <-> export by ``tests/fixtures/wire/stat_ridgeline_window.json`` (frontend half:
``Stage/statRidgeWindow.test.tsx``). Read back from the REAL export route's SVG as well."""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from scipy import stats as sps

from quantized.app import app
from quantized.calc.figure_dist2 import draw_ridgeline, ridge_look
from quantized.calc.statplots_ridge_style import RIDGE_ALPHA, RIDGE_OUTLINE_COLOR, ridge_alpha
from quantized.calc.statplots_ridgeline import ridgeline_geometry, ridgeline_series

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
G = [[1.0, 1.5, 2.0, 2.2, 2.5, 3.0, 3.1, 4.0], [2.0, 3.0, 3.5, 4.0, 4.2, 5.0, 5.5, 6.0, 6.5]]


def _fx() -> dict[str, Any]:
    return dict(json.loads((WIRE / "stat_ridgeline_window.json").read_text(encoding="utf-8")))


def _ax() -> Any:
    fig = Figure()
    FigureCanvasAgg(fig)
    return fig.subplots()


def test_density_is_the_kde_at_any_extension() -> None:
    for cut in (0.0, 1.0, 2.0, 4.0):
        r = ridgeline_series(G, cut=cut, n_points=64)
        for v, g in zip(G, r["groups"], strict=True):
            a = np.asarray(v)
            kde = sps.gaussian_kde(a, bw_method="scott")
            bw = float(np.sqrt(kde.covariance[0, 0]))
            assert g["bandwidth"] == pytest.approx(bw, rel=1e-12)
            assert g["x"][0] == pytest.approx(a.min() - cut * bw, abs=1e-12)
            assert g["x"][-1] == pytest.approx(a.max() + cut * bw, abs=1e-12)
            np.testing.assert_allclose(g["density"], kde(g["x"]), rtol=1e-12, atol=1e-15)


def test_default_extension_is_todays_two_bandwidths() -> None:
    assert ridgeline_series(G, n_points=32) == ridgeline_series(G, n_points=32, cut=2.0)


def test_a_window_never_renormalises_a_density() -> None:
    r = ridgeline_series(G, n_points=64)
    plain = ridgeline_geometry(r, 1.5)
    win = ridgeline_geometry(r, 1.5, x_min=2.0, x_max=4.0)
    assert win["domain"] == [2.0, 4.0]
    assert win["y_domain"] == plain["y_domain"]
    # the same vertices: heights are still the full-grid density
    assert win["ridges"] == plain["ridges"]
    only_min = ridgeline_geometry(r, 1.5, x_min=2.0)
    assert only_min["domain"] == [2.0, r["domain"][1]]
    only_max = ridgeline_geometry(r, 1.5, x_max=5.0)
    assert only_max["domain"] == [r["domain"][0], 5.0]


def test_refusals() -> None:
    r = ridgeline_series(G, n_points=16)
    for bad in (-0.1, 10.5, float("nan"), float("inf")):
        with pytest.raises(ValueError, match="cut"):
            ridgeline_series(G, cut=bad)
    with pytest.raises(ValueError, match="no width"):
        ridgeline_geometry(r, 1.0, x_min=3.0, x_max=3.0)
    with pytest.raises(ValueError, match="no width"):
        ridgeline_geometry(r, 1.0, x_min=100.0)  # a one-sided window past the data
    with pytest.raises(ValueError, match="finite"):
        ridgeline_geometry(r, 1.0, x_max=float("nan"))
    for bad_alpha in (0.0, -1.0, 1.5):
        with pytest.raises(ValueError, match="opacity"):
            ridge_alpha(bad_alpha)
    assert ridge_alpha(None) == RIDGE_ALPHA == 0.7


def test_look_keys_are_only_those_set() -> None:
    assert ridge_look({}) == {}
    assert ridge_look({"cut": None, "x_min": None, "alpha": None, "outline": False}) == {}
    assert ridge_look({"cut": 1, "x_min": -1, "x_max": 9, "alpha": 0.4, "outline": True}) == {
        "cut": 1.0, "x_min": -1.0, "x_max": 9.0, "alpha": 0.4, "outline": True,
    }


def test_route_takes_the_extension_and_matches_the_fixture() -> None:
    fx = _fx()
    r = client.post("/api/statplots/ridgeline", json={
        "groups": fx["request"]["data"], "bw": "scott", "n_points": 32, "cut": 1.0})
    assert r.status_code == 200, r.text
    got = r.json()
    for g, e in zip(got["groups"], fx["response"]["groups"], strict=True):
        np.testing.assert_allclose(g["x"], e["x"], rtol=0, atol=1e-9)
        np.testing.assert_allclose(g["density"], e["density"], rtol=1e-9, atol=1e-12)
    for bad in (-1, 11):
        r = client.post("/api/statplots/ridgeline", json={"groups": G, "cut": bad})
        assert r.status_code == 422


def test_fixture_geometry_is_what_python_builds() -> None:
    fx = _fx()
    req = fx["request"]
    look = req["ridgeline"]
    series = ridgeline_series(req["data"], n_points=32, cut=look["cut"])
    geo = ridgeline_geometry(series, look["overlap"], x_min=look["x_min"], x_max=look["x_max"])
    assert geo["domain"] == fx["geometry"]["domain"] == [look["x_min"], look["x_max"]]
    for a, b in zip(geo["ridges"], fx["geometry"]["ridges"], strict=True):
        np.testing.assert_allclose(a["fill"], b["fill"], rtol=0, atol=1e-9)
        np.testing.assert_allclose(a["line"], b["line"], rtol=0, atol=1e-9)
    assert fx["outline_color"] == RIDGE_OUTLINE_COLOR


def test_export_draws_the_fixture_look() -> None:
    fx = _fx()
    req = fx["request"]
    look = req["ridgeline"]
    ax = _ax()
    draw_ridgeline(ax, req["data"], req["labels"], overlap=look["overlap"], bw=look["bw"],
                   n_points=32, **ridge_look(look))
    geo = fx["geometry"]
    for k, rd in enumerate(geo["ridges"]):
        fill = next(p for p in ax.patches if p.get_gid() == f"ridge-fill-{k}")
        assert fill.get_alpha() == pytest.approx(look["alpha"])
        closed = np.asarray(fill.get_xy())[:-1]
        np.testing.assert_allclose(closed, rd["fill"], rtol=0, atol=1e-9)
        outline = next(ln for ln in ax.lines if ln.get_gid() == f"ridge-outline-{k}")
        assert outline.get_color() == fx["outline_color"]
        # the OPEN path base, curve, base: the fill's vertices, never back to the first one, so no
        # line runs along the baseline (the fixture's ``outline_closed``)
        assert fx["outline_closed"] is False
        np.testing.assert_allclose(np.asarray(outline.get_xydata()), rd["fill"], rtol=0, atol=1e-9)
        assert not np.allclose(outline.get_xydata()[0], outline.get_xydata()[-1])
        line = next(ln for ln in ax.lines if ln.get_gid() == f"ridge-line-{k}")
        assert outline.get_zorder() > line.get_zorder()
    assert list(ax.get_xlim()) == pytest.approx(geo["domain"])


def test_export_defaults_are_unchanged() -> None:
    ax = _ax()
    draw_ridgeline(ax, G, ["a", "b"], overlap=1.0, n_points=32)
    assert {p.get_alpha() for p in ax.patches} == {0.7}
    assert not [ln for ln in ax.lines if str(ln.get_gid()).startswith("ridge-outline")]
    plain = ridgeline_geometry(ridgeline_series(G, n_points=32), 1.0)
    assert list(ax.get_xlim()) == pytest.approx(plain["domain"])


def _svg_ids(body: dict[str, Any]) -> list[str]:
    r = client.post("/api/export/statplot-figure", json=body)
    assert r.status_code == 200, r.text
    return [str(e.get("id")) for e in ET.fromstring(r.text).iter() if e.get("id")]


def test_export_route_carries_the_look_flat_and_faceted() -> None:
    req = _fx()["request"]
    ids = _svg_ids(req)
    outlines = [i for i in ids if i.startswith("ridge-outline")]
    assert outlines == [f"ridge-outline-{k}" for k in range(3)]
    plain = {**req, "ridgeline": {"overlap": 1.5, "bw": "scott"}}
    assert not [i for i in _svg_ids(plain) if i.startswith("ridge-outline")]
    panel = {"label": "S1", "kind": "ridgeline", "data": req["data"], "labels": req["labels"],
             "dist3": {"type": "ridgeline", **req["ridgeline"]}}
    faceted = {"kind": "ridgeline", "data": req["data"], "labels": req["labels"], "fmt": "svg",
               "x_label": "v", "facets": [panel]}
    assert [i for i in _svg_ids(faceted) if i.startswith("ridge-outline")] == [
        f"ridge-outline-{k}" for k in range(3)]


def test_export_route_refuses_a_bad_window_and_look() -> None:
    req = _fx()["request"]
    for patch in ({"x_min": 5.0, "x_max": 5.0}, {"x_min": 9.0, "x_max": 1.0}, {"cut": 11.0},
                  {"alpha": 0.0}, {"alpha": 1.5}, {"x_min": 100.0}):
        bad = {**req, "ridgeline": {"overlap": 1.5, "bw": "scott", **patch}}
        r = client.post("/api/export/statplot-figure", json=bad)
        assert r.status_code == 422, (patch, r.status_code)
