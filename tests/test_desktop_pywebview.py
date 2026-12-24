"""``qz --desktop`` uses the same ``/api/desktop`` routes as the installed app:
dialogs come from the pywebview window, and the native clipboard is served only
where that shell has one."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized import desktop_bridge_clipboard as clip
from quantized import desktop_consent as consent
from quantized import desktop_pywebview
from quantized.app import create_app
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_shell_channel import ShellWindow
from shell_fakes import FakeShell
from test_desktop_close_guard import Window

TOKEN = "t" * 40
OWN = "http://testserver"


class PywebviewWindow(Window):
    def __init__(self) -> None:
        super().__init__()
        self.picks: tuple[str, ...] | None = None
        self.dialogs: list[tuple[int, str]] = []

    def create_file_dialog(
        self, dialog_type: int = 10, directory: str = "", **_: Any
    ) -> tuple[str, ...] | None:
        self.dialogs.append((dialog_type, threading.current_thread().name))
        return self.picks


@pytest.fixture(autouse=True)
def _no_consent() -> Iterator[None]:
    consent.clear_consent()
    yield
    consent.clear_consent()


def _client(api: DesktopApi) -> TestClient:
    return TestClient(create_app(desktop_bridge=api, api_token=TOKEN), headers={"origin": OWN})


def test_a_dialog_route_opens_the_window_s_dialog_and_grants_only_the_picks(
    tmp_path: Path,
) -> None:
    chosen, other = tmp_path / "a.csv", tmp_path / "b.csv"
    for f in (chosen, other):
        f.write_text("x,y\n1,2\n")
    window = PywebviewWindow()
    api = DesktopApi()
    desktop_pywebview.attach_window(api, window)
    window.picks = (str(chosen),)

    out = _client(api).post("/api/desktop/pick_files", json={}).json()

    assert out["paths"] == [str(chosen.resolve())]
    # A plain worker thread, as pywebview's js_api calls had.
    assert [name for _, name in window.dialogs] == ["qz-dialog"]
    assert consent.consented_path(str(chosen.resolve())) is not None
    assert consent.consented_path(str(other.resolve())) is None


def test_the_window_routes_drive_this_window_s_guard() -> None:
    window = PywebviewWindow()
    api = DesktopApi()
    desktop_pywebview.attach_window(api, window)
    client = _client(api)
    assert client.post("/api/desktop/window/close_guard", json={"armed": True}).json() == {
        "ok": True
    }
    assert window.close() is False  # armed through the route: the close is held


def test_a_window_without_close_events_has_no_guard() -> None:
    api = DesktopApi()
    desktop_pywebview.attach_window(api, object())
    out = _client(api).post("/api/desktop/window/close_guard", json={"armed": True}).json()
    assert out == {"ok": False, "error": "no shell window", "supported": False}


@pytest.mark.parametrize(
    ("loopback", "env", "wanted"),
    [(True, None, True), (True, "1", True), (True, "0", False), (False, None, False)],
)
def test_bridge_wanted(
    monkeypatch: pytest.MonkeyPatch, loopback: bool, env: str | None, wanted: bool
) -> None:
    if env is None:
        monkeypatch.delenv("QZ_NATIVE_BRIDGE", raising=False)
    else:
        monkeypatch.setenv("QZ_NATIVE_BRIDGE", env)
    assert desktop_pywebview.bridge_wanted(loopback) is wanted


# -- clipboard -----------------------------------------------------------------

PREFIX = "/api/desktop"
ROUTES = ("clipboard_probe", "copy_figure_clipboard")


def _figure() -> dict[str, Any]:
    return {"files": {"png": ("f.png", b"cGluZw=="), "svg": ("f.svg", b"")}}


def _post(client: TestClient, name: str) -> Any:
    return client.post(f"{PREFIX}/{name}", **(_figure() if name != "clipboard_probe" else {}))


@pytest.fixture
def capable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(clip, "clipboard_unavailable_reason", lambda: None)


def test_clipboard_routes_exist_for_a_capable_pywebview_shell(
    monkeypatch: pytest.MonkeyPatch, capable: None
) -> None:
    wrote: list[tuple[bytes, bytes | None]] = []
    monkeypatch.setattr(clip, "png_dimensions", lambda _png: (10, 10))
    monkeypatch.setattr(
        clip, "write_figure_clipboard", lambda png, svg, _h: wrote.append((png, svg)) or ["png"]
    )
    client = _client(DesktopApi())
    assert _post(client, "clipboard_probe").json()["available"] is True
    assert _post(client, "copy_figure_clipboard").json() == {"ok": True, "formats": ["png"]}
    assert wrote == [(b"ping", None)]


def test_a_large_figure_is_not_capped_as_a_form_field(
    monkeypatch: pytest.MonkeyPatch, capable: None
) -> None:
    monkeypatch.setattr(clip, "png_dimensions", lambda _png: (10, 10))
    monkeypatch.setattr(clip, "write_figure_clipboard", lambda png, svg, _h: [str(len(png))])
    big = b"A" * (4 * 1024 * 1024)
    files = {"png": ("f.png", big), "svg": ("f.svg", b"")}
    out = _client(DesktopApi()).post(f"{PREFIX}/copy_figure_clipboard", files=files).json()
    assert out == {"ok": True, "formats": [str(3 * 1024 * 1024)]}


@pytest.mark.parametrize("name", ROUTES)
def test_clipboard_routes_are_404_for_the_installed_app(capable: None, name: str) -> None:
    shell = FakeShell(lambda _r: None)
    try:
        api = DesktopApi(shell="tauri", window=ShellWindow(shell.channel))
        assert _post(_client(api), name).status_code == 404
    finally:
        shell.close()


@pytest.mark.parametrize("name", ROUTES)
def test_clipboard_routes_are_404_without_the_opt_in(
    monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    monkeypatch.delenv("QZ_WIN_CLIPBOARD", raising=False)
    assert _post(_client(DesktopApi()), name).status_code == 404


@pytest.mark.parametrize("name", ROUTES)
def test_clipboard_routes_keep_the_bridge_gate(capable: None, name: str) -> None:
    client = TestClient(
        create_app(desktop_bridge=DesktopApi(), api_token=TOKEN),
        headers={"origin": "http://testserver:9999"},
    )
    assert _post(client, name).status_code == 403
    bare = TestClient(create_app(api_token=TOKEN), headers={"origin": OWN})
    assert _post(bare, name).status_code == 404


def test_the_clipboard_route_refuses_non_utf8(capable: None) -> None:
    files = {"png": ("f.png", b"\xff"), "svg": ("f.svg", b"")}
    out = _client(DesktopApi()).post(f"{PREFIX}/copy_figure_clipboard", files=files)
    assert out.status_code == 422
    assert json.loads(out.text)["detail"] == "content is not valid UTF-8"
