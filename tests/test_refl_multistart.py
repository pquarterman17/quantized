"""calc.refl_multistart + /fit/job with ``starts``: seeded, bounded, cancellable,
and never a silent pick between solutions the data cannot tell apart."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

import quantized.calc.refl_multistart as ms
import quantized.routes.reflectivity as route
from quantized.app import app
from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.refl_multistart import equivalent_delta, multistart_reflectivity, start_values
from quantized.calc.reflectivity import parratt_refl

client = TestClient(app)


Problem = tuple[list[dict[str, Any]], list[dict[str, Any]]]


def _problem(start: tuple[float, float] = (450.0, 1.5e-6)) -> Problem:
    q = np.linspace(0.01, 0.25, 250)
    layers = [[0.0, 0.0, 0.0, 0.0], [300.0, 3e-6, 0.0, 5.0], [0.0, 2.07e-6, 0.0, 3.0]]
    r = parratt_refl(q, layers)
    rng = np.random.default_rng(7)
    obs = r * (1 + 0.05 * rng.standard_normal(q.size))
    params = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": start[0], "vary": True, "min": 20.0, "max": 1000.0},
        {"name": "L1.sld", "value": start[1], "vary": True, "min": 0.0, "max": 8e-6},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L2.sld", "value": 2.07e-6},
        {"name": "L2.roughness", "value": 3.0},
    ]
    return params, [{"q": q.tolist(), "r": obs.tolist(), "dr": (0.05 * r).tolist()}]


def test_starts_are_seeded_and_inside_the_bounds() -> None:
    params, chans = _problem()
    a = start_values(params, chans, 6, seed=3, screen=20)
    b = start_values(params, chans, 6, seed=3, screen=20)
    c = start_values(params, chans, 6, seed=4, screen=20)
    assert a == b and a != c
    assert a[0] == {"L1.thickness": 450.0, "L1.sld": 1.5e-6}  # the user's own, first
    assert len(a) == 6
    for s in a:
        assert set(s) == {"L1.thickness", "L1.sld"}  # fixed parameters are never touched
        assert 20.0 <= s["L1.thickness"] <= 1000.0 and 0.0 <= s["L1.sld"] <= 8e-6


def test_tied_parameters_are_not_sampled() -> None:
    params, chans = _problem()
    params.append({"name": "L1.msld", "value": 0.0, "tie": "L1.sld"})
    assert set(start_values(params, chans, 3, seed=1, screen=10)[1]) == {"L1.thickness", "L1.sld"}


def test_multistart_recovers_the_truth_the_single_fit_missed() -> None:
    params, chans = _problem()
    out = multistart_reflectivity(params, chans, starts=8, seed=0, max_nfev=300)
    value = {p["name"]: p["value"] for p in out["parameters"]}
    assert abs(value["L1.thickness"] - 300.0) < 6.0
    assert out["verdict"]["status"] == "good" and not out["verdict"]["advise_multistart"]
    m = out["multistart"]
    assert m["completed"] == m["starts"] == 8 and m["best_hits"] >= 1 and not m["ambiguous"]
    # solutions are ordered best first, and the best has delta 0
    assert m["solutions"][0]["delta_chi2"] == 0.0
    objectives = [s["objective"] for s in m["solutions"]]
    assert objectives == sorted(objectives)


def test_same_seed_same_result() -> None:
    params, chans = _problem()
    a = multistart_reflectivity(params, chans, starts=4, seed=5, screen=30)
    b = multistart_reflectivity(params, chans, starts=4, seed=5, screen=30)
    assert a == b


def test_cancel_between_starts_and_inside_screening() -> None:
    params, chans = _problem()
    calls = {"n": 0}

    def after_three() -> bool:
        calls["n"] += 1
        return calls["n"] > 3

    with pytest.raises(FitAborted):
        multistart_reflectivity(params, chans, starts=6, screen=30, abort_check=after_three)
    with pytest.raises(FitAborted):  # cancelled before anything ran
        multistart_reflectivity(params, chans, starts=6, screen=30, abort_check=lambda: True)


def test_total_budget_skips_unstarted_starts_but_keeps_finished_ones() -> None:
    params, chans = _problem()
    out = multistart_reflectivity(params, chans, starts=5, screen=20, total_deadline_s=0.0)
    assert out["multistart"]["completed"] == 1
    assert any("only 1 of 5 starting points ran before the time budget" in w
               for w in out["warnings"])
    assert out["multistart"]["starts"] == 5


def test_a_second_solution_that_fits_as_well_is_reported_never_picked_silently(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    params, chans = _problem()
    real = ms.fit_reflectivity
    canned = iter([(300.0, 250.0), (150.0, 255.0), (300.2, 250.5), (100.0, 400.0)])

    def fake(p: list[dict[str, Any]], c: list[dict[str, Any]], **kw: Any) -> dict[str, Any]:
        d, chi2 = next(canned)
        out = real(p, c, max_nfev=1, **{k: v for k, v in kw.items() if k != "max_nfev"})
        for q in out["parameters"]:
            if q["name"] == "L1.thickness":
                q["value"] = d
            if q["name"] == "L1.sld":
                q["value"] = 3e-6
        out.update(chi2=chi2, reduced_chi2=chi2 / (out["n_points"] - out["n_free"]))
        return out

    monkeypatch.setattr(ms, "fit_reflectivity", fake)
    out = multistart_reflectivity(params, chans, starts=4, screen=10)
    m = out["multistart"]
    assert len(m["solutions"]) == 3  # 300 and 300.2 are one solution (within 2 % of the span)
    assert m["best_hits"] == 2 and m["ambiguous"]
    flags = [s["equivalent"] for s in m["solutions"]]
    assert flags == [True, True, False]  # best, the 150 A rival (+5), but not the 100 A one (+150)
    assert m["solutions"][1]["delta_chi2"] == pytest.approx(5.0)
    assert 5.0 < equivalent_delta(2) < 150.0
    assert any("different solutions about equally well" in w for w in out["warnings"])
    assert m["solutions"][1]["parameters"]["L1.thickness"] == 150.0


def test_log_weighting_scales_the_delta_by_the_residual_variance() -> None:
    assert equivalent_delta(1) == pytest.approx(8.9, abs=0.3)  # 3 sigma, one parameter
    assert equivalent_delta(9) > equivalent_delta(2) > equivalent_delta(1)


def test_starts_validated() -> None:
    params, chans = _problem()
    with pytest.raises(ValueError, match="starts must be"):
        multistart_reflectivity(params, chans, starts=0)
    with pytest.raises(ValueError, match="starts must be"):
        multistart_reflectivity(params, chans, starts=ms.MAX_STARTS + 1)


# ── the job route ────────────────────────────────────────────────────────────

def _body(**over: Any) -> dict[str, Any]:
    params, chans = _problem()
    return {"parameters": params, "channels": chans, **over}


def _wait(job_id: str, until: Callable[[dict[str, Any]], bool],
          timeout: float = 90.0) -> dict[str, Any]:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        snap: dict[str, Any] = client.get(f"/api/jobs/{job_id}").json()
        if until(snap):
            return snap
        time.sleep(0.02)
    raise AssertionError("timed out")


def test_job_with_starts_returns_the_multistart_block_and_a_verdict() -> None:
    job_id = client.post("/api/reflectivity/fit/job", json=_body(starts=6, seed=0)).json()["job_id"]
    snap = _wait(job_id, lambda s: s["status"] in ("done", "error", "cancelled"))
    assert snap["status"] == "done", snap
    result = client.get(f"/api/jobs/{job_id}/result").json()["result"]
    assert result["multistart"]["starts"] == 6 and result["verdict"]["status"] in ("good", "poor")


def test_default_request_is_the_single_fit_with_no_multistart_block() -> None:
    out = client.post("/api/reflectivity/fit", json=_body()).json()
    assert "multistart" not in out and out["verdict"]["status"] == "poor"


def test_sync_fit_refuses_several_starts() -> None:
    assert client.post("/api/reflectivity/fit", json=_body(starts=3)).status_code == 422
    too_many = _body(starts=ms.MAX_STARTS + 1)
    assert client.post("/api/reflectivity/fit/job", json=too_many).status_code == 422


def test_cancelling_a_multistart_job_stops_it_and_stores_no_result(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    reached, release = threading.Event(), threading.Event()
    real = route.multistart_reflectivity

    def gated(*args: Any, abort_check: Callable[[], bool], **kwargs: Any) -> dict[str, Any]:
        reached.set()
        assert release.wait(30)
        return real(*args, abort_check=abort_check, **kwargs)

    monkeypatch.setattr(route, "multistart_reflectivity", gated)
    job_id = client.post("/api/reflectivity/fit/job", json=_body(starts=6)).json()["job_id"]
    assert reached.wait(30)
    assert client.post(f"/api/jobs/{job_id}/cancel").status_code == 200
    release.set()
    snap = _wait(job_id, lambda s: s["status"] in ("done", "error", "cancelled"))
    assert snap["status"] == "cancelled"
    assert client.get(f"/api/jobs/{job_id}/result").status_code >= 400


def test_a_poor_multistart_does_not_rule_out_a_missed_minimum() -> None:
    """None of the starts fits (the truth, 300 A, is outside the bounds): the message says what is
    known (the search found nothing) and keeps a missed minimum possible.
    """
    params, chans = _problem()
    params[1].update(min=20.0, max=100.0, value=60.0)
    out = multistart_reflectivity(params, chans, starts=4, seed=0, max_nfev=200)
    v = out["verdict"]
    assert v["status"] == "poor"
    assert "4 starting points were tried and none fits" in v["message"]
    assert "the search may still have missed the right solution" in v["message"]
    assert "try more starting points or narrower bounds" in v["message"]
    assert "likelier" not in v["message"]
