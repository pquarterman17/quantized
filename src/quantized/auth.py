"""The local API token: generation, launch URLs, cookie and comparison.

Pure stdlib (like ``quantized.security``) so the launchers can import it
without pulling in FastAPI. ``app.py``'s ``_security_guard`` enforces it; the
user-facing description lives in ``docs/api_auth.md``.

Why a token at all: the Host and Origin checks stop *browsers* on other sites,
but any local process -- or another user on a shared machine, since loopback
is shared -- could call ``/api/*`` directly and, say, import files from the
server user's home. Every ``/api`` route (except ``/api/health``) and
``/api/ws`` now need this per-launch secret.

How it reaches each caller:

- **The SPA** gets it as an ``HttpOnly; SameSite=Strict; Path=/`` cookie. The
  index sets that cookie only for a request that already presents the token
  in its launch URL (``/?token=...``), then redirects to strip it. An index
  that handed the cookie to any GET would hand it to any local process, which
  is the exact caller the token exists to stop. The launchers (``qz``,
  ``qz --desktop``, ``qz --dev``, the Tauri shell) open that launch URL.
- **Programmatic callers** send it in the ``X-Quantized-Token`` header. They
  learn it from ``QZ_API_TOKEN``: when that is set before launch the server
  uses it instead of generating one (``docs/api_auth.md``).

The cookie name carries the port (``qz_token_8000``): cookies are scoped by
host, not port, so two servers on one host (8000 plus an ephemeral fallback)
would otherwise overwrite each other's cookie in the same browser.
"""

from __future__ import annotations

import hmac
import os
import re
import secrets
from collections.abc import Mapping, MutableMapping
from urllib.parse import unquote_plus

__all__ = [
    "CHALLENGE_HEADER",
    "server_proof",
    "COOKIE_PREFIX",
    "DEV_BOOTSTRAP_PATH",
    "TOKEN_ENV",
    "TOKEN_HEADER",
    "TOKEN_QUERY",
    "WINDOW_QUERY",
    "cookie_name",
    "ensure_launch_token",
    "launch_url",
    "new_token",
    "resolve_token",
    "set_cookie_value",
    "set_shell_cookie_value",
    "set_window_cookie_value",
    "shell_cookie_name",
    "window_cookie_name",
    "strip_token_query",
    "tokens_equal",
]

TOKEN_ENV = "QZ_API_TOKEN"
# ``qz --dev`` only: the Vite server serves the index, so the browser trades
# the launch token for the cookie here instead (proxied to the API, so the
# cookie lands on the Vite origin), then is redirected to ``/``.
DEV_BOOTSTRAP_PATH = "/api/auth/bootstrap"
TOKEN_HEADER = "x-quantized-token"
TOKEN_QUERY = "token"
# A launcher that finds its port taken sends a nonce in this header to
# /api/health; only a server holding the same token can answer it
# (:func:`server_proof`), so the token never goes to a server that does not.
CHALLENGE_HEADER = "x-quantized-challenge"
_NONCE_RE = re.compile(r"[A-Za-z0-9_-]{16,64}")
COOKIE_PREFIX = "qz_token_"
# Not the token: the readable marker of an attached native bridge (web_guard).
SHELL_COOKIE_PREFIX = "qz_shell_"
# ``qz --desktop`` only: a per-launch key naming the shell's own window, carried
# once in that window's launch URL and then held in an HttpOnly cookie
# (web_guard).
WINDOW_QUERY = "window_key"
WINDOW_COOKIE_PREFIX = "qz_window_"

# A user-supplied QZ_API_TOKEN must be URL- and cookie-safe as-is (it goes
# into a query string and a Set-Cookie value unescaped) and long enough not
# to be guessable: 32+ characters of the unreserved URL alphabet.
_TOKEN_RE = re.compile(r"[A-Za-z0-9._~-]{32,}")


def new_token() -> str:
    """A fresh random token (256 bits, URL-safe)."""
    return secrets.token_urlsafe(32)


def resolve_token(environ: Mapping[str, str] | None = None) -> str:
    """``QZ_API_TOKEN`` when set (validated), else a fresh random token."""
    env = os.environ if environ is None else environ
    value = env.get(TOKEN_ENV, "").strip()
    if not value:
        return new_token()
    if not _TOKEN_RE.fullmatch(value):
        raise ValueError(
            f"{TOKEN_ENV} must be at least 32 characters of A-Z a-z 0-9 . _ ~ - "
            '(e.g. python -c "import secrets; print(secrets.token_urlsafe(32))")'
        )
    return value


def ensure_launch_token(environ: MutableMapping[str, str] | None = None) -> str:
    """Resolve the token once per launch and export it as ``QZ_API_TOKEN``.

    The launcher calls this before uvicorn imports ``quantized.app``: the app
    reads the same variable, and ``qz --dev``'s reloader subprocess inherits
    it, so every reload keeps the token the browser's cookie holds."""
    env = os.environ if environ is None else environ
    token = resolve_token(env)
    env[TOKEN_ENV] = token
    return token


def tokens_equal(presented: str | None, expected: str) -> bool:
    """Constant-time comparison; a missing token never matches."""
    if not presented:
        return False
    return hmac.compare_digest(presented.encode(), expected.encode())


def server_proof(token: str, address: str, port: int, nonce: str) -> str | None:
    """HMAC of ``nonce`` under ``token``, bound to the listening address and port
    so another server holding the token cannot be used to answer for this one.
    ``None`` for a malformed nonce."""
    if not _NONCE_RE.fullmatch(nonce):
        return None
    message = f"quantized-server-proof\n{address}\n{port}\n{nonce}".encode()
    return hmac.new(token.encode(), message, "sha256").hexdigest()


def cookie_name(port: int | None) -> str:
    """The per-port cookie name (see the module doc for why it is per port)."""
    return f"{COOKIE_PREFIX}{port if port is not None else 0}"


def set_cookie_value(name: str, token: str) -> str:
    """A ``Set-Cookie`` value: session-only, HttpOnly, SameSite=Strict, Path=/."""
    return f"{name}={token}; HttpOnly; SameSite=Strict; Path=/"


def shell_cookie_name(port: int | None) -> str:
    """The per-port name of the native-shell marker cookie (``qz_shell_8000``)."""
    return f"{SHELL_COOKIE_PREFIX}{port if port is not None else 0}"


def set_shell_cookie_value(name: str, shell: str | None) -> str:
    """A ``Set-Cookie`` value telling the page a native shell's bridge is
    attached, or, for ``shell=None``, clearing that marker. Not a secret and
    deliberately readable by the page (no HttpOnly): it only selects which
    client the page uses, and every bridge route is still token- and
    Origin-checked."""
    if shell is None:
        return f"{name}=; Max-Age=0; SameSite=Strict; Path=/"
    return f"{name}={shell}; SameSite=Strict; Path=/"


def window_cookie_name(port: int | None) -> str:
    """The per-port name of the shell window's key cookie (``qz_window_8000``)."""
    return f"{WINDOW_COOKIE_PREFIX}{port if port is not None else 0}"


def set_window_cookie_value(name: str, key: str) -> str:
    """A ``Set-Cookie`` value: session-only, HttpOnly, SameSite=Strict, Path=/."""
    return f"{name}={key}; HttpOnly; SameSite=Strict; Path=/"


def strip_token_query(query: str) -> str:
    """The query string with every ``token`` and ``window_key`` parameter
    removed, the rest kept byte-for-byte (``?harness`` must stay ``?harness``,
    not ``?harness=``)."""
    secret = (TOKEN_QUERY, WINDOW_QUERY)
    kept = [p for p in query.split("&") if p and unquote_plus(p.split("=", 1)[0]) not in secret]
    return "&".join(kept)


def launch_url(base: str, token: str, path: str = "") -> str:
    """``base`` + ``path`` (``""`` or ``/?view=calc``) carrying the token."""
    target = f"{base.rstrip('/')}{path or '/'}"
    sep = "&" if "?" in target else "?"
    return f"{target}{sep}{TOKEN_QUERY}={token}"
