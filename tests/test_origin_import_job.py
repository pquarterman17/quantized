"""An Origin project import as a job on the poll queue (``routes/_originjob``).

``POST /api/parsers/upload?as_job=true`` answers the payload itself when the
import is quick and ``{"job_id"}`` when it is not; the job reports its stage
and fraction, can be cancelled, and delivers a body byte-identical to the
synchronous route's.
"""

from __future__ import annotations

import io
import re
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from origin_corpus import has_project, origin_corpus_dir
from quantized.datastruct import DataStruct
from quantized.io.origin_project.writer import opj_bytes
from quantized.routes import _originimport, _originjob

_TOKEN = re.compile(rb'"token":"[0-9a-f]+"')  # a staged upload's token is random per upload


def _project() -> bytes:
    books = [
        DataStruct(
            time=np.linspace(0, 1, 50), values=np.ones((50, 2)) * k, labels=("a", "b"),
            units=("", ""), metadata={"origin_book": f"Book{k}"},
        )
        for k in range(1, 4)
    ]
    return opj_bytes(books)


def _upload(client: TestClient, raw: bytes, query: str = "", name: str = "p.opj") -> Any:
    return client.post(f"/api/parsers/upload{query}", files={"file": (name, io.BytesIO(raw))})


def _norm(body: bytes) -> bytes:
    return _TOKEN.sub(b'"token":"T"', body)


def _wait_for(client: TestClient, job_id: str, want: Any, timeout: float = 30.0) -> dict[str, Any]:
    """Poll the job until ``want(snapshot)``; the STATE, never the call. ``timeout`` is the longest
    time WITHOUT a change: a job that still moves on a busy computer is not stuck."""
    end = time.monotonic() + timeout
    seen: tuple[Any, ...] = ()
    while time.monotonic() < end:
        snap: dict[str, Any] = client.get(f"/api/jobs/{job_id}").json()
        if want(snap):
            return snap
        now = (snap.get("status"), snap.get("progress"), snap.get("message"))
        if now != seen:
            seen, end = now, time.monotonic() + timeout
        time.sleep(0.01)
    raise AssertionError(f"job {job_id} never reached the wanted state: {snap}")


@pytest.fixture
def held_figures(monkeypatch: pytest.MonkeyPatch) -> dict[str, threading.Event]:
    """The figure stage reports a fraction, then waits for the test: a job that
    is observably mid-import, with no sleeping."""
    entered, release = threading.Event(), threading.Event()
    real = _originimport.origin_figures_and_fidelity

    def slow(*args: Any, progress: Any = None, **kwargs: Any) -> Any:
        if progress is not None:  # the synchronous route reports nothing and never waits
            progress(0.25, "Reading figures 1 of 4")
            entered.set()
            assert release.wait(30)
        return real(*args, progress=progress, **kwargs)

    monkeypatch.setattr(_originimport, "origin_figures_and_fidelity", slow)
    monkeypatch.setattr(_originjob, "INLINE_WAIT_S", 0.0)
    return {"entered": entered, "release": release}


def test_a_quick_import_answers_inline_with_the_synchronous_bytes(client: TestClient) -> None:
    raw = _project()
    sync = _upload(client, raw)
    quick = _upload(client, raw, "?as_job=true")
    assert quick.status_code == 200
    assert "job_id" not in quick.json()
    assert _norm(quick.content) == _norm(sync.content)


def test_a_slow_import_reports_progress_and_delivers_the_synchronous_bytes(
    client: TestClient, held_figures: dict[str, threading.Event]
) -> None:
    raw = _project()
    sync = _upload(client, raw)
    queued = _upload(client, raw, "?as_job=true")
    job_id = queued.json()["job_id"]
    assert held_figures["entered"].wait(30)
    mid = _wait_for(client, job_id, lambda s: s["message"] == "Reading figures 1 of 4")
    assert mid["status"] == "running"
    assert 0.0 < mid["progress"] < 1.0
    held_figures["release"].set()
    done = _wait_for(client, job_id, lambda s: s["status"] == "done")
    assert done["progress"] == 1.0
    res = client.get(f"/api/jobs/{job_id}/result")
    prefix = f'{{"id":"{job_id}","status":"done","result":'.encode()
    assert res.content.startswith(prefix)
    assert _norm(res.content[len(prefix) : -1]) == _norm(sync.content)
    assert res.json()["result"]["origin_fidelity"]["container_integrity"]["complete"] is True
    # served once: the registry no longer holds the body
    again = client.get(f"/api/jobs/{job_id}/result")
    assert again.status_code == 410


def test_progress_only_moves_forward(
    client: TestClient, held_figures: dict[str, threading.Event]
) -> None:
    job_id = _upload(client, _project(), "?as_job=true").json()["job_id"]
    seen: list[float] = []
    held_figures["release"].set()
    _wait_for(client, job_id, lambda s: (seen.append(s["progress"]), s["status"] == "done")[1])
    assert seen == sorted(seen)


def test_cancelling_stops_the_import_at_its_next_report(
    client: TestClient, held_figures: dict[str, threading.Event], monkeypatch: pytest.MonkeyPatch
) -> None:
    job_id = _upload(client, _project(), "?as_job=true").json()["job_id"]
    assert held_figures["entered"].wait(30)
    client.post(f"/api/jobs/{job_id}/cancel")
    held_figures["release"].set()  # the real figure stage then reports, and the report raises
    snap = _wait_for(client, job_id, lambda s: s["status"] in ("cancelled", "done", "error"))
    assert snap["status"] == "cancelled"


def test_a_refused_file_is_the_same_422_inline_and_as_a_job(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(*_a: Any, **_k: Any) -> Any:
        raise ValueError("not an Origin project")

    monkeypatch.setattr(_originimport, "read_origin_project_all", refuse)
    sync = _upload(client, b"CPYA junk")
    assert sync.status_code == 422
    inline = _upload(client, b"CPYA junk", "?as_job=true")
    assert (inline.status_code, inline.json()) == (422, sync.json())
    monkeypatch.setattr(_originjob, "INLINE_WAIT_S", 0.0)
    job_id = _upload(client, b"CPYA junk", "?as_job=true").json()["job_id"]
    _wait_for(client, job_id, lambda s: s["status"] == "done")
    late = client.get(f"/api/jobs/{job_id}/result")
    assert (late.status_code, late.json()) == (422, sync.json())


def test_a_job_import_by_path_matches_the_synchronous_import(
    client: TestClient, tmp_path: Path
) -> None:
    path = tmp_path / "p.opj"
    path.write_bytes(_project())
    sync = client.post("/api/parsers/import", json={"path": str(path)})
    job = client.post("/api/parsers/import", json={"path": str(path), "as_job": True})
    assert job.status_code == 200
    assert job.content == sync.content


def test_a_plain_file_ignores_as_job(client: TestClient) -> None:
    res = client.post(
        "/api/parsers/upload?as_job=true", files={"file": ("a.csv", io.BytesIO(b"x,y\n1,2\n3,4\n"))}
    )
    assert res.status_code == 200
    assert "job_id" not in res.json()


@pytest.mark.realdata
def test_realdata_hc2_job_matches_the_synchronous_import_and_reports_figures(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    src = origin_corpus_dir() / "Hc2 data.opju"
    if not has_project(src):
        pytest.skip("Hc2 data.opju not in the local corpus")
    raw = src.read_bytes()
    sync = _upload(client, raw, name="hc2.opju")
    monkeypatch.setattr(_originjob, "INLINE_WAIT_S", 0.0)
    job_id = _upload(client, raw, "?as_job=true", name="hc2.opju").json()["job_id"]
    messages: list[str] = []
    _wait_for(client, job_id, lambda s: (messages.append(s["message"]), s["status"] == "done")[1])
    assert any(re.fullmatch(r"Reading figures \d+ of \d+", m) for m in messages)
    # the workbook stage moves too: per workbook, not one long silence at 2 %
    assert any(re.fullmatch(r"Reading workbooks · names and units \d+ of \d+", m) for m in messages)
    res = client.get(f"/api/jobs/{job_id}/result")
    prefix = f'{{"id":"{job_id}","status":"done","result":'.encode()
    assert _norm(res.content[len(prefix) : -1]) == _norm(sync.content)
