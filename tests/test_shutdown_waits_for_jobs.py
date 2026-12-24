"""BUG-037: auto-shutdown never exits while a job is queued or running."""

from __future__ import annotations

import asyncio
import threading

import pytest

import quantized.app as app_mod
from quantized.jobs import JobStore


class _Exited(Exception):
    pass


@pytest.fixture
def armed(monkeypatch: pytest.MonkeyPatch) -> tuple[JobStore, list[int]]:
    """Auto-shutdown armed, no clients, a private job store, a recorded exit."""
    store = JobStore(max_workers=1)
    exits: list[int] = []

    def fake_exit(code: int) -> None:
        exits.append(code)
        raise _Exited

    monkeypatch.setattr(app_mod, "jobs", store)
    monkeypatch.setattr(app_mod, "_AUTO_SHUTDOWN", True)
    monkeypatch.setattr(app_mod, "_ever_connected", True)
    monkeypatch.setattr(app_mod, "_clients", 0)
    monkeypatch.setattr(app_mod, "_SHUTDOWN_GRACE_S", 0.001)
    monkeypatch.setattr(app_mod.os, "_exit", fake_exit)
    return store, exits


def _count_polls(store: JobStore, monkeypatch: pytest.MonkeyPatch) -> list[bool]:
    polls: list[bool] = []
    real = store.has_active

    def counted() -> bool:
        polls.append(real())
        return polls[-1]

    monkeypatch.setattr(store, "has_active", counted)
    return polls


async def _until(predicate) -> None:  # type: ignore[no-untyped-def]
    async with asyncio.timeout(30):
        while not predicate():
            await asyncio.sleep(0.001)


def test_no_exit_while_a_job_runs_or_waits_then_exit_after_the_last_one(
    armed: tuple[JobStore, list[int]], monkeypatch: pytest.MonkeyPatch
) -> None:
    store, exits = armed
    first, second = threading.Event(), threading.Event()
    store.submit(lambda _p, _a: first.wait(30))
    store.submit(lambda _p, _a: second.wait(30))  # queued: one worker
    polls = _count_polls(store, monkeypatch)

    async def scenario() -> None:
        task = asyncio.create_task(app_mod._grace_check())
        await _until(lambda: len(polls) >= 6 or task.done())
        assert exits == []
        first.set()
        seen = len(polls)
        await _until(lambda: len(polls) >= seen + 6 or task.done())
        assert exits == []  # the second job is still going
        second.set()
        with pytest.raises(_Exited):
            await asyncio.wait_for(task, 30)

    try:
        asyncio.run(scenario())
    finally:
        first.set()
        second.set()
    assert exits == [0]


def test_a_returning_client_ends_the_wait_even_if_it_leaves_again(
    armed: tuple[JobStore, list[int]], monkeypatch: pytest.MonkeyPatch
) -> None:
    store, exits = armed
    release = threading.Event()
    store.submit(lambda _p, _a: release.wait(30))
    polls = _count_polls(store, monkeypatch)

    async def scenario() -> None:
        task = asyncio.create_task(app_mod._grace_check())
        await _until(lambda: len(polls) >= 2)
        # reconnect + disconnect: that disconnect starts its own check
        monkeypatch.setattr(app_mod, "_connections", app_mod._connections + 1)
        await asyncio.wait_for(task, 30)

    try:
        asyncio.run(scenario())
    finally:
        release.set()
    assert exits == []


def test_idle_server_still_exits_after_the_grace(armed: tuple[JobStore, list[int]]) -> None:
    _store, exits = armed
    with pytest.raises(_Exited):
        asyncio.run(app_mod._grace_check())
    assert exits == [0]
