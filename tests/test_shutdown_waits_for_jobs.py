"""BUG-037: the auto-shutdown policy, with a fake clock and forced event orders.

Nothing here sleeps: ``_World.sleep`` yields once, advances the fake wall clock
and runs whatever the test scheduled for that moment of awake time.
"""

from __future__ import annotations

import asyncio
import io
import sys
import threading
from collections.abc import Callable

import pytest
from starlette.websockets import WebSocketDisconnect

import quantized.app as app_mod
from quantized.jobs import JobStore
from quantized.presence import (
    DEFAULT_IDLE_HOURS,
    IDLE_HOURS_ENV,
    PAGE_LOAD_S,
    SHORT_GRACE_S,
    WAKE_GRACE_S,
    Connection,
    Presence,
    idle_seconds_from_env,
)

HOUR = 3600.0
IDLE = DEFAULT_IDLE_HOURS * HOUR


class _World:
    def __init__(self, *, armed: bool = True) -> None:
        self.awake = 0.0
        self.wall = 1000.0
        self.busy = False
        self.exits: list[float] = []  # awake time of each exit
        self.said: list[str] = []
        self.plan: list[tuple[float, Callable[[], object]]] = []
        self.presence = Presence(
            armed=armed,
            idle_s=IDLE,
            has_active_jobs=lambda: self.busy,
            exit=lambda _code: self.exits.append(self.awake),
            sleep=self.sleep,
            wall=lambda: self.wall,
            say=self.said.append,
        )

    async def sleep(self, seconds: float) -> None:
        await asyncio.sleep(0)
        self.awake += seconds
        self.wall += seconds
        while self.plan and self.plan[0][0] <= self.awake:
            self.plan.pop(0)[1]()
        assert self.awake < 100 * IDLE, "the server never stopped"

    def at(self, when: float, what: Callable[[], object]) -> None:
        self.plan.append((when, what))
        self.plan.sort(key=lambda item: item[0])

    def open(self, page: str, was: str = "") -> Connection:
        conn = self.presence.join()
        self.presence.message(conn, f"hello {page} {was}".strip())
        return conn

    def close(self, conn: Connection) -> None:
        """The page unloads: it says so, then the socket drops."""
        self.presence.message(conn, "closing")
        self.presence.leave(conn)

    def drop(self, conn: Connection) -> None:
        self.presence.leave(conn)

    async def settle(self) -> None:
        while self.presence._tasks:
            await asyncio.gather(*list(self.presence._tasks))
            await asyncio.sleep(0)  # let the done callbacks drop finished tasks


def run(scenario: Callable[[_World], object], **kwargs: bool) -> _World:
    world = _World(**kwargs)

    async def main() -> None:
        scenario(world)
        await world.settle()

    asyncio.run(main())
    return world


def test_close_message_then_drop_stops_after_the_short_grace() -> None:
    w = run(lambda w: w.close(w.open("a")))
    assert w.exits == [SHORT_GRACE_S]
    assert w.said == ["[qz] stopping: the last tab was closed"]


def test_drop_without_message_waits_the_default_awake_time() -> None:
    w = run(lambda w: w.drop(w.open("a")))
    assert w.exits == [pytest.approx(IDLE)]
    assert w.said == ["[qz] stopping: no tab for 2 hours"]


def test_a_client_returning_after_hours_keeps_the_server() -> None:
    def scenario(w: _World) -> None:
        w.drop(w.open("a"))
        w.at(IDLE - 60, lambda: w.open("a"))  # woke without reloading

    w = run(scenario)
    assert w.exits == []


def test_reload_keeps_the_server() -> None:
    def scenario(w: _World) -> None:
        w.close(w.open("a"))
        w.at(1.0, lambda: w.open("b", "a"))

    assert run(scenario).exits == []


def test_a_slow_reload_keeps_the_server() -> None:
    def scenario(w: _World) -> None:
        a = w.open("a")
        w.presence.page_requested()  # the reload asks for the page, then unloads
        w.close(a)
        w.at(PAGE_LOAD_S - 1, lambda: w.open("b", "a"))

    assert run(scenario).exits == []


def test_a_page_asked_for_during_the_last_wait_holds_the_server() -> None:
    def scenario(w: _World) -> None:
        w.close(w.open("a"))
        w.at(SHORT_GRACE_S, w.presence.page_requested)  # reopened just in time
        w.at(SHORT_GRACE_S + 5, lambda: w.open("b"))

    assert run(scenario).exits == []


def test_a_socket_returning_before_the_reload_unloads_keeps_the_hold() -> None:
    def scenario(w: _World) -> None:
        a = w.open("a")
        w.presence.page_requested()
        w.drop(a)
        a = w.open("a")  # the old page reconnects, then unloads
        w.close(a)
        w.at(PAGE_LOAD_S - 1, lambda: w.open("b", "a"))

    assert run(scenario).exits == []


def test_a_page_request_that_never_connects_only_delays_the_stop() -> None:
    def scenario(w: _World) -> None:
        a = w.open("a")
        w.presence.page_requested()
        w.close(a)

    assert PAGE_LOAD_S <= run(scenario).exits[0] <= PAGE_LOAD_S + 2 * SHORT_GRACE_S


def test_reconnects_that_dropped_before_hello_are_forgotten_with_the_page() -> None:
    def scenario(w: _World) -> None:
        w.drop(w.open("a"))
        w.at(10, lambda: w.drop(w.presence.join()))
        w.at(60, lambda: w.close(w.open("a")))

    assert run(scenario).exits == [pytest.approx(60 + SHORT_GRACE_S)]


def test_a_discarded_tab_opened_again_is_no_longer_missed() -> None:
    def scenario(w: _World) -> None:
        w.drop(w.open("a"))  # discarded
        w.at(HOUR, lambda: w.close(w.open("b", "a")))  # opened again, later closed

    w = run(scenario)
    assert w.exits == [pytest.approx(HOUR + SHORT_GRACE_S)]


def test_a_reload_before_the_page_said_hello_is_not_a_sleeping_tab() -> None:
    def scenario(w: _World) -> None:
        early = w.presence.join()  # still starting: no hello yet
        w.drop(early)
        w.at(1.5, lambda: w.close(w.open("b")))

    # the wait restarts with the new page, then the ordinary short grace
    def quick(w: _World) -> None:
        w.drop(w.presence.join())
        w.close(w.open("b"))

    assert run(quick).exits == [SHORT_GRACE_S]
    assert run(scenario).exits == [pytest.approx(1.5 + SHORT_GRACE_S)]


def test_a_page_lost_before_hello_long_ago_is_still_waited_for() -> None:
    def scenario(w: _World) -> None:
        w.drop(w.presence.join())
        w.at(60, lambda: w.close(w.open("b")))

    assert run(scenario).exits == [pytest.approx(60 + IDLE)]


@pytest.mark.parametrize("sleeper_first", [True, False])
def test_two_tabs_one_closes_one_sleeps(sleeper_first: bool) -> None:
    def scenario(w: _World) -> None:
        a, b = w.open("a"), w.open("b")
        if sleeper_first:
            w.drop(b)
            w.close(a)
        else:
            w.close(a)
            w.drop(b)

    assert run(scenario).exits == [pytest.approx(IDLE)]


def test_a_second_tab_closing_leaves_the_first_alone() -> None:
    def scenario(w: _World) -> None:
        w.open("a")
        w.close(w.open("b", "a"))  # window.open copies the previous id

    assert run(scenario).exits == []


@pytest.mark.parametrize("stale_first", [True, False])
def test_a_stale_second_socket_of_a_closed_page_is_not_a_sleeping_tab(stale_first: bool) -> None:
    def scenario(w: _World) -> None:
        stale, live = w.open("a"), w.open("a")
        if stale_first:
            w.drop(stale)
            w.close(live)
        else:
            w.close(live)
            w.drop(stale)

    assert run(scenario).exits == [SHORT_GRACE_S]


def test_a_suspend_does_not_use_up_the_time() -> None:
    def scenario(w: _World) -> None:
        w.drop(w.open("a"))
        w.at(HOUR, lambda: setattr(w, "wall", w.wall + 3 * IDLE))

    assert run(scenario).exits == [pytest.approx(IDLE)]


def test_a_suspend_near_the_end_leaves_time_to_reconnect() -> None:
    woke = IDLE - SHORT_GRACE_S

    def scenario(w: _World) -> None:
        w.drop(w.open("a"))
        w.at(woke, lambda: setattr(w, "wall", w.wall + 8 * HOUR))

    w = run(scenario)
    assert w.exits[0] >= woke + WAKE_GRACE_S - 2 * SHORT_GRACE_S

    def returns(w: _World) -> None:
        scenario(w)
        w.at(woke + 60, lambda: w.open("a"))

    assert run(returns).exits == []


@pytest.mark.parametrize("how", ["close", "drop"])
def test_no_exit_while_a_job_runs_then_one_grace_after_it(how: str) -> None:
    done = IDLE + HOUR

    def scenario(w: _World) -> None:
        w.busy = True
        getattr(w, how)(w.open("a"))
        w.at(done, lambda: setattr(w, "busy", False))

    w = run(scenario)
    assert len(w.exits) == 1
    assert done <= w.exits[0] <= done + 2 * SHORT_GRACE_S


@pytest.mark.parametrize("how", ["close", "drop"])
def test_a_job_started_during_the_wait_holds_the_server(how: str) -> None:
    start = 0.5 if how == "close" else IDLE - 1.0

    def scenario(w: _World) -> None:
        getattr(w, how)(w.open("a"))
        w.at(start, lambda: setattr(w, "busy", True))
        w.at(start + HOUR, lambda: setattr(w, "busy", False))

    assert run(scenario).exits[0] >= start + HOUR


def test_a_returning_client_ends_the_wait_even_if_it_leaves_again() -> None:
    def scenario(w: _World) -> None:
        w.drop(w.open("a"))
        w.at(HOUR, lambda: w.drop(w.open("a")))

    w = run(scenario)
    assert w.exits == [pytest.approx(HOUR + IDLE)]  # one exit, clock restarted


def test_unarmed_never_stops() -> None:
    w = run(lambda w: w.close(w.open("a")), armed=False)
    assert w.exits == [] and w.said == []


@pytest.mark.parametrize(
    "junk",
    ["Closing", "closing ", "x" * 10_000, "hello", "hello a b c", "hello ../x", ""],
)
def test_unknown_or_oversized_messages_are_ignored(junk: str) -> None:
    def scenario(w: _World) -> None:
        a = w.open("a")
        w.presence.message(a, junk)
        w.drop(a)

    assert run(scenario).exits == [pytest.approx(IDLE)]


def test_serve_reads_messages_and_survives_a_binary_frame() -> None:
    events = [
        {"type": "websocket.receive", "bytes": b"closing"},
        {"type": "websocket.receive", "text": "hello a"},
        {"type": "websocket.receive", "text": "closing"},
        {"type": "websocket.disconnect", "code": 1001},
    ]

    class Socket:
        async def receive(self) -> dict[str, object]:
            if not events:
                raise WebSocketDisconnect(1001)
            return events.pop(0)

    w = _World()

    async def main() -> None:
        await w.presence.serve(Socket())
        await w.settle()

    asyncio.run(main())
    assert w.exits == [SHORT_GRACE_S]


@pytest.mark.parametrize(
    ("value", "hours"),
    [
        (None, 2), ("", 2), ("2.5", 2.5), ("0", 2),
        ("-1", 2), ("nan", 2), ("inf", 2), ("x", 2),
    ],
)
def test_idle_hours_from_env(
    monkeypatch: pytest.MonkeyPatch, value: str | None, hours: float
) -> None:
    monkeypatch.delenv(IDLE_HOURS_ENV, raising=False)
    if value is not None:
        monkeypatch.setenv(IDLE_HOURS_ENV, value)
    assert idle_seconds_from_env() == hours * HOUR


def test_the_app_holds_for_its_real_job_store(monkeypatch: pytest.MonkeyPatch) -> None:
    store = JobStore(max_workers=1)
    monkeypatch.setattr(app_mod, "jobs", store)
    release = threading.Event()
    assert not app_mod.presence._has_active_jobs()
    store.submit(lambda _p, _a: release.wait(30))
    try:
        assert app_mod.presence._has_active_jobs()
    finally:
        release.set()


def test_a_closed_stdout_cannot_block_the_exit(monkeypatch: pytest.MonkeyPatch) -> None:
    exits: list[int] = []
    stdout = io.StringIO()
    stdout.close()
    monkeypatch.setattr(sys, "stdout", stdout)

    async def no_wait(_s: float) -> None:
        return None

    presence = Presence(armed=True, has_active_jobs=lambda: False, exit=exits.append, sleep=no_wait)
    asyncio.run(presence.wait_then_exit(0))
    assert exits == [0]
