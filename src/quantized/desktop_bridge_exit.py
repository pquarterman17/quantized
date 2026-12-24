"""End-of-session and window half of :mod:`quantized.desktop_bridge`'s ``DesktopApi``.

A mixin, like the dialog and pack halves. Its methods are underscore-prefixed
so pywebview does not expose them to the page.
"""

from __future__ import annotations

import time
from typing import TYPE_CHECKING, Any

from quantized import desktop_project_lock as lockmod
from quantized.desktop_consent import clear_consent
from quantized.desktop_shell_channel import ShellWindow

__all__ = ["DesktopExitBridge"]

_PACK_CANCEL_WAIT_S = 2.0


class DesktopExitBridge:
    """Mixin providing ``DesktopApi._close_session`` and ``_shell_window``."""

    _last_known_lock_record: dict[str, lockmod.LockRecord]  # set by DesktopApi
    _window: Any  # set by DesktopApi

    if TYPE_CHECKING:  # provided by DesktopPackBridge

        def pack_cancel(self) -> dict[str, Any]: ...

        def pack_status(self) -> dict[str, Any]: ...

    def _shell_window(self) -> ShellWindow | None:
        """The native shell's window, or None (pywebview), whose close the
        page cannot guard over the pipe."""
        return self._window if isinstance(self._window, ShellWindow) else None

    def _close_session(self) -> None:
        """Cancel a running pack, release every project lock this process
        won, and drop all consent. Idempotent; used when the shell goes away."""
        try:
            self.pack_cancel()
            deadline = time.monotonic() + _PACK_CANCEL_WAIT_S
            # Let the worker remove its staging directory before the exit.
            while self.pack_status()["phase"] == "cancelling" and time.monotonic() < deadline:
                time.sleep(0.05)
            for path, record in list(self._last_known_lock_record.items()):
                released, _ = lockmod.release(path, record.token)  # token-checked
                if released:
                    self._last_known_lock_record.pop(path, None)
        finally:
            clear_consent()
