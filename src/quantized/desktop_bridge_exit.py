"""End-of-session and window half of :mod:`quantized.desktop_bridge`'s ``DesktopApi``.

A mixin, like the dialog and pack halves. Its methods are underscore-prefixed:
they are not page methods and have no route.
"""

from __future__ import annotations

import threading
import time
from typing import TYPE_CHECKING, Any, Protocol

from quantized import desktop_file_identity as identity
from quantized import desktop_project_lock as lockmod
from quantized.desktop_consent import clear_consent, normalize_path
from quantized.desktop_shell_channel import ShellWindow

__all__ = ["CloseControl", "DesktopExitBridge"]

# Together within the shell's 5 s exit grace.
_PACK_CANCEL_WAIT_S = 2.0
_WRITE_WAIT_S = 2.5
# How long a lock release waits for a running write of that project. The page
# does not ask before its own write has answered; this covers another client.
_RELEASE_WRITE_WAIT_S = 30.0


class CloseControl(Protocol):
    """What the ``/api/desktop/window/*`` routes drive."""

    def close_guard(self, armed: bool) -> None: ...

    def close_ack(self) -> None: ...

    def close_decision(self, close: bool, seq: int | None) -> None: ...


class DesktopExitBridge:
    """Mixin providing ``DesktopApi._close_session`` and ``_close_control``."""

    _last_known_lock_record: dict[str, lockmod.LockRecord]  # set by DesktopApi
    _window: Any  # set by DesktopApi
    _writes = threading.Condition()  # guards `_writing` and `_writing_to`
    _writing = 0  # project writes running now
    _writing_to: dict[str, int]  # the same, by project path; set by DesktopApi
    _close_guard: CloseControl | None = None  # set by desktop_pywebview

    if TYPE_CHECKING:  # provided by DesktopPackBridge

        def pack_cancel(self) -> dict[str, Any]: ...

        def pack_status(self) -> dict[str, Any]: ...

        def _write_project_file(
            self, path: str, content: str, lock_token: str
        ) -> dict[str, Any]: ...

    def write_project_file(
        self, path: str, content: str, lock_token: str = "", quick: bool = False
    ) -> dict[str, Any]:
        """Write a project file (``DesktopApi._write_project_file``), counted so
        that closing can wait for it. It uses up any Save dialog answer for
        ``path``, however it ends. A ``quick`` save follows no dialog: an answer
        left by an abandoned Save As is dropped first."""
        target = normalize_path(path) or ""
        if quick:
            identity.dialog_unused(target)
        answer = identity.pending_answer(target)
        with self._writes:
            self._writing += 1
            self._writing_to[target] = self._writing_to.get(target, 0) + 1
        try:
            return self._write_project_file(path, content, lock_token)
        finally:
            identity.spend_answer(target, answer)
            with self._writes:
                self._writing -= 1
                left = self._writing_to.get(target, 1) - 1
                if left > 0:
                    self._writing_to[target] = left
                else:
                    self._writing_to.pop(target, None)
                self._writes.notify_all()

    def _no_write_running(self, path: str, seconds: float = _RELEASE_WRITE_WAIT_S) -> bool:
        """Wait until no write of the project at ``path`` is running. A
        project's lock is given up only after its running write has landed or
        failed: the write holds this lock's token, and with the lock gone it
        could only be refused. False if one is still running after ``seconds``."""
        target = normalize_path(path) or ""
        with self._writes:
            return self._writes.wait_for(lambda: not self._writing_to.get(target), seconds)

    def _close_control(self) -> CloseControl | None:
        """The guard on the shell's window: the pipe (installed app) or
        pywebview's own; None if this shell cannot hold a close back."""
        if isinstance(self._window, ShellWindow):
            return self._window
        return self._close_guard

    def _close_session(self, write_wait: float | None = _WRITE_WAIT_S) -> None:
        """Cancel a running pack, wait for a running save, release every project
        lock this process won, and drop all consent. Idempotent; used when the
        shell or window goes away. ``write_wait=None`` waits for a running save
        however long it takes (``qz --desktop``: nothing else ends the process).
        A save still running after a limited wait keeps its
        lock (which goes stale by itself) and its consent, so it can still land;
        both die with the process."""
        idle = True
        try:
            self.pack_cancel()
            deadline = time.monotonic() + _PACK_CANCEL_WAIT_S
            # Let the worker remove its staging directory before the exit.
            while self.pack_status()["phase"] == "cancelling" and time.monotonic() < deadline:
                time.sleep(0.05)
            with self._writes:  # no new write starts while the locks are given back
                idle = self._writes.wait_for(lambda: self._writing == 0, write_wait)
                if idle:
                    for path, record in list(self._last_known_lock_record.items()):
                        released, _ = lockmod.release(path, record.token)  # token-checked
                        if released:
                            self._last_known_lock_record.pop(path, None)
        finally:
            if idle:
                clear_consent()
