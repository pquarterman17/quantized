"""The ``qz --desktop`` window's side of the desktop bridge.

The page reaches ``DesktopApi`` over the same ``/api/desktop`` routes as in the
installed app; this module supplies what the Rust shell supplies there: the
window the native dialogs come from, and the unsaved-changes guard on close.
No ``js_api`` is exposed to the page.

**Dialog threads.** The routes call ``window.create_file_dialog`` on a plain
worker thread (``routes/_desktop_bridge.run_dialog``), which is the kind of
thread pywebview's own ``js_api`` calls used. pywebview's GTK, Cocoa and Qt
backends marshal to their UI thread from there; its WinForms backend shows the
dialog on the calling thread, as it did for ``js_api``. So the window object is
handed over unwrapped. No call here may run on the UI thread: pywebview's
``run_js`` and confirmation dialog block until that thread has served them.

**Close.** pywebview raises ``closing`` on the UI thread and cancels the close
when a handler returns False. :class:`CloseGuard` decides with
:mod:`quantized.desktop_close_guard` and does the effects on other threads.
The page is told with a script dispatching a DOM event
(``frontend/src/lib/closeGuard.ts``). The script is constant but for the
request's number, an integer this module formats; nothing from the page or a
file is ever interpolated into evaluated script, and the page's answers arrive
over the bridge routes.
"""

from __future__ import annotations

import logging
import os
import secrets
import threading
import time
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from quantized import desktop_close_guard as rules
from quantized.auth import WINDOW_QUERY
from quantized.desktop_shell_server import BRIDGE_ENV

if TYPE_CHECKING:
    from quantized.desktop_bridge import DesktopApi

__all__ = [
    "CloseGuard",
    "allow_downloads",
    "attach_window",
    "bridge_wanted",
    "detach",
    "serve_bridge",
    "window_path",
]


def ask_script(seq: int) -> str:
    """The script that asks the page about close request ``seq``. The number is
    the only thing that varies, and it is formatted here as an integer."""
    detail = f"{{detail:{{seq:{int(seq)}}}}}"
    return f"window.dispatchEvent(new CustomEvent('qz:close-requested',{detail}))"


_TITLE = "Quantized"
_NOT_RESPONDING = "Quantized is not responding. Close anyway?"

_log = logging.getLogger(__name__)

Spawn = Callable[[Callable[[], None]], None]
Later = Callable[[float, Callable[[], None]], None]


def _spawn(fn: Callable[[], None]) -> None:
    threading.Thread(target=fn, name="qz-close", daemon=True).start()


def _later(seconds: float, fn: Callable[[], None]) -> None:
    timer = threading.Timer(seconds, fn)
    timer.daemon = True
    timer.start()


class CloseGuard:
    """One window's guard. ``close_guard`` / ``close_ack`` / ``close_decision``
    are what the ``/api/desktop/window/*`` routes call, as on a
    ``ShellWindow``."""

    def __init__(
        self,
        window: Any,
        *,
        spawn: Spawn = _spawn,
        later: Later = _later,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._window = window
        self._spawn = spawn
        self._later = later
        self._clock = clock
        self._lock = threading.Lock()  # _state, _requests, _sends, _asking
        self._state = rules.State()
        self._requests = 0  # close requests so far: the last number given out
        self._sends = rules.Sends()  # the requests on their way to the page
        self._asking = False  # the "not responding" question is on screen
        self._minimized = False

    def install(self) -> None:
        if not callable(getattr(self._window, "run_js", None)):  # pywebview < 5.4
            raise AttributeError("run_js")
        events = self._window.events
        events.closing += self.on_closing
        events.minimized += self._on_minimized
        events.restored += self._on_restored
        events.maximized += self._on_restored

    def on_closing(self) -> bool:
        """pywebview's ``closing`` handler (UI thread): False keeps the window."""
        with self._lock:  # numbered where it is fed, so numbers arrive in order
            self._requests += 1
            before = rules.held(self._state)
            self._state, action = rules.step(
                self._state, rules.CloseRequested(self._clock(), self._requests)
            )
            asked = self._state
            if action is rules.Action.ASK:
                self._sends.sending(asked.seq, before)
        if action is rules.Action.PROCEED:
            return True
        self._spawn(lambda: self._perform(action, asked))
        return False

    def close_guard(self, armed: bool) -> None:
        self._handle(rules.Guard(armed))

    def close_ack(self) -> None:
        self._handle(rules.Ack())

    def close_decision(self, close: bool, seq: int | None) -> None:
        self._handle(rules.Decision(close, seq))

    def _on_minimized(self) -> None:
        self._minimized = True

    def _on_restored(self) -> None:
        self._minimized = False

    def _feed(self, event: rules.Event) -> rules.Action:
        with self._lock:
            self._state, action = rules.step(self._state, event)
        return action

    def _handle(self, event: rules.Event) -> None:
        action = self._feed(event)
        if action is not rules.Action.NOTHING:
            self._spawn(lambda: self._perform(action))

    def _perform(self, action: rules.Action, asked: rules.State | None = None) -> None:
        if action is rules.Action.PROCEED:
            # Raises `closing` again, which the CLOSING state lets through.
            self._window.destroy()
        elif action is rules.Action.ASK and asked is not None:
            self._ask_page(asked)
        elif action is rules.Action.NOT_RESPONDING:
            self._ask_user()

    def _ask_page(self, asked: rules.State) -> None:
        deadline = asked.deadline

        def tick() -> None:
            # A timer can fire while a coarse clock still reads just short of
            # the deadline it was set for (Windows before Python 3.13).
            self._handle(rules.Tick(max(self._clock(), deadline or 0.0)))

        # The timer first: a hung page may never let run_js return.
        self._later(rules.ACK_TIMEOUT, tick)
        try:
            # The question must be visible. restore() only when minimized: on
            # Windows it would also un-maximize.
            if self._minimized:
                self._window.restore()
            self._window.show()
            # Numbers are given out in order but each is sent from its own
            # thread, so they can arrive out of order: the page drops an older one.
            self._window.run_js(ask_script(asked.seq))
        except Exception:  # the timer's question still lets the user close
            _log.exception("could not ask the page about closing")
            # The page never got this number: hold the one its question names.
            # One critical section: another failing send in between would be
            # sent back to this number after the ledger had dropped it.
            with self._lock:
                self._state, action = rules.step(self._state, self._sends.lost(asked.seq))
            if action is not rules.Action.NOTHING:
                self._spawn(lambda: self._perform(action))
        else:
            with self._lock:
                self._sends.arrived(asked.seq)

    def _ask_user(self) -> None:
        # One question at a time: an answer applies to whatever is pending then.
        with self._lock:
            if self._asking:
                return
            self._asking = True
        try:
            close = self._window.create_confirmation_dialog(_TITLE, _NOT_RESPONDING) is True
        except Exception:
            _log.exception("could not show the not-responding question")
            close = True  # never trap the user
        finally:
            with self._lock:
                self._asking = False
        self._handle(rules.Override(close))


def allow_downloads(webview: Any) -> None:
    """pywebview drops the page's downloads unless told otherwise, and the page
    saves and exports that way wherever there is no native dialog for it (with
    no bridge, Save too). Call before the window is created."""
    settings = getattr(webview, "settings", None)
    if settings is not None:
        settings["ALLOW_DOWNLOADS"] = True


def bridge_wanted(loopback: bool) -> bool:
    """Whether to attach a bridge. Not on a server other machines can reach,
    and not with the ``QZ_NATIVE_BRIDGE=0`` off switch. A refusal is printed
    with its reason: the window otherwise just behaves like a browser."""
    off = os.environ.get(BRIDGE_ENV, "").strip() == "0"
    if loopback and not off:
        return True
    reason = f"{BRIDGE_ENV}=0 is set" if off else "other machines can reach this server"
    print(
        f"[qz] {reason}; this window has no native file features "
        "(files open and save as in a browser)"
    )
    return False


def serve_bridge(app: Any, api: DesktopApi) -> DesktopApi:
    """Serve ``api`` to this process's own window only. The key is set first:
    the routes are never open to other clients of the server."""
    app.state.shell_window_key = secrets.token_urlsafe(32)
    app.state.desktop_bridge = api
    return api


def window_path(app: Any, path: str) -> str:
    """``path`` for the shell window's launch URL, naming it as that window.
    Unchanged when this process serves no bridge."""
    key = app.state.shell_window_key
    if key is None:
        return path
    target = path or "/"
    return f"{target}{'&' if '?' in target else '?'}{WINDOW_QUERY}={key}"


def attach_window(api: DesktopApi, window: Any) -> None:
    """Give the bridge its window, and guard that window's close. A pywebview
    without the needed events closes at once, as before."""
    api.attach(window)
    guard = CloseGuard(window)
    try:
        guard.install()
    except (AttributeError, TypeError):
        _log.warning("this pywebview cannot hold a close back; no unsaved-changes prompt")
        return
    api._close_guard = guard


def detach(app: Any, api: DesktopApi) -> None:
    """The window has gone: drop the bridge, then release its locks and consent.
    A project write still running is waited for: ending the process would cut
    the save, and the person asked for it."""
    app.state.desktop_bridge = None
    app.state.shell_window_key = None
    api._close_session(write_wait=None)
