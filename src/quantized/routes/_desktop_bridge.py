"""Shared plumbing for the desktop-bridge routes (``routes/desktop_bridge.py``,
``routes/desktop_pack.py``): the gate, the one-dialog-at-a-time runner and the
multipart body helpers.

The routes exist in every server but answer 404 unless a
:class:`~quantized.desktop_bridge.DesktopApi` is at ``app.state.desktop_bridge``
(``--shell-channel stdio`` and
``qz --desktop`` put one there). On top of the general Host,
Origin and token guard (``web_guard``), a bridge request must carry an
``Origin`` naming this server itself (``security.is_own_origin``). See
docs/api_auth.md, "Desktop bridge over HTTP".
"""

from __future__ import annotations

import asyncio
import threading
from collections.abc import Callable, Coroutine
from typing import TYPE_CHECKING, Annotated, Any, TypeVar

from fastapi import Depends, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, ValidationError
from starlette.responses import Response

from quantized.security import is_own_origin
from quantized.web_guard import in_shell_window

if TYPE_CHECKING:
    from quantized.desktop_bridge import DesktopApi

__all__ = [
    "Bridge",
    "BridgeBody",
    "BridgeRoute",
    "parse_args",
    "read_text_part",
    "require_bridge",
    "run_dialog",
]

_T = TypeVar("_T")
_M = TypeVar("_M", bound="BridgeBody")

# One native dialog at a time, for the whole process. Released only by the
# dialog's own thread, when the dialog really has closed.
_dialog_lock = threading.Lock()


def require_bridge(request: Request) -> DesktopApi:
    """The attached bridge; 404 without one, 403 unless the request's
    ``Origin`` is present and is this server's own and, where the bridge belongs
    to one window, the request comes from it."""
    api: DesktopApi | None = request.app.state.desktop_bridge
    if api is None:
        raise HTTPException(status_code=404, detail="Not Found")
    server = request.scope.get("server")
    if not is_own_origin(
        request.headers.get("origin"),
        host_header=request.headers.get("host"),
        scheme=request.url.scheme,
        server_port=server[1] if server else None,
    ):
        raise HTTPException(status_code=403, detail="desktop bridge: origin not allowed")
    if not in_shell_window(request):
        raise HTTPException(status_code=403, detail="desktop bridge: not the shell's window")
    return api


Bridge = Annotated["DesktopApi", Depends(require_bridge)]


class BridgeRoute(APIRoute):
    """Runs :func:`require_bridge` BEFORE the body is read, so a refused (or
    dormant) route never spools a multipart upload or parses JSON."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def gated(request: Request) -> Response:
            require_bridge(request)
            return await handler(request)

        return gated


class BridgeBody(BaseModel):
    """A bridge method's arguments: no coercion, no unknown keys."""

    model_config = ConfigDict(extra="forbid", strict=True)


async def run_dialog(fn: Callable[[], _T]) -> _T:
    """Run a bridge dialog method on its own thread and await it.

    A dialog stays up for as long as the user likes, so it must not sit on the
    event loop or on one of the shared worker threads. A second dialog while
    one is open is a 409. If the request goes away first, the dialog is still
    on screen: the lock stays held until it closes, and the result is dropped.
    """
    if not _dialog_lock.acquire(blocking=False):
        raise HTTPException(
            status_code=409,
            detail="another file dialog is already open - finish or cancel it first",
        )
    loop = asyncio.get_running_loop()
    future: asyncio.Future[_T] = loop.create_future()

    def settle(result: _T | None, error: Exception | None) -> None:
        if future.done():  # the request was cancelled
            return
        if error is not None:
            future.set_exception(error)
        else:
            future.set_result(result)  # type: ignore[arg-type]

    def work() -> None:
        result: _T | None = None
        error: Exception | None = None
        try:
            result = fn()
        except Exception as exc:  # noqa: BLE001 - re-raised in the request
            error = exc
        finally:
            _dialog_lock.release()
        try:
            loop.call_soon_threadsafe(settle, result, error)
        except RuntimeError:  # the event loop has already closed
            pass

    try:
        threading.Thread(target=work, name="qz-dialog", daemon=True).start()
    except RuntimeError:
        _dialog_lock.release()
        raise
    return await future


def parse_args(model: type[_M], raw: str) -> _M:
    """Validate a multipart ``args`` JSON part; the usual 422 on failure."""
    try:
        return model.model_validate_json(raw)
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from exc


async def read_text_part(part: UploadFile) -> str:
    """A multipart file part as text, byte-for-byte (strict UTF-8). The part is
    spooled to disk by Starlette, so only the bytes and the decoded string are
    ever in memory, and the bytes are dropped on return."""

    def decode() -> str:
        return part.file.read().decode("utf-8")

    try:
        return await run_in_threadpool(decode)
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=422, detail="content is not valid UTF-8") from exc
