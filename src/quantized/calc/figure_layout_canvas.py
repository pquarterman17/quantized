"""A canvas whose ``draw()`` places everything and paints nothing.

Fitting a figure means drawing it several times to learn where its text ended up; the marks painted
on the way are thrown away. :class:`LayoutCanvas` runs the same draw with the painting left out.
Writing a raster paints as always: matplotlib's PNG and TIFF writers call the painting ``draw`` of
their base class, and a vector file has a canvas of its own.

:func:`counted_draws` counts these draws: a page may spend only so many on looking for a better
layout. A count, never a clock, so the same page comes out the same on every machine.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

from matplotlib.backends.backend_agg import FigureCanvasAgg

__all__ = ["DrawCount", "LayoutCanvas", "counted_draws"]


class DrawCount:
    """How often a page was drawn to be measured, whichever of its versions."""

    def __init__(self) -> None:
        self.n = 0


_COUNT: ContextVar[DrawCount | None] = ContextVar("qz_draw_count", default=None)


@contextmanager
def counted_draws() -> Iterator[DrawCount]:
    """Count the draws of the block."""
    count = DrawCount()
    token = _COUNT.set(count)
    try:
        yield count
    finally:
        _COUNT.reset(token)


class LayoutCanvas(FigureCanvasAgg):
    """:class:`FigureCanvasAgg`, its ``draw()`` for measuring only."""

    def draw(self) -> None:
        if (count := _COUNT.get()) is not None:
            count.n += 1
        self.figure.draw_without_rendering()
