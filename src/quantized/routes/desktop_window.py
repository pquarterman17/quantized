"""Window control over HTTP (``/api/desktop/window/*``): the page's half of the
unsaved-changes guard on the desktop window's close button.

Not ``DesktopApi`` methods: each forwards one notice to the shell's guard,
under the same gate as the other bridge routes: over the private pipe in the
installed app (``desktop_shell_channel``), in process for ``qz --desktop``
(``desktop_pywebview``). Nothing here can close the window by itself: the guard
honours a decision only while it is holding a close the user asked for, and
only one that names the newest request the shell sent
(src-tauri/src/close_guard.rs, desktop_close_guard.py). A decision without a
number is refused here (422) and tells the shell nothing. With no guard each
answers ``{"ok": false, "error": "no shell window", "supported": false}`` and
does nothing: ``supported`` tells the page this shell cannot hold a close back
(an old pywebview), which is not a failure to report.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from fastapi import APIRouter
from pydantic import Field

from quantized.desktop_bridge_exit import CloseControl
from quantized.desktop_shell_channel import ShellChannelError
from quantized.routes._desktop_bridge import Bridge, BridgeBody, BridgeRoute

__all__ = ["PREFIX", "router"]

PREFIX = "/api/desktop/window"

router = APIRouter(prefix=PREFIX, tags=["desktop"], route_class=BridgeRoute)


class CloseGuardBody(BridgeBody):
    armed: bool


class CloseDecisionBody(BridgeBody):
    close: bool
    # The ``detail.seq`` of the ``qz:close-requested`` event being answered.
    seq: int = Field(ge=1)


def _tell(api: Bridge, send: Callable[[CloseControl], None]) -> dict[str, Any]:
    window = api._close_control()
    if window is None:
        return {"ok": False, "error": "no shell window", "supported": False}
    try:
        send(window)
    except ShellChannelError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


# Each route is named after the ``ShellWindow`` method it calls
# (tests/test_desktop_bridge_routes.py enforces it). Sync: the pipe write runs
# on a worker thread.


@router.post("/close_guard")
def close_guard(body: CloseGuardBody, api: Bridge) -> dict[str, Any]:
    return _tell(api, lambda window: window.close_guard(body.armed))


@router.post("/close_ack")
def close_ack(api: Bridge) -> dict[str, Any]:
    return _tell(api, lambda window: window.close_ack())


@router.post("/close_decision")
def close_decision(body: CloseDecisionBody, api: Bridge) -> dict[str, Any]:
    return _tell(api, lambda window: window.close_decision(body.close, body.seq))
