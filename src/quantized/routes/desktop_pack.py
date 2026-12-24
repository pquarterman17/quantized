"""Pack Project over HTTP: thin adapters over
:class:`~quantized.desktop_bridge_pack.DesktopPackBridge`, under the same gate
and rules as ``desktop_bridge.py``.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool

from quantized.routes._desktop_bridge import (
    Bridge,
    BridgeBody,
    BridgeRoute,
    parse_args,
    read_text_part,
    run_dialog,
)
from quantized.routes.desktop_bridge import PREFIX, DirectoryBody

__all__ = ["router"]

router = APIRouter(prefix=PREFIX, tags=["desktop"], route_class=BridgeRoute)


class PreviewArgs(BridgeBody):
    project_name: str
    destination_parent: str


class StartArgs(BridgeBody):
    token: str
    include_flagged: bool = False


@router.post("/pick_pack_destination")
async def pick_pack_destination(body: DirectoryBody, api: Bridge) -> dict[str, Any]:
    return await run_dialog(lambda: api.pick_pack_destination(body.directory))


@router.post("/pack_preview")
async def pack_preview(
    args: Annotated[str, Form()], content: Annotated[UploadFile, File()], api: Bridge
) -> dict[str, Any]:
    """Multipart: ``args`` is ``{"project_name", "destination_parent"}`` JSON,
    ``content`` the project. ``destination_parent`` grants nothing: the bridge
    refuses one the folder dialog did not return."""
    parsed = parse_args(PreviewArgs, args)
    text = await read_text_part(content)
    return await run_in_threadpool(
        api.pack_preview, text, parsed.project_name, parsed.destination_parent
    )


@router.post("/pack_start")
async def pack_start(
    args: Annotated[str, Form()], content: Annotated[UploadFile, File()], api: Bridge
) -> dict[str, Any]:
    """Multipart: ``args`` is ``{"token", "include_flagged"}`` JSON, ``content``
    the previewed project. The bridge refuses content or a token that does not
    match the stored preview."""
    parsed = parse_args(StartArgs, args)
    text = await read_text_part(content)
    return await run_in_threadpool(api.pack_start, parsed.token, text, parsed.include_flagged)


@router.post("/pack_status")
def pack_status(api: Bridge) -> dict[str, Any]:
    return api.pack_status()


@router.post("/pack_cancel")
def pack_cancel(api: Bridge) -> dict[str, Any]:
    return api.pack_cancel()


@router.post("/pack_reset")
def pack_reset(api: Bridge) -> dict[str, Any]:
    return api.pack_reset()
