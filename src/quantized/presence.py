"""Client presence over ``/api/ws`` and the auto-shutdown policy (BUG-037).

The server stops quickly only when the last page SAYS it is closing. A socket
that drops without saying so may belong to a tab the browser put to sleep,
discarded or froze, or to a suspended computer, so the server then stays for a
long time (2 h of awake time by default). It never stops while a job is queued
or running.

Messages from a page (anything else is ignored):

``hello <page> [<previous page>]``
    this page's id, and the id of the page it replaced in the same tab (a
    reload, or a discarded tab opened again), so that one is no longer missed.
``closing``
    the page is being unloaded for good.

The socket's Host, Origin and token checks are the caller's job (``app.py``),
before the socket reaches this module. No fastapi import: ``ws`` only needs
``receive()``.
"""

from __future__ import annotations

import asyncio
import math
import os
import re
import time
from collections import Counter
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass
from typing import Any

__all__ = ["CLOSING", "IDLE_HOURS_ENV", "Connection", "Presence", "idle_seconds_from_env"]

IDLE_HOURS_ENV = "QZ_AUTO_SHUTDOWN_IDLE_HOURS"
DEFAULT_IDLE_HOURS = 2.0  # the owner asked for a short wait
SHORT_GRACE_S = 1.5  # a page refresh disconnects and reconnects within ~1 s
# After the computer wakes, a sleeping tab gets at least this long to reconnect
# (a hidden tab's timers can be held to once a minute).
WAKE_GRACE_S = 120.0
_JUMP_S = 30.0  # wall-clock overshoot of one wait that means the computer slept

CLOSING = "closing"
_HELLO = re.compile(r"hello ([A-Za-z0-9-]{1,64})(?: ([A-Za-z0-9-]{1,64}))?")
_MAX_MESSAGE = 200
# A page still starting up has not said hello yet (about 1 s). If such a socket
# drops and another connects this soon after, the page was reloaded.
STARTUP_RELOAD_S = 5.0
# A reload asks for the page again before the old one closes its socket, and a
# slow machine takes a while to connect the new one: hold the server this long.
PAGE_LOAD_S = 15.0
_MAX_PAGES = 1000  # remembered page ids, oldest dropped first


def idle_seconds_from_env() -> float:
    """``QZ_AUTO_SHUTDOWN_IDLE_HOURS`` in seconds; the default when it is unset
    or not a positive number."""
    try:
        hours = float(os.environ.get(IDLE_HOURS_ENV, ""))
    except ValueError:
        hours = DEFAULT_IDLE_HOURS
    if not math.isfinite(hours) or hours <= 0:
        hours = DEFAULT_IDLE_HOURS
    return hours * 3600.0


@dataclass(eq=False)
class Connection:
    """One accepted socket."""

    page: str
    closing: bool = False
    named: bool = False


def _remember(pages: dict[str, float], page: str, at: float = 0.0) -> None:
    pages[page] = at
    while len(pages) > _MAX_PAGES:
        del pages[next(iter(pages))]


def _say(text: str) -> None:
    with suppress(OSError, ValueError):  # a closed stdout must not block the exit
        print(text, flush=True)


class Presence:
    """Counts live pages and, when ``armed``, ends the process once none is
    expected back. ``sleep``/``wall``/``exit``/``say`` are seams for tests."""

    def __init__(
        self,
        *,
        armed: bool,
        has_active_jobs: Callable[[], bool],
        idle_s: float = DEFAULT_IDLE_HOURS * 3600.0,
        exit: Callable[[int], object] = os._exit,
        sleep: Callable[[float], Awaitable[object]] = asyncio.sleep,
        wall: Callable[[], float] = time.time,
        say: Callable[[str], None] = _say,
    ) -> None:
        self.armed = armed
        self.idle_s = idle_s
        self.clients = 0
        self.connections = 0  # total accepted; a change means a client came back
        self._has_active_jobs = has_active_jobs
        self._exit = exit
        self._sleep = sleep
        self._wall = wall
        self._say = say
        self._live: Counter[str] = Counter()  # sockets per page
        self._lost: dict[str, float] = {}  # dropped without saying why -> when
        self._closed: dict[str, float] = {}  # pages that said they were closing
        self._tasks: set[asyncio.Task[None]] = set()
        self._loading = 0.0  # seconds still allowed for a requested page to connect

    # ── sockets ──────────────────────────────────────────────────────────

    def page_requested(self) -> None:
        """An authorised request for the app page: a page is on its way."""
        self._loading = PAGE_LOAD_S

    def join(self) -> Connection:
        self.clients += 1
        self.connections += 1
        conn = Connection(page=f"?{self.connections}")  # "?" is not a legal page id
        now = self._wall()
        for page, at in list(self._lost.items()):
            if page.startswith("?") and now - at <= STARTUP_RELOAD_S:
                del self._lost[page]
        self._live[conn.page] += 1
        return conn

    def message(self, conn: Connection, text: str) -> None:
        if len(text) > _MAX_MESSAGE:
            return
        if text == CLOSING:
            conn.closing = True
            return
        hello = _HELLO.fullmatch(text)
        if hello is None or conn.named:
            return
        self._drop_socket(conn.page)
        conn.page, conn.named = hello[1], True
        self._live[conn.page] += 1
        self._closed.pop(conn.page, None)
        if hello[1] not in self._lost and self._live[conn.page] == 1:
            self._loading = 0.0  # the requested page has arrived
        if hello[2]:
            self._lost.pop(hello[2], None)
        since = self._lost.pop(hello[1], None)
        if since is not None:  # its own reconnects that dropped before a hello
            for page, at in list(self._lost.items()):
                if page.startswith("?") and at >= since:
                    del self._lost[page]

    def leave(self, conn: Connection) -> None:
        """A socket is gone. Must run inside the event loop."""
        self.clients -= 1
        self._drop_socket(conn.page)
        if conn.closing:
            _remember(self._closed, conn.page)
            self._lost.pop(conn.page, None)
        elif not self._live[conn.page] and conn.page not in self._closed:
            _remember(self._lost, conn.page, self._wall())
        if self.armed and self.clients == 0:
            task = asyncio.get_running_loop().create_task(self.wait_then_exit(self.connections))
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)

    def _drop_socket(self, page: str) -> None:
        self._live[page] -= 1
        if self._live[page] <= 0:
            del self._live[page]

    async def serve(self, ws: Any) -> None:
        """Read an ACCEPTED socket until it drops."""
        conn = self.join()
        try:
            while True:
                event = await ws.receive()
                if event["type"] == "websocket.disconnect":
                    break
                text = event.get("text")
                if text is not None:
                    self.message(conn, text)
        finally:
            self.leave(conn)

    # ── shutdown ─────────────────────────────────────────────────────────

    async def wait_then_exit(self, seen: int) -> None:
        """Exit unless a client comes back in time.

        Time is counted in completed waits, never read off a clock, so a
        suspended computer does not use it up; the wall clock only detects a
        suspend, to leave a returning tab time to reconnect. It does not exit
        while a job is queued or running, nor until one short grace after it."""
        waited = 0.0
        while self.armed and self.clients == 0 and self.connections == seen:
            long = bool(self._lost)
            total = self.idle_s if long else SHORT_GRACE_S
            loading = self._loading > 0
            busy = self._has_active_jobs()
            step = min(SHORT_GRACE_S, total - waited)
            before = self._wall()
            await self._sleep(step)
            if self.clients or self.connections != seen:
                return
            waited += step
            if long and self._wall() - before > step + _JUMP_S:
                waited = max(min(waited, total - WAKE_GRACE_S), 0.0)
            loading = loading or self._loading > 0  # asked for during the wait
            self._loading = max(self._loading - step, 0.0)
            if loading or busy or self._has_active_jobs():
                waited = max(min(waited, total - SHORT_GRACE_S), 0.0)
                continue
            if waited >= total - 1e-6:
                idle = f"no tab for {self.idle_s / 3600:g} hours"
                self._say(f"[qz] stopping: {idle if long else 'the last tab was closed'}")
                self._exit(0)
                return
