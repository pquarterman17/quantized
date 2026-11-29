"""The ONE shared Y range of an x-break export, the twin of ``lib/breakYRange.ts``.

Every panel of a break shares one y range (an axis break elides x only). It
covers the drawn series AND both ends of every drawn error bar on EVERY panel,
so nothing is clipped, then takes the padding an UNBROKEN plot's y takes:

* linear: :func:`~quantized.calc.figure_autoscale.range_num` (uPlot's
  ``rangeNum``), or the 10 % soft-zero scan pad of ``_scan_range`` when the x
  is not a plain ascending sweep or a panel's first or last row draws no point;
* log: :func:`~quantized.calc.figure_autoscale.log_auto_range` (whole decades),
  skipping bar ends more than two decades under the lowest point.

Analysis overlays never range it while a data series is drawn
(``figure_overlay_scale``); rug ticks and reference lines (axes-fraction
artists) are never read, and a hidden series is not drawn at all.
``tests/fixtures/wire/break_y_range.json`` pins screen == export.

``shared_autoscale`` alone ruled this range before, from the LAST panel's x: a
descending x on an earlier panel, or a blank first row there, was snapped while
the screen scanned. Pure layer.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_autoscale import (
    _scan_range,
    _values,
    _x_scanned,
    log_auto_range,
    range_num,
)

__all__ = ["apply_break_y_range", "break_y_range"]


def break_y_range(
    points: NDArray[np.float64],
    ends: NDArray[np.float64],
    *,
    log: bool,
    scan: bool,
) -> tuple[float, float] | None:
    """The shared range of the drawn ``points`` and error-bar ``ends`` (finite
    values only), or ``None`` when nothing can range the axis."""
    if log:
        points = points[points > 0]
        if not points.size:
            return None
        ends = ends[ends > float(points.min()) / 100]  # the bar floor: two decades down
        both = np.concatenate([points, ends])
        return log_auto_range(float(both.min()), float(both.max()))
    both = np.concatenate([points, ends])
    if not both.size:
        return None
    lo, hi = float(both.min()), float(both.max())
    rng = _scan_range(lo, hi, "y") if scan else range_num(lo, hi)
    return rng if rng[1] > rng[0] else None


def apply_break_y_range(axes: Sequence[Any], scale: str) -> None:
    """Set the shared range on ``axes`` (sharing one y) for a linear or log ``scale``.
    A reciprocal y keeps the autoscale of ``apply_axis_scale``."""
    if scale not in ("linear", "log") or not axes:
        return
    points, ends = _values(list(axes), 1, value_axis=True)
    rng = break_y_range(points, ends, log=scale == "log", scan=_x_scanned(list(axes)))
    if rng is not None:
        axes[0].set_ylim(*rng)
