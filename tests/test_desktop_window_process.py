"""One ``qz --desktop`` window, one process: its port, and a prompt, quiet end."""

from __future__ import annotations

import logging
import sys
from types import ModuleType
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

from quantized import cli
from quantized import desktop_window_process as dwp


def _sock(port: int) -> MagicMock:
    sock = MagicMock()
    sock.getsockname.return_value = ("127.0.0.1", port)
    return sock


def test_a_free_port_is_taken_as_asked(capsys: pytest.CaptureFixture[str]) -> None:
    sock = _sock(8000)
    claimed = dwp.claim_port(
        "127.0.0.1",
        8000,
        explicit=False,
        bind=lambda h, p: sock,
        quantized_there=lambda h, p: False,
    )
    assert claimed == (sock, 8000)
    assert capsys.readouterr().out == ""


@pytest.mark.parametrize(
    ("ours", "holder"), [(True, " by another Quantized window"), (False, "")]
)
def test_an_explicit_taken_port_is_refused_in_one_line(
    capsys: pytest.CaptureFixture[str], ours: bool, holder: str
) -> None:
    asked: list[int] = []

    def bind(host: str, port: int) -> None:
        asked.append(port)

    claimed = dwp.claim_port(
        "127.0.0.1", 9001, explicit=True, bind=bind, quantized_there=lambda h, p: ours
    )
    assert claimed is None
    assert asked == [9001]  # no other port is tried for an explicit one
    out = capsys.readouterr().out
    assert out == (
        f"[qz] port 9001 is in use{holder}. Choose another --port, or leave "
        "--port out and this window takes a free one.\n"
    )


def test_a_taken_default_port_moves_to_a_free_one_and_says_so(
    capsys: pytest.CaptureFixture[str],
) -> None:
    free = _sock(51000)
    claimed = dwp.claim_port(
        "127.0.0.1",
        8000,
        explicit=False,
        bind=lambda h, p: None if p == 8000 else free,
        quantized_there=lambda h, p: True,
    )
    assert claimed == (free, 51000)
    out = capsys.readouterr().out
    assert out.count("\n") == 1
    assert "port 8000 is in use by another Quantized window - this window uses port 51000" in out


def test_no_port_at_all_is_said(capsys: pytest.CaptureFixture[str]) -> None:
    claimed = dwp.claim_port(
        "127.0.0.1",
        8000,
        explicit=False,
        bind=lambda h, p: None,
        quantized_there=lambda h, p: False,
    )
    assert claimed is None
    assert "no free port" in capsys.readouterr().out


# -- quiet ----------------------------------------------------------------------


def _record(error: BaseException | None) -> logging.LogRecord:
    info = (type(error), error, None) if error else None
    return logging.LogRecord(
        "asyncio", logging.ERROR, __file__, 1, "Exception in callback", None, info
    )


def test_a_window_that_hung_up_is_not_logged_as_an_error() -> None:
    logger = logging.getLogger("asyncio")
    before = list(logger.filters)
    try:
        dwp.quiet_hangups()
        dwp.quiet_hangups()  # once only
        added = [f for f in logger.filters if f not in before]
        assert len(added) <= 1
        assert logger.filter(_record(ConnectionResetError(10054, "forcibly closed"))) is False
        assert logger.filter(_record(ConnectionAbortedError(10053, "aborted"))) is False
        # Everything else is still said.
        assert logger.filter(_record(RuntimeError("a real fault"))) is not False
        assert logger.filter(_record(None)) is not False
    finally:
        for f in list(logger.filters):
            if f not in before:
                logger.removeFilter(f)


def test_the_event_loop_s_own_report_of_a_reset_connection_is_dropped(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """What asyncio does on Windows when a closed window's socket was reset:
    its default handler logs "Exception in callback ..." with the traceback."""
    import asyncio

    logger = logging.getLogger("asyncio")
    before = list(logger.filters)
    loop = asyncio.new_event_loop()
    reset = {
        "message": "Exception in callback _ProactorBasePipeTransport._call_connection_lost(None)",
        "exception": ConnectionResetError(10054, "forcibly closed by the remote host"),
    }
    try:
        with caplog.at_level(logging.ERROR, logger="asyncio"):
            loop.call_exception_handler(reset)
            assert len(caplog.records) == 1  # said, before the filter
            caplog.clear()
            dwp.quiet_hangups()
            loop.call_exception_handler(reset)
            assert caplog.records == []
            loop.call_exception_handler({"message": "a fault", "exception": ValueError("x")})
            assert len(caplog.records) == 1
    finally:
        loop.close()
        for f in list(logger.filters):
            if f not in before:
                logger.removeFilter(f)


# -- prompt ---------------------------------------------------------------------


def test_the_process_is_ended_after_the_grace_whatever_its_threads_do() -> None:
    made: list[Any] = []

    def timer(seconds: float, fn: Any, args: tuple[int, ...] = ()) -> MagicMock:
        t = MagicMock()
        made.append((seconds, fn, args, t))
        return t

    ended: list[int] = []
    dwp.end_process_soon(1.5, timer=timer, end=ended.append)
    ((seconds, fn, args, t),) = made
    assert seconds == 1.5
    assert t.daemon is True  # it must not itself keep the process alive
    t.start.assert_called_once()
    fn(*args)
    assert ended == [0]


def test_only_the_program_itself_ends_the_process(monkeypatch: pytest.MonkeyPatch) -> None:
    """A caller of ``cli.main([...])`` (every test, and any embedding) is never
    ended: only the console script, which calls ``main()`` with no arguments."""
    monkeypatch.setenv("QZ_API_TOKEN", "k" * 43)
    with (
        patch("quantized.cli._resolve_port", side_effect=lambda host, port, *, explicit: port),
        patch("quantized.cli._run_desktop") as run_desktop,
        patch("quantized.cli.end_process_soon") as end,
    ):
        cli.main(["--desktop"])
        end.assert_not_called()

        monkeypatch.setattr(sys, "argv", ["qz", "--desktop"])
        cli.main()
        assert run_desktop.call_count == 2
        end.assert_called_once_with()

        # Having been the program once does not stick: a later caller is safe.
        end.reset_mock()
        cli.main(["--desktop"])
        cli.main_calc(["--desktop"])
        end.assert_not_called()

        monkeypatch.setattr(sys, "argv", ["diraculator", "--desktop"])
        cli.main_calc()
        end.assert_called_once_with()
        end.reset_mock()
        cli.main(["--desktop"])
        end.assert_not_called()
    assert cli._AS_PROGRAM is False


def test_the_converter_window_ends_like_the_app_window(monkeypatch: pytest.MonkeyPatch) -> None:
    """``qz convert --gui --desktop`` ran pywebview's slow teardown (14 s)."""
    monkeypatch.setitem(sys.modules, "webview", ModuleType("webview"))
    with (
        patch("quantized.cli_convert.convert_command", return_value=0) as run,
        patch("quantized.cli.end_process_soon") as end,
    ):
        monkeypatch.setattr(sys, "argv", ["qz", "convert", "--gui", "--desktop"])
        with pytest.raises(SystemExit) as done:
            cli.main()
        assert done.value.code == 0
        end.assert_called_once_with()

        end.reset_mock()
        run.return_value = 2  # refused: its own exit status is kept
        with pytest.raises(SystemExit) as done:
            cli.main()
        assert done.value.code == 2
        run.return_value = 0
        with pytest.raises(SystemExit):
            cli.main(["convert", "--gui", "--desktop"])  # a caller, not the program
        monkeypatch.delitem(sys.modules, "webview")
        with pytest.raises(SystemExit):
            cli.main()  # no window was opened
        end.assert_not_called()


def test_the_program_is_not_ended_while_it_serves_a_browser(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("QZ_API_TOKEN", "k" * 43)
    monkeypatch.setattr(sys, "argv", ["qz", "--no-browser"])
    with (
        patch("quantized.cli._resolve_port", side_effect=lambda host, port, *, explicit: port),
        patch("quantized.cli.uvicorn.run"),
        patch("quantized.cli.end_process_soon") as end,
    ):
        cli.main()
    end.assert_not_called()


@pytest.mark.parametrize(
    ("argv", "kwargs"),
    [
        (["--desktop", "--port", "9001"], {"explicit_port": True}),
        (
            ["--calc", "--desktop", "--port", "9001"],
            {
                "title": "DiraCulator",
                "width": 600,
                "height": 860,
                "path": "/?view=calc",
                "explicit_port": True,
            },
        ),
    ],
)
def test_an_explicit_port_reaches_the_desktop_launch_as_one(
    monkeypatch: pytest.MonkeyPatch, argv: list[str], kwargs: dict[str, Any]
) -> None:
    monkeypatch.setenv("QZ_API_TOKEN", "k" * 43)
    with (
        patch("quantized.cli._resolve_port", side_effect=lambda host, port, *, explicit: port),
        patch("quantized.cli._run_desktop") as run_desktop,
    ):
        cli.main(argv)
    run_desktop.assert_called_once_with("127.0.0.1", 9001, **kwargs)
