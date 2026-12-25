"""Unit tests for the --dev / --desktop launch paths (all subprocess, uvicorn,
pywebview, and network effects are mocked — pywebview is not a CI dependency,
same discipline as the Origin COM extra)."""

from __future__ import annotations

import http.server
import json
import socket
import sys
import threading
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import pytest

from quantized import server_launch
from quantized.auth import CHALLENGE_HEADER, server_proof
from quantized.desktop_bridge import DesktopApi
from quantized.security import DEV_VITE_PORT_ENV


@pytest.fixture(autouse=True)
def _isolate_dev_origin_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """``_run_dev`` exports the Vite port into os.environ (BUG-030); record the
    variable so monkeypatch removes it afterwards and no later test in this
    worker builds an app that admits the dev origin."""
    monkeypatch.setenv(DEV_VITE_PORT_ENV, "")
    # _run_dev refuses when the Vite port is held; a developer's own dev
    # server must not decide these tests.
    monkeypatch.setattr(server_launch.dev_vite, "port_in_use", lambda port: False)


@pytest.fixture(autouse=True)
def _isolate_config_dir(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """``_run_desktop`` creates the webview storage dir under the config dir."""
    monkeypatch.setenv("QZ_CONFIG_DIR", str(tmp_path / "qzconfig"))


# ── probe helpers ────────────────────────────────────────────────────────────


TOKEN = "d" * 43


@pytest.fixture(autouse=True)
def _known_api_token(monkeypatch: pytest.MonkeyPatch) -> None:
    """The launch token the launcher exports (``QZ_API_TOKEN``), restored after."""
    monkeypatch.setenv("QZ_API_TOKEN", TOKEN)


def _app_token() -> str:
    """The token of the app ``_run_desktop`` serves (its window must carry it)."""
    from quantized.app import app

    return str(app.state.api_token)


def test_health_ok_false_when_nothing_listens() -> None:
    # Grab a port the OS considers free, close it, and probe it: connection
    # refused must read as "not healthy", not raise.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    assert server_launch._health_ok("127.0.0.1", port) is False


def _health_server(payload: dict[str, str]) -> tuple[http.server.ThreadingHTTPServer, int]:
    """Serve ``payload`` as JSON from every GET on an ephemeral local port."""
    body = json.dumps(payload).encode()

    class _Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802 - stdlib handler naming
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: Any) -> None:
            pass  # keep per-request lines out of the test output

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def test_health_ok_rejects_a_sibling_app_answering_status_ok() -> None:
    """The sibling fermiviewer serves the same {"status": "ok"} shape on the
    same default port; a probe keyed on status alone adopts it and points the
    Quantized window at the wrong app (owner report 2026-08-05 — the
    "Open a microscopy dataset" opening screen). Identity requires ``app``."""
    srv, port = _health_server({"status": "ok", "version": "1.2.0"})
    try:
        assert server_launch._health_ok("127.0.0.1", port) is False
    finally:
        srv.shutdown()


def test_health_ok_accepts_our_own_identified_server() -> None:
    srv, port = _health_server({"status": "ok", "app": "quantized", "version": "0.0"})
    try:
        assert server_launch._health_ok("127.0.0.1", port) is True
    finally:
        srv.shutdown()


def test_bind_returns_socket_then_none_when_taken() -> None:
    first = server_launch._bind("127.0.0.1", 0)
    assert first is not None
    port = first.getsockname()[1]
    try:
        assert server_launch._bind("127.0.0.1", port) is None
    finally:
        first.close()


# ── port fallback (MAIN_PLAN #22 — the main app is often already on 8000) ──


def test_resolve_port_returns_free_port_unchanged() -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    assert server_launch._resolve_port("127.0.0.1", port, explicit=False) == port


def test_resolve_port_falls_back_when_busy_and_not_explicit(
    capsys: pytest.CaptureFixture[str],
) -> None:
    occupied = server_launch._bind("127.0.0.1", 0)
    assert occupied is not None
    try:
        port = occupied.getsockname()[1]
        fallback = server_launch._resolve_port("127.0.0.1", port, explicit=False)
        assert fallback != port
        # The fallback must itself be bindable (it's a real free port, not
        # just a number that happened to differ).
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as check:
            check.bind(("127.0.0.1", fallback))
        assert f"port {port} is busy" in capsys.readouterr().out
    finally:
        occupied.close()


def test_resolve_port_explicit_busy_port_is_returned_unchanged() -> None:
    """An explicit --port that's busy must NOT fall back — the caller's own
    bind/uvicorn.run raises the usual 'address already in use' error, same
    as before this feature existed."""
    occupied = server_launch._bind("127.0.0.1", 0)
    assert occupied is not None
    try:
        port = occupied.getsockname()[1]
        assert server_launch._resolve_port("127.0.0.1", port, explicit=True) == port
    finally:
        occupied.close()


def test_resolve_port_explicit_skips_bind_probe(monkeypatch: pytest.MonkeyPatch) -> None:
    """explicit=True must not touch a socket at all (cheap, deterministic)."""

    def _boom(*a: object, **k: object) -> None:
        raise AssertionError("_bind should not be called when explicit=True")

    monkeypatch.setattr(server_launch, "_bind", _boom)
    assert server_launch._resolve_port("127.0.0.1", 12345, explicit=True) == 12345


def test_open_when_healthy_opens_once_server_answers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class _SyncThread:
        """Run the poll loop inline so the assertion isn't racing a thread."""

        def __init__(self, target: Any = None, daemon: bool = False) -> None:
            self._target = target

        def start(self) -> None:
            self._target()

    monkeypatch.setattr(server_launch.threading, "Thread", _SyncThread)
    monkeypatch.setattr(server_launch, "_proves_token", lambda *a, **k: True)
    with patch("webbrowser.open") as wb:
        server_launch._open_when_healthy("http://x", "127.0.0.1", 8000)
    wb.assert_called_once_with("http://x")


# ── --dev ────────────────────────────────────────────────────────────────────


def test_run_dev_requires_source_checkout(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path / "absent")
    with pytest.raises(SystemExit) as exc:
        server_launch._run_dev("127.0.0.1", 8000)
    assert exc.value.code == 2


def test_run_dev_spawns_vite_and_reloading_uvicorn(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    vite = MagicMock()
    vite.pid = 4242
    with (
        patch("subprocess.Popen", return_value=vite) as popen,
        patch("subprocess.run") as sprun,
        patch("uvicorn.run") as run,
        patch.object(server_launch, "_open_dev_ui"),
    ):
        server_launch._run_dev("127.0.0.1", 9001)
    argv = popen.call_args.args[0]
    # BUG-030: Vite binds exactly the port the Origin guard admits, and fails
    # loudly instead of drifting to another one when it is busy.
    assert argv[0].startswith("npm") and argv[1:] == [
        "run",
        "dev",
        "--",
        "--host",
        "127.0.0.1",
        "--port",
        str(server_launch._VITE_PORT),
        "--strictPort",
    ]
    assert popen.call_args.kwargs["cwd"] == tmp_path
    # The Vite proxy must learn the backend port (review 2026-07-11).
    assert popen.call_args.kwargs["env"]["QZ_BACKEND_PORT"] == "9001"
    kwargs = run.call_args.kwargs
    assert kwargs == {"host": "127.0.0.1", "port": 9001, "reload": True}
    # Cleanup must reach the PROCESS TREE: on Windows terminate() orphans the
    # node child, so the code taskkills /T; POSIX keeps plain terminate().
    import os as _os

    if _os.name == "nt":
        assert sprun.call_args.args[0][:3] == ["taskkill", "/T", "/F"]
        assert str(vite.pid) in sprun.call_args.args[0]
    else:
        vite.terminate.assert_called_once()
    vite.wait.assert_called_once()


def test_run_dev_exports_vite_origin_before_uvicorn_starts(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """BUG-030: ``reload=True`` builds the app in a reloader subprocess that
    inherits only the environment, so the Vite port must already be exported
    when uvicorn.run is entered -- that is what makes the Origin guard admit
    the dev origin in --dev and nowhere else."""
    import os

    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    seen: list[str | None] = []
    with (
        patch("subprocess.Popen", return_value=MagicMock(pid=4242)),
        patch("subprocess.run"),
        patch("uvicorn.run", side_effect=lambda *a, **k: seen.append(
            os.environ.get(DEV_VITE_PORT_ENV)
        )),
        patch.object(server_launch, "_open_dev_ui"),
    ):
        server_launch._run_dev("127.0.0.1", 9001)
    assert seen == [str(server_launch._VITE_PORT)]


def test_run_dev_default_opens_plain_dev_url(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Pins the unchanged (no --calc) URL so the calc-combo test below can't
    pass by accident (e.g. by always appending the suffix)."""
    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    vite = MagicMock()
    vite.pid = 4242
    with (
        patch("subprocess.Popen", return_value=vite),
        patch("subprocess.run"),
        patch("uvicorn.run"),
        patch.object(server_launch, "_open_dev_ui") as opener,
    ):
        server_launch._run_dev("127.0.0.1", 9001)
    # the dev-only bootstrap (proxied to the API) trades the token for the
    # cookie on the Vite origin, then redirects to the Vite-served index
    opener.assert_called_once_with(
        vite, f"http://127.0.0.1:5173/api/auth/bootstrap?token={TOKEN}", 9001
    )


def test_run_dev_calc_combo_opens_calc_url(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """`qz --calc --dev` (standalone-DiraCulator audit, 2026-08-02): the Vite
    dev URL must carry /?view=calc, matching the non-dev --calc path."""
    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    vite = MagicMock()
    vite.pid = 4242
    with (
        patch("subprocess.Popen", return_value=vite),
        patch("subprocess.run"),
        patch("uvicorn.run"),
        patch.object(server_launch, "_open_dev_ui") as opener,
    ):
        server_launch._run_dev("127.0.0.1", 9001, calc=True)
    opener.assert_called_once_with(
        vite, f"http://127.0.0.1:5173/api/auth/bootstrap?view=calc&token={TOKEN}", 9001
    )


def test_run_dev_stops_vite_when_uvicorn_dies(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    vite = MagicMock()
    vite.pid = 4242
    with (
        patch("subprocess.Popen", return_value=vite),
        patch("subprocess.run") as sprun,
        patch("uvicorn.run", side_effect=KeyboardInterrupt),
        patch.object(server_launch, "_open_dev_ui"),
        pytest.raises(KeyboardInterrupt),
    ):
        server_launch._run_dev("127.0.0.1", 8000)
    import os as _os

    if _os.name == "nt":
        assert sprun.called  # tree kill still runs on the interrupt path
    else:
        vite.terminate.assert_called_once()
    vite.wait.assert_called_once()


def test_run_dev_refuses_a_held_vite_port_before_spawning(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """The dev link carries the token and targets the Vite port: when that
    port is already held, nothing is spawned and no link is printed."""
    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    monkeypatch.setattr(server_launch.dev_vite, "port_in_use", lambda port: True)
    with (
        patch("subprocess.Popen") as popen,
        patch("uvicorn.run") as run,
        pytest.raises(SystemExit) as exc,
    ):
        server_launch._run_dev("127.0.0.1", 9001)
    assert exc.value.code == 2
    popen.assert_not_called()
    run.assert_not_called()
    assert TOKEN not in capsys.readouterr().out


def test_run_dev_reads_vite_output_through_a_pipe(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The ready line can only be trusted if it comes from our own child."""
    import subprocess as _sp

    monkeypatch.setattr(server_launch, "_frontend_dir", lambda: tmp_path)
    with (
        patch("subprocess.Popen", return_value=MagicMock(pid=1)) as popen,
        patch("subprocess.run"),
        patch("uvicorn.run"),
        patch.object(server_launch, "_open_dev_ui"),
    ):
        server_launch._run_dev("127.0.0.1", 9001)
    assert popen.call_args.kwargs["stdout"] == _sp.PIPE


# ── --desktop ────────────────────────────────────────────────────────────────


def test_run_desktop_requires_built_ui(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path / "absent")
    server_launch._run_desktop("127.0.0.1", 8000)
    assert "npm run build" in capsys.readouterr().out


def test_run_desktop_hints_when_pywebview_missing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)  # "built" UI
    # A None entry in sys.modules makes `import webview` raise ImportError —
    # the guard must print the install hint and return without starting a
    # server; the port it had claimed is given back.
    monkeypatch.setitem(sys.modules, "webview", None)
    sock = MagicMock()
    monkeypatch.setattr(server_launch, "_bind", lambda *a: sock)
    server_launch._run_desktop("127.0.0.1", 8000)
    assert "quantized-lab[desktop]" in capsys.readouterr().out
    sock.close.assert_called_once()


def test_run_desktop_refuses_foreign_app_on_port(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    monkeypatch.setitem(sys.modules, "webview", MagicMock())
    monkeypatch.setattr(server_launch, "_bind", lambda *a: None)  # port taken
    monkeypatch.setattr(server_launch, "_health_ok", lambda *a, **k: False)  # not ours
    with pytest.raises(SystemExit) as stopped:
        server_launch._run_desktop("127.0.0.1", 8000, explicit_port=True)
    assert stopped.value.code == 2
    assert "port 8000 is in use. Choose" in capsys.readouterr().out


def _own_server(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> MagicMock:
    """Patches for ``_run_desktop`` serving its own (fake) uvicorn on a port
    that is free; returns the webview mock. Use inside ``patch("uvicorn.Server")``."""
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    webview = MagicMock()
    monkeypatch.setitem(sys.modules, "webview", webview)
    monkeypatch.setattr(server_launch, "_bind", lambda *a: MagicMock())
    monkeypatch.setattr(server_launch, "_health_ok", lambda *a, **k: True)
    return webview


def test_an_explicit_port_that_is_taken_is_an_error_said_before_anything_slow(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A second ``qz --desktop --port N`` took about 40 s to say so (after the
    heavy imports), or opened a window on the first launch's server with no
    native bridge. Importing pywebview here would print its hint instead."""
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    monkeypatch.setitem(sys.modules, "webview", None)  # importing it fails loudly
    monkeypatch.setattr(server_launch, "_bind", lambda *a: None)  # taken
    monkeypatch.setattr(server_launch, "_health_ok", lambda *a, **k: True)  # by Quantized
    monkeypatch.setattr(server_launch, "_proves_token", lambda *a, **k: True)  # same token even
    with pytest.raises(SystemExit) as stopped:
        server_launch._run_desktop("127.0.0.1", 8000, explicit_port=True)
    assert stopped.value.code == 2
    out = capsys.readouterr().out
    assert "port 8000 is in use by another Quantized window" in out
    assert "leave --port out" in out
    assert "quantized-lab[desktop]" not in out
    assert out.count("\n") == 1  # one plain line


def test_a_taken_default_port_gets_its_own_server_and_bridge_on_a_free_port(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Never a window on the other launch's server: it had no native bridge, so
    its Save overwrote a project the first window held, it closed without
    asking, and it died with the first window."""
    from quantized.app import app

    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    webview = MagicMock()
    monkeypatch.setitem(sys.modules, "webview", webview)
    free = MagicMock()
    free.getsockname.return_value = ("127.0.0.1", 51234)
    asked: list[int] = []

    def bind(host: str, port: int) -> MagicMock | None:
        asked.append(port)
        return None if port == 8000 else free

    monkeypatch.setattr(server_launch, "_bind", bind)
    monkeypatch.setattr(server_launch, "_health_ok", lambda *a, **k: True)
    monkeypatch.setattr(server_launch, "_proves_token", lambda *a, **k: True)
    seen: list[object] = []
    webview.start.side_effect = lambda **_: seen.append(app.state.desktop_bridge)
    with patch("uvicorn.Server") as server, patch("uvicorn.Config") as config:
        server_launch._run_desktop("127.0.0.1", 8000)

    assert asked == [8000, 8001]
    assert config.call_args.kwargs["port"] == 51234
    assert server.return_value.run.call_args.kwargs == {"sockets": [free]}
    url = urlsplit(webview.create_window.call_args.args[1])
    assert url.netloc == "127.0.0.1:51234"
    assert "bridge" not in parse_qs(url.query)
    assert isinstance(seen[0], DesktopApi)  # its own native bridge
    out = capsys.readouterr().out
    assert "port 8000 is in use by another Quantized window - this window uses port 51234" in out
    assert "no native file features" not in out


def test_run_desktop_default_title_and_geometry_unchanged(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Plain `qz --desktop` (no title/width/height/path args) keeps the exact
    window it always has — the DiraCulator kwargs below must not perturb it."""
    webview = _own_server(monkeypatch, tmp_path)
    with patch("uvicorn.Server"):
        server_launch._run_desktop("127.0.0.1", 8000)
    (args, kwargs) = webview.create_window.call_args
    url = urlsplit(args[1])
    query = parse_qs(url.query)
    assert args[0] == "Quantized"
    assert (url.netloc, url.path) == ("127.0.0.1:8000", "/")
    assert query["token"] == [_app_token()] and set(query) == {"token", "window_key"}
    assert kwargs["width"] == 1440
    assert kwargs["height"] == 920
    assert kwargs["background_color"] == "#121116"
    assert "js_api" not in kwargs
    webview.start.assert_called_once()


def test_run_desktop_calc_combo_uses_diraculator_title_and_geometry(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """`qz --calc --desktop` (MAIN_PLAN #22): a small window titled
    "DiraCulator" pointed at /?view=calc, not the default 1440x920 window."""
    webview = _own_server(monkeypatch, tmp_path)
    with patch("uvicorn.Server"):
        server_launch._run_desktop(
            "127.0.0.1", 8000, title="DiraCulator", width=600, height=860, path="/?view=calc"
        )
    (args, kwargs) = webview.create_window.call_args
    url = urlsplit(args[1])
    query = parse_qs(url.query)
    assert args[0] == "DiraCulator"
    assert (url.netloc, url.path) == ("127.0.0.1:8000", "/")
    assert query["view"] == ["calc"] and query["token"] == [_app_token()]
    assert "bridge" not in query
    assert kwargs["width"] == 600
    assert kwargs["height"] == 860
    assert kwargs["background_color"] == "#121116"
    assert "js_api" not in kwargs
    webview.start.assert_called_once()


def test_run_desktop_revokes_relink_directory_grants_on_exit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """C1 app-exit revocation: closing the window (webview.start() returning,
    mocked here) must revoke every relink directory grant — RED-FIRST, the
    finally block had no such call before this slice."""
    from quantized import desktop_consent

    _own_server(monkeypatch, tmp_path)
    with patch.object(desktop_consent, "clear_dir_grants") as clear, patch("uvicorn.Server"):
        server_launch._run_desktop("127.0.0.1", 8000)
    clear.assert_called()


def test_run_desktop_bridge_import_failure_prints_hint_and_starts_nothing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """BUG-032: the desktop bridge is imported before the server thread starts,
    but still inside the launcher's try -- a failing import prints the hint
    and returns instead of crashing ``qz --desktop`` with a traceback."""
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    webview = MagicMock()
    monkeypatch.setitem(sys.modules, "webview", webview)
    monkeypatch.setitem(sys.modules, "quantized.desktop_bridge", None)  # import fails
    sock = MagicMock()
    monkeypatch.setattr(server_launch, "_bind", lambda *a: sock)
    with patch("uvicorn.Server") as server:
        server_launch._run_desktop("127.0.0.1", 8000)
    out = capsys.readouterr().out
    assert "quantized-lab[desktop]" in out and "desktop_bridge" in out
    # The port is claimed first now (a taken one is said at once), so "starts
    # nothing" is: no server, no window, and the port given back.
    server.assert_not_called()
    sock.close.assert_called_once()
    webview.create_window.assert_not_called()


def _run_owning_the_server(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, host: str = "127.0.0.1"
) -> tuple[MagicMock, dict[str, object]]:
    """``_run_desktop`` serving its own (fake) uvicorn; returns the webview mock
    and what was attached while the window was up."""
    from quantized.app import app

    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    webview = MagicMock()
    monkeypatch.setitem(sys.modules, "webview", webview)
    monkeypatch.setattr(server_launch, "_bind", lambda *a: MagicMock())
    monkeypatch.setattr(server_launch, "_health_ok", lambda *a, **k: True)
    seen: dict[str, object] = {}

    def _window_up(**_: object) -> None:
        seen["api"] = app.state.desktop_bridge
        seen["key"] = app.state.shell_window_key

    webview.start.side_effect = _window_up
    with patch("uvicorn.Server"):
        server_launch._run_desktop(host, 8000)
    return webview, seen


def test_run_desktop_attaches_a_bridge_and_passes_no_js_api(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    from quantized.app import app

    webview, seen = _run_owning_the_server(monkeypatch, tmp_path)
    api = seen["api"]
    assert isinstance(api, DesktopApi)
    # The window's URL names it as the shell's own; the key goes with the bridge.
    url = webview.create_window.call_args.args[1]
    query = parse_qs(urlsplit(url).query)
    assert query["window_key"] == [seen["key"]] and len(query["window_key"][0]) >= 32
    assert app.state.shell_window_key is None
    assert api.probe()["canPickFiles"] is True
    assert api.probe()["shell"] == "pywebview"
    assert "js_api" not in webview.create_window.call_args.kwargs
    webview.settings.__setitem__.assert_called_once_with("ALLOW_DOWNLOADS", True)
    assert app.state.desktop_bridge is None  # dropped when the window closed


@pytest.mark.parametrize(
    ("off", "host", "reason"),
    [("0", "127.0.0.1", "QZ_NATIVE_BRIDGE=0"), ("", "0.0.0.0", "other machines")],
)
def test_run_desktop_attaches_no_bridge_when_off_or_reachable_from_outside(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    off: str,
    host: str,
    reason: str,
) -> None:
    monkeypatch.setenv("QZ_NATIVE_BRIDGE", off)
    _, seen = _run_owning_the_server(monkeypatch, tmp_path, host)
    assert seen["api"] is None
    out = capsys.readouterr().out
    assert reason in out and "no native file features" in out


@pytest.mark.parametrize("host", ["127.0.0.1", "127.0.0.2", "localhost", "::1", "[::1]"])
def test_check_bind_host_accepts_loopback(host: str) -> None:
    assert server_launch.check_bind_host(host, allow_remote=False) is None


@pytest.mark.parametrize("host", ["0.0.0.0", "::", "", "192.0.2.10", "example.org"])
def test_check_bind_host_refuses_non_loopback_without_opt_in(host: str) -> None:
    msg = server_launch.check_bind_host(host, allow_remote=False)
    assert msg is not None and "--allow-remote" in msg
    assert server_launch.check_bind_host(host, allow_remote=True) is None


# ── the token never reaches a server that cannot prove it holds it ───────────


def _fake_quantized(
    token: str | None,
) -> tuple[http.server.ThreadingHTTPServer, int, list[str]]:
    """A responder claiming to be quantized; with ``token`` it answers the
    challenge. ``seen`` records every request line and header it received."""
    seen: list[str] = []

    class _Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            seen.append(f"{self.path} {self.headers}")
            body = {"status": "ok", "app": "quantized"}
            nonce = self.headers.get(CHALLENGE_HEADER)
            if token and nonce:
                address, port = self.server.server_address[:2]
                body["proof"] = str(server_proof(token, str(address), port, nonce))
            raw = json.dumps(body).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, format: str, *args: Any) -> None:
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1], seen


class _InlineThread:
    def __init__(self, target: Any = None, daemon: bool = False) -> None:
        self._target = target

    def start(self) -> None:
        self._target()


@pytest.mark.parametrize("their_token", [None, "e" * 43])
def test_foreign_responder_never_receives_the_token(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, their_token: str | None
) -> None:
    srv, port, seen = _fake_quantized(their_token)
    webview = MagicMock()
    monkeypatch.setattr(server_launch, "_WEB_DIR", tmp_path)
    monkeypatch.setitem(sys.modules, "webview", webview)
    monkeypatch.setattr(server_launch, "threading", SimpleNamespace(Thread=_InlineThread))
    try:
        with patch("webbrowser.open") as wb:
            server_launch._open_when_healthy(
                f"http://127.0.0.1:{port}/?token={TOKEN}", "127.0.0.1", port, timeout=0.1
            )
        wb.assert_not_called()
        with pytest.raises(SystemExit):
            server_launch._run_desktop("127.0.0.1", port, explicit_port=True)
        webview.create_window.assert_not_called()
        assert server_launch._foreign_listener("127.0.0.1", port, TOKEN) is not None
        assert seen and not any(TOKEN in line or _app_token() in line for line in seen)
    finally:
        srv.shutdown()
        srv.server_close()


def test_a_server_holding_the_same_token_is_accepted() -> None:
    srv, port, _seen = _fake_quantized(TOKEN)
    try:
        assert server_launch._proves_token("127.0.0.1", port, TOKEN) is True
        assert server_launch._foreign_listener("127.0.0.1", port, TOKEN) is None
    finally:
        srv.shutdown()
        srv.server_close()


def test_health_answers_the_challenge_for_its_own_address_only() -> None:
    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    nonce = "n" * 32
    body = client.get("/api/health", headers={CHALLENGE_HEADER: nonce}).json()
    assert body["proof"] == server_proof(_app_token(), "testserver", 80, nonce)
    assert body["proof"] != server_proof(_app_token(), "testserver", 81, nonce)
    assert "proof" not in client.get("/api/health").json()
    assert "proof" not in client.get("/api/health", headers={CHALLENGE_HEADER: "x"}).json()


def test_dev_link_is_gated_on_the_api_proving_the_token() -> None:
    """The gate probes 127.0.0.1 on the backend port, where Vite's proxy goes."""
    with (
        patch.object(server_launch.dev_vite, "open_when_vite_ready") as ready,
        patch.object(server_launch, "ensure_launch_token", return_value=TOKEN),
        patch.object(server_launch, "_proves_token", return_value=False) as proves,
    ):
        server_launch._open_dev_ui(MagicMock(), "url", 9001)
        assert ready.call_args.kwargs["api_ready"]() is False
    proves.assert_called_once_with("127.0.0.1", 9001, TOKEN)


def test_a_close_s_noise_is_quieted_hang_ups_at_launch_cancels_at_the_end(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """While the window is open a cancelled request is not normal."""
    webview = _own_server(monkeypatch, tmp_path)
    order: list[str] = []
    webview.start.side_effect = lambda **_: order.append("window")
    monkeypatch.setattr(
        server_launch.desktop_window_process, "quiet_cancelled", lambda: order.append("quiet")
    )
    monkeypatch.setattr(
        server_launch.desktop_window_process, "quiet_hangups", lambda: order.append("hangups")
    )
    with patch("uvicorn.Server"):
        server_launch._run_desktop("127.0.0.1", 8000)
    assert order == ["hangups", "window", "quiet"]
