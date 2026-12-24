"""``qz --dev``: prove the Vite port is OUR Vite before the token URL leaves.

The dev launch link carries the API token and points at the Vite port, not
the API port, so the API's own challenge (``auth.server_proof``) cannot vouch
for it: anything squatting on the Vite port could relay that challenge to the
real API. What can be trusted is our own child process: Vite is started with
``--host 127.0.0.1 --strictPort``, so it prints its ``Local:`` line only after
it has bound that exact address itself, and exits instead when someone else
holds it. The link names the same address, never ``localhost``, which a
browser may take to the other loopback family (docs/api_auth.md).
"""

from __future__ import annotations

import re
import socket
import sys
import threading
from collections.abc import Callable
from typing import IO, Protocol

__all__ = ["HOST", "is_ready_line", "open_when_vite_ready", "port_in_use"]

# The one address Vite is told to bind, the link names and the Origin guard
# admits (``security.dev_origins``).
HOST = "127.0.0.1"

_ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


class _Child(Protocol):
    stdout: IO[bytes] | None

    def poll(self) -> int | None: ...


def port_in_use(port: int, timeout: float = 0.4) -> bool:
    """True when anything accepts connections on ``port`` on this machine's
    loopback, IPv4 or IPv6."""
    for host in ("127.0.0.1", "::1"):
        try:
            socket.create_connection((host, port), timeout=timeout).close()
        except OSError:
            continue
        return True
    return False


def is_ready_line(line: str, port: int) -> bool:
    """Vite's ``➜  Local:   http://127.0.0.1:<port>/`` line (colour codes
    stripped), printed once it has bound ``HOST:port`` itself."""
    plain = _ANSI.sub("", line)
    pattern = rf"Local:\s+http://{re.escape(HOST)}:{port}(?:/|\s|$)"
    return re.search(pattern, plain) is not None


def _echo(raw: bytes) -> None:
    """Pass the child's output through unchanged (bytes: Vite prints glyphs a
    legacy Windows console encoding cannot round-trip as text)."""
    buffer = getattr(sys.stdout, "buffer", None)
    if buffer is not None:
        buffer.write(raw)
        buffer.flush()
    else:  # a replaced text-only stdout (tests, some IDE consoles)
        sys.stdout.write(raw.decode("utf-8", "replace"))
        sys.stdout.flush()


def _say(message: str) -> None:
    """``print`` that a closed or unencodable stdout cannot raise out of."""
    try:
        print(message, flush=True)
    except Exception:
        pass


def open_when_vite_ready(
    vite: _Child,
    url: str,
    port: int,
    *,
    opener: Callable[[str], object] | None = None,
) -> threading.Thread:
    """Echo ``vite``'s stdout and, on its ready line for ``port``, print and
    open ``url`` (which carries the token). If Vite exits first (its port was
    taken, or it crashed) nothing is printed or opened. Returns the daemon
    reader thread, which drains the pipe until it closes, whatever echoing or
    opening raises."""
    if opener is None:
        import webbrowser

        opener = webbrowser.open

    open_url = opener

    def _pump() -> None:
        stream = vite.stdout
        if stream is None:
            return
        opened = False
        echoing = True
        for raw in iter(stream.readline, b""):
            if echoing:
                try:
                    _echo(raw)
                except Exception:  # stop echoing, never stop draining
                    echoing = False
            if not opened and is_ready_line(raw.decode("utf-8", "replace"), port):
                opened = True
                _say(f"[qz] dev UI -> {url}")
                try:
                    open_url(url)
                except Exception:
                    _say("[qz] could not open a browser; use the link above")
        if not opened:
            _say(
                f"[qz] Vite stopped before it was serving port {port}; no link "
                "printed and no browser opened."
            )

    thread = threading.Thread(target=_pump, name="qz-vite-output", daemon=True)
    thread.start()
    return thread
