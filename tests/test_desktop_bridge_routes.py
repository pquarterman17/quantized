"""The desktop bridge over HTTP (``/api/desktop/*``): dormant without a bridge,
own-Origin only, and no request body can grant consent."""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized import app as app_module
from quantized import desktop_consent as consent
from quantized.app import create_app
from quantized.auth import TOKEN_HEADER
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_shell_channel import ShellWindow
from quantized.routes import (
    _desktop_bridge,
    desktop_bridge,
    desktop_clipboard,
    desktop_pack,
    desktop_window,
    parsers,
)
from quantized.security import is_own_origin
from shell_fakes import FakeShell

TOKEN = "t" * 40
OWN = "http://testserver"
PREFIX = desktop_bridge.PREFIX
def _names(*routers: Any) -> list[str]:
    return sorted(
        route.path.removeprefix(PREFIX + "/") for router in routers for route in router.routes
    )


# Two surfaces: the ``DesktopApi`` file methods, and window control, which
# goes to the ``ShellWindow`` under ``window/``.
FILE_ROUTES = _names(desktop_bridge.router, desktop_pack.router, desktop_clipboard.router)
# Registered everywhere, served only by a shell with a native clipboard
# (tests/test_desktop_pywebview.py).
CLIPBOARD_ROUTES = _names(desktop_clipboard.router)
WINDOW_ROUTES = _names(desktop_window.router)
ROUTES = sorted(FILE_ROUTES + WINDOW_ROUTES)
DIALOGS = {
    "pick_files",
    "pick_directory",
    "pick_relink_directory",
    "save_file_dialog",
    "open_project_file",
    "pick_pack_destination",
    "pick_figure_file",
}
MULTIPART = {
    "write_project_file",
    "write_figure",
    "pack_preview",
    "pack_start",
    "copy_figure_clipboard",
}


class Desk:
    def __init__(self) -> None:
        self.picks: list[str] | None = None  # what the human "chooses"
        self.hold = False  # leave the dialog open
        self.shell = FakeShell(self._answer)
        self.api = DesktopApi(shell="tauri", window=ShellWindow(self.shell.channel))
        self.app = create_app(desktop_bridge=self.api, api_token=TOKEN)
        self.client = TestClient(self.app, headers={"origin": OWN})

    def _answer(self, request: dict[str, Any]) -> dict[str, Any] | None:
        return None if self.hold else {"paths": self.picks}

    def post(self, name: str, **kwargs: Any) -> Any:
        return self.client.post(f"{PREFIX}/{name}", **kwargs)

    def pick(self, name: str, *paths: Path, **body: Any) -> dict[str, Any]:
        self.picks = [str(p) for p in paths]
        response = self.post(name, json=body)
        self.picks = None
        assert response.status_code == 200, response.text
        return response.json()


@pytest.fixture(autouse=True)
def _no_consent() -> Iterator[None]:
    consent.clear_consent()
    yield
    consent.clear_consent()


@pytest.fixture
def desk() -> Iterator[Desk]:
    d = Desk()
    yield d
    d.shell.close()


def _stores() -> tuple[Any, ...]:
    return (
        dict(consent._granted),
        dict(consent._write_granted),
        dict(consent._dir_granted),
        dict(consent._write_dir_granted),
        set(consent._declared_sources),
    )


def _workspace(*sources: str) -> str:
    datasets = [{"source": {"kind": "path", "path": p}} for p in sources]
    return json.dumps({"format": "quantized-workspace", "version": 1, "datasets": datasets})


def _multipart(args: dict[str, Any], content: str | bytes) -> dict[str, Any]:
    data = content.encode() if isinstance(content, str) else content
    return {"data": {"args": json.dumps(args)}, "files": {"content": ("w.dwk", data)}}


def _request(name: str, path: str) -> dict[str, Any]:
    """A well-formed request naming ``path`` in every string argument."""
    if name == "write_project_file":
        return _multipart({"path": path, "lock_token": path}, _workspace(path))
    if name == "write_figure":
        args = {"fmt": "pdf", "name": path, "graph": path, "project_path": path}
        return _multipart({**args, "source_path": path, "picked": True}, b"%PDF-" + path.encode())
    if name == "pick_figure_file":
        args = {"fmt": "pdf", "name": path, "graph": path}
        return {"json": {**args, "project_path": path, "source_path": path}}
    if name == "copy_figure_clipboard":
        return {"files": {"png": ("f.png", path.encode()), "svg": ("f.svg", b"")}}
    if name == "pack_preview":
        args = {"project_name": "p", "destination_parent": path}
        return _multipart(args, _workspace(path))
    if name == "pack_start":
        return _multipart({"token": path, "include_flagged": True}, _workspace(path))
    bodies: dict[str, dict[str, Any]] = {
        "window/close_guard": {"armed": True},
        "window/close_decision": {"close": True, "seq": 1},
        "grant_source_paths": {"paths": [path]},
        "save_file_dialog": {"suggested_name": path, "directory": path},
        "project_lock_refresh": {"path": path, "token": path},
        "project_lock_release": {"path": path, "token": path},
        "project_lock_takeover": {"path": path, "expected_token": path},
    }
    if name in bodies:
        return {"json": bodies[name]}
    if name in DIALOGS:
        return {"json": {"directory": path}}
    reads = {"path_status", "probe_source", "read_project_file", "open_picked_project"}
    if name in reads or name.startswith("project_lock"):
        return {"json": {"path": path}}
    return {}  # no arguments


# -- coverage -----------------------------------------------------------------


def test_every_public_bridge_method_has_one_route_or_is_excluded() -> None:
    public = {
        name
        for name in dir(DesktopApi)
        if not name.startswith("_") and callable(getattr(DesktopApi, name))
    }
    assert len(ROUTES) == len(set(ROUTES))
    assert not set(FILE_ROUTES) & set(desktop_bridge.EXCLUDED_METHODS)
    assert public == set(FILE_ROUTES) | set(desktop_bridge.EXCLUDED_METHODS)


def test_every_shell_window_control_has_one_route() -> None:
    controls = {
        name
        for name in vars(ShellWindow)
        if not name.startswith("_") and name != "create_file_dialog"  # DesktopApi's seam
    }
    assert set(WINDOW_ROUTES) == {f"window/{name}" for name in controls}


# -- window control -----------------------------------------------------------


def test_window_routes_forward_one_notice_each(desk: Desk) -> None:
    ok = {"ok": True}
    assert desk.post("window/close_guard", json={"armed": True}).json() == ok
    assert desk.post("window/close_ack").json() == ok
    assert desk.post("window/close_decision", json={"close": False, "seq": 3}).json() == ok
    assert [desk.shell.wait_notice() for _ in range(3)] == [
        {"op": "close_guard", "armed": True},
        {"op": "close_ack"},
        {"op": "close_decision", "close": False, "seq": 3},
    ]
    assert desk.shell.requests == []


@pytest.mark.parametrize(
    ("name", "body"),
    [
        ("close_guard", {}),
        ("close_guard", {"armed": "yes"}),
        ("close_guard", {"armed": True, "close": True}),
        ("close_decision", {"close": 1, "seq": 1}),
        # No number, or not one: refused, and the shell is told nothing.
        ("close_decision", {"close": True}),
        ("close_decision", {"close": False}),
        ("close_decision", {"close": True, "seq": None}),
        ("close_decision", {"close": True, "seq": "1"}),
        ("close_decision", {"close": True, "seq": True}),
        ("close_decision", {"close": True, "seq": 1.0}),
        ("close_decision", {"close": True, "seq": 0}),
    ],
)
def test_window_routes_refuse_a_bad_body(desk: Desk, name: str, body: dict[str, Any]) -> None:
    assert desk.post(f"window/{name}", json=body).status_code == 422
    assert desk.shell.notices == []


def test_window_routes_do_nothing_without_a_shell_window() -> None:
    api = DesktopApi(window=object())  # pywebview's window
    client = TestClient(create_app(desktop_bridge=api, api_token=TOKEN), headers={"origin": OWN})
    client.headers[TOKEN_HEADER] = TOKEN
    for name in WINDOW_ROUTES:
        response = client.post(f"{PREFIX}/{name}", **_request(name, "/x"))
        out = response.json()
        assert out == {"ok": False, "error": "no shell window", "supported": False}, name


def test_window_routes_report_a_closed_channel(desk: Desk) -> None:
    desk.shell.channel.close()
    out = desk.post("window/close_ack").json()
    assert out == {"ok": False, "error": "shell channel is closed"}


def test_every_route_is_post_only_and_registered(desk: Desk) -> None:
    paths = desk.app.openapi()["paths"]
    registered = {p: ops for p, ops in paths.items() if p.startswith(PREFIX + "/")}
    assert set(registered) == {f"{PREFIX}/{name}" for name in ROUTES}
    assert all(set(ops) == {"post"} for ops in registered.values())


def test_get_is_405(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    # Without a built SPA; with one, the static mount answers a GET with 404.
    monkeypatch.setattr(app_module, "_WEB_DIR", tmp_path / "absent")
    d = Desk()
    try:
        for name in ROUTES:
            assert d.client.get(f"{PREFIX}/{name}").status_code == 405, name
        assert d.shell.requests == []
    finally:
        d.shell.close()


# -- the gate -----------------------------------------------------------------


def test_404_without_a_bridge() -> None:
    client = TestClient(create_app(api_token=TOKEN), headers={"origin": OWN})
    for name in ROUTES:
        assert client.post(f"{PREFIX}/{name}", **_request(name, "/x")).status_code == 404, name
        # ... before the body is even parsed
        bad = client.post(
            f"{PREFIX}/{name}", content=b"{", headers={"content-type": "application/json"}
        )
        assert bad.status_code == 404, name


@pytest.mark.parametrize(
    "origin",
    [
        None,
        "http://testserver:9999",
        "http://127.0.0.1:5173",
        "https://testserver",
        "tauri://localhost",
        "https://tauri.localhost",
        "http://tauri.localhost",
        "null",
    ],
)
def test_403_unless_the_origin_is_present_and_our_own(desk: Desk, origin: str | None) -> None:
    client = TestClient(desk.app, headers={} if origin is None else {"origin": origin})
    for name in ROUTES:
        response = client.post(f"{PREFIX}/{name}", **_request(name, "/x"))
        assert response.status_code == 403, name
    assert desk.shell.requests == []


def test_401_without_the_token(desk: Desk) -> None:
    del desk.client.headers[TOKEN_HEADER]
    for name in ROUTES:
        assert desk.post(name, **_request(name, "/x")).status_code == 401, name
    assert desk.shell.requests == []


@pytest.mark.parametrize(
    ("origin", "host", "port", "expected"),
    [
        ("http://127.0.0.1:8000", "127.0.0.1:8000", 8000, True),
        ("http://localhost:8000", "127.0.0.1:8000", 8000, True),
        ("http://127.0.0.1:8000", "localhost:8000", 8000, True),
        ("http://[::1]:8000", "[::1]:8000", 8000, True),
        ("http://[::1]:8000", "127.0.0.1:8000", 8000, False),
        ("http://127.0.0.1:8000", "[::1]:8000", 8000, False),
        ("http://127.0.0.1:8001", "127.0.0.1:8000", 8000, False),
        # the Host and Origin agree, but the request arrived on another port
        ("http://127.0.0.1:8001", "127.0.0.1:8001", 8000, False),
        ("http://127.0.0.1:8000", "127.0.0.1:8000", None, False),
        ("http://evil.example:8000", "evil.example:8000", 8000, False),
        ("", "127.0.0.1:8000", 8000, False),
        (None, "127.0.0.1:8000", 8000, False),
    ],
)
def test_is_own_origin(origin: str | None, host: str, port: int | None, expected: bool) -> None:
    got = is_own_origin(origin, host_header=host, scheme="http", server_port=port)
    assert got is expected


# -- consent ------------------------------------------------------------------


def test_no_request_body_changes_a_consent_store(desk: Desk, tmp_path: Path) -> None:
    secret = tmp_path / "secret.csv"
    secret.write_text("x,y\n1,2\n")
    paths = [str(secret), str(tmp_path), os.path.abspath(os.sep)]
    before = _stores()
    for name in ROUTES:
        for path in paths:
            response = desk.post(name, **_request(name, path))  # dialogs: cancelled
            expected = 404 if name in CLIPBOARD_ROUTES else 200  # no clipboard here
            assert response.status_code == expected, (name, response.text)
            # keys no method takes are refused, not passed through
            desk.post(name, json={"path": path, "paths": [path], "content": path})
            assert _stores() == before, (name, path)


def test_only_the_project_just_picked_can_be_read_by_path(desk: Desk, tmp_path: Path) -> None:
    project = tmp_path / "w.dwk"
    project.write_text(_workspace(), encoding="utf-8")
    resolved = os.path.realpath(project)

    def read() -> dict[str, Any]:
        response = desk.post("open_picked_project", json={"path": resolved})
        assert response.status_code == 200, response.text
        return response.json()

    before = _stores()
    assert read()["path"] is None  # never picked
    assert _stores() == before

    assert desk.pick("open_project_file", project, data=True)["project_path"] == resolved
    foreign = desk.post("open_picked_project", json={"path": resolved}, headers={"origin": "null"})
    assert foreign.status_code == 403
    assert desk.post("forget_picked_project").json() == {"ok": True}
    assert "content" not in read()
    assert _stores() == before

    desk.pick("open_project_file", project, data=True)
    assert read()["content"] == _workspace()


def test_page_written_project_content_cannot_be_turned_into_a_grant(
    desk: Desk, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Project content the page wrote adds no read eligibility, so no route
    turns a source it names into consent."""
    monkeypatch.setattr(parsers, "_allowed_prefixes", lambda: ("/nowhere/",))
    secret = tmp_path / "secret.csv"
    secret.write_text("x,y\n1,2\n")
    project = tmp_path / "w.dwk"
    desk.pick("save_file_dialog", project)
    assert desk.post(
        "write_project_file", **_multipart({"path": str(project)}, _workspace(str(secret)))
    ).json()["ok"]
    assert "content" in desk.post("read_project_file", json={"path": str(project)}).json()
    for name in ROUTES:
        desk.post(name, **_request(name, str(secret)))
    assert desk.post("grant_source_paths", json={"paths": [str(secret)]}).json() == {"paths": []}
    assert consent.declared_source_count() == 0
    assert consent.consented_path(os.path.realpath(secret)) is None
    assert desk.client.post("/api/parsers/import", json={"path": str(secret)}).status_code == 403


def test_a_picked_file_imports_and_its_sibling_does_not(
    desk: Desk, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(parsers, "_allowed_prefixes", lambda: ("/nowhere/",))
    picked, sibling = tmp_path / "picked.csv", tmp_path / "sibling.csv"
    for f in (picked, sibling):
        f.write_text("x,y\n1,2\n3,4\n")
    out = desk.pick("pick_files", picked)
    assert out == {"paths": [os.path.realpath(picked)]}
    ok = desk.client.post("/api/parsers/import", json={"path": out["paths"][0]})
    assert ok.status_code == 200, ok.text
    refused = desk.client.post("/api/parsers/import", json={"path": str(sibling)})
    assert refused.status_code == 403


def test_grant_source_paths_grants_only_eligible_declared_sources(
    desk: Desk, tmp_path: Path
) -> None:
    source, other = tmp_path / "run.csv", tmp_path / "other.csv"
    for f in (source, other):
        f.write_text("x,y\n1,2\n")
    nothing = desk.post("grant_source_paths", json={"paths": [str(source), str(other)]})
    assert nothing.json() == {"paths": []}
    assert consent.consent_count() == 0
    project = tmp_path / "opened.dwk"
    project.write_text(_workspace(str(source)))
    assert "content" in desk.pick("open_project_file", project)
    granted = desk.post("grant_source_paths", json={"paths": [str(source), str(other)]})
    assert granted.json() == {"paths": [os.path.realpath(source)]}


def test_a_saved_project_keeps_its_sources_after_another_is_opened(
    desk: Desk, tmp_path: Path
) -> None:
    source = tmp_path / "run.csv"
    source.write_text("x,y\n1,2\n")
    a, b = tmp_path / "a.dwk", tmp_path / "b.dwk"
    a.write_text(_workspace(str(source)))
    b.write_text(_workspace())
    desk.pick("open_project_file", a)
    granted = desk.pick("save_file_dialog", a)["path"]
    wrote = desk.post("write_project_file", **_multipart({"path": granted}, a.read_text()))
    assert wrote.json()["ok"]
    desk.pick("open_project_file", b)
    assert "content" in desk.post("read_project_file", json={"path": granted}).json()
    out = desk.post("grant_source_paths", json={"paths": [str(source)]})
    assert out.json() == {"paths": [os.path.realpath(source)]}


@pytest.mark.parametrize("body", [{"paths": "/x"}, {"paths": [1]}, {"path": "/x"}, {}])
def test_grant_source_paths_bad_body_is_422(desk: Desk, body: dict[str, Any]) -> None:
    assert desk.post("grant_source_paths", json=body).status_code == 422


def test_pack_start_packs_the_previewed_project(desk: Desk, tmp_path: Path) -> None:
    source, dest = tmp_path / "run.csv", tmp_path / "dest"
    source.write_text("x,y\n1,2\n")
    dest.mkdir()
    desk.pick("pick_files", source)
    parent = desk.pick("pick_pack_destination", dest)["path"]
    content = _workspace(str(source))
    args = {"project_name": "p", "destination_parent": parent}
    preview = desk.post("pack_preview", **_multipart(args, content)).json()
    assert preview["ok"], preview
    stale = desk.post("pack_start", **_multipart({"token": "no"}, content)).json()
    assert stale["error"]["code"] == "stale_preview"
    start = {"token": preview["token"], "include_flagged": True}
    assert desk.post("pack_start", **_multipart(start, content)).json() == {"ok": True}
    deadline = time.monotonic() + 30
    while (status := desk.post("pack_status").json())["phase"] == "packing":
        assert time.monotonic() < deadline
        time.sleep(0.01)
    assert status["phase"] == "completed", status
    assert (dest / "p" / "p.dwk").is_file()


# -- project write ------------------------------------------------------------


def test_multipart_write_round_trips_bytes_to_a_consented_path_only(
    desk: Desk, tmp_path: Path
) -> None:
    dest, other = tmp_path / "w.dwk", tmp_path / "other.dwk"
    content = (
        '{"format": "quantized-workspace",\r\n "version": 1, "datasets": [],\n'
        ' "name": "µ Å 磁 \\u00e9"}\n\n'
    ).encode() + b" " * (2 * 1024 * 1024)  # past Starlette's in-memory spool
    refused = desk.post("write_project_file", **_multipart({"path": str(dest)}, content))
    assert refused.json() == {"ok": False, "error": "path not consented for writing"}
    assert not dest.exists()

    granted = desk.pick("save_file_dialog", dest)["path"]
    wrote = desk.post("write_project_file", **_multipart({"path": granted}, content))
    assert wrote.json() == {"ok": True, "path": granted}
    assert dest.read_bytes() == content
    assert desk.post("read_project_file", json={"path": granted}).json()["content"]

    elsewhere = desk.post("write_project_file", **_multipart({"path": str(other)}, content))
    assert elsewhere.json()["ok"] is False
    assert not other.exists()


@pytest.mark.parametrize(
    "request_kwargs",
    [
        _multipart({"path": "/x"}, b"\xff\xfe"),
        _multipart({"path": "/x", "paths": ["/y"]}, "{}"),
        _multipart({}, "{}"),
        {"data": {"args": "not json"}, "files": {"content": ("w.dwk", b"{}")}},
        {"json": {"path": "/x", "content": "{}"}},
    ],
)
def test_bad_multipart_is_422(desk: Desk, request_kwargs: dict[str, Any]) -> None:
    assert desk.post("write_project_file", **request_kwargs).status_code == 422


# -- one dialog at a time ------------------------------------------------------


def _wait_dialog_closed() -> None:
    assert _desktop_bridge._dialog_lock.acquire(timeout=10), "the dialog lock leaked"
    _desktop_bridge._dialog_lock.release()


def test_a_second_dialog_is_409_while_one_is_open(desk: Desk) -> None:
    desk.hold = True
    first: list[Any] = []
    thread = threading.Thread(
        target=lambda: first.append(desk.post("pick_files", json={})), daemon=True
    )
    thread.start()
    desk.shell.wait_request()  # the first dialog is up
    for name in sorted(DIALOGS):
        response = desk.post(name, json={})
        assert response.status_code == 409, name
        assert "already open" in response.json()["detail"]
    assert desk.post("pack_status").status_code == 200  # nothing else is blocked
    assert len(desk.shell.requests) == 1
    desk.shell.send({"id": desk.shell.requests[0]["id"], "paths": None})
    thread.join(timeout=10)
    assert first[0].json() == {"paths": []}
    desk.hold = False
    assert desk.post("pick_files", json={}).status_code == 200


def test_a_dialog_does_not_run_on_a_shared_worker(desk: Desk) -> None:
    seen: list[str] = []
    original = desk.api.pick_directory

    def spy(directory: str = "") -> dict[str, Any]:
        seen.append(threading.current_thread().name)
        return original(directory)

    desk.api.pick_directory = spy  # type: ignore[method-assign]
    assert desk.post("pick_directory", json={}).status_code == 200
    assert seen == ["qz-dialog"]


@pytest.mark.parametrize("cancel", [False, True], ids=["disconnect", "cancelled"])
def test_a_request_that_goes_away_mid_dialog_frees_the_lock(desk: Desk, cancel: bool) -> None:
    desk.hold = True
    body = b"{}"
    headers = {
        "host": "testserver",
        "origin": OWN,
        TOKEN_HEADER: TOKEN,
        "content-type": "application/json",
        "content-length": str(len(body)),
    }
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": f"{PREFIX}/pick_files",
        "raw_path": f"{PREFIX}/pick_files".encode(),
        "root_path": "",
        "query_string": b"",
        "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
        "server": ("testserver", 80),
        "client": ("127.0.0.1", 50000),
    }
    messages: list[dict[str, Any]] = [{"type": "http.request", "body": body}]

    async def receive() -> dict[str, Any]:
        return messages.pop(0) if messages else {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        raise OSError("client is gone")

    async def run() -> None:
        task = asyncio.create_task(desk.app(scope, receive, send))
        await asyncio.to_thread(desk.shell.wait_request)
        if cancel:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
        # still on screen, so still locked
        assert _desktop_bridge._dialog_lock.locked()
        desk.shell.send({"id": desk.shell.requests[0]["id"], "paths": None})
        await asyncio.to_thread(_wait_dialog_closed)
        if not cancel:
            with contextlib.suppress(Exception):  # the dead client's send
                await task

    asyncio.run(run())
    desk.hold = False
    assert desk.post("pick_files", json={}).status_code == 200


def test_a_failed_dialog_frees_the_lock(desk: Desk) -> None:
    desk.shell.answer = lambda request: {"error": "no display"}
    assert desk.post("pick_files", json={}).json() == {"paths": [], "error": "no display"}
    _wait_dialog_closed()
