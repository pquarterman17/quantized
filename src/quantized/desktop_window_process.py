"""One ``qz --desktop`` window, one process: the port it serves on, and a
prompt, quiet end when the window has closed.

Every desktop window is served by its own process, because only the serving
process has the native bridge (dialogs, real paths, project locks, the
unsaved-changes prompt). A window pointed at another launch's server had none
of that: its Save could overwrite a project the other window had locked, it
closed without asking, and it died with the other window. So a taken port is
never shared: a default port moves to a free one, an explicit ``--port`` is an
error, said before anything slow is imported.

Stdlib only, so the launcher can use it before the heavy imports.
"""

from __future__ import annotations

import logging
import os
import sys
import threading
from collections.abc import Callable
from typing import Any

__all__ = ["EXIT_GRACE_S", "claim_port", "end_process_soon", "quiet_hangups"]

# How long the process may still take to end once its window has closed and
# its locks are given back, before it is ended regardless. Threads that were
# serving a request (a file on a share that no longer answers takes most of a
# minute) or running a job are otherwise waited for at interpreter exit.
EXIT_GRACE_S = 3.0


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
    error (``None`` after one plain line); otherwise a free port is taken and
    one line says so. Never the other server."""
    sock = bind(host, port)
    if sock is not None:
        return sock, port
    holder = "another Quantized window" if quantized_there(host, port) else "another program"
    if explicit:
        print(
            f"[qz] port {port} is in use by {holder}. Choose another --port, or leave "
            "--port out and this window takes a free one.",
            flush=True,
        )
        return None
    sock = bind(host, 0)
    if sock is None:
        print(f"[qz] port {port} is in use by {holder}, and no free port was found.", flush=True)
        return None
    taken = int(sock.getsockname()[1])
    print(
        f"[qz] port {port} is in use by {holder} - this window uses port {taken} "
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


def end_process_soon(
    seconds: float = EXIT_GRACE_S,
    *,
    timer: Callable[..., Any] = threading.Timer,
    end: Callable[[int], Any] = os._exit,
) -> None:
    """End this process within ``seconds`` however long its threads would take.

    Call only as the program's last act, after the window has closed and the
    project locks are released: an ordinary exit follows, and this is the limit
    on it. Anything still writing a project file is cut off; the write is a
    temp file plus a replace, so the file on disk stays whole."""
    for stream in (sys.stdout, sys.stderr):
        try:
            if stream is not None:
                stream.flush()
        except (OSError, ValueError):
            pass
    watchdog = timer(seconds, end, args=(0,))
    watchdog.daemon = True
    watchdog.start()
