"""Repeat blocks through the routes and the sampler: simulate, SLD profile, fit, DREAM bands,
the spin-flip engine, a mixture, and the limits. The physics is in test_refl_repeat."""

from __future__ import annotations

import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from numpy.testing import assert_allclose

from _refl_repeat_synth import A, B, P, block_model
from quantized.app import app
from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.reflectivity import parratt_refl
from quantized.calc.sld import sld_profile

client = TestClient(app)
LAYERS = [[0, 0, 0, 0], [30, 4e-6, 0, 3], [15, 1e-6, 0, 2], [0, 2.07e-6, 0, 3]]
REPS = [{"first": 1, "last": 2, "count": 20}]


def _written(layers: list[list[float]], first: int, last: int, count: int) -> list[list[float]]:
    return layers[:first] + layers[first:last + 1] * count + layers[last + 1:]


def test_simulate_with_repeats_equals_the_written_out_stack() -> None:
    body = {"layers": LAYERS, "repeats": REPS, "q_min": 0.01, "q_max": 0.3, "n_points": 300}
    r = client.post("/api/reflectivity/simulate", json=body)
    assert r.status_code == 200, r.text
    q = np.linspace(0.01, 0.3, 300)
    twin = parratt_refl(q, _written(LAYERS, 1, 2, 20))
    assert_allclose(r.json()["r"], twin, rtol=1e-9, atol=1e-14)
    plain = client.post("/api/reflectivity/simulate", json={**body, "repeats": []}).json()["r"]
    again = client.post("/api/reflectivity/simulate", json={k: v for k, v in body.items()
                                                            if k != "repeats"}).json()["r"]
    assert plain == again  # an empty or absent list is the old request


def test_simulate_top_roughness_replaces_the_top_interface_only() -> None:
    body = {"layers": LAYERS, "q_min": 0.01, "q_max": 0.3, "n_points": 100}
    got = client.post("/api/reflectivity/simulate", json={
        **body, "repeats": [{"first": 1, "last": 2, "count": 6, "top_roughness": 8.0}]}).json()
    rows = _written(LAYERS, 1, 2, 6)
    rows[1] = [30, 4e-6, 0, 8.0]
    assert_allclose(got["r"], parratt_refl(np.linspace(0.01, 0.3, 100), rows), rtol=1e-9,
                    atol=1e-14)


@pytest.mark.parametrize(("reps", "words"), [
    ([{"first": 0, "last": 2, "count": 4}], "not film layers"),
    ([{"first": 1, "last": 2, "count": 2000}], "less than or equal"),
])
def test_simulate_refuses_bad_blocks(reps: list[dict[str, Any]], words: str) -> None:
    r = client.post("/api/reflectivity/simulate", json={"layers": LAYERS, "repeats": reps})
    assert r.status_code == 422 and words in r.text


def _fine(rows: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A very fine reference profile on the app's depth axis (distance from the substrate surface):
    the profile measured from the top, read the other way round."""
    z, s = sld_profile(rows, n_points=40_000, padding=50.0)
    return float(np.sum(rows[1:-1, 0])) - z[::-1], s[::-1]


def test_sld_profile_shows_every_period_not_an_aliased_one() -> None:
    """20 x (30 + 15) A with 3 and 2 A interfaces: 400 points over 1000 A would put 2.5 A between
    points. The returned profile must follow a very fine reference everywhere."""
    r = client.post("/api/reflectivity/sld-profile", json={"layers": LAYERS, "repeats": REPS})
    assert r.status_code == 200, r.text
    z, s = np.array(r.json()["z"]), np.array(r.json()["sld"])
    ref_z, ref_s = _fine(np.array(_written(LAYERS, 1, 2, 20)))
    assert np.max(np.abs(np.interp(ref_z, z, s) - ref_s)) < 0.02 * 4e-6
    assert z.size > 1000
    # twenty distinct high plateaus, each reaching close to the film value
    inside = (z > 0) & (z < 900)  # 20 x 45 A
    peaks = np.flatnonzero(inside[1:-1] & (s[1:-1] > s[:-2]) & (s[1:-1] >= s[2:]))
    assert len(peaks) == 20
    assert s[peaks].min() > 0.9 * 4e-6 - 1e-8
    coarse = client.post("/api/reflectivity/sld-profile",
                         json={"layers": _written(LAYERS, 1, 2, 20)})
    zc, sc = np.array(coarse.json()["z"]), np.array(coarse.json()["sld"])
    # the default grid aliases
    assert np.max(np.abs(np.interp(ref_z, zc, sc) - ref_s)) > 0.02 * 4e-6


def test_sld_profile_refuses_an_absurd_stack() -> None:
    r = client.post("/api/reflectivity/sld-profile", json={
        "layers": LAYERS, "repeats": [{"first": 1, "last": 2, "count": 500}]
        })
    assert r.status_code == 200
    big = [[0, 0, 0, 0]] + [[1.0, 1e-6, 0, 0]] * 40 + [[0, 2e-6, 0, 0]]
    r = client.post("/api/reflectivity/sld-profile", json={
        "layers": big, "repeats": [{"first": 1, "last": 40, "count": 500}]})
    assert r.status_code == 422 and "at most" in r.text


def _fit_body(count: int = 20, **over: Any) -> dict[str, Any]:
    ps, reps = block_model([A, B], count, free=True)
    q = np.linspace(0.01, 0.3, 200)
    truth = model_curves(ps, q.tolist(), [None], repeats=reps, resolution=0.02)[0]
    body: dict[str, Any] = {
        "parameters": ps, "repeats": reps,
        "channels": [{"q": q.tolist(), "r": truth.tolist(), "dr": (0.05 * truth).tolist(),
                      "resolution": 0.02}]}
    body.update(over)
    return body


def test_fit_route_returns_curve_and_profile_of_the_block() -> None:
    r = client.post("/api/reflectivity/fit", json=_fit_body())
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["chi2"] < 1e-9 and len(out["curves"][0]["model"]) == 200
    z = np.array(out["sld_profiles"][0]["z"])
    assert z.size > 400 and z[-1] - z[0] > 900


def test_fit_route_refuses_a_cost_over_the_limit_with_the_row_count() -> None:
    body = _fit_body(count=500)
    q = np.linspace(0.01, 0.3, 2000)
    body["channels"] = [{"q": q.tolist(), "r": np.ones(2000).tolist(), "resolution": 1e-5}]
    body["weighting"] = "log"
    r = client.post("/api/reflectivity/fit", json=body)
    assert r.status_code == 422
    assert "1,002 rows" in r.text
    assert "repeats" in r.text


def test_fit_route_refuses_a_bad_block_in_plain_words() -> None:
    r = client.post("/api/reflectivity/fit", json=_fit_body(
        repeats=[{"first": 1, "last": 9, "count": 4}]))
    assert r.status_code == 422 and "not film layers" in r.text


def test_a_two_by_fifty_stack_with_smearing_is_fast_enough_to_fit() -> None:
    ps, reps = block_model([A, B], 50)
    q = np.linspace(0.01, 0.25, 300).tolist()
    model_curves(ps, q, [None], resolution=0.02, repeats=reps)
    t0 = time.perf_counter()
    for _ in range(5):
        model_curves(ps, q, [None], resolution=0.02, repeats=reps)
    per = (time.perf_counter() - t0) / 5
    assert per < 0.25, per  # the written-out recursion takes ~0.055 s here; CI gets 4x leeway


# ── DREAM bands ─────────────────────────────────────────────────────────────────────────


def test_dream_sld_bands_resolve_every_period() -> None:
    pytest.importorskip("bumps")
    ps, reps = block_model([A, B], 10, free=True)
    ps = [{**p, "vary": False} if p["name"] not in ("L1.thickness", "L2.thickness") else p
          for p in ps]
    q = np.linspace(0.01, 0.3, 120)
    truth = model_curves(ps, q.tolist(), [None], repeats=reps)[0]
    ch = [{"q": q.tolist(), "r": truth.tolist(), "dr": (0.05 * truth).tolist()}]
    out = sample_reflectivity(ps, ch, repeats=reps, samples=600, burn=10, pop=5,
                              band_draws=12, seed=2)
    band = out["sld_bands"][0]
    z, med = np.array(band["z"]), np.array(band["median"])
    assert len(z) > 400 and np.all(np.diff(z) < 1.5)
    ref_z, ref_s = _fine(np.array([[0, 0, 0, 0], *([[30, 4e-6, 0, 3], [15, 1e-6, 0, 2]] * 10),
                                   [0, 2.07e-6, 0, 3]]))
    assert np.max(np.abs(np.interp(ref_z, z, med) - ref_s)) < 0.06 * 4e-6


# ── spin-flip engine, samples, mixture ──────────────────────────────────────────────────


def test_spin_flip_channel_with_a_block_equals_the_written_out_stack() -> None:
    ps, reps = block_model([A, B], 4)
    ps += [P("L1.msld", 2e-6), P("L1.mangle", 60.0), P("L2.msld", 1e-6),
           P("L2.mangle", -40.0)]
    q = np.linspace(0.01, 0.2, 60).tolist()
    block = model_curves(ps, q, ["+-", "+", "-"], repeats=reps)
    from _refl_repeat_synth import written_out
    twin = model_curves(written_out(ps, reps) + _copy_magnetics(ps, 4), q, ["+-", "+", "-"])
    for a, b in zip(block, twin, strict=True):
        assert_allclose(a, b, rtol=1e-9, atol=1e-16)


def _copy_magnetics(ps: list[dict[str, Any]], count: int) -> list[dict[str, Any]]:
    out = []
    for k in range(1, count):
        for i in (1, 2):
            for f in ("msld", "mangle"):
                src = next(p for p in ps if p["name"] == f"L{i}.{f}")
                out.append({"name": f"L{i + 2 * k}.{f}", "value": src["value"],
                            "tie": f"L{i}.{f}"})
    return out


def test_second_stack_of_a_mixture_can_repeat() -> None:
    ps, reps = block_model([A, B], 5)
    ps += [P("mix.fraction", 0.4), P("B.L0.sld", 0.0)]
    second = [(30.0, 4e-6, 0.0, 3.0), (15.0, 1e-6, 0.0, 2.0)]
    for i, (d, sld, isld, sig) in enumerate(second, start=1):
        ps += [P(f"B.L{i}.thickness", d), P(f"B.L{i}.sld", sld), P(f"B.L{i}.isld", isld),
               P(f"B.L{i}.roughness", sig)]
    ps += [P("B.L3.sld", 2.07e-6, tie="L3.sld"), P("B.L3.roughness", 3.0, tie="L3.roughness")]
    assert any(p["name"] == "B.L3.sld" for p in ps)
    q = np.linspace(0.01, 0.3, 80).tolist()
    two = reps + [{"first": 1, "last": 2, "count": 9, "stack": "B"}]
    got = model_curves(ps, q, [None], repeats=two)[0]
    r1 = model_curves([p for p in ps if not p["name"].startswith(("B.", "mix"))], q, [None],
                      repeats=reps)[0]
    b_only = [{**p, "name": p["name"][2:]} for p in ps if p["name"].startswith("B.")]
    b_only = [{k: v for k, v in p.items() if k != "tie"} for p in b_only]
    b_only = [p | {"value": 2.07e-6 if p["name"] == "L3.sld" else p["value"]} for p in b_only]
    b_only += [P("scale", 1.0), P("background", 0.0)]
    r2 = model_curves(b_only, q, [None], repeats=[two[1] | {"stack": "A"}])[0]
    assert_allclose(got, 0.6 * r1 + 0.4 * r2, rtol=1e-10)


def test_fit_with_a_block_runs_end_to_end_with_ties() -> None:
    ps, reps = block_model([A, B], 6, free=True)
    ps = [{**p, "tie": "L1.roughness", "vary": False} if p["name"] == "L2.roughness" else p
          for p in ps]
    q = np.linspace(0.01, 0.3, 120)
    truth = model_curves(ps, q.tolist(), [None], repeats=reps)[0]
    out = fit_reflectivity(ps, [{"q": q, "r": truth, "dr": 0.05 * truth}], repeats=reps)
    assert out["chi2"] < 1e-8


def test_dream_route_and_fit_job_carry_the_blocks() -> None:
    pytest.importorskip("bumps")
    body = _fit_body(count=6)
    body["parameters"] = [{**p, "vary": p["name"] in ("L1.thickness", "L2.thickness")}
                          for p in body["parameters"]]
    dream = {**body, "samples": 300, "burn": 10, "pop": 5, "band_draws": 10, "seed": 1,
             "centre": {"L1.thickness": 30.0, "L2.thickness": 15.0}}
    for url, payload in (("/api/reflectivity/dream", dream),
                         ("/api/reflectivity/fit/job", body)):
        r = client.post(url, json=payload)
        assert r.status_code == 200, r.text
        job = r.json()["job_id"]
        for _ in range(600):
            snap = client.get(f"/api/jobs/{job}").json()
            if snap["status"] in ("done", "error", "cancelled"):
                break
            time.sleep(0.05)
        assert snap["status"] == "done", snap
        out = client.get(f"/api/jobs/{job}/result").json()["result"]
        if "sld_bands" in out:  # the sampler: the bands resolve the 45 A period
            assert len(out["sld_bands"][0]["z"]) > 400
        else:
            assert out["chi2"] < 1e-9
    bad = client.post("/api/reflectivity/fit/job", json={
        **body, "repeats": [{"first": 1, "last": 2, "count": 3}, {"first": 2, "last": 2,
                                                                  "count": 3}]})
    assert bad.status_code == 422 and "overlap" in bad.text
