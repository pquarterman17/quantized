"""Ports and host names for the launchers: binding, the ports a second launch
moves to, and how a host is written in a link. Stdlib only."""

from __future__ import annotations

import os
import socket

__all__ = ["FALLBACK_PORTS", "bare_host", "bind", "family_of", "url_host"]

# Tried in this order when the default port is taken, before a port of the
# system's choosing. A window's autosave and recent files are kept by its
# address, so a second window has to land on the same one again, or what it
# held when its process died is never offered.
FALLBACK_PORTS = range(8001, 8010)


def bare_host(host: str) -> str:
    """``host`` as a socket wants it: an IPv6 address without brackets."""
    return host.strip().strip("[]")


def url_host(host: str) -> str:
    """``host`` as a link wants it: an IPv6 address in brackets."""
    name = bare_host(host)
    return f"[{name}]" if ":" in name else name


def family_of(host: str) -> socket.AddressFamily:
    return socket.AF_INET6 if ":" in bare_host(host) else socket.AF_INET


def _answers(host: str, port: int) -> bool:
    try:
        socket.create_connection((host, port), timeout=0.25).close()
    except OSError:
        return False
    return True


def bind(host: str, port: int) -> socket.socket | None:
    """Bind + listen on host:port, returning the live socket, or None if the
    port is taken. Binding up front turns a busy port into a value we can
    branch on instead of an 'address already in use' traceback; the socket is
    handed to ``Server.run(sockets=[...])``, closing the check->bind race."""
    name = bare_host(host)
    # Windows: a program listening on all interfaces (0.0.0.0, [::]) does not
    # make this bind fail, with or without SO_EXCLUSIVEADDRUSE, and the new
    # socket would take over its loopback clients. A port that answers is taken.
    if os.name == "nt" and port and _answers(name, port):
        return None
    s = socket.socket(family_of(name), socket.SOCK_STREAM)
    try:
        # SO_REUSEADDR everywhere EXCEPT Windows, where it acts like
        # SO_REUSEPORT and would let us bind a port a foreign server owns.
        if os.name != "nt":
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind((name, port))
        s.listen()
        return s
    except OSError:
        s.close()
        return None
