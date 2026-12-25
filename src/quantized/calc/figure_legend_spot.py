"""Where a legend box may stand: the nearest spot to the one it wants that covers no text.

The ONE placing rule of every legend that keeps a place (dragged on screen, imported, or with no
room above its frame), on export and on screen (``frontend/src/lib/legendSpot.ts``, the same
arithmetic, pinned by ``tests/fixtures/wire/legend_spot.json``). A box is always whole on its
``region`` (the frame it stands in, else the page). It takes, in this order:

1. the spot it wants, brought onto the region, when it covers no text there;
2. the nearest spot that covers no text;
3. the spot it wants, when every spot covers a text.

A box that wants to stand clear of the plot area takes, before 2, the nearest spot that covers
neither. One put over the plot area stays over it: it only steps off the text it met.

Any unit, either direction of y. Pure layer: numbers in, numbers out.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np

__all__ = ["Box", "free_spot"]

Box = tuple[float, float, float, float]  # x0, y0, x1, y1

_TOUCH = 1e-6  # rounding: boxes that only share an edge do not overlap


def _hits(x: float, y: float, w: float, h: float, boxes: Sequence[Box]) -> bool:
    return any(
        x < b[2] - _TOUCH and b[0] < x + w - _TOUCH and y < b[3] - _TOUCH and b[1] < y + h - _TOUCH
        for b in boxes
    )


def _nearest(
    want: tuple[float, float], w: float, h: float, region: Box, boxes: Sequence[Box], gap: float
) -> tuple[float, float] | None:
    """The spot of the region nearest to ``want`` that covers none of ``boxes``. It touches the
    region's edge or stands ``gap`` beside a box in each direction it had to move in."""
    lo = (region[0], region[1])
    hi = (region[2] - w, region[3] - h)
    if hi[0] < lo[0] - 1e-9 or hi[1] < lo[1] - 1e-9:
        return None
    at: list[np.ndarray] = []
    size = (w, h)
    for k in (0, 1):
        vals = [min(max(want[k], lo[k]), hi[k])]
        for b in boxes:
            vals += [b[k] - gap - size[k], b[k + 2] + gap]
        held = sorted({round(v, 6) for v in vals if lo[k] - 1e-6 <= v <= hi[k] + 1e-6})
        at.append(np.asarray(held, dtype=float))
    xs, ys = at
    if not (len(xs) and len(ys)):
        return None
    taken = np.zeros((len(xs), len(ys)), dtype=bool)
    for b in boxes:
        over_x = (xs < b[2] - _TOUCH) & (b[0] < xs + w - _TOUCH)
        over_y = (ys < b[3] - _TOUCH) & (b[1] < ys + h - _TOUCH)
        taken |= over_x[:, None] & over_y[None, :]
    if taken.all():
        return None
    far = np.round((xs[:, None] - want[0]) ** 2 + (ys[None, :] - want[1]) ** 2, 3)
    far[taken] = np.inf
    i, j = np.unravel_index(int(np.argmin(far)), far.shape)  # a tie: the least x, then the least y
    return float(xs[i]), float(ys[j])


def free_spot(
    want: tuple[float, float],
    size: tuple[float, float],
    region: Box,
    texts: Sequence[Box],
    plots: Sequence[Box] = (),
    gap: float = 0.0,
    clear: bool = False,
) -> tuple[float, float, int]:
    """``(x, y, covers)``: the low corner of a ``size`` box in ``region``, as near to ``want`` as
    the rule allows. ``covers``: 0 nothing, 1 the plot area, 2 a text, or it is larger than the
    region. ``texts`` are never covered while a spot is free of them; ``plots`` (the plot area) only
    by a box that wants to, or when no spot is free of both. ``clear``: it is to stand clear of the
    plot area whatever it wants (a place the app chose)."""
    w, h = size
    x = min(max(want[0], region[0]), max(region[0], region[2] - w))
    y = min(max(want[1], region[1]), max(region[1], region[3] - h))
    whole = w <= region[2] - region[0] + 1e-9 and h <= region[3] - region[1] + 1e-9
    clear = bool(plots) and (clear or not _hits(want[0], want[1], w, h, plots))
    clear_of = [*texts, *plots] if clear else [*texts]
    if whole and not _hits(x, y, w, h, clear_of):
        return x, y, 0
    spot = _nearest(want, w, h, region, clear_of, gap)
    if spot is not None:
        return (*spot, 0)
    spot = _nearest(want, w, h, region, texts, gap) if clear else None
    if spot is not None:
        return (*spot, 1)
    return x, y, 2
