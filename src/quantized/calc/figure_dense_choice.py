"""The request's choice "rasterize dense markers" (``FigureRequest.rasterize_dense_markers``),
carried to ``figure_render.savefig_bytes`` without threading a flag through every renderer.
Light on purpose (no matplotlib): the route module imports it at startup. The use is
``calc.figure_heavy_markers``."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

_CHOSEN: ContextVar[bool] = ContextVar("rasterize_dense_markers", default=False)


def rasterize_dense_chosen() -> bool:
    """Did the request in progress ask for dense markers to be rasterized?"""
    return _CHOSEN.get()


@contextmanager
def dense_markers_rasterized(on: bool) -> Iterator[None]:
    """Inside the block ``rasterize_dense_chosen()`` is ``on``."""
    token = _CHOSEN.set(on)
    try:
        yield
    finally:
        _CHOSEN.reset(token)
