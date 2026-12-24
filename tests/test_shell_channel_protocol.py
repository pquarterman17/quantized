"""The server half of the wire-protocol fixture the Rust shell also reads
(src-tauri/src/shell_channel_tests.rs), so the two sides cannot drift apart
without one of them failing."""

from __future__ import annotations

import itertools
import json
import os
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from quantized import desktop_shell_channel as sc
from shell_fakes import FakeShell

FIXTURE = Path(__file__).parent / "fixtures" / "shell_channel_protocol.jsonl"
CASES = [json.loads(line) for line in FIXTURE.read_text(encoding="utf-8").splitlines()]
HERE = "windows" if os.name == "nt" else "posix"


def _cases(kind: str) -> list[Any]:
    found = [c for c in CASES if c["case"] == kind]
    assert found, f"no {kind} case in the fixture"
    return [pytest.param(c, id=f"{c.get('name', kind)}-{c.get('platform', 'any')}") for c in found]


@pytest.fixture
def shell() -> Iterator[FakeShell]:
    fake = FakeShell()
    yield fake
    fake.close()


def _call(shell: FakeShell, kwargs: dict[str, Any], reply: bytes) -> Any:
    """``create_file_dialog`` answered with the raw ``reply`` line."""
    out: list[Any] = []

    def _run() -> None:
        try:
            out.append(sc.ShellWindow(shell.channel).create_file_dialog(**kwargs))
        except sc.ShellChannelError as exc:
            out.append(exc)

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    shell.wait_request()
    shell.send(reply + b"\n")
    thread.join(timeout=10)
    assert not thread.is_alive()
    return out[0]


def test_line_limit() -> None:
    [case] = [c for c in CASES if c["case"] == "limit"]
    assert case["max_line_bytes"] == sc.MAX_LINE_BYTES


@pytest.mark.parametrize("case", _cases("request"))
def test_requests_are_what_the_server_sends(
    case: dict[str, Any], shell: FakeShell, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The fixture's start directory need not exist on the machine running this.
    monkeypatch.setattr(sc.os.path, "exists", lambda _path: True)
    assert _call(shell, case["call"], b'{"id":1,"paths":null}') is None
    sent = json.loads(case["line"])
    assert shell.requests == [sent]
    assert sent == {**case["want"], "id": 1, "op": "dialog"}


@pytest.mark.parametrize("case", _cases("reply"))
def test_the_shells_reply_lines_are_understood(case: dict[str, Any], shell: FakeShell) -> None:
    if case.get("platform", HERE) != HERE:
        pytest.skip("absolute paths differ by platform")
    shell.channel._ids = itertools.count(7)
    result = _call(
        shell,
        {"allow_multiple": case.get("multiple", False)},
        case["line"].encode("utf-8"),
    )
    if "error" in case:
        assert isinstance(result, sc.ShellChannelError)
        assert str(result) == case["error"]
    else:
        assert result == (None if case["paths"] is None else tuple(case["paths"]))


@pytest.mark.parametrize("case", _cases("notice"))
def test_notices_are_what_the_server_sends(case: dict[str, Any], shell: FakeShell) -> None:
    fields = {k: v for k, v in case["want"].items() if k != "op"}
    getattr(sc.ShellWindow(shell.channel), case["want"]["op"])(**fields)
    assert shell.wait_notice() == json.loads(case["line"]) == case["want"]
    assert json.dumps(shell.notices[0]) == case["line"]


def test_a_notice_on_a_closed_channel_raises(shell: FakeShell) -> None:
    shell.channel.close()
    with pytest.raises(sc.ShellChannelError):
        sc.ShellWindow(shell.channel).close_ack()


@pytest.mark.parametrize("case", _cases("shutdown"))
def test_the_shells_shutdown_line_ends_the_session(
    case: dict[str, Any], shell: FakeShell
) -> None:
    shell.send(case["line"].encode("utf-8") + b"\n")
    assert shell.ended.wait(timeout=10)
    assert shell.closes == ["shutdown"]
