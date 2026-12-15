"""Job results that are already wire-ready, so a big body never meets the event loop.

``GET /api/jobs/{id}/result`` normally runs ``to_jsonable`` and FastAPI's
encoder on the event loop. A job whose body is megabytes (an Origin project
import) encodes it on its worker thread instead and stores the bytes as an
:class:`EncodedJson`; the result route splices them into its envelope verbatim.
A job whose input was refused (a malformed file) returns :class:`Rejected`, which
the result route answers as the same 422 the synchronous route gives. An
:class:`EncodedJson` is served ONCE: the result route swaps it for
:class:`Released`, so an abandoned or finished import never pins megabytes in
the job registry until it is evicted; a second fetch is a 410.
"""

from __future__ import annotations

from dataclasses import dataclass

__all__ = ["EncodedJson", "Rejected", "Released"]


class EncodedJson(bytes):
    """JSON text, UTF-8 encoded, exactly as it goes on the wire."""


@dataclass(frozen=True)
class Rejected:
    """The input was refused; ``message`` is the 422 detail."""

    message: str


@dataclass(frozen=True)
class Released:
    """An encoded result that was already served and dropped (a second fetch is 410)."""
