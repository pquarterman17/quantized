"""Progress reporting for a long Origin import: one plain callback type.

``progress(fraction, message)``: ``fraction`` in ``[0, 1]`` is how far through
the stage that is reporting; ``message`` is what it is doing ("Reading figures
12 of 49"). The decoder never knows who listens: the route adapts it to the job
queue. A callback may raise (a cancelled job does) to stop the import; nothing
here catches it.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar

__all__ = ["ImportProgress", "listening", "report", "scaled", "stage", "ticker"]

ImportProgress = Callable[[float, str], None]


def scaled(progress: ImportProgress | None, start: float, end: float) -> ImportProgress | None:
    """``progress`` mapped so a stage's ``0..1`` lands in ``[start, end]`` of the whole."""
    if progress is None:
        return None
    return lambda fraction, message: progress(start + (end - start) * fraction, message)


# The decoder's long passes (``opju._parse`` and the scans under it) are deep and frozen, and
# many callers reach them, so they take no callback parameter: the route installs one for the
# duration of the read (``listening``) and a pass reports into whatever range its caller gave it
# (``stage``). With no listener every call below is a no-op, so the synchronous import, the
# tests and the CLI decode exactly as before. A report only reads a position, so it cannot
# change a decoded value; it is also where a cancelled job stops (``progress`` raises).
_listener: ContextVar[ImportProgress | None] = ContextVar("origin_import_progress", default=None)


@contextmanager
def listening(progress: ImportProgress | None) -> Iterator[None]:
    """Install ``progress`` as the listener of this thread's decode for the block."""
    token = _listener.set(progress)
    try:
        yield
    finally:
        _listener.reset(token)


@contextmanager
def stage(start: float, end: float) -> Iterator[None]:
    """Reports made in the block land in ``[start, end]`` of the enclosing range."""
    token = _listener.set(scaled(_listener.get(), start, end))
    try:
        yield
    finally:
        _listener.reset(token)


def report(fraction: float, message: str) -> None:
    """``fraction`` of the enclosing range is done; ``message`` is what comes next.
    A no-op with no listener."""
    progress = _listener.get()
    if progress is not None:
        progress(fraction, message)


def ticker(total: int, message: str, *, steps: int = 100) -> Callable[[int], None]:
    """``tick(i)`` for a loop of ``total`` items: reports ``i / total`` (with ``message``) only
    when the whole percent changes, so a loop of a million items makes about ``steps``
    reports. ``message`` may hold ``{i}`` and ``{n}`` (items done, items in all)."""
    last = [-1]

    def tick(i: int) -> None:
        if _listener.get() is None or total <= 0:
            return
        step = i * steps // total
        if step != last[0]:
            last[0] = step
            report(i / total, message.format(i=i, n=total))

    return tick
