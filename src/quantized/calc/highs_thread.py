"""Run scipy's HiGHS solver on ONE long-lived thread.

scipy's bundled HiGHS keeps per-thread solver state. Calling ``linprog`` from
a thread that then exits (every request on a TestClient used without a
``with`` block runs its sync route on a fresh anyio worker that dies with the
request's event loop) crashes the process nondeterministically on Windows --
``access violation`` / ``<freed thread state>``, seen as an xdist worker
crash in ``test_fit_robust.py::test_routes``. Calling it from the main thread
or from a thread that outlives every call never crashes, so every HiGHS call
goes through this single persistent worker. Callers are serialized, which is
fine: HiGHS solves here are short and CPU-bound.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Any, TypeVar

__all__ = ["run_on_highs_thread", "highs_thread"]

T = TypeVar("T")

_lock = threading.Lock()
_pool: ThreadPoolExecutor | None = None


def _get_pool() -> ThreadPoolExecutor:
    global _pool
    with _lock:
        if _pool is None:
            _pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="qz-highs")
        return _pool


def run_on_highs_thread(fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    """Call ``fn`` on the persistent HiGHS thread and return its result."""
    if threading.current_thread().name.startswith("qz-highs"):
        return fn(*args, **kwargs)  # already on it (re-entrant call)
    return _get_pool().submit(fn, *args, **kwargs).result()


def highs_thread() -> threading.Thread | None:
    """The live worker thread, or None before the first call (tests)."""
    pool = _pool
    if pool is None:
        return None
    threads = list(getattr(pool, "_threads", ()))
    return threads[0] if threads else None
