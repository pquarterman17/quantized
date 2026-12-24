"""BUG-038: finished job results are retained within bounds, never before a client
has had a fair chance to read them."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import quantized.jobs as jobs_mod
from quantized.app import app
from quantized.jobs import JobStore, Released


class _Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


class _Inline(JobStore):
    """Runs each job on the calling thread: no pool, no waiting."""

    def _submit_to_pool(self, run, interactive: bool = False) -> None:  # type: ignore[no-untyped-def]
        run()


def _store() -> tuple[_Inline, _Clock]:
    clock = _Clock()
    return _Inline(clock=clock), clock


def _result(store: JobStore, job_id: str) -> object:
    job = store.get(job_id)
    assert job is not None
    return job.result


def test_an_unread_result_survives_count_pressure_until_its_grace_ends() -> None:
    store, clock = _store()
    ids = [store.submit(lambda _p, _a: {"v": 1}) for _ in range(jobs_mod.MAX_RETAINED_RESULTS + 5)]
    assert not any(isinstance(_result(store, i), Released) for i in ids)
    clock.now += jobs_mod.UNREAD_GRACE_S + 1
    store.sweep()
    released = [i for i in ids if isinstance(_result(store, i), Released)]
    assert released == ids[:5]  # oldest first, only down to the bound


def test_read_results_are_dropped_before_unread_ones() -> None:
    store, clock = _store()
    ids = [store.submit(lambda _p, _a: 1) for _ in range(jobs_mod.MAX_RETAINED_RESULTS + 1)]
    newest = store.get(ids[-1])
    assert newest is not None
    store.mark_read(newest)
    clock.now += jobs_mod.UNREAD_GRACE_S + 1
    store.sweep()
    assert [i for i in ids if isinstance(_result(store, i), Released)] == [ids[-1]]


def test_size_bound(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(jobs_mod, "MAX_RETAINED_BYTES", 10_000)
    store, clock = _store()
    big = store.submit(lambda _p, _a: {"samples": [[1.0, 2.0]] * 1000})
    small = store.submit(lambda _p, _a: {"v": 1})
    assert not isinstance(_result(store, big), Released)
    clock.now += jobs_mod.UNREAD_GRACE_S + 1
    store.sweep()
    assert isinstance(_result(store, big), Released)
    assert _result(store, small) == {"v": 1}


def test_age_bound_and_the_route_answers_410(monkeypatch: pytest.MonkeyPatch) -> None:
    import quantized.routes.jobs_api as jobs_api

    store, clock = _store()
    monkeypatch.setattr(jobs_api, "jobs", store)
    job_id = store.submit(lambda _p, _a: {"v": 1})
    client = TestClient(app)
    assert client.get(f"/api/jobs/{job_id}/result").json()["result"] == {"v": 1}
    clock.now += jobs_mod.RESULT_TTL_S + 1
    gone = client.get(f"/api/jobs/{job_id}/result")
    assert gone.status_code == 410
    assert "expired" in gone.json()["detail"]


@pytest.mark.parametrize(
    ("field", "value", "limit"),
    [
        ("samples", 2_000_001, "2000000"),
        ("burn", 100_001, "100000"),
        ("pop", 201, "200"),
        ("pop", -100_000, "1"),
        ("samples", 0, "1"),
    ],
)
def test_dream_fields_are_bounded(field: str, value: int, limit: str) -> None:
    body = {"model": "Linear", "x": [0, 1, 2, 3], "y": [1, 3, 5, 7], "engine": "dream",
            field: value}
    r = TestClient(app).post("/api/fitting/bumps", json=body)
    assert r.status_code == 422
    assert field in r.text and limit in r.text


def test_dream_total_evaluations_are_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    import quantized.routes.fitting_bumps as route

    monkeypatch.setattr(route, "bumps_available", lambda: True)
    body = {"model": "Linear", "x": [0, 1, 2, 3], "y": [1, 3, 5, 7], "engine": "dream",
            "burn": 100_000, "pop": 200}
    r = TestClient(app).post("/api/fitting/bumps", json=body)
    assert r.status_code == 422
    assert "10,000,000" in r.json()["detail"]
