"""Window control over HTTP (``/api/desktop/window/*``): the page's half of the
unsaved-changes guard on the installed app's close button.

Not ``DesktopApi`` methods: each forwards one notice to the shell over its
private pipe (``desktop_shell_channel``), under the same gate as the other
bridge routes. Nothing here can close the window by itself: the shell honours a
decision only while it is holding a close the user asked for
(src-tauri/src/close_guard.rs). Without a shell window (pywebview) each answers
``{"ok": false, "error": "no shell window"}`` and does nothing.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from fastapi import APIRouter

from quantized.desktop_shell_channel import ShellChannelError, ShellWindow
from quantized.routes._desktop_bridge import Bridge, BridgeBody, BridgeRoute

__all__ = ["PREFIX", "router"]

PREFIX = "/api/desktop/window"

router = APIRouter(prefix=PREFIX, tags=["desktop"], route_class=BridgeRoute)


class CloseGuardBody(BridgeBody):
    armed: bool


class CloseDecisionBody(BridgeBody):
    close: bool


def _tell(api: Bridge, send: Callable[[ShellWindow], None]) -> dict[str, Any]:
    window = api._shell_window()
    if window is None:
        return {"ok": False, "error": "no shell window"}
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
    return _tell(api, lambda window: window.close_decision(body.close))
