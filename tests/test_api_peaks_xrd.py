"""/api/peaks/find-xrd and the K-alpha1/K-alpha2 request fields of /fit and /fit-multi."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from _xrd_synth import pattern
from quantized.app import app

client = TestClient(app)
LINES = {"ka1_a": 1.540598, "ka2_a": 1.544426, "ka2_ratio": 0.5}
PEAKS = [(30, 0.07, 300.0), (60, 0.07, 300.0), (85, 0.08, 200.0)]


def _body(**extra):
    x, y = pattern(PEAKS, seed=2)
    return {"x": x.tolist(), "y": y.tolist(), **extra}


def test_find_xrd_lists_reflections_and_reports_what_it_removed():
    plain = client.post("/api/peaks/find-xrd", json=_body()).json()
    out = client.post("/api/peaks/find-xrd", json=_body(**LINES)).json()
    assert len(plain["peaks"]) > len(PEAKS)  # no lines: copies stay
    assert not [r for r in plain["rejected"] if r["kind"] == "ka2"]
    assert sorted(round(p["center"]) for p in out["peaks"]) == [30, 60, 85]
    assert "ka2" in {r["kind"] for r in out["rejected"]}
    copies = [r for r in out["rejected"] if r["kind"] == "ka2"]
    assert all("Kα2 copy of the peak at" in r["reason"] for r in copies)
    assert len(out["background"]) == len(_body()["x"])


def test_find_xrd_lean_mode_returns_a_result_handle():
    out = client.post("/api/peaks/find-xrd", json=_body(return_background=False, **LINES)).json()
    assert "background" not in out and out.get("resultId") and "rejected" in out


def test_an_implausible_line_pair_is_ignored_not_an_error():
    out = client.post("/api/peaks/find-xrd", json=_body(ka1_a=1.5444, ka2_a=1.5406)).json()
    assert not [r for r in out["rejected"] if r["kind"] == "ka2"]


def test_fit_with_lines_is_a_doublet_fit_at_the_ka1_centre():
    x, y = pattern([(45, 0.15, 300.0)], seed=2, x0=43.0, x1=47.0)  # K-alpha2 is a shoulder
    b = {"x": x.tolist(), "y": y.tolist(), "x_lo": 44.4, "x_hi": 46.0, "seed_center": 45.0,
         "seed_fwhm": 0.2, "model": "Pseudo-Voigt", "bounded": True, "sloped": True}
    plain = client.post("/api/peaks/fit", json=b).json()
    both = client.post("/api/peaks/fit", json={**b, **LINES}).json()
    assert both["success"] and both["doublet"] and not plain["doublet"]
    assert both["center"] == pytest.approx(45.0, abs=0.01)
    assert plain["center"] - 45.0 > 0.02


def test_fit_multi_accepts_the_lines():
    x, y = pattern([(60, 0.07, 300.0)], seed=2, x0=59.0, x1=61.5)
    b = {"x": x.tolist(), "y": y.tolist(), "model": "Pseudo-Voigt",
         "peaks": [{"center": 60.01, "fwhm": 0.1, "height": 280.0}]}
    out = client.post("/api/peaks/fit-multi", json={**b, **LINES})
    assert out.status_code == 200
    assert out.json()["peaks"][0]["center"] == pytest.approx(60.0, abs=0.02)


def test_the_source_table_is_served_once():
    out = client.get("/api/peaks/xray-sources").json()
    names = [a["name"] for a in out["anodes"]]
    assert out["assumed"] == "Cu" and {"Cu", "Co", "Mo", "Cr", "Fe", "Ag"} <= set(names)
    cu = next(a for a in out["anodes"] if a["name"] == "Cu")
    assert cu["ka1_a"] == pytest.approx(1.540598) and cu["ka2_ratio"] == 0.5
    assert cu["kb_a"] < cu["ka1_a"]


def test_a_named_anode_stands_in_for_lines_the_data_do_not_declare():
    out = client.post("/api/peaks/find-xrd", json=_body(anode="Cu")).json()
    assert out["source"]["origin"] == "anode" and out["source"]["anode"] == "Cu"
    assert out["source"]["doublet"] is True
    assert sorted(round(p["center"]) for p in out["peaks"]) == [30, 60, 85]
    assert "ka2" in {r["kind"] for r in out["rejected"]}


def test_declared_lines_win_over_the_named_anode():
    out = client.post("/api/peaks/find-xrd", json=_body(anode="Co", **LINES)).json()
    assert out["source"]["origin"] == "file" and out["source"]["ka1_a"] == pytest.approx(1.540598)


def test_no_lines_and_no_anode_is_the_plain_search():
    out = client.post("/api/peaks/find-xrd", json=_body()).json()
    assert out["source"]["origin"] == "none" and out["source"]["doublet"] is False


def test_a_pattern_without_ka2_reports_it_and_does_not_use_the_doublet():
    x, y = pattern(PEAKS, seed=2, ka2=False)
    body = {"x": x.tolist(), "y": y.tolist(), **LINES}
    out = client.post("/api/peaks/find-xrd", json=body).json()
    assert out["ka2"]["present"] is False and out["source"]["doublet"] is False
    assert not [r for r in out["rejected"] if r["kind"] == "ka2"]


def test_turning_the_doublet_off_keeps_the_wavelength_for_satellites():
    out = client.post("/api/peaks/find-xrd", json=_body(anode="Cu", doublet=False)).json()
    assert out["source"]["doublet"] is False
    assert out["source"]["wavelength_a"] == pytest.approx(1.540598)
    assert not [r for r in out["rejected"] if r["kind"] == "ka2"]
