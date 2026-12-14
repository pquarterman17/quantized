"""One-entry memos for pure whole-file scans of an ``.opju`` byte stream, and
the per-import scope that releases them.

One import hands the same immutable ``bytes`` to several readers that each
re-derive the same table from it. :func:`last_call` keeps the last few answers,
keyed on the IDENTITY of the first argument (the bytes; it is held, so its id
cannot be reused) and on equality of the rest. Only for functions that are
pure in their arguments and whose callers never mutate the result.

Holding the bytes is what makes the key safe, and what would pin a whole
project file (tens of MB) in a long-running server after its import: so every
memo registers a reset (:func:`on_scope_end`), and an import entry point runs
inside :func:`import_scope` / :func:`import_scoped`, which calls them when the
LAST open scope in the process ends. An import is several readers in a row, so
a nested scope must not drop the memo for the rest of it, and the memos are
process-wide one-entry caches, so one thread finishing must not drop the entry
of an import still running in another. A memo is only a cache: clearing one
never changes an answer, only whether it is recomputed.
"""

from __future__ import annotations

import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from functools import wraps
from typing import Any, ParamSpec, TypeVar

__all__ = ["clear_memos", "import_scope", "import_scoped", "last_call", "on_scope_end"]

_R = TypeVar("_R")
_P = ParamSpec("_P")

_resets: list[Callable[[], None]] = []
_lock = threading.Lock()
_active = 0  # open import scopes, all threads


def on_scope_end(reset: Callable[[], None]) -> None:
    """Register ``reset``, which drops one memo, to run when an import ends."""
    _resets.append(reset)


def clear_memos() -> None:
    """Drop every registered memo (and the file bytes it holds)."""
    for reset in _resets:
        reset()


@contextmanager
def import_scope() -> Iterator[None]:
    """Run an import; when the last open scope in the process exits, even by
    an exception, release the memos."""
    global _active
    with _lock:
        _active += 1
    try:
        yield
    finally:
        with _lock:
            _active -= 1
            if _active == 0:
                clear_memos()


def import_scoped(fn: Callable[_P, _R]) -> Callable[_P, _R]:
    """:func:`import_scope` around every call of ``fn``."""

    @wraps(fn)
    def wrapper(*args: _P.args, **kwargs: _P.kwargs) -> _R:
        with import_scope():
            return fn(*args, **kwargs)

    return wrapper


_MEMO_ENTRIES = 4


def last_call(fn: Callable[..., _R]) -> Callable[..., _R]:
    """Memoise ``fn(b, *rest)`` for the few most recent ``b`` (by identity) and
    ``rest`` (by equality).

    More than one entry on purpose: figure layers inside a packed fit page are
    read from a ~30 KB inner stream while the project stream is 16-20 MB, and the
    two alternate. A single entry was evicted by every small stream, so the whole
    project was rescanned once per layer. On overflow the smallest other entry
    goes (it is the cheapest to recompute), never the newest.
    """
    entries: list[tuple[bytes, tuple[Any, ...], _R]] = []
    lock = threading.Lock()

    def reset() -> None:
        with lock:
            entries.clear()

    on_scope_end(reset)

    @wraps(fn)
    def wrapper(b: bytes, *rest: Any) -> _R:
        with lock:
            hit = next((e for e in entries if e[0] is b and e[1] == rest), None)
            if hit is not None:
                entries.remove(hit)
                entries.append(hit)  # most recently used goes last
        if hit is None:
            hit = (b, rest, fn(b, *rest))
            with lock:
                entries.append(hit)
                while len(entries) > _MEMO_ENTRIES:
                    entries.remove(min(entries[:-1], key=lambda e: len(e[0])))
        return hit[2]

    return wrapper
