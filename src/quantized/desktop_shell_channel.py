"""The private pipe between the server and a native desktop shell.

The installed app's shell (Tauri) spawns this server as a sidecar with
``--shell-channel stdio``. The server needs the shell for two things: showing a
native file dialog, and holding the window open while the page asks about
unsaved changes. :class:`ShellWindow` offers the same
``create_file_dialog`` call the pywebview window does, so
:class:`~quantized.desktop_bridge.DesktopApi` and every consent line behind it
work unchanged (plans/TAURI_NATIVE_BRIDGE_PLAN.md). Only the process that
holds the other end of these anonymous pipes can answer a dialog: an HTTP
route may ask for one, but cannot supply its result.

Wire protocol
-------------
One JSON object per line (``\\n``-terminated), UTF-8, in both directions. The
server writes only requests and notices; its stdout carries nothing else.

Request, server -> shell (stdout)::

    {"id": 7, "op": "dialog",
     "kind": "open" | "save" | "folder",
     "title": "Open" | "Save As" | "Choose Folder",
     "directory": "<start directory, or empty>",
     "multiple": false,                  # true only ever for "open"
     "filename": "<suggested name, save only, else empty>",
     "filters": [{"name": "Data files", "extensions": ["csv", "dat", "*"]}]}

``extensions`` have no leading ``*.``; ``"*"`` means any file. ``filters`` is
empty for a folder dialog. ``id`` is unique for the life of the process.

Reply, shell -> server (stdin), one per request, in any order::

    {"id": 7, "paths": ["/abs/path", ...]}   # chosen; exactly one unless "multiple"
    {"id": 7, "paths": null}                 # cancelled ([] is accepted too)
    {"id": 7, "error": "<message>"}          # the dialog failed

Paths must be absolute and valid Unicode (a path the shell cannot represent
exactly is an ``error``, never a lossy string).

Notices, server -> shell (stdout): the page's close guard, forwarded by the
``/api/desktop/window/*`` routes. They carry no ``id`` and get no reply: they
are ordered on the one pipe, and the shell ignores one that does not fit its
state (src-tauri/src/close_guard.rs)::

    {"op": "close_guard", "armed": true}      # hold a close and ask the page
    {"op": "close_ack"}                       # the page received the question
    {"op": "close_decision", "close": false, "seq": 3}  # its answer to request 3

The shell asks by dispatching a ``qz:close-requested`` DOM event in the page,
not over this pipe. The event's ``detail.seq`` numbers the request, and a
decision is honoured only if its ``seq`` is the newest number the shell sent
(one without ``seq`` never is). End of file on the server's stdout disarms the guard.

Unsolicited, shell -> server::

    {"op": "shutdown"}

``shutdown`` or end of file on stdin ends the session. Lines that are not one
of the above are ignored.

Stdlib only: no web stack, no pywebview.
"""

from __future__ import annotations

import itertools
import json
import os
import re
import sys
import threading
from collections.abc import Callable, Mapping, Sequence
from typing import Any, BinaryIO

from quantized.desktop_bridge_common import (
    FOLDER_DIALOG_DEFAULT,
    OPEN_DIALOG_DEFAULT,
    SAVE_DIALOG_DEFAULT,
)

__all__ = ["ShellChannel", "ShellChannelError", "ShellWindow", "claim_stdio"]

# A reply naming thousands of long paths is still far below this.
MAX_LINE_BYTES = 8 * 1024 * 1024
_READ_CHUNK = 65536

# pywebview dialog constant -> (wire kind, window title).
_KINDS: dict[int, tuple[str, str]] = {
    OPEN_DIALOG_DEFAULT: ("open", "Open"),
    SAVE_DIALOG_DEFAULT: ("save", "Save As"),
    FOLDER_DIALOG_DEFAULT: ("folder", "Choose Folder"),
}
_FILE_TYPE = re.compile(r"^\s*(?P<name>[^()]+?)\s*\((?P<patterns>[^()]+)\)\s*$")


class ShellChannelError(RuntimeError):
    """The shell reported an error, or the channel can no longer answer."""


class _Pending:
    def __init__(self) -> None:
        self.done = threading.Event()
        self.reply: dict[str, Any] | None = None
        self.failure = ""


class ShellChannel:
    """Requests out, id-matched replies in, over a pair of binary streams.

    ``on_close(reason)`` runs once, on the reader thread (or the writing thread
    after a broken pipe), when the peer ends the session: ``"eof"``,
    ``"shutdown"`` or ``"error"``. Pending requests are failed first.
    :meth:`close` is the local side giving up and does not call it.
    """

    def __init__(
        self,
        reader: BinaryIO,
        writer: BinaryIO,
        *,
        on_close: Callable[[str], None] | None = None,
    ) -> None:
        self._reader = reader
        self._writer = writer
        self.on_close = on_close
        self.closed = threading.Event()
        self._lock = threading.Lock()  # _pending and the closed transition
        self._write_lock = threading.Lock()
        self._pending: dict[int, _Pending] = {}
        self._ids = itertools.count(1)
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        """Start the daemon reader thread (once)."""
        if self._thread is None:
            self._thread = threading.Thread(
                target=self._read_loop, name="qz-shell-channel", daemon=True
            )
            self._thread.start()

    def request(
        self, op: str, payload: Mapping[str, Any], timeout: float | None = None
    ) -> dict[str, Any]:
        """Send ``op`` and block until the matching reply. ``timeout=None``
        waits as long as the channel is open (a dialog may stay up for
        minutes). Raises :class:`ShellChannelError`."""
        pending = _Pending()
        with self._lock:
            if self.closed.is_set():
                raise ShellChannelError("shell channel is closed")
            request_id = next(self._ids)
            self._pending[request_id] = pending
        try:
            message = {**payload, "id": request_id, "op": op}
            self._write(json.dumps(message, ensure_ascii=False).encode("utf-8") + b"\n")
            if not pending.done.wait(timeout):
                raise ShellChannelError("the shell did not answer in time")
        finally:
            with self._lock:
                self._pending.pop(request_id, None)
        reply = pending.reply
        if reply is None:
            raise ShellChannelError(pending.failure)
        if reply.get("error") is not None:
            raise ShellChannelError(str(reply["error"]))
        return reply

    def notify(self, op: str, payload: Mapping[str, Any] | None = None) -> None:
        """Send a notice (no ``id``, no reply). Raises :class:`ShellChannelError`."""
        if self.closed.is_set():
            raise ShellChannelError("shell channel is closed")
        message = {"op": op, **(payload or {})}
        self._write(json.dumps(message).encode("utf-8") + b"\n")

    def close(self) -> None:
        self._finish("closed", notify=False)

    def _write(self, line: bytes) -> None:
        try:
            with self._write_lock:
                view = memoryview(line)
                while view:  # a raw pipe write may be partial
                    written = self._writer.write(view)
                    if not written:
                        raise OSError("the shell pipe accepted no bytes")
                    view = view[written:]
                self._writer.flush()
        except (OSError, ValueError) as exc:
            self._finish("error", notify=True)
            raise ShellChannelError("could not write to the shell") from exc

    def _read_loop(self) -> None:
        reason = "eof"
        buffer = bytearray()
        oversized = False
        # read1: a buffered stream's read(n) would wait for n bytes.
        read = getattr(self._reader, "read1", self._reader.read)
        try:
            while not self.closed.is_set():
                chunk = read(_READ_CHUNK)
                if not chunk:
                    break
                buffer += chunk
                while (end := buffer.find(b"\n")) >= 0:
                    line = bytes(buffer[:end])
                    del buffer[: end + 1]
                    if oversized:
                        oversized = False  # the tail of a discarded line
                    elif self._dispatch(line):
                        reason = "shutdown"
                        return
                if len(buffer) > MAX_LINE_BYTES:
                    buffer.clear()
                    oversized = True
        except (OSError, ValueError):
            reason = "error"
        finally:
            self._finish(reason, notify=True)

    def _dispatch(self, line: bytes) -> bool:
        """Handle one line; True means the shell asked to shut down."""
        try:
            message = json.loads(line.decode("utf-8"))
        except (ValueError, RecursionError):
            return False
        if not isinstance(message, dict):
            return False
        if "op" in message:
            return bool(message["op"] == "shutdown")
        request_id = message.get("id")
        if type(request_id) is not int or not ("paths" in message or "error" in message):
            return False
        with self._lock:
            pending = self._pending.pop(request_id, None)
        if pending is not None:
            pending.reply = message
            pending.done.set()
        return False

    def _finish(self, reason: str, *, notify: bool) -> None:
        with self._lock:
            if self.closed.is_set():
                return
            self.closed.set()
            waiting = list(self._pending.values())
            self._pending.clear()
        for pending in waiting:
            pending.failure = f"shell channel is closed ({reason})"
            pending.done.set()
        if notify and self.on_close is not None:
            self.on_close(reason)


def _parse_file_type(file_type: str) -> dict[str, Any]:
    """``"Name (*.a;*.b)"`` -> ``{"name": "Name", "extensions": ["a", "b"]}``."""
    match = _FILE_TYPE.match(file_type)
    patterns = match["patterns"].split(";") if match else []
    if not match or not all(p.startswith("*.") and len(p) > 2 for p in patterns):
        raise ValueError(f"{file_type} is not a valid file filter")
    return {"name": match["name"], "extensions": [p[2:] for p in patterns]}


def _is_unicode(text: str) -> bool:
    try:
        text.encode("utf-8")
    except UnicodeEncodeError:  # a surrogate-escaped (non-UTF-8) file name
        return False
    return True


class ShellWindow:
    """Stands where the pywebview window does in the desktop bridge.

    Same signature and returns as ``webview.Window.create_file_dialog``: a
    tuple of paths for every dialog kind, ``None`` on cancel. A failed dialog
    raises, which each bridge method already reports as ``{"error": ...}``.
    """

    def __init__(self, channel: ShellChannel) -> None:
        self._channel = channel

    def close_guard(self, armed: bool) -> None:
        self._channel.notify("close_guard", {"armed": armed})

    def close_ack(self) -> None:
        self._channel.notify("close_ack")

    def close_decision(self, close: bool, seq: int | None) -> None:
        payload: dict[str, Any] = {"close": close}
        if seq is not None:
            payload["seq"] = seq
        self._channel.notify("close_decision", payload)

    def create_file_dialog(
        self,
        dialog_type: int = OPEN_DIALOG_DEFAULT,
        directory: str = "",
        allow_multiple: bool = False,
        save_filename: str = "",
        file_types: Sequence[str] = (),
    ) -> tuple[str, ...] | None:
        if dialog_type not in _KINDS:
            raise ValueError(f"unknown dialog type {dialog_type!r}")
        kind, title = _KINDS[dialog_type]
        multiple = bool(allow_multiple) and kind == "open"
        # As pywebview: a start directory that does not exist is dropped.
        if not (directory and _is_unicode(directory) and os.path.exists(directory)):
            directory = ""
        reply = self._channel.request(
            "dialog",
            {
                "kind": kind,
                "title": title,
                "directory": directory,
                "multiple": multiple,
                "filename": save_filename if _is_unicode(save_filename) else "",
                "filters": [_parse_file_type(f) for f in file_types],
            },
        )
        if "paths" not in reply:
            raise ShellChannelError("malformed dialog reply")
        paths = reply["paths"]
        if paths is None or paths == []:
            return None
        # A relative path would resolve against this process's cwd and grant
        # consent for a file nobody chose, so the whole reply is refused.
        if not (
            isinstance(paths, list)
            and (multiple or len(paths) == 1)
            and all(isinstance(p, str) and _is_unicode(p) and os.path.isabs(p) for p in paths)
        ):
            raise ShellChannelError("malformed dialog reply")
        return tuple(paths)


def _private_fd(fd: int) -> int:
    """A non-inheritable duplicate of ``fd`` numbered 3 or higher (so a closed
    stderr can never be reused as the protocol pipe)."""
    spare: list[int] = []
    copy = os.dup(fd)
    while copy < 3:
        spare.append(copy)
        copy = os.dup(fd)
    for extra in spare:
        os.close(extra)
    os.set_inheritable(copy, False)
    return copy


def claim_stdio() -> tuple[BinaryIO, BinaryIO]:
    """Take stdin/stdout for the protocol and point fds 0 and 1 at devnull.

    Call before anything can print. Returns unbuffered private streams
    ``(reader, writer)``; ``print``, C extensions and child processes are left
    with devnull. stderr is untouched.
    """
    read_fd, write_fd = _private_fd(0), _private_fd(1)
    for target, flags in ((0, os.O_RDONLY), (1, os.O_WRONLY)):
        null = os.open(os.devnull, flags)
        if null != target:
            os.dup2(null, target)
            os.close(null)
    if sys.platform == "win32":
        import ctypes
        import msvcrt

        for fd in (read_fd, write_fd):
            msvcrt.setmode(fd, os.O_BINARY)  # no newline translation
        # The Win32 standard handles must follow the CRT descriptors, or
        # CreateProcess and native code still see the pipes.
        set_std_handle = ctypes.windll.kernel32.SetStdHandle
        set_std_handle.argtypes = [ctypes.c_ulong, ctypes.c_void_p]
        set_std_handle(ctypes.c_ulong(-10), msvcrt.get_osfhandle(0))
        set_std_handle(ctypes.c_ulong(-11), msvcrt.get_osfhandle(1))
    return os.fdopen(read_fd, "rb", buffering=0), os.fdopen(write_fd, "wb", buffering=0)
