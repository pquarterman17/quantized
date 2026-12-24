"""The ``qz_shell_<port>`` marker the page reads to use the HTTP bridge, and
the ``QZ_NATIVE_BRIDGE=0`` off switch."""

from __future__ import annotations

import urllib.error
import urllib.request
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from quantized import desktop_pywebview
from quantized.app import create_app
from quantized.auth import TOKEN_HEADER
from quantized.desktop_bridge import DesktopApi
from test_desktop_shell_sidecar import TOKEN, Sidecar

pytestmark = pytest.mark.usefixtures("spa_index")


@pytest.fixture
def spa_index(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<!doctype html><title>spa</title>", encoding="utf-8")
    monkeypatch.setattr("quantized.app._WEB_DIR", web)


def _app(*, bridge: bool) -> FastAPI:
    return create_app(api_token=TOKEN, desktop_bridge=DesktopApi(shell="tauri") if bridge else None)


def _cookies(app: FastAPI, url: str, host: str = "127.0.0.1:8000") -> list[str]:
    client = TestClient(app, base_url=f"http://{host}")
    response = client.get(url)
    assert response.status_code == 200, response.text
    return response.headers.get_list("set-cookie")


def _shell(cookies: list[str]) -> list[str]:
    return [c for c in cookies if c.startswith("qz_shell_")]


def test_bootstrap_with_a_bridge_sets_a_readable_marker() -> None:
    cookies = _cookies(_app(bridge=True), f"/?token={TOKEN}")
    assert _shell(cookies) == ["qz_shell_8000=tauri; SameSite=Strict; Path=/"]
    token = next(c for c in cookies if c.startswith("qz_token_8000="))
    assert "HttpOnly" in token


def test_bootstrap_without_a_bridge_clears_the_marker() -> None:
    cookies = _cookies(_app(bridge=False), f"/?token={TOKEN}")
    assert _shell(cookies) == ["qz_shell_8000=; Max-Age=0; SameSite=Strict; Path=/"]


def test_the_marker_is_named_for_the_port() -> None:
    cookies = _cookies(_app(bridge=True), f"/?token={TOKEN}", host="localhost:9137")
    assert [c.split("=")[0] for c in _shell(cookies)] == ["qz_shell_9137"]


def test_the_value_never_comes_from_the_url() -> None:
    url = f"/?token={TOKEN}&shell=evil&qz_shell_8000=evil"
    assert "evil" not in "".join(_cookies(_app(bridge=True), url))


def test_no_marker_without_the_token() -> None:
    client = TestClient(_app(bridge=True), base_url="http://127.0.0.1:8000")
    del client.headers[TOKEN_HEADER]  # conftest authenticates every TestClient
    for url in ("/", "/?token=wrong"):
        response = client.get(url)
        assert response.status_code == 401
        assert "set-cookie" not in response.headers


def test_a_marker_that_outlived_its_shell_is_cleared_without_a_new_bootstrap() -> None:
    client = TestClient(_app(bridge=False), base_url="http://127.0.0.1:8000")
    client.cookies.set("qz_token_8000", TOKEN)
    client.cookies.set("qz_shell_8000", "tauri")
    response = client.get("/")
    assert _shell(response.headers.get_list("set-cookie")) == [
        "qz_shell_8000=; Max-Age=0; SameSite=Strict; Path=/"
    ]


KEY = "k" * 43


def _window_app() -> FastAPI:
    """As ``qz --desktop`` serves: the bridge belongs to one window."""
    app = create_app(api_token=TOKEN)
    desktop_pywebview.serve_bridge(app, DesktopApi())
    app.state.shell_window_key = KEY
    return app


def _client(app: FastAPI) -> TestClient:
    base = "http://127.0.0.1:8000"
    return TestClient(app, base_url=base, headers={"origin": base})


BRIDGE_CALLS = [
    ("/api/desktop/probe", None),
    ("/api/desktop/window/close_guard", {"armed": False}),
]


def test_only_the_shell_window_is_marked_and_served() -> None:
    app = _window_app()
    window, other = _client(app), _client(app)
    mine = window.get(f"/?window_key={KEY}&token={TOKEN}")
    assert _shell(mine.headers.get_list("set-cookie")) == [
        "qz_shell_8000=pywebview; SameSite=Strict; Path=/"
    ]
    assert f"qz_window_8000={KEY}; HttpOnly; SameSite=Strict; Path=/" in (
        mine.headers.get_list("set-cookie")
    )
    assert "url=/\"" in mine.text and KEY not in mine.text  # stripped from the URL
    for query in (f"token={TOKEN}", f"window_key={'x' * 43}&token={TOKEN}"):
        theirs = other.get(f"/?{query}")
        cookies = theirs.headers.get_list("set-cookie")
        assert _shell(cookies) == ["qz_shell_8000=; Max-Age=0; SameSite=Strict; Path=/"]
        assert not [c for c in cookies if c.startswith("qz_window_")]
    for url, body in BRIDGE_CALLS:
        assert window.post(url, json=body).status_code == 200, url
        assert other.post(url, json=body).status_code == 403, url


def test_the_window_key_tells_cookie_stores_apart_not_windows() -> None:
    """The limit docs/api_auth.md states: a ``bridge=0`` window that shares the
    shell window's cookies is kept off the bridge by its page, not the server."""
    app = _window_app()
    window = _client(app)
    window.get(f"/?window_key={KEY}&token={TOKEN}")
    second = window.get(f"/?bridge=0&token={TOKEN}")  # same cookie jar
    cookies = second.headers.get_list("set-cookie")
    assert not _shell(cookies)  # the shared marker is left for the first window
    for url, body in BRIDGE_CALLS:
        assert window.post(url, json=body).status_code == 200, url


def test_a_marker_the_client_has_no_window_key_for_is_cleared() -> None:
    client = _client(_window_app())
    client.cookies.set("qz_token_8000", TOKEN)
    client.cookies.set("qz_shell_8000", "pywebview")
    assert _shell(client.get("/").headers.get_list("set-cookie")) == [
        "qz_shell_8000=; Max-Age=0; SameSite=Strict; Path=/"
    ]


def test_a_bridge_0_page_leaves_the_shell_windows_marker_alone() -> None:
    client = _client(_window_app())
    assert not _shell(client.get(f"/?bridge=0&token={TOKEN}").headers.get_list("set-cookie"))
    client.cookies.set("qz_shell_8000", "pywebview")
    assert not _shell(client.get("/?bridge=0").headers.get_list("set-cookie"))


def test_the_bridge_is_never_served_without_a_key() -> None:
    app = create_app(api_token=TOKEN)
    api = desktop_pywebview.serve_bridge(app, DesktopApi())
    assert len(app.state.shell_window_key) >= 32
    assert _client(app).post("/api/desktop/probe").status_code == 403
    desktop_pywebview.detach(app, api)
    assert app.state.shell_window_key is None and app.state.desktop_bridge is None


def _request(port: int, path: str, *, post: bool = False) -> tuple[int, list[str]]:
    headers = {"X-Quantized-Token": TOKEN, "Origin": f"http://127.0.0.1:{port}"}
    request = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}", headers=headers, data=b"" if post else None
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, response.headers.get_all("set-cookie") or []
    except urllib.error.HTTPError as exc:
        return exc.code, []


@pytest.mark.parametrize("value", ["0", None])
def test_the_off_switch_attaches_no_bridge(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, value: str | None
) -> None:
    if value is None:
        monkeypatch.delenv("QZ_NATIVE_BRIDGE", raising=False)
    else:
        monkeypatch.setenv("QZ_NATIVE_BRIDGE", value)
    sidecar = Sidecar(tmp_path, plugin=False)  # inherits os.environ
    try:
        sidecar.wait_healthy()
        status, _ = _request(sidecar.port, "/api/desktop/probe", post=True)
        assert status == (404 if value == "0" else 200)
        assert sidecar.proc.stdin is not None
        sidecar.proc.stdin.close()
        assert sidecar.wait_exit() == 0, sidecar.log.read_text(errors="replace")
    finally:
        sidecar.kill()
