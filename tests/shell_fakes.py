"""An in-memory desktop shell on the far end of a real ``ShellChannel``."""

from __future__ import annotations

import json
import os
import threading
from collections.abc import Callable
from typing import Any

from quantized.desktop_shell_channel import ShellChannel

Answer = Callable[[dict[str, Any]], "dict[str, Any] | None"]


class FakeShell:
    """``answer(request)`` returns the reply body (the id is filled in), or
    None to leave the request pending for the test to ``send`` itself. Notices
    (no id) are only recorded."""

    def __init__(self, answer: Answer | None = None) -> None:
        to_shell_r, to_shell_w = os.pipe()
        to_server_r, to_server_w = os.pipe()
        self.answer = answer
        self._seen = 0
        self.requests: list[dict[str, Any]] = []
        self.arrived = threading.Semaphore(0)
        self.notices: list[dict[str, Any]] = []
        self.noticed = threading.Semaphore(0)
        self.closes: list[str] = []
        self.ended = threading.Event()
        self._in = os.fdopen(to_shell_r, "rb")
        self._out = os.fdopen(to_server_w, "wb", buffering=0)
        self._writer = os.fdopen(to_shell_w, "wb", buffering=0)
        self.channel = ShellChannel(
            os.fdopen(to_server_r, "rb", buffering=0), self._writer, on_close=self._closed
        )
        self.channel.start()
        self._thread = threading.Thread(target=self._serve, daemon=True)
        self._thread.start()

    def _closed(self, reason: str) -> None:
        self.closes.append(reason)
        self.ended.set()

    def _serve(self) -> None:
        for line in self._in:
            request = json.loads(line)
            if "id" not in request:
                self.notices.append(request)
                self.noticed.release()
                continue
            self.requests.append(request)
            self.arrived.release()
            body = self.answer(request) if self.answer else None
            if body is not None:
                self.send({"id": request["id"], **body})

    def wait_request(self) -> None:
        assert self.arrived.acquire(timeout=10), "no request reached the shell"

    def wait_notice(self) -> dict[str, Any]:
        """The next notice from the server, in order."""
        assert self.noticed.acquire(timeout=10), "no notice reached the shell"
        self._seen += 1
        return self.notices[self._seen - 1]

    def send(self, message: dict[str, Any] | bytes) -> None:
        if not isinstance(message, bytes):
            message = json.dumps(message, ensure_ascii=False).encode("utf-8") + b"\n"
        view = memoryview(message)
        while view:
            view = view[self._out.write(view) :]

    def hang_up(self) -> None:
        self._out.close()

    def close(self) -> None:
        """EOF both ways, then release the pipe ends once the threads stop."""
        self.channel.close()
        if not self._out.closed:
            self._out.close()
        if self.channel._thread is not None:
            self.channel._thread.join(timeout=10)
        self._writer.close()
        self._thread.join(timeout=10)
        self._in.close()
        self.channel._reader.close()
