"""Native "Copy figure" over HTTP: thin adapters over
:class:`~quantized.desktop_bridge_clipboard.DesktopClipboardBridge`, under the
same gate as ``desktop_bridge.py`` and one more: 404 unless this shell has a
native clipboard (``qz --desktop`` on Windows with ``QZ_WIN_CLIPBOARD=1``). The
installed app never does. The bridge checks the bytes (size, PNG header, safe
SVG) before it opens the clipboard.
"""

from __future__ import annotations

from collections.abc import Callable, Coroutine
from typing import Annotated, Any

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from starlette.responses import Response

from quantized.routes._desktop_bridge import (
    Bridge,
    BridgeRoute,
    read_text_part,
    require_bridge,
)
from quantized.routes.desktop_bridge import PREFIX

__all__ = ["router"]


class _ClipboardRoute(BridgeRoute):
    """Refuses before the body is read, like the bridge gate it extends."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def gated(request: Request) -> Response:
            if not require_bridge(request)._native_clipboard():
                raise HTTPException(status_code=404, detail="Not Found")
            return await handler(request)

        return gated


router = APIRouter(prefix=PREFIX, tags=["desktop"], route_class=_ClipboardRoute)


@router.post("/clipboard_probe")
def clipboard_probe(api: Bridge) -> dict[str, Any]:
    return api.clipboard_probe()


@router.post("/copy_figure_clipboard")
async def copy_figure_clipboard(
    png: Annotated[UploadFile, File()], svg: Annotated[UploadFile, File()], api: Bridge
) -> dict[str, Any]:
    """Multipart: ``png`` and ``svg`` are the renders, base64 (``svg`` may be
    empty). File parts, so a large figure is not capped as a form field."""
    png_b64 = await read_text_part(png)
    svg_b64 = await read_text_part(svg)
    return await run_in_threadpool(api.copy_figure_clipboard, png_b64, svg_b64)
