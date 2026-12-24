"""Run the server as a desktop shell's sidecar (``--shell-channel stdio``).

Attaches :class:`~quantized.desktop_bridge.DesktopApi`, with dialogs answered
over :mod:`quantized.desktop_shell_channel`, to ``app.state.desktop_bridge``,
and ends the process when the shell goes away. The last part also stops a
sidecar being orphaned by a shell that crashed: the OS closes its pipes.

``QZ_NATIVE_BRIDGE=0`` is the off switch: no bridge is attached (every
``/api/desktop`` route answers 404 and the page is told of no shell), so the
installed app behaves like a browser tab. The pipe still ends the process.
"""

from __future__ import annotations

import os
import threading
from typing import BinaryIO

from quantized.desktop_shell_channel import ShellChannel, ShellWindow
from quantized.heavy_import import heavy_imports

__all__ = ["BRIDGE_ENV", "EXIT_GRACE_S", "run_shell_server"]

BRIDGE_ENV = "QZ_NATIVE_BRIDGE"

# Longest a shutdown may take (open requests, running jobs) before the process
# is ended regardless.
EXIT_GRACE_S = 5.0


def run_shell_server(reader: BinaryIO, writer: BinaryIO, *, host: str, port: int) -> None:
    """Serve until the shell sends ``shutdown`` or closes the pipe."""
    with heavy_imports("uvicorn", "quantized.app", "quantized.desktop_bridge"):
        import uvicorn

        from quantized.app import app
        from quantized.desktop_bridge import DesktopApi

    channel = ShellChannel(reader, writer)
    api = None
    if os.environ.get(BRIDGE_ENV, "").strip() != "0":
        api = DesktopApi(shell="tauri", window=ShellWindow(channel))
    app.state.desktop_bridge = api
    server = uvicorn.Server(
        uvicorn.Config(
            app, host=host, port=port, log_level="warning", timeout_graceful_shutdown=2
        )
    )

    def _stop(reason: str) -> None:
        # Job-pool threads are joined at interpreter exit, so a long fit would
        # otherwise keep an orphaned process alive.
        watchdog = threading.Timer(EXIT_GRACE_S, os._exit, args=(0,))
        watchdog.daemon = True
        watchdog.start()
        try:
            if api is not None:
                api._close_session()
        finally:
            server.should_exit = True

    channel.on_close = _stop
    # Started after the heavy imports: a thread blocked reading a pipe during a
    # DLL load can hang on Windows.
    channel.start()
    try:
        server.run()
    finally:
        # Again: a request still being served may have added a grant or lock.
        channel.close()
        if api is not None:
            api._close_session()
