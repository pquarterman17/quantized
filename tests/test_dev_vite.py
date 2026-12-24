"""``qz --dev``: the token link is released only by our own Vite's ready line."""

from __future__ import annotations

import io
import socket

import pytest

from quantized import dev_vite

URL = "http://127.0.0.1:5173/api/auth/bootstrap?token=SECRET"
READY = b"  \x1b[32m\xe2\x9e\x9c\x1b[39m  \x1b[1mLocal\x1b[22m:   \x1b[36mhttp://127.0.0.1:\x1b[1m5173\x1b[22m/\x1b[39m\n"


class _Vite:
    def __init__(self, output: bytes) -> None:
        self.stdout: io.BytesIO | None = io.BytesIO(output)

    def poll(self) -> int | None:
        return None


def _run(output: bytes) -> list[str]:
    opened: list[str] = []
    dev_vite.open_when_vite_ready(
        _Vite(output), URL, 5173, api_ready=lambda: True, opener=opened.append
    ).join(5)
    return opened


def test_ready_line_is_recognised_through_colour_codes() -> None:
    assert dev_vite.is_ready_line(READY.decode(), 5173)
    assert dev_vite.is_ready_line("  ➜  Local:   http://127.0.0.1:5173/", 5173)


@pytest.mark.parametrize(
    "line",
    [
        "  ➜  Local:   http://localhost:5174/",  # drifted port
        "  ➜  Local:   http://localhost:51730/",  # prefix of another port
        "  ➜  Network: http://192.168.1.4:5173/",
        "  ➜  Local:   http://localhost:5173/",  # which family is bound is unknown
        "  ➜  Local:   http://[::1]:5173/",
        "Error: Port 5173 is already in use",
    ],
)
def test_other_lines_are_not_ready(line: str) -> None:
    assert not dev_vite.is_ready_line(line, 5173)


def test_link_is_printed_and_opened_once_on_the_ready_line(
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert _run(b"VITE v8 ready in 300 ms\n" + READY + READY) == [URL]
    out = capsys.readouterr().out
    assert out.count(URL) == 1
    assert out.index("VITE v8") < out.index(URL)  # child output is echoed


def test_vite_that_exits_without_binding_gets_no_link(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """--strictPort makes Vite exit when someone else holds the port: the
    token must then be neither printed nor opened."""
    assert _run(b"Error: Port 5173 is already in use\n") == []
    out = capsys.readouterr().out
    assert "SECRET" not in out
    assert "no link printed" in out


def test_port_in_use_sees_a_loopback_listener() -> None:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        port = listener.getsockname()[1]
        assert dev_vite.port_in_use(port)
    assert not dev_vite.port_in_use(port)


def test_link_waits_for_the_api() -> None:
    """Vite is ready long before the reloading backend has imported: the link
    goes out only once the API has answered."""
    opened: list[str] = []
    asked: list[int] = []

    def _api_ready() -> bool:
        assert opened == []
        asked.append(1)
        return len(asked) == 3

    dev_vite.open_when_vite_ready(
        _Vite(READY), URL, 5173, api_ready=_api_ready, opener=opened.append, poll=0.001
    ).join(5)
    assert len(asked) == 3
    assert opened == [URL]


@pytest.mark.parametrize("api_answers", [False, True])
def test_vite_that_dies_while_the_api_starts_gets_no_link(
    capsys: pytest.CaptureFixture[str], api_answers: bool
) -> None:
    vite = _Vite(READY)
    exited: list[int] = []
    vite.poll = lambda: 1 if exited else None  # type: ignore[method-assign]
    opened: list[str] = []

    def _api_ready() -> bool:
        exited.append(1)
        return api_answers

    dev_vite.open_when_vite_ready(
        vite, URL, 5173, api_ready=_api_ready, opener=opened.append, poll=0.001
    ).join(5)
    out = capsys.readouterr().out
    assert opened == []
    assert "SECRET" not in out
    assert "no link printed" in out


class _BrokenStdout:
    def write(self, text: str) -> int:
        raise BrokenPipeError

    def flush(self) -> None:
        raise BrokenPipeError


@pytest.mark.parametrize("failing", ["stdout", "opener"])
def test_the_pipe_is_drained_whatever_echoing_or_opening_raises(
    monkeypatch: pytest.MonkeyPatch, failing: str
) -> None:
    """An undrained pipe would eventually block Vite."""
    opened: list[str] = []

    def _opener(url: str) -> None:
        opened.append(url)
        if failing == "opener":
            raise RuntimeError("no browser")

    if failing == "stdout":
        monkeypatch.setattr("sys.stdout", _BrokenStdout())
    vite = _Vite(READY + b"hmr update\n" * 100)
    thread = dev_vite.open_when_vite_ready(
        vite, URL, 5173, api_ready=lambda: True, opener=_opener
    )
    thread.join(5)
    assert not thread.is_alive()
    assert vite.stdout is not None
    assert vite.stdout.read() == b""
    assert opened == [URL]
