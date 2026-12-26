"""One film in six fields, four cross sections each, a second domain: 24 curves.

Up to 32 curves (8 data sets x 4) are accepted; the job's time budget grows with the work
(curves x free parameters, at most five minutes) while the synchronous route keeps 30 s; and
the case runs in well under the cost cap (``routes/reflectivity_cost``)."""

from __future__ import annotations

import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

import quantized.routes.reflectivity as route
from _refl_recovery import _data, six_fields
from quantized.app import app
from quantized.routes.reflectivity_cost import (
    FIT_MAX_EVAL_UNITS,
    JOB_DEADLINE_MAX_S,
    eval_units,
    job_deadline,
)
from quantized.routes.reflectivity_models import FIT_MAX_CHANNELS, ReflFitRequest

client = TestClient(app)


def _body(n_channels: int = 24) -> dict[str, Any]:
    ps, chans = six_fields()
    data = _data(ps, chans, 1)
    return {"parameters": [{k: v for k, v in p.items() if v is not None or k in ("name", "value")}
                           for p in ps], "channels": data[:n_channels]}


def test_32_curves_are_the_limit() -> None:
    assert FIT_MAX_CHANNELS == 32
    ok = _body(24)
    ok["channels"] = ok["channels"] + ok["channels"][:8]
    assert len(ok["channels"]) == 32
    assert client.post("/api/reflectivity/evaluate", json=ok).status_code == 200
    ok["channels"] = ok["channels"] + ok["channels"][:1]
    assert client.post("/api/reflectivity/evaluate", json=ok).status_code == 422


def test_the_six_field_case_is_within_the_cost_cap_with_room() -> None:
    units = eval_units(ReflFitRequest.model_validate(_body()))
    assert units < FIT_MAX_EVAL_UNITS / 2


@pytest.mark.perf
def test_the_preview_of_24_curves_is_fast() -> None:
    body = _body()
    client.post("/api/reflectivity/evaluate", json=body)  # imports, first pool start
    took: list[float] = []
    for _ in range(3):
        t = time.perf_counter()
        r = client.post("/api/reflectivity/evaluate", json=body)
        took.append(time.perf_counter() - t)
        assert r.status_code == 200 and len(r.json()["curves"]) == 24
        assert [s["set"] for s in r.json()["sets"]] == [f"S{k}" for k in range(1, 7)]
    # about 0.1 s here; a tripwire, not a benchmark, so a busy runner's hiccup does not count
    assert min(took) < 1.0


def test_a_jobs_budget_grows_with_the_work_and_the_synchronous_route_keeps_30_s() -> None:
    small = ReflFitRequest.model_validate({
        "parameters": [{"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 100.0,
                       "vary": True, "min": 50.0, "max": 150.0}, {"name": "L1.sld", "value": 3e-6},
                       {"name": "L2.sld", "value": 2e-6}],
        "channels": [{"q": [0.01, 0.02], "r": [1.0, 0.5]}]})
    assert job_deadline(small, 30.0) == 30.0
    six = ReflFitRequest.model_validate(_body())
    free = sum(1 for p in six.parameters if p.vary)
    assert free == 20 and job_deadline(six, 30.0) == 0.5 * 24 * 20 == 240.0
    big = six.model_copy(update={"channels": six.channels * 2})
    assert job_deadline(big, 30.0) == JOB_DEADLINE_MAX_S == 300.0
    assert route._fit_kwargs(six)["deadline_s"] == route.FIT_DEADLINE_S == 30.0


def test_the_job_runs_with_the_grown_budget_and_a_deadline_stop_says_so(
        monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}
    real = route.fit_reflectivity

    def spy(*a: Any, **kw: Any) -> dict[str, Any]:
        seen["deadline_s"] = kw["deadline_s"]
        return real(*a, **{**kw, "deadline_s": 0.05})  # and stop it almost at once

    monkeypatch.setattr(route, "fit_reflectivity", spy)
    job = client.post("/api/reflectivity/fit/job", json=_body()).json()["job_id"]
    end = time.monotonic() + 120
    snap: dict[str, Any] = {}
    while time.monotonic() < end:
        snap = client.get(f"/api/jobs/{job}").json()
        if snap["status"] in ("done", "error", "cancelled"):
            break
        time.sleep(0.05)
    assert snap["status"] == "done" and seen["deadline_s"] == 240.0
    out = client.get(f"/api/jobs/{job}/result").json()["result"]
    assert out["success"] is False
    assert any("time limit" in w and "best point found is reported" in w for w in out["warnings"])
