"""Desktop (``--desktop``, pywebview) and dev (``--dev``, Vite HMR) launch paths.

Adapted from fermiviewer ``server_launch.py`` + ``netprobe.py`` (shared
platform code — keep in sync). Split out of ``cli.py`` to respect the
500-line god-module ceiling; ``main()``/arg parsing stay in cli.py and only
its ``--dev`` / ``--desktop`` branches (plus the health-polled browser open
on the default path) reach into this module.

The probe helpers (``_health_ok``/``_bind``) are pure stdlib so importing
this module stays cheap — uvicorn/pywebview are imported inside the launch
functions that need them.
"""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

from quantized import dev_vite
from quantized.auth import (
    CHALLENGE_HEADER,
    DEV_BOOTSTRAP_PATH,
    ensure_launch_token,
    launch_url,
    server_proof,
    tokens_equal,
)

if TYPE_CHECKING:
    import socket as _socket
    from collections.abc import Callable

    from quantized.desktop_bridge import DesktopApi

__all__ = ["_open_when_healthy", "_resolve_port", "_run_desktop", "_run_dev", "check_bind_host"]

# Built SPA — same resolution as quantized.app._WEB_DIR / cli._WEB_DIR.
_WEB_DIR = Path(__file__).parent / "web"

# The Vite dev server's port under ``qz --dev``. The ONE source for the port
# Vite is told to bind (``--strictPort``: fail loudly rather than drift to
# 5174), the URL the browser opens, and the dev origin the API's Origin guard
# admits (exported as ``security.DEV_VITE_PORT_ENV``; BUG-030).
_VITE_PORT = 5173


def _frontend_dir() -> Path:
    """The repo-checkout ``frontend/`` (``--dev`` needs sources, not a build)."""
    return Path(__file__).resolve().parents[2] / "frontend"


def _health_ok(host: str, port: int, timeout: float = 0.4) -> bool:
    """True iff a *quantized* server answers /api/health — tells our own
    instance apart from a foreign app on the port, and gates the
    browser/window open on the server actually being up.

    ``status: ok`` alone is NOT identity: the sibling fermiviewer app answers
    the same default port with the same payload shape, and adopting it points
    a Quantized window at the wrong app (owner report 2026-08-05 — the
    "Open a microscopy dataset" opening screen). Require the health body to
    name this app; a server too old to carry ``app`` reads as foreign, which
    fails safe (we spawn our own instance / refuse, never render it)."""
    import json
    import urllib.request

    try:
        with urllib.request.urlopen(
            f"http://{host}:{port}/api/health", timeout=timeout
        ) as r:
            if r.status != 200:
                return False
            data = json.loads(r.read())
            return bool(
                isinstance(data, dict)
                and data.get("status") == "ok"
                and data.get("app") == "quantized"
            )
    except Exception:
        return False


def _proves_token(host: str, port: int, token: str, timeout: float = 1.0) -> bool:
    """True iff the server on ``host:port`` is a quantized server that shows,
    without being sent it, that it holds ``token``. Nothing secret goes out:
    a random nonce is sent and the HMAC answer is checked. Required before the
    token is sent to a server this process is not itself holding the port for
    (docs/api_auth.md)."""
    import http.client
    import json
    import secrets

    conn = http.client.HTTPConnection(host, port, timeout=timeout)
    try:
        conn.connect()
        address = conn.sock.getpeername()[0]
        nonce = secrets.token_urlsafe(24)
        conn.request("GET", "/api/health", headers={CHALLENGE_HEADER: nonce})
        response = conn.getresponse()
        if response.status != 200:
            return False
        data = json.loads(response.read(4096))
        expected = server_proof(token, address, port, nonce)
        return bool(
            expected
            and data.get("app") == "quantized"
            and tokens_equal(data.get("proof"), expected)
        )
    except Exception:
        return False
    finally:
        conn.close()


def _foreign_listener(host: str, port: int, token: str) -> str | None:
    """For an explicit ``--port`` in browser mode: the error to show when
    something already listens there that cannot prove it holds ``token``
    (the launch link must then not even be printed), else ``None``."""
    import socket

    try:
        socket.create_connection((host, port), timeout=0.4).close()
    except OSError:
        return None  # nothing listening
    if _proves_token(host, port, token):
        return None
    return (
        f"port {port} is already in use by a server that was not started with "
        "this launch's token; close it or choose another --port"
    )


def check_bind_host(host: str, *, allow_remote: bool) -> str | None:
    """Fail closed on a bind host that reaches beyond this machine.

    Returns None when ``host`` is loopback (``localhost``, 127.0.0.0/8, ``::1``)
    or when the caller opted in with ``allow_remote``; otherwise the error
    message to show. A wildcard (``0.0.0.0``, ``::``, ``""``) or a LAN address
    exposes the API to every machine that can route to it (CodeQL
    py/bind-socket-all-network-interfaces, CWE-200), so it needs the explicit
    ``--allow-remote`` opt-in (provisional, owner to confirm)."""
    import ipaddress

    if allow_remote:
        return None
    name = host.strip().strip("[]").lower()
    if name == "localhost":
        return None
    try:
        if ipaddress.ip_address(name).is_loopback:
            return None
    except ValueError:
        pass  # a hostname other than localhost may resolve anywhere: refuse
    return (
        f"--host {host!r} would accept connections from other machines; "
        "pass --allow-remote as well if that is intended (the per-launch API "
        "token still guards every request), or use the default 127.0.0.1"
    )


def _bind(host: str, port: int) -> _socket.socket | None:
    """Bind + listen on host:port, returning the live socket, or None if the
    port is taken. Binding up front turns a busy port into a value we can
    branch on (reuse a healthy sibling, refuse a foreign app) instead of an
    'address already in use' traceback; the socket is handed to
    ``Server.run(sockets=[...])``, closing the check->bind race."""
    import os
    import socket

    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        # SO_REUSEADDR everywhere EXCEPT Windows, where it acts like
        # SO_REUSEPORT and would let us bind a port a foreign server owns.
        if os.name != "nt":
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind((host, port))
        s.listen()
        return s
    except OSError:
        s.close()
        return None


def _resolve_port(host: str, port: int, *, explicit: bool) -> int:
    """Return the port to actually bind: ``port`` unchanged if it's free (or
    if the caller passed ``--port`` explicitly — an explicit port that's busy
    still errors the same way it does today, via the caller's own bind /
    ``uvicorn.run``). Otherwise (default port, busy — the main app is often
    already running on 8000, MAIN_PLAN #22) probe for a free OS-assigned
    ephemeral port and return that instead, printing a note so the user
    knows where the server actually came up.

    Skips the bind probe entirely when ``explicit`` is set, so passing an
    explicit ``--port`` never touches a socket here.
    """
    if explicit:
        return port

    sock = _bind(host, port)
    if sock is not None:
        sock.close()
        return port

    import socket

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as free:
        free.bind((host, 0))
        fallback = int(free.getsockname()[1])
    print(
        f"[qz] port {port} is busy - using {fallback} instead "
        "(preferences come from the server's prefs file; this browser origin's "
        "autosave and recent lists start empty. An earlier qz with no tab open "
        "may still hold the port: stop it and relaunch to get them back.)"
    )
    return fallback


def _open_dev_ui(vite: Any, url: str, port: int) -> None:
    """Print and open the dev link once OUR Vite holds its port and the API on
    ``port`` proves it holds this launch's token. The probe goes to 127.0.0.1,
    where Vite's proxy will send the link (vite.config.ts)."""
    token = ensure_launch_token()

    def _api_ready() -> bool:
        return _proves_token("127.0.0.1", port, token)

    dev_vite.open_when_vite_ready(vite, url, _VITE_PORT, api_ready=_api_ready)


def _open_when_healthy(url: str, host: str, port: int, timeout: float = 30.0) -> None:
    """Open the browser only once the server answers — a fixed delay races a
    cold numpy/scipy/matplotlib import and shows 'can't reach this page'.
    Polls /api/health in a daemon thread. ``url`` carries the token, so it is
    opened only when the answering server proves it holds that token: if our
    own uvicorn failed to bind, whoever owns the port gets nothing. After the
    timeout nothing is opened."""
    import webbrowser

    token = ensure_launch_token()

    def _wait_then_open() -> None:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if _proves_token(host, port, token):
                webbrowser.open(url)
                return
            time.sleep(0.25)
        print(
            f"[qz] the server on port {port} did not answer as this launch; no browser "
            "opened. Use the printed link once it is running."
        )

    threading.Thread(target=_wait_then_open, daemon=True).start()


def _webview_start_kwargs(start: Callable[..., object], storage_dir: Path) -> dict[str, object]:
    """Keyword arguments that make pywebview keep the window's browser storage.

    pywebview 4+ starts in ``private_mode=True`` with no ``storage_path``, so
    the window's ``localStorage`` (prefs cache, autosave, recents) is thrown
    away at every exit (PREFS_AUDIT P0-1, owner decision 2026-11-25). Pass a
    per-user ``storage_path`` under the config dir and ``private_mode=False``,
    but only the ones this pywebview's ``start`` accepts: an older pywebview
    without them starts exactly as before rather than raising TypeError.
    """
    import inspect

    try:
        params = inspect.signature(start).parameters
    except (TypeError, ValueError):
        return {}
    takes_any = any(p.kind is inspect.Parameter.VAR_KEYWORD for p in params.values())
    kwargs: dict[str, object] = {}
    if takes_any or "private_mode" in params:
        kwargs["private_mode"] = False
    if takes_any or "storage_path" in params:
        kwargs["storage_path"] = str(storage_dir)
    return kwargs


_WEBVIEW_HINT = (
    "--desktop needs pywebview: pip install quantized-lab[desktop]\n"
    "On Linux it also needs a native GUI backend (PyGObject + WebKitGTK, "
    "e.g. `sudo apt install python3-gi gir1.2-webkit2-4.1`, or PyQt5/PySide2)."
)


def _run_desktop(
    host: str,
    port: int,
    *,
    title: str = "Quantized",
    width: int = 1440,
    height: int = 920,
    path: str = "",
) -> None:
    """Native window: uvicorn in a thread, pywebview on top — pure Python, no
    Rust toolchain (the Tauri shell in src-tauri/ is the packaged path).
    Closing the window stops the server.

    ``title``/``width``/``height``/``path`` let the ``--calc`` combo
    (MAIN_PLAN #22) open a smaller window titled "DiraCulator" at
    ``/?view=calc`` instead of the default full-app window; defaults are
    the plain ``qz --desktop`` window unchanged."""
    if not _WEB_DIR.is_dir():
        print(
            f"[qz] UI not built ({_WEB_DIR} missing). "
            "Run: cd frontend && npm run build  (or use the run launcher)."
        )
        return

    try:
        import webview
    except ImportError as e:
        print(f"[qz] {_WEBVIEW_HINT}\n(import error: {e})")
        return

    import uvicorn

    from quantized.app import app

    server: uvicorn.Server | None = None
    t: threading.Thread | None = None
    api: DesktopApi | None = None
    revoke_grants: Callable[[], None] | None = None
    try:
        # The native bridge and C1's exit revocation, both imported HERE --
        # main thread, before the server thread below starts serving --
        # rather than at their use sites after it: a
        # function-level import once requests are being served would race
        # request threads' first imports (BUG-032;
        # tests/test_heavy_import_guard.py's ALLOWLIST). Inside the try, so a
        # failing import prints the hint and goes through the cleanup below
        # rather than crashing the launcher.
        import quantized.desktop_pywebview as desktop_pywebview
        from quantized.desktop_bridge import DesktopApi
        from quantized.desktop_consent import clear_dir_grants
        from quantized.io.import_filters import config_dir

        revoke_grants = clear_dir_grants

        # Bind up front so a taken port is a clean branch, not a crashed
        # server thread: reuse our own healthy instance (point the window at
        # it), or refuse a foreign app instead of hanging 30 s on a dead
        # window.
        sock = _bind(host, port)
        if sock is None:
            if not _health_ok(host, port):
                print(f"[qz] port {port} is in use by another app - close it and retry")
                return
            # The window gets the token in its URL, so a server this process
            # did not start must prove it holds that token.
            if not _proves_token(host, port, app.state.api_token):
                print(
                    f"[qz] port {port} has a Quantized server from another launch; "
                    "close it, choose another --port, or launch both with the same "
                    "QZ_API_TOKEN"
                )
                return
            # The bridge is attached in the serving process, so there is none
            # to give this window: `bridge=0` keeps its page from using one.
            path = f"{path or '/'}{'&' if '?' in path else '?'}bridge=0"
            print(
                f"[qz] reusing the Quantized server on port {port}; this window has no "
                "native file features (files open and save as in a browser)"
            )
        else:
            # Before the server thread: the first page load must find the bridge.
            if desktop_pywebview.bridge_wanted(check_bind_host(host, allow_remote=False) is None):
                api = desktop_pywebview.serve_bridge(app, DesktopApi())
            server = uvicorn.Server(
                uvicorn.Config(
                    app, host=host, port=port, log_level="warning", timeout_graceful_shutdown=2
                )
            )
            s = sock  # bound socket handed to uvicorn — closes the bind race
            t = threading.Thread(target=lambda: server.run(sockets=[s]), daemon=True)
            t.start()

        # Wait for the server to answer before pointing the window at it,
        # else the webview shows a connection-refused page and never retries.
        deadline = time.monotonic() + 30.0
        while time.monotonic() < deadline and not _health_ok(host, port):
            time.sleep(0.25)

        desktop_pywebview.allow_downloads(webview)
        # The launch URL carries the API token; the index trades it for the
        # HttpOnly cookie the webview then sends with every /api call.
        win = webview.create_window(
            title,
            launch_url(
                f"http://{host}:{port}",
                app.state.api_token,
                desktop_pywebview.window_path(app, path),
            ),
            width=width,
            height=height,
            background_color="#121116",  # dark --surface-0 (oklch 0.16 0.008 280)
        )
        # The dialogs and the close guard are the window's (no js_api: the
        # page reaches the bridge over /api/desktop, as in the installed app).
        if api is not None:
            desktop_pywebview.attach_window(api, win)
        storage = config_dir() / "webview"
        storage.mkdir(parents=True, exist_ok=True)
        webview.start(**_webview_start_kwargs(webview.start, storage))
    except Exception as e:
        print(f"[qz] {_WEBVIEW_HINT}\n(error: {e})")
    finally:
        # C1: app exit revokes every relink directory grant (desktop_consent's
        # module doc's revocation list) — the window has just closed, so any
        # "Browse..." folder grant from this session's relink panel must not
        # persist past it (belt-and-braces: the grant is process-local memory
        # that dies with this process anyway, but the module's own contract
        # names app exit explicitly, so make it an actual call site rather
        # than an implicit consequence of the process ending).
        if revoke_grants is not None:
            revoke_grants()
        if server is not None:
            server.should_exit = True
        if t is not None:
            t.join(timeout=5)
        # After the server, so a request still being served cannot add a lock.
        if api is not None:
            desktop_pywebview.detach(app, api)


def _run_dev(host: str, port: int, *, calc: bool = False) -> None:
    """Vite dev server (HMR) + auto-reloading uvicorn in one terminal.

    ``calc`` (MAIN_PLAN #22, ``qz --calc --dev`` combo) opens the Vite dev
    URL at ``/?view=calc`` instead of the bare dev-server root, matching the
    ``/?view=calc`` URL the non-dev ``--calc`` path already opens."""
    import os
    import subprocess

    import uvicorn

    frontend = _frontend_dir()
    if not frontend.is_dir():
        print(f"[qz] --dev requires a source checkout; frontend/ not found at {frontend}")
        raise SystemExit(2)
    npm = "npm.cmd" if os.name == "nt" else "npm"
    # Tell the Vite proxy which backend port to target (vite.config.ts reads
    # QZ_BACKEND_PORT; review 2026-07-11: it was hardcoded to 8000, so
    # `qz --dev --port 9000` silently proxied /api to the WRONG server).
    env = dict(os.environ, QZ_BACKEND_PORT=str(port))
    # The launch link carries the token and points at the Vite port, so that
    # port must be ours (quantized.dev_vite): refuse when it is already held,
    # and release the link only on our own Vite child's ready line.
    if dev_vite.port_in_use(_VITE_PORT):
        print(
            f"[qz] port {_VITE_PORT} (the dev UI) is already in use; stop whatever "
            "holds it and run qz --dev again"
        )
        raise SystemExit(2)
    env.setdefault("FORCE_COLOR", "1")  # stdout is a pipe now; keep Vite's colours
    vite = subprocess.Popen(
        [npm, "run", "dev", "--", "--host", dev_vite.HOST,
         "--port", str(_VITE_PORT), "--strictPort"],
        cwd=frontend,
        env=env,
        stdout=subprocess.PIPE,
    )
    # The Vite server, not the API, serves the index here, so the browser
    # opens the dev-only bootstrap instead: Vite proxies it to the API, which
    # sets the token cookie on the Vite origin and redirects to "/". The
    # token is exported (ensure_launch_token) so the reloader keeps it.
    calc_query = "?view=calc" if calc else ""
    token = ensure_launch_token()
    bootstrap = launch_url(
        f"http://{dev_vite.HOST}:{_VITE_PORT}", token, DEV_BOOTSTRAP_PATH + calc_query
    )
    _open_dev_ui(vite, bootstrap, port)
    # BUG-030: admit the Vite origin in the API's Origin guard -- dev mode
    # only. Via os.environ because reload=True builds the app in a reloader
    # subprocess that inherits the environment, not our arguments.
    from quantized.security import DEV_VITE_PORT_ENV

    os.environ[DEV_VITE_PORT_ENV] = str(_VITE_PORT)
    try:
        uvicorn.run("quantized.app:app", host=host, port=port, reload=True)
    finally:
        # Windows: terminate() only kills the npm.cmd wrapper and orphans the
        # node/Vite child holding :5173 (review 2026-07-11) - kill the tree.
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/T", "/F", "/PID", str(vite.pid)],
                capture_output=True,
                check=False,
            )
        else:
            vite.terminate()
        try:
            vite.wait(timeout=10)
        except subprocess.TimeoutExpired:
            pass  # never mask the real exit path from inside finally
