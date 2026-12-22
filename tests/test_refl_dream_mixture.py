"""DREAM on a mixture of two stacks (calc.refl_mixture, calc.refl_dream).

Measured 2026-12-21 (seed 1, 20,000 samples, 200 burn-in, 3 free parameters, ~6 s):
the posterior 68% half-width over the least-squares standard error was 0.95 for the
thickness, 1.0 for the SLD and 0.94 for the mixture fraction, the medians within
0.01 sigma, R-hat 1.007-1.011. The fixture is the independent characteristic-matrix
sum of tests/test_refl_mixture.py, with 5 % noise.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import fit_reflectivity
from test_refl_mixture import SI, abeles, spec

Q = np.linspace(0.01, 0.25, 160)
FREE = ("L1.thickness", "L1.sld", "mix.fraction")


def _problem() -> tuple[list[dict], list[dict]]:
    rng = np.random.default_rng(3)
    a = abeles(Q, [(0, 0, 0, 0), (300, 6e-6, 0, 5), (0, SI, 0, 3)])
    b = abeles(Q, [(0, 0, 0, 0), (0, SI, 0, 3)])
    r = 0.7 * a + 0.3 * b
    dr = 0.05 * r + 1e-7
    ps = [spec("L0.sld", 0.0), spec("L1.thickness", 280, True, 200, 400),
          spec("L1.sld", 5.5e-6, True, 3e-6, 8e-6), spec("L1.roughness", 5.0),
          spec("L2.sld", SI), spec("L2.roughness", 3.0), spec("scale", 1.0),
          spec("background", 0.0), spec("B.L0.sld", 0.0), spec("B.L1.sld", SI, tie="L2.sld"),
          spec("B.L1.roughness", 3.0, tie="L2.roughness"),
          spec("mix.fraction", 0.4, True, 0.0, 1.0)]
    ch = [{"q": Q.tolist(), "r": (r + rng.normal(0, dr)).tolist(), "dr": dr.tolist(),
           "spin": None}]
    return ps, ch


def test_dream_samples_the_mixture_fraction_and_agrees_with_least_squares() -> None:
    ps, ch = _problem()
    fit = fit_reflectivity(ps, ch, weighting="dr")
    cen = {p["name"]: p["value"] for p in fit["parameters"]}
    start = [{**p, "value": cen[p["name"]]} for p in ps]
    out = sample_reflectivity(start, ch, centre={k: cen[k] for k in FREE}, samples=20_000,
                              burn=200, seed=1)
    post = {p["name"]: p for p in out["parameters"]}
    assert set(FREE) <= set(post)  # the mixture fraction is sampled, with both stacks' tie targets
    err = {p["name"]: p["stderr"] for p in fit["parameters"]}
    for name in FREE:
        half = 0.5 * (post[name]["interval68"][1] - post[name]["interval68"][0])
        assert abs(post[name]["median"] - cen[name]) < 0.3 * err[name]
        assert 0.7 < half / err[name] < 1.3
    assert out["convergence"]["converged"]


def test_the_sld_bands_show_both_stacks_of_the_mixture() -> None:
    ps, ch = _problem()
    out = sample_reflectivity(ps, ch, samples=2_000, burn=20, pop=4, band_draws=30, seed=1)
    bands = out["sld_bands"]
    assert [b.get("stack") for b in bands] == ["stack 1", "stack 2"]
    z = np.asarray(bands[0]["z"])
    assert z.size == len(bands[1]["z"]) and np.allclose(z, bands[1]["z"])
    # stack 2 is the bare substrate: flat at the substrate SLD, the film stack is not
    s2 = np.asarray(bands[1]["median"])
    assert np.isclose(s2[0], SI, rtol=1e-3) and np.isclose(s2[-1], 0.0, atol=1e-9)
    assert np.ptp(np.asarray(bands[0]["median"])) > 1e-6


def test_the_dream_route_runs_a_mixture_and_refuses_log_weighting() -> None:
    """Through the job queue, as the app calls it: B.* and mix.fraction reach the sampler."""
    import time

    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    ps, ch = _problem()
    body = {"parameters": ps, "channels": ch, "centre": {"mix.fraction": 0.3},
            "samples": 600, "burn": 20, "pop": 4, "seed": 3, "band_draws": 10}
    r = client.post("/api/reflectivity/dream", json=body)
    assert r.status_code == 200, r.text
    job = r.json()["job_id"]
    for _ in range(2400):
        snap = client.get(f"/api/jobs/{job}").json()
        if snap["status"] in ("done", "error", "cancelled"):
            break
        time.sleep(0.05)
    assert snap["status"] == "done", snap
    res = client.get(f"/api/jobs/{job}/result").json()["result"]
    assert "mix.fraction" in res["free"]
    assert [b.get("stack") for b in res["sld_bands"]] == ["stack 1", "stack 2"]
    bad = client.post("/api/reflectivity/dream", json={**body, "weighting": "log"})
    assert bad.status_code in (400, 422) and "dR" in bad.text
