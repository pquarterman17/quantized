"""Progress reporting for a long Origin import: one plain callback type.

``progress(fraction, message)``: ``fraction`` in ``[0, 1]`` is how far through
the stage that is reporting; ``message`` is what it is doing ("Reading figures
12 of 49"). The decoder never knows who listens: the route adapts it to the job
queue. A callback may raise (a cancelled job does) to stop the import; nothing
here catches it.
"""

from __future__ import annotations

from collections.abc import Callable

__all__ = ["ImportProgress", "scaled"]

ImportProgress = Callable[[float, str], None]


def scaled(progress: ImportProgress | None, start: float, end: float) -> ImportProgress | None:
    """``progress`` mapped so a stage's ``0..1`` lands in ``[start, end]`` of the whole."""
    if progress is None:
        return None
    return lambda fraction, message: progress(start + (end - start) * fraction, message)
