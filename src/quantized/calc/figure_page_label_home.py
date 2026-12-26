"""A page label stays with its own panel.

"Tolerance Reached" under one panel says something false under another. The panel a label belongs
to is the one its corner stands nearest to where Origin put it (:func:`home_of`; two, in a gap
between panels). A rule that moves a label asks :func:`leaves_home` first, and
:func:`spot_at_home` finds the nearest free place that is not nearer to another panel.

Any unit, either direction of y. Pure layer: numbers in, numbers out.
"""

from __future__ import annotations

from collections.abc import Collection, Sequence

import numpy as np
from numpy.typing import NDArray

__all__ = ["home_of", "leaves_home", "spot_at_home"]

Box = tuple[float, float, float, float]  # x0, y0, x1, y1

_ALIKE = 1.35  # a panel at most this much further off than the nearest is home as well
_TOUCH = 1e-6
_NEARER = 0.02  # of the page's width: a difference nobody sees


def _apart(
    x: NDArray[np.float64], y: NDArray[np.float64], w: float, h: float, f: Box
) -> NDArray[np.float64]:
    """The distance of each ``w`` by ``h`` box at ``(x, y)`` from ``f`` (0: they touch)."""
    dx = np.maximum(0.0, np.maximum(f[0] - x - w, x - f[2]))
    dy = np.maximum(0.0, np.maximum(f[1] - y - h, y - f[3]))
    return np.asarray(np.hypot(dx, dy), dtype=float)


def _gaps(box: Box, frames: Sequence[Box]) -> list[float]:
    x, y = np.array([box[0]]), np.array([box[1]])
    return [float(_apart(x, y, box[2] - box[0], box[3] - box[1], f)[0]) for f in frames]


def home_of(corner: tuple[float, float], frames: Sequence[Box]) -> frozenset[int]:
    """The panels (their places in ``frames``) a label put at ``corner`` belongs to."""
    gaps = _gaps((*corner, *corner), frames)
    return frozenset(i for i, g in enumerate(gaps) if g <= _ALIKE * min(gaps) + _TOUCH)


def leaves_home(box: Box, frames: Sequence[Box], home: Collection[int], page_w: float) -> bool:
    """Whether ``box`` stands clearly nearer to another panel than to its own."""
    gaps = _gaps(box, frames)
    others = [g for i, g in enumerate(gaps) if i not in home]
    if not home or not others:
        return False
    return min(others) < min(gaps[i] for i in home) - _NEARER * page_w


def spot_at_home(
    want: tuple[float, float],
    size: tuple[float, float],
    page: Box,
    taken: Sequence[Box],
    frames: Sequence[Box],
    home: Collection[int],
    gap: float,
) -> tuple[float, float] | None:
    """The spot on ``page`` nearest to ``want`` that covers none of ``taken`` and no frame, and is
    no nearer to another panel than to its ``home``; first with ``gap`` round it, then without."""
    if not home:
        return None
    boxes = [*taken, *frames]
    for air in (gap, 0.0):
        at = []
        for k in (0, 1):
            low, high = page[k], page[k + 2] - size[k]
            edges = [v for b in boxes for v in (b[k] - air - size[k], b[k + 2] + air)]
            at.append(np.array(sorted({v for v in (want[k], *edges) if low <= v <= high})))
        if not (len(at[0]) and len(at[1])):
            continue
        x, y = np.meshgrid(at[0], at[1], indexing="ij")
        bad = np.zeros(x.shape, dtype=bool)
        for b in boxes:
            bad |= (
                (x < b[2] - _TOUCH)
                & (b[0] < x + size[0] - _TOUCH)
                & (y < b[3] - _TOUCH)
                & (b[1] < y + size[1] - _TOUCH)
            )
        gaps = [_apart(x, y, *size, f) for f in frames]
        own = np.min([gaps[i] for i in home], axis=0)
        for i, g in enumerate(gaps):
            if i not in home:
                bad |= g < own - _TOUCH
        if not bad.all():
            far = np.where(bad, np.inf, np.hypot(x - want[0], y - want[1]))
            best = np.unravel_index(int(np.argmin(far)), far.shape)
            return float(x[best]), float(y[best])
    return None
