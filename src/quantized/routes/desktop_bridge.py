"""The desktop bridge over HTTP: dialogs, path probes, project read/write and
project locks. Thin adapters over :class:`~quantized.desktop_bridge.DesktopApi`
— one ``POST /api/desktop/<method>`` per public method, returning its dict
unchanged. Pack Project is in ``desktop_pack.py``, the native clipboard in
``desktop_clipboard.py``.

Every route is POST: all loopback ports are same-site, so a cross-port no-CORS
GET would carry the cookie and no ``Origin``.

A dialog route takes only dialog options and consent is granted inside the
bridge, from what the dialog returned. No route accepts a path and grants it,
with one bounded exception: ``open_picked_project`` takes a path only when it
equals the project the Open dialog just answered with, and grants it once; a
later Open dialog or ``forget_picked_project`` drops it.
``grant_source_paths`` takes paths only as a request against the sources the
open project is eligible to read; page-written content cannot make a path
eligible that never was
(``desktop_consent_sources``). See docs/api_auth.md, "Desktop bridge over HTTP".
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from quantized.routes._desktop_bridge import (
    Bridge,
    BridgeBody,
    BridgeRoute,
    parse_args,
    read_text_part,
    run_dialog,
)

__all__ = ["EXCLUDED_METHODS", "PREFIX", "router"]

PREFIX = "/api/desktop"

# Every public ``DesktopApi`` method has a route named after it or an entry
# here (tests/test_desktop_bridge_routes.py enforces it).
EXCLUDED_METHODS: dict[str, str] = {
    "attach": "launcher wiring, not a page method",
}

router = APIRouter(prefix=PREFIX, tags=["desktop"], route_class=BridgeRoute)


class DirectoryBody(BridgeBody):
    directory: str = ""


class PickFilesBody(DirectoryBody):
    multiple: bool = True


class OpenProjectBody(DirectoryBody):
    append: bool = False
    data: bool = False  # Open…: also offer data files


class SaveDialogBody(DirectoryBody):
    suggested_name: str = ""


class FigureBody(BridgeBody):
    fmt: str = "pdf"
    name: str = ""
    graph: str = ""
    project_path: str = ""
    source_path: str = ""


class WriteFigureArgs(FigureBody):
    picked: bool = False


class PathBody(BridgeBody):
    path: str


class PathsBody(BridgeBody):
    paths: list[str]


class LockTokenBody(PathBody):
    token: str


class TakeoverBody(PathBody):
    expected_token: str


class WriteArgs(PathBody):
    lock_token: str = ""
    quick: bool = False


@router.post("/probe")
def probe(api: Bridge) -> dict[str, Any]:
    return api.probe()


# -- dialogs ------------------------------------------------------------------


@router.post("/pick_files")
async def pick_files(body: PickFilesBody, api: Bridge) -> dict[str, Any]:
    return await run_dialog(lambda: api.pick_files(body.directory, body.multiple))


@router.post("/pick_directory")
async def pick_directory(body: DirectoryBody, api: Bridge) -> dict[str, Any]:
    return await run_dialog(lambda: api.pick_directory(body.directory))


@router.post("/pick_relink_directory")
async def pick_relink_directory(body: DirectoryBody, api: Bridge) -> dict[str, Any]:
    return await run_dialog(lambda: api.pick_relink_directory(body.directory))


@router.post("/save_file_dialog")
async def save_file_dialog(body: SaveDialogBody, api: Bridge) -> dict[str, Any]:
    return await run_dialog(lambda: api.save_file_dialog(body.suggested_name, body.directory))


@router.post("/open_project_file", response_model=dict[str, Any])
async def open_project_file(body: OpenProjectBody, api: Bridge) -> JSONResponse:
    # Encoded on the dialog thread: a project can be ~200 MB.
    where, append, data = body.directory, body.append, body.data
    return await run_dialog(lambda: JSONResponse(api.open_project_file(where, append, data)))


@router.post("/open_picked_project", response_model=dict[str, Any])
def open_picked_project(body: PathBody, api: Bridge) -> JSONResponse:
    return JSONResponse(api.open_picked_project(body.path))


@router.post("/forget_picked_project")
def forget_picked_project(api: Bridge) -> dict[str, Any]:
    return api.forget_picked_project()


# -- figure export ------------------------------------------------------------


@router.post("/pick_figure_file")
async def pick_figure_file(body: FigureBody, api: Bridge) -> dict[str, Any]:
    return await run_dialog(
        lambda: api.pick_figure_file(
            body.fmt, body.name, body.graph, body.project_path, body.source_path
        )
    )


@router.post("/write_figure")
async def write_figure(
    args: Annotated[str, Form()], content: Annotated[UploadFile, File()], api: Bridge
) -> dict[str, Any]:
    """Multipart: ``args`` JSON (:class:`WriteFigureArgs`, no destination) and
    ``content``, the rendered figure's bytes."""
    parsed = parse_args(WriteFigureArgs, args)

    def work() -> dict[str, Any]:
        return api.write_figure(content.file.read(), **parsed.model_dump())

    return await run_in_threadpool(work)


# -- paths --------------------------------------------------------------------


@router.post("/revoke_relink_dir")
def revoke_relink_dir(api: Bridge) -> dict[str, Any]:
    return api.revoke_relink_dir()


@router.post("/path_status")
def path_status(body: PathBody, api: Bridge) -> dict[str, Any]:
    return api.path_status(body.path)


@router.post("/probe_source")
def probe_source(body: PathBody, api: Bridge) -> dict[str, Any]:
    return api.probe_source(body.path)


@router.post("/grant_source_paths")
def grant_source_paths(body: PathsBody, api: Bridge) -> dict[str, Any]:
    return api.grant_source_paths(body.paths)


# -- project read / write -----------------------------------------------------


@router.post("/read_project_file", response_model=dict[str, Any])
def read_project_file(body: PathBody, api: Bridge) -> JSONResponse:
    # Encoded here, on the worker thread, not on the event loop.
    return JSONResponse(api.read_project_file(body.path))


@router.post("/write_project_file")
async def write_project_file(
    args: Annotated[str, Form()], content: Annotated[UploadFile, File()], api: Bridge
) -> dict[str, Any]:
    """Multipart: ``args`` is ``{"path", "lock_token", "quick"}`` JSON, ``content`` the
    project file, so a large workspace is not JSON-escaped past the body cap."""
    parsed = parse_args(WriteArgs, args)
    text = await read_text_part(content)
    return await run_in_threadpool(
        api.write_project_file, parsed.path, text, parsed.lock_token, parsed.quick
    )


# -- project locks ------------------------------------------------------------


@router.post("/project_lock_acquire")
def project_lock_acquire(body: PathBody, api: Bridge) -> dict[str, Any]:
    return api.project_lock_acquire(body.path)


@router.post("/project_lock_read")
def project_lock_read(body: PathBody, api: Bridge) -> dict[str, Any]:
    return api.project_lock_read(body.path)


@router.post("/project_lock_refresh")
def project_lock_refresh(body: LockTokenBody, api: Bridge) -> dict[str, Any]:
    return api.project_lock_refresh(body.path, body.token)


@router.post("/project_lock_takeover")
def project_lock_takeover(body: TakeoverBody, api: Bridge) -> dict[str, Any]:
    return api.project_lock_takeover(body.path, body.expected_token)


@router.post("/project_lock_release")
def project_lock_release(body: LockTokenBody, api: Bridge) -> dict[str, Any]:
    return api.project_lock_release(body.path, body.token)
