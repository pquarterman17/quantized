"""Ports a launch may take, and how a host is written in a link."""

from __future__ import annotations

import socket
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock

import pytest

from quantized import desktop_window_process as dwp
from quantized import server_launch, server_ports


def _ipv6() -> bool:
    try:
        with socket.socket(socket.AF_INET6) as s:
            s.bind(("::1", 0))
        return True
    except OSError:
        return False


def test_a_port_that_answers_is_taken_even_where_it_could_be_bound(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Windows lets a loopback bind succeed beside a program that listens on all
    interfaces. Here the bind always succeeds, and a real loopback listener answers."""
    bound = MagicMock()
    windows = SimpleNamespace(**{**vars(socket), "socket": MagicMock(return_value=bound)})
    monkeypatch.setattr(server_ports, "socket", windows)
    monkeypatch.setattr(server_ports, "os", SimpleNamespace(name="nt"))
    with socket.create_server(("127.0.0.1", 0)) as held:
        port = held.getsockname()[1]
        assert server_ports.bind("127.0.0.1", port) is None
        bound.bind.assert_not_called()
    assert server_ports.bind("127.0.0.1", port) is bound  # nobody answers any more


@pytest.mark.skipif(not _ipv6(), reason="no IPv6 loopback here")
def test_an_ipv6_loopback_host_binds_and_is_bracketed_in_links() -> None:
    sock = server_ports.bind("::1", 0)
    assert sock is not None
    with sock:
        port = sock.getsockname()[1]
        assert server_ports.bind("::1", port) is None
    assert server_launch._resolve_port("::1", port, explicit=False) == port
    assert server_ports.url_host("::1") == "[::1]" == server_ports.url_host("[::1]")
    assert server_ports.url_host("127.0.0.1") == "127.0.0.1"


@pytest.mark.skipif(not _ipv6(), reason="no IPv6 loopback here")
def test_a_free_ipv6_port_is_found_when_the_default_is_taken(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(server_launch, "_bind", lambda h, p: None)
    assert server_launch._resolve_port("::1", 8000, explicit=False) > 0


def test_a_second_window_lands_on_the_same_port_each_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    taken = {8000, 8001}
    bind = lambda h, p: None if p in taken else MagicMock(**{"getsockname.return_value": (h, p)})  # noqa: E731
    monkeypatch.setattr(server_launch, "_bind", bind)
    assert server_launch._resolve_port("127.0.0.1", 8000, explicit=False) == 8002
    claimed = dwp.claim_port(
        "127.0.0.1", 8000, explicit=False, bind=bind, quantized_there=lambda h, p: True
    )
    assert claimed is not None and claimed[1] == 8002


def test_the_run_of_ports_ends_in_one_of_the_system_s_choosing() -> None:
    asked: list[int] = []

    def bind(host: str, port: int) -> Any:
        asked.append(port)
        return MagicMock(**{"getsockname.return_value": (host, 51000)}) if port == 0 else None

    claimed = dwp.claim_port(
        "127.0.0.1", 8000, explicit=False, bind=bind, quantized_there=lambda h, p: False
    )
    assert claimed is not None and claimed[1] == 51000
    assert asked == [8000, *range(8001, 8010), 0]
