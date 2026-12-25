"""``qz --desktop`` ends soon after its window closes, but never under a project
write or a running job, and a normal close prints no traceback."""

from __future__ import annotations

import asyncio
import json
import logging
import socket
import sys
import threading
import time
import urllib.request
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

import quantized.desktop_bridge as bridge_mod
import quantized.desktop_bridge_exit as exit_mod
import quantized.desktop_pywebview as desktop_pywebview
from quantized import cli
from quantized import desktop_window_process as dwp
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import clear_consent
from quantized.desktop_project_file import WORKSPACE_FORMAT, WORKSPACE_VERSIONS
from quantized.jobs import jobs

WAIT = 20.0  # a bound on every wait below; none is expected to be reached


class FakeWindow:
    def __init__(self, result: Any) -> None:
        self.result = result

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        return self.result


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


class _Waiting(type(threading.Condition())):  # type: ignore[misc]
    """The bridge's condition, saying when the close has started to wait."""

    def __init__(self) -> None:
        super().__init__()
        self.waiting = threading.Event()

    def wait_for(self, predicate: Any, timeout: float | None = None) -> bool:
        if not predicate():
            self.waiting.set()
        return bool(super().wait_for(predicate, timeout))


def test_a_closed_window_waits_for_the_running_save_however_long(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = DesktopApi()
    api.attach(FakeWindow([str(tmp_path / "run.dwk")]))
    path = str(api.save_file_dialog("run.dwk")["path"])
    token = api.project_lock_acquire(path)["record"]["token"]
    condition = _Waiting()
    monkeypatch.setattr(api, "_writes", condition)
    # The installed shell's limit must not be the one used here.
    monkeypatch.setattr(exit_mod, "_WRITE_WAIT_S", 0.0)
    in_write, finish = threading.Event(), threading.Event()
    real_replace = bridge_mod.atomic_replace_file

    def held(*args: Any, **kwargs: Any) -> Any:
        in_write.set()
        assert finish.wait(WAIT)
        return real_replace(*args, **kwargs)

    monkeypatch.setattr(bridge_mod, "atomic_replace_file", held)
    doc = json.dumps(
        {"format": WORKSPACE_FORMAT, "version": max(WORKSPACE_VERSIONS), "datasets": []}
    )
    writer = threading.Thread(target=api.write_project_file, args=(path, doc, token))
    writer.start()
    assert in_write.wait(WAIT)
    closer = threading.Thread(target=desktop_pywebview.detach, args=(MagicMock(), api))
    closer.start()
    assert condition.waiting.wait(WAIT)
    assert closer.is_alive()
    finish.set()
    closer.join(WAIT)
    writer.join(WAIT)
    assert not closer.is_alive()
    assert json.loads(Path(path).read_text(encoding="utf-8"))["datasets"] == []
    assert api.project_lock_read(path)["record"] is None


def test_the_program_is_not_ended_while_a_job_runs(monkeypatch: pytest.MonkeyPatch) -> None:
    release, started = threading.Event(), threading.Event()

    def body(progress: Any, aborted: Any) -> None:
        started.set()
        assert release.wait(WAIT)

    jobs.submit(body)
    assert started.wait(WAIT)
    ended = threading.Event()
    polled = threading.Event()
    real_has_running = jobs.has_running

    def has_running() -> bool:
        busy = real_has_running()
        polled.set()
        return busy

    monkeypatch.setattr(jobs, "has_running", has_running)
    monkeypatch.setenv("QZ_API_TOKEN", "k" * 43)
    monkeypatch.setattr(sys, "argv", ["qz", "--desktop"])
    try:
        with (
            patch("quantized.cli._resolve_port", side_effect=lambda h, p, *, explicit: p),
            patch("quantized.cli._run_desktop"),
            patch("quantized.cli.end_process_soon", side_effect=ended.set),
        ):
            program = threading.Thread(target=cli.main)
            program.start()
            assert polled.wait(WAIT)
            assert not ended.is_set()
            release.set()
            program.join(WAIT)
        assert ended.is_set()
    finally:
        release.set()


def test_a_queued_job_the_shutdown_dropped_does_not_hold_the_process() -> None:
    from quantized.jobs import Job, JobStore

    store = JobStore()
    store._jobs["q"] = Job(id="q")  # pending for good once its pool is shut down
    assert store.has_active() is True
    assert store.has_running() is False


# -- a normal close prints no traceback ---------------------------------------


class _Seen(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


def test_a_request_cut_by_the_close_is_not_printed_but_a_real_error_is() -> None:
    import uvicorn

    started = threading.Event()

    async def app(scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            raise RuntimeError("no lifespan")
        if scope["path"] == "/broken":
            raise ValueError("a real fault")
        started.set()
        await asyncio.sleep(WAIT)

    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    sock.listen()
    port = sock.getsockname()[1]
    server = uvicorn.Server(
        uvicorn.Config(app, log_level="warning", timeout_graceful_shutdown=1, lifespan="off")
    )
    logger = logging.getLogger("uvicorn.error")
    before = list(logger.filters)
    seen = _Seen()
    logger.addHandler(seen)
    thread = threading.Thread(target=lambda: server.run(sockets=[sock]), daemon=True)
    thread.start()

    def get(route: str) -> None:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}{route}", timeout=WAIT).read()
        except OSError:
            pass

    try:
        dwp.quiet_cancelled()
        get("/broken")
        slow = threading.Thread(target=get, args=("/slow",), daemon=True)
        slow.start()
        assert started.wait(WAIT)
        server.should_exit = True
        thread.join(WAIT)
        slow.join(WAIT)
        deadline = time.monotonic() + WAIT
        while thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.05)
    finally:
        logger.removeHandler(seen)
        logger.filters[:] = before
    errors = [r.exc_info[1] for r in seen.records if r.exc_info]
    assert [type(e) for e in errors] == [ValueError]
    assert not [r for r in seen.records if "graceful shutdown" in str(r.msg)]
