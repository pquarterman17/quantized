"""Unit tests for the ``qz`` launcher (uvicorn + browser are mocked)."""

from __future__ import annotations

import io
import os
import socket
import sys
from collections.abc import Iterator
from unittest.mock import patch

import pytest

from quantized import __version__, cli


@pytest.fixture(autouse=True)
def _isolate_auto_shutdown() -> Iterator[None]:
    """The default browser mode arms QZ_AUTO_SHUTDOWN in os.environ — start
    each test with the var absent and never leak it to other tests (app.py
    reads it at import time; a leak would auto-kill unrelated test servers)."""
    prior = os.environ.pop("QZ_AUTO_SHUTDOWN", None)
    yield
    os.environ.pop("QZ_AUTO_SHUTDOWN", None)
    if prior is not None:
        os.environ["QZ_AUTO_SHUTDOWN"] = prior


TOKEN = "k" * 43


@pytest.fixture(autouse=True)
def _known_api_token(monkeypatch: pytest.MonkeyPatch) -> None:
    """A known launch token (``QZ_API_TOKEN`` honoured at launch), restored
    after each test -- the launcher re-exports it into os.environ."""
    monkeypatch.setenv("QZ_API_TOKEN", TOKEN)


@pytest.fixture(autouse=True)
def _stub_resolve_port() -> Iterator[None]:
    """Pass the requested port through unchanged, as if it were always free.

    Keeps every test in this file deterministic regardless of what's
    actually listening on the machine (the real qz server is often running
    on 8000 locally — see MAIN_PLAN #22). The dedicated port-fallback wiring
    test below re-patches ``cli._resolve_port`` to exercise the fallback
    path explicitly; the real bind-probe behavior itself is covered in
    test_server_launch.py."""
    with patch("quantized.cli._resolve_port", side_effect=lambda host, port, *, explicit: port):
        yield


def test_passes_host_port_to_uvicorn() -> None:
    with (
        patch("quantized.cli.uvicorn.run") as run,
        patch("quantized.cli._open_when_healthy"),
    ):
        cli.main(["--port", "9001", "--host", "192.0.2.10", "--allow-remote"])
    run.assert_called_once()
    kwargs = run.call_args.kwargs
    assert kwargs["host"] == "192.0.2.10"
    assert kwargs["port"] == 9001


def test_no_browser_skips_open_and_never_arms_shutdown() -> None:
    with (
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy") as opener,
    ):
        cli.main(["--no-browser"])
    opener.assert_not_called()
    assert "QZ_AUTO_SHUTDOWN" not in os.environ


def test_default_opens_when_healthy_and_arms_shutdown() -> None:
    with (
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy") as opener,
    ):
        cli.main([])
    opener.assert_called_once_with(f"http://127.0.0.1:8000/?token={TOKEN}", "127.0.0.1", 8000)
    assert os.environ.get("QZ_AUTO_SHUTDOWN") == "1"


def test_explicit_shutdown_opt_out_wins() -> None:
    os.environ["QZ_AUTO_SHUTDOWN"] = "0"
    with (
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy"),
    ):
        cli.main([])
    assert os.environ["QZ_AUTO_SHUTDOWN"] == "0"


def test_dev_dispatches_to_run_dev() -> None:
    with (
        patch("quantized.cli._run_dev") as run_dev,
        patch("quantized.cli.uvicorn.run") as run,
    ):
        cli.main(["--dev", "--port", "9001"])
    run_dev.assert_called_once_with("127.0.0.1", 9001)
    run.assert_not_called()
    assert "QZ_AUTO_SHUTDOWN" not in os.environ


def test_desktop_dispatches_to_run_desktop() -> None:
    with (
        patch("quantized.cli._run_desktop") as run_desktop,
        patch("quantized.cli.uvicorn.run") as run,
    ):
        cli.main(["--desktop"])
    run_desktop.assert_called_once_with("127.0.0.1", 8000)
    run.assert_not_called()
    assert "QZ_AUTO_SHUTDOWN" not in os.environ


def test_dev_and_desktop_are_mutually_exclusive() -> None:
    with pytest.raises(SystemExit) as exc:
        cli.main(["--dev", "--desktop"])
    assert exc.value.code == 2


@pytest.mark.parametrize("alias", ["qz", "quantized"])
def test_version_exits_before_server_or_browser(
    alias: str, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Both installed console-script aliases expose the package version.

    The aliases share ``quantized.cli:main``; invoking the entry point with
    either command's conventional arguments must terminate in argparse before
    any server or browser startup path is reached.
    """
    with (
        patch("quantized.cli.uvicorn.run") as run,
        patch("quantized.cli._open_when_healthy") as opener,
    ):
        monkeypatch.setattr(sys, "argv", [alias, "--version"])
        with pytest.raises(SystemExit) as exc:
            cli.main()

    assert exc.value.code == 0
    assert capsys.readouterr().out == f"{__version__}\n"
    run.assert_not_called()
    opener.assert_not_called()


# ── --calc (standalone DiraCulator launcher, MAIN_PLAN #22) ─────────────────


def test_calc_opens_view_calc_url() -> None:
    with (
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy") as opener,
    ):
        cli.main(["--calc"])
    opener.assert_called_once_with(
        f"http://127.0.0.1:8000/?view=calc&token={TOKEN}", "127.0.0.1", 8000
    )


def test_calc_composes_with_desktop() -> None:
    with (
        patch("quantized.cli._run_desktop") as run_desktop,
        patch("quantized.cli.uvicorn.run") as run,
    ):
        cli.main(["--calc", "--desktop"])
    run_desktop.assert_called_once_with(
        "127.0.0.1", 8000, title="DiraCulator", width=600, height=860, path="/?view=calc"
    )
    run.assert_not_called()


def test_plain_desktop_keeps_default_title_and_geometry() -> None:
    with (
        patch("quantized.cli._run_desktop") as run_desktop,
        patch("quantized.cli.uvicorn.run"),
    ):
        cli.main(["--desktop"])
    # No --calc: the plain desktop call keeps its existing 2-positional-arg
    # signature (default title/geometry/path) — no DiraCulator kwargs leak in.
    run_desktop.assert_called_once_with("127.0.0.1", 8000)


def test_main_calc_injects_calc_flag() -> None:
    with patch("quantized.cli.main") as main:
        cli.main_calc(["--desktop"])
    main.assert_called_once_with(["--calc", "--desktop"])


def test_main_calc_defaults_to_serving() -> None:
    with (
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy") as opener,
    ):
        cli.main_calc([])
    opener.assert_called_once_with(
        f"http://127.0.0.1:8000/?view=calc&token={TOKEN}", "127.0.0.1", 8000
    )


def test_calc_composes_with_dev() -> None:
    """`qz --calc --dev` (standalone-DiraCulator audit, 2026-08-02): --calc
    used to get dropped on the --dev branch, which called _run_dev(host,
    port) unconditionally — the Vite tab opened at the bare dev-server root
    instead of /?view=calc."""
    with (
        patch("quantized.cli._run_dev") as run_dev,
        patch("quantized.cli.uvicorn.run") as run,
    ):
        cli.main(["--calc", "--dev"])
    run_dev.assert_called_once_with("127.0.0.1", 8000, calc=True)
    run.assert_not_called()


# ── port fallback (MAIN_PLAN #22) ────────────────────────────────────────────


def test_default_port_falls_back_when_busy() -> None:
    """No --port given + the requested (default) port is busy: qz picks a
    free ephemeral port instead of erroring, per _resolve_port's contract.
    This test overrides the file's autouse identity stub to exercise the
    fallback branch through cli.main's wiring (not the real bind probe —
    that's covered directly in test_server_launch.py)."""
    with (
        patch("quantized.cli._resolve_port", return_value=9999) as resolve,
        patch("quantized.cli.uvicorn.run") as run,
        patch("quantized.cli._open_when_healthy"),
    ):
        cli.main([])
    resolve.assert_called_once_with("127.0.0.1", 8000, explicit=False)
    assert run.call_args.kwargs["port"] == 9999


def test_explicit_port_marks_resolve_as_explicit() -> None:
    with (
        patch("quantized.cli._resolve_port", return_value=9001) as resolve,
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy"),
    ):
        cli.main(["--port", "9001"])
    resolve.assert_called_once_with("127.0.0.1", 9001, explicit=True)


@pytest.mark.parametrize(
    ("argv", "bound", "path"),
    [
        ([], 9999, "/?port_busy=8000&"),
        (["--calc"], 9999, "/?view=calc&port_busy=8000&"),
        ([], 8000, "/?"),
        (["--port", "9001"], 9001, "/?"),
    ],
)
def test_the_page_is_told_only_about_a_busy_default_port(
    argv: list[str], bound: int, path: str
) -> None:
    with (
        patch("quantized.cli._resolve_port", return_value=bound),
        patch("quantized.cli._foreign_listener", return_value=None),
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy") as opened,
        patch.dict(os.environ, {"QZ_API_TOKEN": TOKEN}),
    ):
        cli.main(argv)
    assert opened.call_args.args[0] == f"http://127.0.0.1:{bound}{path}token={TOKEN}"


# ── API token (quantized.auth) ───────────────────────────────────────


def test_launch_generates_and_exports_a_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("QZ_API_TOKEN")
    with (
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli._open_when_healthy") as opener,
    ):
        cli.main([])
    token = os.environ["QZ_API_TOKEN"]
    assert len(token) >= 43
    opener.assert_called_once_with(f"http://127.0.0.1:8000/?token={token}", "127.0.0.1", 8000)


def test_no_browser_prints_the_launch_url(capsys: pytest.CaptureFixture[str]) -> None:
    with patch("quantized.cli.uvicorn.run"):
        cli.main(["--no-browser"])
    assert f"http://127.0.0.1:8000/?token={TOKEN}" in capsys.readouterr().out


def test_the_launch_link_is_written_out_before_the_server_runs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Output redirected to a file is block-buffered: the link must not wait
    there until the server exits."""
    raw = io.BytesIO()
    piped = io.TextIOWrapper(raw, encoding="utf-8", write_through=False)
    monkeypatch.setattr(sys, "stdout", piped)
    seen: list[str] = []
    with patch(
        "quantized.cli.uvicorn.run",
        side_effect=lambda *a, **k: seen.append(raw.getvalue().decode("utf-8")),
    ):
        cli.main(["--no-browser"])
    assert f"http://127.0.0.1:8000/?token={TOKEN}" in seen[0]


def test_launcher_lines_are_never_held_back(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every line the launcher prints before a long-running server ("port
    busy", "no native file features") shows at once, not only the link."""
    raw = io.BytesIO()
    piped = io.TextIOWrapper(raw, encoding="utf-8")
    monkeypatch.setattr(sys, "stdout", piped)

    def run(*_a: object, **_k: object) -> None:
        print("[qz] said while the server runs")
        assert b"said while the server runs" in raw.getvalue()

    with patch("quantized.cli.uvicorn.run", side_effect=run):
        cli.main(["--no-browser"])


def test_a_launch_without_a_console_still_starts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sys, "stderr", None)  # a windowed build has no streams
    with patch("quantized.cli.uvicorn.run") as run:
        cli.main(["--no-browser"])
    run.assert_called_once()


def test_weak_env_token_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("QZ_API_TOKEN", "short")
    with patch("quantized.cli.uvicorn.run") as run, pytest.raises(SystemExit) as exc:
        cli.main(["--no-browser"])
    assert exc.value.code == 2
    run.assert_not_called()


def test_non_loopback_host_is_refused_without_allow_remote(capsys) -> None:
    """Fail closed (CodeQL py/bind-socket-all-network-interfaces): a LAN or
    wildcard --host must be opted into; nothing is bound or served."""
    with (
        patch("quantized.cli.uvicorn.run") as run,
        patch("quantized.cli._open_when_healthy"),
        pytest.raises(SystemExit) as exc,
    ):
        cli.main(["--host", "192.0.2.10"])
    assert exc.value.code == 2
    run.assert_not_called()
    assert "--allow-remote" in capsys.readouterr().err


@pytest.mark.parametrize("mode", [[], ["--dev"]])
def test_explicit_port_held_by_a_stranger_exits_before_the_link_is_used(
    mode: list[str], capsys: pytest.CaptureFixture[str]
) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as squatter:
        squatter.bind(("127.0.0.1", 0))
        squatter.listen()  # accepts connections but proves nothing
        port = str(squatter.getsockname()[1])
        with (
            patch("uvicorn.run") as run,
            patch("quantized.cli._open_when_healthy") as opener,
            patch("quantized.cli._run_dev") as dev,
            pytest.raises(SystemExit) as exc,
        ):
            cli.main(["--port", port, *mode])
    assert exc.value.code == 2
    run.assert_not_called()
    opener.assert_not_called()
    dev.assert_not_called()
    out = capsys.readouterr()
    assert "already in use" in out.err and "token=" not in out.out + out.err
