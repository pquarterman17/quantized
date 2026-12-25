"""One ``qz --desktop`` window, one process: the port it serves on, and a
prompt, quiet end when the window has closed.

Every desktop window is served by its own process, because only the serving
process has the native bridge (dialogs, real paths, project locks, the
unsaved-changes prompt). A window pointed at another launch's server had none
of that: its Save could overwrite a project the other window had locked, it
closed without asking, and it died with the other window. So a taken port is
never shared: a default port moves to a free one, an explicit ``--port`` is an
error, said before anything slow is imported.

Stdlib (and ``server_ports``) only, so the launcher can use it before the heavy imports.
"""

from __future__ import annotations

import asyncio
import atexit
import logging
import os
import sys
import threading
import time
from collections.abc import Callable
from typing import Any

from quantized.server_ports import FALLBACK_PORTS

__all__ = [
    "EXIT_GRACE_S",
    "claim_port",
    "end_process_soon",
    "quiet_cancelled",
    "quiet_hangups",
    "wait_for_jobs",
    "wait_while",
]

# How long the process may still take to end once its window has closed and
# its locks are given back, before it is ended regardless. Threads that were
# serving a request (a file on a share that no longer answers takes most of a
# minute) or running a job are otherwise waited for at interpreter exit.
EXIT_GRACE_S = 3.0

# How long a job the person asked to stop ("Close anyway") may still take to
# notice: a conversion finishes the file it is writing. A job nobody stopped is
# waited for however long it takes.
CANCELLED_WAIT_S = 30.0


def claim_port(
    host: str,
    port: int,
    *,
    explicit: bool,
    bind: Callable[[str, int], Any],
    quantized_there: Callable[[str, int], bool],
) -> tuple[Any, int] | None:
    """The listening socket and port for this window's own server.

    ``port`` when it is free. When it is taken: an ``explicit`` port is an
    error (``None`` after one plain line); otherwise a free port is taken
    (``FALLBACK_PORTS`` first) and one line says so. Never the other server.
    The holder is named only when it has proved who it is: a Quantized window
    still starting does not answer yet."""
    sock = bind(host, port)
    if sock is not None:
        return sock, port
    holder = " by another Quantized window" if quantized_there(host, port) else ""
    if explicit:
        print(
            f"[qz] port {port} is in use{holder}. Choose another --port, or leave "
            "--port out and this window takes a free one.",
            flush=True,
        )
        return None
    for candidate in (*FALLBACK_PORTS, 0):
        if candidate != port and (sock := bind(host, candidate)) is not None:
            break
    if sock is None:
        print(f"[qz] port {port} is in use{holder}, and no free port was found.", flush=True)
        return None
    taken = int(sock.getsockname()[1])
    print(
        f"[qz] port {port} is in use{holder} - this window uses port {taken} "
        "(with its own recent files and autosave)",
        flush=True,
    )
    return sock, taken


class _HangupFilter(logging.Filter):
    """Drops asyncio's report of a client that hung up. When the window closes,
    its connections are reset, and on Windows the event loop logs each one as
    an "Exception in callback" traceback. A closed window is not an error."""

    def filter(self, record: logging.LogRecord) -> bool:
        error = record.exc_info[1] if record.exc_info else None
        return not isinstance(error, (ConnectionResetError, ConnectionAbortedError))


_hangups = _HangupFilter()


def quiet_hangups() -> None:
    """Install the filter once on asyncio's logger."""
    logger = logging.getLogger("asyncio")
    if _hangups not in logger.filters:
        logger.addFilter(_hangups)


class _CancelledFilter(logging.Filter):
    """Drops uvicorn's report of the requests it cuts when the window has
    closed: the "Cancel N running task(s)" line and each cancelled request's
    CancelledError traceback. Every other error still shows."""

    def filter(self, record: logging.LogRecord) -> bool:
        error = record.exc_info[1] if record.exc_info else None
        if isinstance(error, asyncio.CancelledError):
            return False
        return "timeout graceful shutdown exceeded" not in str(record.msg)


_cancelled = _CancelledFilter()


def quiet_cancelled() -> None:
    """Install the filter on uvicorn's error logger. Call when the window has
    closed, not before: a cancelled request is only normal then."""
    logger = logging.getLogger("uvicorn.error")
    if _cancelled not in logger.filters:
        logger.addFilter(_cancelled)


def wait_while(busy: Callable[[], bool], *, sleep: Callable[[float], None] = time.sleep) -> None:
    """Block until ``busy()`` is false, however long that takes."""
    while busy():
        sleep(0.2)


def wait_for_jobs(
    store: Any,
    *,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Block while ``store`` (a ``JobStore``) runs a job nobody asked to stop,
    and up to ``CANCELLED_WAIT_S`` for the ones that were."""
    stopped_at: float | None = None
    while store.has_running():
        if store.has_uncancelled_running():
            stopped_at = None
        elif stopped_at is None:
            stopped_at = clock()
        elif clock() - stopped_at >= CANCELLED_WAIT_S:
            return
        sleep(0.2)


def end_process_soon(
    seconds: float = EXIT_GRACE_S,
    *,
    timer: Callable[..., Any] = threading.Timer,
    end: Callable[[int], Any] = os._exit,
) -> None:
    """End this process within ``seconds`` however long its threads would take.

    Call only as the program's last act, after the window has closed, the
    project writes have ended, the locks are released and no job is running:
    an ordinary exit follows, and this is the limit on it."""
    for stream in (sys.stdout, sys.stderr):
        try:
            if stream is not None:
                stream.flush()
        except (OSError, ValueError):
            pass
    # pywebview's .NET bridge unloads its runtime at exit, which took 9 to 12 s
    # and held the interpreter lock, so the timer below could not fire. Nothing
    # is left for it to do: the process ending frees the runtime.
    if (pythonnet := sys.modules.get("pythonnet")) is not None:
        atexit.unregister(pythonnet.unload)
    watchdog = timer(seconds, end, args=(0,))
    watchdog.daemon = True
    watchdog.start()
