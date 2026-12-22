"""/api/reflectivity/{fit,fit/job,dream} with several samples and derived parameters."""

from __future__ import annotations

import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _refl_sets_synth import Q, parratt, sample_rows
from quantized.app import app

client = TestClient(app)
_TERMINAL = ("done", "error", "cancelled")


def _chan(au: float, stack: str | None, spin: int = 0, q: np.ndarray = Q) -> dict[str, Any]:
    msld = [0.0, 1.5e-6, 0.0, 0.0]
    r = parratt(q, sample_rows(au), spin, msld if spin else None)
    return {"q": q.tolist(), "r": r.tolist(), "dr": (0.03 * r).tolist(), "stack": stack,
            "spin": {0: None, 1: "+", -1: "-"}[spin], "label": f"{stack or 'S1'}"}


def _params(**over: dict[str, Any]) -> list[dict[str, Any]]:
    cells = [("L0.sld", 0.0), ("L1.thickness", 297.0), ("L1.sld", 9.4e-6), ("L1.roughness", 5.0),
             ("L2.thickness", 98.0), ("L2.sld", 4.5e-6), ("L2.roughness", 4.0),
             ("L3.sld", 2.07e-6), ("L3.roughness", 3.0)]
    base = {"L1.thickness": {"vary": True, "min": 250.0, "max": 350.0},
            "L2.thickness": {"vary": True, "min": 60.0, "max": 150.0}}
    base.update(over)
    return [{"name": n, "value": v, **base.get(n, {})} for n, v in cells]


def _two_samples() -> dict[str, Any]:
    return {"parameters": _params() + [
        {"name": "S2.L2.thickness", "value": 177.0, "vary": True, "min": 120.0, "max": 240.0}],
        "channels": [_chan(100.0, None), _chan(180.0, "S2")]}


def _wait(job_id: str, timeout: float = 120.0) -> dict[str, Any]:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        snap: dict[str, Any] = client.get(f"/api/jobs/{job_id}").json()
        if snap["status"] in _TERMINAL:
            return snap
        time.sleep(0.05)
    raise AssertionError("timed out")


def test_fit_with_two_samples_matches_an_independent_parratt() -> None:
    r = client.post("/api/reflectivity/fit", json=_two_samples())
    assert r.status_code == 200, r.text
    out = r.json()
    by = {p["name"]: p for p in out["parameters"]}
    assert by["S2.L2.thickness"]["value"] == pytest.approx(180.0, abs=0.05)
    assert [c["set"] for c in out["curves"]] == ["S1", "S2"]
    assert {p["set"] for p in out["sld_profiles"]} == {"S1", "S2"}
    for c, au in zip(out["curves"], (100.0, 180.0), strict=True):
        ref = parratt(np.array(c["q"]), sample_rows(au))
        assert np.max(np.abs(np.array(c["model"]) / ref - 1)) < 1e-4


def test_fit_with_an_expression() -> None:
    body = _two_samples()
    body["parameters"] = [p for p in body["parameters"] if p["name"] != "S2.L2.thickness"] + [
        {"name": "S2.L2.thickness", "value": 177.0, "expr": "L2.thickness*1.8"}]
    r = client.post("/api/reflectivity/fit", json=body)
    assert r.status_code == 200, r.text
    by = {p["name"]: p for p in r.json()["parameters"]}
    d = by["S2.L2.thickness"]
    assert d["derived"] is True and d["expr"] == "L2.thickness*1.8" and d["stderr"] is None
    assert d["value"] == by["L2.thickness"]["value"] * 1.8


def test_fit_job_with_samples_and_expressions_equals_fit() -> None:
    body = _two_samples()
    sync = client.post("/api/reflectivity/fit", json=body).json()
    job = client.post("/api/reflectivity/fit/job", json=body)
    assert job.status_code == 200, job.text
    snap = _wait(job.json()["job_id"])
    assert snap["status"] == "done"
    got = client.get(f"/api/jobs/{snap['id']}/result").json()["result"]
    assert got["parameters"] == sync["parameters"]
    assert [c["set"] for c in got["curves"]] == ["S1", "S2"]


def test_dream_with_samples_and_an_expression() -> None:
    pytest.importorskip("bumps")
    body = _two_samples()
    body["parameters"] = [p for p in body["parameters"] if p["name"] != "L2.thickness"] + [
        {"name": "L2.thickness", "value": 100.0, "expr": "400 - L1.thickness"}]
    body.update(centre={"L1.thickness": 300.0, "S2.L2.thickness": 180.0}, samples=300, burn=20,
                pop=5, seed=3, band_draws=10)
    for p in body["parameters"]:
        if p["name"] == "L1.thickness":
            p["value"] = 300.0
        if p["name"] == "S2.L2.thickness":
            p["value"] = 180.0
    r = client.post("/api/reflectivity/dream", json=body)
    assert r.status_code == 200, r.text
    snap = _wait(r.json()["job_id"])
    assert snap["status"] == "done", snap
    out = client.get(f"/api/jobs/{snap['id']}/result").json()["result"]
    assert {b["set"] for b in out["sld_bands"]} == {"S1", "S2"}
    assert [b["set"] for b in out["r_bands"]] == ["S1", "S2"]
    derived = [p for p in out["parameters"] if p.get("derived")]
    assert [p["name"] for p in derived] == ["L2.thickness"]
    lo, hi = derived[0]["interval95"]
    assert lo < 100.0 < hi


def test_eight_channels_are_accepted_and_more_than_32_are_not() -> None:
    q = Q[::8]
    chans = [_chan(100.0 + 20 * k, None if k == 0 else f"S{k + 1}", sp, q)
             for k in range(4) for sp in (1, -1)]
    cells = [{"name": "L1.msld", "value": 1.5e-6}, {"name": "L0.msld", "value": 0.0},
             {"name": "L2.msld", "value": 0.0}, {"name": "L3.msld", "value": 0.0}]
    extra = [{"name": f"S{k + 1}.L2.thickness", "value": 100.0 + 20 * k} for k in range(1, 4)]
    body = {"parameters": _params(**{"L2.thickness": {"vary": False}}) + cells + extra,
            "channels": chans}
    r = client.post("/api/reflectivity/fit", json=body)
    assert r.status_code == 200, r.text
    assert len(r.json()["curves"]) == 8
    assert len(r.json()["sld_profiles"]) == 8
    body["channels"] = chans * 5  # 40 curves; the limit is 32 (8 data sets x 4 cross sections)
    assert client.post("/api/reflectivity/fit", json=body).status_code == 422


def _422(route: str, body: dict[str, Any], contains: str) -> None:
    r = client.post(f"/api/reflectivity/{route}", json=body)
    assert r.status_code == 422, r.text
    assert contains in str(r.json()["detail"]), r.json()


@pytest.mark.parametrize("route", ["fit", "fit/job", "dream"])
def test_bad_models_are_a_422_on_every_route(route: str) -> None:
    def with_params(*extra: dict[str, Any]) -> dict[str, Any]:
        b = _two_samples()
        b["parameters"] = _params() + list(extra)
        return b

    loop = [{"name": "S2.L2.thickness", "value": 1.0, "expr": "S2.L1.thickness"},
            {"name": "S2.L1.thickness", "value": 1.0, "expr": "S2.L2.thickness"}]
    _422(route, with_params(*loop), "loop")
    _422(route, with_params({"name": "S2.L2.thickness", "value": 1.0, "expr": "Z+1"}),
         "not a parameter")
    _422(route, with_params({"name": "S2.L2.thickness", "value": 1.0, "expr": "1", "vary": True,
                             "min": 0.0, "max": 2.0}), "cannot also vary")
    _422(route, with_params({"name": "S2.L2.thickness", "value": 1.0, "expr": "1",
                             "tie": "L2.thickness"}), "expression and a tie")
    _422(route, with_params({"name": "S2.L1.knot0.sld", "value": 1e-6}), "first sample")
    _422(route, with_params({"name": "S3.L1.sld", "value": 1e-6}), "no data set")
    # (a mixture of two stacks with several samples is no longer a 422: calc.refl_mixture takes
    # a second stack of its own values per data set, tests/test_refl_mixture_sets.py)
    bad_cell = with_params({"name": "B.L0.sld", "value": 0.0}, {"name": "B.L1.sld", "value": 2e-6},
                           {"name": "mix.fraction", "value": 0.2},
                           {"name": "S2.B.L9.sld", "value": 1e-6})
    _422(route, bad_cell, "second stack has")
    body = with_params({"name": "S2.L2.thickness", "value": 1.0})
    body["graded"] = [{"layer": 1}]
    _422(route, body, "")
